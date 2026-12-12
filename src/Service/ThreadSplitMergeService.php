<?php

declare(strict_types=1);

namespace App\Service;

use App\Core\Database;
use App\Core\ForbiddenException;
use App\Core\NotFoundException;
use App\Core\ValidationException;
use App\Domain\User;
use App\Repository\BoardRepository;
use App\Repository\ModerationLogRepository;
use App\Repository\PostRepository;
use App\Repository\ThreadRepository;
use App\Security\Cap;
use App\Service\ThreadIntelligence\ThreadIntelligenceQueue;
use App\Support\Str;

final class ThreadSplitMergeService
{
    public function __construct(
        private Database $db,
        private ThreadRepository $threads,
        private PostRepository $posts,
        private ModerationService $moderation,
        private ModerationLogRepository $logs,
        private ThreadReadService $readService,
        private BoardRepository $boards,
        private string $mergeReviewKey,
        private ?ThreadIntelligenceQueue $threadIntelligence = null,
    ) {
    }

    /** @param list<int> $postIds @return array<string,mixed> new thread row */
    public function split(User $actor, int $sourceThreadId, array $postIds, string $title): array
    {
        $postIds = array_values(array_unique($postIds));
        $title = trim($title);

        $newThreadId = $this->db->transaction(function () use ($actor, $sourceThreadId, $postIds, $title): int {
            $source = $this->threads->findForUpdate($sourceThreadId);
            if ($source === null) {
                throw new NotFoundException('Thread not found.');
            }
            $board = $this->boards->findForUpdate((int) $source['board_id']);
            if ($board === null) {
                throw new NotFoundException('Thread not found.');
            }
            // Read and authority are re-evaluated from the locked current rows.
            $this->readService->assertReadableRows($actor, $source, $board, true);
            if (!$this->moderation->canModerate($actor, (int) $source['board_id'], Cap::THREAD_SPLIT_MERGE)) {
                throw new ForbiddenException('You do not moderate this board.');
            }
            $this->assertActiveBoard($board);
            // Preserve the public contract's read (404) -> authority (403) ->
            // validation (422) ordering even for direct service callers.
            if ($title === '') {
                throw new ValidationException(['title' => 'A split thread title is required.']);
            }
            if (mb_strlen($title) > 160) {
                throw new ValidationException(['title' => 'Use at most 160 characters for the new topic title.']);
            }
            if ($postIds === []) {
                throw new ValidationException(['post_ids' => 'Choose at least one reply to split.']);
            }

            $selected = $this->posts->findManyForUpdate($sourceThreadId, $postIds);
            if (count($selected) !== count($postIds)) {
                throw new ValidationException(['post_ids' => 'A selected reply is no longer available. Review your selection.']);
            }
            foreach ($selected as $post) {
                if ((int) $source['accepted_answer_post_id'] === (int) $post['id']) {
                    throw new ValidationException(['post_ids' => 'Clear the accepted answer before splitting this reply.']);
                }
                if ((int) $post['is_op'] === 1) {
                    throw new ValidationException(['post_ids' => 'The original post cannot be split out of its thread.']);
                }
            }

            $slug = Str::slug($title);
            $movedCursorRows = $this->cursorRowsForPosts($sourceThreadId, $selected);
            $newThreadId = $this->threads->create((int) $source['board_id'], (int) $selected[0]['user_id'], $title, $slug);
            $this->threads->findForUpdate($newThreadId);
            $ids = array_map(static fn (array $p): int => (int) $p['id'], $selected);
            $in = implode(',', array_fill(0, count($ids), '?'));
            $this->db->run("UPDATE posts SET thread_id = ?, is_op = 0 WHERE id IN ($in)", array_merge([$newThreadId], $ids));
            $this->db->run('UPDATE posts SET is_op = 1, parent_post_id = NULL WHERE id = ?', [(int) $selected[0]['id']]);
            $this->rebaseSplitCursors($sourceThreadId, $movedCursorRows);
            $this->recountThread($sourceThreadId);
            $this->recountThread($newThreadId);
            $this->recountBoards([(int) $source['board_id']]);
            $this->logs->log([
                'actor_id' => $actor->id(),
                'action' => 'split_thread',
                'target_type' => 'thread',
                'target_id' => $sourceThreadId,
                'after' => ['new_thread_id' => $newThreadId, 'post_ids' => $postIds],
            ]);
            $this->db->insert(
                "INSERT INTO thread_operations
                    (operation_type, actor_id, source_thread_id, destination_thread_id, status, dry_run_plan, after_snapshot, created_at, applied_at)
                 VALUES ('split', ?, ?, ?, 'applied', ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())",
                [
                    $actor->id(),
                    $sourceThreadId,
                    $newThreadId,
                    json_encode(['post_ids' => $postIds], JSON_THROW_ON_ERROR),
                    json_encode(['new_thread_id' => $newThreadId], JSON_THROW_ON_ERROR),
                ],
            );
            foreach ([$sourceThreadId, $newThreadId] as $affectedThreadId) {
                $this->threadIntelligence?->markStale(
                    $affectedThreadId,
                    ThreadIntelligenceQueue::TRIGGER_THREAD_SPLIT,
                );
            }
            return $newThreadId;
        });

        $new = $this->threads->find($newThreadId);
        if ($new === null) {
            throw new \RuntimeException('Split thread was not created.');
        }
        return $new;
    }

