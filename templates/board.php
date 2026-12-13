<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$this->section('title', '#' . $board['name']);
$this->section('canonical', '/c/' . $board['slug']);
if (!empty($board['description'])) {
    $this->section('description', mb_strimwidth((string) $board['description'], 0, 160, '…'));
}
if (($board['visibility'] ?? 'public') !== 'public') {
    $this->section('robots', 'noindex, nofollow');
}
$topicCount = (int) ($board['thread_count'] ?? $total);
$postCount = (int) ($board['post_count'] ?? 0);
$archived = (int) ($board['is_archived'] ?? 0) === 1;
// The eyebrow names the shelf this board sits on. An orphaned board (no
// category row) falls back to the constant the band used before.
$categoryName = trim((string) ($board['category_name'] ?? '')) ?: 'Board';
$accessWord = match ((string) ($board['visibility'] ?? 'public')) {
    'hidden' => 'Hidden',
    'private' => 'Private',
    default => 'Public',
};
// The access fact is its word led by its mark (ADR 0072): the marks the rail
// names for the same boards, and the globe for a public one.
$accessMark = match ((string) ($board['visibility'] ?? 'public')) {
    'hidden' => ['icon' => 'hidden'],
    'private' => ['icon' => 'lock'],
    default => ['icon' => 'public'],
};
$perPage = max(1, (int) $per_page);
$pageCount = max(1, (int) ceil($total / $perPage));
$shownCount = count($threads);
$topicNoun = $total === 1 ? 'topic' : 'topics';
$unreadCount = (int) ($unread_count ?? 0);
$canMarkRead = !empty($can_mark_read);
// Every gutter form posts back to the exact page the reader is on.
$returnTo = '/c/' . $board['slug'] . ($page > 1 ? '?page=' . (int) $page : '');
$newTopicQuery = [
    'board' => (string) $board['slug'],
    'origin' => 'board',
];
foreach (($composer_tags['query'] ?? []) as $tagParam => $tagVal) {
    $newTopicQuery[$tagParam] = $tagVal;
}
$newTopicQuery['return'] = $returnTo;
$newTopicHref = '/compose?' . http_build_query($newTopicQuery, '', '&', PHP_QUERY_RFC3986);
$this->start('subheader_leading');
?>
    <nav class="breadcrumb board-identity-breadcrumb" aria-label="Breadcrumb">
        <a href="/?pane=boards">Forum index</a>
        <span class="breadcrumb-sep" aria-hidden="true">/</span>
        <span aria-current="page"><span class="hash">#</span><?= $e($board['name']) ?></span>
    </nav>
