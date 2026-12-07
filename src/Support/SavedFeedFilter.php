<?php

declare(strict_types=1);
namespace App\Support;

/** Original selection is retained even after access is revoked. */
final class SavedFeedFilter
{
    public static function parse(string $json): ?array
    {
        // A JSON object in either ID field is never an empty selection.
        $decoded = json_decode($json);
        if (!$decoded instanceof \stdClass) { return null; }
        $filter = get_object_vars($decoded);
        return self::valid($filter) ? $filter : null;
    }

    public static function valid(mixed $filter): bool
    {
        if (!is_array($filter) || array_diff(array_keys($filter), ['board_ids', 'tag_ids', 'sort']) !== []
            || ($filter['sort'] ?? null) !== 'latest'
            || !is_array($filter['board_ids'] ?? null) || !array_is_list($filter['board_ids'])) {
            return false;
        }
        foreach ($filter['board_ids'] as $id) {
            if (!is_int($id) || $id <= 0) { return false; }
        }
        if (!array_key_exists('tag_ids', $filter)) { return true; }
        $ids = $filter['tag_ids'];
        if (!is_array($ids) || !array_is_list($ids) || count($ids) > TagFilter::MAX_TAGS) { return false; }
        $seen = [];
        foreach ($ids as $id) {
            if (!is_int($id) || $id <= 0 || isset($seen[$id])) { return false; }
            $seen[$id] = true;
        }
        return true;
    }

    /** @return list<int> */
    public static function tagIds(array $filter): array
    {
        return $filter['tag_ids'] ?? [];
    }

    /** Canonical storage keeps the original board-only representation. */
    public static function encode(array $boardIds, array $tagIds = []): string
    {
        $filter = ['board_ids' => $boardIds, 'sort' => 'latest'];
        if ($tagIds !== []) {
            if (!array_is_list($tagIds)) { throw new \InvalidArgumentException('Expected a list of tag IDs.'); }
            foreach ($tagIds as $id) {
                if (!is_int($id) || $id <= 0) { throw new \InvalidArgumentException('Invalid tag ID.'); }
            }
            $tagIds = array_values(array_unique($tagIds));
            sort($tagIds, SORT_NUMERIC);
            $filter['tag_ids'] = $tagIds;
        }
        if (!self::valid($filter)) { throw new \InvalidArgumentException('Invalid saved feed filter.'); }
        return json_encode($filter, JSON_THROW_ON_ERROR);
    }
}
