<?php

declare(strict_types=1);

namespace App\Repository;

use App\Core\Database;

final class PostRepository
{
    public function __construct(private Database $db)
    {
    }

    /** Preserve manually constructed workers while sharing their injected connection. */
    public function database(): Database
    {
        return $this->db;
    }

    /**
     * @param array{thread_id:int,user_id:int,body:string,body_html:string,is_op?:bool,is_anonymous?:bool,parent_post_id?:?int} $data
     */
    public function create(array $data): int
    {
        // posts.ip is VARBINARY(16) — store packed (inet_pton), NULL if absent/invalid.
        $ip = isset($data['ip']) && is_string($data['ip']) && $data['ip'] !== ''
            ? (@inet_pton($data['ip']) ?: null)
            : null;

        return $this->db->insert(
            'INSERT INTO posts (thread_id, user_id, parent_post_id, body, body_html, is_op, is_anonymous, is_pending, ip, created_at)
             VALUES (:thread_id, :user_id, :parent_post_id, :body, :body_html, :is_op, :is_anonymous, :is_pending, :ip, UTC_TIMESTAMP())',
            [
                'thread_id' => $data['thread_id'],
                'user_id' => $data['user_id'],
                'parent_post_id' => $data['parent_post_id'] ?? null,
                'body' => $data['body'],
                'body_html' => $data['body_html'],
                'is_op' => !empty($data['is_op']) ? 1 : 0,
                'is_anonymous' => !empty($data['is_anonymous']) ? 1 : 0,
                'is_pending' => !empty($data['is_pending']) ? 1 : 0,
                'ip' => $ip,
            ],
        );
    }

    /** Clear/set a post's approval-hold flag (P3-05). */
    public function setPending(int $id, bool $pending): void
    {
        $this->db->run('UPDATE posts SET is_pending = ? WHERE id = ?', [$pending ? 1 : 0, $id]);
    }

    /** @return array<string,mixed>|null */
    public function find(int $id): ?array
    {
        return $this->db->fetch('SELECT * FROM posts WHERE id = ?', [$id]);
    }

    /** The post under an exclusive lock, for decisions that need its committed state. @return array<string,mixed>|null */
    public function findForUpdate(int $id): ?array
    {
        return $this->db->fetch('SELECT * FROM posts WHERE id = ? FOR UPDATE', [$id]);
    }

    /** @param list<int> $ids Candidate IDs in preference order. */
    public function firstLiveIdInThread(int $threadId, array $ids): ?int
    {
        if ($ids === []) {
            return null;
        }
        $in = implode(',', array_fill(0, count($ids), '?'));
        $rows = $this->db->fetchAll(
            "SELECT id FROM posts WHERE thread_id = ? AND id IN ($in) AND is_deleted = 0 AND is_pending = 0",
            [$threadId, ...$ids],
        );
        $live = array_map('intval', array_column($rows, 'id'));
        return array_values(array_intersect($ids, $live))[0] ?? null;
    }

    /**
     * Lock the selected live posts in canonical render order.
     *
     * @param list<int> $ids
     * @return array<int,array<string,mixed>>
     */
    public function findManyForUpdate(int $threadId, array $ids): array
    {
        if ($ids === []) {
            return [];
        }
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        return $this->db->fetchAll(
            "SELECT * FROM posts
             WHERE thread_id = ? AND id IN ($placeholders) AND is_deleted = 0 AND is_pending = 0
             ORDER BY created_at ASC, id ASC
             FOR UPDATE",
            array_merge([$threadId], $ids),
        );
    }

    /** Post joined with its thread + board, for permission and lock checks. @return array<string,mixed>|null */
    public function findWithContext(int $id): ?array
    {
        return $this->db->fetch(
            'SELECT p.*, t.is_locked AS thread_locked, t.is_deleted AS thread_deleted, t.is_pending AS thread_pending,
                    t.slug AS thread_slug, t.board_id AS board_id, b.slug AS board_slug, b.visibility AS board_visibility,
                    b.is_archived AS board_is_archived, b.link_previews_enabled AS board_link_previews_enabled
             FROM posts p
             JOIN threads t ON t.id = p.thread_id
             JOIN boards b ON b.id = t.board_id
             WHERE p.id = ?',
            [$id],
        );
    }

