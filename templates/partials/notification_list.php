<?php
/**
 * What happened to a member's account, at /notifications and in the home page's
 * notices pane: the page's line, one row each, the way to older ones, and where
 * else to look (ADRs 0077, 0078). The controller supplies the page and the
 * validated paths.
 */
$filter = $page['unread_only'] ? 'unread' : 'all';
$url = static fn (string $filter, array $query = []): string => \App\Service\NotificationReadService::historyUrl($base_path, ['filter' => $filter] + $query);
$unread = (int) $page['unread'];
$nothing = empty($page['items']) && $unread === 0 && empty($page['before']) && !$page['unread_only'];
?>
<?php $this->start('subheader_leading'); ?>
<div class="page-toolbar notification-toolbar">
    <h1 class="forum-page-title" data-notification-heading aria-label="<?= $unread > 0 ? 'Notifications, ' . $unread . ' unread' : 'Notifications' ?>">Notifications</h1>
    <div class="page-tools">
    <nav class="plain-choices" aria-label="Notification history">
        <a href="<?= $e($url('all')) ?>"<?= $filter === 'all' ? ' aria-current="page"' : '' ?>>All</a>
        <a href="<?= $e($url('unread')) ?>"<?= $filter === 'unread' ? ' aria-current="page"' : '' ?>>Unread <span class="plain-choices-count" data-notification-count<?= $unread === 0 ? ' hidden' : '' ?>><?= $unread > 99 ? '99+' : $unread ?></span></a>
    </nav>
    <details class="inbox-menu notification-action-menu" name="inbox-controls" data-inbox-menu data-inbox-menu-align="end">
        <summary aria-label="Notification actions"><?= $this->partial('partials/icon', ['name' => 'more-horizontal']) ?></summary>
        <div class="inbox-menu-panel">
        <div class="notification-actions">
            <form method="post" action="/notifications/read-all"><?= $this->csrfField() ?><input type="hidden" name="return" value="<?= $e($return_path) ?>"><button class="linkbtn" type="submit"<?= $unread === 0 ? ' disabled' : '' ?>>Mark all read</button></form>
            <form method="post" action="/notifications/clear"><?= $this->csrfField() ?><input type="hidden" name="return" value="<?= $e($return_path) ?>"><button class="linkbtn danger" type="submit"<?= $nothing ? ' disabled' : '' ?>>Clear all</button></form>
        </div>
        </div>
    </details>
    </div>
</div>
<?php $this->stop(); ?>
<section class="notification-panel">
    <?php if (empty($page['items'])): ?><p class="muted empty"><?= $page['unread_only'] ? 'All caught up. No unread notifications.' : ($page['before'] !== null ? 'No older notifications.' : 'No notifications yet.') ?></p><?php endif; ?>
    <ul class="notification-list" data-notification-list>
        <?php foreach ($page['items'] as $item): ?><?= $this->partial('partials/notification_row', ['item' => $item, 'return_path' => $return_path]) ?><?php endforeach; ?>
    </ul>
    <?php if ($page['before'] !== null || $page['next_before'] !== null): ?>
        <nav class="pager" aria-label="Notification pages">
            <?php if ($page['before'] !== null): ?><a class="btn btn-small" href="<?= $e($url($filter)) ?>">Latest</a><?php endif; ?>
            <?php if ($page['next_before'] !== null): ?><a class="btn btn-small" rel="next" href="<?= $e($url($filter, ['before' => $page['next_before']])) ?>">Next</a><?php endif; ?>
        </nav>
    <?php endif; ?>
    <p class="notification-prose"><span>Topics you follow are in your <a href="/inbox">inbox</a>.</span> <a href="/settings/notifications">Notification settings</a></p>
</section>
