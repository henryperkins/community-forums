<?php /** @var \App\Core\View $this */ ?>
<?php
$variant = $this->block('variant', 'app');
$appearance = $appearance ?? ['theme' => 'system', 'density' => 'comfortable', 'font_size' => 'medium', 'icon_size' => 'standard', 'reduced_motion' => false];
$composing = $composing ?? ['enter_to_send' => true, 'show_preview' => true, 'smart_lists' => true];
$memberSurfaces = $member_surfaces ?? ['rail_open' => true, 'inbox_reading_open' => true, 'directory_sort' => 'category', 'directory_peek' => 3];
$brand = $branding ?? ['name' => $site_name, 'logo_path' => null, 'favicon_path' => null, 'color_primary' => '#2f6fed', 'color_accent' => '#7c3aed'];
$brandLogo = is_array($brand['logo'] ?? null) ? $brand['logo'] : ['kind' => 'none', 'src' => null, 'light' => null, 'dark' => null];
$brandTagline = (string) ($brand['tagline'] ?? '');
$themePackage = $package_theme ?? ['active_css_digest' => null, 'preview_css_digest' => null];
$brandStylesVersion = \App\Support\BrandPalette::CSS_VERSION . '-' . ($brand['version'] ?? '1') . '-'
    . ($themePackage['preview_css_digest'] ?? $themePackage['active_css_digest'] ?? 'system');
// Recovery pages (branding, its history, theme safe mode) never take the saved
// branding overrides: whatever colours are saved, their controls stay in the
// built-in palette (ADR 0054). They still load the scoped sample/thumbnail rules.
$recoverySurface = $this->block('recovery_surface', '') === '1';
// An admin previewing their branding draft gets the private draft variant.
$draftPreview = !empty($branding_draft_preview);
$brandStylesUrl = '/brand.css?v=' . rawurlencode($brandStylesVersion)
    . (!empty($themePackage['preview_css_digest']) ? '&preview=1' : '')
    . ($draftPreview ? '&draft=1' : '')
    . ($recoverySurface ? '&scope=sample' : '');
$linkBrandStyles = $recoverySurface
    ? $this->block('branding_preview', '') === '1'
    : !empty($brand['has_custom_colors']) || !empty($themePackage['writer_fallback']) || $this->block('branding_preview', '') === '1';
$assetVersion = (string) ($asset_version ?? '1');
$assetUrls = $asset_urls ?? (new \App\Support\AssetManifest(dirname(__DIR__)))->urls();
$assetUrl = static fn (string $name): string => $assetUrls[$name] ?? '/assets/' . $name . '?v=' . $assetVersion;
$appUrl = rtrim((string) ($app_url ?? ''), '/');
$canonical = $this->block('canonical', '');
// A rejected POST can render a different GET page, including a later topic page.
$returnUrl = $request_return_url ?? \App\Controller\Controller::localPath($this->block('page_url', $canonical), '/');
$robots = $this->block('robots', '');
$ogType = $this->block('og_type', 'website');
$ogImage = $this->block('og_image', '');
// A page's own description wins; otherwise the operator's community
// description, then the built-in sentence (BrandIdentity, ADR 0054).
$desc = $this->block('description', (string) ($brand['description'] ?? '') !== ''
    ? (string) $brand['description']
    : $brand['name'] . ' — a community forum.');
// The console is its own shell (ADMIN.md §9.2, ADR 0024): admin/_console emits the
// identity row and area tier, so the member topbar and board rail stay out of it.
$showChrome = $variant !== 'auth' && $variant !== 'admin';
$richComposerOn = !empty($features['rich_composer']) && $this->block('composer', '1') !== '0';
$wysiwygComposerOn = $richComposerOn && !empty($features['wysiwyg_composer'])
    && isset($assetUrls['wysiwyg-composer.js'], $assetUrls['wysiwyg-composer.css']);
