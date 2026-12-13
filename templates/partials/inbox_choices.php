<?php /** @var \App\Core\View $this */ ?>
<?php if ($kind === 'order'): ?>
    <span class="inbox-scope-group-label">Sort</span>
    <?php foreach (\App\Support\InboxView::ORDERS as $item): ?>
        <a href="<?= $e(\App\Support\InboxView::query($scope, $item)) ?>"<?= $item === $order ? ' class="is-active" aria-current="page"' : '' ?>>
            <span><?= $e(ucfirst(\App\Support\InboxView::ORDER_LABELS[$item]['full'])) ?></span>
            <?php if ($item === $order): ?><?= $this->partial('partials/icon', ['name' => 'check']) ?><?php endif; ?>
        </a>
    <?php endforeach; ?>
<?php else: ?>
    <?php foreach (\App\Support\InboxView::GROUPS as $groupLabel => $groupScopes): ?>
        <?php $visibleGroup = array_values(array_filter($groupScopes, static fn (string $item): bool => isset($available[$item]))); ?>
        <?php if ($visibleGroup !== []): ?>
            <span class="inbox-scope-group-label"><?= $e($groupLabel) ?></span>
            <?php foreach ($visibleGroup as $item): ?>
                <?php
                $itemCount = (int) ($scope_counts[$item] ?? 0);
                // An empty scope stays a destination (its empty state says so),
                // but it recedes, so the scopes holding topics stand out.
                $itemClass = $item === $scope ? ' class="is-active" aria-current="page"' : ($itemCount === 0 ? ' class="is-empty"' : '');
                ?>
                <?php // A view leads with its mark beside its label (ADR 0072); sort choices stay words. ?>
                <a href="<?= $e(\App\Support\InboxView::query($item, $order)) ?>"<?= $itemClass ?>>
                    <span class="inbox-choice-label"><?= $this->partial('partials/icon', ['name' => \App\Support\InboxView::ICONS[$item], 'class' => 'label-mark']) ?><span><?= $e(\App\Support\InboxView::LABELS[$item]) ?></span></span>
                    <span class="inbox-choice-state">
                        <?php if ($item === $scope): ?><?= $this->partial('partials/icon', ['name' => 'check']) ?><?php endif; ?>
                        <span data-inbox-scope-count="<?= $e($item) ?>"><?= $itemCount ?></span>
                    </span>
                </a>
            <?php endforeach; ?>
        <?php endif; ?>
    <?php endforeach; ?>
<?php endif; ?>
