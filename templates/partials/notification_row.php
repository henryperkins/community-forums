<?php /** @var \App\Core\View $this */ ?>
<li class="notification-row <?= $item['is_read'] ? 'is-read' : 'is-unread' ?>">
    <form method="post" action="/notifications/<?= (int) $item['id'] ?>/read">
        <?= $this->csrfField() ?><input type="hidden" name="return" value="<?= $e($return_path) ?>">
        <button class="notification-open" type="submit">
            <span class="notification-icon"><?= $this->partial('partials/icon', ['name' => $item['icon']]) ?></span>
            <span class="notification-body">
                <?php if (!$item['is_read']): ?><span class="notification-unread-dot" aria-hidden="true"></span><span class="sr-only">Unread. </span><?php endif; ?>
                <span class="notification-message"><?= $e($item['message']) ?></span>
                <?php if ($item['context'] !== ''): ?><span class="notification-context"><span class="wide-label">“</span><?= $e($item['context']) ?><span class="wide-label">”</span></span><?php endif; ?>
                <span class="sr-only">. <?= $e($item['action_label']) ?>.</span>
            </span>
            <?= $this->partial('partials/event_time', ['at' => $item['created_at']]) ?>
        </button>
    </form>
</li>
