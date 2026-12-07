<?php

declare(strict_types=1);

namespace App\Repository;

use App\Core\Database;

final class TagRepository
{
    public function __construct(private Database $db)
    {
    }

    /** @return array<string,mixed>|null */
    public function find(int $id): ?array
    {
        return $this->db->fetch('SELECT * FROM tags WHERE id = ?', [$id]);
    }

    /** @return array<string,mixed>|null */
    public function findForUpdate(int $id): ?array
    {
        return $this->db->fetch('SELECT * FROM tags WHERE id = ? FOR UPDATE', [$id]);
    }

    /** @return array<string,mixed>|null */
    public function findBySlug(string $slug): ?array
    {
        $tag = $this->db->fetch('SELECT * FROM tags WHERE slug = ?', [$slug]);
        if ($tag !== null) {
            return $tag;
        }
        return $this->db->fetch(
            'SELECT t.* FROM tag_aliases a JOIN tags t ON t.id = a.tag_id WHERE a.alias_slug = ?',
            [$slug],
        );
    }

    /** @return array<string,mixed>|null */
    public function visiblePublicBySlug(string $slug): ?array
    {
        return $this->db->fetch(
            "SELECT * FROM tags WHERE slug = ? AND is_enabled = 1 AND visibility = 'public'",
            [$slug],
        );
    }

    public function publicThreadCount(int $tagId): int
    {
        return (int) $this->db->fetchValue(
            "SELECT COUNT(*)
             FROM thread_tags tt
             JOIN threads t ON t.id = tt.thread_id AND t.is_deleted = 0 AND t.is_pending = 0
             JOIN boards b ON b.id = t.board_id AND b.tags_enabled = 1 AND b.visibility = 'public'
             WHERE tt.tag_id = ?",
            [$tagId],
        );
    }

    /** @return array<int,array<string,mixed>> */
    public function suggestByPrefix(string $query, int $limit): array
    {
        return $this->db->fetchAll(
            "SELECT * FROM tags
             WHERE is_enabled = 1 AND visibility = 'public' AND (slug LIKE ? OR name LIKE ?)
             ORDER BY slug ASC
             LIMIT " . max(1, min(25, $limit)),
            [$query . '%', $query . '%'],
        );
    }

    /** @return array<int,array<string,mixed>> */
    public function allEnabled(): array
    {
        return $this->db->fetchAll(
            "SELECT * FROM tags WHERE is_enabled = 1 AND visibility = 'public' ORDER BY name ASC, id ASC",
        );
    }

    /** @return array<int,array<string,mixed>> */
    public function catalogForViewer(int $viewerId, bool $isAdmin): array
    {
        [$visSql, $params] = $this->visibility($isAdmin, $viewerId);

        return $this->db->fetchAll(
            "SELECT t.*, COALESCE(c.thread_count, 0) AS thread_count
             FROM tags t
             LEFT JOIN (
                 SELECT tt.tag_id, COUNT(*) AS thread_count
                 FROM thread_tags tt
                 JOIN threads th ON th.id = tt.thread_id AND th.is_deleted = 0 AND th.is_pending = 0
                 JOIN boards b ON b.id = th.board_id AND b.tags_enabled = 1 AND ($visSql)
                 GROUP BY tt.tag_id
             ) c ON c.tag_id = t.id
             WHERE t.is_enabled = 1 AND t.visibility = 'public'
             ORDER BY t.name ASC, t.id ASC",
            $params,
        );
    }

    /** @return array<int,array<string,mixed>> */
    public function allForAdmin(string $query = '', string $sort = 'usage', int $limit = 8, int $offset = 0): array
    {
        $limit = max(1, min(200, $limit));
        $offset = max(0, $offset);
        [$where, $params] = $this->adminSearch($query);
        $order = $sort === 'name'
            ? 't.name ASC, t.id ASC'
            : 'usage_count DESC, t.name ASC, t.id ASC';

        $rows = $this->db->fetchAll(
            "SELECT t.*, COALESCE(c.usage_count, 0) AS usage_count
             FROM tags t
             LEFT JOIN (
                 SELECT tag_id, COUNT(*) AS usage_count
                 FROM thread_tags
                 GROUP BY tag_id
             ) c ON c.tag_id = t.id
             WHERE $where
             ORDER BY $order
             LIMIT $limit OFFSET $offset",
            $params,
        );
        foreach ($rows as &$row) {
            $row['usage_count'] = (int) $row['usage_count'];
        }
        unset($row);
        return $rows;
    }

