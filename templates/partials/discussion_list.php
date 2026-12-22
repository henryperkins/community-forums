<?php /** @var \App\Core\View $this */ ?>
<?php
use App\Support\TagFilter;
use App\Support\TagTaxonomy;

$unreadEnabled = !empty($unread_enabled);
$onlyUnread = !empty($only_unread);
$sortQuery = $sort === 'active' ? [] : ['sort' => $sort];
$unreadQuery = $onlyUnread ? ['unread' => '1'] : [];
$activeSlugs = array_column($active_tags, 'slug');
$discussionUrl = static fn (array $slugs): string => TagFilter::url('/discussions', TagFilter::queryForSlugs($slugs) + $sortQuery + $unreadQuery);
// This page's own tags, with a sort and a lens, back on page 1. Listing URLs
// keep the parameter order tag/tags, sort, unread, page.
$tagQuery = array_diff_key($query, ['sort' => true, 'unread' => true]);
$lensUrl = static fn (string $sortKey, bool $unread): string => TagFilter::url(
    $path,
    $tagQuery + ($sortKey === 'active' ? [] : ['sort' => $sortKey]) + ($unread ? ['unread' => '1'] : []),
);
// Primary subjects first, as their own group, only when both kinds are offered.
$isPrimaryChoice = static fn (array $choice): bool => TagTaxonomy::normalizeKind($choice['kind'] ?? null) === 'primary';
$primaryChoices = array_values(array_filter($filter_tags, $isPrimaryChoice));
$otherChoices = array_values(array_filter($filter_tags, static fn (array $choice): bool => !$isPrimaryChoice($choice)));
$groupChoices = $primaryChoices !== [] && $otherChoices !== [];
$density = ($appearance['density'] ?? 'comfortable') === 'compact' ? 'Compact' : 'Comfortable';
$tagCounts = $tag_counts ?? [];
// The computer's rail lists every subject. A phone's rail is behind a button, so
// there the tag control opens with the same list and is called Subjects (ADR 0077).
// It also holds what the list leads to: a search within it, a feed of it and the
// tags related to it. A computer prints those under its controls.
$subjects = ($filter_tags !== [] || $active_tags !== []) && is_callable($primary_tags ?? null) ? $primary_tags() : [];
$leads = [];
if ($search_href !== null) {
    $leads[$search_href] = 'Search within ' . (count($active_tags) > 2 ? 'these ' . count($active_tags) . ' tags' : implode(', ', array_column($active_tags, 'name')));
}
if ($save_feed_href !== null) { $leads[$save_feed_href] = 'Save as feed'; }
$onTagPage = $path !== '/discussions';
$addRelated = static fn (string $slug): string => $discussionUrl([...$activeSlugs, $slug]);
?>
<div class="discussion-controls" role="group" aria-label="Discussion filters">
    <?php if ($unreadEnabled): ?>
        <div class="discussion-lens" role="group" aria-label="Read filter">
            <a href="<?= $e($lensUrl($sort, false)) ?>"<?= $onlyUnread ? '' : ' aria-current="page"' ?>>All</a>
            <a href="<?= $e($lensUrl($sort, true)) ?>"<?= $onlyUnread ? ' aria-current="page"' : '' ?>>Unread</a>
        </div>
    <?php endif; ?>
    <details class="inbox-menu discussion-control" name="discovery-controls" data-inbox-menu>
        <summary aria-label="Sort by <?= $e($sorts[$sort]) ?>"><?= $e($sorts[$sort]) ?><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></summary>
        <div class="inbox-menu-panel">
            <?php foreach ($sorts as $key => $label): ?>
                <a href="<?= $e($lensUrl($key, $onlyUnread)) ?>"<?= $key === $sort ? ' aria-current="true"' : '' ?>><?= $e($label) ?></a>
            <?php endforeach; ?>
            <?php if ($current_user !== null): ?><a class="menu-setting phone-only" href="/settings/appearance">Row size: <?= $density ?></a><?php endif; ?>
        </div>
    </details>
    <?php if ($filter_tags !== [] || $subjects !== [] || $leads !== []): ?>
        <details class="inbox-menu discussion-control<?= $filter_tags === [] ? ' phone-only' : '' ?>" name="discovery-controls" data-inbox-menu>
            <?php $tagLabel = $active_tags === [] ? 'Filter by tag' : 'Add a tag'; ?>
            <summary><?php if ($active_tags === [] && $subjects === []): ?><?= $this->partial('partials/icon', ['name' => 'tag']) ?><?= $tagLabel ?><?php else: ?><?php if ($filter_tags !== []): ?><span class="wide-label"><?= $this->partial('partials/icon', ['name' => 'tag']) ?><?= $tagLabel ?></span><?php endif; ?><span class="phone-label">Subjects<?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></span><?php endif; ?></summary>
            <div class="inbox-menu-panel discussion-filter-panel">
                <?php foreach ($leads as $href => $words): ?>
                    <a class="phone-only" href="<?= $e($href) ?>"><?= $e($words) ?></a>
                <?php endforeach; ?>
                <?php if ($subjects !== []): ?>
                <nav class="subject-shortcuts" aria-labelledby="discussion-subjects">
                    <h2 id="discussion-subjects">Browse by subject</h2>
                    <ul>
                        <?php foreach ($subjects as $subject): ?>
                        <li><a href="/tags/<?= $e(rawurlencode((string) $subject['slug'])) ?>" data-tag-kind="primary" data-tag-tone="<?= $e(TagTaxonomy::normalizeTone($subject['tone'] ?? null)) ?>"<?= $activeSlugs === [$subject['slug']] ? ' aria-current="page"' : '' ?>>
                            <span class="primary-tag-dot" aria-hidden="true"></span><span><?= $e($subject['name']) ?></span>
                        </a></li>
                        <?php endforeach; ?>
                        <li><a href="/tags">All tags</a></li>
                    </ul>
                </nav>
                <?php endif; ?>
                <?php if ($related_tags !== []): ?><?= $this->partial('partials/related_tags', ['class' => 'subject-shortcuts phone-only', 'id' => 'discussion-related-choices', 'related' => $related_tags, 'url' => $addRelated]) ?><?php endif; ?>
                <?php if ($filter_tags !== []): ?>
                <form class="discussion-filter-form" action="/discussions" method="get">
                    <?php if ($active_tags !== []): ?><input type="hidden" name="tags" value="<?= $e(implode(',', $activeSlugs)) ?>"><?php endif; ?>
                    <?php if ($sortQuery): ?><input type="hidden" name="sort" value="<?= $e($sort) ?>"><?php endif; ?>
                    <?php if ($onlyUnread): ?><input type="hidden" name="unread" value="1"><?php endif; ?>
                    <label for="discussion-tag">Tag</label>
                    <select name="tag" id="discussion-tag"<?= $active_tags === [] ? '' : ' required' ?>>
                        <option value=""><?= $active_tags === [] ? 'All tags' : 'Choose a tag' ?></option>
                        <?php if ($groupChoices): ?>
                            <?php foreach ([['Primary tags', $primaryChoices], ['More tags', $otherChoices]] as [$groupLabel, $groupTags]): ?>
                                <optgroup label="<?= $e($groupLabel) ?>">
                                    <?php foreach ($groupTags as $choice): ?>
                                        <option value="<?= $e($choice['slug']) ?>"><?= $e($choice['name']) ?></option>
                                    <?php endforeach; ?>
                                </optgroup>
                            <?php endforeach; ?>
                        <?php else: ?>
                            <?php foreach ($filter_tags as $choice): ?>
                                <option value="<?= $e($choice['slug']) ?>"><?= $e($choice['name']) ?></option>
                            <?php endforeach; ?>
                        <?php endif; ?>
                    </select>
                    <button class="btn" type="submit">Apply filter</button>
                </form>
                <?php endif; ?>
            </div>
        </details>
    <?php endif; ?>
    <?php foreach ($active_tags as $activeTag): ?>
        <a class="discussion-chip<?= $onTagPage ? ' wide-only' : '' ?>" href="<?= $e($discussionUrl(array_diff($activeSlugs, [$activeTag['slug']]))) ?>" aria-label="Remove <?= $e($activeTag['name']) ?> filter"><span><?= $e($activeTag['name']) ?></span><?= $this->partial('partials/icon', ['name' => 'x']) ?></a>
    <?php endforeach; ?>
    <?php foreach ($leads as $href => $words): ?>
        <a class="discussion-search wide-only" href="<?= $e($href) ?>"><?= $e($words) ?></a>
    <?php endforeach; ?>
