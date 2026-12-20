<?php /** @var \App\Core\View $this */ ?>
<?php if (!empty($status_history)): ?>
<details class="thread-status-history" data-thread-status-history>
    <summary class="linkbtn">Status history<?= $this->partial('partials/icon', ['name' => 'chevron-right', 'class' => 'topic-tools-chevron']) ?></summary>
    <ol class="thread-status-history-list">
        <?php foreach ($status_history as $event): ?>
            <li>
                <strong><?= $e($status_labels[$event['new_status']] ?? label_text((string) $event['new_status'])) ?></strong>
                <?php if (!empty($event['previous_status'])): ?>
                    <span>← <?= $e($status_labels[$event['previous_status']] ?? label_text((string) $event['previous_status'])) ?></span>
                <?php endif; ?>
                <?php // The forum's own reasons read as words after who and when; a member's typed reason stays quoted. ?>
                <span>· <?= $e($event['actor_label'] ?? 'System') ?> · <?= $e(human_datetime($event['created_at'])) ?><?php if (!empty($event['system_reason'])): ?> · <?= $e($event['system_reason']) ?><?php endif; ?></span>
                <?php if (empty($event['system_reason']) && ($event['reason'] ?? '') !== ''): ?><em>“<?= $e($event['reason']) ?>”</em><?php endif; ?>
            </li>
        <?php endforeach; ?>
    </ol>
</details>
<?php endif; ?>
