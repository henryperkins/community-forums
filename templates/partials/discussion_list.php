<?php /** @var \App\Core\View $this */ ?>
<?php
use App\Support\TagFilter;

$sortQuery = $sort === 'active' ? [] : ['sort' => $sort];
$activeSlugs = array_column($active_tags, 'slug');
$discussionUrl = static fn (array $slugs): string => TagFilter::url('/discussions', TagFilter::queryForSlugs($slugs) + $sortQuery);
?>
<div class="discussion-controls" role="group" aria-label="Discussion filters">
    <details class="inbox-menu discussion-control" name="discovery-controls" data-inbox-menu>
        <summary aria-label="Sort by <?= $e($sorts[$sort]) ?>"><?= $e($sorts[$sort]) ?><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></summary>
        <div class="inbox-menu-panel">
            <?php foreach ($sorts as $key => $label): ?>
                <?php $params = $query; unset($params['sort']); if ($key !== 'active') { $params['sort'] = $key; } ?>
                <a href="<?= $e(TagFilter::url($path, $params)) ?>"<?= $key === $sort ? ' aria-current="true"' : '' ?>><?= $e($label) ?></a>
            <?php endforeach; ?>
        </div>
    </details>
    <?php if ($filter_tags !== []): ?>
        <details class="inbox-menu discussion-control" name="discovery-controls" data-inbox-menu>
            <summary><?= $this->partial('partials/icon', ['name' => 'tag']) ?><?= $active_tags === [] ? 'Filter by tag' : 'Add a tag' ?></summary>
            <form class="inbox-menu-panel discussion-filter-form" action="/discussions" method="get">
                <?php if ($active_tags !== []): ?><input type="hidden" name="tags" value="<?= $e(implode(',', $activeSlugs)) ?>"><?php endif; ?>
                <?php if ($sortQuery): ?><input type="hidden" name="sort" value="<?= $e($sort) ?>"><?php endif; ?>
                <label for="discussion-tag">Tag</label>
                <select name="tag" id="discussion-tag"<?= $active_tags === [] ? '' : ' required' ?>>
                    <option value=""><?= $active_tags === [] ? 'All tags' : 'Choose a tag' ?></option>
                    <?php foreach ($filter_tags as $choice): ?>
                        <option value="<?= $e($choice['slug']) ?>"><?= $e($choice['name']) ?></option>
                    <?php endforeach; ?>
                </select>
                <button class="btn" type="submit">Apply filter</button>
            </form>
        </details>
    <?php endif; ?>
    <?php foreach ($active_tags as $activeTag): ?>
        <a class="discussion-chip" href="<?= $e($discussionUrl(array_diff($activeSlugs, [$activeTag['slug']]))) ?>" aria-label="Remove <?= $e($activeTag['name']) ?> filter"><span><?= $e($activeTag['name']) ?></span><?= $this->partial('partials/icon', ['name' => 'x']) ?></a>
    <?php endforeach; ?>
    <?php if ($search_href !== null): ?>
        <?php $searchContext = count($active_tags) > 2 ? 'these ' . count($active_tags) . ' tags' : implode(', ', array_column($active_tags, 'name')); ?>
        <a class="discussion-search" href="<?= $e($search_href) ?>">Search within <?= $e($searchContext) ?></a>
    <?php endif; ?>
    <?php if ($save_feed_href !== null): ?>
        <a class="discussion-search" href="<?= $e($save_feed_href) ?>">Save as feed</a>
    <?php endif; ?>
</div>
<?php if ($related_tags !== []): ?>
    <nav class="discussion-related" aria-labelledby="discussion-related-heading">
        <h2 id="discussion-related-heading">Related tags</h2>
        <ul>
            <?php foreach ($related_tags as $related): ?>
                <li><a class="discussion-related-tag" data-related-tag="<?= $e($related['slug']) ?>" href="<?= $e($discussionUrl([...$activeSlugs, $related['slug']])) ?>">
                    <span aria-hidden="true">+</span><span class="sr-only">Add </span><span><?= $e($related['name']) ?></span>
                    <span aria-hidden="true">·</span>
                    <span class="discussion-related-count"><?= (int) $related['thread_count'] ?> <?= (int) $related['thread_count'] === 1 ? 'topic' : 'topics' ?></span>
                </a></li>
            <?php endforeach; ?>
        </ul>
    </nav>
<?php endif; ?>
<?php if ($threads === []): ?>
    <p class="empty"><?= match (count($active_tags)) {
        0 => 'No discussions match this view.',
        1 => 'No visible topics use this tag in this view.',
        default => 'No visible topics match all of these tags in this view.',
    } ?></p>
<?php else: ?>
    <div class="discussion-columns" aria-hidden="true"><span>Discussion</span><span>Replies</span><span>Activity</span></div>
    <ul class="discussion-list" aria-label="Discussions">
        <?php foreach ($threads as $thread): ?>
            <?= $this->partial('partials/thread_row', [
                'presentation' => 'discussion', 't' => $thread, 'show_board' => $show_board,
                'tags' => $row_tags[$thread['id']] ?? [], 'return_to' => $origin,
            ]) ?>
        <?php endforeach; ?>
    </ul>
<?php endif; ?>
<?= $this->partial('partials/pagination', [
    'variant' => 'board', 'page' => $page, 'pages' => $pages,
    'base_url' => TagFilter::url($path, $query) . ($query === [] ? '?' : '&'),
]) ?>
