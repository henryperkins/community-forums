<?php

declare(strict_types=1);
namespace App\Service;

use App\Core\FeatureFlags;
use App\Core\NotFoundException;
use App\Domain\User;
use App\Repository\BoardRepository;
use App\Repository\SavedFeedRepository;
use App\Repository\TagRepository;
use App\Support\SavedFeedFilter;

final class SavedFeedService
{
    public function __construct(
        private SavedFeedRepository $feeds,
        private FeedService $activity,
        private FeatureFlags $flags,
        private BoardRepository $boards,
        private TagRepository $tags,
        private NotificationVisibilityService $visibility,
    ) {}

    public function open(User $viewer, int $feedId, int $page = 1): array
    {
        if (!$this->flags->enabled('saved_feeds')) { throw new NotFoundException('Not found.'); }
        $feed = $this->feeds->findOwned($viewer->id(), $feedId) ?? throw new NotFoundException('Saved feed not found.');
        $filter = SavedFeedFilter::parse((string) $feed['filter_json']);
        $result = $filter === null ? ['items' => [], 'page' => max(1, $page), 'has_more' => false]
            : $this->activity->forSavedFeed($viewer, $filter, $page);
        $boardIds = $filter['board_ids'] ?? [];
        $tagIds = SavedFeedFilter::tagIds($filter ?? []);
        $tagsDisabled = $tagIds !== [] && !$this->flags->enabled('tags');
        $tags = $tagsDisabled ? [] : $this->tags->publicLabelsForIds($tagIds);
        return $result + [
            'id' => $feedId, 'name' => (string) $feed['name'], 'digest_enabled' => (bool) $feed['digest_enabled'],
            'unavailable' => $filter === null, 'has_tag_filter' => $tagIds !== [], 'tags_disabled' => $tagsDisabled,
            'filter_tags' => $tags, 'unavailable_tag_count' => count($tagIds) - count($tags),
            'filter_boards' => $boardIds === [] ? [] : $this->boards->readableLabelsForIds($boardIds, $this->visibility->scope($viewer)),
        ];
    }
}
