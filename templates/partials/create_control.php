<?php /** @var \App\Core\View $this */ ?>
<?php $path = (string) ($request_path ?? '/'); ?>
<?php if (!empty($features['dms'])): ?>
    <details class="create-menu" name="inbox-controls" data-create-menu data-inbox-menu-align="end">
        <summary class="create-trigger" data-create-trigger aria-label="New topic or message">
            <?= $this->partial('partials/icon', ['name' => 'plus']) ?><span class="create-label">New</span><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?>
        </summary>
        <div class="create-menu-panel">
            <a href="<?= $e($topic_href) ?>" tabindex="0"<?= $path === '/compose' ? ' aria-current="page"' : '' ?>>New topic</a>
            <a href="/messages/new" tabindex="0" data-new-message<?= $path === '/messages/new' ? ' aria-current="page"' : '' ?>>New message</a>
        </div>
    </details>
<?php else: ?>
    <a class="create-trigger" data-create-trigger href="<?= $e($topic_href) ?>" tabindex="0" aria-label="New topic"<?= $path === '/compose' ? ' aria-current="page"' : '' ?>><?= $this->partial('partials/icon', ['name' => 'new-topic']) ?><span class="create-label">New topic</span></a>
<?php endif; ?>
