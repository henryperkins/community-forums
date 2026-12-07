<?php

declare(strict_types=1);

namespace App\Repository;

use App\Core\Database;
use App\Support\SavedFeedFilter;
use PDO;

final class DigestActivityRepository
{
    private const ID_BATCH_SIZE = 500;

    public function __construct(private Database $db) {}

    public function sources(int $userId): array
    {
        return array_map(static fn (array $row): array => [
            'target_type' => $row['target_type'], 'target_id' => (int) $row['target_id'],
        ], $this->db->fetchAll("SELECT target_type, target_id FROM subscriptions WHERE user_id = ? AND frequency = 'daily' AND email_enabled = 1", [$userId]));
    }

    public function savedSources(int $userId): array
    {
        $sources = [];
        foreach ((new SavedFeedRepository($this->db))->enabledForDigest($userId) as $row) {
            $filter = SavedFeedFilter::parse((string) $row['filter_json']);
            if ($filter === null) { continue; }
            // Empty tag sets have always meant board-only. Keep their v1 job readable on rollback.
            if (SavedFeedFilter::tagIds($filter) === []) { unset($filter['tag_ids']); }
            $sources[] = ['id' => (int) $row['id'], 'filter' => $filter];
        }
        return $sources;
    }

    /** The durable v1 payload records membership separately for each tagged source. */
    public function snapshotSavedSources(int $userId, array $window, array $scope): array
    {
        if (empty($scope['features']['saved_feeds'])) { return []; }
        $sources = $this->savedSources($userId);
        $selectedTags = [];
        foreach ($sources as $source) {
            foreach (SavedFeedFilter::tagIds($source['filter']) as $id) { $selectedTags[$id] = $id; }
        }
        if ($selectedTags === []) { return $sources; }

        $available = [];
        if (!empty($scope['features']['tags'])) {
            $tags = new TagRepository($this->db);
            foreach (array_chunk($selectedTags, self::ID_BATCH_SIZE) as $batch) {
                foreach ($tags->enabledPublicIds($batch) as $id) { $available[$id] = true; }
            }
        }
        [$posts, $params] = $this->eligiblePosts($userId, $window, $scope);
        $snapshot = [];
        foreach ($sources as $source) {
            $tagIds = SavedFeedFilter::tagIds($source['filter']);
            if ($tagIds !== []) {
                if (array_diff_key(array_flip($tagIds), $available) !== []) { continue; }
                $boards = $this->boardSelection($source['filter'], $userId);
                [$subjects, $bindings] = TagRepository::threadTagPredicate($tagIds, 'digest_tag');
                $source['post_ids'] = $this->capturePostIds("$posts AND ($boards) AND ($subjects)", $params + $bindings);
            }
            $snapshot[] = $source;
        }
        return $snapshot;
    }

    /** Collect the complete window without loading an unbounded intermediate result. */
    private function capturePostIds(string $posts, array $params): array
    {
        $ids = [];
        $after = 0;
        do {
            $batch = $this->db->run(
                "SELECT p.id $posts AND p.id > :after_id ORDER BY p.id LIMIT " . self::ID_BATCH_SIZE,
                $params + ['after_id' => $after],
            )->fetchAll(PDO::FETCH_COLUMN);
            foreach ($batch as $id) {
                $after = (int) $id;
                $ids[] = $after;
            }
        } while (count($batch) === self::ID_BATCH_SIZE);
        return $ids;
    }

    /** Empty selections use Latest discovery. Explicit boards keep the outer read gate. */
    private function boardSelection(array $filter, int $userId): string
    {
        if ($filter['board_ids'] !== []) { return 'b.id IN (' . implode(',', array_map('intval', $filter['board_ids'])) . ')'; }
        return NotificationEligibility::latestBoard($userId);
    }

