<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * The board rail, rendered server-side (ADRs 0032, 0046); its structure
 * originated in the retired Imladris BoardRail design. It is subjects, then
 * boards, then people, with the row you are on marked the same way on every
 * surface that has one: the tags and every tag, personal folders, saved feeds and
 * the boards by category, then Connections and one line that says who is online.
 * The header above it already has Discussions and Boards, so it repeats neither.
 * A phone opens the same list as its side menu (ADRs 0077, 0078).
 *
 * The established .board-rail* vocabulary is styled by forum-base.css and the
 * Forum presentation; app.css adds only what those cannot express (the sticky desktop
 * rail, the phone drawer, the persisted rail-closed state, the picker's button
 * reset) — see its "Member chrome" block.
 *
 * On /compose the rail is the destination picker: a row is a GET button that
 * selects a board, the chosen row says "posting here", and a board the viewer
 * may not post to is shown locked rather than quietly missing.
 */
// presence_snapshot is a CLOSURE, not an array: the roster is built only for the
// templates that actually render it, never for a JSON endpoint or a plain page.
$presence = is_callable($presence_snapshot ?? null) ? ($presence_snapshot)() : [];
$presenceHere = (int) ($presence['here'] ?? 0);
$presenceCapped = !empty($presence['capped']);
$presenceLimit = max(1, (int) ($presence['rail_limit'] ?? 5));
// The poller redraws the pictures in app.js, so it has to know how many to show
// and what the reader decided about "Show avatars".
$presenceAvatars = is_callable($rail_avatars ?? null) ? ($rail_avatars)() : true;
$presenceFaces = !$presenceAvatars ? [] : array_slice(array_filter(
    is_array($presence['members'] ?? null) ? $presence['members'] : [],
    static fn (array $member): bool => ($member['state'] ?? '') === 'online',
), 0, $presenceLimit);

$composeMode = is_array($compose_boards ?? null);
$composeBoardMap = [];
if ($composeMode) {
    foreach ($compose_boards as $composeBoard) {
        $composeBoardMap[(int) $composeBoard['id']] = $composeBoard;
    }
}
$composeSelectedId = (int) ($selected_board ?? 0);
$railPath = (string) ($request_path ?? '');
$directoryPane = $railPath === '/' ? ($home_pane ?? 'boards')
    : ($railPath === '/tags' || str_starts_with($railPath, '/tags/') ? 'tags' : ($railPath === '/discussions' ? 'discussions' : null));