    /**
     * One page of a thread's posts, oldest first, with author. By default only
     * live rows; $includeDeleted=true is the STAFF stream — soft-deleted rows
     * kept in place as restorable stubs (ADMIN §3.3 — "delete" preserves
     * content for restore and accountability). Approval-held (is_pending=1,
     * P3-05) rows are always excluded: they surface in /mod/approvals, and the
     * author is told their reply awaits release.
     *
     * @return array<int,array<string,mixed>>
     */
    public function listByThread(int $threadId, int $limit, int $offset, bool $includeDeleted = false): array
    {
        $limit = max(1, $limit);
        $offset = max(0, $offset);
        $deletedClause = $includeDeleted ? '' : ' AND p.is_deleted = 0';
        return $this->db->fetchAll(
            'SELECT p.*, u.username AS author_username, u.display_name AS author_display_name, u.role AS author_role,
                    u.signature AS author_signature, u.reputation AS author_reputation, u.title AS author_title,
                    u.avatar_path AS author_avatar_path
             FROM posts p
             JOIN users u ON u.id = p.user_id
             WHERE p.thread_id = :thread_id' . $deletedClause . ' AND p.is_pending = 0
             ORDER BY p.created_at ASC, p.id ASC
             LIMIT ' . $limit . ' OFFSET ' . $offset,
            ['thread_id' => $threadId],
        );
    }

    /**
     * Whether a topic's opening post was posted anonymously, for a page of the
     * topic that does not hold it (thread-view audit U18); null when the topic
     * has no live opening post, as a page that lists only live posts finds none.
     */
    public function openingPostAnonymity(int $threadId): ?bool
    {
        $value = $this->db->fetchValue(
            'SELECT is_anonymous FROM posts WHERE thread_id = ? AND is_op = 1 AND is_deleted = 0 AND is_pending = 0 LIMIT 1',
            [$threadId],
        );
        return $value === false || $value === null ? null : (int) $value === 1;
    }

    /** Pagination companion to {@see listByThread} — same visibility rules. */
    public function countByThread(int $threadId, bool $includeDeleted = false): int
    {
        $deletedClause = $includeDeleted ? '' : ' AND is_deleted = 0';
        return (int) $this->db->fetchValue(
            'SELECT COUNT(*) FROM posts WHERE thread_id = ?' . $deletedClause . ' AND is_pending = 0',
            [$threadId],
        );
    }

    /**
     * Distinct visible participants in a thread (authors of non-deleted posts),
     * ordered by first contribution, for the topic-header avatar stack (§5.1).
     * Anonymous posts are EXCLUDED so the stack can never deanonymise a masked
     * author — mirrors the same guard in {@see recentByUser}.
     *
     * @return array<int,array<string,mixed>>
     */
    public function participantsForThread(int $threadId, int $limit): array
    {
        $limit = max(1, $limit);
        return $this->db->fetchAll(
            'SELECT u.id AS user_id, u.username AS author_username, u.display_name AS author_display_name,
                    u.role AS author_role, u.avatar_path AS author_avatar_path, MIN(p.created_at) AS first_at
             FROM posts p
             JOIN users u ON u.id = p.user_id
             WHERE p.thread_id = ? AND p.is_deleted = 0 AND p.is_pending = 0 AND p.is_anonymous = 0
             GROUP BY u.id, u.username, u.display_name, u.role, u.avatar_path
             ORDER BY first_at ASC, u.id ASC
             LIMIT ' . $limit,
            [$threadId],
        );
    }

    /** Count of distinct non-anonymous participants (drives the "+N" overflow). */
    public function participantCountForThread(int $threadId): int
    {
        return (int) $this->db->fetchValue(
            'SELECT COUNT(DISTINCT user_id) FROM posts
             WHERE thread_id = ? AND is_deleted = 0 AND is_pending = 0 AND is_anonymous = 0',
            [$threadId],
        );
    }

