<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$this->section('route', 'boards');
$this->section('composer', '0');
$pane = (string) ($pane ?? 'boards');
$welcome = is_array($branding ?? null) ? $branding : [];
$welcomeTagline = (string) ($welcome['tagline'] ?? '');
$welcomeHeading = (string) ($welcome['directory_heading'] ?? '') ?: \App\Support\BrandIdentity::DEFAULT_DIRECTORY_HEADING;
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
$peekLabels = [0 => 'Off', 3 => '3', 5 => '5'];
$viewSheet = ['sorts' => $sortLabels, 'peeks' => $peekLabels, 'sort' => $sort, 'peek' => $peek, 'view_url' => $viewUrl];
?>
<?php if ($current_user !== null && $pane !== 'notices'): $this->start('subheader_leading'); ?>
    <div class="page-toolbar directory-toolbar">
        <?php if ($pane === 'boards'): ?>
            <div class="directory-heading">
                <?php if ($welcomeTagline !== ''): ?>
                <p class="forum-directory__tagline"><?= $e($welcomeTagline) ?></p>
                <?php endif; ?>
                <h1 class="forum-page-title"><?= $e($welcomeHeading) ?></h1>
            </div>
            <?= $this->partial('partials/directory_view_sheet', $viewSheet) ?>
        <?php elseif ($pane === 'tags'): ?>
            <h1 class="forum-page-title">Tags</h1>
        <?php else: ?>
            <h1 class="forum-page-title">Connections <span class="directory-identity"><span class="wide-label">· </span><a href="/u/<?= $e($current_user->username()) ?>">@<?= $e($current_user->username()) ?></a></span></h1>
        <?php endif; ?>
    </div>
<?php $this->stop(); endif; ?>
<div class="read-main read-pad board-index" data-directory-pane="<?= $e($pane) ?>">
    <?php if ($pane === 'boards'): ?>
        <section class="forum-directory" data-directory-sort="<?= $e($sort) ?>" data-directory-peek="<?= $peek ?>">
            <?php
            // Operator welcome copy (ADR 0054), plain text with built-in defaults.
            // On a phone a member meets the boards first and these words after
            // them; a visitor meets the words first (ADR 0077).
            $welcomeCopy = [
                'intro' => is_array($welcome['directory_intro'] ?? null) && $welcome['directory_intro'] !== []
                    ? array_values($welcome['directory_intro'])
                    : \App\Support\BrandIdentity::paragraphs(''),
                'totals' => $totals,
            ];
            ?>
            <header class="forum-directory__hero">
                <?php if ($current_user === null): ?>
                    <?php if ($welcomeTagline !== ''): ?>
                    <p class="forum-directory__tagline"><?= $e($welcomeTagline) ?></p>
                    <?php endif; ?>
                    <h1><?= $e($welcomeHeading) ?></h1>
                    <?= $this->partial('partials/directory_view_sheet', $viewSheet) ?>
                <?php endif; ?>
                <?= $this->partial('partials/directory_welcome', $welcomeCopy + ['on_phone' => $current_user === null]) ?>
            </header>

            <div class="directory-viewbar" data-viewbar="wide">
                <div class="directory-viewbar__choices" role="group" aria-label="Order">
                    <?= $this->partial('partials/directory_view_options', ['axis' => 'sort', 'options' => $sortLabels, 'current' => $sort, 'view_url' => $viewUrl]) ?>
                </div>
                <div class="directory-viewbar__peek" role="group" aria-label="Topic previews">
                    <span>Topic previews</span>
                    <?= $this->partial('partials/directory_view_options', ['axis' => 'peek', 'options' => $peekLabels, 'current' => $peek, 'view_url' => $viewUrl]) ?>
                </div>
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
            <?php if ($current_user !== null): ?>
                <section class="forum-directory__about" aria-label="About these boards">
                    <?= $this->partial('partials/directory_welcome', $welcomeCopy + ['on_phone' => true]) ?>
                </section>
            <?php endif; ?>
        </section>
    <?php elseif ($pane === 'tags'): ?>
        <section class="directory-light-pane directory-tags-pane">
            <?php if ($current_user === null): ?><h1>Tags</h1><?php endif; ?>
            <?= $this->partial('partials/tag_catalogue', ['tags' => $tags, 'q' => $tag_query, 'embedded' => true]) ?>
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
            <p class="wide-only">Read new topics from people you follow in the <a href="/feed">Following feed</a>.</p>
            <?php if ($current_user === null): ?>
                <p class="directory-signin-state"><a href="/login?next=%2F%3Fpane%3Dconnections">Log in</a> to see your followers and the people you follow.</p>
            <?php else: ?>
                <nav class="directory-connection-tabs phone-pair" aria-label="Connection lists">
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
                                <span><a href="/u/<?= $e((string) $person['username']) ?>"><?= $e($display) ?></a><span>@<?= $e((string) $person['username']) ?> · <?= number_format((int) ($person['reputation'] ?? 0)) ?> reputation</span></span>
                                <?php if (($connection_mode ?? 'followers') === 'followers'): ?>
                                    <form method="post" action="/u/<?= $e($current_user->username()) ?>/followers/<?= (int) $person['id'] ?>/remove">
                                        <?= $this->csrfField() ?>
                                        <button class="linkbtn danger" type="submit">Remove<span class="sr-only"> <?= $e($display) ?> (@<?= $e((string) $person['username']) ?>)</span></button>
                                    </form>
                                <?php endif; ?>
                            </li>
                        <?php endforeach; ?>
                    </ul>
                <?php endif; ?>
            <?php endif; ?>
            <p class="connections-note phone-only">Read new topics from people you follow in the <a href="/feed">Following feed</a>.</p>
        </section>
    <?php endif; ?>
</div>