?>
<!doctype html>
<html lang="en"
      data-theme="<?= $e($appearance['theme']) ?>"
      data-density="<?= $e($appearance['density']) ?>"
      data-font-size="<?= $e($appearance['font_size']) ?>"
      data-icon-size="<?= $e($appearance['icon_size'] ?? 'standard') ?>"
      <?= !empty($appearance['reduced_motion']) ? 'data-reduced-motion="1"' : '' ?><?php
      // Curated style (ADR 0054): fixed vocabularies mapped to tokens by
      // app.css. Recovery pages keep the built-in style, as they keep the
      // built-in colours.
      foreach ($recoverySurface ? [] : (array) ($brand['style_attributes'] ?? []) as $styleName => $styleValue): ?> <?= $e((string) $styleName) ?>="<?= $e((string) $styleValue) ?>"<?php endforeach; ?>>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <?php /* Only a Messages conversation reads the row-switch signal before first
             paint (the script's own path rule); other pages skip this parser-blocking
             request, and app.js clears an abandoned signal there. */ ?>
    <?php if (preg_match('#^/messages/[0-9]+$#', (string) ($request_path ?? '')) === 1): ?>
    <script src="<?= $e($assetUrl('conversation-entry.js')) ?>"></script>
    <?php endif; ?>
    <?php /* Page first, community second, so tabs and history entries stay
             distinguishable (ADR 0057). */ ?>
    <?php $pageTitle = $this->block('title', ''); ?>
    <title><?= $e($pageTitle !== '' ? $pageTitle . ' · ' . $brand['name'] : $brand['name']) ?></title>
    <meta name="description" content="<?= $e($desc) ?>">
    <?php if ($robots !== ''): ?><meta name="robots" content="<?= $e($robots) ?>"><?php endif; ?>
    <?php if ($canonical !== ''): ?><link rel="canonical" href="<?= $e($appUrl . $canonical) ?>"><?php endif; ?>
    <meta property="og:site_name" content="<?= $e($brand['name']) ?>">
    <meta property="og:title" content="<?= $e($this->block('title', $brand['name'])) ?>">
    <meta property="og:description" content="<?= $e($desc) ?>">
    <meta property="og:type" content="<?= $e($ogType) ?>">
    <?php if ($canonical !== ''): ?><meta property="og:url" content="<?= $e($appUrl . $canonical) ?>"><?php endif; ?>
    <?php if ($ogImage !== ''): ?><meta property="og:image" content="<?= $e($ogImage) ?>"><?php endif; ?>
    <?php if (!empty($brand['favicon_path'])): ?>
        <link rel="icon" href="<?= $e($brand['favicon_path']) ?>">
    <?php else: ?>
        <link rel="icon" href="data:,">
    <?php endif; ?>
    <link rel="stylesheet" href="<?= $e($assetUrl('forum-base.css')) ?>">
    <link rel="stylesheet" href="<?= $e($assetUrl('app.css')) ?>">
    <link rel="stylesheet" href="<?= $e($assetUrl('forum-theme.css')) ?>">
    <?php if ($wysiwygComposerOn): ?><link rel="stylesheet" href="<?= $e($assetUrl('wysiwyg-composer.css')) ?>"><?php endif; ?>
    <?php if (!empty($themePackage['preview_css_digest'])): ?><link rel="stylesheet" href="/theme/preview.css?v=<?= $e($themePackage['preview_css_digest']) ?>"><?php elseif (!empty($themePackage['active_css_digest'])): ?><link rel="stylesheet" href="/theme/<?= $e($themePackage['active_css_digest']) ?>.css"><?php endif; ?>
    <?php if ($linkBrandStyles): ?><link rel="stylesheet" href="<?= $e($brandStylesUrl) ?>"><?php endif; ?>
