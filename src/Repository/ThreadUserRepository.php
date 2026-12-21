<?php

declare(strict_types=1);

namespace App\Repository;

use App\Core\Database;
use App\Support\InboxView;

/**
 * Per-user thread state (P2-01): read position + star, plus unread derivation
 * and the personal Inbox queries.
 *
 * Unread model (DECISIONS §3): last_read_post_id identifies the per-thread
 * cursor. Its post's (created_at, id) tuple is compared to the thread's canonical
 * (last_post_at, last_post_id) tuple, matching render order even after merges.
 * Threads with no thread_user row are unread only when their last activity is
 * after the launch cutover (settings.engagement_cutover_at) — this avoids a
 * historical-unread flood (PHASE_2_PLAN §7.2). A far-future cutover (the unset
 * default) means no-row threads read as read until the operator stamps launch.
 */
final class ThreadUserRepository
{
    /** Sentinel used when no cutover is configured: nothing historical is unread. */
    public const NO_CUTOVER = '9999-12-31 23:59:59';

    private const FOLLOWED_TAGS = " FROM follows ft
        JOIN tags tg ON tg.id = ft.target_id AND tg.is_enabled = 1 AND tg.visibility = 'public'
        JOIN thread_tags tt ON tt.tag_id = tg.id ";

    public function __construct(private Database $db, private bool $tagsEnabled = true)
    {
    }

    /** @return array<string,mixed>|null */
    public function find(int $userId, int $threadId): ?array
    {
        return $this->db->fetch(
            'SELECT * FROM thread_user WHERE user_id = ? AND thread_id = ?',
            [$userId, $threadId],
        );
    }

