<?php

declare(strict_types=1);

namespace App\Repository;

use App\Core\Database;
use App\Core\NotFoundException;
use App\Core\ValidationException;
use App\Support\TagTaxonomy;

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
        $tag = $this->visiblePublicBySlug($slug);
        if ($tag !== null) {
            return $tag;
        }
        // New merges flatten incoming aliases. Older installations can have an
        // alias pointing at a disabled source left behind by an earlier merge.
        $seen = [];
        while (!isset($seen[$slug])) {
            $seen[$slug] = true;
            $target = $this->db->fetch(
                'SELECT t.* FROM tag_aliases a JOIN tags t ON t.id = a.tag_id WHERE a.alias_slug = ?',
                [$slug],
            );
            if ($target === null) { return null; }
            if ((int) $target['is_enabled'] === 1) {
                return $target['visibility'] === 'public' ? $target : null;
            }
            $slug = (string) $target['slug'];
        }
        return null;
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

    /** Enabled public tags, Primary subjects first in their curated order, then the rest by name. @return array<int,array<string,mixed>> */
    public function allEnabledOrdered(): array
    {
        return $this->db->fetchAll(
            "SELECT * FROM tags t WHERE t.is_enabled = 1 AND t.visibility = 'public' ORDER BY " . TagTaxonomy::subjectOrderSql('t'),
        );
    }

    /** Enabled public Primary tags for the global side rail and phone drawer (ADR 0065).
     * @return list<array<string,mixed>>
     */
    public function primaryRail(): array
    {
        return $this->db->remember(__METHOD__, fn (): array => $this->db->fetchAll(
            "SELECT id, slug, name, kind, tone, position
             FROM tags
             WHERE is_enabled = 1 AND visibility = 'public' AND kind = 'primary'
             ORDER BY position ASC, name ASC, id ASC",
        ));
    }

    /** @return list<array{id:int,slug:string,name:string}> */
    public function publicLabelsForIds(array $ids): array
    {
        if ($ids === []) { return []; }
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        return $this->db->fetchAll(
            "SELECT id, slug, name FROM tags WHERE is_enabled = 1 AND visibility = 'public'
             AND id IN ($placeholders) ORDER BY name, id", $ids,
        );
    }

    /** Intersection on threads t and boards b. The binding prefix is supplied by the query builder. */
    public static function threadTagPredicate(array $tagIds, string $prefix): array
    {
        if ($tagIds === []) { return ['1 = 1', []]; }
        $clauses = ['b.tags_enabled = 1'];
        $params = [];
        foreach (array_values($tagIds) as $i => $id) {
            $key = $prefix . $i;
            $clauses[] = "EXISTS (SELECT 1 FROM thread_tags tt JOIN tags tg ON tg.id = tt.tag_id
                          WHERE tt.thread_id = t.id AND tt.tag_id = :$key
                            AND tg.is_enabled = 1 AND tg.visibility = 'public')";
            $params[$key] = $id;
        }
        return [implode(' AND ', $clauses), $params];
    }

    /** @return array<int,array<string,mixed>> */
    public function catalogForViewer(int $viewerId, bool $isAdmin, string $query = '', ?int $limit = null): array
    {
        [$visSql, $params] = BoardRepository::listedPredicate($viewerId, $isAdmin);
        [$match, $searchParams] = $this->searchPredicate($query);
        $rank = '';
        if ($query !== '') {
            $rank = 'CASE WHEN t.slug = ? OR t.name = ? THEN 0
                          WHEN LOCATE(?, t.slug) = 1 OR LOCATE(?, t.name) = 1 THEN 1 ELSE 2 END, ';
            array_push($searchParams, $query, $query, $query, $query);
        }

        $order = $query === ''
            ? TagTaxonomy::subjectOrderSql('t')
            : $rank . 't.name ASC, t.id ASC';

        return $this->db->fetchAll(
            "SELECT t.id, t.name, t.slug, t.description, t.kind, t.tone, t.position,
                    COALESCE(c.thread_count, 0) AS thread_count,
                    EXISTS (SELECT 1 FROM follows f WHERE f.user_id = ? AND f.target_type = 'tag' AND f.target_id = t.id) AS is_followed
             FROM tags t
             LEFT JOIN (
                 SELECT tt.tag_id, COUNT(*) AS thread_count
                 FROM thread_tags tt
                 JOIN threads th ON th.id = tt.thread_id AND th.is_deleted = 0 AND th.is_pending = 0
                 JOIN boards b ON b.id = th.board_id AND b.tags_enabled = 1 AND ($visSql)
                 GROUP BY tt.tag_id
             ) c ON c.tag_id = t.id
             WHERE t.is_enabled = 1 AND t.visibility = 'public' AND $match
             ORDER BY {$order}" . ($limit === null ? '' : ' LIMIT ' . max(1, $limit)),
            [$viewerId, ...$params, ...$searchParams],
        );
    }

    /** Fetch subject links for an already read-gated page in one query.
     * @param list<int> $threadIds
     */
    public function forDiscussionRows(array $threadIds): array
    {
        if ($threadIds === []) { return []; }
        $slots = implode(',', array_fill(0, count($threadIds), '?'));
        $order = TagTaxonomy::subjectOrderSql('tg');
        $rows = $this->db->fetchAll("SELECT tt.thread_id, tg.id, tg.name, tg.slug, tg.kind, tg.tone, tg.position
            FROM thread_tags tt JOIN tags tg ON tg.id = tt.tag_id
            WHERE tt.thread_id IN ($slots) AND tg.is_enabled = 1 AND tg.visibility = 'public'
            ORDER BY {$order}", $threadIds);
        $byThread = [];
        foreach ($rows as $row) { $byThread[(int) $row['thread_id']][] = $row; }
        return $byThread;
    }

    /** @return array<int,array<string,mixed>> */
    public function allForAdmin(string $query = '', string $sort = 'usage', int $limit = 8, int $offset = 0): array
    {
        $limit = max(1, min(200, $limit));
        $offset = max(0, $offset);
        [$where, $params] = $this->searchPredicate($query);
        $order = match ($sort) {
            'name' => 't.name ASC, t.id ASC',
            'primary' => TagTaxonomy::subjectOrderSql('t'),
            default => 'usage_count DESC, t.name ASC, t.id ASC',
        };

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
        [$where, $params] = $this->searchPredicate($query);
        return (int) $this->db->fetchValue("SELECT COUNT(*) FROM tags t WHERE $where", $params);
    }

    /** @return array<int,array<string,mixed>> */
    public function allEnabledForAdmin(): array
    {
        return $this->db->fetchAll(
            'SELECT * FROM tags WHERE is_enabled = 1 ORDER BY name ASC, id ASC',
        );
    }

    public function create(
        string $slug,
        string $name,
        ?string $description,
        int $actorId,
        string $kind = TagTaxonomy::DEFAULT_KIND,
        string $tone = TagTaxonomy::DEFAULT_TONE,
        int $position = 0,
    ): int {
        $kind = TagTaxonomy::normalizeKind($kind);
        $tone = TagTaxonomy::normalizeTone($tone);
        $position = max(TagTaxonomy::MIN_POSITION, min(TagTaxonomy::MAX_POSITION, $position));
        return $this->db->transaction(function () use ($slug, $name, $description, $actorId, $kind, $tone, $position): int {
            $this->lockSlugNamespace();
            $this->assertNotAlias($slug);
            return $this->db->insert(
                'INSERT INTO tags (slug, name, description, kind, tone, position, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())',
                [$slug, $name, $description, $kind, $tone, $position, $actorId],
            );
        });
    }

    public function update(
        int $id,
        string $slug,
        string $name,
        ?string $description,
        bool $enabled,
        string $visibility = 'public',
        ?string $kind = null,
        ?string $tone = null,
        ?int $position = null,
    ): void {
        $visibility = in_array($visibility, ['public', 'hidden'], true) ? $visibility : 'public';
        $this->db->transaction(function () use ($id, $slug, $name, $description, $visibility, $enabled, $kind, $tone, $position): void {
            $this->lockSlugNamespace();
            $current = $this->findForUpdate($id);
            if ($current === null) { throw new NotFoundException('Tag not found.'); }
            if ($enabled || $slug !== $current['slug']) { $this->assertNotAlias($slug); }
            if ($slug !== $current['slug']) { $this->assertNotAlias((string) $current['slug']); }
            $nextKind = $kind !== null ? TagTaxonomy::normalizeKind($kind) : TagTaxonomy::normalizeKind($current['kind'] ?? null);
            $nextTone = $tone !== null ? TagTaxonomy::normalizeTone($tone) : TagTaxonomy::normalizeTone($current['tone'] ?? null);
            $nextPosition = $position !== null
                ? max(TagTaxonomy::MIN_POSITION, min(TagTaxonomy::MAX_POSITION, $position))
                : max(TagTaxonomy::MIN_POSITION, (int) ($current['position'] ?? 0));
            $this->db->run(
                'UPDATE tags SET slug = ?, name = ?, description = ?, visibility = ?, kind = ?, tone = ?, position = ?, is_enabled = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
                [$slug, $name, $description, $visibility, $nextKind, $nextTone, $nextPosition, $enabled ? 1 : 0, $id],
            );
            if ($current['slug'] !== $slug) {
                $this->recordAlias((string) $current['slug'], $id);
            }
        });
    }

    /** Tag slugs and aliases share one namespace across two unique indexes.
     * Serialize the infrequent catalogue writes, including when neither name exists yet.
     */
    public function lockSlugNamespace(): void
    {
        (new SettingRepository($this->db))->lockForUpdate('tag_slug_namespace_lock', null);
    }

    private function assertNotAlias(string $slug): void
    {
        if ($this->db->fetch('SELECT alias_slug FROM tag_aliases WHERE alias_slug = ? FOR UPDATE', [$slug]) !== null) {
            throw new ValidationException(['slug' => 'That slug is already reserved by an alias.']);
        }
    }

    /** @return array<int,list<array{slug:string,historical:bool}>> */
    public function aliasesForTags(array $ids): array
    {
        if ($ids === []) { return []; }
        $marks = implode(',', array_fill(0, count($ids), '?'));
        $rows = $this->db->fetchAll(
            "SELECT a.tag_id, a.alias_slug, t.id AS merged_source FROM tag_aliases a
             LEFT JOIN tags t ON t.slug = a.alias_slug
             WHERE a.tag_id IN ($marks) ORDER BY a.alias_slug",
            $ids,
        );
        $aliases = [];
        foreach ($rows as $row) {
            $aliases[(int) $row['tag_id']][] = ['slug' => $row['alias_slug'], 'historical' => $row['merged_source'] !== null];
        }
        return $aliases;
    }

    /** Insert a previously unused spelling after locking the shared slug namespace. */
    public function insertAlias(int $tagId, string $slug): void
    {
        if ($this->db->fetch('SELECT id FROM tags WHERE slug = ? FOR UPDATE', [$slug]) !== null
            || $this->db->fetch('SELECT alias_slug FROM tag_aliases WHERE alias_slug = ? FOR UPDATE', [$slug]) !== null) {
            throw new ValidationException(['alias_slug' => 'That slug already belongs to a tag or alias.']);
        }
        $this->db->run('INSERT INTO tag_aliases (alias_slug, tag_id, created_at) VALUES (?, ?, UTC_TIMESTAMP())', [$slug, $tagId]);
    }

    public function deleteAlias(int $tagId, string $slug): bool
    {
        return $this->db->run(
            'DELETE FROM tag_aliases WHERE tag_id = ? AND alias_slug = ?',
            [$tagId, $slug],
        )->rowCount() > 0;
    }

    public function retargetAliasesOfRetiredSlug(int $tagId, string $slug): void
    {
        $this->db->run(
            'UPDATE tag_aliases a JOIN tags t ON t.id = a.tag_id SET a.tag_id = ?
             WHERE t.slug = ? AND t.is_enabled = 0 AND t.id <> ?',
            [$tagId, $slug, $tagId],
        );
    }

    public function mergeInto(int $sourceId, int $targetId): void
    {
        if ($sourceId === $targetId) {
            return;
        }
        $this->db->transaction(function () use ($sourceId, $targetId): void {
            $this->lockSlugNamespace();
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
        $this->db->run('UPDATE tag_aliases SET tag_id = ? WHERE tag_id = ?', [$targetId, $sourceId]);
        $this->recordAlias($sourceSlug, $targetId);
        $this->db->run('UPDATE tags SET is_enabled = 0, updated_at = UTC_TIMESTAMP() WHERE id = ?', [$sourceId]);
    }

    private function recordAlias(string $slug, int $targetId): void
    {
        $this->db->run(
            'INSERT INTO tag_aliases (alias_slug, tag_id, created_at) VALUES (?, ?, UTC_TIMESTAMP())
             ON DUPLICATE KEY UPDATE tag_id = ?',
            [$slug, $targetId, $targetId],
        );
    }

    /** @return array<int,array<string,mixed>> */
    public function forThread(int $threadId): array
    {
        $order = TagTaxonomy::subjectOrderSql('t');
        return $this->db->fetchAll(
            "SELECT t.*
             FROM thread_tags tt JOIN tags t ON t.id = tt.tag_id
             WHERE tt.thread_id = ? AND t.is_enabled = 1 AND t.visibility = 'public'
             ORDER BY {$order}",
            [$threadId],
        );
    }

    /** @param list<int|string> $tagIds @return list<int> */
    public function enabledPublicIds(array $tagIds, bool $forUpdate = false): array
    {
        if ($tagIds === []) { return []; }
        $placeholders = implode(',', array_fill(0, count($tagIds), '?'));
        $rows = $this->db->fetchAll(
            "SELECT id FROM tags WHERE is_enabled = 1 AND visibility = 'public' AND id IN ($placeholders) ORDER BY id" .
                ($forUpdate ? ' FOR UPDATE' : ''),
            $tagIds,
        );
        return array_map(static fn (array $row): int => (int) $row['id'], $rows);
    }

    /** @return list<int> All associations, including unavailable tags, for an audit in the save transaction. */
    public function threadTagIdsForUpdate(int $threadId): array
    {
        return array_map('intval', array_column($this->db->fetchAll(
            'SELECT tag_id FROM thread_tags WHERE thread_id = ? ORDER BY tag_id FOR UPDATE',
            [$threadId],
        ), 'tag_id'));
    }

    /**
     * Replace the enabled public choices, preserving all other links.
     * @param list<int> $tagIds
     */
    public function setForThread(int $threadId, array $tagIds, int $actorId): void
    {
        $tagIds = array_values(array_unique(array_filter(array_map('intval', $tagIds), fn (int $id): bool => $id > 0)));
        $this->db->transaction(function () use ($threadId, $tagIds, $actorId): void {
            // Serialize assignment with merges and disablement. A merge that
            // acquires the tag first must not leave new associations on its retired source.
            $tagIds = $this->enabledPublicIds($tagIds, true);
            // A tag absent from the picker cannot be removed by the form.
            // Keep unchanged links too, including their original attribution.
            $keep = $tagIds === [] ? '' : ' AND tt.tag_id NOT IN (' . implode(',', array_fill(0, count($tagIds), '?')) . ')';
            $this->db->run(
                "DELETE tt FROM thread_tags tt JOIN tags t ON t.id = tt.tag_id
                 WHERE tt.thread_id = ? AND t.is_enabled = 1 AND t.visibility = 'public'" . $keep,
                [$threadId, ...$tagIds],
            );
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
        [$visSql, $params] = BoardRepository::listedPredicate($viewerId, $isAdmin);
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
        [$visSql, $params] = BoardRepository::listedPredicate($viewerId, $isAdmin);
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

    /** @return array{0:string,1:list<string>} */
    private function searchPredicate(string $query): array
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
