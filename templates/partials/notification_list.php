<?php $filterUrl = static fn (string $filter): string => \App\Service\NotificationReadService::historyUrl($base_path, ['filter' => $filter]); ?>
<?php if ($base_path === '/notifications'): ?>
<?php $this->start('subheader_leading'); ?>
<div class="page-toolbar notification-toolbar">
    <div class="notification-heading">
        <h1 class="forum-page-title" data-notification-heading aria-label="<?= $page['unread'] > 0 ? 'Notifications, ' . (int) $page['unread'] . ' unread' : 'Notifications' ?>">Notifications <span class="badge" data-notification-count aria-hidden="true"<?= $page['unread'] === 0 ? ' hidden' : '' ?>><?= $page['unread'] > 99 ? '99+' : (int) $page['unread'] ?></span></h1>
    </div>
    <?php /* A phone has its filters on this line, and its older pages after the list (ADR 0077). */ ?>
    <div class="page-tools">
    <nav class="phone-pair phone-only" aria-label="Notification history">
        <a href="<?= $e($filterUrl('all')) ?>"<?= $page['unread_only'] ? '' : ' aria-current="page"' ?>>All</a>
        <a href="<?= $e($filterUrl('unread')) ?>"<?= $page['unread_only'] ? ' aria-current="page"' : '' ?>>Unread <span class="phone-pair-count" data-notification-count<?= $page['unread'] === 0 ? ' hidden' : '' ?>><?= $page['unread'] > 99 ? '99+' : (int) $page['unread'] ?></span></a>
    </nav>
    <details class="inbox-menu notification-filter-menu wide-only" name="inbox-controls" data-inbox-menu>
        <summary><?= $page['unread_only'] ? 'Unread' : 'All' ?><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></summary>
        <div class="inbox-menu-panel">
    <nav class="notification-history" aria-label="Notification history">
        <?php foreach (['all' => 'All', 'unread' => 'Unread'] as $filter => $label): ?>
            <a href="<?= $e(\App\Service\NotificationReadService::historyUrl($base_path, ['filter' => $filter])) ?>"<?= $page['unread_only'] === ($filter === 'unread') ? ' aria-current="page"' : '' ?>><?= $e($label) ?></a>
        <?php endforeach; ?>
        <?php if ($page['before'] !== null): ?><a href="<?= $e(\App\Service\NotificationReadService::historyUrl($base_path, ['filter' => $page['unread_only'] ? 'unread' : 'all'])) ?>">Latest</a><?php endif; ?>
        <?php if ($page['next_before'] !== null): ?><a rel="next" href="<?= $e(\App\Service\NotificationReadService::historyUrl($base_path, ['filter' => $page['unread_only'] ? 'unread' : 'all', 'before' => $page['next_before']])) ?>">Next</a><?php endif; ?>
    </nav>
        </div>
    </details>
    <details class="inbox-menu notification-action-menu" name="inbox-controls" data-inbox-menu data-inbox-menu-align="end">
        <summary aria-label="Notification actions"><?= $this->partial('partials/icon', ['name' => 'more-horizontal']) ?></summary>
        <div class="inbox-menu-panel">
        <div class="notification-actions">
            <form method="post" action="/notifications/read-all"><?= $this->csrfField() ?><input type="hidden" name="return" value="<?= $e($return_path) ?>"><button class="linkbtn" type="submit"<?= $page['unread'] === 0 ? ' disabled' : '' ?>>Mark all read</button></form>
            <form method="post" action="/notifications/clear"><?= $this->csrfField() ?><input type="hidden" name="return" value="<?= $e($return_path) ?>"><button class="linkbtn danger" type="submit"<?= empty($page['items']) && $page['unread'] === 0 && empty($page['before']) && !$page['unread_only'] ? ' disabled' : '' ?>>Clear all</button></form>
        </div>
        </div>
    </details>
    </div>
