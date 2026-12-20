<?php

declare(strict_types=1);

namespace App\Service;

use App\Core\Database;
use App\Core\FeatureFlags;
use App\Core\ForbiddenException;
use App\Core\NotFoundException;
use App\Core\ValidationException;
use App\Domain\User;
use App\Repository\BoardMemberRepository;
use App\Repository\BoardModeratorRepository;
use App\Repository\ModerationLogRepository;
use App\Repository\ThreadAssignmentRepository;
use App\Repository\ThreadRepository;
use App\Repository\UserRepository;
use App\Security\AuthorityGate;
use App\Security\Cap;
use App\Security\WriteGate;

final class ThreadWorkflowService
{
    /** @var array<string,string> */
    public const STATUSES = [
        'open' => 'Open',
        'needs_answer' => 'Needs answer',
        'solved' => 'Solved',
        'decision_made' => 'Decision made',
        'archived' => 'Archived',
    ];

    /**
     * Reasons the forum records on its own status changes. History and the
     * moderation log store these codes; Status history shows the words, while a
     * member's typed reason is shown as typed.
     *
     * @var array<string,string>
     */
    private const SYSTEM_REASONS = [
        'accepted_answer' => 'Accepted an answer',
        'accepted_answer_cleared' => 'Cleared the accepted answer',
        'phase4_backfill' => 'Recorded when status history began',
    ];

    /** @param array<string,mixed> $event */
    public static function systemReasonLabel(array $event): ?string
    {
        $reason = (string) ($event['reason'] ?? '');
        $source = $event['reason_source'] ?? null;
        // Only migration 0048 wrote an initial event with no previous status.
        // A missing actor alone can also mean an account was deleted.
        $backfill = $source === null && $reason === 'phase4_backfill'
            && $event['actor_id'] === null && $event['previous_status'] === null;
        if ($source !== 'system' && !$backfill) {
            return null;
        }
        return self::SYSTEM_REASONS[$reason] ?? null;
    }

    public function __construct(
        private Database $db,
        private ThreadRepository $threads,
        private ThreadReadService $readService,
        private ThreadAssignmentRepository $assignments,
        private UserRepository $users,
        private BoardModeratorRepository $boardModerators,
        private BoardMemberRepository $boardMembers,
        private ModerationLogRepository $log,
        private WriteGate $writeGate,
        private FeatureFlags $flags,
        private ?AuthorityGate $authority = null,
    ) {
    }

    private function gate(): AuthorityGate
    {
        return $this->authority ?? AuthorityGate::legacy();
    }

    public function setStatus(User $actor, int $threadId, string $status, ?string $reason = null): void
    {
        $this->writeGate->assertCanWrite($actor);
        $this->db->transaction(function () use ($actor, $threadId, $status, $reason): void {
            $thread = $this->lockTopic($actor, $threadId);
            if (!isset(self::STATUSES[$status])) {
                throw new ValidationException(['status' => 'Choose a valid topic status.']);
            }
            $this->writeStatus($actor, $thread, $status, $reason, 'member');
        });
    }

    /**
     * @param array<string,mixed> $thread Current row locked by the caller.
     * @param 'member'|'system' $reasonSource
     */
    private function writeStatus(User $actor, array $thread, string $status, ?string $reason, string $reasonSource): void
    {
        $threadId = (int) $thread['id'];
        $this->authorizeStatus($actor, $thread, $status);

        $previous = (string) ($thread['status'] ?? 'open');
        if ($previous === $status) {
            return;
        }
        $reason = $this->cleanReason($reason);
        $this->threads->setStatus($threadId, $status, $actor->id());
        $this->threads->addStatusHistory($threadId, $actor->id(), $previous, $status, $reason, $reasonSource);
        $this->log->log([
            'actor_id' => $actor->id(),
            'action' => 'thread.status',
            'target_type' => 'thread',
            'target_id' => $threadId,
            'reason' => $reason,
            'before' => ['status' => $previous],
            'after' => ['status' => $status],
        ]);
    }

