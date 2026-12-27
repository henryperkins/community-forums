<?php

declare(strict_types=1);

namespace App\Search;

use App\Core\Database;
use App\Domain\User;
use App\Repository\BoardRepository;

/**
 * MySQL FULLTEXT search over thread titles (ft_threads_title) and post bodies
 * (ft_posts_body), built in P2-06.
 *
 * Read gate (mirrors BoardPolicy::isListed — search is discovery, so hidden
 * boards are excluded like any other listing): guests see public only; a member
 * also sees private boards they belong to; an admin sees all. Deleted/pending
 * threads and posts are always excluded, and snippets are derived from the
 * canonical Markdown and HTML-escaped (no stored HTML is echoed).
 */
final class MysqlSearchService implements SearchService
{
    public function __construct(private Database $db)
    {
    }

    public function search(SearchQuery $query, ?User $viewer): array
    {
        if (!$query->isSearchable() || ($query->scope === 'mine' && $viewer === null)) {
            return [];
        }

        [$visSql, $visParams] = $query->tagIds === []
            ? $this->visibility($viewer)
            : BoardRepository::listedPredicate($viewer?->id() ?? 0, $viewer?->isAdmin() ?? false);
        if ($query->tagIds !== []) {
            $visSql = '(' . $visSql . ') AND b.tags_enabled = 1';
            foreach ($query->tagIds as $tagId) {
                $visSql .= " AND EXISTS (SELECT 1 FROM thread_tags tt JOIN tags tag ON tag.id = tt.tag_id
                             WHERE tt.thread_id = t.id AND tt.tag_id = ? AND tag.is_enabled = 1 AND tag.visibility = 'public')";
                $visParams[] = (int) $tagId;
            }
        }
        $branchParams = [$query->query, ...$visParams, $query->query];
        if ($query->scope === 'mine') { $branchParams[] = $viewer->id(); }
        $branches = [];
        $params = [];

        if (in_array($query->scope, ['everything', 'topics', 'mine'], true)) {
            $mineSql = $query->scope === 'mine' ? ' AND t.user_id = ?' : '';
            $branches[] = "
                SELECT 'thread' AS result_type, NULL AS post_id,
                       t.id AS thread_id, t.slug, t.title,
                       b.slug AS board_slug, b.name AS board_name,
                       op.body AS snippet_body, t.created_at, t.user_id AS author_id,
                       CASE WHEN op.user_id = t.user_id THEN op.is_anonymous END AS is_anonymous,
                       MATCH(t.title) AGAINST (? IN NATURAL LANGUAGE MODE) AS score
                FROM threads t
                JOIN boards b ON b.id = t.board_id
                LEFT JOIN posts op
                  ON op.thread_id = t.id
                 AND op.is_op = 1
                 AND op.is_deleted = 0
                 AND op.is_pending = 0
                WHERE t.is_deleted = 0
                  AND t.is_pending = 0
                  AND ($visSql)
                  AND MATCH(t.title) AGAINST (? IN NATURAL LANGUAGE MODE)
                  $mineSql";
            array_push($params, ...$branchParams);
        }

        if (in_array($query->scope, ['everything', 'replies', 'mine'], true)) {
            $mineSql = $query->scope === 'mine' ? ' AND p.user_id = ?' : '';
            $branches[] = "
                SELECT 'post' AS result_type, p.id AS post_id,
                       p.thread_id, t.slug, t.title,
                       b.slug AS board_slug, b.name AS board_name,
                       p.body AS snippet_body, p.created_at, p.user_id AS author_id,
                       p.is_anonymous,
                       MATCH(p.body) AGAINST (? IN NATURAL LANGUAGE MODE) AS score
                FROM posts p
                JOIN threads t ON t.id = p.thread_id
                JOIN boards b ON b.id = t.board_id
                WHERE p.is_op = 0
                  AND p.is_deleted = 0
                  AND p.is_pending = 0
                  AND t.is_deleted = 0
                  AND t.is_pending = 0
                  AND ($visSql)
                  AND MATCH(p.body) AGAINST (? IN NATURAL LANGUAGE MODE)
                  $mineSql";
            array_push($params, ...$branchParams);
        }