</head>
<body<?= $this->block('account_settings', '') === '1' ? ' data-account-settings="1"' : '' ?> class="variant-<?= $e($variant) ?> <?= !empty($memberSurfaces['rail_open']) ? 'is-rail-open' : 'is-rail-closed' ?> <?= !empty($memberSurfaces['inbox_reading_open']) ? 'is-reading-open' : 'is-reading-closed' ?>" data-route="<?= $e($this->block('route', '')) ?>" data-drafts="<?= !empty($features['drafts']) ? '1' : '0' ?>" data-server-drafts="<?= !empty($features['server_drafts']) ? '1' : '0' ?>" data-rail-open="<?= !empty($memberSurfaces['rail_open']) ? '1' : '0' ?>" data-inbox-reading-open="<?= !empty($memberSurfaces['inbox_reading_open']) ? '1' : '0' ?>"<?php if ($wysiwygComposerOn): ?> data-wysiwyg-composer="1" data-wysiwyg-src="<?= $e($assetUrl('wysiwyg-composer.js')) ?>"<?php endif; ?><?php if (($current_user ?? null) !== null): ?> data-user="<?= $e($current_user->username()) ?>" data-user-id="<?= (int) $current_user->id() ?>" data-enter-to-send="<?= !empty($composing['enter_to_send']) ? '1' : '0' ?>" data-show-preview="<?= !empty($composing['show_preview']) ? '1' : '0' ?>" data-smart-lists="<?= !empty($composing['smart_lists']) ? '1' : '0' ?>"<?php endif; ?><?php if (!empty($needs_tour)): ?> data-tour="1"<?php endif; ?>>
<a class="skip-link" href="#main">Skip to content</a>
<?php if ($this->block('skip_to_reply') !== ''): ?><a class="skip-link" href="#<?= $e($this->block('skip_to_reply')) ?>" data-skip-to-reply>Skip to reply</a>
<?php endif; ?>
<?php if ($draftPreview): ?>
<?= $this->partial('partials/branding_draft_bar') ?>
<?php endif; ?>
<?php if (!empty($composer_completion)): ?><span hidden data-composer-completion="<?= $e(json_encode($composer_completion, JSON_THROW_ON_ERROR)) ?>"></span><?php endif; ?>
<?php if ($showChrome): ?>
<?php
// New topic opens the composer on the board being read, where another board can
// still be chosen. A board the member may post in hands over its own link, which
// brings its tag along and works for an unlisted board too. From a topic, or a
// board they may only read, Compose re-checks posting rights and falls back to
// the first board that allows it.
$chromePath = (string) ($request_path ?? '');
$homePane = $chromePath === '/' && is_string($pane ?? null) ? $pane : null;
$composeBoard = '';
if ($variant === 'app' && str_starts_with($chromePath, '/t/')) {
    $composeBoard = (string) ($thread['board_slug'] ?? '');
} elseif ($variant === 'app' && str_starts_with($chromePath, '/c/') && is_array($board ?? null)) {
    $composeBoard = (string) ($board['slug'] ?? '');
}
$createControl = '';
if (($current_user ?? null) !== null) {
    $topicHref = $this->block('compose_href') ?: ($composeBoard === '' ? ($compose_href ?? '/compose') : '/compose?' . http_build_query([
        'board' => $composeBoard,
        'return' => $returnUrl,
    ], '', '&', PHP_QUERY_RFC3986));
    $createControl = $this->partial('partials/create_control', [
        'topic_href' => $topicHref,
        'board_target' => str_starts_with($chromePath, '/c/') && !empty($can_post),
    ]);
}
?>
<?= $this->partial('partials/topbar', [
    'create_control' => $createControl,
    'has_board_rail' => $variant === 'app',
    'request_return_url' => $returnUrl,
    'login_return' => isset($login_return) ? $this->block('page_url', $login_return) : null,
    'home_pane' => $homePane,
    'active_thread_board_id' => str_starts_with($chromePath, '/t/')
        ? (int) ($thread['board_id'] ?? 0) : 0,
]) ?>
<?php endif; ?>
<?php if (is_array($site_announcement ?? null) && !empty($site_announcement['active'])): ?>
<?= $this->partial('partials/announcement_banner') ?>
<?php endif; ?>
<?php if ($variant === 'app'): ?>
    <?php if ($this->block('route', '') === 'compose'): ?>
        <?php // Enter activates the first submit button in document order, even outside
              // the form. Keep it disabled ahead of both the board pickers and Create topic. ?>
        <button type="submit" form="compose-topic-form" hidden disabled></button>
    <?php endif; ?>
    <div class="app-shell">
        <div class="nav-scrim" data-nav-scrim hidden></div>
        <?= $this->partial('partials/sidebar', [
            'compose_boards' => $compose_boards ?? null,
            'compose_return' => $compose_return ?? '',
            'compose_tag_query' => $compose_tag_query ?? [],
            'selected_board' => $selected_board ?? null,
            'home_pane' => $homePane ?? null,
            'active_tag_slug' => $listing['tag']['slug'] ?? null,
            'active_thread_board_id' => str_starts_with((string) ($request_path ?? ''), '/t/')
                ? (int) ($thread['board_id'] ?? 0) : 0,
        ]) ?>
        <main class="main" id="main" tabindex="-1">
            <?= $this->partial('partials/subheader') ?>
            <?= $this->partial('partials/flash') ?>
            <?= $content ?>
        </main>
    </div>
