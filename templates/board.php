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
// An orphaned board has no category row.
$categoryName = trim((string) ($board['category_name'] ?? ''));
// The access fact is its word led by its mark (ADR 0072): the marks the side
// list names the same boards by. One map, so the two cannot drift apart. That a
// board is public goes without saying, so it has no mark here.
$access = match ((string) ($board['visibility'] ?? 'public')) {
    'hidden' => ['word' => 'Hidden', 'icon' => 'hidden'],
    'private' => ['word' => 'Private', 'icon' => 'lock'],
    default => ['word' => 'Public', 'icon' => null],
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
// The header's New is the only one on the page, so it starts in the board being
// read, with the tag this page brings along. The board can still be changed
// there, except an unlisted one, which no picker names (ADRs 0077, 0078).
if (!empty($can_post)) {
    $listed = ($board['visibility'] ?? 'public') !== 'hidden';
    $this->section('compose_href', $listed ? '/compose?' . http_build_query(array_diff_key($newTopicQuery, ['origin' => '']), '', '&', PHP_QUERY_RFC3986) : $newTopicHref);
}
?>
<div class="read-main read-pad board-view">
    <?php /* One line holds the way back, the name and what a reader can do with the
             board (ADRs 0077, 0078). Its access and its state are printed where
             they are out of the ordinary; the rest is under Board details. */ ?>
    <header class="board-identity" data-board-identity>
        <a class="page-back" href="/?pane=boards"><?= $this->partial('partials/icon', ['name' => 'chevron-left']) ?><span class="sr-only">Back to Boards</span></a>
        <h1><span class="hash">#</span><?= $e($board['name']) ?></h1>
        <?php if (!empty($board['description'])): ?><p class="board-identity-description"><?= $e($board['description']) ?></p><?php endif; ?>
        <?php if ($access['icon'] !== null || $archived): ?>
            <dl class="board-identity-facts" aria-label="Board facts">
                <?php if ($access['icon'] !== null): ?>
                    <div data-board-fact="visibility">
                        <dt>Access</dt>
                        <dd><?= $this->partial('partials/icon', ['name' => $access['icon'], 'class' => 'label-mark']) ?><?= $access['word'] ?></dd>
                    </div>
                <?php endif; ?>
                <?php if ($archived): ?>
                    <div data-board-fact="archive">
                        <dt>Status</dt>
                        <dd><?= $this->partial('partials/icon', ['name' => 'archived', 'class' => 'label-mark']) ?>Archived</dd>
                    </div>
                <?php endif; ?>
            </dl>
        <?php endif; ?>
        <?php if (!empty($can_follow_board)): ?>
            <form class="board-identity-follow" method="post" action="/b/<?= (int) $board['id'] ?>/follow">
                <?= $this->csrfField() ?>
                <button class="btn btn-secondary<?= !empty($is_following_board) ? ' btn-on' : '' ?>" type="submit" data-follow-board aria-pressed="<?= !empty($is_following_board) ? 'true' : 'false' ?>" title="Following affects your discovery feed; it does not change this board's order."><?php if (!empty($is_following_board)): ?><?= $this->partial('partials/icon', ['name' => 'check', 'class' => 'wide-only']) ?>Following<?php else: ?><?= $this->partial('partials/icon', ['name' => 'plus', 'class' => 'wide-only']) ?><span>Follow<span class="sr-only"> board</span></span><?php endif; ?></button>
            </form>
        <?php endif; ?>
        <details class="board-details" data-board-details>
            <summary><?= $this->partial('partials/icon', ['name' => 'info']) ?><span class="wide-word">Board details</span></summary>
            <div class="board-details-panel">
                <p><?= $access['word'] ?> board<?= $categoryName === '' ? '' : ' in ' . $e($categoryName) ?></p>
                <p data-board-fact="posts"><?= $e(number_format($postCount)) ?> <?= $postCount === 1 ? 'post' : 'posts' ?></p>
                <?php if (!empty($can_follow_board)): ?>
                    <p>Following affects your discovery feed; it does not change this board's order.</p>
                <?php endif; ?>
            </div>
        </details>
    </header>

    <?php if ($archived): ?>
        <div class="joinbar joinbar-archived" data-archived-banner>This board is retired and read-only. You can still read and search its topics, but new topics and replies are closed.</div>
    <?php elseif ($current_user === null): ?>
        <div class="joinbar">You're browsing as a guest — <a href="/login?next=<?= $e(rawurlencode($newTopicHref)) ?>">log in</a> to start a topic.</div>
    <?php endif; ?>

    <section class="board-topics" data-board-topics aria-labelledby="board-topics-heading">
        <header class="board-topics-heading<?= $canMarkRead && $unreadCount > 0 ? ' has-unread' : '' ?>">
            <h2 id="board-topics-heading"><span data-board-fact="topics"><?= $e(number_format($topicCount)) ?></span> <?= $topicCount === 1 ? 'topic' : 'topics' ?></h2>
            <?php if (!empty($threads)): ?><p class="board-topics-order">Pinned first, then last post</p><?php endif; ?>
            <?php if ($canMarkRead && $unreadCount > 0): ?>
                <span class="board-topics-unread" data-board-unread><?= $e(number_format($unreadCount)) ?> unread</span>
                <form method="post" action="/c/<?= $e($board['slug']) ?>/read">
                    <?= $this->csrfField() ?>
                    <input type="hidden" name="return" value="<?= $e($returnTo) ?>">
                    <button class="board-topics-markread" type="submit" data-mark-board-read>Mark all read</button>
                </form>
            <?php endif; ?>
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
                // The heading already counts the topics of a board that fits one page.
                'count_label' => $pageCount > 1 ? 'Showing ' . number_format($shownCount) . ' of ' . number_format($total) . ' ' . $topicNoun : '',
            ]) ?>
        <?php endif; ?>
    </section>
</div>