    public function countForAdmin(string $query = ''): int
    {
        [$where, $params] = $this->adminSearch($query);
        return (int) $this->db->fetchValue("SELECT COUNT(*) FROM tags t WHERE $where", $params);
    }

    /** @return array<int,array<string,mixed>> */
    public function allEnabledForAdmin(): array
    {
        return $this->db->fetchAll(
            'SELECT * FROM tags WHERE is_enabled = 1 ORDER BY name ASC, id ASC',
        );
    }

    public function create(string $slug, string $name, ?string $description, int $actorId): int
    {
        return $this->db->insert(
            'INSERT INTO tags (slug, name, description, created_by, created_at)
             VALUES (?, ?, ?, ?, UTC_TIMESTAMP())',
            [$slug, $name, $description, $actorId],
        );
    }

    public function update(int $id, string $slug, string $name, ?string $description, bool $enabled, string $visibility = 'public'): void
    {
        $visibility = in_array($visibility, ['public', 'hidden'], true) ? $visibility : 'public';
        $current = $this->find($id);
        if ($current !== null && (string) $current['slug'] !== $slug) {
            $this->db->run(
                'INSERT IGNORE INTO tag_aliases (alias_slug, tag_id, created_at) VALUES (?, ?, UTC_TIMESTAMP())',
                [(string) $current['slug'], $id],
            );
        }
        $this->db->run(
            'UPDATE tags SET slug = ?, name = ?, description = ?, visibility = ?, is_enabled = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
            [$slug, $name, $description, $visibility, $enabled ? 1 : 0, $id],
        );
    }

    public function mergeInto(int $sourceId, int $targetId): void
    {
        if ($sourceId === $targetId) {
            return;
        }
        $this->db->transaction(function () use ($sourceId, $targetId): void {
            $tagIds = [$sourceId, $targetId];
            sort($tagIds, SORT_NUMERIC);
            $locked = [];
            foreach ($tagIds as $tagId) {
                $locked[$tagId] = $this->findForUpdate($tagId);
            }
            $source = $locked[$sourceId] ?? null;
            if ($source === null || ($locked[$targetId] ?? null) === null) {
                return;
            }
            $this->mergeLocked($sourceId, $targetId, (string) $source['slug']);
        });
    }

    /** Execute a merge after the caller has locked and validated both tag rows. */
    public function mergeLocked(int $sourceId, int $targetId, string $sourceSlug): void
    {
        $this->db->run(
            'INSERT IGNORE INTO thread_tags (thread_id, tag_id, added_by, created_at)
             SELECT thread_id, ?, added_by, created_at FROM thread_tags WHERE tag_id = ?',
            [$targetId, $sourceId],
        );
        $this->db->run(
            "INSERT IGNORE INTO follows (user_id, target_type, target_id, created_at)
             SELECT user_id, 'tag', ?, created_at FROM follows WHERE target_type = 'tag' AND target_id = ?",
            [$targetId, $sourceId],
        );
        $this->db->run('DELETE FROM thread_tags WHERE tag_id = ?', [$sourceId]);
        $this->db->run("DELETE FROM follows WHERE target_type = 'tag' AND target_id = ?", [$sourceId]);
        $this->db->run(
            'INSERT IGNORE INTO tag_aliases (alias_slug, tag_id, created_at) VALUES (?, ?, UTC_TIMESTAMP())',
            [$sourceSlug, $targetId],
        );
        $this->db->run('UPDATE tags SET is_enabled = 0, updated_at = UTC_TIMESTAMP() WHERE id = ?', [$sourceId]);
    }

    /** @return array<int,array<string,mixed>> */
    public function forThread(int $threadId): array
    {
        return $this->db->fetchAll(
            "SELECT t.*
             FROM thread_tags tt JOIN tags t ON t.id = tt.tag_id
             WHERE tt.thread_id = ? AND t.is_enabled = 1 AND t.visibility = 'public'
             ORDER BY t.name ASC",
            [$threadId],
        );
    }

