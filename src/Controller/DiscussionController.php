<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\FeatureFlags;
use App\Core\HttpException;
use App\Core\NotFoundException;
use App\Core\Request;
use App\Core\Response;
use App\Repository\FollowRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadRepository;
use App\Repository\ThreadUserRepository;
use App\Search\SearchTerms;
use App\Support\TagFilter;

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
        $requestedTags = array_intersect_key($request->allInput(), ['tag' => true, 'tags' => true]);
        $single = $requestedTags['tag'] ?? '';
        $multiple = $requestedTags['tags'] ?? '';
        if (!$tagsOn && ($tagPageSlug !== null || $single !== '' || $multiple !== '')) {
            throw new NotFoundException('Tag not found.');
        }
        if (!is_string($single) || !is_string($multiple)) {
            throw new HttpException(400, 'Supply tag slugs as a comma-separated list.');
        }
        if ($tagPageSlug !== null) {
            if (trim($tagPageSlug) === '' || str_contains($tagPageSlug, ',')) { throw new NotFoundException('Tag not found.'); }
            $multiple .= ',' . $single;
            $single = $tagPageSlug;
        }
        $filter = TagFilter::resolve($tags, $single, $multiple);
        $tag = count($filter->tags) === 1 ? $filter->tags[0] : null;
        $tagDetail = $tagPageSlug !== null && $tag !== null;
        $filterQuery = $filter->query();
        $path = $tagDetail ? '/tags/' . rawurlencode($tag['slug']) : '/discussions';
        $tagQuery = $tagDetail ? [] : $filterQuery;
        $sort = $request->str('sort', 'active');
        if (!isset(self::SORTS[$sort])) { $sort = 'active'; }
        // The Unread lens belongs to one signed-in reader with engagement on.
        // Only the exact string '1' turns it on; anything else (including an
        // array) is the All lens, without a cast that could warn.
        $user = $this->currentUser();
        $unreadOn = $user !== null && $flags->enabled('engagement');
        $onlyUnread = $unreadOn && $request->query('unread') === '1';
        $query = $tagQuery + ($sort === 'active' ? [] : ['sort' => $sort]) + ($onlyUnread ? ['unread' => '1'] : []);
        $requestedPage = max(1, $request->int('page', 1));
        if ($requestedTags !== $tagQuery || ($tagPageSlug !== null && $request->path() !== $path)) {
            $pageQuery = $requestedPage > 1 ? ['page' => $requestedPage] : [];
            // An operator can remove or reassign an alias before the next visit.
            return $this->redirect(TagFilter::url($path, $query + $pageQuery), 301)->header('Cache-Control', 'no-store');
        }

        $cutover = $unreadOn
            ? $this->container->get(SettingRepository::class)->getString('engagement_cutover_at', ThreadUserRepository::NO_CUTOVER)
            : null;
        $workflow = $flags->enabled('topic_workflow');
        $threads = $this->container->get(ThreadRepository::class);
        $listing = $threads->discussions(
            $user?->id() ?? 0, $user?->isAdmin() ?? false, $filter->ids(),
            $sort, $requestedPage, (int) $this->config()->get('pagination.threads_per_page', 20), $workflow,
            $cutover, $onlyUnread,
        );
        $enabledRows = array_filter($listing['threads'], static fn (array $row): bool => (bool) $row['board_tags_enabled']);
        $listing['row_tags'] = $tagsOn ? $tags->forDiscussionRows(array_column($enabledRows, 'id')) : [];
        $pagePart = $listing['page'] > 1 ? ['page' => $listing['page']] : [];
        $origin = TagFilter::url($path, $query + $pagePart);
        $choices = [];
        if ($tagsOn && count($filter->tags) < TagFilter::MAX_TAGS) {
            $active = array_column($filter->tags, null, 'slug');
            $choices = array_values(array_filter($tags->allEnabledOrdered(), static fn (array $choice): bool => !isset($active[$choice['slug']])));
        }
        // An empty intersection of two or more tags offers each tag on its own,
        // counted for this viewer with the same sort and lens.
        $tagCounts = [];
        $emptySearchHref = null;
        if (count($filter->tags) >= 2 && $listing['threads'] === []) {
            $tagCounts = $threads->tagCountsForViewer(
                $user?->id() ?? 0, $user?->isAdmin() ?? false, $filter->ids(), $sort, $workflow, $onlyUnread ? $cutover : null,
            );
            $terms = SearchTerms::fromNames(array_map('strval', array_column($filter->tags, 'name')));
            if ($terms !== '' && $flags->enabled('search')) {
                $emptySearchHref = TagFilter::url('/search', ['q' => $terms]);
            }
        }
        $composeHref = TagFilter::url('/compose', $filterQuery + ['return' => $origin]);
        $expandedFeeds = $flags->enabled('expanded_feeds');
        $listing += [
            'tag' => $tag, 'sort' => $sort, 'sorts' => self::SORTS, 'path' => $path, 'query' => $query,
            'active_tags' => $filter->tags, 'filter_tags' => $choices, 'origin' => $origin,
            'search_href' => $filterQuery !== [] && $flags->enabled('search') ? TagFilter::url('/search', $filterQuery) : null,
            'save_feed_href' => $user !== null && $filterQuery !== [] && $flags->enabled('saved_feeds')
                ? TagFilter::url('/settings/boards', $filterQuery) . '#saved-feeds-create' : null,
            'unread_enabled' => $unreadOn, 'only_unread' => $onlyUnread,
            // The lens belongs to one viewer, so the canonical URL drops it.
            'canonical' => TagFilter::url($path, array_diff_key($query, ['unread' => true]) + $pagePart),
            'compose_href' => $composeHref,
            'tag_counts' => $tagCounts, 'empty_search_href' => $emptySearchHref,
        ];
        return $this->view($tagDetail ? 'tags/show' : 'discussions', [
            'listing' => $listing, 'tag' => $tag,
            // Also read at the top level: layout.php's subheader create menu and
            // the page templates' own create buttons.
            'compose_href' => $composeHref,
            'following' => $tagDetail && $user !== null && $expandedFeeds && $this->container->get(FollowRepository::class)
                ->isFollowingTarget($user->id(), 'tag', (int) $tag['id']),
            'expanded_feeds' => $expandedFeeds,
        ]);
    }
}