<?php $this->stop(); ?>
<div class="read-main read-pad board-view">
    <header class="board-identity" data-board-identity>
        <div class="board-identity-copy">
            <p class="eyebrow"><?= $e($categoryName) ?></p>
            <h1><span class="hash">#</span><?= $e($board['name']) ?></h1>
            <?php if (!empty($board['description'])): ?><p class="board-identity-description"><?= $e($board['description']) ?></p><?php endif; ?>
        </div>
        <div class="board-identity-aside">
            <?php /* Label + value, ruled apart — the facts read as a register
                     rather than a run-on sentence, and each one names itself. */ ?>
            <dl class="board-identity-facts" aria-label="Board facts">
                <div data-board-fact="visibility">
                    <dt>Access</dt>
                    <dd><?= $this->partial('partials/icon', ['name' => $accessMark['icon'], 'class' => 'label-mark']) ?><?= $accessWord ?></dd>
                </div>
                <?php if ($archived): ?>
                    <div data-board-fact="archive">
                        <dt>Status</dt>
                        <dd><?= $this->partial('partials/icon', ['name' => 'archived', 'class' => 'label-mark']) ?>Archived</dd>
                    </div>
                <?php endif; ?>
            </dl>
            <?php if (!empty($can_follow_board) || !empty($can_post)): ?>
                <div class="board-identity-actions">
                    <?php if (!empty($can_follow_board)): ?>
                        <form method="post" action="/b/<?= (int) $board['id'] ?>/follow">
                            <?= $this->csrfField() ?>
                            <button class="btn btn-secondary<?= !empty($is_following_board) ? ' btn-on' : '' ?>" type="submit" data-follow-board aria-pressed="<?= !empty($is_following_board) ? 'true' : 'false' ?>" title="Following affects your discovery feed; it does not change this board's order."><?= !empty($is_following_board) ? 'Following' : 'Follow board' ?></button>
                        </form>
                    <?php endif; ?>
                    <?php if (!empty($can_post)): ?>
                        <a class="btn btn-accent" id="new-topic" href="<?= $e($newTopicHref) ?>" data-board-new-topic>
                            <?= $this->partial('partials/icon', ['name' => 'new-topic']) ?>
                            <span>New topic</span>
                        </a>
                    <?php endif; ?>
                </div>
            <?php endif; ?>
            <details class="board-details">
                <summary><span>Board details</span><?= $this->partial('partials/icon', ['name' => 'chevron-right', 'class' => 'disclosure-chevron']) ?></summary>
                <p data-board-fact="posts"><?= $e(number_format($postCount)) ?> <?= $postCount === 1 ? 'post' : 'posts' ?></p>
                <?php if (!empty($can_follow_board)): ?>
                    <p>Following affects your discovery feed; it does not change this board's order.</p>
                <?php endif; ?>
            </details>
        </div>
    </header>

    <?php /* A pointer-only echo of the slab for the scrolled state. aria-hidden
             because the slab's own controls are still in the DOM below; the
             header link and FAB keep keyboard and touch paths intact. The
             wrapper is zero-height, so it costs no flow height either way. */ ?>
    <div class="board-identity-sticky" aria-hidden="true">
        <div class="board-identity-condensed">
            <h2><span class="hash">#</span><?= $e($board['name']) ?></h2>
            <?php if (!empty($can_post)): ?>
                <a class="btn btn-accent" tabindex="-1" href="<?= $e($newTopicHref) ?>" data-board-new-topic-sticky hidden><span>New topic</span></a>
            <?php endif; ?>
        </div>
    </div>

    <?php if ($archived): ?>
        <div class="joinbar joinbar-archived" data-archived-banner>This board is retired and read-only. You can still read and search its topics, but new topics and replies are closed.</div>
    <?php elseif ($current_user === null): ?>
        <div class="joinbar">You're browsing as a guest — <a href="/login?next=<?= $e(rawurlencode($newTopicHref)) ?>">log in</a> to start a topic.</div>
    <?php endif; ?>

    <section class="board-topics<?= ($show_avatars ?? true) ? '' : ' is-flat' ?>" data-board-topics aria-labelledby="board-topics-heading">
        <?php /* The header carries the row's own track list, so its labels rule
                 the columns beneath them instead of merely sitting above them. */ ?>
        <header class="board-topics-heading">
            <div class="board-topics-heading-main">
                <p class="eyebrow">Latest activity</p>
                <h2 id="board-topics-heading">Topics <span data-board-fact="topics"><?= $e(number_format($topicCount)) ?></span></h2>
                <p class="board-topics-order">Pinned first, then last post</p>
            </div>
            <div class="board-topics-heading-aside">
                <?php if ($canMarkRead && $unreadCount > 0): ?>
                    <span class="board-topics-unread" data-board-unread><?= (int) $unreadCount ?> unread</span>
                    <form method="post" action="/c/<?= $e($board['slug']) ?>/read">
                        <?= $this->csrfField() ?>
                        <input type="hidden" name="return" value="<?= $e($returnTo) ?>">
                        <button class="board-topics-markread" type="submit" data-mark-board-read>Mark all read</button>
                    </form>
                <?php endif; ?>
            </div>
        </header>

        <?php if (empty($threads)): ?>
            <div class="board-empty">
                <?= $this->partial('partials/icon', ['name' => 'board-empty', 'class' => 'board-empty-mark']) ?>
                <p class="board-empty-headline">No topics here yet.</p>
                <?php if (!empty($can_post)): ?>
                    <p class="board-empty-sub">Be the first to open one in #<?= $e($board['name']) ?>.</p>
                    <a class="btn btn-secondary board-empty-cta" href="<?= $e($newTopicHref) ?>" data-board-new-topic-empty>New topic</a>
                <?php endif; ?>
            </div>
        <?php else: ?>
            <ul class="thread-list board-topics-list">
                <?php foreach ($threads as $t): ?>
                    <?= $this->partial('partials/thread_row', [
                        't' => $t,
                        'board' => $board,
                        'show_avatars' => $show_avatars ?? true,
                        'presentation' => 'board',
                        'tags' => $row_tags[$t['id']] ?? [],
                        'board_page' => $page,
                        'read_toggle' => $canMarkRead,
                        'return_to' => $returnTo,
                    ]) ?>
                <?php endforeach; ?>
            </ul>

            <?= $this->partial('partials/pagination', [
                'page' => $page,
                'pages' => $pageCount,
                'base_url' => '/c/' . $board['slug'] . '?',
                'variant' => 'board',
                'count_label' => 'Showing ' . number_format($shownCount) . ' of ' . number_format($total) . ' ' . $topicNoun,
            ]) ?>
        <?php endif; ?>
    </section>

    <?php if (!empty($can_post)): ?>
        <a class="fab" href="<?= $e($newTopicHref) ?>" aria-label="Start a new topic" data-board-new-topic-fab><?= $this->partial('partials/icon', ['name' => 'new-topic']) ?></a>
    <?php endif; ?>
</div>
