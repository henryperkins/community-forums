<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$feedHeading = isset($saved_feed) ? (string) $saved_feed['name'] : (($feed_view ?? 'following') === 'latest' ? 'Latest' : 'Following');
$this->section('title', $feedHeading);
// Following a "Show avatars" preference that is off, a phone's rows have no face
// and no column for one (ADR 0077).
$showFaces = is_callable($rail_avatars ?? null) ? ($rail_avatars)() : true;
// Between two views the lit one names the page on a phone (ADR 0077).
$hasViews = !isset($saved_feed) && !empty($expanded_feeds);
$this->start('feed_view_controls');
?>
    <?php if (isset($saved_feed)): ?>
        <a href="/settings/boards"><span>Manage<span class="wide-word"> saved feeds</span></span></a>
    <?php else: ?>
    <nav class="inbox-tabs feed-tabs" aria-label="Feed views">
        <a class="inbox-tab<?= ($feed_view ?? 'following') === 'following' ? ' is-active' : '' ?>" href="/feed?view=following"<?= ($feed_view ?? 'following') === 'following' ? ' aria-current="page"' : '' ?>>Following</a>
        <?php if (!empty($expanded_feeds)): ?>
            <a class="inbox-tab<?= ($feed_view ?? 'following') === 'latest' ? ' is-active' : '' ?>" href="/feed?view=latest"<?= ($feed_view ?? 'following') === 'latest' ? ' aria-current="page"' : '' ?>>Latest</a>
        <?php endif; ?>
    </nav>
    <?php endif; ?>
<?php $this->stop(); ?>
<?php if ($current_user !== null): $this->start('subheader_leading'); ?>
    <div class="page-toolbar feed-toolbar">
        <h1 class="forum-page-title<?= $hasViews ? ' wide-word' : '' ?>"><?= $e($feedHeading) ?></h1>
        <?php if ($hasViews): ?>
            <nav class="phone-pair phone-only" aria-label="Feed views">
                <?php foreach (['following' => 'Following', 'latest' => 'Latest'] as $view => $label): ?>
                    <a href="/feed?view=<?= $view ?>"<?= $feed_view === $view ? ' aria-current="page"' : '' ?>><?= $label ?></a>
                <?php endforeach; ?>
            </nav>
        <?php endif; ?>
        <div class="page-toolbar-controls<?= isset($saved_feed) ? '' : ' wide-only' ?>">
            <?php if (isset($saved_feed)): ?>
                <?= $this->block('feed_view_controls') ?>
            <?php else: ?>
                <details class="inbox-menu feed-view-menu" name="inbox-controls" data-inbox-menu data-inbox-menu-align="end">
                    <summary aria-label="Feed view: <?= $e($feedHeading) ?>"><span class="toolbar-control-prefix">View:</span><span><?= $e($feedHeading) ?></span><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></summary>
                    <div class="inbox-menu-panel"><?= $this->block('feed_view_controls') ?></div>
                </details>
            <?php endif; ?>
        </div>
    </div>
