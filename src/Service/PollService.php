<?php

declare(strict_types=1);

namespace App\Service;

use App\Core\Database;
use App\Core\ForbiddenException;
use App\Core\NotFoundException;
use App\Core\ValidationException;
use App\Domain\User;
use App\Repository\BoardModeratorRepository;
use App\Security\AuthorityGate;
use App\Security\Cap;
use App\Security\WriteGate;

final class PollService
{
    public function __construct(
        private Database $db,
        private ThreadReadService $readService,
        private BoardModeratorRepository $moderators,
        private WriteGate $writeGate,
        private ?AuthorityGate $authority = null,
    ) {
    }

    private function gate(): AuthorityGate
    {
        return $this->authority ?? AuthorityGate::legacy();
    }

    /** @param array<string,mixed> $input */
    public function create(User $actor, int $threadId, array $input): int
    {
        $this->writeGate->assertCanWrite($actor);
        return $this->db->transaction(function () use ($threadId, $actor, $input): int {
            $thread = $this->lockTopic($actor, $threadId);
            if (!$this->canManageThread($actor, $thread)) {
                throw new ForbiddenException('You cannot add a poll to this thread.');
            }
            $old = [];
            foreach (['question' => '', 'mode' => 'single', 'closes_in' => 'never', 'options' => ''] as $key => $default) {
                $value = $input[$key] ?? $default;
                $old[$key] = is_string($value) ? $value : '';
            }
            if ($this->db->fetch('SELECT id FROM polls WHERE thread_id = ? FOR UPDATE', [$threadId]) !== null) {
                throw new ValidationException(['poll' => 'This topic already has a poll. Your draft is shown below.'], $old);
            }
            $question = self::trimText($old['question']);
            $mode = $old['mode'];
            $errors = [];
            if ($question === '' || mb_strlen($question) > 255) {
                $errors['question'] = 'Enter a question of 1 to 255 characters.';
            }
            if (!in_array($mode, ['single', 'multiple'], true)) {
                $errors['mode'] = 'Choose single or multiple choice.';
            }
            if (!in_array($old['closes_in'], ['never', '1d', '3d', '1w'], true)) {
                $errors['closes_in'] = 'Choose when this poll should close.';
            }
            $options = $this->parseOptions($old['options'], $errors);
            if ($errors !== []) {
                throw new ValidationException($errors, $old);
            }
            $closesAt = $this->closesAtFromChoice($old['closes_in']);
            $pollId = $this->db->insert(
                "INSERT INTO polls (thread_id, question, mode, status, results_policy, closes_at, created_by, created_at)
                 VALUES (?, ?, ?, 'open', 'after_vote_or_close', ?, ?, UTC_TIMESTAMP())",
                [$threadId, $question, $mode, $closesAt, $actor->id()],
            );
            $pos = 0;
            foreach ($options as $option) {
                $this->db->run(
                    'INSERT INTO poll_options (poll_id, body, position, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())',
                    [$pollId, $option, $pos++],
                );
            }
            return $pollId;
        });
    }

    /** @param list<int> $optionIds */
    public function vote(User $actor, int $pollId, array $optionIds): int
    {
        $this->writeGate->assertCanWrite($actor);
        $threadId = (int) $this->pollOrFail($pollId)['thread_id'];
        return $this->db->transaction(function () use ($actor, $threadId, $pollId, $optionIds): int {
            $this->lockTopic($actor, $threadId);
            $poll = $this->lockPoll($pollId, $threadId);
            if (!$this->isOpen($poll)) {
                throw new ForbiddenException('This poll is closed.');
            }
            $optionIds = array_values(array_unique(array_filter(array_map('intval', $optionIds), fn (int $id): bool => $id > 0)));
            if ($optionIds === []) {
                throw new ValidationException(['option_ids' => 'Choose an option.']);
            }
            if ((string) $poll['mode'] === 'single' && count($optionIds) !== 1) {
                throw new ValidationException(['option_ids' => 'Choose one option.']);
            }
            $valid = $this->validOptionIds($pollId);
            foreach ($optionIds as $id) {
                if (!isset($valid[$id])) {
                    throw new ValidationException(['option_ids' => 'Choose a valid option.']);
                }
            }

            $this->db->run('DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ?', [$pollId, $actor->id()]);
            foreach ($optionIds as $optionId) {
                $this->db->run(
                    'INSERT INTO poll_votes (poll_id, option_id, user_id, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())',
                    [$pollId, $optionId, $actor->id()],
                );
            }
            return count($optionIds);
        });
    }

    public function close(User $actor, int $pollId): void
    {
        $this->writeGate->assertCanWrite($actor);
        $threadId = (int) $this->pollOrFail($pollId)['thread_id'];
        $this->db->transaction(function () use ($actor, $threadId, $pollId): void {
            $thread = $this->lockTopic($actor, $threadId);
            if (!$this->canManageThread($actor, $thread)) {
                throw new ForbiddenException('You cannot close this poll.');
            }
            if ($this->isOpen($this->lockPoll($pollId, $threadId))) {
                $this->db->run("UPDATE polls SET status = 'closed', closed_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ?", [$pollId]);
            }
        });
    }