    /** @return array<string,mixed> */
    public function reviewMerge(User $actor, int $sourceThreadId, int $targetThreadId): array
    {
        return $this->db->transaction(fn (): array => $this->lockMergePlan($actor, $sourceThreadId, $targetThreadId));
    }

    /**
     * Review and execution use the same locked read and permission checks.
     * Do not expose the destination until both gates have passed.
     * @return array<string,mixed>
     */
    private function lockMergePlan(User $actor, int $sourceThreadId, int $targetThreadId): array
    {
        $affectedThreadIds = [$sourceThreadId, $targetThreadId];
        sort($affectedThreadIds, SORT_NUMERIC);
        $lockedThreads = [];
        foreach ($affectedThreadIds as $affectedThreadId) {
            $lockedThreads[$affectedThreadId] = $this->threads->findForUpdate($affectedThreadId);
        }
        $source = $lockedThreads[$sourceThreadId] ?? null;
        if ($source === null) {
            throw new NotFoundException('Thread not found.');
        }

        $boardIds = [(int) $source['board_id']];
        $target = $lockedThreads[$targetThreadId] ?? null;
        if ($target !== null) {
            $boardIds[] = (int) $target['board_id'];
        }
        $boardIds = array_values(array_unique($boardIds));
        sort($boardIds, SORT_NUMERIC);
        $lockedBoards = [];
        foreach ($boardIds as $boardId) {
            $lockedBoards[$boardId] = $this->boards->findForUpdate($boardId);
        }

        $sourceBoard = $lockedBoards[(int) $source['board_id']] ?? null;
        if ($sourceBoard === null) {
            throw new NotFoundException('Thread not found.');
        }
        $this->readService->assertReadableRows($actor, $source, $sourceBoard, true);
        if (!$this->moderation->canModerate($actor, (int) $source['board_id'], Cap::THREAD_SPLIT_MERGE)) {
            throw new ForbiddenException('You do not moderate the source board.');
        }
        $this->assertActiveBoard($sourceBoard);
        if ($source['accepted_answer_post_id'] !== null) {
            throw new ValidationException(['target_thread_id' => 'Clear the accepted answer before merging this topic.']);
        }
        if ($sourceThreadId === $targetThreadId) {
            throw new ValidationException(['target_thread_id' => 'Choose a different target thread.']);
        }
        if ($target === null) {
            throw new ValidationException(['target_thread_id' => 'Choose a valid target thread.']);
        }
        $targetBoard = $lockedBoards[(int) $target['board_id']] ?? null;
        try {
            if ($targetBoard === null) {
                throw new NotFoundException('Thread not found.');
            }
            $this->readService->assertReadableRows($actor, $target, $targetBoard, true);
        } catch (NotFoundException) {
            // Missing and unreadable targets are deliberately uniform.
            throw new ValidationException(['target_thread_id' => 'Choose a valid target thread.']);
        }
        if (!$this->moderation->canModerate($actor, (int) $target['board_id'], Cap::THREAD_SPLIT_MERGE)) {
            throw new ForbiddenException('You do not moderate the target board.');
        }
        $this->assertActiveBoard($targetBoard);

        $plan = [
            'source_id' => $sourceThreadId,
            'source_title' => (string) $source['title'],
            'source_board_id' => (int) $sourceBoard['id'],
            'source_board_name' => (string) $sourceBoard['name'],
            'source_visibility' => (string) $sourceBoard['visibility'],
            'target_id' => $targetThreadId,
            'target_title' => (string) $target['title'],
            'target_board_id' => (int) $targetBoard['id'],
            'target_board_name' => (string) $targetBoard['name'],
            'target_visibility' => (string) $targetBoard['visibility'],
            // The UPDATE also moves held and deleted rows without changing their visibility flags.
            'post_count' => (int) $this->db->fetchValue('SELECT COUNT(*) FROM posts WHERE thread_id = ? FOR UPDATE', [$sourceThreadId]),
        ];
        // A review is valid only for this session, actor, pair of topics and
        // the state that was reviewed. Page views alone do not invalidate it.
        $snapshot = [$actor->id(), $plan];
        foreach ([$source, $target] as $thread) {
            $snapshot[] = [
                $thread['slug'], $thread['last_post_id'], $thread['reply_count'], $thread['status'],
                $thread['is_pending'], $thread['is_pinned'], $thread['is_locked'], $thread['accepted_answer_post_id'],
            ];
        }
        $plan['token'] = hash_hmac('sha256', 'merge:' . json_encode($snapshot, JSON_THROW_ON_ERROR), $this->mergeReviewKey);
        return $plan;
    }

