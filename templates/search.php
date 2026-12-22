<?php /** @var \App\Core\View $this */ ?>
<?php $this->layout('layout'); $this->section('title', $query !== '' ? 'Search: ' . $query : 'Search'); $this->section('robots', 'noindex, nofollow'); $this->section('route', 'search'); ?>
<?php // On a phone the field says what the page is, and its choices follow it (ADR 0077).
$this->section('subheader_phone', 'read'); ?>
<?php
$scopeLabels = [
    'everything' => 'Everything',
    'topics' => 'Topics',
    'replies' => 'Replies',
    'mine' => 'Mine',
];
$orderLabels = [
    'relevance' => 'Relevance',
    'newest' => 'Newest',
];
$resultCount = count($results);
$countLabel = $resultCount . ($resultCount === 1 ? ' result' : ' results');
$orderCopy = $order === 'newest' ? 'newest first' : 'by relevance';
$slugs = array_column($active_tags, 'slug');
$canAddTag = $tag_options && count($active_tags) < \App\Support\TagFilter::MAX_TAGS;
$showCount = $submitted && $error === null && ($results !== [] || !$matching_tags);
?>
<?php if (($current_user ?? null) !== null): ?>
<?php $this->start('subheader_leading'); ?>
<div class="page-toolbar search-toolbar">
    <h1 class="forum-page-title">Search forums</h1>
    <nav class="page-toolbar-controls" aria-label="Search view">
        <details class="inbox-menu" name="inbox-controls" data-inbox-menu>
            <summary aria-label="Show: <?= $e($scopeLabels[$scope]) ?>" title="Show: <?= $e($scopeLabels[$scope]) ?>"><span class="toolbar-control-prefix">Show</span><span class="toolbar-control-value"><?= $e($scopeLabels[$scope]) ?></span><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></summary>
            <div class="inbox-menu-panel" role="group" aria-label="Scope">
                <?php foreach ($scopeLabels as $item => $label): ?>
                    <a href="<?= $e($search_query->url($item, $order)) ?>"<?= $item === $scope ? ' class="is-active" aria-current="page"' : '' ?>><?= $e($label) ?></a>
                <?php endforeach; ?>
            </div>
        </details>
        <details class="inbox-menu" name="inbox-controls" data-inbox-menu>
            <summary aria-label="Sort: <?= $e($orderLabels[$order]) ?>" title="Sort: <?= $e($orderLabels[$order]) ?>"><span class="toolbar-control-prefix">Sort</span><span class="toolbar-control-value"><?= $e($orderLabels[$order]) ?></span><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></summary>
            <div class="inbox-menu-panel" role="group" aria-label="Order">
                <?php foreach ($orderLabels as $item => $label): ?>
                    <a href="<?= $e($search_query->url($scope, $item)) ?>"<?= $item === $order ? ' class="is-active" aria-current="page"' : '' ?>><?= $e($label) ?></a>
                <?php endforeach; ?>
            </div>
        </details>
    </nav>
