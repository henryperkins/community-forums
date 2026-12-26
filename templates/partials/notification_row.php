<?php /** @var \App\Core\View $this */ ?>
<li class="notification-row <?= $item['is_read'] ? 'is-read' : 'is-unread' ?>">
    <form method="post" action="/notifications/<?= (int) $item['id'] ?>/read">
        <?= $this->csrfField() ?><input type="hidden" name="return" value="<?= $e($return_path) ?>">
        <button class="notification-open" type="submit">
            <span class="notification-icon"><?= $this->partial('partials/icon', ['name' => $item['icon']]) ?></span>
            <span class="notification-body">
                <?php if (!$item['is_read']): ?><span class="notification-unread-dot" aria-hidden="true"></span><span class="sr-only">Unread. </span><?php endif; ?>
                <span class="notification-message"><?php if ($item['actor'] !== null): ?><strong class="notification-actor"><?= $e($item['actor']) ?></strong> <?php endif; ?><?= $e($item['message']) ?></span>
                <?php if ($item['context'] !== ''): ?>
                    <?php // On phones the title starts a line. Keep the preposition in the spoken sentence. ?>
                    <?php if ($item['type'] === 'new_thread'): ?><span class="wide-label" aria-hidden="true">·</span>
                    <?php elseif ($item['type'] === 'reaction'): ?><span class="wide-word">in</span>
                    <?php endif; ?>
                    <span class="notification-context"><?= $e($item['context']) ?></span>
                <?php endif; ?>
                <span class="sr-only">. <?= $e($item['action_label']) ?>.</span>
            </span>
            <?= $this->partial('partials/event_time', ['at' => $item['created_at']]) ?>
        </button>
    </form>
</li>
