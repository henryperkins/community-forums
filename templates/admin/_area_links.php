<?php /** @var \App\Core\View $this */ ?>
<?php // Both responsive area menus consume the same role- and flag-filtered destinations, ?>
<?php // and each item leads with its area's mark (ADR 0072, release 4). ?>
<?php foreach ($entries as $key => $entry): ?>
    <?php $mark = $this->partial('partials/icon', ['name' => $entry['icon'], 'class' => 'label-mark']); ?>
    <?php if ($key === $area): ?>
        <span class="<?= $e($item_class) ?> is-active" aria-current="page"><?= $mark ?><?= $e($entry['label']) ?></span>
    <?php elseif (!$entry['enabled']): ?>
        <span class="<?= $e($item_class) ?> is-disabled" aria-disabled="true" data-destination="<?= $e($entry['href']) ?>">
            <?= $mark ?>
            <span class="subnav-item-label"><?= $e($entry['label']) ?></span>
            <span class="subnav-item-note"><?= $e($disabled_note) ?></span>
        </span>
    <?php else: ?>
        <a class="<?= $e($item_class) ?>" href="<?= $e($entry['href']) ?>"><?= $mark ?><?= $e($entry['label']) ?></a>
    <?php endif; ?>
<?php endforeach; ?>
