<?php /** @var \App\Core\View $this */ ?>
<?php
$choices = compact('scope', 'order', 'available', 'scope_counts');
$countText = (int) $total . ((int) $total === 1 ? ' topic' : ' topics');
// A phone's one-line trigger names the order only when it is not the usual one.
$usualOrder = $order === 'active' ? ' class="is-usual-order"' : '';
// Beside the reading pane the line is as wide as the list, so the order gives up a word before the view does.
$tight = \App\Support\InboxView::needsShortOrder($scope, $order, (int) $total) ? ' is-tight' : '';
?>
<nav class="inbox-view-bar<?= $tight ?>" aria-label="Inbox view">
    <details class="inbox-scope-menu inbox-menu" name="inbox-controls" data-inbox-scope-menu data-inbox-menu>
        <summary aria-label="Show: <?= $e($scopeLabel) ?>, <?= $e($countText) ?>">
            <span class="inbox-selected-scope"><?= $e($scopeLabel) ?></span>
            <span class="inbox-scope-count" data-inbox-current-count><?= (int) $total ?></span>
            <?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?>
        </summary>
        <div class="inbox-scope-menu-panel inbox-menu-panel">
            <?= $this->partial('partials/inbox_choices', ['kind' => 'scope'] + $choices) ?>
        </div>
    </details>
    <details class="inbox-sort-menu inbox-menu" name="inbox-controls" data-inbox-menu>
        <summary aria-label="Sort: <?= $e(ucfirst($orderLabel['full'])) ?>">
            <span class="inbox-order-full"><?= $e(ucfirst($orderLabel['full'])) ?></span><span class="inbox-order-short" aria-hidden="true"><?= $e($orderLabel['short']) ?></span>
            <?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?>
        </summary>
        <div class="inbox-menu-panel">
            <?= $this->partial('partials/inbox_choices', ['kind' => 'order'] + $choices) ?>
        </div>
    </details>
    <details class="inbox-compact-menu inbox-menu" name="inbox-controls" data-inbox-menu>
        <summary aria-label="Show: <?= $e($scopeLabel) ?>, <?= $e($countText) ?>; Sort: <?= $e(ucfirst($orderLabel['full'])) ?>">
            <span class="inbox-selected-scope"><?= $e($scopeLabel) ?></span>
            <span class="inbox-compact-meta"><span class="inbox-scope-count"><span data-inbox-current-count><?= (int) $total ?></span> <span data-inbox-count-label><?= (int) $total === 1 ? 'topic' : 'topics' ?></span></span><span<?= $usualOrder ?> aria-hidden="true"> · </span><span<?= $usualOrder ?>><?= $e($orderLabel['short']) ?></span></span>
            <?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?>
        </summary>
        <?php /* The panel reads in the order its trigger does: which topics, then
                 in what sequence. Sort is the rarer change, and the trigger
                 already names it, so it waits below the scopes. */ ?>
        <div class="inbox-menu-panel inbox-scope-menu-panel">
            <?= $this->partial('partials/inbox_choices', ['kind' => 'scope'] + $choices) ?>
            <?= $this->partial('partials/inbox_choices', ['kind' => 'order'] + $choices) ?>
        </div>
    </details>
</nav>
