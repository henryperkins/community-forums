<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$display = ($profile['display_name'] ?? '') !== '' ? $profile['display_name'] : $profile['username'];
$this->section('title', $display . ' (@' . $profile['username'] . ')');
$profileUrl = '/u/' . $profile['username'];
$this->section('canonical', $profileUrl);
// A members-only profile is never for an index, even in a member's own view.
if ((string) ($profile['profile_visibility'] ?? 'public') === 'members') {
    $this->section('robots', 'noindex, nofollow');
}
$bioPlain = \App\Support\Str::snippet(\App\Support\Str::plainText((string) ($bio_html ?? '')), 120);
$description = $display . ' (@' . $profile['username'] . ')';
if ($bioPlain !== '') {
    $description .= ' — ' . $bioPlain;
}
$this->section('description', \App\Support\Str::snippet($description, 160));
$this->section('composer', '0');
// Rendered words, not Markdown source. The controller renders a blank cache.
$profileExcerpt = static function (string $html): string {
    return \App\Support\Str::snippet(\App\Support\Str::plainText($html), 140);
};
?>
<div class="profile">
    <header class="profile-cover">
        <div class="profile-cover-canvas" aria-hidden="true">
            <svg class="profile-cover-star" viewBox="0 0 100 100" fill="none"><g stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"><path d="M50 3 63.8 16.7 83.2 16.8 83.3 36.2 97 50 83.3 63.8 83.2 83.2 63.8 83.3 50 97 36.2 83.3 16.8 83.2 16.7 63.8 3 50 16.7 36.2 16.8 16.8 36.2 16.7Z"/><path d="M50 21 57.5 42.5 79 50 57.5 57.5 50 79 42.5 57.5 21 50 42.5 42.5Z"/><circle cx="50" cy="50" r="5" fill="currentColor" stroke="none"/></g></svg>
        </div>
        <span class="profile-avatar">
            <?= $this->partial('partials/monogram', ['name' => $display, 'username' => $profile['username'], 'avatar_path' => $profile['avatar_path'] ?? null, 'gilt' => true]) ?>
            <?php
            // The one place a presence dot keeps an accessible name: this row has
            // no sub-line to carry the state as text. role="img" is required —
            // aria-label on a bare <span> is not exposed to assistive tech.
            $pState = (string) ($presence_state ?? 'offline');
            ?>
            <?php if ($pState === 'online' || $pState === 'away'): ?>
                <?php $pLabel = $pState === 'away' ? 'Stepped away' : 'Here now'; ?>
                <span class="presence-dot<?= $pState === 'away' ? ' is-away' : '' ?>" title="<?= $e($pLabel) ?>" role="img" aria-label="<?= $e($pLabel) ?>"></span>
            <?php endif; ?>
        </span>
        <div class="profile-id">
            <div class="profile-who">
                <h1 class="profile-name">
                    <?= $e($display) ?>
                    <?php if (($title ?? '') !== ''): ?><span class="profile-tier" title="Cosmetic rank"><?= $e($title) ?></span><?php endif; ?>
                </h1>
                <p class="profile-handle">@<?= $e($profile['username']) ?><?php if (!empty($profile['pronouns'])): ?> · <?= $e($profile['pronouns']) ?><?php endif; ?></p>
                <p class="profile-meta"><span class="wide-label">Member since <?= $e(human_date($profile['created_at'])) ?></span><span class="phone-label">Joined <?= $e(human_month($profile['created_at'])) ?></span><?php if (!empty($profile['location'])): ?> · <?= $e($profile['location']) ?><?php endif; ?></p>
                <?php if (!empty($profile['website'])): ?>
                    <p class="profile-web"><a href="<?= $e($profile['website']) ?>" rel="nofollow noopener ugc" target="_blank"><?= $e(preg_replace('~^https?://~i', '', rtrim((string) $profile['website'], '/'))) ?><span class="sr-only"> (opens in a new tab)</span></a></p>
                <?php endif; ?>
            </div>
            <?php
            // A computer heads each number with a label; a phone reads them as a
            // line, "2 posts, 1 follower", which the reputation joins (ADR 0077).
            $posts = (int) $profile['post_count'];
            $followers = (int) ($follower_count ?? 0);
            $reputation = number_format((int) $profile['reputation']);
            ?>
            <dl class="profile-stats">
                <div><dt><span class="wide-label">Posts</span><span class="phone-label"><?= $posts === 1 ? 'post' : 'posts' ?></span></dt><dd><?= number_format($posts) ?></dd></div>
                <?php if (!empty($community)): ?>
                    <div><dt><a href="<?= $e($profileUrl) ?>?tab=connections"><span class="wide-label">Followers</span><span class="phone-label"><?= $followers === 1 ? 'follower' : 'followers' ?></span></a></dt><dd><?= number_format($followers) ?></dd></div>
                    <div><dt><a href="<?= $e($profileUrl) ?>?tab=connections&amp;c=following"><span class="wide-label">Following</span><span class="phone-label">following</span></a></dt><dd><?= number_format((int) ($following_count ?? 0)) ?></dd></div>
                    <?php if ((int) ($solved_count ?? 0) > 0): ?>
                        <div><dt><span class="wide-label">Solved</span><span class="phone-label">solved</span></dt><dd><?= number_format((int) $solved_count) ?></dd></div>
                    <?php endif; ?>
                <?php endif; ?>
                <div class="phone-only"><dt>reputation</dt><dd><?= $reputation ?></dd></div>
            </dl>
        </div>
        <div class="profile-aside">
            <div class="profile-rep wide-only">
                <span class="profile-rep-value"><?= $this->partial('partials/icon', ['name' => 'commend-star', 'class' => 'star-marker']) ?><?= $reputation ?></span>
                <span class="profile-rep-label">Reputation</span>
            </div>
            <?php if (($current_user !== null) && empty($is_self)): ?>
                <div class="profile-actions">
                    <?php if (!empty($can_follow)): ?>
                        <form class="inline" method="post" action="<?= $e($profileUrl) ?>/follow" data-follow>
                            <?= $this->csrfField() ?>
                            <button class="btn btn-small<?= !empty($is_following) ? ' profile-cover-action btn-on' : ' btn-accent' ?>" type="submit">
                                <?php if (!empty($is_following)): ?><?= $this->partial('partials/icon', ['name' => 'check']) ?><?php endif; ?>
                                <?= !empty($is_following) ? 'Following' : 'Follow' ?>
                            </button>
                        </form>
                    <?php endif; ?>
                    <?php if (!empty($can_message)): ?>
                        <a class="btn btn-small profile-cover-action profile-message" href="/messages/new?to=<?= $e($profile['username']) ?>">Message</a>
                    <?php endif; ?>
                    <?php if (!empty($can_block)): ?>
                        <?php // Destructive actions live behind the ··· (consolidation §5c),
                              // reusing the DM popover — native <details>, so no-JS still works. ?>
                        <p class="sr-only" data-copy-status role="status"></p>
                        <details class="dm-menu">
                            <summary class="dm-iconbtn" aria-label="More actions"><?= $this->partial('partials/icon', ['name' => 'more-horizontal']) ?></summary>
                            <div class="dm-menu-pop">
                                <a class="dm-menu-item" href="<?= $e($profileUrl) ?>" data-copy-link>
                                    <?= $this->partial('partials/icon', ['name' => 'copy']) ?><span>Copy link</span>
                                </a>
                                <?php if (!empty($viewer_blocks_profile)): ?>
                                    <form method="post" action="<?= $e($profileUrl) ?>/block">
                                        <?= $this->csrfField() ?>
                                        <input type="hidden" name="return" value="<?= $e($profileUrl) ?>">
                                        <input type="hidden" name="intent" value="unblock">
                                        <button class="dm-menu-item" type="submit"><?= $this->partial('partials/icon', ['name' => 'ban']) ?><span>Unblock</span></button>
                                    </form>
                                <?php else: ?>
                                    <details class="profile-block">
                                        <summary class="dm-menu-item danger"><?= $this->partial('partials/icon', ['name' => 'ban']) ?><span>Block</span></summary>
                                        <form method="post" action="<?= $e($profileUrl) ?>/block">
                                            <?= $this->csrfField() ?>
                                            <input type="hidden" name="return" value="<?= $e($profileUrl) ?>">
                                            <input type="hidden" name="intent" value="block">
                                            <p>@<?= $e($profile['username']) ?> can no longer message you or mention you. Any follow between you ends, and unblocking does not restore it.</p>
                                            <button class="btn btn-small danger" type="submit">Block @<?= $e($profile['username']) ?></button>
                                        </form>
                                    </details>
                                <?php endif; ?>
                            </div>
                        </details>
                    <?php endif; ?>
                </div>
                <?php if (!empty($viewer_blocks_profile)): ?>
                    <p class="profile-cover-note" role="status">You blocked <?= $e($display) ?>. Neither of you can follow or message the other.</p>
                <?php endif; ?>
            <?php elseif (!empty($is_self)): ?>
                <div class="profile-actions">
                    <a class="btn btn-small profile-cover-action" href="/settings/account">Edit profile</a>
                </div>
            <?php elseif ($current_user === null && (!empty($community) || !empty($guest_can_message))): ?>
                <p class="profile-cover-note"><a href="/login?next=<?= $e($profileUrl) ?>">Log in</a> to <?php if (!empty($community)): ?>follow <?= $e($display) ?><?= !empty($guest_can_message) ? ' or send a message' : '' ?><?php else: ?>send a message to <?= $e($display) ?><?php endif; ?>.</p>
            <?php endif; ?>
        </div>
    </header>

    <?php // Marks of esteem (§5.4): the badge row sits in the identity header, always visible. ?>
    <?php if (!empty($community) && !empty($badges)): ?>
        <?= $this->partial('partials/badges', ['badges' => $badges]) ?>
    <?php endif; ?>

    <?php if (!empty($can_view_member_record)): ?>
        <section class="profile-moderator callout" aria-label="Moderator context">
            <?= $this->partial('partials/icon', ['name' => 'shield', 'class' => 'profile-moderator-icon']) ?>
            <div class="profile-moderator-copy">
                <strong class="wide-only">Moderator context</strong>
                <span><?= ($profile_status ?? 'active') === 'active' ? 'No active sanctions.' : (($profile_status ?? '') === 'suspended' ? 'This member is suspended.' : 'This member has an active sanction.') ?></span>
            </div>
            <a href="/mod/u/<?= (int) $profile['id'] ?>"><span class="wide-label">Open member record</span><span class="phone-label">Member record</span></a>
        </section>
    <?php endif; ?>

    <?php
    // Every tab and control is a real GET URL so the profile remains complete
    // without JavaScript.
    $activeTab = (string) ($tab ?? 'overview');
    if (in_array($activeTab, ['commends', 'connections'], true) && empty($community)) { $activeTab = 'overview'; }
    $firstName = trim(explode(' ', $display)[0] ?? $display);
    $listTotal = (int) ($list_total ?? 0);
    $currentPage = (int) ($page ?? 1);
    $pageCount = (int) ($page_count ?? 1);
    $activeSort = (string) ($sort ?? 'newest');
    $q = (string) ($search_query ?? '');
    $connMode = (string) ($conn_mode ?? 'followers');
    $connQ = (string) ($conn_query ?? '');
    $isListTab = in_array($activeTab, ['threads', 'posts'], true);
    $listUrl = static function (array $changes = []) use ($profileUrl, $activeTab, $activeSort, $q, $currentPage): string {
        $params = ['tab' => $activeTab, 'q' => $q, 'sort' => $activeSort, 'page' => $currentPage];
        $params = array_merge($params, $changes);
        $params = array_filter($params, static fn ($value): bool => $value !== '' && $value !== null && $value !== 1 && $value !== 'newest');
        return $profileUrl . ($params === [] ? '' : '?' . http_build_query($params));
    };
    $connPage = (int) ($conn_page ?? 1);
    $connPageCount = (int) ($conn_page_count ?? 1);
    $connUrl = static function (array $changes = []) use ($profileUrl, $connMode, $connQ, $connPage): string {
        $params = array_merge(['tab' => 'connections', 'c' => $connMode, 'cq' => $connQ, 'page' => $connPage], $changes);
        // Drop the defaults by key: a search for "followers" is still a search.
        $params = array_filter(
            $params,
            static fn ($value, string $key): bool => $value !== '' && $value !== null
                && !($key === 'c' && $value === 'followers') && !($key === 'page' && $value === 1),
            ARRAY_FILTER_USE_BOTH,
        );
        return $profileUrl . '?' . http_build_query($params);
    };
    ?>
    <?php // At a computer each tab leads with its mark beside its label (ADR 0072);
          // a phone prints the five labels alone, on one line (ADR 0077). ?>
    <nav class="profile-tabs text-tabs is-ruled" aria-label="Profile activity">
        <a class="profile-tab text-tab<?= $activeTab === 'overview' ? ' is-active' : '' ?>"<?= $activeTab === 'overview' ? ' aria-current="page"' : '' ?> href="<?= $e($profileUrl) ?>"><?= $this->partial('partials/icon', ['name' => 'user', 'class' => 'label-mark']) ?>Overview</a>
        <a class="profile-tab text-tab<?= $activeTab === 'threads' ? ' is-active' : '' ?>"<?= $activeTab === 'threads' ? ' aria-current="page"' : '' ?> href="<?= $e($profileUrl) ?>?tab=threads"><?= $this->partial('partials/icon', ['name' => 'discussions', 'class' => 'label-mark']) ?>Topics</a>
        <a class="profile-tab text-tab<?= $activeTab === 'posts' ? ' is-active' : '' ?>"<?= $activeTab === 'posts' ? ' aria-current="page"' : '' ?> href="<?= $e($profileUrl) ?>?tab=posts"><?= $this->partial('partials/icon', ['name' => 'comment', 'class' => 'label-mark']) ?>Posts</a>
        <?php if (!empty($community)): ?>
            <a class="profile-tab text-tab<?= $activeTab === 'commends' ? ' is-active' : '' ?>"<?= $activeTab === 'commends' ? ' aria-current="page"' : '' ?> href="<?= $e($profileUrl) ?>?tab=commends"><?= $this->partial('partials/icon', ['name' => 'commend-star', 'class' => 'label-mark']) ?>Commends</a>
            <a class="profile-tab text-tab<?= $activeTab === 'connections' ? ' is-active' : '' ?>"<?= $activeTab === 'connections' ? ' aria-current="page"' : '' ?> href="<?= $e($profileUrl) ?>?tab=connections"><?= $this->partial('partials/icon', ['name' => 'users', 'class' => 'label-mark']) ?>Connections</a>
        <?php endif; ?>
    </nav>

    <?php if ($activeTab === 'overview'): ?>
        <?php
        $hasAside = !empty($custom_fields) || !empty($board_activity);
        ?>
        <div class="profile-overview<?= $hasAside ? '' : ' is-single' ?>">
            <div class="profile-overview-main">
                <?php if (($bio_html ?? '') !== ''): ?>
                    <section class="profile-bio">
                        <h2 class="wide-word">About</h2>
                        <?php // formatted-content is the shared prose contract — a bio is rendered
                              // through the same Markdown pipeline as a post, so it must be styled
                              // by the same rules (lists, code, quotes, tables) rather than UA defaults. ?>
                        <div class="prose formatted-content"><?= $bio_html /* pre-sanitised */ ?></div>
                    </section>
                <?php endif; ?>
                <?= $this->partial('profile/recent_activity', ['rows' => $recent_activity, 'filter' => $activity_filter, 'profile_url' => $profileUrl, 'first_name' => $firstName]) ?>
            </div>
            <?php if ($hasAside): ?>
                <aside class="profile-overview-aside card">
                    <div class="profile-details">
                        <?php if (!empty($custom_fields)): ?>
                            <section>
                                <h2>Profile details</h2>
                                <dl class="profile-custom-fields">
                                    <?php foreach ($custom_fields as $field): ?>
                                        <div><dt><?= $e($field['label']) ?></dt><dd><?= $e($field['value']) ?></dd></div>
                                    <?php endforeach; ?>
                                </dl>
                            </section>
                        <?php endif; ?>
                        <?php if (!empty($board_activity)): ?>
                            <section>
                                <h2>Most active in</h2>
                                <ul class="profile-active-boards">
                                    <?php foreach ($board_activity as $board): ?>
                                        <li><a href="/c/<?= $e($board['slug']) ?>"><span class="wide-label">#<?= $e($board['slug']) ?></span><span class="phone-label"><?= $e($board['name']) ?></span></a><span><?= number_format((int) $board['post_count']) ?><span class="sr-only"> <?= (int) $board['post_count'] === 1 ? 'post' : 'posts' ?></span></span></li>
                                    <?php endforeach; ?>
                                </ul>
                            </section>
                        <?php endif; ?>
                    </div>
                </aside>
            <?php endif; ?>
        </div>

    <?php elseif ($isListTab): ?>
        <div class="profile-list">
            <form class="profile-list-tools" method="get" action="<?= $e($profileUrl) ?>">
                <input type="hidden" name="tab" value="<?= $e($activeTab) ?>">
                <?php if ($activeSort !== 'newest'): ?><input type="hidden" name="sort" value="<?= $e($activeSort) ?>"><?php endif; ?>
                <div class="profile-find phone-field">
                    <label class="profile-search input-affix">
                        <span class="input-affix-icon" aria-hidden="true"><?= $this->partial('partials/icon', ['name' => 'search']) ?></span>
                        <input class="input input-pill" type="search" enterkeyhint="search" name="q" value="<?= $e($q) ?>" placeholder="Search this member's activity" aria-label="Search this member's activity">
                    </label>
                    <button class="btn btn-small" type="submit"><span class="wide-word">Search</span><span class="phone-mark"><?= $this->partial('partials/icon', ['name' => 'search']) ?></span></button>
                </div>
                <span class="profile-list-count"><span class="profile-number"><?= number_format($listTotal) ?></span> <?= $listTotal === 1 ? 'entry' : 'entries' ?></span>
                <nav class="profile-sort segmented phone-pair" aria-label="Order">
                    <a class="profile-sort-opt segmented-item<?= $activeSort === 'newest' ? ' is-on is-active' : '' ?>"<?= $activeSort === 'newest' ? ' aria-current="page"' : '' ?> href="<?= $e($listUrl(['sort' => 'newest', 'page' => 1])) ?>">Newest</a>
                    <a class="profile-sort-opt segmented-item<?= $activeSort === 'commends' ? ' is-on is-active' : '' ?>"<?= $activeSort === 'commends' ? ' aria-current="page"' : '' ?> href="<?= $e($listUrl(['sort' => 'commends', 'page' => 1])) ?>">Most commended</a>
                </nav>
            </form>

            <?php if (!empty($list_rows)): ?>
                <ul class="profile-rows profile-rows-lg">
                    <?php foreach ($list_rows as $row): ?>
                        <?php
                        $isTopic = $activeTab === 'threads';
                        $rowUrl = $isTopic
                            ? '/t/' . (int) $row['id'] . '-' . $row['slug']
                            : '/t/' . (int) $row['thread_id'] . '-' . $row['thread_slug'] . '#p' . (int) $row['id'];
                        $rowTitle = $isTopic ? (string) $row['title'] : (string) $row['thread_title'];
                        $rowBody = $profileExcerpt((string) ($isTopic ? ($row['excerpt_html'] ?? '') : ($row['body_html'] ?? '')));
                        ?>
                        <li class="profile-row">
                            <div class="profile-row-body">
                                <a class="profile-row-title" href="<?= $e($rowUrl) ?>"><?= $e($rowTitle) ?></a>
                                <?php if ($rowBody !== ''): ?><p class="profile-row-excerpt"><?= $e($rowBody) ?></p><?php endif; ?>
                                <p class="profile-row-meta"><span class="profile-row-board"><span class="wide-label">#<?= $e($row['board_slug']) ?></span><span class="phone-label"><?= $e($row['board_name']) ?></span></span><?= $this->partial('partials/event_time', ['at' => (string) $row['created_at']]) ?></p>
                            </div>
                            <?php $commends = (int) ($row['commend_count'] ?? 0); ?>
                            <span class="profile-row-commends<?= $commends === 0 ? ' wide-only' : '' ?>"><?= $this->partial('partials/icon', ['name' => 'commend-star', 'class' => 'star-marker']) ?><?= number_format($commends) ?><span class="sr-only"> <?= $commends === 1 ? 'commend' : 'commends' ?></span></span>
                        </li>
                    <?php endforeach; ?>
                </ul>
            <?php elseif ($q !== ''): ?>
                <div class="profile-panel-empty">
                    <h2>Nothing matches “<?= $e($q) ?>”</h2>
                    <p>Try a shorter phrase, or clear the search to see everything.</p>
                    <p><a class="btn btn-secondary btn-small" href="<?= $e($listUrl(['q' => '', 'page' => 1])) ?>">Clear search</a></p>
                </div>
            <?php else: ?>
                <div class="profile-panel-empty">
                    <h2><?= $activeTab === 'threads' ? 'No topics started yet.' : 'No posts yet.' ?></h2>
                    <p><?= $activeTab === 'threads' ? 'Public topics will be listed here.' : 'Public posts will be listed here.' ?></p>
                </div>
            <?php endif; ?>

            <?php if ($pageCount > 1): ?>
                <nav class="profile-pager" aria-label="Pagination">
                    <?php if ($currentPage > 1): ?><a class="btn btn-secondary btn-small" href="<?= $e($listUrl(['page' => $currentPage - 1])) ?>" rel="prev">Previous</a><?php else: ?><span class="btn btn-secondary btn-small is-disabled" aria-disabled="true">Previous</span><?php endif; ?>
                    <span class="profile-pager-label">Page <span class="profile-number"><?= $currentPage ?></span> of <span class="profile-number"><?= $pageCount ?></span></span>
                    <?php if ($currentPage < $pageCount): ?><a class="btn btn-secondary btn-small" href="<?= $e($listUrl(['page' => $currentPage + 1])) ?>" rel="next">Next</a><?php else: ?><span class="btn btn-secondary btn-small is-disabled" aria-disabled="true">Next</span><?php endif; ?>
                </nav>
            <?php endif; ?>
        </div>

    <?php elseif ($activeTab === 'commends'): ?>
        <div class="profile-commends">
            <section class="profile-regard-card">
                <span class="profile-regard-value wide-only"><?= $this->partial('partials/icon', ['name' => 'commend-star', 'class' => 'star-marker']) ?><?= $reputation ?></span>
                <p class="profile-regard-label wide-only">Reputation</p>
                <p class="profile-regard-note">Reputation recognises contribution; it does not grant permissions.</p>
            </section>
            <section class="profile-commend-list">
                <h2>Most commended</h2>
                <?php if (!empty($top_commended)): ?>
                    <ul class="profile-commend-rows">
                        <?php foreach ($top_commended as $post): ?>
                            <li>
                                <span class="profile-commend-count"><?= $this->partial('partials/icon', ['name' => 'commend-star', 'class' => 'star-marker']) ?><?= number_format((int) $post['commend_count']) ?><span class="sr-only"> <?= (int) $post['commend_count'] === 1 ? 'commend' : 'commends' ?></span></span>
                                <span class="profile-commend-body"><a href="/t/<?= (int) $post['thread_id'] ?>-<?= $e($post['thread_slug']) ?>#p<?= (int) $post['id'] ?>"><?= $e($post['thread_title']) ?></a></span>
                            </li>
                        <?php endforeach; ?>
                    </ul>
                <?php else: ?>
                    <div class="profile-panel-empty">
                        <h3>No commended posts yet.</h3>
                        <p>Posts others commend will be listed here.</p>
                    </div>
                <?php endif; ?>
            </section>
        </div>

    <?php elseif ($activeTab === 'connections'): ?>
        <div class="profile-connections">
            <div class="profile-conn-tools">
                <nav class="profile-seg segmented phone-pair" aria-label="Connections">
                    <a class="profile-seg-opt segmented-item<?= $connMode === 'followers' ? ' is-on is-active' : '' ?>"<?= $connMode === 'followers' ? ' aria-current="page"' : '' ?> href="<?= $e($connUrl(['c' => 'followers', 'cq' => '', 'page' => 1])) ?>">Followers <span class="wide-label">· </span><span class="profile-number"><?= number_format($followers) ?></span></a>
                    <a class="profile-seg-opt segmented-item<?= $connMode === 'following' ? ' is-on is-active' : '' ?>"<?= $connMode === 'following' ? ' aria-current="page"' : '' ?> href="<?= $e($connUrl(['c' => 'following', 'cq' => '', 'page' => 1])) ?>">Following <span class="wide-label">· </span><span class="profile-number"><?= number_format((int) ($following_count ?? 0)) ?></span></a>
                </nav>
                <form class="profile-conn-search phone-field" method="get" action="<?= $e($profileUrl) ?>">
                    <input type="hidden" name="tab" value="connections">
                    <input type="hidden" name="c" value="<?= $e($connMode) ?>">
                    <label class="profile-search input-affix">
                        <span class="input-affix-icon" aria-hidden="true"><?= $this->partial('partials/icon', ['name' => 'search']) ?></span>
                        <input class="input input-pill" type="search" enterkeyhint="search" name="cq" value="<?= $e($connQ) ?>" placeholder="Find a member" aria-label="Find a member">
                    </label>
                    <button class="btn btn-small" type="submit"><span class="wide-word">Search</span><span class="phone-mark"><?= $this->partial('partials/icon', ['name' => 'search']) ?></span></button>
                </form>
            </div>
            <?php if (!empty($conn_list)): ?>
                <ul class="profile-conn-grid">
                    <?php foreach ($conn_list as $person): ?>
                        <?php $personDisplay = ($person['display_name'] ?? '') !== '' ? $person['display_name'] : $person['username']; ?>
                        <li class="profile-conn-card">
                            <?= $this->partial('partials/monogram', ['name' => $personDisplay, 'username' => $person['username'], 'avatar_path' => $person['avatar_path'] ?? null]) ?>
                            <span class="profile-conn-id">
                                <a href="/u/<?= $e($person['username']) ?>"><?= $e($personDisplay) ?></a>
                                <span class="profile-conn-meta">@<?= $e($person['username']) ?> · <span class="profile-number"><?= number_format((int) ($person['reputation'] ?? 0)) ?></span> reputation</span>
                            </span>
                            <?php if (!empty($can_remove_followers) && $connMode === 'followers'): ?>
                                <form class="inline" method="post" action="<?= $e($profileUrl) ?>/followers/<?= (int) $person['id'] ?>/remove">
                                    <?= $this->csrfField() ?>
                                    <input type="hidden" name="return" value="<?= $e($connUrl()) ?>">
                                    <button class="linkbtn danger" type="submit">Remove<span class="wide-label"> follower</span><span class="sr-only"> <?= $e($personDisplay) ?> (@<?= $e($person['username']) ?>)</span></button>
                                </form>
                            <?php endif; ?>
                        </li>
                    <?php endforeach; ?>
                </ul>
            <?php elseif ($connQ !== ''): ?>
                <div class="profile-panel-empty">
                    <h2>Nothing matches “<?= $e($connQ) ?>”</h2>
                    <p><a class="btn btn-secondary btn-small" href="<?= $e($connUrl(['cq' => '', 'page' => 1])) ?>">Clear search</a></p>
                </div>
            <?php else: ?>
                <div class="profile-panel-empty">
                    <h2>No one here yet</h2>
                    <p><?= $connMode === 'followers' ? 'When members follow ' . $e($firstName) . ', they will be listed here.' : $e($firstName) . ' is not following anyone yet.' ?></p>
                </div>
            <?php endif; ?>
            <?php if ($connPageCount > 1): ?>
                <nav class="profile-pager" aria-label="Pagination">
                    <?php if ($connPage > 1): ?><a class="btn btn-secondary btn-small" href="<?= $e($connUrl(['page' => $connPage - 1])) ?>" rel="prev">Previous</a><?php else: ?><span class="btn btn-secondary btn-small is-disabled" aria-disabled="true">Previous</span><?php endif; ?>
                    <span class="profile-pager-label">Page <span class="profile-number"><?= $connPage ?></span> of <span class="profile-number"><?= $connPageCount ?></span></span>
                    <?php if ($connPage < $connPageCount): ?><a class="btn btn-secondary btn-small" href="<?= $e($connUrl(['page' => $connPage + 1])) ?>" rel="next">Next</a><?php else: ?><span class="btn btn-secondary btn-small is-disabled" aria-disabled="true">Next</span><?php endif; ?>
                </nav>
            <?php endif; ?>
        </div>
    <?php endif; ?>
</div>