    /**
     * @internal Called within the authorized answer transaction.
     * @param array<string,mixed> $thread Topic locked by SolvedAnswerService.
     */
    public function syncSolvedStatus(User $actor, array $thread, bool $solved): void
    {
        // The accept-answer path (SolvedAnswerService) is gated by the `community`
        // flag, not topic_workflow, and reaches this service directly. Only project
        // the accepted-answer marker into the workflow status column when
        // topic_workflow is enabled, so disabling the flag freezes ALL workflow
        // status writes. RepairService::repairThreadStatuses() reconciles the
        // projection from accepted answers when the flag is (re-)enabled.
        if (!$this->flags->enabled('topic_workflow')) {
            return;
        }
        $current = (string) ($thread['status'] ?? 'open');
        if ($solved && in_array($current, ['open', 'needs_answer'], true)) {
            $this->writeStatus($actor, $thread, 'solved', 'accepted_answer', 'system');
        } elseif (!$solved && $current === 'solved') {
            $this->writeStatus($actor, $thread, 'open', 'accepted_answer_cleared', 'system');
        }
    }

    public function assign(User $actor, int $threadId, int $assigneeId, ?string $reason = null): void
    {
        $this->writeGate->assertCanWrite($actor);
        $this->db->transaction(function () use ($actor, $threadId, $assigneeId, $reason): void {
            $thread = $this->lockTopic($actor, $threadId);
            $assignee = $this->users->find($assigneeId);
            if ($assignee === null) {
                throw new NotFoundException('Assignee not found.');
            }
            $this->authorizeAssignment($actor, $thread, $assignee);
            $reason = $this->cleanReason($reason);

            $current = $this->assignments->current($threadId);
            $previousUserId = $current !== null ? (int) $current['assigned_user_id'] : null;
            if ($previousUserId === $assigneeId) {
                return;
            }
            $action = $previousUserId === null ? 'assign' : 'reassign';
            $this->assignments->assign($threadId, $assigneeId, $actor->id());
            $this->assignments->addHistory($threadId, $previousUserId, $assigneeId, $actor->id(), $action, $reason);
            $this->log->log([
                'actor_id' => $actor->id(),
                'action' => 'thread.assignment.' . $action,
                'target_type' => 'thread',
                'target_id' => $threadId,
                'reason' => $reason,
                'before' => ['assigned_user_id' => $previousUserId],
                'after' => ['assigned_user_id' => $assigneeId],
            ]);
        });
    }

    public function unassign(User $actor, int $threadId, ?string $reason = null): void
    {
        $this->writeGate->assertCanWrite($actor);
        $this->db->transaction(function () use ($actor, $threadId, $reason): void {
            $thread = $this->lockTopic($actor, $threadId);
            $current = $this->assignments->current($threadId);
            if ($current === null) {
                return;
            }
            $assignedUserId = (int) $current['assigned_user_id'];
            if (!$this->canUnassign($actor, $thread, $current)) {
                throw new ForbiddenException('You cannot unassign this topic.');
            }
            $reason = $this->cleanReason($reason);
            $this->assignments->unassign($threadId);
            $this->assignments->addHistory($threadId, $assignedUserId, null, $actor->id(), 'unassign', $reason);
            $this->log->log([
                'actor_id' => $actor->id(),
                'action' => 'thread.assignment.unassign',
                'target_type' => 'thread',
                'target_id' => $threadId,
                'reason' => $reason,
                'before' => ['assigned_user_id' => $assignedUserId],
                'after' => ['assigned_user_id' => null],
            ]);
        });
    }

    /** @return array<string,mixed>|null */
    public function currentAssignment(int $threadId): ?array
    {
        return $this->assignments->current($threadId);
    }

    /** @param array<string,mixed> $thread */
    public function canChangeStatus(User $actor, array $thread, string $status): bool
    {
        try {
            $this->authorizeStatus($actor, $thread, $status);
            return true;
        } catch (ForbiddenException) {
            return false;
        }
    }

    /** @param array<string,mixed> $thread */
    public function canSelfAssign(User $actor, array $thread): bool
    {
        $mode = (string) ($thread['assignment_mode'] ?? $thread['board_assignment_mode'] ?? 'off');
        return $mode === 'self' && $this->eligibleAssignee($actor->toArray(), (int) $thread['board_id']);
    }

    /** @param array<string,mixed> $thread */
    public function canStaffAssignThread(User $actor, array $thread): bool
    {
        $mode = (string) ($thread['assignment_mode'] ?? $thread['board_assignment_mode'] ?? 'off');
        return $mode === 'staff' && $this->canStaffAssign($actor, (int) $thread['board_id']);
    }

    public function canUnassign(User $actor, array $thread, array $assignment): bool
    {
        return empty($thread['board_is_archived']) && (
            (int) $assignment['assigned_user_id'] === $actor->id()
            || $this->canStaffAssign($actor, (int) $thread['board_id'])
        );
    }