    /** @return array<string,mixed> target thread row */
    public function merge(User $actor, int $sourceThreadId, int $targetThreadId, string $reviewToken): array
    {
        $this->db->transaction(function () use ($actor, $sourceThreadId, $targetThreadId, $reviewToken): void {
            $plan = $this->lockMergePlan($actor, $sourceThreadId, $targetThreadId);
            if (!hash_equals($plan['token'], $reviewToken)) {
                throw new ValidationException(['target_thread_id' => 'The review is missing or out of date. Review the merge again before confirming.']);
            }
            $this->db->run('UPDATE posts SET thread_id = ?, is_op = 0 WHERE thread_id = ?', [$targetThreadId, $sourceThreadId]);
            // Source rows remain for personal star/snooze history and the 301,
            // but their cursor posts now belong to the target. Clear only the
            // invalid cursor; target-thread cursors remain valid and tuple-order
            // unread comparison accounts for the newly moved posts.
            $this->db->run(
                'UPDATE thread_user SET last_read_post_id = NULL WHERE thread_id = ?',
                [$sourceThreadId],
            );
            $this->db->run('UPDATE threads SET is_deleted = 1 WHERE id = ?', [$sourceThreadId]);
            $this->recountThread($sourceThreadId);
            $this->recountThread($targetThreadId);
            $this->recountBoards([$plan['source_board_id'], $plan['target_board_id']]);
            $operationId = $this->db->insert(
                "INSERT INTO thread_operations
                    (operation_type, actor_id, source_thread_id, destination_thread_id, status, dry_run_plan, after_snapshot, created_at, applied_at)
                 VALUES ('merge', ?, ?, ?, 'applied', ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())",
                [
                    $actor->id(),
                    $sourceThreadId,
                    $targetThreadId,
                    json_encode(['target_thread_id' => $targetThreadId], JSON_THROW_ON_ERROR),
                    json_encode(['target_thread_id' => $targetThreadId], JSON_THROW_ON_ERROR),
                ],
            );
            $this->db->run(
                'INSERT INTO thread_redirects (old_thread_id, canonical_thread_id, operation_id, created_at)
                 VALUES (?, ?, ?, UTC_TIMESTAMP())
                 ON DUPLICATE KEY UPDATE canonical_thread_id = VALUES(canonical_thread_id), operation_id = VALUES(operation_id), created_at = UTC_TIMESTAMP()',
                [$sourceThreadId, $targetThreadId, $operationId],
            );
            $this->logs->log([
                'actor_id' => $actor->id(),
                'action' => 'merge_thread',
                'target_type' => 'thread',
                'target_id' => $sourceThreadId,
                'after' => ['target_thread_id' => $targetThreadId],
            ]);
            foreach ([$sourceThreadId, $targetThreadId] as $affectedThreadId) {
                $this->threadIntelligence?->markStale(
                    $affectedThreadId,
                    ThreadIntelligenceQueue::TRIGGER_THREAD_MERGED,
                );
            }
        });

        $target = $this->threads->find($targetThreadId);
        if ($target === null) {
            throw new \RuntimeException('Merge target disappeared.');
        }
        return $target;
    }

    /** @param array<string,mixed> $board */
    private function assertActiveBoard(array $board): void
    {
        if ((int) $board['is_archived'] === 1) {
            throw new ForbiddenException('This board is archived and is read-only.');
        }
    }