<?php elseif ($variant === 'admin'): ?>
    <?php /* admin/_console owns the chrome, the <main id="main" tabindex="-1"> and the flash slot. */ ?>
    <?= $content ?>
<?php elseif ($variant === 'auth'): ?>
    <main class="auth-stage" id="main" tabindex="-1">
        <?php
        // The community's identity on every sign-in screen (ADR 0054): the
        // uploaded logo resolved exactly as the member chrome resolves it, on a
        // raised plate that follows the mode the logo was chosen for, so a logo
        // drawn for the light topbar stays legible on the constant-twilight
        // stage. No logo (missing, removed or branding off) keeps the house mark.
        $authMark = $this->partial('partials/brand_mark', ['class' => 'auth-brand-star'])
            . "\n            " . '<span class="auth-brand-name">' . $e($brand['name']) . '</span>';
        ?>
        <div class="auth-identity">
        <?php if (($brandLogo['kind'] ?? 'none') === 'none'): ?>
        <a class="auth-brand" href="/">
            <?= $authMark ?>

        </a>
        <?php else: ?>
        <a class="auth-brand auth-brand-has-logo" href="/" aria-label="<?= $e($brand['name']) ?>">
            <?= $this->partial('partials/brand_logo', ['plan' => $brandLogo, 'class' => 'auth-brand-logo', 'alt' => '', 'height' => 40, 'fallback' => $authMark]) ?>
        </a>
        <?php endif; ?>
        <?php if ($brandTagline !== ''): ?>
        <p class="auth-tagline"><?= $e($brandTagline) ?></p>
        <?php endif; ?>
        </div>
        <?= $this->partial('partials/flash') ?>
        <?= $content ?>
    </main>
<?php else: ?>
    <main class="container" id="main" tabindex="-1">
        <?= $this->partial('partials/subheader') ?>
        <?= $this->partial('partials/flash') ?>
        <?= $content ?>
    </main>
<?php endif; ?>
<script src="<?= $e($assetUrl('app.js')) ?>" defer></script>
<?php if ($richComposerOn): ?><script src="<?= $e($assetUrl('composer.js')) ?>" defer></script><?php endif; ?>
<?php if (!empty($features['passkeys']) && $this->block('passkeys') === '1'): ?><script src="<?= $e($assetUrl('passkeys.js')) ?>" defer></script><?php endif; ?>
<?php if (!empty($features['product_tour']) && ($current_user ?? null) !== null): ?><script src="<?= $e($assetUrl('tour.js')) ?>" defer></script><?php endif; ?>
</body>
</html>