    /** @return array<string,mixed> */
    private function lockTopic(User $actor, int $threadId): array
    {
        $thread = $this->readService->loadForUser($actor, $threadId, true);
        if ((int) $thread['board_is_archived'] === 1) {
            throw new ForbiddenException('This board is archived and is read-only.');
        }
        return $thread;
    }

    /**
     * [STATE-KEEP]: the status-vocabulary/transition rules below (which current
     * or target statuses require staff) are untouched — only the authority
     * predicate is routed through the gate. `$isStaff` (used by all three
     * guards) is already gate-routed transitively via canStaffAssign(), with
     * NO owner_id in its target — a board-only "is staff" check, so it cannot
     * let the OP slip through the two staff-only guards below. Only the final
     * guard (open/needs_answer/solved transitions) is a genuine dual-path
     * decision, so it alone gets its own gate call WITH owner_id, collapsing
     * the original `!$isOp && !$isStaff` into one resolver-backed call (De
     * Morgan's negation of the same expression, reframed as an "allows" test).
     *
     * @param array<string,mixed> $thread
     */
    private function authorizeStatus(User $actor, array $thread, string $status): void
    {
        $boardId = (int) $thread['board_id'];
        $threadAuthorId = (int) $thread['user_id'];
        $isOp = $threadAuthorId === $actor->id();
        $isStaff = $this->canStaffAssign($actor, $boardId);
        $current = (string) ($thread['status'] ?? 'open');
        if (in_array($current, ['decision_made', 'archived'], true) && !$isStaff) {
            throw new ForbiddenException('Only staff can change a staff-set topic status.');
        }
        if ($status === 'decision_made' || $status === 'archived') {
            if (!$isStaff) {
                throw new ForbiddenException('Only staff can set that topic status.');
            }
            return;
        }
        if (!$this->gate()->allows(
            fn (): bool => $isOp || $isStaff,
            $actor,
            Cap::THREAD_MANAGE_WORKFLOW,
            ['board_id' => $boardId, 'owner_id' => $threadAuthorId],
            'ThreadWorkflowService::authorizeStatus',
        )) {
            throw new ForbiddenException('Only the topic author or a moderator can change topic status.');
        }
    }

    /** @param array<string,mixed> $thread @param array<string,mixed> $assignee */
    private function authorizeAssignment(User $actor, array $thread, array $assignee): void
    {
        $mode = (string) ($thread['board_assignment_mode'] ?? 'off');
        if ($mode === 'off') {
            throw new ForbiddenException('Assignment is not enabled for this board.');
        }
        $assigneeId = (int) $assignee['id'];
        if (!$this->eligibleAssignee($assignee, (int) $thread['board_id'])) {
            throw new ValidationException(['assignee' => 'That member is not eligible for this board.']);
        }
        if ($mode === 'self' && $actor->id() === $assigneeId) {
            return;
        }
        if ($mode === 'staff' && $this->canStaffAssign($actor, (int) $thread['board_id'])) {
            return;
        }
        throw new ForbiddenException('You cannot assign this topic.');
    }

    /**
     * Board-only "is staff" check (no owner_id) — used both directly (assign/
     * unassign flows) and as the staff half of authorizeStatus's dual-path
     * decision. Deliberately NOT passed an owner_id: this must stay a pure
     * staff predicate so the two staff-only guards in authorizeStatus can't be
     * satisfied by a thread's own author.
     */
    private function canStaffAssign(User $actor, int $boardId): bool
    {
        return $this->gate()->allows(
            fn (): bool => $actor->isAdmin() || $this->boardModerators->isModerator($boardId, $actor->id()),
            $actor,
            Cap::THREAD_MANAGE_WORKFLOW,
            ['board_id' => $boardId],
            'ThreadWorkflowService::canStaffAssign',
        );
    }

    /** @param array<string,mixed> $assignee */
    private function eligibleAssignee(array $assignee, int $boardId): bool
    {
        if (($assignee['status'] ?? 'active') !== 'active') {
            return false;
        }
        if (($assignee['role'] ?? 'user') === 'admin') {
            return true;
        }
        $boardVisibility = (string) ($this->db->fetchValue('SELECT visibility FROM boards WHERE id = ?', [$boardId]) ?: 'public');
        if ($boardVisibility !== 'private') {
            return true;
        }
        return $this->boardMembers->isMember($boardId, (int) $assignee['id']);
    }

    private function cleanReason(?string $reason): ?string
    {
        $reason = trim((string) $reason);
        return $reason === '' ? null : mb_substr($reason, 0, 255);
    }
}
