<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * The Boards view on a phone (ADR 0077): what the list is ordered by, beside the
 * page's name, opening the choices a computer has in two menus
 * (directory_view_menus). It is a native disclosure; app.js opens it as a sheet
 * from the bottom of the screen.
 *
 *   sorts     array<string, string>    order => label
 *   peeks     array<int, string>       previews per board => label
 *   sort      string                   the order in use
 *   peek      int                      the previews in use
 *   view_url  callable(array): string  the page's address with one axis changed
 */
?>
<div class="phone-only" data-directory-view-shell>
<details class="directory-viewbar-mobile" data-viewbar="narrow" data-directory-view-sheet>
    <summary><span class="wide-word">Viewing </span><strong><?= $e($sorts[$sort] ?? $sorts['category']) ?></strong><span class="wide-word"><?= $peek > 0 ? ' · ' . $peek . ' previews' : ' · no previews' ?></span><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></summary>
    <div class="directory-viewbar-mobile-panel">
        <span class="directory-viewbar__label">Order</span>
        <div class="directory-viewbar__choices" role="group" aria-label="Order">
            <?= $this->partial('partials/directory_view_options', ['axis' => 'sort', 'options' => $sorts, 'current' => $sort, 'view_url' => $view_url]) ?>
        </div>
        <span class="directory-viewbar__label">Topic previews</span>
        <div class="directory-viewbar__peek" role="group" aria-label="Topic previews">
            <?= $this->partial('partials/directory_view_options', ['axis' => 'peek', 'options' => $peeks, 'current' => $peek, 'view_url' => $view_url]) ?>
        </div>
        <?php if ($current_user === null): ?>
            <p class="directory-guest-note">Choose an order and preview count for this visit. <a href="/login?next=%2F">Log in</a> to save this view.</p>
        <?php endif; ?>
        <a class="directory-viewbar-mobile-settings" href="/settings/appearance">Row size: <?= ($appearance['density'] ?? 'comfortable') === 'compact' ? 'Compact' : 'Comfortable' ?></a>
    </div>
</details>
</div>