    /**
     * True when any member OTHER than $userId still has a live (non-deleted)
     * post in the thread — including approval-held replies. Gates topic
     * retraction: the opener may only delete their opening post while they are
     * the thread's sole participant, so removing it can never erase someone
     * else's contribution.
     */
    public function hasOtherParticipants(int $threadId, int $userId): bool
    {
        return (int) $this->db->fetchValue(
            'SELECT EXISTS(SELECT 1 FROM posts WHERE thread_id = ? AND user_id <> ? AND is_deleted = 0)',
            [$threadId, $userId],
        ) === 1;
    }

    /** @return array<int,int> user_id => rank boost */
    public function nonAnonymousParticipantRanks(int $threadId): array
    {
        $rows = $this->db->fetchAll(
            'SELECT user_id, MIN(created_at) AS first_at
             FROM posts
             WHERE thread_id = ? AND is_deleted = 0 AND is_pending = 0 AND is_anonymous = 0
             GROUP BY user_id
             ORDER BY first_at ASC',
            [$threadId],
        );
        $rank = [];
        $boost = 300;
        foreach ($rows as $row) {
            $rank[(int) $row['user_id']] = $boost;
            $boost = max(100, $boost - 10);
        }
        return $rank;
    }

    /**
     * The post that follows $postId in its topic's reading stream (oldest
     * first, the order pageOfPost() ranks by), or null when $postId is last.
     * Held posts never count; deleted ones only in the staff stream.
     */
    public function nextInStream(int $threadId, int $postId, bool $includeDeleted = false): ?int
    {
        $deletedClause = $includeDeleted ? '' : ' AND following.is_deleted = 0';
        $next = $this->db->fetchValue(
            'SELECT following.id FROM posts following
             JOIN posts target ON target.id = ? AND target.thread_id = following.thread_id
             WHERE following.thread_id = ?' . $deletedClause . '
               AND following.is_pending = 0
               AND (following.created_at > target.created_at
                    OR (following.created_at = target.created_at AND following.id > target.id))
             ORDER BY following.created_at ASC, following.id ASC
             LIMIT 1',
            [$postId, $threadId],
        );
        return $next === false || $next === null ? null : (int) $next;
    }

    /**
     * 1-based page (at $perPage) on which a post appears in the thread render
     * order — created_at ASC, id ASC over visible posts, matching
     * {@see listByThread} with the SAME $includeDeleted stream (staff viewers
     * paginate the with-deleted stream, so their refocus must rank against it
     * too). Lets a failed inline edit re-render the page that actually contains
     * the post. Returns 1 when the post is missing/hidden.
     */
    public function pageOfPost(int $threadId, int $postId, int $perPage, bool $includeDeleted = false): int
    {
        return $this->pagesOfPosts($threadId, [$postId], $perPage, $includeDeleted)[$postId];
    }

    /**
     * Resolve a bounded set of post links in one exchange, using the same
     * chronological stream and missing/hidden fallback as pageOfPost().
     *
     * @param list<int> $postIds
     * @return array<int,int> post id => 1-based page
     */
    public function pagesOfPosts(int $threadId, array $postIds, int $perPage, bool $includeDeleted = false): array
    {
        $postIds = array_values(array_unique(array_map('intval', $postIds)));
        if ($postIds === []) {
            return [];
        }
        $perPage = max(1, $perPage);
        $pages = array_fill_keys($postIds, 1);
        $targetDeleted = $includeDeleted ? '' : ' AND target.is_deleted = 0';
        $rankDeleted = $includeDeleted ? '' : ' AND ranked.is_deleted = 0';
        $placeholders = implode(',', array_fill(0, count($postIds), '?'));
        $rows = $this->db->fetchAll(
            'SELECT target.id,
                    (SELECT COUNT(*) FROM posts ranked
                     WHERE ranked.thread_id = target.thread_id' . $rankDeleted . '
                       AND ranked.is_pending = 0
                       AND (ranked.created_at < target.created_at
                            OR (ranked.created_at = target.created_at AND ranked.id <= target.id))
                    ) AS post_rank
             FROM posts target
             WHERE target.thread_id = ? AND target.id IN (' . $placeholders . ')'
                . $targetDeleted . ' AND target.is_pending = 0',
            [$threadId, ...$postIds],
        );
        foreach ($rows as $row) {
            $pages[(int) $row['id']] = max(1, (int) ceil((int) $row['post_rank'] / $perPage));
        }
        return $pages;
    }

