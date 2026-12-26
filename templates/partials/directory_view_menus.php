<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * The Boards view on a computer (ADR 0078): what the boards are ordered by and
 * how many topics each one shows, as two menus on the page's line. Their words
 * are the choices in use, so app.js prints them again with the boards. A phone
 * opens the same choices as one sheet (directory_view_sheet).
 *
 *   sorts, peeks, sort, peek, view_url   as directory_view_sheet takes them
 *   note                                 string  what the order goes by
 */
$orders = [];
foreach ($sorts as $value => $label) { $orders[$value] = $value === 'category' ? $label : $label . ' first'; }
$counts = [];
foreach (array_keys($peeks) as $value) { $counts[$value] = $value === 0 ? 'Boards only' : $value . ' topics each'; }
$menus = [
    'sort' => ['name' => 'Order', 'options' => $orders, 'current' => $sort, 'hint' => $note],
    'peek' => ['name' => 'Topic previews', 'options' => $counts, 'current' => $peek, 'hint' => ''],
];
?>
<div class="wide-only" data-viewbar="wide">
<div class="discussion-filters">
    <?php foreach ($menus as $axis => $menu): ?>
    <details class="inbox-menu discussion-control" name="directory-view" data-inbox-menu<?= $axis === 'peek' ? ' data-inbox-menu-align="end"' : '' ?> data-directory-menu="<?= $axis ?>">
        <summary><span class="sr-only"><?= $menu['name'] ?>: </span><span<?= $menu['hint'] === '' ? '' : ' title="' . $e($menu['hint']) . '"' ?>><?= $e($menu['options'][$menu['current']]) ?></span><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></summary>
        <div class="inbox-menu-panel" role="group" aria-label="<?= $menu['name'] ?>">
            <?= $this->partial('partials/directory_view_options', ['axis' => $axis, 'options' => $menu['options'], 'current' => $menu['current'], 'view_url' => $view_url]) ?>
            <?php if ($axis === 'sort'): ?>
                <?php if ($current_user !== null): ?>
                <a class="menu-setting" href="/settings/appearance">Row size: <?= ($appearance['density'] ?? 'comfortable') === 'compact' ? 'Compact' : 'Comfortable' ?></a>
                <?php else: ?>
                <a class="menu-setting" href="/login?next=%2F">Log in to save this view</a>
                <?php endif; ?>
            <?php endif; ?>
        </div>
    </details>
    <?php endforeach; ?>
</div>
</div>
