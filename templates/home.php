<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$this->section('route', 'boards');
$this->section('composer', '0');
$pane = (string) ($pane ?? 'boards');
$this->section('title', match ($pane) {
    'tags' => 'Tags',
    'connections' => 'Connections',
    'notices' => 'Notifications',
    default => 'Boards',
});
$sort = (string) ($directory_sort ?? 'category');
$peek = (int) ($directory_peek ?? 3);
$groups = is_array($directory_groups ?? null) ? $directory_groups : [];
$totals = is_array($directory_totals ?? null) ? $directory_totals : ['boards' => 0, 'topics' => 0, 'posts' => 0];
$sortLabels = [
    'category' => 'By category',
    'active' => 'Active',
    'newest' => 'Newest',
    'unanswered' => 'Unanswered',
    'top' => 'Top',
    'solved' => 'Solved',
];
$orderNotes = [
    'category' => 'Grouped by category',
    'active' => 'Ranked by last reply',
    'newest' => 'Ranked by newest topic',
    'unanswered' => 'Boards with the most unanswered topics first',
    'top' => 'Ranked by most-commended topic',
    'solved' => 'Boards with the most settled topics first',
];
$viewUrl = static function (array $changes = []) use ($sort, $peek): string {
    return '/?' . http_build_query(array_merge([
        'pane' => 'boards',
        'sort' => $sort,
        'peek' => $peek,
    ], $changes));
};
?>
<?php if ($current_user !== null && $pane !== 'notices'): $this->start('subheader_leading'); ?>
    <div class="page-toolbar directory-toolbar">
        <?php if ($pane === 'boards'): ?>
            <span class="forum-page-title" data-directory-context>Boards</span>
        <?php elseif ($pane === 'tags'): ?>
            <h1 class="forum-page-title">Tags</h1>
        <?php else: ?>
            <h1 class="forum-page-title">Connections <span class="directory-identity">· <a href="/u/<?= $e($current_user->username()) ?>">@<?= $e($current_user->username()) ?></a></span></h1>
        <?php endif; ?>
    </div>
