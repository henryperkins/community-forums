<?php /** @var \App\Core\View $this */ ?>
<?php
$active = isset($active) && is_string($active) ? $active : '';
$groups = [
    [
        'label' => 'Account',
        'items' => [
            ['key' => 'profile', 'label' => 'Profile', 'href' => '/settings/account', 'icon' => 'settings-profile'],
            ['key' => 'security', 'label' => 'Security', 'href' => '/settings/security', 'icon' => 'shield'],
            ['key' => 'privacy', 'label' => 'Privacy', 'href' => '/settings/privacy', 'icon' => 'eye'],
        ],
    ],
    [
        'label' => 'Reading & writing',
        'items' => [
            ['key' => 'appearance', 'label' => 'Appearance', 'href' => '/settings/appearance', 'icon' => 'sun'],
            ['key' => 'reading', 'label' => 'Reading', 'href' => '/settings/preferences', 'icon' => 'book'],
            ['key' => 'composing', 'label' => 'Composing', 'href' => '/settings/composing', 'icon' => 'edit-3'],
            ['key' => 'drafts', 'label' => 'Drafts', 'href' => '/drafts', 'icon' => 'file', 'feature' => 'drafts'],
            ['key' => 'boards', 'label' => 'Boards', 'href' => '/settings/boards', 'icon' => 'boards'],
        ],
    ],
    [
        'label' => 'Community',
        'items' => [
            ['key' => 'notifications', 'label' => 'Notifications', 'href' => '/settings/notifications', 'icon' => 'bell'],
            ['key' => 'connections', 'label' => 'Connections', 'href' => '/settings/connections', 'icon' => 'link', 'feature' => 'oauth'],
            ['key' => 'blocks', 'label' => 'Blocks', 'href' => '/settings/blocks', 'icon' => 'ban'],
            ['key' => 'sessions', 'label' => 'Sessions', 'href' => '/settings/sessions', 'icon' => 'monitor'],
            ['key' => 'account', 'label' => 'Account', 'href' => '/settings/account/lifecycle', 'icon' => 'archive', 'feature' => 'account_lifecycle'],
            ['key' => 'appeals', 'label' => 'Appeals', 'href' => '/appeals', 'icon' => 'appeal', 'feature' => 'appeals'],
        ],
    ],
];
$this->section('account_settings', '1');
foreach ($groups as $group) {
    foreach ($group['items'] as $item) {
        if ($active === $item['key'] && (!isset($item['feature']) || !empty($features[$item['feature']]))) {
            $this->section('page_url', $settings_page_url ?? $item['href']);
        }
    }
}
?>
<nav class="settings-rail settings-rail-desktop" aria-label="Settings sections">
    <?= $this->partial('partials/settings_nav_links', ['groups' => $groups, 'active' => $active]) ?>
</nav>
<?php /* A phone has no room for the list beside the page, whose own heading names
         the section, so there this opens it over the page like every other menu. */ ?>
<details class="settings-mobile-nav phone-menu" data-inbox-menu-align="end" data-settings-mobile-nav>
    <summary>All settings<?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></summary>
    <nav class="settings-rail" aria-label="Settings sections" data-menu-panel>
        <?= $this->partial('partials/settings_nav_links', ['groups' => $groups, 'active' => $active]) ?>
    </nav>
</details>