</div>
<?php $this->stop(); ?>
<?php endif; ?>
<?php /** Presentation page and validated paths supplied by the controller. */ ?>
<section class="notification-panel">
    <?php if ($base_path !== '/notifications'): ?>
    <header class="notification-heading">
        <h1 data-notification-heading aria-label="<?= $page['unread'] > 0 ? 'Notifications, ' . (int) $page['unread'] . ' unread' : 'Notifications' ?>">Notifications <span class="badge" data-notification-count aria-hidden="true"<?= $page['unread'] === 0 ? ' hidden' : '' ?>><?= $page['unread'] > 99 ? '99+' : (int) $page['unread'] ?></span></h1>
        <div class="notification-actions">
            <form method="post" action="/notifications/read-all"><?= $this->csrfField() ?><input type="hidden" name="return" value="<?= $e($return_path) ?>"><button class="linkbtn" type="submit"<?= $page['unread'] === 0 ? ' disabled' : '' ?>>Mark all read</button></form>
            <form method="post" action="/notifications/clear"><?= $this->csrfField() ?><input type="hidden" name="return" value="<?= $e($return_path) ?>"><button class="linkbtn danger" type="submit"<?= empty($page['items']) && $page['unread'] === 0 && empty($page['before']) && !$page['unread_only'] ? ' disabled' : '' ?>>Clear all</button></form>
        </div>
    </header>
    <nav class="notification-history" aria-label="Notification history">
        <?php foreach (['all' => 'All', 'unread' => 'Unread'] as $filter => $label): ?>
            <a href="<?= $e(\App\Service\NotificationReadService::historyUrl($base_path, ['filter' => $filter])) ?>"<?= $page['unread_only'] === ($filter === 'unread') ? ' aria-current="page"' : '' ?>><?= $e($label) ?></a>
        <?php endforeach; ?>
        <?php if ($page['before'] !== null): ?><a href="<?= $e(\App\Service\NotificationReadService::historyUrl($base_path, ['filter' => $page['unread_only'] ? 'unread' : 'all'])) ?>">Latest</a><?php endif; ?>
        <?php if ($page['next_before'] !== null): ?><a rel="next" href="<?= $e(\App\Service\NotificationReadService::historyUrl($base_path, ['filter' => $page['unread_only'] ? 'unread' : 'all', 'before' => $page['next_before']])) ?>">Next</a><?php endif; ?>
    </nav>
    <?php endif; ?>

    <p class="notification-prose wide-only">Activity involving your account. Topics you follow are in your <a href="/inbox">inbox</a>. <a href="/settings/notifications">Notification settings</a></p>

    <?php if (empty($page['items'])): ?><p class="muted empty"><?= $page['unread_only'] ? 'All caught up. No unread notifications.' : ($page['before'] !== null ? 'No older notifications.' : 'No notifications yet.') ?></p><?php endif; ?>
    <ul class="notification-list" data-notification-list>
        <?php foreach ($page['items'] as $item): ?><?= $this->partial('partials/notification_row', ['item' => $item, 'return_path' => $return_path]) ?><?php endforeach; ?>
    </ul>
    <?php if ($base_path === '/notifications' && ($page['before'] !== null || $page['next_before'] !== null)): ?>
        <nav class="pager phone-only" aria-label="Notification pages">
            <?php if ($page['before'] !== null): ?><a class="btn btn-small" href="<?= $e($filterUrl($page['unread_only'] ? 'unread' : 'all')) ?>">Latest</a><?php endif; ?>
            <?php if ($page['next_before'] !== null): ?><a class="btn btn-small" rel="next" href="<?= $e(\App\Service\NotificationReadService::historyUrl($base_path, ['filter' => $page['unread_only'] ? 'unread' : 'all', 'before' => $page['next_before']])) ?>">Next</a><?php endif; ?>
        </nav>
    <?php endif; ?>
    <p class="notification-prose phone-only">Topics you follow are in your <a href="/inbox">inbox</a>. <a href="/settings/notifications">Notification settings</a></p>
</section>