    /**
     * Advance to a live post in this thread. Never regresses in chronological
     * render order, even when the later post has a numerically smaller id.
     */
    public function markRead(int $userId, int $threadId, int $postId): void
    {
        $this->db->transaction(function () use ($userId, $threadId, $postId): void {
            $candidate = $this->db->fetch(
                'SELECT id, created_at
                 FROM posts
                 WHERE id = ? AND thread_id = ? AND is_deleted = 0 AND is_pending = 0',
                [$postId, $threadId],
            );
            if ($candidate === null) {
                return;
            }

            // Ensure a row exists without changing an existing cursor or star.
            $this->db->run(
                'INSERT INTO thread_user (user_id, thread_id, last_read_post_id, is_starred)
                 VALUES (:uid, :tid, :pid, 0)
                 ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)',
                ['uid' => $userId, 'tid' => $threadId, 'pid' => $postId],
                ['thread_user'],
            );
            $current = $this->db->fetch(
                'SELECT tu.last_read_post_id, current_post.id AS current_id,
                        current_post.created_at AS current_created_at
                 FROM thread_user tu
                 LEFT JOIN posts current_post
                   ON current_post.id = tu.last_read_post_id
                  AND current_post.thread_id = tu.thread_id
                  AND current_post.is_deleted = 0
                  AND current_post.is_pending = 0
                 WHERE tu.user_id = ? AND tu.thread_id = ?
                 FOR UPDATE',
                [$userId, $threadId],
            );

            $currentId = (int) ($current['current_id'] ?? 0);
            $currentAt = (string) ($current['current_created_at'] ?? '');
            $candidateId = (int) $candidate['id'];
            $candidateAt = (string) $candidate['created_at'];
            if (
                $currentId <= 0
                || $candidateAt > $currentAt
                || ($candidateAt === $currentAt && $candidateId > $currentId)
            ) {
                $this->db->run(
                    'UPDATE thread_user SET last_read_post_id = ? WHERE user_id = ? AND thread_id = ?',
                    [$candidateId, $userId, $threadId],
                    ['thread_user'],
                );
            }
        }, ['thread_user']);
    }

    /**
     * Push the thread back to unread by hand — the board row's read marker.
     *
     * markRead() cannot be reused in reverse: it is monotonic by construction
     * (GREATEST), so asking it for a lower watermark silently no-ops. This
     * clears the watermark instead, and INSERTs the row when none exists —
     * deleting the row would fall the thread back to the engagement cutover,
     * which on a default install reads as *read* and would invert the action.
     */
    public function markUnread(int $userId, int $threadId): void
    {
        $this->db->run(
            'INSERT INTO thread_user (user_id, thread_id, last_read_post_id, is_starred)
             VALUES (:uid, :tid, NULL, 0)
             ON DUPLICATE KEY UPDATE last_read_post_id = NULL',
            ['uid' => $userId, 'tid' => $threadId],
        );
    }

    /**
     * Make $postId the first unread post of the topic for this reader — the
     * post menu's "Mark unread from here" (thread-view audit U9). The read
     * position goes to the live post just before it in reading order
     * (created_at, then id, as markRead() compares them), wherever the reader
     * had got to, or is cleared when $postId is the topic's first live post,
     * which leaves the whole topic unread as markUnread() does. A post that is
     * not live in this topic changes nothing and returns false.
     */
    public function markUnreadFrom(int $userId, int $threadId, int $postId): bool
    {
        return $this->db->transaction(function () use ($userId, $threadId, $postId): bool {
            $target = $this->db->fetch(
                'SELECT id, created_at
                 FROM posts
                 WHERE id = ? AND thread_id = ? AND is_deleted = 0 AND is_pending = 0',
                [$postId, $threadId],
            );
            if ($target === null) {
                return false;
            }
            $before = $this->db->fetchValue(
                'SELECT id
                 FROM posts
                 WHERE thread_id = ? AND is_deleted = 0 AND is_pending = 0
                   AND (created_at < ? OR (created_at = ? AND id < ?))
                 ORDER BY created_at DESC, id DESC
                 LIMIT 1',
                [$threadId, $target['created_at'], $target['created_at'], (int) $target['id']],
            );
            $this->db->run(
                'INSERT INTO thread_user (user_id, thread_id, last_read_post_id, is_starred)
                 VALUES (?, ?, ?, 0)
                 ON DUPLICATE KEY UPDATE last_read_post_id = VALUES(last_read_post_id)',
                [$userId, $threadId, $before === false ? null : (int) $before],
                ['thread_user'],
            );
            return true;
        }, ['thread_user']);
    }

    /**
     * Clear every unread topic on one board in a single statement. Still
     * Threads with no posts at all carry no watermark to advance to. The
     * denormalised `threads.last_post_id` is already the canonical tuple endpoint,
     * so an explicit mark-all-read sets that endpoint directly rather than using
     * numeric-id GREATEST semantics.
     */
    public function markBoardRead(int $userId, int $boardId): void
    {
        $this->db->run(
            'INSERT INTO thread_user (user_id, thread_id, last_read_post_id, is_starred)
             SELECT :uid, t.id, t.last_post_id, 0
             FROM threads t
             WHERE t.board_id = :bid
               AND t.is_deleted = 0
               AND t.is_pending = 0
               AND t.last_post_id IS NOT NULL
             ON DUPLICATE KEY UPDATE last_read_post_id = VALUES(last_read_post_id)',
            ['uid' => $userId, 'bid' => $boardId],
        );
    }

    /**
     * Unread topics on one board, for the board page's own count.
     *
     * Deliberately NOT unreadCount()'s predicate: this counts exactly the rows
     * unreadFlags() puts a dot on, so the header's number always equals the
     * dots below it. Board visibility is already settled by the caller's read
     * gate, and a muted board still shows its own unread state to a reader who
     * has navigated to it.
     */
    public function unreadCountForBoard(int $userId, int $boardId, string $cutover): int
    {
        return (int) $this->db->fetchValue(
            'SELECT COUNT(*)
             FROM threads t
             LEFT JOIN thread_user tu ON tu.thread_id = t.id AND tu.user_id = ?
             LEFT JOIN posts read_post
               ON read_post.id = tu.last_read_post_id
              AND read_post.thread_id = t.id
              AND read_post.is_deleted = 0
              AND read_post.is_pending = 0
             WHERE t.board_id = ?
               AND t.is_deleted = 0
               AND t.is_pending = 0
               AND (' . $this->unreadStateSql() . ')',
            [$userId, $boardId, $cutover],
        );
    }

    public function isStarred(int $userId, int $threadId): bool
    {
        return (int) $this->db->fetchValue(
            'SELECT is_starred FROM thread_user WHERE user_id = ? AND thread_id = ?',
            [$userId, $threadId],
        ) === 1;
    }

    public function setStar(int $userId, int $threadId, bool $starred): void
    {
        $this->db->run(
            'INSERT INTO thread_user (user_id, thread_id, is_starred)
             VALUES (:uid, :tid, :star)
             ON DUPLICATE KEY UPDATE is_starred = VALUES(is_starred)',
            ['uid' => $userId, 'tid' => $threadId, 'star' => $starred ? 1 : 0],
        );
    }

    /** Deadline and manual hiding are mutually exclusive; restoring clears both. */
    public function setSnooze(int $userId, int $threadId, ?string $until, bool $indefinite = false): void
    {
        $this->db->run(
            'INSERT INTO thread_user (user_id, thread_id, snoozed_until, snoozed_indefinitely)
             VALUES (:uid, :tid, :until_at, :indefinite)
             ON DUPLICATE KEY UPDATE snoozed_until = VALUES(snoozed_until),
                 snoozed_indefinitely = VALUES(snoozed_indefinitely)',
            ['uid' => $userId, 'tid' => $threadId, 'until_at' => $indefinite ? null : $until, 'indefinite' => $indefinite ? 1 : 0],
        );
    }

    /** Idempotent toggle; returns the resulting starred state. */
    public function toggleStar(int $userId, int $threadId): bool
    {
        $this->db->run(
            'INSERT INTO thread_user (user_id, thread_id, is_starred)
             VALUES (:uid, :tid, 1)
             ON DUPLICATE KEY UPDATE is_starred = 1 - is_starred',
            ['uid' => $userId, 'tid' => $threadId],
        );
        return $this->isStarred($userId, $threadId);
    }

    /**
     * Unread flags for a set of threads (annotates board/thread lists).
     *
     * @param list<int> $threadIds
     * @return array<int,bool> thread_id => is_unread
     */
    public function unreadFlags(int $userId, array $threadIds, string $cutover): array
    {
        $threadIds = array_values(array_unique(array_map('intval', $threadIds)));
        if ($threadIds === []) {
            return [];
        }
        $place = implode(',', array_fill(0, count($threadIds), '?'));
        $rows = $this->db->fetchAll(
            "SELECT t.id,
                    " . $this->unreadStateSql() . " AS is_unread
             FROM threads t
             LEFT JOIN thread_user tu ON tu.thread_id = t.id AND tu.user_id = ?
             LEFT JOIN posts read_post
               ON read_post.id = tu.last_read_post_id
              AND read_post.thread_id = t.id
              AND read_post.is_deleted = 0
              AND read_post.is_pending = 0
             WHERE t.id IN ($place) AND t.is_pending = 0",
            array_merge([$cutover, $userId], $threadIds),
        );
        $map = [];
        foreach ($rows as $r) {
            $map[(int) $r['id']] = (int) $r['is_unread'] === 1;
        }
        return $map;
    }

    /** Total unread threads for the bell/inbox badge, read-gated by board visibility. */
    public function unreadCount(int $userId, bool $isAdmin, string $cutover, bool $workflowEnabled = true): int
    {
        [$visSql, $visParams] = $this->visibility($isAdmin, $userId);
        return (int) $this->db->fetchValue(
            "SELECT COUNT(*)
             FROM threads t
             JOIN boards b ON b.id = t.board_id
             LEFT JOIN thread_user tu ON tu.thread_id = t.id AND tu.user_id = ?
             LEFT JOIN posts read_post
               ON read_post.id = tu.last_read_post_id
              AND read_post.thread_id = t.id
              AND read_post.is_deleted = 0
              AND read_post.is_pending = 0
             LEFT JOIN user_board_prefs ubp ON ubp.user_id = ? AND ubp.board_id = t.board_id
             WHERE t.is_deleted = 0
               AND t.is_pending = 0
               AND ($visSql)
               " . $this->unreadQueueFragment($workflowEnabled),
            array_merge([$userId, $userId], $visParams, [$cutover]),
        );
    }

    /**
     * The topic the Inbox's Unread view lists first, leaving out $exceptThreadId,
     * for the "Next unread" link at the end of a topic (thread-view audit O3).
     * The same board-visibility gate, unread predicate (mutes and snoozes
     * included) and order as inbox() with the 'unread' scope and the 'active'
     * order. Limit before counting so only the winning topic's live posts
     * are scanned. A missing or invalid cursor starts at the beginning.
     *
     * @return array{id:int,title:string,slug:string,unread_count:int}|null
     */
    public function nextUnread(int $userId, bool $isAdmin, string $cutover, int $exceptThreadId, bool $workflowEnabled = true): ?array
    {
        [$visSql, $visParams] = $this->visibility($isAdmin, $userId);
        $row = $this->db->fetch(
            "SELECT candidate.id, candidate.title, candidate.slug,
                    (SELECT COUNT(*) FROM posts p
                     WHERE p.thread_id = candidate.id
                       AND p.is_deleted = 0
                       AND p.is_pending = 0
                       AND (candidate.read_id IS NULL
                            OR p.created_at > candidate.read_at
                            OR (p.created_at = candidate.read_at AND p.id > candidate.read_id))
                    ) AS unread_count
             FROM (
                 SELECT t.id, t.title, t.slug, read_post.id AS read_id, read_post.created_at AS read_at
                 FROM threads t
                 JOIN boards b ON b.id = t.board_id
                 LEFT JOIN thread_user tu ON tu.thread_id = t.id AND tu.user_id = ?
                 LEFT JOIN posts read_post
                   ON read_post.id = tu.last_read_post_id
                  AND read_post.thread_id = t.id
                  AND read_post.is_deleted = 0
                  AND read_post.is_pending = 0
                 LEFT JOIN user_board_prefs ubp ON ubp.user_id = ? AND ubp.board_id = t.board_id
                 WHERE t.is_deleted = 0
                   AND t.is_pending = 0
                   AND t.id <> ?
                   AND ($visSql)
                   " . $this->unreadQueueFragment($workflowEnabled) . "
                 ORDER BY " . $this->orderFragment('active') . "
                 LIMIT 1
             ) candidate",
            array_merge([$userId, $userId, $exceptThreadId], $visParams, [$cutover]),
        );
        return $row === null ? null : [
            'id' => (int) $row['id'],
            'title' => (string) $row['title'],
            'slug' => (string) $row['slug'],
            'unread_count' => (int) $row['unread_count'],
        ];
    }

    /**
     * One bulk unread aggregate for the shared board rail. It deliberately uses
     * the exact Inbox-unread predicate, including active snoozes and board mute,
     * so the topbar total equals the aggregate across unique boards. Personal
     * shortcuts can repeat a board's pill without adding to the queue total.
     *
     * @return array<int,int> board_id => unread count (zero rows omitted)
     */
    public function unreadCountsByBoard(
        int $userId,
        bool $isAdmin,
        string $cutover,
        bool $workflowEnabled = true,
    ): array {
        [$visSql, $visParams] = $this->visibility($isAdmin, $userId);
        $rows = $this->db->fetchAll(
            "SELECT t.board_id, COUNT(*) AS unread_count
             FROM threads t
             JOIN boards b ON b.id = t.board_id
             LEFT JOIN thread_user tu ON tu.thread_id = t.id AND tu.user_id = ?
             LEFT JOIN posts read_post
               ON read_post.id = tu.last_read_post_id
              AND read_post.thread_id = t.id
              AND read_post.is_deleted = 0
              AND read_post.is_pending = 0
             LEFT JOIN user_board_prefs ubp ON ubp.user_id = ? AND ubp.board_id = t.board_id
             WHERE t.is_deleted = 0
               AND t.is_pending = 0
               AND ($visSql)
               " . $this->unreadQueueFragment($workflowEnabled) . '
             GROUP BY t.board_id
             ORDER BY t.board_id',
            array_merge([$userId, $userId], $visParams, [$cutover]),
        );

        $counts = [];
        foreach ($rows as $row) {
            $count = (int) $row['unread_count'];
            if ($count > 0) {
                $counts[(int) $row['board_id']] = $count;
            }
        }
        return $counts;
    }

    /**
     * One page of the personal Inbox. Phase 4 adds workflow filters while
     * preserving the same board-visibility gate. Normal filters exclude active
     * snoozes; the snoozed filter is the explicit personal recovery view.
     *
     * @return array<int,array<string,mixed>> threads + unread/star/queue flags
     */
    public function inbox(
        int $userId,
        string $scope,
        string $order,
        bool $isAdmin,
        string $cutover,
        int $limit,
        int $offset,
        bool $workflowEnabled = true,
        bool $mentionsEnabled = true,
    ): array
    {
        $scope = in_array($scope, InboxView::SCOPES, true) ? $scope : 'for_you';
        $order = in_array($order, InboxView::ORDERS, true) ? $order : 'active';
        $limit = max(1, $limit);
        $offset = max(0, $offset);
        // Param order follows SQL text order: SELECT unread cases (two cutovers),
        // JOIN (userId for thread state + board preference), WHERE visibility,
        // then filter.
        $params = [$cutover, $cutover, $userId, $userId];
        [$visSql, $visParams] = $this->visibility($isAdmin, $userId);
        foreach ($visParams as $p) {
            $params[] = $p;
        }
        [$where] = $this->filterFragment(
            $scope,
            $userId,
            $cutover,
            $params,
            $workflowEnabled,
            $mentionsEnabled,
        );

        $rows = $this->db->fetchAll(
            "SELECT t.*, b.slug AS board_slug, b.name AS board_name, b.visibility AS board_visibility,
                    au.username AS author_username, au.display_name AS author_display_name,
                    au.role AS author_role, au.avatar_path AS author_avatar_path,
                    COALESCE(op.is_anonymous, 0) AS op_is_anonymous,
                    op.body AS excerpt_body, op.body_html AS excerpt_html,
                    (SELECT COUNT(*) FROM reactions commend
                       WHERE commend.post_id = op.id
                         AND commend.user_id <> op.user_id) AS commend_count,
                    COALESCE(tu.is_starred, 0) AS is_starred,
                    tu.snoozed_until AS snoozed_until,
                    COALESCE(tu.snoozed_indefinitely, 0) AS snoozed_indefinitely,
                    ta.assigned_user_id,
                    assignee.username AS assigned_username,
                    assignee.display_name AS assigned_display_name,
                     " . $this->unreadStateSql() . " AS is_unread,
                    " . $this->inboxUnreadStateSql($workflowEnabled) . " AS is_inbox_unread
             FROM threads t
             JOIN boards b ON b.id = t.board_id
             JOIN users au ON au.id = t.user_id
             LEFT JOIN posts op
               ON op.thread_id = t.id
              AND op.is_op = 1
              AND op.is_deleted = 0
              AND op.is_pending = 0
             LEFT JOIN thread_user tu ON tu.thread_id = t.id AND tu.user_id = ?
             LEFT JOIN posts read_post
               ON read_post.id = tu.last_read_post_id
              AND read_post.thread_id = t.id
              AND read_post.is_deleted = 0
              AND read_post.is_pending = 0
             LEFT JOIN user_board_prefs ubp ON ubp.user_id = ? AND ubp.board_id = t.board_id
             LEFT JOIN thread_assignments ta ON ta.thread_id = t.id
             LEFT JOIN users assignee ON assignee.id = ta.assigned_user_id
             WHERE t.is_deleted = 0
               AND t.is_pending = 0
               AND ($visSql)
               $where
             ORDER BY " . $this->orderFragment($order) . "
             LIMIT " . $limit . ' OFFSET ' . $offset,
            $params,
        );

        if (!$workflowEnabled) {
            // A rollback must suppress retained workflow state from every Inbox
            // presentation, not merely remove its filters. Accepted answers and
            // pin/lock remain core topic state and intentionally survive it.
            foreach ($rows as &$row) {
                $row['status'] = $row['accepted_answer_post_id'] !== null ? 'solved' : 'open';
                $row['snoozed_until'] = null;
                $row['snoozed_indefinitely'] = 0;
                $row['assigned_user_id'] = null;
                $row['assigned_username'] = null;
                $row['assigned_display_name'] = null;
            }
            unset($row);
        }

        if ($scope === 'for_you') {
            $rows = $this->annotateForYouReasons($userId, $rows, $workflowEnabled, $mentionsEnabled);
        }

        return $rows;
    }

    public function countInbox(
        int $userId,
        string $scope,
        string $order,
        bool $isAdmin,
        string $cutover,
        bool $workflowEnabled = true,
        bool $mentionsEnabled = true,
    ): int
    {
        $scope = in_array($scope, InboxView::SCOPES, true) ? $scope : 'for_you';
        $order = in_array($order, InboxView::ORDERS, true) ? $order : 'active';
        $params = [$userId, $userId]; // thread-state + board-preference JOINs
        [$visSql, $visParams] = $this->visibility($isAdmin, $userId);
        foreach ($visParams as $p) {
            $params[] = $p;
        }
        [$where] = $this->filterFragment(
            $scope,
            $userId,
            $cutover,
            $params,
            $workflowEnabled,
            $mentionsEnabled,
        );
        return (int) $this->db->fetchValue(
            "SELECT COUNT(*)
             FROM threads t
             JOIN boards b ON b.id = t.board_id
             LEFT JOIN thread_user tu ON tu.thread_id = t.id AND tu.user_id = ?
             LEFT JOIN posts read_post
               ON read_post.id = tu.last_read_post_id
              AND read_post.thread_id = t.id
              AND read_post.is_deleted = 0
              AND read_post.is_pending = 0
             LEFT JOIN user_board_prefs ubp ON ubp.user_id = ? AND ubp.board_id = t.board_id
             WHERE t.is_deleted = 0
               AND t.is_pending = 0
               AND ($visSql)
               $where",
            $params,
        );
    }

    /**
     * All scope counts in one read-gated aggregate. The scope menu carries a
     * count beside every available lens; issuing the complex Inbox predicate a
     * dozen times would turn one page view into a dozen table walks.
     *
     * @return array<string,int>
     */
    public function countInboxScopes(
        int $userId,
        bool $isAdmin,
        string $cutover,
        bool $workflowEnabled = true,
        bool $mentionsEnabled = true,
    ): array {
        $selects = [];
        $params = [];
        foreach (InboxView::SCOPES as $scope) {
            $scopeParams = [];
            [$where] = $this->filterFragment(
                $scope,
                $userId,
                $cutover,
                $scopeParams,
                $workflowEnabled,
                $mentionsEnabled,
            );
            $selects[] = "SUM(CASE WHEN (1 = 1 $where) THEN 1 ELSE 0 END) AS $scope";
            array_push($params, ...$scopeParams);
        }

        [$visSql, $visParams] = $this->visibility($isAdmin, $userId);
        array_push($params, $userId, $userId, ...$visParams);
        $row = $this->db->fetch(
            'SELECT ' . implode(",\n                    ", $selects) . '
             FROM threads t
             JOIN boards b ON b.id = t.board_id
             LEFT JOIN thread_user tu ON tu.thread_id = t.id AND tu.user_id = ?
             LEFT JOIN posts read_post
               ON read_post.id = tu.last_read_post_id
              AND read_post.thread_id = t.id
              AND read_post.is_deleted = 0
              AND read_post.is_pending = 0
             LEFT JOIN user_board_prefs ubp ON ubp.user_id = ? AND ubp.board_id = t.board_id
             WHERE t.is_deleted = 0
               AND t.is_pending = 0
               AND (' . $visSql . ')',
            $params,
        ) ?? [];

        $counts = [];
        foreach (InboxView::SCOPES as $scope) {
            $counts[$scope] = (int) ($row[$scope] ?? 0);
        }
        return $counts;
    }

    /** Every order keeps pinned topics first, then applies its independent axis. */
    private function orderFragment(string $order): string
    {
        return match ($order) {
            'newest' => 't.is_pinned DESC, t.created_at DESC, t.id DESC',
            'commended' => 't.is_pinned DESC, commend_count DESC, t.last_post_at DESC, t.id DESC',
            default => 't.is_pinned DESC, t.last_post_at DESC, t.id DESC',
        };
    }

    /**
     * Scope predicate and its legacy order hint, appending any bound params (in
     * SQL text order) to $params by reference. Canonical Inbox callers apply
     * their independent order through orderFragment().
     *
     * @param list<mixed> $params
     * @return array{0:string,1:string}
     */
    private function filterFragment(
        string $filter,
        int $userId,
        string $cutover,
        array &$params,
        bool $workflowEnabled,
        bool $mentionsEnabled,
    ): array
    {
        $visible = $this->normalInboxVisibility($workflowEnabled);
        switch ($filter) {
            case 'for_you':
                $signals = [];
                if ($workflowEnabled) {
                    $signals[] = 'EXISTS (SELECT 1 FROM thread_assignments xa WHERE xa.thread_id = t.id AND xa.assigned_user_id = ' . (int) $userId . ')';
                }
                if ($mentionsEnabled) {
                    $signals[] = $this->notificationSignal($userId, 'mention');
                }
                $signals[] = $this->notificationSignal($userId, 'reply');
                $signals[] = $this->threadSubscriptionSignal($userId);
                $signals[] = $this->boardSubscriptionSignal($userId);
                $signals[] = 'COALESCE(tu.is_starred, 0) = 1';
                $signals[] = 'EXISTS (SELECT 1 FROM follows fb WHERE fb.user_id = ' . (int) $userId . " AND fb.target_type = 'board' AND fb.target_id = t.board_id)";
                if ($this->tagsEnabled) { $signals[] = $this->followedTagSignal($userId); }
                return [
                    $visible . ' AND (' . implode("\n                        OR ", $signals) . ')',
                    $this->forYouOrder($userId, $workflowEnabled, $mentionsEnabled),
                ];
            case 'mentions':
                if (!$mentionsEnabled) {
                    return ['AND 1 = 0', 't.last_post_at DESC, t.id DESC'];
                }
                return [
                    $visible . ' AND ' . $this->notificationSignal($userId, 'mention'),
                    't.last_post_at DESC, t.id DESC',
                ];
            case 'replies':
                return [$visible . ' AND ' . $this->notificationSignal($userId, 'reply'), 't.last_post_at DESC, t.id DESC'];
            case 'watching':
                return [
                    $visible . ' AND ' . $this->effectiveSubscriptionSignal($userId),
                    't.last_post_at DESC, t.id DESC',
                ];
            case 'needs_answer':
                if (!$workflowEnabled) {
                    return ['AND 1 = 0', 't.last_post_at DESC, t.id DESC'];
                }
                return [$visible . " AND (t.status = 'needs_answer' OR t.reply_count = 0)", 't.last_post_at DESC, t.id DESC'];
            case 'assigned':
                if (!$workflowEnabled) {
                    return ['AND 1 = 0', 't.last_post_at DESC, t.id DESC'];
                }
                return [
                    $visible . ' AND EXISTS (SELECT 1 FROM thread_assignments xa WHERE xa.thread_id = t.id AND xa.assigned_user_id = ' . (int) $userId . ')',
                    't.last_post_at DESC, t.id DESC',
                ];
            case 'decisions':
                if (!$workflowEnabled) {
                    return ['AND 1 = 0', 't.last_post_at DESC, t.id DESC'];
                }
                return [$visible . " AND t.status = 'decision_made'", 't.status_changed_at DESC, t.id DESC'];
            case 'solved':
                if (!$workflowEnabled) {
                    return ['AND 1 = 0', 't.last_post_at DESC, t.id DESC'];
                }
                return [$visible . " AND t.status = 'solved'", 't.status_changed_at DESC, t.id DESC'];
            case 'snoozed':
                if (!$workflowEnabled) {
                    return ['AND 1 = 0', 't.last_post_at DESC, t.id DESC'];
                }
                return [
                    'AND (COALESCE(tu.snoozed_indefinitely, 0) = 1 OR tu.snoozed_until > UTC_TIMESTAMP())',
                    'tu.snoozed_until ASC, t.last_post_at DESC, t.id DESC',
                ];
            case 'drafts':
                return ['AND 1 = 0', 't.last_post_at DESC, t.id DESC'];
            case 'starred':
                return [$visible . ' AND COALESCE(tu.is_starred, 0) = 1', 't.last_post_at DESC, t.id DESC'];
            case 'mine':
                $params[] = $userId;
                return [$visible . ' AND t.user_id = ?', 't.created_at DESC, t.id DESC'];
            case 'unanswered':
                return [$visible . ' AND t.reply_count = 0', 't.created_at DESC, t.id DESC'];
            case 'newest':
                return [$visible, 't.created_at DESC, t.id DESC'];
            case 'unread':
                $params[] = $cutover;
                return [
                    $this->unreadQueueFragment($workflowEnabled),
                    't.last_post_at DESC, t.id DESC',
                ];
            default: // active
                return [$visible, 't.is_pinned DESC, t.last_post_at DESC, t.id DESC'];
        }
    }

    private function forYouOrder(int $userId, bool $workflowEnabled, bool $mentionsEnabled): string
    {
        $uid = (int) $userId;
        $weights = [];
        if ($workflowEnabled) {
            $weights[] = "CASE WHEN EXISTS (SELECT 1 FROM thread_assignments xa WHERE xa.thread_id = t.id AND xa.assigned_user_id = $uid) THEN 90 ELSE 0 END";
        }
        if ($mentionsEnabled) {
            $weights[] = 'CASE WHEN ' . $this->notificationSignal($userId, 'mention') . ' THEN 80 ELSE 0 END';
        }
        $weights[] = 'CASE WHEN ' . $this->notificationSignal($userId, 'reply') . ' THEN 70 ELSE 0 END';
        $weights[] = 'CASE WHEN ' . $this->threadSubscriptionSignal($userId) . ' THEN 60 ELSE 0 END';
        $weights[] = 'CASE WHEN ' . $this->boardSubscriptionSignal($userId) . ' THEN 50 ELSE 0 END';
        $weights[] = 'CASE WHEN COALESCE(tu.is_starred, 0) = 1 THEN 40 ELSE 0 END';
        $weights[] = "CASE WHEN EXISTS (SELECT 1 FROM follows fb WHERE fb.user_id = $uid AND fb.target_type = 'board' AND fb.target_id = t.board_id) THEN 30 ELSE 0 END";
        if ($this->tagsEnabled) { $weights[] = 'CASE WHEN ' . $this->followedTagSignal($userId) . ' THEN 20 ELSE 0 END'; }
        return '(' . implode("\n                + ", $weights) . ') DESC, t.last_post_at DESC, t.id DESC';
    }

    private function followedTagSignal(int $userId): string
    {
        return "(b.tags_enabled = 1 AND b.visibility <> 'hidden' AND EXISTS (SELECT 1" . self::FOLLOWED_TAGS .
            "WHERE ft.user_id = $userId AND ft.target_type = 'tag' AND tt.thread_id = t.id))";
    }

    /**
     * Attach the top deterministic reason label shown by the UI. Page-size
     * bounded, and every check stays inside the same read-gated result set.
     *
     * `for_you_reason_kind` names the reason for the row's mark: assigned,
     * mention, reply, watched_topic, watched_board, starred, followed_board,
     * followed_tag, or '' when there is none.
     *
     * `for_you_reason_direct` marks the three reasons that call on the member
     * personally — an assignment, a mention, a reply to their topic. Only those
     * take the gold cue in the queue; a subscription the member set up once
     * (watching, following, starring) states its reason quietly, so gold still
     * marks where to look when every For You row carries a reason.
     *
     * @param array<int,array<string,mixed>> $rows
     * @return array<int,array<string,mixed>>
     */
    private function annotateForYouReasons(int $userId, array $rows, bool $workflowEnabled, bool $mentionsEnabled): array
    {
        $names = [];
        if ($this->tagsEnabled && $rows !== []) {
            $ids = array_column($rows, 'id');
            $slots = implode(',', array_fill(0, count($ids), '?'));
            $matches = $this->db->fetchAll('SELECT tt.thread_id, MIN(tg.name) AS name' . self::FOLLOWED_TAGS .
                "JOIN threads t ON t.id = tt.thread_id JOIN boards b ON b.id = t.board_id
                 WHERE ft.user_id = ? AND ft.target_type = 'tag' AND tt.thread_id IN ($slots)
                   AND b.tags_enabled = 1 AND b.visibility <> 'hidden' GROUP BY tt.thread_id", [$userId, ...$ids]);
            $names = array_column($matches, 'name', 'thread_id');
        }
        foreach ($rows as &$row) {
            $threadId = (int) $row['id'];
            $row['for_you_reason_direct'] = true;
            if ($workflowEnabled && (int) ($row['assigned_user_id'] ?? 0) === $userId) {
                $row['for_you_reason'] = 'Assigned to you';
                $row['for_you_reason_kind'] = 'assigned';
                continue;
            }
            if ($mentionsEnabled && $this->hasNotificationSignal($userId, $threadId, 'mention')) {
                $row['for_you_reason'] = 'Mentioned you';
                $row['for_you_reason_kind'] = 'mention';
                continue;
            }
            if ($this->hasNotificationSignal($userId, $threadId, 'reply')) {
                $row['for_you_reason'] = 'Replies to your topic';
                $row['for_you_reason_kind'] = 'reply';
                continue;
            }
            $row['for_you_reason_direct'] = false;
            if ($this->hasThreadSubscription($userId, $threadId)) {
                $row['for_you_reason'] = 'Watched topic';
                $row['for_you_reason_kind'] = 'watched_topic';
                continue;
            }
            if ($this->hasBoardSubscription($userId, $threadId, (int) $row['board_id'])) {
                $row['for_you_reason'] = 'Watched board';
                $row['for_you_reason_kind'] = 'watched_board';
                continue;
            }
            if (!empty($row['is_starred'])) {
                $row['for_you_reason'] = 'Starred by you';
                $row['for_you_reason_kind'] = 'starred';
                continue;
            }
            if ($this->db->fetchValue(
                "SELECT 1 FROM follows WHERE user_id = ? AND target_type = 'board' AND target_id = ? LIMIT 1",
                [$userId, (int) $row['board_id']],
            ) !== false) {
                $row['for_you_reason'] = 'Followed board';
                $row['for_you_reason_kind'] = 'followed_board';
                continue;
            }
            $row['for_you_reason'] = isset($names[$threadId]) ? 'Because you follow ' . $names[$threadId] : '';
            $row['for_you_reason_kind'] = isset($names[$threadId]) ? 'followed_tag' : '';
        }
        unset($row);

        return $rows;
    }

    /** Normal personal views honor deadline and manual hiding while workflow is live. */
    private function normalInboxVisibility(bool $workflowEnabled): string
    {
        return $workflowEnabled
            ? 'AND COALESCE(tu.snoozed_indefinitely, 0) = 0 AND (tu.snoozed_until IS NULL OR tu.snoozed_until <= UTC_TIMESTAMP())'
            : '';
    }

    /** The one unread predicate shared by the Unread queue and its badge. */
    private function unreadQueueFragment(bool $workflowEnabled): string
    {
        return $this->normalInboxVisibility($workflowEnabled) . '
               AND COALESCE(ubp.is_muted, 0) = 0
               AND (' . $this->unreadStateSql() . ')';
    }

    private function unreadStateSql(): string
    {
        return self::unreadStatePredicateSql();
    }

    /**
     * The per-topic unread CASE that the board count, unreadFlags(), the Inbox
     * fragments and the Discussions lens all share, so a row's dot and every
     * unread filter agree. It reads the aliases `t`, `tu` and `read_post` and
     * binds the engagement cutover once, through $cutoverPlaceholder.
     */
    public static function unreadStatePredicateSql(string $cutoverPlaceholder = '?'): string
    {
        return 'CASE
                  WHEN tu.thread_id IS NULL THEN (t.last_post_at IS NOT NULL AND t.last_post_at > ' . $cutoverPlaceholder . ')
                  ELSE (
                    t.last_post_id IS NOT NULL
                    AND (
                      tu.last_read_post_id IS NULL
                      OR read_post.id IS NULL
                      OR t.last_post_at > read_post.created_at
                      OR (t.last_post_at = read_post.created_at AND t.last_post_id > read_post.id)
                    )
                  )
                END';
    }

    /** Per-row queue membership mirrors the badge and Unread-filter predicate. */
    private function inboxUnreadStateSql(bool $workflowEnabled): string
    {
        return 'CASE
                  WHEN COALESCE(ubp.is_muted, 0) = 0
                    ' . $this->normalInboxVisibility($workflowEnabled) . '
                    AND (' . $this->unreadStateSql() . ')
                  THEN 1 ELSE 0
                END';
    }

    /** A delivery-backed mention or reply signal, not a raw body-text approximation. */
    private function notificationSignal(int $userId, string $type): string
    {
        $uid = (int) $userId;
        return "EXISTS (
                    SELECT 1
                    FROM notifications n
                    JOIN posts np ON np.id = n.post_id
                    WHERE n.user_id = $uid
                      AND n.thread_id = t.id
                      AND n.type = '$type'
                      AND n.actor_id <> $uid
                      AND np.thread_id = t.id
                      AND np.is_deleted = 0
                      AND np.is_pending = 0
                )";
    }

    /** An active thread row is the first half of subscription precedence. */
    private function threadSubscriptionSignal(int $userId): string
    {
        $uid = (int) $userId;
        return "EXISTS (SELECT 1 FROM subscriptions st
                        WHERE st.user_id = $uid
                          AND st.target_type = 'thread'
                          AND st.target_id = t.id
                          AND st.frequency <> 'off')";
    }

    /** A board row applies only when there is no thread-level override at all. */
    private function boardSubscriptionSignal(int $userId): string
    {
        $uid = (int) $userId;
        return "EXISTS (SELECT 1 FROM subscriptions sb
                        WHERE sb.user_id = $uid
                          AND sb.target_type = 'board'
                          AND sb.target_id = t.board_id
                          AND sb.frequency <> 'off'
                          AND NOT EXISTS (
                              SELECT 1 FROM subscriptions st
                              WHERE st.user_id = $uid
                                AND st.target_type = 'thread'
                                AND st.target_id = t.id
                          ))";
    }

    private function effectiveSubscriptionSignal(int $userId): string
    {
        return '(' . $this->threadSubscriptionSignal($userId) . ' OR ' . $this->boardSubscriptionSignal($userId) . ')';
    }

    private function hasNotificationSignal(int $userId, int $threadId, string $type): bool
    {
        return $this->db->fetchValue(
            'SELECT 1
             FROM notifications n
             JOIN posts np ON np.id = n.post_id
             WHERE n.user_id = ?
               AND n.thread_id = ?
               AND n.type = ?
               AND n.actor_id <> ?
               AND np.thread_id = ?
               AND np.is_deleted = 0
               AND np.is_pending = 0
             LIMIT 1',
            [$userId, $threadId, $type, $userId, $threadId],
        ) !== false;
    }

    private function hasThreadSubscription(int $userId, int $threadId): bool
    {
        return $this->db->fetchValue(
            "SELECT 1 FROM subscriptions
             WHERE user_id = ? AND target_type = 'thread' AND target_id = ? AND frequency <> 'off'
             LIMIT 1",
            [$userId, $threadId],
        ) !== false;
    }

    private function hasBoardSubscription(int $userId, int $threadId, int $boardId): bool
    {
        return $this->db->fetchValue(
            "SELECT 1 FROM subscriptions sb
             WHERE sb.user_id = ?
               AND sb.target_type = 'board'
               AND sb.target_id = ?
               AND sb.frequency <> 'off'
               AND NOT EXISTS (
                   SELECT 1 FROM subscriptions st
                   WHERE st.user_id = ? AND st.target_type = 'thread' AND st.target_id = ?
               )
             LIMIT 1",
            [$userId, $boardId, $userId, $threadId],
        ) !== false;
    }

    /**
     * Read gate for this cross-board LISTING (isListed semantics, not canRead):
     * public boards for everyone, private boards only where the viewer is a
     * board member; hidden boards are never listed. Admins see all. Returns the
     * SQL fragment + its bound params (the board_members EXISTS needs the userId).
     *
     * @return array{0:string,1:list<int>}
     */
    private function visibility(bool $isAdmin, int $userId): array
    {
        if ($isAdmin) {
            return ['1=1', []];
        }
        return [
            "(b.visibility = 'public'
              OR (b.visibility = 'private'
                  AND EXISTS (SELECT 1 FROM board_members bm WHERE bm.board_id = b.id AND bm.user_id = ?)))",
            [$userId],
        ];
    }
}