</div>
<p class="discussion-density"><?= $density ?> rows <a href="/settings/appearance">Change</a></p>
<?php if ($related_tags !== []): ?><?= $this->partial('partials/related_tags', ['class' => 'discussion-related wide-only', 'id' => 'discussion-related-heading', 'related' => $related_tags, 'url' => $addRelated]) ?><?php endif; ?>
<?php if ($threads === []): ?>
    <?php /* Each empty state offers a way forward. Both blocks can show: an empty Unread view of two or more tags. */ ?>
    <?php if ($onlyUnread): ?>
        <div class="discussion-caught-up">
            <p>You’re caught up — no unread topics match this view.</p>
            <a class="btn" href="<?= $e($lensUrl($sort, false)) ?>">Show all topics</a>
        </div>
    <?php endif; ?>
    <?php if (count($active_tags) >= 2): ?>
        <section class="discussion-empty-recovery" aria-labelledby="discussion-empty-heading">
            <?php /* Under the Unread lens the counts are unread topics, and read ones may still match. */ ?>
            <h2 id="discussion-empty-heading"><?= $onlyUnread ? 'No unread topics use all of these tags.' : 'No visible topics use all of these tags yet.' ?></h2>
            <p id="discussion-relax-heading">Relax to one subject</p>
            <ul aria-labelledby="discussion-relax-heading">
                <?php foreach ($active_tags as $activeTag): ?>
                    <?php
                    $relaxCount = (int) ($tagCounts[(int) $activeTag['id']] ?? 0);
                    $relaxKind = TagTaxonomy::normalizeKind($activeTag['kind'] ?? null);
                    ?>
                    <li><a href="<?= $e(TagFilter::url('/tags/' . rawurlencode((string) $activeTag['slug']), $sortQuery + $unreadQuery)) ?>" data-tag-kind="<?= $e($relaxKind) ?>" data-tag-tone="<?= $e(TagTaxonomy::normalizeTone($activeTag['tone'] ?? null)) ?>">
                        <?php if ($relaxKind === 'primary'): ?><span class="primary-tag-dot" aria-hidden="true"></span><?php endif; ?>
                        <span><?= $e($activeTag['name']) ?></span>
                        <span class="discussion-related-count"><?= $relaxCount ?> <?= $onlyUnread ? 'unread ' : '' ?><?= $relaxCount === 1 ? 'topic' : 'topics' ?></span>
                    </a></li>
                <?php endforeach; ?>
            </ul>
            <p class="discussion-empty-actions">
                <a class="btn" href="/discussions">Clear all filters</a>
                <a class="btn" href="<?= $e($compose_href) ?>">Start a topic with these tags</a>
            </p>
            <?php if (!empty($empty_search_href)): ?>
                <p><a class="discussion-empty-search" href="<?= $e($empty_search_href) ?>">Or search posts mentioning these terms</a></p>
            <?php endif; ?>
        </section>
    <?php endif; ?>
    <?php if (!$onlyUnread && count($active_tags) < 2): ?>
        <p class="empty"><?= count($active_tags) === 0 ? 'No discussions match this view.' : 'No visible topics use this tag in this view.' ?></p>
    <?php endif; ?>
<?php else: ?>
    <div class="discussion-columns<?= $unreadEnabled ? ' has-unread-gutter' : '' ?>" aria-hidden="true"><span>Discussion</span><span>Replies</span><span><?= $sort === 'newest' ? 'Opened' : 'Activity' ?></span></div>
    <ul class="discussion-list" aria-label="Discussions">
        <?php foreach ($threads as $thread): ?>
            <?= $this->partial('partials/thread_row', [
                'presentation' => 'discussion', 't' => $thread, 'show_board' => $show_board,
                'tags' => $row_tags[$thread['id']] ?? [], 'tags_here' => $activeSlugs, 'return_to' => $origin,
                'sort' => $sort, 'unread_enabled' => $unreadEnabled,
            ]) ?>
        <?php endforeach; ?>
    </ul>
<?php endif; ?>
<?= $this->partial('partials/pagination', [
    'variant' => 'board', 'page' => $page, 'pages' => $pages,
    'base_url' => TagFilter::url($path, $query) . ($query === [] ? '?' : '&'),
]) ?>
