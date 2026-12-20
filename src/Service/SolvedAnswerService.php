<?php

declare(strict_types=1);

namespace App\Service;

use App\Core\Database;
use App\Core\ForbiddenException;
use App\Core\NotFoundException;
use App\Core\ValidationException;
use App\Domain\User;
use App\Hook\FirstPartyHookRegistry;
use App\Repository\BoardModeratorRepository;
use App\Repository\ModerationLogRepository;
use App\Repository\PostRepository;
use App\Repository\ThreadRepository;
use App\Security\AuthorityGate;
use App\Security\Cap;
use App\Security\WebhookEvents;
use App\Security\WriteGate;

/**
 * Accepted/"solved" answer selection (COMMUNITY §11, P2-09). The thread OP or an
 * authorized moderator may mark one reply as the accepted answer. The answer's
 * author receives a one-time reputation bonus and the Problem Solver badge, plus
 * an in-app + email notification — all in a single transaction with the audit
 * row (PHASE_2_PLAN §7.3). Self-answers (the OP's own reply) earn no bonus, which
 * also closes the obvious self-reputation-farming path; the thread can still be
 * marked solved.
 */
final class SolvedAnswerService
{
    /** mark() outcomes: a first answer, a replaced answer, or the reply was already the answer. */
    public const ACCEPTED = 'accepted';
    public const CHANGED = 'changed';
    public const UNCHANGED = 'unchanged';

    /** How long the member who accepted an answer is offered Undo beside it. */
    public const UNDO_WINDOW_SECONDS = 600;

    public function __construct(
        private Database $db,
        private ThreadRepository $threads,
        private PostRepository $posts,
        private ThreadReadService $readService,
        private BoardModeratorRepository $boardModerators,
        private ModerationLogRepository $log,
        private BadgeService $badges,
        private NotificationService $notifications,
        private WriteGate $writeGate,
        private ThreadWorkflowService $workflow,
        private ReputationLedgerService $reputation,
        private ?FirstPartyHookRegistry $hooks = null,
        private int $solvedBonus = 5,
        private ?AuthorityGate $authority = null,
    ) {
    }

    private function gate(): AuthorityGate
    {
        return $this->authority ?? AuthorityGate::legacy();
    }

    /**
     * Mark $postId as the accepted answer of $threadId. Replacing a different
     * accepted answer has to be asked for: without $replace it is refused
     * before anything is written, so a page rendered before the first accept, a
     * double submit or a crafted POST cannot move the answer and its bonus
     * (thread-view audit U3).
     *
     * @return self::ACCEPTED|self::CHANGED|self::UNCHANGED
     */
    public function mark(User $actor, int $threadId, int $postId, bool $replace = false): string
    {
        $outcome = self::UNCHANGED;
        $result = $this->db->transaction(function () use ($actor, $threadId, $postId, $replace, &$outcome): ?array {
            // Same lock order as split: never accept a reply that moved while
            // this request was waiting for the source topic.
            $thread = $this->lockTopic($actor, $threadId);
            if ((int) $thread['is_pending'] === 1) {
                throw new NotFoundException('That answer could not be found.');
            }
            $post = $this->posts->findForUpdate($postId);
            if ($post === null || (int) $post['is_deleted'] === 1 || (int) $post['is_pending'] === 1
                || (int) $post['thread_id'] !== $threadId) {
                throw new NotFoundException('That answer could not be found.');
            }
            if ((int) $post['is_op'] === 1) {
                throw new ValidationException(['post' => 'The opening post cannot be the accepted answer.']);
            }
            $previous = $thread['accepted_answer_post_id'] !== null ? (int) $thread['accepted_answer_post_id'] : null;
            if ($previous === $postId) {
                return null;
            }
            if ($previous !== null) {
                if (!$replace) {
                    throw new ValidationException(['replace' => 'Nothing changed. This topic already has an accepted answer. To replace it, choose Change accepted answer in this reply’s menu.']);
                }
                $this->reputation->reverseAcceptedAnswer($threadId, $previous, $actor->id(), 'accepted_answer_changed');
            }
            $outcome = $previous === null ? self::ACCEPTED : self::CHANGED;
            $this->threads->setAcceptedAnswer($threadId, $postId);
            $this->workflow->syncSolvedStatus($actor, $thread, true);

            $answerAuthorId = (int) $post['user_id'];
            if ($answerAuthorId !== (int) $thread['user_id']) {
                $this->reputation->apply(
                    $answerAuthorId,
                    (int) $thread['board_id'],
                    'accepted_answer',
                    $postId,
                    'accepted_answer:' . $threadId,
                    $this->solvedBonus,
                );
                // problem-solver / trusted-answerer derive from the now-updated count.
                $this->badges->evaluateForUser($answerAuthorId);
                $this->notifications->notifySolved($answerAuthorId, $actor->id(), $threadId, $postId);
            }

            $auditId = $this->log->log([
                'actor_id' => $actor->id(),
                'action' => 'thread.solved',
                'target_type' => 'thread',
                'target_id' => $threadId,
                'before' => ['accepted_answer_post_id' => $previous],
                'after' => ['accepted_answer_post_id' => $postId],
            ]);
            // An acceptance on a hidden or private board never becomes a
            // public event, even if someone changes visibility after commit.
            if ($thread['board_visibility'] !== 'public') {
                return null;
            }
            return [$auditId, (int) $thread['board_id'], $answerAuthorId, (bool) $post['is_anonymous']];
        });
        if ($result === null || $this->hooks === null) {
            return $outcome;
        }
        [$auditId, $boardId, $answerAuthorId, $anonymous] = $result;
        if (!$this->isPublicAcceptedAnswer($boardId, $threadId, $postId)) {
            return $outcome;
        }
        $this->hooks->emit('thread.solved', WebhookEvents::maskAnonymousAuthor([
            'thread_id' => $threadId,
            'post_id' => $postId,
            'board_id' => $boardId,
            'actor_id' => $actor->id(),
            'answer_author_id' => $answerAuthorId,
            'audit_id' => $auditId,
        ], $anonymous, ['answer_author_id'], ['actor_id']), 'thread:' . $threadId . ':solved:' . $postId . ':' . $auditId);
        return $outcome;
    }