$primaryTags = is_callable($primary_tags ?? null) ? ($primary_tags)() : [];
$primaryTagIds = array_fill_keys(array_map(static fn (array $tag): int => (int) $tag['id'], $primaryTags), true);
$shortcuts = isset($rail_shortcuts) ? $rail_shortcuts(!$composeMode) : [];
$followedTags = array_values(array_filter(
    $shortcuts['tags'] ?? [],
    static fn (array $tag): bool => !isset($primaryTagIds[(int) $tag['id']]),
));
if (in_array($active_tag_slug ?? null, array_merge(array_column($primaryTags, 'slug'), array_column($followedTags, 'slug')), true)) {
    $directoryPane = null;
}
$unreadPill = static function (int $unread) use ($e): string {
    if ($unread <= 0) {
        return '';
    }
    $label = number_format($unread) . ' unread topic' . ($unread === 1 ? '' : 's');
    return '<span class="board-rail-unread" data-board-unread-count="' . $unread . '" title="' . $e($label) . '" aria-label="' . $e($label) . '">'
        . ($unread > 99 ? '99+' : $unread) . '</span>';
};
?>
<nav class="board-rail" id="sidebar-nav" data-sidebar aria-label="Boards" tabindex="<?= $this->block('account_settings', '') === '1' ? '0' : '-1' ?>">
    <div class="nav-drawer-heading">
        <?php // Only where the header has to cut the name short (app.js). ?>
        <span class="nav-drawer-name" hidden><?= $e($site_name) ?></span>
        <a class="nav-close" data-nav-close href="#main" aria-label="Close board rail"><?= $this->partial('partials/icon', ['name' => 'x']) ?></a>
    </div>
    <?php if ($primaryTags): ?>
        <div class="board-rail-directory primary-tags" data-primary-tags>
            <span class="board-rail-cat">Primary tags</span>
            <?php foreach ($primaryTags as $primaryTag): ?>
                <?php
                $primaryTone = \App\Support\TagTaxonomy::normalizeTone($primaryTag['tone'] ?? null);
                $active = ($active_tag_slug ?? null) === $primaryTag['slug'];
                ?>
                <a class="board-rail-item primary-tag-link<?= $active ? ' is-active' : '' ?>" href="/tags/<?= $e(rawurlencode((string) $primaryTag['slug'])) ?>" data-primary-tag="<?= $e((string) $primaryTag['slug']) ?>" data-tag-kind="primary" data-tag-tone="<?= $e($primaryTone) ?>"<?= $active ? ' aria-current="page"' : '' ?>><span class="primary-tag-dot" aria-hidden="true"></span><span class="board-rail-name"><?= $e((string) $primaryTag['name']) ?></span></a>
            <?php endforeach; ?>
        </div>
    <?php endif; ?>
    <?php if ($followedTags): ?>
        <div class="board-rail-directory followed-tags">
            <span class="board-rail-cat">Followed tags</span>
            <?php foreach ($followedTags as $followedTag): ?>
                <?php $active = ($active_tag_slug ?? null) === $followedTag['slug']; ?>
                <a class="board-rail-item<?= $active ? ' is-active' : '' ?>" href="/tags/<?= $e(rawurlencode((string) $followedTag['slug'])) ?>"<?= $active ? ' aria-current="page"' : '' ?>><?= $this->partial('partials/icon', ['name' => 'tag', 'class' => 'label-mark']) ?><span class="board-rail-name"><?= $e($followedTag['name']) ?></span></a>
            <?php endforeach; ?>
        </div>
    <?php endif; ?>
    <?php if (!empty($features['tags'])): ?>
        <div class="board-rail-directory board-rail-subjects">
            <a class="board-rail-item<?= $directoryPane === 'tags' ? ' is-active' : '' ?>" data-menu-link="tags" href="/tags"<?= $directoryPane === 'tags' ? ' aria-current="page"' : '' ?>><?= $this->partial('partials/icon', ['name' => 'tag', 'class' => 'label-mark']) ?><span class="board-rail-name">Browse all tags</span></a>
        </div>
    <?php endif; ?>
    <?php
    $organization = !$composeMode && is_callable($organization_nav ?? null) ? $organization_nav() : [];
    // A board may have several shortcuts. Its category owns the current-page
    // marker, or its first readable shortcut if the board isn't listed.
    $listed = [];
    if (!empty($organization['board_folders'])) {
        foreach ($nav ?? [] as $section) {
            foreach ($section['boards'] as $board) {
                $listed[(int) $board['id']] = true;
            }
        }
    }
    ?>
    <?php foreach (($organization['board_folders'] ?? []) as $folder): ?>
        <?php if (empty($folder['boards'])) { continue; } ?>
        <details class="board-rail-directory board-rail-folder" open>
            <summary class="board-rail-cat"><span><span class="sr-only">Board folder </span><?= $e($folder['name']) ?></span><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></summary>
            <?php foreach ($folder['boards'] as $shortcut): ?>
                <?php
                $shortcutId = (int) $shortcut['id'];
                $shortcut['unread_count'] = (int) ($board_unread_counts[$shortcutId] ?? 0);
                ?>
                <?= $this->partial('partials/board_rail_item', [
                    'board' => $shortcut, 'unread_pill' => $unreadPill,
                    'active_thread_board_id' => $active_thread_board_id ?? 0,
                    'duplicate' => isset($listed[$shortcutId]),
                ]) ?>
                <?php $listed[$shortcutId] = true; ?>
            <?php endforeach; ?>
        </details>
    <?php endforeach; ?>
    <?php if (!empty($shortcuts['feeds'])): ?>
        <span class="board-rail-cat">Saved feeds</span>
        <?php foreach ($shortcuts['feeds'] as $shortcut): ?>
            <a class="board-rail-item<?= $request_path === '/feeds/saved/' . $shortcut['id'] ? ' is-active' : '' ?>" href="/feeds/saved/<?= (int) $shortcut['id'] ?>"<?= $request_path === '/feeds/saved/' . $shortcut['id'] ? ' aria-current="page"' : '' ?>><?= $this->partial('partials/icon', ['name' => 'saved-feed', 'class' => 'label-mark']) ?><span class="board-rail-name"><?= $e($shortcut['name']) ?></span></a>
        <?php endforeach; ?>
    <?php endif; ?>
    <?php if (empty($nav)): ?>
        <p class="muted board-rail-empty">No boards yet.</p>
    <?php else: ?>
        <?php foreach ($nav as $section): ?>
            <span class="board-rail-cat"><?= $e($section['category']['name']) ?></span>
            <?php foreach ($section['boards'] as $board): ?>
                <?php
                $unread = (int) ($board['unread_count'] ?? 0);
                $composeBoard = $composeBoardMap[(int) $board['id']] ?? null;
                ?>
                <?php if ($composeMode && $composeBoard !== null): ?>
                    <?php if (!empty($composeBoard['can_post'])): ?>
                        <?php $picked = (int) $board['id'] === $composeSelectedId; ?>
                        <form class="compose-board-picker-form" method="post" action="/compose/switch-board">
                            <button class="board-rail-item compose-board-picker<?= $picked ? ' is-active' : '' ?>" type="submit" form="compose-topic-form" formaction="/compose/switch-board" formmethod="post" formnovalidate name="switch_board" value="<?= $e($board['slug']) ?>" data-board-slug="<?= $e($board['slug']) ?>" data-compose-board-picker="<?= $e($board['slug']) ?>" aria-pressed="<?= $picked ? 'true' : 'false' ?>">
                                <?= $this->partial('partials/board_mark', ['visibility' => (string) $board['visibility']]) ?>
                                <span class="board-rail-name"><?= $e($board['name']) ?></span>
                                <?= $unreadPill($unread) ?>
                                <?= $this->partial('partials/icon', ['name' => 'lock', 'class' => 'board-rail-lock']) ?>
                                <?php if ($picked): ?><span class="board-rail-note">posting here</span><?php endif; ?>
                            </button>
                            <?php if (!empty($compose_return)): ?><input type="hidden" name="return" value="<?= $e($compose_return) ?>"><?php endif; ?>
                            <?php foreach ($compose_tag_query ?? [] as $name => $value): ?>
                                <input type="hidden" name="<?= $e($name) ?>" value="<?= $e($value) ?>">
                            <?php endforeach; ?>
                            <?= $this->csrfField() ?>
                        </form>
                    <?php else: ?>
                        <span class="board-rail-item is-locked" data-board-slug="<?= $e($board['slug']) ?>" data-compose-board-disabled="<?= $e($board['slug']) ?>" title="<?= $e($composeBoard['post_block_reason'] ?? 'You cannot open a topic here.') ?>">
                            <?= $this->partial('partials/board_mark', ['visibility' => (string) $board['visibility']]) ?>
                            <span class="board-rail-name"><?= $e($board['name']) ?></span>
                            <?= $unreadPill($unread) ?>
                            <span class="board-rail-note" aria-hidden="true">No new topics</span>
                            <span class="sr-only"><?= $e($composeBoard['post_block_reason'] ?? 'You cannot open a topic here.') ?></span>
                            <?= $this->partial('partials/icon', ['name' => 'lock', 'class' => 'board-rail-lock']) ?>
                        </span>
                    <?php endif; ?>
                <?php else: ?>
                    <?php // The active board keeps its href too (the component renders it inert): the row is also the way back to the board's first page. ?>
                    <?= $this->partial('partials/board_rail_item', [
                        'board' => $board, 'unread_pill' => $unreadPill,
                        'active_thread_board_id' => $active_thread_board_id ?? 0,
                    ]) ?>
                <?php endif; ?>
            <?php endforeach; ?>
        <?php endforeach; ?>
    <?php endif; ?>

    <?php if (!empty($features['community']) || !empty($features['presence'])): ?>
        <div class="board-rail-people">
            <?php if (!empty($features['community'])): ?>
                <a class="board-rail-item<?= $directoryPane === 'connections' ? ' is-active' : '' ?>" data-menu-link="connections" href="/?pane=connections"<?= $directoryPane === 'connections' ? ' aria-current="page"' : '' ?>><?= $this->partial('partials/icon', ['name' => 'users', 'class' => 'label-mark']) ?><span class="board-rail-name">Connections</span></a>
            <?php endif; ?>
            <?php if (!empty($features['presence'])): ?>
                <?php // Who is here now, in one line: how many, and a picture of the first few with the name behind it. The page it opens has everyone; app.js keeps the line current. ?>
                <a class="board-rail-item<?= $railPath === '/users-online' ? ' is-active' : '' ?>" data-menu-link="online" data-presence data-presence-limit="<?= $presenceLimit ?>" data-presence-avatars="<?= $presenceAvatars ? '1' : '0' ?>" href="/users-online"<?= $railPath === '/users-online' ? ' aria-current="page"' : '' ?>>
                    <span class="label-mark presence-dot presence-dot-bare" aria-hidden="true"></span>
                    <span class="board-rail-name" data-presence-words><?= $presenceHere === 0 ? 'No one' : $presenceHere . ($presenceCapped ? '+' : '') ?> online</span>
                    <span class="board-rail-faces" data-presence-faces aria-hidden="true">
                        <?php foreach ($presenceFaces as $member): ?>
                            <?php $memberName = ($member['display_name'] ?? '') !== '' ? $member['display_name'] : $member['username']; ?>
                            <span data-presence-face="<?= $e($member['username']) ?>" title="<?= $e($memberName) ?>"><?= $this->partial('partials/monogram', ['name' => $memberName, 'username' => $member['username'], 'avatar_path' => $member['avatar_path'] ?? null]) ?></span>
                        <?php endforeach; ?>
                    </span>
                </a>
            <?php endif; ?>
        </div>
    <?php endif; ?>
</nav>