    /** @param array<string,mixed> $thread @return array<string,mixed>|null */
    public function forThread(array $thread, ?User $viewer): ?array
    {
        $poll = $this->db->fetch('SELECT * FROM polls WHERE thread_id = ?', [(int) $thread['id']]);
        if ($poll === null) {
            return null;
        }
        $options = $this->optionsWithCounts((int) $poll['id']);
        $viewerOptionIds = [];
        if ($viewer !== null) {
            foreach ($this->db->fetchAll(
                'SELECT option_id FROM poll_votes WHERE poll_id = ? AND user_id = ?',
                [(int) $poll['id'], $viewer->id()],
            ) as $row) {
                $viewerOptionIds[(int) $row['option_id']] = true;
            }
        }
        foreach ($options as &$option) {
            $option['viewer_voted'] = isset($viewerOptionIds[(int) $option['id']]);
        }
        unset($option);
        $closed = !$this->isOpen($poll);
        $poll['options'] = $options;
        $poll['viewer_voted'] = $viewerOptionIds !== [];
        $poll['results_visible'] = $poll['viewer_voted'] || $closed;
        $poll['closed'] = $closed;
        $available = !$closed && empty($thread['board_is_archived']) && empty($thread['is_pending']);
        $poll['prompt_login'] = $viewer === null && $available;
        $poll['can_vote'] = $available && $viewer !== null && $this->writeGate->canWrite($viewer);
        $poll['can_close'] = $poll['can_vote'] && $this->canManageThread($viewer, $thread);
        return $poll;
    }

    /** @param array<string,mixed> $thread */
    public function canManageThread(User $actor, array $thread): bool
    {
        if (!empty($thread['board_is_archived']) || !empty($thread['is_pending'])) {
            return false;
        }
        $boardId = (int) $thread['board_id'];
        $threadAuthorId = (int) $thread['user_id'];
        return $this->gate()->allows(
            fn (): bool => $threadAuthorId === $actor->id()
                || $actor->isAdmin()
                || $this->moderators->isModerator($boardId, $actor->id()),
            $actor,
            Cap::POLL_MANAGE,
            ['board_id' => $boardId, 'owner_id' => $threadAuthorId],
            'PollService::canManageThread',
        );
    }

    /** @return array<string,mixed> */
    public function pollOrFail(int $pollId): array
    {
        $poll = $this->db->fetch('SELECT * FROM polls WHERE id = ?', [$pollId]);
        if ($poll === null) {
            throw new NotFoundException('Poll not found.');
        }
        return $poll;
    }

    /** @return array<string,mixed> */
    private function lockTopic(User $actor, int $threadId): array
    {
        $thread = $this->readService->loadForUser($actor, $threadId, true);
        if ((int) $thread['is_pending'] === 1) {
            throw new NotFoundException('Thread not found.');
        }
        if ((int) $thread['board_is_archived'] === 1) {
            throw new ForbiddenException('This board is archived and is read-only.');
        }
        return $thread;
    }

    /** Recheck the poll after locking its topic and board. @return array<string,mixed> */
    private function lockPoll(int $pollId, int $threadId): array
    {
        $poll = $this->db->fetch('SELECT * FROM polls WHERE id = ? AND thread_id = ? FOR UPDATE', [$pollId, $threadId]);
        if ($poll === null) {
            throw new NotFoundException('Poll not found.');
        }
        return $poll;
    }

    // Pasted non-breaking and other Unicode spaces also count as blank.
    private static function trimText(string $text): string
    {
        return preg_replace('/^\s+|\s+$/u', '', $text) ?? '';
    }

    /** @param array<string,string> $errors @return list<string> */
    private function parseOptions(string $raw, array &$errors): array
    {
        $lines = preg_split('/\R/u', $raw) ?: [];
        if (end($lines) === '') {
            array_pop($lines); // A final line break terminates the last choice.
        }
        $choices = array_map(self::trimText(...), $lines);
        if (count($choices) < 2 || count($choices) > 10) {
            $errors['options'] = 'Enter 2 to 10 choices, one per line.';
        } else {
            $seen = [];
            foreach ($choices as $index => $choice) {
                $line = $index + 1;
                if ($choice === '') {
                    $errors['options'] = "Line $line is blank. Enter a choice or remove the line.";
                } elseif (mb_strlen($choice) > 255) {
                    $errors['options'] = "Shorten line $line to 255 characters or fewer.";
                } elseif (isset($seen[$choice])) {
                    $errors['options'] = "The choice on line $line appears more than once.";
                }
                if (isset($errors['options'])) {
                    break;
                }
                $seen[$choice] = true;
            }
        }
        return $choices;
    }

    /**
     * Map the builder's "Closes" choice to a UTC closing timestamp, or null for
     * an open-ended poll. Computed from time() so it lines up with isOpen()'s
     * `closes_at > now` comparison.
     */
    private function closesAtFromChoice(string $choice): ?string
    {
        $days = match ($choice) {
            '1d' => 1,
            '3d' => 3,
            '1w' => 7,
            default => 0,
        };
        if ($days === 0) {
            return null;
        }
        return gmdate('Y-m-d H:i:s', time() + $days * 86400);
    }

    /** @return array<int,true> */
    private function validOptionIds(int $pollId): array
    {
        $rows = $this->db->fetchAll('SELECT id FROM poll_options WHERE poll_id = ?', [$pollId]);
        $out = [];
        foreach ($rows as $row) {
            $out[(int) $row['id']] = true;
        }
        return $out;
    }

    /** @return array<int,array<string,mixed>> */
    private function optionsWithCounts(int $pollId): array
    {
        return $this->db->fetchAll(
            'SELECT po.*, COUNT(pv.id) AS vote_count
             FROM poll_options po
             LEFT JOIN poll_votes pv ON pv.option_id = po.id
             WHERE po.poll_id = ?
             GROUP BY po.id
             ORDER BY po.position ASC, po.id ASC',
            [$pollId],
        );
    }

    /** @param array<string,mixed> $poll */
    private function isOpen(array $poll): bool
    {
        if ((string) $poll['status'] !== 'open') {
            return false;
        }
        if (!empty($poll['closes_at'])) {
            $ts = strtotime((string) $poll['closes_at'] . ' UTC');
            return $ts === false || $ts > time();
        }
        return true;
    }
}
