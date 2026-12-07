<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\FeatureFlags;
use App\Core\NotFoundException;
use App\Core\Request;
use App\Core\Response;
use App\Repository\FollowRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadRepository;

final class DiscussionController extends Controller
{
    private const SORTS = ['active' => 'Latest activity', 'newest' => 'Newest', 'unanswered' => 'Unanswered', 'solved' => 'Solved'];

    public function index(Request $request): Response
    {
        return $this->listing($request);
    }

    /** The canonical tag page and the cross-board index use the same list and paging rules. */
    public function listing(Request $request, ?string $tagPageSlug = null): Response
    {
        $flags = $this->container->get(FeatureFlags::class);
        $tagsOn = $flags->enabled('tags');
        $tags = $this->container->get(TagRepository::class);
        $slug = $tagPageSlug ?? $request->str('tag');
        $tag = null;
        if ($slug !== '') {
            $tag = $tagsOn ? $tags->findBySlug($slug) : null;
            if ($tag === null) { throw new NotFoundException('Tag not found.'); }
        }
        $sort = $request->str('sort', 'active');
        if (!isset(self::SORTS[$sort])) { $sort = 'active'; }
        $path = $tagPageSlug === null ? '/discussions' : '/tags/' . rawurlencode((string) $tag['slug']);
        $query = [];
        if ($tag !== null && $tagPageSlug === null) { $query['tag'] = $tag['slug']; }
        if ($sort !== 'active') { $query['sort'] = $sort; }
        $requestedPage = max(1, $request->int('page', 1));
        if ($tag !== null && $slug !== $tag['slug']) {
            if ($requestedPage > 1) { $query['page'] = $requestedPage; }
            return $this->redirect($path . ($query ? '?' . http_build_query($query) : ''), 301);
        }

        $user = $this->currentUser();
        $listing = $this->container->get(ThreadRepository::class)->discussions(
            $user?->id() ?? 0, $user?->isAdmin() ?? false, $tag === null ? null : (int) $tag['id'],
            $sort, $requestedPage, (int) $this->config()->get('pagination.threads_per_page', 20), $flags->enabled('topic_workflow'),
        );
        $enabledRows = array_filter($listing['threads'], static fn (array $row): bool => (bool) $row['board_tags_enabled']);
        $listing['row_tags'] = $tagsOn ? $tags->forDiscussionRows(array_column($enabledRows, 'id')) : [];
        $pageQuery = $query;
        if ($listing['page'] > 1) { $pageQuery['page'] = $listing['page']; }
        $origin = $path . ($pageQuery ? '?' . http_build_query($pageQuery) : '');
        $composeQuery = $tag === null ? [] : ['tag' => $tag['slug']];
        $listing += [
            'tag' => $tag, 'sort' => $sort, 'sorts' => self::SORTS, 'path' => $path, 'query' => $query,
            'tags_on' => $tagsOn, 'filter_tags' => $tagsOn ? $tags->allEnabled() : [], 'origin' => $origin,
        ];
        return $this->view($tagPageSlug === null ? 'discussions' : 'tags/show', [
            'listing' => $listing, 'tag' => $tag,
            'compose_href' => '/compose?' . http_build_query($composeQuery + ['return' => $origin], '', '&', PHP_QUERY_RFC3986),
            'following' => $tagPageSlug !== null && $user !== null && $this->container->get(FollowRepository::class)
                ->isFollowingTarget($user->id(), 'tag', (int) $tag['id']),
            'expanded_feeds' => $flags->enabled('expanded_feeds'),
        ]);
    }
}