        $order = $query->order === 'newest'
            ? "ranked.created_at DESC,
               CASE WHEN ranked.result_type = 'thread' THEN 0 ELSE 1 END,
               ranked.thread_id DESC, COALESCE(ranked.post_id, 0) DESC"
            : "ranked.score DESC, ranked.created_at DESC,
               CASE WHEN ranked.result_type = 'thread' THEN 0 ELSE 1 END,
               ranked.thread_id DESC, COALESCE(ranked.post_id, 0) DESC";
        $rows = $this->db->fetchAll(
            'SELECT ranked.*, author.username, author.display_name
             FROM (' . implode("\nUNION ALL\n", $branches) . ") ranked
             LEFT JOIN users author ON author.id = ranked.author_id AND ranked.is_anonymous = 0
             ORDER BY $order
             LIMIT " . $query->limit,
            $params,
        );

        return array_map(function (array $row) use ($query): array {
            $type = (string) $row['result_type'];
            $threadId = (int) $row['thread_id'];
            $postId = $row['post_id'] === null ? null : (int) $row['post_id'];
            $slug = (string) $row['slug'];
            return [
                'type' => $type,
                'post_id' => $postId,
                'thread_id' => $threadId,
                'slug' => $slug,
                'title' => (string) $row['title'],
                'snippet' => $this->snippet((string) ($row['snippet_body'] ?? ''), $query->query),
                'board_slug' => (string) $row['board_slug'],
                'board_name' => (string) $row['board_name'],
                'url' => '/t/' . $threadId . '-' . $slug . ($postId === null ? '' : '#p' . $postId),
                'score' => (float) $row['score'],
                'created_at' => (string) $row['created_at'],
                'author_id' => (int) $row['author_id'],
                // Only a visible opening by the topic owner can establish
                // that owner's choice of attribution.
                'author_label' => $row['is_anonymous'] === null ? null : mask_author(
                    $row['display_name'], $row['username'], isAnon: (bool) $row['is_anonymous'],
                )['label'],
            ];
        }, $rows);
    }

    /**
     * @return array{0:string,1:list<mixed>} visibility SQL fragment + bound params
     */
    private function visibility(?User $viewer): array
    {
        if ($viewer !== null && $viewer->isAdmin()) {
            return ['1=1', []];
        }
        if ($viewer === null) {
            return ["b.visibility = 'public'", []];
        }
        return [
            "(b.visibility = 'public'
              OR (b.visibility = 'private'
                  AND EXISTS (SELECT 1 FROM board_members bm WHERE bm.board_id = b.id AND bm.user_id = ?)))",
            [$viewer->id()],
        ];
    }

    /** A short, plain-text, HTML-escaped snippet from Markdown, windowed on the query. */
    private function snippet(string $body, string $query): string
    {
        // Strip code fences / inline code / markdown punctuation, collapse space.
        $text = preg_replace('/```.*?```/s', ' ', $body) ?? $body;
        $text = preg_replace('/`[^`]*`/', ' ', $text) ?? $text;
        $text = preg_replace('/[#>*_~\[\]()`]+/', ' ', $text) ?? $text;
        $text = trim((string) preg_replace('/\s+/', ' ', $text));

        $term = (string) (preg_split('/\s+/', $query)[0] ?? '');
        $pos = $term !== '' ? mb_stripos($text, $term) : false;
        $start = $pos === false ? 0 : max(0, $pos - 60);
        // Give each edge a little room to finish a word. Keep the hard
        // character limit for unbroken text and scripts without spaces.
        if ($start > 0) {
            $lookBack = min(24, $start);
            $space = mb_strrpos(mb_substr($text, $start - $lookBack, $lookBack), ' ');
            if ($space !== false) {
                $start -= $lookBack - $space - 1;
            } elseif ($start <= $lookBack) {
                $start = 0;
            }
        }
        $snippet = mb_substr($text, $start, 180);
        $cut = mb_substr($text, $start + 180, 1);
        if ($cut !== '' && $cut !== ' ') {
            $space = mb_strrpos($snippet, ' ');
            if ($space !== false && $space >= 156) {
                $snippet = mb_substr($snippet, 0, $space);
            }
        }
        $snippet = ($start > 0 ? '…' : '') . trim($snippet) . ($cut !== '' ? '…' : '');
        return htmlspecialchars($snippet, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }
}