    /**
     * What Undo would restore, for the member who accepted $acceptedPostId
     * while that is recent: the previous answer's post id, or null when the
     * topic had none. Returns null when there is nothing of theirs to undo.
     *
     * The answer comes from the audit row written with the accept, never from
     * the redirect: Undo means what the server recorded, and a later change by
     * anyone (a newer solved or unsolved row) ends the offer.
     *
     * @return array{restore: ?int}|null
     */
    public function undoFor(User $actor, int $threadId, ?int $acceptedPostId): ?array
    {
        if ($acceptedPostId === null) {
            return null;
        }
        $change = $this->log->latestSolvedChange($threadId);
        if ($change === null || $change['action'] !== 'thread.solved'
            || (int) ($change['actor_id'] ?? 0) !== $actor->id()
            || (int) $change['age_seconds'] > self::UNDO_WINDOW_SECONDS) {
            return null;
        }
        $after = json_decode((string) ($change['after_json'] ?? ''), true);
        $before = json_decode((string) ($change['before_json'] ?? ''), true);
        if (!is_array($after) || (int) ($after['accepted_answer_post_id'] ?? 0) !== $acceptedPostId) {
            return null;
        }
        $previous = is_array($before) && ($before['accepted_answer_post_id'] ?? null) !== null
            ? (int) $before['accepted_answer_post_id']
            : null;
        if ($previous === null) {
            return ['restore' => null];
        }
        // Restoring is another accept, so the earlier answer must still be one
        // the write path would take.
        $post = $this->posts->find($previous);
        if ($post === null || (int) $post['thread_id'] !== $threadId || (int) $post['is_deleted'] === 1
            || (int) $post['is_pending'] === 1 || (int) $post['is_op'] === 1) {
            return null;
        }
        return ['restore' => $previous];
    }

    /** Clear the accepted answer of $threadId. */
    public function unmark(User $actor, int $threadId): void
    {
        $this->db->transaction(function () use ($actor, $threadId): void {
            $thread = $this->lockTopic($actor, $threadId);
            if ($thread['accepted_answer_post_id'] === null) {
                return;
            }
            $previous = (int) $thread['accepted_answer_post_id'];
            $this->reputation->reverseAcceptedAnswer($threadId, $previous, $actor->id(), 'accepted_answer_changed');
            $this->threads->setAcceptedAnswer($threadId, null);
            $this->workflow->syncSolvedStatus($actor, $thread, false);
            // The Problem Solver badge is permanent — recognition isn't revoked.
            $this->log->log([
                'actor_id' => $actor->id(),
                'action' => 'thread.unsolved',
                'target_type' => 'thread',
                'target_id' => $threadId,
                'before' => ['accepted_answer_post_id' => $previous],
                'after' => ['accepted_answer_post_id' => null],
            ]);
        });
    }

    /** @return array<string,mixed> */
    private function lockTopic(User $actor, int $threadId): array
    {
        $this->writeGate->assertCanWrite($actor);
        $thread = $this->readService->loadForUser($actor, $threadId, true);
        $this->authorize($actor, $thread);
        if ((int) $thread['board_is_archived'] === 1) {
            throw new ForbiddenException('This board is archived and is read-only.');
        }
        return $thread;
    }

    /** @param array<string,mixed> $thread */
    private function authorize(User $actor, array $thread): void
    {
        $boardId = (int) $thread['board_id'];
        $threadAuthorId = (int) $thread['user_id'];
        $isOp = $threadAuthorId === $actor->id();
        $isMod = $actor->isAdmin()
            || $this->boardModerators->isModerator($boardId, $actor->id());
        if (!$this->gate()->allows(
            fn (): bool => $isOp || $isMod,
            $actor,
            Cap::THREAD_MARK_SOLVED,
            ['board_id' => $boardId, 'owner_id' => $threadAuthorId],
            'SolvedAnswerService::authorize',
        )) {
            throw new ForbiddenException('Only the topic author or a moderator can accept an answer.');
        }
    }

    private function isPublicAcceptedAnswer(int $boardId, int $threadId, int $postId): bool
    {
        // Recheck the board captured in the event, not just the topic's
        // current visibility. A moderator may have moved it after commit.
        return $this->db->fetchValue(
            "SELECT 1
             FROM threads t
             JOIN boards b ON b.id = t.board_id
             JOIN posts p ON p.thread_id = t.id AND t.accepted_answer_post_id = p.id
             WHERE b.id = ? AND t.id = ? AND p.id = ? AND b.visibility = 'public'
               AND t.is_pending = 0 AND t.is_deleted = 0
               AND p.is_pending = 0 AND p.is_deleted = 0",
            [$boardId, $threadId, $postId],
        ) !== false;
    }
}