</div>
<?php $this->stop(); ?>
<?php endif; ?>
<div class="search-surface" data-search-scope="<?= $e($scope) ?>" data-search-order="<?= $e($order) ?>">
    <div class="search-column">
        <?php if (($current_user ?? null) === null): ?><h1 class="wide-word">Search forums</h1><?php endif; ?>

        <form class="search-form" method="get" action="/search" role="search" aria-label="Search forums">
            <div class="search-input-row phone-field">
                <input class="search-query-well" type="search" enterkeyhint="search" name="q" value="<?= $e($query) ?>"
                       aria-label="Search forums" aria-describedby="search-query-help<?= $error !== null ? ' search-query-error' : '' ?>"
                       <?= $error !== null ? 'aria-invalid="true" ' : '' ?><?= $tag_options === [] && $active_tags === [] ? 'required ' : '' ?>minlength="3"
                       placeholder="A phrase, a title, a member…" autofocus>
                <button class="btn" type="submit"><span class="wide-word">Search</span><span class="phone-mark"><?= $this->partial('partials/icon', ['name' => 'search']) ?></span></button>
            </div>
            <input type="hidden" name="scope" value="<?= $e($scope) ?>">
            <input type="hidden" name="order" value="<?= $e($order) ?>">
            <?php if ($active_tags): ?>
                <input type="hidden" name="tags" value="<?= $e(implode(',', $slugs)) ?>">
                <div class="chip-row" aria-label="Active tags">
                    <?php foreach ($active_tags as $tag): ?>
                        <?php $remaining = array_values(array_diff($slugs, [$tag['slug']])); ?>
                        <a class="chip" aria-label="Remove <?= $e($tag['name']) ?>" href="<?= $e(\App\Support\TagFilter::url('/search', ($query !== '' ? ['q' => $query] : []) + ['scope' => $scope, 'order' => $order] + \App\Support\TagFilter::queryForSlugs($remaining))) ?>"><?= $e($tag['name']) ?><?= $this->partial('partials/icon', ['name' => 'x']) ?></a>
                    <?php endforeach; ?>
                </div>
            <?php endif; ?>
            <?php if ($canAddTag): ?>
                <label class="field wide-only">Filter by tag
                    <select class="input" name="tag">
                        <option value="">Choose a tag</option>
                        <?php foreach ($tag_options as $tag): ?><option value="<?= $e($tag['slug']) ?>"><?= $e($tag['name']) ?></option><?php endforeach; ?>
                    </select>
                </label>
            <?php endif; ?>
            <p class="search-query-help muted wide-word" id="search-query-help">Use at least three characters.</p>
            <?php if ($error !== null): ?><p class="field-error" id="search-query-error" role="alert"><?= $e($error) ?></p><?php endif; ?>
            <?= $this->partial('partials/search_tools', [
                'count' => $showCount ? $countLabel : null,
                'scopes' => $scopeLabels, 'scope' => $scope, 'orders' => $orderLabels, 'order' => $order,
                'subjects' => $canAddTag ? $tag_options : [],
            ]) ?>
        </form>

        <?php if (($current_user ?? null) === null): ?>
        <nav class="search-view-bar wide-only" aria-label="Search view">
            <span class="search-view-label">Viewing</span>
            <span class="search-scope-options" role="group" aria-label="Scope">
                <?php foreach ($scopeLabels as $item => $label): ?>
                    <a href="<?= $e($search_query->url($item, $order)) ?>"<?= $item === $scope ? ' class="is-active" aria-current="page"' : '' ?>><?= $e($label) ?></a>
                <?php endforeach; ?>
            </span>
            <span class="search-order-options" role="group" aria-label="Order">
                <?php foreach ($orderLabels as $item => $label): ?>
                    <a href="<?= $e($search_query->url($scope, $item)) ?>"<?= $item === $order ? ' class="is-active" aria-current="page"' : '' ?>><?= $e($label) ?></a>
                <?php endforeach; ?>
            </span>
        </nav>
        <?php endif; ?>

        <?php if ($submitted && $error === null): ?>
            <?php if ($matching_tags): ?>
                <section aria-labelledby="matching-tags"><h2 class="wide-word" id="matching-tags">Matching tags</h2>
                    <?= $this->partial('partials/tag_cards', ['tags' => $matching_tags]) ?>
                </section>
            <?php endif; ?>
            <?php if ($showCount): ?>
                <p class="search-result-count wide-only"><?= $e($countLabel) ?><?= $query !== '' ? ' for “' . $e($query) . '”' : '' ?> · <?= $e($orderCopy) ?></p>
            <?php endif; ?>
            <?php if ($results !== []): ?>
                <ol class="search-results">
                    <?php foreach ($results as $result): ?>
                        <?php $kind = $result['type'] === 'post' ? 'Reply' : 'Topic'; ?>
                        <li class="search-result">
                            <p class="search-result-byline"><span><?= $e($kind) ?></span><span aria-hidden="true"><span class="wide-label">·</span><span class="phone-label">in</span></span><a href="/c/<?= $e($result['board_slug']) ?>"><?= $e($result['board_name']) ?></a></p>
                            <a class="search-result-title" href="<?= $e($result['url']) ?>"><?= $e($result['title']) ?></a>
                            <?php if (($result['snippet'] ?? '') !== ''): ?><p class="search-result-snippet"><?= $result['snippet'] /* HTML-safe plain text from SearchService */ ?></p><?php endif; ?>
                        </li>
                    <?php endforeach; ?>
                </ol>
            <?php elseif (!$matching_tags): ?>
                <div class="search-empty-state">
                    <?= $this->partial('partials/icon', ['name' => 'search-empty', 'class' => 'search-state-icon']) ?>
                    <p class="search-empty-title">Nothing matches that.</p>
                    <p class="muted">Try a shorter phrase, or widen the scope above.</p>
                </div>
            <?php endif; ?>
        <?php elseif (!$submitted): ?>
            <div class="search-initial-state" id="search-query-initial">
                <?= $this->partial('partials/icon', ['name' => 'search-empty', 'class' => 'search-state-icon']) ?>
                <p>Search topic titles and replies across every board you can read.</p>
                <p class="muted">Results always honor board visibility and membership.</p>
            </div>
        <?php endif; ?>
    </div>
</div>