<?php $this->stop(); endif; ?>
<div class="read-main read-pad board-index" data-directory-pane="<?= $e($pane) ?>">
    <?php if ($pane === 'boards'): ?>
        <section class="forum-directory" data-directory-sort="<?= $e($sort) ?>" data-directory-peek="<?= $peek ?>">
            <?php
            // Operator welcome copy (ADR 0054), plain text with built-in
            // defaults. The inbox pointer is navigation, not identity copy, so
            // it always closes the introduction.
            $welcome = is_array($branding ?? null) ? $branding : [];
            $welcomeTagline = (string) ($welcome['tagline'] ?? '');
            $welcomeHeading = (string) ($welcome['directory_heading'] ?? '') ?: \App\Support\BrandIdentity::DEFAULT_DIRECTORY_HEADING;
            $welcomeIntro = is_array($welcome['directory_intro'] ?? null) && $welcome['directory_intro'] !== []
                ? array_values($welcome['directory_intro'])
                : \App\Support\BrandIdentity::paragraphs('');
            $welcomeLast = count($welcomeIntro) - 1;
            ?>
            <header class="forum-directory__hero">
                <?php if ($welcomeTagline !== ''): ?>
                <p class="forum-directory__tagline"><?= $e($welcomeTagline) ?></p>
                <?php endif; ?>
                <h1><?= $e($welcomeHeading) ?></h1>
                <?php foreach ($welcomeIntro as $i => $paragraph): ?>
                <p><?= $e($paragraph) ?><?php if ($i === $welcomeLast): ?> Follow your topics in the <a href="/inbox">inbox</a>.<?php endif; ?></p>
                <?php endforeach; ?>
                <p class="forum-directory__stats">
                    <span data-forum-total="boards"><?= (int) $totals['boards'] ?> board<?= (int) $totals['boards'] === 1 ? '' : 's' ?></span>
                    <span data-forum-total="topics"><?= (int) $totals['topics'] ?> topic<?= (int) $totals['topics'] === 1 ? '' : 's' ?></span>
                    <span data-forum-total="posts"><?= (int) $totals['posts'] ?> post<?= (int) $totals['posts'] === 1 ? '' : 's' ?></span>
                </p>
            </header>

            <div class="directory-viewbar" data-viewbar="wide">
                <div class="directory-viewbar__choices" role="group" aria-label="Order">
                    <?php foreach ($sortLabels as $sortKey => $label): ?>
                        <?php $return = $viewUrl(['sort' => $sortKey]); ?>
                        <?php if ($current_user !== null): ?>
                            <form method="post" action="/settings/member-surfaces">
                                <?= $this->csrfField() ?>
                                <input type="hidden" name="directory_sort" value="<?= $e($sortKey) ?>">
                                <input type="hidden" name="return" value="<?= $e($return) ?>">
                                <button type="submit" data-directory-sort-option="<?= $e($sortKey) ?>" aria-pressed="<?= $sort === $sortKey ? 'true' : 'false' ?>"><?= $e($label) ?></button>
                            </form>
                        <?php else: ?>
                            <a href="<?= $e($return) ?>" data-directory-sort-option="<?= $e($sortKey) ?>"<?= $sort === $sortKey ? ' aria-current="true"' : '' ?>><?= $e($label) ?></a>
                        <?php endif; ?>
                    <?php endforeach; ?>
                </div>
                <div class="directory-viewbar__peek" role="group" aria-label="Topic previews">
                    <span>Topic previews</span>
                    <?php foreach ([0, 3, 5] as $peekValue): ?>
                        <?php $return = $viewUrl(['peek' => $peekValue]); ?>
                        <?php if ($current_user !== null): ?>
                            <form method="post" action="/settings/member-surfaces">
                                <?= $this->csrfField() ?>
                                <input type="hidden" name="directory_peek" value="<?= $peekValue ?>">
                                <input type="hidden" name="return" value="<?= $e($return) ?>">
                                <button type="submit" data-directory-peek-option="<?= $peekValue ?>" aria-pressed="<?= $peek === $peekValue ? 'true' : 'false' ?>"><?= $peekValue === 0 ? 'Off' : $peekValue ?></button>
                            </form>
                        <?php else: ?>
                            <a href="<?= $e($return) ?>" data-directory-peek-option="<?= $peekValue ?>"<?= $peek === $peekValue ? ' aria-current="true"' : '' ?>><?= $peekValue === 0 ? 'Off' : $peekValue ?></a>
                        <?php endif; ?>
                    <?php endforeach; ?>
                </div>
            </div>

            <div data-directory-view-shell>
            <details class="directory-viewbar-mobile" data-viewbar="narrow" data-directory-view-sheet>
                <summary>Viewing <strong><?= $e($sortLabels[$sort] ?? $sortLabels['category']) ?></strong><?= $peek > 0 ? ' · ' . $peek . ' previews' : ' · no previews' ?></summary>
                <div class="directory-viewbar-mobile-panel">
                    <span class="directory-viewbar__label">Order</span>
                    <div class="directory-viewbar__choices" role="group" aria-label="Order">
                        <?php foreach ($sortLabels as $sortKey => $label): ?>
                            <?php $return = $viewUrl(['sort' => $sortKey]); ?>
                            <?php if ($current_user !== null): ?>
                                <form method="post" action="/settings/member-surfaces">
                                    <?= $this->csrfField() ?>
                                    <input type="hidden" name="directory_sort" value="<?= $e($sortKey) ?>">
                                    <input type="hidden" name="return" value="<?= $e($return) ?>">
                                    <button type="submit" data-directory-sort-option="<?= $e($sortKey) ?>" aria-pressed="<?= $sort === $sortKey ? 'true' : 'false' ?>"><?= $e($label) ?></button>
                                </form>
                            <?php else: ?>
                                <a href="<?= $e($return) ?>" data-directory-sort-option="<?= $e($sortKey) ?>"<?= $sort === $sortKey ? ' aria-current="true"' : '' ?>><?= $e($label) ?></a>
                            <?php endif; ?>
                        <?php endforeach; ?>
                    </div>
                    <span class="directory-viewbar__label">Topic previews</span>
                    <div class="directory-viewbar__peek" role="group" aria-label="Topic previews">
                        <?php foreach ([0, 3, 5] as $peekValue): ?>
                            <?php $return = $viewUrl(['peek' => $peekValue]); ?>
                            <?php if ($current_user !== null): ?>
                                <form method="post" action="/settings/member-surfaces">
                                    <?= $this->csrfField() ?>
                                    <input type="hidden" name="directory_peek" value="<?= $peekValue ?>">
                                    <input type="hidden" name="return" value="<?= $e($return) ?>">
                                    <button type="submit" data-directory-peek-option="<?= $peekValue ?>" aria-pressed="<?= $peek === $peekValue ? 'true' : 'false' ?>"><?= $peekValue === 0 ? 'Off' : $peekValue ?></button>
                                </form>
                            <?php else: ?>
                                <a href="<?= $e($return) ?>" data-directory-peek-option="<?= $peekValue ?>"<?= $peek === $peekValue ? ' aria-current="true"' : '' ?>><?= $peekValue === 0 ? 'Off' : $peekValue ?></a>
                            <?php endif; ?>
                        <?php endforeach; ?>
                    </div>
                    <?php if ($current_user === null): ?>
                        <p class="directory-guest-note">Choose an order and preview count for this visit. <a href="/login?next=%2F">Log in</a> to save this view.</p>
                    <?php endif; ?>
                    <a class="directory-viewbar-mobile-settings" href="/settings/appearance">Row appearance settings</a>
                </div>
            </details>
            </div>

            <div class="directory-viewbar__meta">
                <span class="directory-viewbar__density"><?= ($appearance['density'] ?? 'comfortable') === 'compact' ? 'Compact' : 'Comfortable' ?> rows <a href="/settings/appearance">Change</a></span>
                <?php if ($sort !== 'category'): ?>
                    <p class="directory-order-note"><?= $e($orderNotes[$sort] ?? $orderNotes['category']) ?></p>
                <?php endif; ?>
            </div>
            <?php if ($current_user === null): ?>
                <p class="directory-guest-note">You can change the order and topic previews as a guest. <a href="/login?next=%2F">Log in</a> to save this view and follow topics in your inbox.</p>
            <?php endif; ?>

            <?php if ((int) $totals['boards'] === 0): ?>
                <p class="muted empty">No boards have been created yet.<?php if ($current_user !== null && $current_user->isAdmin()): ?> <a href="/admin/structure">Create one in the admin console.</a><?php endif; ?></p>
            <?php else: ?>
                <div class="forum-directory__groups"<?= $sort !== 'category' ? ' data-directory-ranked' : '' ?>>
                    <?php foreach ($groups as $group): ?>
                        <?php if (empty($group['boards'])) { continue; } ?>
                        <section class="forum-directory__group"<?php if (!empty($group['show_heading'])): ?> data-directory-category="<?= $e((string) $group['category']['name']) ?>"<?php endif; ?>>
                            <?php if (!empty($group['show_heading'])): ?>
                                <h2><span><?= $e((string) $group['category']['name']) ?></span><span aria-hidden="true"></span></h2>
                            <?php endif; ?>
                            <div class="forum-directory__boards">
                                <?php foreach ($group['boards'] as $board): ?>
                                    <?= $this->partial('partials/directory_board_row', [
                                        'board' => $board,
                                        'directory_sort' => $sort,
                                        'directory_peek' => $peek,
                                    ]) ?>
                                <?php endforeach; ?>
                            </div>
                        </section>
                    <?php endforeach; ?>
                </div>
            <?php endif; ?>
        </section>
    <?php elseif ($pane === 'tags'): ?>
        <section class="directory-light-pane directory-tags-pane">
            <?php if ($current_user === null): ?><h1>Tags</h1><?php endif; ?>
            <p>A tag crosses boards; a board does not cross tags.</p>
            <?php if (empty($tags)): ?>
                <p class="muted empty">No public tags are available yet.</p>
            <?php else: ?>
                <ul class="directory-tag-list">
                    <?php foreach ($tags as $tag): ?>
                        <li><a href="/tags/<?= $e((string) $tag['slug']) ?>" data-directory-tag="<?= $e((string) $tag['slug']) ?>"><span><?= $e((string) $tag['name']) ?></span><span><?= (int) $tag['thread_count'] ?> topic<?= (int) $tag['thread_count'] === 1 ? '' : 's' ?></span></a></li>
                    <?php endforeach; ?>
                </ul>
            <?php endif; ?>
        </section>
    <?php elseif ($pane === 'notices'): ?>
        <section class="directory-light-pane directory-notices-pane">
            <?php if ($current_user === null): ?>
                <h1>Notifications</h1>
                <p class="directory-signin-state"><a href="/login?next=%2F%3Fpane%3Dnotices">Log in</a> to see notifications about your account.</p>
            <?php else: ?>
                <?= $this->partial('partials/notification_list', ['page' => $notification_page, 'base_path' => '/', 'return_path' => $notification_return]) ?>
            <?php endif; ?>
        </section>
    <?php else: ?>
        <section class="directory-light-pane directory-connections-pane" data-connection-mode="<?= $e((string) ($connection_mode ?? 'followers')) ?>">
            <?php if ($current_user === null): ?><h1>Connections</h1><?php endif; ?>
            <p>Read new topics from people you follow in the <a href="/feed">Following feed</a>.</p>
            <?php if ($current_user === null): ?>
                <p class="directory-signin-state"><a href="/login?next=%2F%3Fpane%3Dconnections">Log in</a> to see your followers and the people you follow.</p>
            <?php else: ?>
                <nav class="directory-connection-tabs" aria-label="Connection lists">
                    <a href="/?pane=connections&amp;connection=followers"<?= ($connection_mode ?? 'followers') === 'followers' ? ' aria-current="page"' : '' ?>>Followers <?= (int) ($follower_count ?? 0) ?></a>
                    <a href="/?pane=connections&amp;connection=following"<?= ($connection_mode ?? 'followers') === 'following' ? ' aria-current="page"' : '' ?>>People you follow <?= (int) ($following_count ?? 0) ?></a>
                </nav>
                <?php if (empty($connections)): ?>
                    <p class="muted empty"><?= ($connection_mode ?? 'followers') === 'followers' ? 'No followers yet.' : 'Not following anyone yet.' ?></p>
                <?php else: ?>
                    <ul class="directory-people-list">
                        <?php foreach ($connections as $person): ?>
                            <?php $display = ($person['display_name'] ?? '') !== '' ? (string) $person['display_name'] : (string) $person['username']; ?>
                            <li>
                                <?= $this->partial('partials/monogram', ['name' => $display, 'username' => (string) $person['username'], 'avatar_path' => $person['avatar_path'] ?? null]) ?>
                                <span><a href="/u/<?= $e((string) $person['username']) ?>"><?= $e($display) ?></a><span>@<?= $e((string) $person['username']) ?> · <?= (int) ($person['reputation'] ?? 0) ?> reputation</span></span>
                                <?php if (($connection_mode ?? 'followers') === 'followers'): ?>
                                    <form method="post" action="/u/<?= $e($current_user->username()) ?>/followers/<?= (int) $person['id'] ?>/remove">
                                        <?= $this->csrfField() ?>
                                        <button class="linkbtn danger" type="submit">Remove</button>
                                    </form>
                                <?php endif; ?>
                            </li>
                        <?php endforeach; ?>
                    </ul>
                <?php endif; ?>
            <?php endif; ?>
        </section>
    <?php endif; ?>
</div>