<?php $this->stop(); endif; ?>
<div class="read-main read-pad feed">
    <header class="board-header<?= isset($saved_feed) ? '' : ' wide-only' ?>">
        <?php if ($current_user === null): ?><h1><?= $e($feedHeading) ?></h1><?php endif; ?>
        <?php if (isset($saved_feed)): ?>
            <p class="muted"><?= $has_tag_filter ? 'Recent activity in topics matching all selected tags.' : 'Recent visible activity from your saved board selection.' ?></p>
            <?php if ($filter_boards !== []): ?>
                <div class="discussion-related"><h2>Boards</h2><ul>
                    <?php foreach ($filter_boards as $board): ?>
                        <li><a class="discussion-related-tag" href="/c/<?= $e(rawurlencode($board['slug'])) ?>"><?= $e($board['name']) ?></a></li>
                    <?php endforeach; ?>
                </ul></div>
            <?php endif; ?>
            <?php if ($filter_tags !== []): ?>
                <div class="discussion-related"><h2>Tags</h2><ul>
                    <?php foreach ($filter_tags as $tag): ?>
                        <li><a class="discussion-related-tag" href="/tags/<?= $e(rawurlencode($tag['slug'])) ?>"><?= $e($tag['name']) ?></a></li>
                    <?php endforeach; ?>
                </ul></div>
            <?php endif; ?>
        <?php else: ?>
            <p class="muted"><?= ($feed_view ?? 'following') === 'latest' ? 'Recent visible community activity.' : (!empty($expanded_feeds) ? 'Recent activity from people, boards, and tags you follow.' : 'Recent activity from people you follow.') ?></p>
        <?php endif; ?>
    </header>
    <?php if ($current_user === null): ?>
        <?php if (isset($saved_feed)): ?><p><?= $this->block('feed_view_controls') ?></p><?php else: ?><?= $this->block('feed_view_controls') ?><?php endif; ?>
    <?php endif; ?>

    <?php if (empty($items)): ?>
        <?php if (!empty($tags_disabled)): ?>
            <p class="muted empty">Tags are disabled. This saved feed has no activity while tags are off.</p>
        <?php elseif (!empty($unavailable_tag_count)): ?>
            <p class="muted empty"><?= $unavailable_tag_count === 1 ? 'One selected tag is unavailable.' : (int) $unavailable_tag_count . ' selected tags are unavailable.' ?> Update this feed in board settings.</p>
        <?php else: ?>
            <p class="muted empty"><?= isset($saved_feed) ? (!empty($unavailable) ? 'This saved feed is unavailable. Update its filter in board settings.' : 'No visible activity in this saved feed.') : (!empty($expanded_feeds) ? 'Nothing here yet. Follow people, boards, or tags to shape this feed.' : 'Nothing here yet. Follow people to shape this feed.') ?></p>
        <?php endif; ?>
    <?php else: ?>
        <ul class="feed-list<?= $showFaces ? '' : ' is-flat' ?>">
            <?php foreach ($items as $it): ?>
                <?php $author = ($it['author_display_name'] ?? '') !== '' ? $it['author_display_name'] : $it['author_username']; ?>
                <li class="feed-item">
                    <?php if ($showFaces): ?><div class="feed-face phone-only"><?= $this->partial('partials/monogram', ['name' => $author, 'username' => $it['author_username'], 'avatar_path' => $it['author_avatar_path']]) ?></div><?php endif; ?>
                    <div class="feed-meta">
                        <span class="feed-who">
                            <a class="post-author" href="/u/<?= $e($it['author_username']) ?>"><?= $e($author) ?></a>
                            <span class="muted"><?= (int) $it['is_op'] === 1 ? 'started a topic' : 'replied' ?></span>
                        </span>
                        <?= $this->partial('partials/event_time', ['at' => $it['created_at'], 'words' => human_datetime($it['created_at']), 'class' => 'post-time']) ?>
                    </div>
                    <a class="feed-thread" href="/t/<?= (int) $it['thread_id'] ?>-<?= $e($it['thread_slug']) ?>#p<?= (int) $it['id'] ?>"><?= $e($it['thread_title']) ?></a>
                    <span class="feed-board muted"><span class="wide-label">in #<?= $e($it['board_slug']) ?></span><span class="phone-label"><?= $e($it['board_name']) ?></span></span>
                    <p class="feed-excerpt"><?= $e(mb_strimwidth((string) $it['body'], 0, 200, '…')) ?></p>
                </li>
            <?php endforeach; ?>
        </ul>

        <nav class="pager" aria-label="Pagination">
            <?php $pageBase = isset($saved_feed) ? '/feeds/saved/' . (int) $saved_feed['id'] . '?' : '/feed?view=' . rawurlencode($feed_view ?? 'following') . '&'; ?>
            <?php if ($page > 1): ?><a class="btn btn-small" href="<?= $e($pageBase) ?>page=<?= $page - 1 ?>">← Newer</a><?php endif; ?>
            <?php if (!empty($has_more)): ?><a class="btn btn-small" href="<?= $e($pageBase) ?>page=<?= $page + 1 ?>">Older →</a><?php endif; ?>
        </nav>
    <?php endif; ?>
</div>