    /** @param list<int|string> $tagIds @return list<int> */
    public function enabledPublicIds(array $tagIds): array
    {
        if ($tagIds === []) { return []; }
        $placeholders = implode(',', array_fill(0, count($tagIds), '?'));
        $rows = $this->db->fetchAll(
            "SELECT id FROM tags WHERE is_enabled = 1 AND visibility = 'public' AND id IN ($placeholders)",
            $tagIds,
        );
        return array_map(static fn (array $row): int => (int) $row['id'], $rows);
    }

    /** @param list<int> $tagIds */
    public function setForThread(int $threadId, array $tagIds, int $actorId): void
    {
        $tagIds = array_values(array_unique(array_filter(array_map('intval', $tagIds), fn (int $id): bool => $id > 0)));
        $tagIds = $this->enabledPublicIds($tagIds);
        $this->db->transaction(function () use ($threadId, $tagIds, $actorId): void {
            $this->db->run('DELETE FROM thread_tags WHERE thread_id = ?', [$threadId]);
            foreach ($tagIds as $tagId) {
                $this->db->run(
                    'INSERT IGNORE INTO thread_tags (thread_id, tag_id, added_by, created_at)
                     VALUES (?, ?, ?, UTC_TIMESTAMP())',
                    [$threadId, $tagId, $actorId],
                );
            }
        });
    }

    /** @return array<int,array<string,mixed>> */
    public function threadsForTag(int $tagId, int $viewerId, bool $isAdmin, int $limit, int $offset): array
    {
        $limit = max(1, $limit);
        $offset = max(0, $offset);
        [$visSql, $params] = $this->visibility($isAdmin, $viewerId);
        array_unshift($params, $tagId);

        return $this->db->fetchAll(
            "SELECT t.*, b.slug AS board_slug, b.name AS board_name, b.visibility AS board_visibility,
                    u.username AS author_username, u.display_name AS author_display_name,
                    u.avatar_path AS author_avatar_path,
                    COALESCE(op.is_anonymous, 0) AS op_is_anonymous
             FROM thread_tags tt
             JOIN threads t ON t.id = tt.thread_id
             JOIN boards b ON b.id = t.board_id
             JOIN users u ON u.id = t.user_id
             LEFT JOIN posts op ON op.thread_id = t.id AND op.is_op = 1
             WHERE tt.tag_id = ? AND b.tags_enabled = 1 AND t.is_deleted = 0 AND t.is_pending = 0 AND ($visSql)
             ORDER BY t.last_post_at DESC, t.id DESC
             LIMIT " . $limit . ' OFFSET ' . $offset,
            $params,
        );
    }

    /**
     * Every thread_tags row for a tag — the exact set mergeInto() moves
     * (deliberately no visibility/tags_enabled/is_deleted/is_pending filters;
     * countThreadsForTag below remains the public-listing count). PR #44
     * spec §4.
     */
    public function countAssociationsForTag(int $tagId): int
    {
        return (int) $this->db->fetchValue('SELECT COUNT(*) FROM thread_tags WHERE tag_id = ?', [$tagId]);
    }

    public function countThreadsForTag(int $tagId, int $viewerId, bool $isAdmin): int
    {
        [$visSql, $params] = $this->visibility($isAdmin, $viewerId);
        array_unshift($params, $tagId);
        return (int) $this->db->fetchValue(
            "SELECT COUNT(*)
             FROM thread_tags tt
             JOIN threads t ON t.id = tt.thread_id
             JOIN boards b ON b.id = t.board_id
             WHERE tt.tag_id = ? AND b.tags_enabled = 1 AND t.is_deleted = 0 AND t.is_pending = 0 AND ($visSql)",
            $params,
        );
    }

    /** @return array{0:string,1:list<int>} */
    private function visibility(bool $isAdmin, int $viewerId): array
    {
        if ($isAdmin) {
            return ['1=1', []];
        }
        return [
            "(b.visibility = 'public'
              OR (b.visibility = 'private'
                  AND EXISTS (SELECT 1 FROM board_members bm WHERE bm.board_id = b.id AND bm.user_id = ?)))",
            [$viewerId],
        ];
    }

    /** @return array{0:string,1:list<string>} */
    private function adminSearch(string $query): array
    {
        $query = mb_strtolower(trim($query));
        if ($query === '') {
            return ['1=1', []];
        }
        return [
            '(LOCATE(?, LOWER(t.name)) > 0 OR LOCATE(?, LOWER(t.slug)) > 0)',
            [$query, $query],
        ];
    }
}