    /**
     * The first unread live post and its 1-based rendered page, resolved by one
     * query in the same (created_at, id) total order as {@see listByThread()}.
     *
     * `thread_user.last_read_post_id` remains the locked cursor identity from
     * DECISIONS §3. Joining that post supplies the ordering tuple; comparing ids
     * alone breaks after a split, merge, or import where id order and time order
     * differ. A missing, cross-thread, deleted, or pending cursor yields NULL so
     * an invalid watermark never steers a reader into the middle of a topic.
     *
     * The unread target is always live. Staff page rank may include deleted stubs
     * because that is the stream they actually paginate.
     *
     * @return array{post_id:int,page:int}|null
     */
    public function firstUnreadLocationForUser(
        int $userId,
        int $threadId,
        int $perPage,
        bool $includeDeleted = false,
    ): ?array
    {
        $perPage = max(1, $perPage);
        $rankDeletedClause = $includeDeleted ? '' : ' AND ranked.is_deleted = 0';
        $row = $this->db->fetch(
            'SELECT unread.id AS post_id,
                    (
                        SELECT COUNT(*)
                        FROM posts ranked
                        WHERE ranked.thread_id = unread.thread_id'
                            . $rankDeletedClause . '
                          AND ranked.is_pending = 0
                          AND (
                              ranked.created_at < unread.created_at
                              OR (ranked.created_at = unread.created_at AND ranked.id <= unread.id)
                          )
                    ) AS post_rank
             FROM thread_user tu
             JOIN posts cursor_post
               ON cursor_post.id = tu.last_read_post_id
              AND cursor_post.thread_id = tu.thread_id
              AND cursor_post.is_deleted = 0
              AND cursor_post.is_pending = 0
             JOIN posts unread
               ON unread.thread_id = tu.thread_id
              AND unread.is_deleted = 0
              AND unread.is_pending = 0
              AND (
                  unread.created_at > cursor_post.created_at
                  OR (unread.created_at = cursor_post.created_at AND unread.id > cursor_post.id)
              )
             WHERE tu.user_id = :uid AND tu.thread_id = :tid
             ORDER BY unread.created_at ASC, unread.id ASC
             LIMIT 1',
            ['uid' => $userId, 'tid' => $threadId],
        );

        if ($row === null) {
            return null;
        }

        return [
            'post_id' => (int) $row['post_id'],
            'page' => max(1, (int) ceil((int) $row['post_rank'] / $perPage)),
        ];
    }

    /**
     * How many live posts of a topic are new to this reader: those after their
     * read position in reading order (created_at, then id), or every live post
     * when they have no valid position (never opened, marked unread, or a
     * position on a post that has since gone), the cases in which
     * {@see ThreadUserRepository::unreadStatePredicateSql()} calls a topic unread.
     */
    public function unreadCountForUser(int $userId, int $threadId): int
    {
        return (int) $this->db->fetchValue(
            'SELECT COUNT(*)
             FROM posts p
             LEFT JOIN thread_user tu
               ON tu.user_id = :uid AND tu.thread_id = p.thread_id
             LEFT JOIN posts cursor_post
               ON cursor_post.id = tu.last_read_post_id
              AND cursor_post.thread_id = p.thread_id
              AND cursor_post.is_deleted = 0
              AND cursor_post.is_pending = 0
             WHERE p.thread_id = :tid
               AND p.is_deleted = 0
               AND p.is_pending = 0
               AND (
                   cursor_post.id IS NULL
                   OR p.created_at > cursor_post.created_at
                   OR (p.created_at = cursor_post.created_at AND p.id > cursor_post.id)
               )',
            ['uid' => $userId, 'tid' => $threadId],
        );
    }