    /**
     * Capture source-thread cursors that point at selected posts before those
     * posts move. The rows are locked by the surrounding split transaction.
     *
     * @param array<int,array<string,mixed>> $selected
     * @return array<int,array{user_id:int,cursor_id:int,cursor_created_at:string}>
     */
    private function cursorRowsForPosts(int $sourceThreadId, array $selected): array
    {
        $ids = array_map(static fn (array $post): int => (int) $post['id'], $selected);
        if ($ids === []) {
            return [];
        }
        $in = implode(',', array_fill(0, count($ids), '?'));

        return $this->db->fetchAll(
            "SELECT tu.user_id, cursor_post.id AS cursor_id, cursor_post.created_at AS cursor_created_at
             FROM thread_user tu
             JOIN posts cursor_post
               ON cursor_post.id = tu.last_read_post_id
              AND cursor_post.thread_id = tu.thread_id
              AND cursor_post.is_deleted = 0
              AND cursor_post.is_pending = 0
             WHERE tu.thread_id = ? AND cursor_post.id IN ($in)
             FOR UPDATE",
            array_merge([$sourceThreadId], $ids),
        );
    }

    /**
     * Rebase a moved split cursor to the latest source post that was not after
     * its old tuple. NULL is correct when no source post remains in that range.
     *
     * @param array<int,array{user_id:int,cursor_id:int,cursor_created_at:string}> $cursorRows
     */
    private function rebaseSplitCursors(int $sourceThreadId, array $cursorRows): void
    {
        foreach ($cursorRows as $cursorRow) {
            $replacement = $this->db->fetchValue(
                'SELECT id
                 FROM posts
                 WHERE thread_id = ?
                   AND is_deleted = 0
                   AND is_pending = 0
                   AND (created_at < ? OR (created_at = ? AND id <= ?))
                 ORDER BY created_at DESC, id DESC
                 LIMIT 1',
                [
                    $sourceThreadId,
                    (string) $cursorRow['cursor_created_at'],
                    (string) $cursorRow['cursor_created_at'],
                    (int) $cursorRow['cursor_id'],
                ],
            );
            $this->db->run(
                'UPDATE thread_user SET last_read_post_id = ? WHERE user_id = ? AND thread_id = ?',
                [
                    $replacement === false ? null : $replacement,
                    (int) $cursorRow['user_id'],
                    $sourceThreadId,
                ],
            );
        }
    }

    private function recountThread(int $threadId): void
    {
        $this->db->run(
            'UPDATE threads t SET reply_count = (
                SELECT COUNT(*) FROM posts p
                WHERE p.thread_id = t.id AND p.is_deleted = 0 AND p.is_pending = 0 AND p.is_op = 0
             )
             WHERE t.id = ?',
            [$threadId],
        );
        $this->db->run(
            'UPDATE threads t
             LEFT JOIN (
                SELECT p.thread_id, p.id AS post_id, p.user_id, p.created_at
                FROM posts p
                WHERE p.thread_id = ? AND p.is_deleted = 0 AND p.is_pending = 0
                ORDER BY p.created_at DESC, p.id DESC
                LIMIT 1
             ) lp ON lp.thread_id = t.id
             SET t.last_post_id = lp.post_id, t.last_post_user_id = lp.user_id, t.last_post_at = lp.created_at
             WHERE t.id = ?',
            [$threadId, $threadId],
        );
    }

    /** @param list<int> $boardIds */
    private function recountBoards(array $boardIds): void
    {
        foreach (array_values(array_unique($boardIds)) as $boardId) {
            $this->db->run(
                'UPDATE boards b SET thread_count = (
                    SELECT COUNT(*) FROM threads t
                    WHERE t.board_id = b.id AND t.is_deleted = 0 AND t.is_pending = 0
                 )
                 WHERE b.id = ?',
                [$boardId],
            );
            $this->db->run(
                'UPDATE boards b SET post_count = (
                    SELECT COUNT(*) FROM posts p
                    JOIN threads t ON t.id = p.thread_id
                    WHERE t.board_id = b.id
                      AND p.is_deleted = 0 AND p.is_pending = 0
                      AND t.is_deleted = 0 AND t.is_pending = 0
                 )
                 WHERE b.id = ?',
                [$boardId],
            );
            $this->db->run(
                'UPDATE boards b
                 LEFT JOIN (
                    SELECT t.board_id, p.thread_id, p.created_at
                    FROM posts p
                    JOIN threads t ON t.id = p.thread_id
                    WHERE t.board_id = ?
                      AND p.is_deleted = 0 AND p.is_pending = 0
                      AND t.is_deleted = 0 AND t.is_pending = 0
                    ORDER BY p.created_at DESC, p.id DESC
                    LIMIT 1
                 ) lp ON lp.board_id = b.id
                 SET b.last_thread_id = lp.thread_id, b.last_post_at = lp.created_at
                 WHERE b.id = ?',
                [$boardId, $boardId],
            );
        }
    }
}
