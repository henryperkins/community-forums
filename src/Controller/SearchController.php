<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\FeatureFlags;
use App\Core\HttpException;
use App\Core\NotFoundException;
use App\Core\Request;
use App\Core\Response;
use App\Search\SearchQuery;
use App\Repository\TagRepository;
use App\Search\SearchService;
use App\Support\TagFilter;

/**
 * Full-text search (P2-06). Public for guests (public content only); a member's
 * results also include private boards they belong to. The read gate lives in
 * the SearchService, applied before any result is returned or linked.
 */
final class SearchController extends Controller
{
    public function index(Request $request): Response
    {
        if (!$this->container->get(FeatureFlags::class)->enabled('search')) {
            throw new NotFoundException('Not found.');
        }

        $rawQuery = $request->query('q');
        $rawScope = $request->query('scope', 'everything');
        $rawOrder = $request->query('order', 'relevance');
        $tagsEnabled = $this->container->get(FeatureFlags::class)->enabled('tags');
        $repo = $this->container->get(TagRepository::class);
        $tag = $request->query('tag', '');
        $tags = $request->query('tags', '');
        if (!$tagsEnabled && ($tag !== '' || $tags !== '')) { throw new NotFoundException('Not found.'); }
        if (!is_string($tag) || !is_string($tags)) {
            throw new HttpException(400, 'Supply tag slugs as a comma-separated list.');
        }
        $filter = TagFilter::resolve($repo, $tag, $tags);
        $slugs = array_column($filter->tags, 'slug');
        $searchQuery = new SearchQuery(
            is_string($rawQuery) ? $rawQuery : '',
            is_string($rawScope) ? $rawScope : 'everything',
            is_string($rawOrder) ? $rawOrder : 'relevance',
            20, $filter->ids(), $slugs,
        );
        if ($slugs !== [] && array_filter(['tag' => $tag, 'tags' => $tags], 'strlen') != $filter->query()) {
            return $this->redirect($searchQuery->url(), 301)->header('Cache-Control', 'no-store');
        }
        // Every choice of scope, order or tag sends q along, also before anything is typed.
        $submitted = $searchQuery->query !== '';
        $error = $submitted ? $searchQuery->validationError() : null;
        $results = [];
        $matchingTags = [];
        if ($submitted && $error === null) {
            $viewer = $this->currentUser();
            $results = $this->container->get(SearchService::class)->search($searchQuery, $viewer);
            if ($tagsEnabled && $searchQuery->query !== '') {
                $matchingTags = $repo->catalogForViewer(
                    $viewer?->id() ?? 0, $viewer?->isAdmin() ?? false, $searchQuery->query, 5,
                );
            }
        }

        return $this->view('search', [
            'query' => $searchQuery->query,
            'search_query' => $searchQuery,
            'scope' => $searchQuery->scope,
            'order' => $searchQuery->order,
            'results' => $results,
            'active_tags' => $filter->tags,
            'tag_options' => $tagsEnabled ? array_filter($repo->allEnabled(), static fn (array $row): bool => !in_array($row['slug'], $slugs, true)) : [],
            'matching_tags' => $matchingTags,
            'submitted' => $submitted,
            'error' => $error,
        ]);
    }
}
