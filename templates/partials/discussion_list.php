<?php /** @var \App\Core\View $this */ ?>
<?php $sortQuery = $sort === 'active' ? [] : ['sort' => $sort]; ?>
<div class="discussion-controls" role="group" aria-label="Discussion filters">
    <details class="inbox-menu discussion-control" name="discovery-controls" data-inbox-menu>
        <summary aria-label="Sort by <?= $e($sorts[$sort]) ?>"><?= $e($sorts[$sort]) ?><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></summary>
        <div class="inbox-menu-panel">
            <?php foreach ($sorts as $key => $label): ?>
                <?php $params = $query; unset($params['sort']); if ($key !== 'active') { $params['sort'] = $key; } ?>
                <a href="<?= $e($path . ($params ? '?' . http_build_query($params) : '')) ?>"<?= $key === $sort ? ' aria-current="true"' : '' ?>><?= $e($label) ?></a>
            <?php endforeach; ?>
        </div>
    </details>
    <?php if ($tags_on): ?>
        <details class="inbox-menu discussion-control" name="discovery-controls" data-inbox-menu>
            <summary><?= $this->partial('partials/icon', ['name' => 'tag']) ?>Filter by tag</summary>
            <form class="inbox-menu-panel discussion-filter-form" action="/discussions" method="get">
                <?php if ($sortQuery): ?><input type="hidden" name="sort" value="<?= $e($sort) ?>"><?php endif; ?>
                <label for="discussion-tag">Tag</label>
                <select name="tag" id="discussion-tag">
                    <option value="">All tags</option>
                    <?php foreach ($filter_tags as $choice): ?>
                        <option value="<?= $e($choice['slug']) ?>"<?= $choice['slug'] === ($tag['slug'] ?? null) ? ' selected' : '' ?>><?= $e($choice['name']) ?></option>
                    <?php endforeach; ?>
                </select>
                <button class="btn" type="submit">Apply filter</button>
            </form>
        </details>
        <?php if ($tag !== null): ?>
            <a class="discussion-chip" href="<?= $e('/discussions' . ($sortQuery ? '?' . http_build_query($sortQuery) : '')) ?>" aria-label="Remove <?= $e($tag['name']) ?> filter"><?= $e($tag['name']) ?><?= $this->partial('partials/icon', ['name' => 'x']) ?></a>
        <?php endif; ?>
    <?php endif; ?>
</div>
<?php if ($threads === []): ?>
    <p class="empty"><?= $tag !== null ? 'No visible topics use this tag in this view.' : 'No discussions match this view.' ?></p>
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
    'base_url' => $path . '?' . ($query ? http_build_query($query) . '&' : ''),
]) ?>
