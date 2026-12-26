<?php /** @var \App\Core\View $this */ ?>
<?php $this->layout('layout'); $this->section('title', $query !== '' ? 'Search: ' . $query : 'Search'); $this->section('robots', 'noindex, nofollow'); $this->section('route', 'search'); ?>
<?php // The field stands on the page's line with its choices (ADR 0078). On a phone it
// says what the page is, so the name is only read out there (ADR 0077).
$this->section('subheader_phone', 'tools'); ?>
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
$slugs = array_column($active_tags, 'slug');
$canAddTag = $tag_options && count($active_tags) < \App\Support\TagFilter::MAX_TAGS;
$showCount = $submitted && $error === null && ($results !== [] || !$matching_tags);
// Highlight literal whole words only. The query never becomes a pattern or
// HTML. Matching and ranking remain the search provider's responsibility.
$wordPattern = '/([\p{L}\p{M}\p{N}_]+)/u';
$terms = [];
foreach (preg_split('/[^\p{L}\p{M}\p{N}_]+/u', $query, -1, PREG_SPLIT_NO_EMPTY) ?: [] as $term) {
    if (mb_strlen($term) >= 3) {
        $terms[mb_strtolower($term)] = true;
    }
}
$highlight = static function (string $text) use ($e, $terms, $wordPattern): void {
    foreach (preg_split($wordPattern, $text, -1, PREG_SPLIT_DELIM_CAPTURE | PREG_SPLIT_NO_EMPTY) ?: [$text] as $part) {
        if (isset($terms[mb_strtolower($part)])) {
            ?><mark><?= $e($part) ?></mark><?php
        } else {
            echo $e($part);
        }
    }
};
?>
<?php $this->start('subheader_leading'); ?>
<div class="page-toolbar search-toolbar">
    <h1 class="forum-page-title">Search forums</h1>
    <form class="search-form" method="get" action="/search" role="search" aria-label="Search forums">
        <div class="search-input-row list-search">
            <input class="search-query-well" type="search" enterkeyhint="search" name="q" value="<?= $e($query) ?>"
                   aria-label="Search forums" aria-describedby="search-query-help<?= $error !== null ? ' search-query-error' : '' ?>"
                   <?= $error !== null ? 'aria-invalid="true" ' : '' ?><?= $tag_options === [] && $active_tags === [] ? 'required ' : '' ?>minlength="3"
                   placeholder="Search topic titles and replies…" autofocus>
            <button type="submit"><span class="sr-only">Search</span><?= $this->partial('partials/icon', ['name' => 'search']) ?></button>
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
        <p class="sr-only" id="search-query-help">Use at least three characters.</p>
        <?php if ($error !== null): ?><p class="field-error" id="search-query-error" role="alert"><?= $e($error) ?></p><?php endif; ?>
        <?= $this->partial('partials/search_tools', [
            'count' => $showCount ? $countLabel : null,
            'scopes' => $scopeLabels, 'scope' => $scope, 'orders' => $orderLabels, 'order' => $order,
            'subjects' => $canAddTag ? $tag_options : [], 'filtered' => $active_tags !== [],
        ]) ?>
    </form>
</div>
<?php $this->stop(); ?>
<div class="search-surface" data-search-scope="<?= $e($scope) ?>" data-search-order="<?= $e($order) ?>">
    <div class="search-column">
        <?php if ($submitted && $error === null): ?>
            <?php if ($matching_tags): ?>
                <section aria-labelledby="matching-tags"><h2 class="sr-only" id="matching-tags">Matching tags</h2>
                    <?= $this->partial('partials/tag_cards', ['tags' => $matching_tags]) ?>
                </section>
            <?php endif; ?>
            <?php if ($results !== []): ?>
                <ol class="search-results">
                    <?php foreach ($results as $index => $result): ?>
                        <?php $kind = $result['type'] === 'post' ? 'Reply' : 'Topic'; ?>
                        <li class="search-result" data-result-kind="<?= $e($result['type']) ?>">
                            <div class="search-result-heading">
                                <a class="search-result-title" href="<?= $e($result['url']) ?>" aria-describedby="search-kind-<?= (int) $index ?>"><?php $highlight($result['title']); ?></a>
                                <span class="wide-label search-result-kind" id="search-kind-<?= (int) $index ?>"><?= $e($kind) ?></span>
                            </div>
                            <?php // The provider supplies escaped plain text. Undo only that encoding, then escape each fragment above. ?>
                            <?php if (($result['snippet'] ?? '') !== ''): ?><p class="search-result-snippet"><?php $highlight(htmlspecialchars_decode($result['snippet'], ENT_QUOTES)); ?></p><?php endif; ?>
                            <p class="search-result-byline"><span class="phone-label"><?= $e($kind) ?> in</span><a href="/c/<?= $e($result['board_slug']) ?>"><?= $e($result['board_name']) ?></a>
                                <span class="search-result-details">
                                    <?php if (($result['author_label'] ?? '') !== ''): ?><span class="search-author"><?= $e($result['author_label']) ?></span><?php endif; ?>
                                    <?= $this->partial('partials/event_time', ['at' => $result['created_at']]) ?>
                                </span>
                            </p>
                        </li>
                    <?php endforeach; ?>
                </ol>
            <?php elseif (!$matching_tags): ?>
                <div class="search-empty-state">
                    <?= $this->partial('partials/icon', ['name' => 'search-empty', 'class' => 'search-state-icon']) ?>
                    <p class="search-empty-title">Nothing matches that.</p>
                    <?php if ($query === ''): ?>
                        <p class="muted">Try a different tag or remove one of the filters.</p>
                        <a class="search-broaden" href="/tags">Browse all tags</a>
                    <?php elseif ($slugs !== [] || $scope !== 'everything'): ?>
                        <p class="muted">Try a shorter phrase, or widen the scope above.</p>
                        <a class="search-broaden" href="<?= $e(\App\Support\TagFilter::url('/search', ['q' => $query, 'scope' => 'everything', 'order' => $order])) ?>">Search without filters</a>
                    <?php else: ?>
                        <p class="muted">Try fewer words or check the spelling.</p>
                        <a class="search-broaden" href="/?pane=boards">Browse boards</a>
                    <?php endif; ?>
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