    /** Both scheduler and drainer use the same eligible posts and effective subscription.
     * The unique thread row overrides the board row, or a saved source supplies the
     * daily/email default when neither subscription exists.
     */
    private function eligiblePosts(int $userId, array $window, array $scope): array
    {
        $access = NotificationEligibility::board($scope);
        $blocks = NotificationEligibility::unblocked((string) $userId, 'p.user_id');
        return [
            "FROM posts p JOIN threads t ON t.id = p.thread_id JOIN boards b ON b.id = t.board_id
             LEFT JOIN subscriptions st ON st.user_id = :thread_uid AND st.target_type = 'thread' AND st.target_id = t.id
             LEFT JOIN subscriptions sb ON sb.user_id = :board_uid AND sb.target_type = 'board' AND sb.target_id = b.id
             WHERE p.is_deleted = 0 AND p.is_pending = 0 AND p.is_anonymous = 0 AND p.user_id <> :uid
               AND p.created_at > :start AND p.created_at <= :end AND p.id <= :max_id
               AND t.is_deleted = 0 AND t.is_pending = 0 AND $access AND $blocks
               AND COALESCE(st.frequency, sb.frequency, 'daily') = 'daily'
               AND COALESCE(st.email_enabled, sb.email_enabled, 1) = 1",
            ['thread_uid' => $userId, 'board_uid' => $userId, 'uid' => $userId,
             'start' => $window['window_start_utc'], 'end' => $window['window_end_utc'], 'max_id' => $window['max_post_id']],
        ];
    }

    /** The snapshotted subscription must still be the governing subscription at delivery. */
    private function subscriptionClauses(array $sources): array
    {
        $ids = ['thread' => [], 'board' => []];
        foreach ($sources as $source) { $ids[$source['target_type']][] = (int) $source['target_id']; }
        $clauses = [];
        if ($ids['thread'] !== []) {
            $clauses[] = '(st.id IS NOT NULL AND t.id IN (' . implode(',', $ids['thread']) . '))';
        }
        if ($ids['board'] !== []) {
            $clauses[] = '(st.id IS NULL AND sb.id IS NOT NULL AND b.id IN (' . implode(',', $ids['board']) . '))';
        }
        return $clauses;
    }

    /** Both the queued selection and its current settings must permit activity. */
    public function activity(int $userId, array $payload, array $scope): array
    {
        [$posts, $params] = $this->eligiblePosts($userId, $payload, $scope);
        $clauses = $this->subscriptionClauses($payload['sources']['subscriptions']);
        if (!empty($scope['features']['saved_feeds']) && $payload['sources']['saved_feeds'] !== []) {
            $current = array_column($this->savedSources($userId), 'filter', 'id');
            foreach ($payload['sources']['saved_feeds'] as $index => $source) {
                $live = $current[$source['id']] ?? null;
                if ($live === null) { continue; }
                $original = $source['filter'];
                $clause = $this->boardSelection($original, $userId);
                if ($live['board_ids'] !== $original['board_ids']) {
                    $clause .= ' AND ' . $this->boardSelection($live, $userId);
                }
                $originalTags = SavedFeedFilter::tagIds($original);
                $tagIds = array_values(array_unique([...$originalTags, ...SavedFeedFilter::tagIds($live)]));
                if ($tagIds !== []) {
                    if (empty($scope['features']['tags'])) { continue; }
                    if ($originalTags !== []) {
                        // Only this source's validated, bounded-window IDs may contribute.
                        // Integer literals keep large windows below native PDO's placeholder limit.
                        if (empty($source['post_ids'])) { continue; }
                        $clause .= ' AND p.id IN (' . implode(',', array_map('intval', $source['post_ids'])) . ')';
                    }
                    [$subjects, $bindings] = TagRepository::threadTagPredicate($tagIds, "digest_{$index}_tag");
                    $clause .= " AND ($subjects)";
                    $params += $bindings;
                }
                $clauses[] = "($clause)";
            }
        }
        if ($clauses === []) { return []; }
        $sources = implode(' OR ', $clauses);
        return $this->db->fetchAll(
            "SELECT t.id AS thread_id, t.title, t.slug, COUNT(*) AS n
             $posts AND ($sources)
             GROUP BY t.id, t.title, t.slug ORDER BY MAX(p.created_at) DESC, t.id DESC", $params,
        );
    }
}
