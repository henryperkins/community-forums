<?php

declare(strict_types=1);

namespace App\Repository;

use App\Core\Database;

final class BoardRepository
{
    /** SQL counterpart of BoardPolicy::isListed() for queries joining boards as b.
     * @return array{0:string,1:list<int>}
     */
    public static function listedPredicate(int $viewerId, bool $isAdmin): array
    {
        if ($isAdmin) {
            return ["b.visibility IN ('public', 'private')", []];
        }
        if ($viewerId === 0) {
            return ["b.visibility = 'public'", []];
        }
        return ["(b.visibility = 'public' OR (b.visibility = 'private' AND EXISTS
            (SELECT 1 FROM board_members bm WHERE bm.board_id = b.id AND bm.user_id = ?)))", [$viewerId]];
    }

    public function __construct(private Database $db)
    {
    }

    public function readableLabelsForIds(array $ids, array $scope): array
    {
        if ($ids === []) { return []; }
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $access = NotificationEligibility::board($scope);
        return $this->db->fetchAll(
            "SELECT b.id, b.slug, b.name FROM boards b WHERE ($access) AND b.id IN ($placeholders)
             ORDER BY b.name, b.id", $ids,
        );
    }

    /** @return array<int,array<string,mixed>> all boards, category+position ordered */
    public function allOrdered(): array
    {
        return $this->db->remember(__METHOD__, fn (): array => $this->db->fetchAll(
            'SELECT * FROM boards ORDER BY category_id ASC, position ASC, id ASC',
        ), ['boards']);
    }

    /** @return array<int,array<string,mixed>> */
    public function byCategory(int $categoryId): array
    {
        return $this->db->fetchAll(
            'SELECT * FROM boards WHERE category_id = ? ORDER BY position ASC, id ASC',
            [$categoryId],
        );
    }

    /** @return array<string,mixed>|null */
    public function find(int $id): ?array
    {
        return $this->db->fetch('SELECT * FROM boards WHERE id = ?', [$id]);
    }

    /**
     * A board plus the name of the category it files under. The board page's
     * identity band uses `category_name` as its eyebrow, so it is joined here
     * rather than fetched separately. LEFT JOIN, not INNER: `category_id` is
     * NOT NULL, but an orphaned row must still resolve to the board rather
     * than to "board not found".
     *
     * @return array<string,mixed>|null
     */
    public function findBySlug(string $slug): ?array
    {
        return $this->db->fetch(
            'SELECT b.*, c.name AS category_name
             FROM boards b
             LEFT JOIN categories c ON c.id = b.category_id
             WHERE b.slug = ?',
            [$slug],
        );
    }

    /** @return array<int,array<string,mixed>> */
    public function suggestByPrefix(string $query, int $limit): array
    {
        return $this->db->fetchAll(
            "SELECT * FROM boards
             WHERE is_archived = 0 AND (slug LIKE ? OR name LIKE ?)
             ORDER BY slug ASC
             LIMIT " . max(1, min(25, $limit)),
            [$query . '%', $query . '%'],
        );
    }

    public function slugExists(string $slug): bool
    {
        if ($this->db->fetchValue('SELECT 1 FROM boards WHERE slug = ? LIMIT 1', [$slug]) !== false) {
            return true;
        }
        // Old slugs are globally reserved to avoid collisions / broken links.
        return $this->db->fetchValue('SELECT 1 FROM board_slug_history WHERE old_slug = ? LIMIT 1', [$slug]) !== false;
    }

    /** Resolve a historical slug to the board's current slug (for 301 redirects). */
    public function currentSlugForOld(string $oldSlug): ?array
    {
        return $this->db->fetch(
            'SELECT b.* FROM board_slug_history h JOIN boards b ON b.id = h.board_id WHERE h.old_slug = ?',
            [$oldSlug],
        );
    }

    /**
     * @param array{category_id:int,slug:string,name:string,description:?string,position?:int,visibility?:string,post_min_role?:string,allow_anonymous?:int,require_approval?:int,assignment_mode?:string,tags_enabled?:int,wiki_enabled?:int,link_previews_enabled?:int,edit_window_seconds?:int} $data
     */
    public function create(array $data): int
    {
        return $this->db->insert(
            'INSERT INTO boards (category_id, slug, name, description, position, post_min_role, visibility, allow_anonymous, require_approval, assignment_mode, tags_enabled, wiki_enabled, link_previews_enabled, edit_window_seconds, created_at)
             VALUES (:category_id, :slug, :name, :description, :position, :post_min_role, :visibility, :allow_anonymous, :require_approval, :assignment_mode, :tags_enabled, :wiki_enabled, :link_previews_enabled, :edit_window_seconds, UTC_TIMESTAMP())',
            [
                'category_id' => $data['category_id'],
                'slug' => $data['slug'],
                'name' => $data['name'],
                'description' => $data['description'] ?? null,
                'position' => $data['position'] ?? $this->nextPosition($data['category_id']),
                'post_min_role' => $data['post_min_role'] ?? 'user',
                'visibility' => $data['visibility'] ?? 'public',
                'allow_anonymous' => !empty($data['allow_anonymous']) ? 1 : 0,
                'require_approval' => !empty($data['require_approval']) ? 1 : 0,
                'assignment_mode' => $data['assignment_mode'] ?? 'off',
                'tags_enabled' => array_key_exists('tags_enabled', $data) ? (!empty($data['tags_enabled']) ? 1 : 0) : 1,
                'wiki_enabled' => !empty($data['wiki_enabled']) ? 1 : 0,
                'link_previews_enabled' => !empty($data['link_previews_enabled']) ? 1 : 0,
                'edit_window_seconds' => max(0, (int) ($data['edit_window_seconds'] ?? 0)),
            ],
        );
    }

    /**
     * @param array{category_id:int,slug:string,name:string,description:?string,visibility:string,post_min_role:string,allow_anonymous?:int,require_approval?:int,assignment_mode?:string,tags_enabled?:int,wiki_enabled?:int,link_previews_enabled?:int,edit_window_seconds?:int,position?:int} $data
     */
    public function update(int $id, array $data): void
    {
        $sql = 'UPDATE boards SET category_id = :category_id, slug = :slug, name = :name, description = :description,
                visibility = :visibility, post_min_role = :post_min_role, allow_anonymous = :allow_anonymous,
                require_approval = :require_approval, assignment_mode = :assignment_mode,
                tags_enabled = :tags_enabled, wiki_enabled = :wiki_enabled,
                link_previews_enabled = :link_previews_enabled';
        $params = [
            'category_id' => $data['category_id'],
            'slug' => $data['slug'],
            'name' => $data['name'],
            'description' => $data['description'],
            'visibility' => $data['visibility'],
            'post_min_role' => $data['post_min_role'],
            'allow_anonymous' => !empty($data['allow_anonymous']) ? 1 : 0,
            'require_approval' => !empty($data['require_approval']) ? 1 : 0,
            'assignment_mode' => $data['assignment_mode'] ?? 'off',
            'tags_enabled' => array_key_exists('tags_enabled', $data) ? (!empty($data['tags_enabled']) ? 1 : 0) : 1,
            'wiki_enabled' => !empty($data['wiki_enabled']) ? 1 : 0,
            'link_previews_enabled' => !empty($data['link_previews_enabled']) ? 1 : 0,
        ];
        if (array_key_exists('edit_window_seconds', $data)) {
            $sql .= ', edit_window_seconds = :edit_window_seconds';
            $params['edit_window_seconds'] = max(0, (int) $data['edit_window_seconds']);
        }
        if (array_key_exists('position', $data)) {
            $sql .= ', position = :position';
            $params['position'] = (int) $data['position'];
        }
        $sql .= ' WHERE id = :id';
        $params['id'] = $id;
        $this->db->run($sql, $params);
    }

    public function recordSlugChange(int $boardId, string $oldSlug): void
    {
        $this->db->run(
            'INSERT INTO board_slug_history (board_id, old_slug, changed_at) VALUES (?, ?, UTC_TIMESTAMP())',
            [$boardId, $oldSlug],
        );
    }

    public function delete(int $id): void
    {
        $this->db->run('DELETE FROM boards WHERE id = ?', [$id]);
    }

    public function hasThreads(int $id): bool
    {
        return $this->db->fetchValue('SELECT 1 FROM threads WHERE board_id = ? LIMIT 1', [$id]) !== false;
    }

    /** @return array<string,mixed>|null the row under an exclusive lock (X) */
    public function findForUpdate(int $id): ?array
    {
        return $this->db->fetch('SELECT * FROM boards WHERE id = ? FOR UPDATE', [$id]);
    }

    /**
     * Authoritative thread-row count — deliberately unfiltered: held and
     * soft-deleted threads move with a board delete too, so the preview and
     * the move must count every row. $forUpdate locks the counted rows for
     * the delete transaction: with the rows locked no competing write can
     * commit between count and move, which also keeps the transaction free
     * of consistent reads before its writes (the MariaDB snapshot-isolation
     * 1020 trap — see ThreadIntelligenceQueue::lockCurrentVisibilityOrFail).
     */
    public function countThreads(int $id, bool $forUpdate = false): int
    {
        return (int) $this->db->fetchValue(
            'SELECT COUNT(*) FROM threads WHERE board_id = ?' . ($forUpdate ? ' FOR UPDATE' : ''),
            [$id],
        );
    }

    /**
     * Boards where link previews would actually unfurl: opted in AND public
     * (the service never fetches for a hidden/private board), so an operator
     * cannot be told the feature is live because of an inert private opt-in.
     */
    public function countWithLinkPreviews(): int
    {
        return (int) $this->db->fetchValue(
            "SELECT COUNT(*) FROM boards WHERE link_previews_enabled = 1 AND visibility = 'public'",
        );
    }

    public function nextPosition(int $categoryId): int
    {
        return (int) $this->db->fetchValue(
            'SELECT COALESCE(MAX(position), -1) + 1 FROM boards WHERE category_id = ?',
            [$categoryId],
        );
    }

    /**
     * Dense renumber to 0..n-1 within one category, in the submitted order. The
     * category_id guard makes a stray id from another category a no-op rather
     * than a cross-category move.
     *
     * @param array<int,int> $orderedIds
     */
    public function setPositions(int $categoryId, array $orderedIds): void
    {
        $pos = 0;
        foreach ($orderedIds as $id) {
            $this->db->run(
                'UPDATE boards SET position = ? WHERE id = ? AND category_id = ?',
                [$pos, (int) $id, $categoryId],
            );
            $pos++;
        }
    }

    /** Flip the archive (retired/read-only) flag. Counters are untouched. */
    public function setArchived(int $id, bool $on): void
    {
        $this->db->run('UPDATE boards SET is_archived = ? WHERE id = ?', [$on ? 1 : 0, $id]);
    }

    /** Counter bump when a new thread (and its OP) is created. */
    public function onThreadCreated(int $boardId, int $threadId, string $at): void
    {
        $this->db->run(
            'UPDATE boards SET thread_count = thread_count + 1, post_count = post_count + 1,
                last_thread_id = :tid, last_post_at = :at WHERE id = :id',
            ['tid' => $threadId, 'at' => $at, 'id' => $boardId],
        );
    }

    /** Counter bump when a reply is created. */
    public function onReplyCreated(int $boardId, string $at): void
    {
        $this->db->run(
            'UPDATE boards SET post_count = post_count + 1, last_post_at = :at WHERE id = :id',
            ['at' => $at, 'id' => $boardId],
        );
    }

    public function decrementPostCount(int $boardId, int $delta = 1): void
    {
        $this->db->run(
            'UPDATE boards SET post_count = GREATEST(0, CAST(post_count AS SIGNED) - ?) WHERE id = ?',
            [$delta, $boardId],
        );
    }

    /** Drop one thread from the board tally when a topic is deleted/retracted. */
    public function decrementThreadCount(int $boardId, int $delta = 1): void
    {
        $this->db->run(
            'UPDATE boards SET thread_count = GREATEST(0, CAST(thread_count AS SIGNED) - ?) WHERE id = ?',
            [$delta, $boardId],
        );
    }

    /** Re-add to post_count when a soft-deleted post is restored (P2-08). */
    public function incrementPostCount(int $boardId, int $delta = 1): void
    {
        $this->db->run(
            'UPDATE boards SET post_count = post_count + ? WHERE id = ?',
            [$delta, $boardId],
        );
    }

    /** Recompute the board's last-activity cache from its newest non-deleted post. */
    public function recomputeLastPost(int $boardId): void
    {
        $row = $this->db->fetch(
            'SELECT p.thread_id, p.created_at FROM posts p
             JOIN threads t ON t.id = p.thread_id
             WHERE t.board_id = ? AND p.is_deleted = 0 AND t.is_deleted = 0
               AND p.is_pending = 0 AND t.is_pending = 0
             ORDER BY p.created_at DESC, p.id DESC LIMIT 1',
            [$boardId],
        );
        if ($row === null) {
            $this->db->run('UPDATE boards SET last_thread_id = NULL, last_post_at = NULL WHERE id = ?', [$boardId]);
            return;
        }
        $this->db->run(
            'UPDATE boards SET last_thread_id = ?, last_post_at = ? WHERE id = ?',
            [(int) $row['thread_id'], $row['created_at'], $boardId],
        );
    }
}