    /**
     * Approval queue (P3-05): pending non-OP replies, oldest first, with author +
     * thread + board context. Optionally scoped to a set of board ids (NULL = all,
     * for admins). OP holds are surfaced via the pending-threads query instead.
     *
     * @param list<int>|null $boardIds
     * @return array<int,array<string,mixed>>
     */
    public function listPending(?array $boardIds, int $limit = 100): array
    {
        $limit = max(1, $limit);
        $scope = '';
        if ($boardIds !== null) {
            if ($boardIds === []) {
                return [];
            }
            $ids = implode(',', array_map('intval', $boardIds));
            $scope = ' AND t.board_id IN (' . $ids . ')';
        }
        return $this->db->fetchAll(
            'SELECT p.id, p.body, p.created_at, p.thread_id,
                    u.username AS author_username, t.title AS thread_title, t.slug AS thread_slug,
                    b.id AS board_id, b.slug AS board_slug, b.name AS board_name
             FROM posts p
             JOIN users u ON u.id = p.user_id
             JOIN threads t ON t.id = p.thread_id
             JOIN boards b ON b.id = t.board_id
             WHERE p.is_pending = 1 AND p.is_deleted = 0 AND p.is_op = 0
               AND t.is_deleted = 0 AND t.is_pending = 0' . $scope . '
             ORDER BY p.created_at ASC, p.id ASC
             LIMIT ' . $limit,
        );
    }

    /**
     * Recent non-deleted posts by author for the PUBLIC profile activity tab.
     * Restricted to public boards so activity never reveals hidden/private-board
     * content (mirrors ThreadRepository::recentByUser). Joins thread title/slug.
     * Anonymous posts are EXCLUDED — listing them under their author's profile
     * would defeat the masking (the page itself is the author's identity).
     *
     * @return array<int,array<string,mixed>>
     */
    public function recentByUser(int $userId, int $limit): array
    {
        return $this->listByUser($userId, 'newest', '', $limit, 0);
    }

    /** Public profile replies, excluding opening posts before applying the limit. */
    public function recentRepliesByUser(int $userId, int $limit): array
    {
        return $this->listByUser($userId, limit: $limit, repliesOnly: true);
    }

    /**
     * Profile Posts tab: public attributable posts with a bounded page,
     * literal-wildcard search, and newest/commend ordering.
     *
     * @param 'newest'|'commends' $sort
     * @return array<int,array<string,mixed>>
     */
    public function listByUser(
        int $userId,
        string $sort = 'newest',
        string $query = '',
        int $limit = 20,
        int $offset = 0,
        bool $repliesOnly = false,
    ): array {
        $limit = max(1, min(100, $limit));
        $offset = max(0, min(1_000_000, $offset));
        [$where, $params] = $this->profileFilter($userId, $query);
        if ($repliesOnly) {
            $where .= ' AND p.is_op = 0';
        }
        $order = $sort === 'commends'
            ? 'commend_count DESC, p.created_at DESC, p.id DESC'
            : 'p.created_at DESC, p.id DESC';

        // A correlated count runs only for the page's rows; a grouped derived
        // table would aggregate every reaction on every one of the member's posts
        // on each view (measured 2-3x slower on MariaDB 11.8 for a prolific member).
        return $this->db->fetchAll(
            "SELECT p.id, p.thread_id, p.body, p.body_html, p.created_at, p.is_op,
                    t.title AS thread_title, t.slug AS thread_slug,
                    t.reply_count AS thread_reply_count,
                    b.slug AS board_slug, b.name AS board_name,
                    (SELECT COUNT(*) FROM reactions r
                      WHERE r.post_id = p.id AND r.user_id <> p.user_id) AS commend_count
             FROM posts p
             JOIN threads t ON t.id = p.thread_id
             JOIN boards b ON b.id = t.board_id
             WHERE $where
             ORDER BY $order
             LIMIT " . $limit . ' OFFSET ' . $offset,
            $params,
        );
    }

