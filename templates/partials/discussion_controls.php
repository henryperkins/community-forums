<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * What a list of topics shows, as one line of words (ADRs 0077, 0078): which
 * topics, their order with the row size, and the subjects. Discussions prints it
 * beside its name; a tag's page prints it above its topics. Members have New in
 * the header at every width, so only a visitor's line starts with New topic,
 * which logs them in on the way.
 */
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
// The Tags menu holds what the list leads to, a search within it and a feed of it,
// then every subject, the tags related to the ones in view, and any other tag.
$subjects = ($filter_tags !== [] || $active_tags !== []) && is_callable($primary_tags ?? null) ? $primary_tags() : [];
$leads = [];
if ($search_href !== null) {
    $leads[$search_href] = 'Search within ' . (count($active_tags) > 2 ? 'these ' . count($active_tags) . ' tags' : implode(', ', array_column($active_tags, 'name')));
}
if ($save_feed_href !== null) { $leads[$save_feed_href] = 'Save as feed'; }
// A tag's heading replaces its filter chip. Keep the way back to the same
// order and read filter on Discussions, including when this tag has no rows.
if ($path !== '/discussions' && count($active_tags) === 1) {
    $leads[$discussionUrl([])] = 'Remove ' . $active_tags[0]['name'] . ' filter';
}
$addRelated = static fn (string $slug): string => $discussionUrl([...$activeSlugs, $slug]);
?>
<div class="discussion-controls">
<?php if ($current_user === null): ?><a class="discussion-create" href="<?= $e($compose_href) ?>"><?= $this->partial('partials/icon', ['name' => 'new-topic']) ?>New topic</a><?php endif; ?>
<div class="discussion-filters" role="group" aria-label="Discussion filters">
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
            <?php if ($current_user !== null): ?><a class="menu-setting" href="/settings/appearance">Row size: <?= $density ?></a><?php endif; ?>
        </div>
    </details>
    <?php if ($filter_tags !== [] || $subjects !== [] || $leads !== []): ?>
        <details class="inbox-menu discussion-control" name="discovery-controls" data-inbox-menu data-inbox-menu-align="end">
            <summary><?php if ($active_tags === [] && $subjects === []): ?><?= $this->partial('partials/icon', ['name' => 'tag']) ?>Filter by tag<?php else: ?>Tags<?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?><?php endif; ?></summary>
            <div class="inbox-menu-panel discussion-filter-panel" data-menu-panel>
                <?php foreach ($leads as $href => $words): ?>
                    <a href="<?= $e($href) ?>"><?= $e($words) ?></a>
                <?php endforeach; ?>
                <?php if ($subjects !== []): ?>
                <nav class="subject-shortcuts" aria-labelledby="discussion-subjects">
                    <h2 id="discussion-subjects">Primary tags</h2>
                    <ul>
                        <?php foreach ($subjects as $subject): ?>
                        <li><a href="/tags/<?= $e(rawurlencode((string) $subject['slug'])) ?>" data-tag-kind="primary" data-tag-tone="<?= $e(TagTaxonomy::normalizeTone($subject['tone'] ?? null)) ?>"<?= $activeSlugs === [$subject['slug']] ? ' aria-current="page"' : '' ?>>
                            <span class="primary-tag-dot" aria-hidden="true"></span><span><?= $e($subject['name']) ?></span>
                        </a></li>
                        <?php endforeach; ?>
                        <li><a href="/tags">Browse all tags</a></li>
                    </ul>
                </nav>
                <?php endif; ?>
                <?php if ($related_tags !== []): ?><?= $this->partial('partials/related_tags', ['class' => 'subject-shortcuts', 'id' => 'discussion-related-choices', 'related' => $related_tags, 'url' => $addRelated]) ?><?php endif; ?>
                <?php if ($filter_tags !== []): ?>
                <form class="discussion-filter-form" action="/discussions" method="get">
                    <?php if ($active_tags !== []): ?><input type="hidden" name="tags" value="<?= $e(implode(',', $activeSlugs)) ?>"><?php endif; ?>
                    <?php if ($sortQuery): ?><input type="hidden" name="sort" value="<?= $e($sort) ?>"><?php endif; ?>
                    <?php if ($onlyUnread): ?><input type="hidden" name="unread" value="1"><?php endif; ?>
                    <label for="discussion-tag">Filter by tag</label>
                    <select name="tag" id="discussion-tag"<?= $active_tags === [] ? '' : ' required' ?>>
                        <option value=""><?= $active_tags === [] ? 'Any tag' : 'Choose a tag' ?></option>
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
</div>
</div>