    public function countByUser(int $userId, string $query = ''): int
    {
        [$where, $params] = $this->profileFilter($userId, $query);

        return (int) $this->db->fetchValue(
            "SELECT COUNT(*)
             FROM posts p
             JOIN threads t ON t.id = p.thread_id
             JOIN boards b ON b.id = t.board_id
             WHERE $where",
            $params,
        );
    }

    /** @return array<int,array<string,mixed>> */
    public function topCommendedByUser(int $userId, int $limit = 5): array
    {
        $limit = max(1, min(20, $limit));
        [$where, $params] = $this->profileFilter($userId, '');

        return $this->db->fetchAll(
            "SELECT p.id, p.thread_id, p.created_at,
                    t.title AS thread_title, t.slug AS thread_slug,
                    b.slug AS board_slug, b.name AS board_name,
                    (SELECT COUNT(*) FROM reactions r
                      WHERE r.post_id = p.id AND r.user_id <> p.user_id) AS commend_count
             FROM posts p
             JOIN threads t ON t.id = p.thread_id
             JOIN boards b ON b.id = t.board_id
             WHERE $where
               AND EXISTS (
                    SELECT 1 FROM reactions external_reaction
                    WHERE external_reaction.post_id = p.id
                      AND external_reaction.user_id <> p.user_id
               )
             ORDER BY commend_count DESC, p.created_at DESC, p.id DESC
             LIMIT " . $limit,
            $params,
        );
    }

    /** @return array<int,array<string,mixed>> */
    public function boardActivityForUser(int $userId, int $limit = 4): array
    {
        $limit = max(1, min(20, $limit));
        [$where, $params] = $this->profileFilter($userId, '');

        return $this->db->fetchAll(
            "SELECT b.slug, b.name, COUNT(*) AS post_count
             FROM posts p
             JOIN threads t ON t.id = p.thread_id
             JOIN boards b ON b.id = t.board_id
             WHERE $where
             GROUP BY b.id, b.slug, b.name
             ORDER BY post_count DESC, b.name ASC
             LIMIT " . $limit,
            $params,
        );
    }

    /** @return array{0:string,1:list<mixed>} */
    private function profileFilter(int $userId, string $query): array
    {
        $where = "p.user_id = ? AND p.is_deleted = 0 AND p.is_pending = 0 AND p.is_anonymous = 0
               AND t.is_deleted = 0 AND t.is_pending = 0 AND b.visibility = 'public'";
        $params = [$userId];
        $query = trim($query);
        if ($query !== '') {
            $like = $this->literalLike($query);
            $where .= ' AND (t.title LIKE ? OR p.body LIKE ? OR b.slug LIKE ? OR b.name LIKE ?)';
            array_push($params, $like, $like, $like, $like);
        }

        return [$where, $params];
    }

    private function literalLike(string $query): string
    {
        return '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $query) . '%';
    }

    public function update(int $id, string $body, string $bodyHtml, int $editedBy, ?int $parentPostId): void
    {
        $this->db->run(
            'UPDATE posts SET body = :body, body_html = :body_html, edited_at = UTC_TIMESTAMP(), edited_by = :editor,
                    parent_post_id = CASE WHEN is_op = 1 THEN NULL ELSE :parent END
             WHERE id = :id',
            ['body' => $body, 'body_html' => $bodyHtml, 'editor' => $editedBy, 'parent' => $parentPostId, 'id' => $id],
        );
    }

    /** @return int rows affected (0 if it was already deleted — caller skips counters) */
    public function softDelete(int $id, int $byUserId): int
    {
        return $this->db->run(
            'UPDATE posts SET is_deleted = 1, deleted_by = ?, deleted_at = UTC_TIMESTAMP() WHERE id = ? AND is_deleted = 0',
            [$byUserId, $id],
        )->rowCount();
    }

    /** @return int rows affected (0 if it was not deleted — caller skips counters) */
    public function restore(int $id): int
    {
        // Clear deleted_at so a restored post's media is never reclaimed by the sweep.
        return $this->db->run(
            'UPDATE posts SET is_deleted = 0, deleted_by = NULL, deleted_at = NULL WHERE id = ? AND is_deleted = 1',
            [$id],
        )->rowCount();
    }
}
