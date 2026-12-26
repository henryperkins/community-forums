<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\BoardMemberRepository;
use App\Repository\BoardFolderRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadUserRepository;
use App\Repository\UserBoardPrefRepository;
use App\Repository\UserPreferenceRepository;
use DOMDocument;
use DOMXPath;
use Tests\Support\TestCase;

final class AppMemberShellTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->makeAdmin();
    }

    public function test_directory_skips_editor_and_passkey_assets_while_their_surfaces_keep_them(): void
    {
        (new SettingRepository($this->db))->set('features', [
            'rich_composer' => true,
            'wysiwyg_composer' => true,
            'passkeys' => true,
        ]);
        $board = $this->makeBoard($this->makeCategory());
        $member = $this->makeUser(['username' => 'directory_assets']);
        $thread = $this->makeThread($board, $member);

        foreach (['boards', 'tags', 'connections'] as $pane) {
            $response = $this->get('/', ['pane' => $pane]);
            $this->assertStatus(200, $response);
            $dom = $this->dom($response->body());
            self::assertSame(0, $dom->query('//script[contains(@src, "/composer-") or contains(@src, "/passkeys-")]')->length, $pane);
            self::assertSame(0, $dom->query('//*[@data-wysiwyg-composer]')->length, $pane);
        }
        $login = $this->get('/login');
        $this->assertStatus(200, $login);
        self::assertSame(1, $this->dom($login->body())->query('//script[contains(@src, "/passkeys-")]')->length);

        $this->actingAs($member);
        foreach (['boards', 'tags', 'connections'] as $pane) {
            $response = $this->get('/', ['pane' => $pane]);
            $this->assertStatus(200, $response);
            self::assertSame(0, $this->dom($response->body())->query('//script[contains(@src, "/composer-") or contains(@src, "/passkeys-")]')->length, $pane);
        }
        foreach ([['/compose', ['board' => $board['slug']]], ['/c/' . $board['slug'], []], ['/t/' . $thread['thread_id'] . '-' . $thread['slug'], []]] as [$path, $query]) {
            $response = $this->get($path, $query);
            $this->assertStatus(200, $response);
            self::assertSame(1, $this->dom($response->body())->query('//script[contains(@src, "/composer-")]')->length, $path);
        }
        $security = $this->get('/settings/security');
        $this->assertStatus(200, $security);
        self::assertSame(1, $this->dom($security->body())->query('//script[contains(@src, "/passkeys-")]')->length);
    }

    public function test_shared_shell_keeps_primary_routes_in_the_topbar_and_only_places_in_the_rail(): void
    {
        $category = $this->makeCategory('Council places');
        $board = $this->makeBoard($category, ['slug' => 'council-fire', 'name' => 'Council fire']);
        $user = $this->makeUser(['username' => 'shell_routes']);
        $this->actingAs($user);

        foreach (['/', '/inbox', '/search', '/c/' . $board['slug'], '/compose'] as $path) {
            $response = $this->get($path);
            $this->assertStatus(200, $response);
            $html = $response->body();
            self::assertStringContainsString('<nav class="forum-bar-surfaces" aria-label="Primary">', $html);
            self::assertStringContainsString('data-primary-route="discussions"', $html);
            self::assertStringContainsString('data-primary-route="boards"', $html);
            self::assertStringContainsString('data-primary-route="inbox"', $html);
            self::assertStringContainsString('data-primary-route="messages"', $html);

            $rail = $this->boardRail($html);
            $dom = $this->dom($html);
            // Discussions and Boards are in the header, so the side list has only what isn't (ADR 0078).
            $places = [];
            foreach ($dom->query('//*[@id="sidebar-nav"]//a[@data-menu-link]') as $place) {
                self::assertInstanceOf(\DOMElement::class, $place);
                $places[$place->getAttribute('data-menu-link')] = $place->getAttribute('href');
            }
            self::assertSame(['tags' => '/tags', 'connections' => '/?pane=connections', 'online' => '/users-online'], $places, $path);
            if ($path === '/compose') {
                self::assertStringContainsString('data-compose-board-picker="council-fire"', $rail);
            } else {
                self::assertStringContainsString('/c/council-fire', $rail);
            }
            foreach (['/', '/discussions', '/inbox', '/messages', '/feed', '/drafts', '/leaderboard', '/search'] as $route) {
                self::assertStringNotContainsString('href="' . $route . '"', $rail);
            }
        }

        $home = $this->get('/')->body();
        self::assertMatchesRegularExpression('/data-primary-route="boards"[^>]*aria-current="page"/', $home);
        self::assertMatchesRegularExpression('/data-primary-route="inbox"[^>]*aria-current="page"/', $this->get('/inbox')->body());
        self::assertMatchesRegularExpression('/data-primary-route="messages"[^>]*aria-current="page"/', $this->get('/messages')->body());
        self::assertStringContainsString('href="/search"', $home);
        self::assertStringNotContainsString('href="/search"', $this->topbar($this->get('/search')->body()));
    }

    public function test_identity_menu_owns_secondary_routes_and_the_header_exposes_creation(): void
    {
        $user = $this->makeUser(['username' => 'shell_identity']);
        $this->actingAs($user);

        $html = $this->get('/')->body();
        $topbar = $this->topbar($html);
        self::assertStringContainsString('<details class="identity-menu"', $topbar);
        foreach (['/u/shell_identity', '/notifications', '/drafts', '/feed', '/leaderboard', '/settings/account'] as $route) {
            self::assertStringContainsString('href="' . $route . '"', $topbar);
        }
        self::assertStringContainsString('href="/compose"', $topbar);
        self::assertSame(1, substr_count($html, 'data-create-trigger'), 'New is printed once (ADR 0077)');
    }

    /**
     * The shared New topic opens the composer on the board being read, not on
     * the first board listed: a member who meant to post in Harbour watch was
     * handed whichever board sorted first. Plain error pages carry no board.
     */
    public function test_new_topic_opens_the_composer_on_the_board_being_read(): void
    {
        $category = $this->makeCategory('Compose places');
        $this->makeBoard($category, ['slug' => 'first-listed', 'name' => 'First listed']);
        $board = $this->makeBoard($category, ['slug' => 'harbour-watch', 'name' => 'Harbour watch']);
        $private = $this->makeBoard($category, ['slug' => 'sealed-room', 'visibility' => 'private']);
        $user = $this->makeUser(['username' => 'compose_context']);
        $thread = $this->makeThread($board, $user, 'A topic on the harbour');
        $this->actingAs($user);

        self::assertStringContainsString('href="/compose"', $this->topbar($this->get('/')->body()));
        foreach (['/c/harbour-watch', '/t/' . $thread['thread_id'] . '-' . $thread['slug']] as $path) {
            $response = $this->get($path);
            $this->assertStatus(200, $response);
            self::assertStringContainsString('href="/compose?board=harbour-watch&amp;return=' . rawurlencode($path) . '"', $this->topbar($response->body()), $path);
        }

        $denied = $this->get('/c/' . $private['slug']);
        $this->assertStatus(404, $denied);
        self::assertStringContainsString('href="/compose"', $this->topbar($denied->body()));
        self::assertStringNotContainsString('sealed-room', $this->topbar($denied->body()));

        $compose = $this->get('/compose', ['board' => 'harbour-watch']);
        $this->assertStatus(200, $compose);
        self::assertMatchesRegularExpression(
            '~<option value="' . (int) $board['id'] . '"\s+data-board-slug="harbour-watch"[^>]*\bselected\b~',
            $compose->body(),
        );
    }

    /**
     * The pane toggles are toggle buttons: a fixed name, with aria-pressed alone
     * carrying the state. They had announced it three times over (a Hide/Show
     * name, aria-pressed and aria-expanded).
     */
    public function test_pane_toggles_carry_a_fixed_name_and_announce_their_state_once(): void
    {
        $user = $this->makeUser(['username' => 'pane_names']);
        (new UserPreferenceRepository($this->db))->merge((int) $user['id'], ['rail_open' => true, 'inbox_reading_open' => false]);
        $this->actingAs($user);

        // The side list's switch is the header's; the reading pane's is one of the Inbox's own tools (ADR 0078).
        $inbox = $this->get('/inbox')->body();
        $topbar = $this->topbar($inbox);
        self::assertStringContainsString(
            '<button class="forum-bar-railtoggle is-on" type="submit" aria-controls="sidebar-nav" aria-pressed="true" aria-label="Board rail" title="Board rail" data-shortcut="b">',
            $topbar,
        );
        self::assertStringNotContainsString('inbox-reading-pane', $topbar);
        self::assertStringContainsString(
            '<button class="forum-bar-railtoggle" type="submit" aria-controls="inbox-reading-pane" aria-pressed="false" aria-label="Reading pane" title="Reading pane" data-shortcut="j">',
            $inbox,
        );
        self::assertSame(2, preg_match_all('~<button class="forum-bar-railtoggle[^>]*>~', $inbox, $toggles));
        foreach ($toggles[0] as $toggle) {
            self::assertStringNotContainsString('aria-expanded', $toggle);
            self::assertDoesNotMatchRegularExpression('~Hide|Show~', $toggle);
        }
    }

    public function test_thread_rail_marks_its_authorized_parent_board(): void
    {
        $category = $this->makeCategory('Thread places');
        $board = $this->makeBoard($category, ['slug' => 'thread-home', 'name' => 'Thread home']);
        $this->makeBoard($category, ['slug' => 'other-place']);
        $author = $this->makeUser(['username' => 'rail_author']);
        $thread = $this->makeThread($board, $author, 'A place to return to');

        $response = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $this->assertStatus(200, $response);
        $rail = $this->boardRail($response->body());
        self::assertMatchesRegularExpression(
            '/class="board-rail-item is-active"[^>]*href="\/c\/thread-home"[^>]*aria-current="page"/',
            $rail,
        );
        self::assertSame(1, $this->dom($response->body())->query('//*[@id="sidebar-nav"]//a[@data-board-slug and @aria-current="page"]')->length);
        // The page of every board is marked in the header, and nothing in the side list is.
        $home = $this->dom($this->get('/')->body());
        self::assertSame(0, $home->query('//*[@id="sidebar-nav"]//a[@aria-current="page"]')->length);
        self::assertSame(1, $home->query('//header//a[@data-primary-route="boards" and @aria-current="page"]')->length);
    }

    public function test_discussions_and_boards_split_primary_route_ownership(): void
    {
        $member = $this->makeUser(['username' => 'route_owner']);
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'route-board']);
        $topic = $this->makeThread($board, $member);
        (new TagRepository($this->db))->create('shell-tag', 'Shell tag', null, (int) $member['id']);
        $current = fn (string $html): array => array_map(
            static fn (\DOMAttr $route): string => $route->value,
            iterator_to_array($this->dom($html)->query('//header[@class="forum-bar"]//a[@aria-current="page"]/@data-primary-route')),
        );
        foreach ([null, $member] as $viewer) {
            if ($viewer !== null) { $this->actingAs($viewer); }
            $links = $this->dom($this->get('/discussions')->body())->query('//nav[@aria-label="Primary"]/a');
            self::assertSame(['discussions', '/discussions', 'boards'], [
                $links->item(0)->getAttribute('data-primary-route'), $links->item(0)->getAttribute('href'),
                $links->item(1)->getAttribute('data-primary-route'),
            ]);
            foreach ([['/discussions', []], ['/tags', []], ['/tags/shell-tag', []], ['/', ['pane' => 'tags']]] as [$path, $query]) {
                $body = $this->get($path, $query)->body();
                self::assertSame(['discussions'], $current($body), $path);
                if ($viewer !== null && str_starts_with($path, '/tags')) {
                    // The side list's single current item is Browse all tags.
                    $rail = $this->dom($body);
                    self::assertSame(1, $rail->query('//*[@id="sidebar-nav"]//a[@data-menu-link="tags" and @aria-current="page"]')->length, $path);
                    self::assertSame(1, $rail->query('//*[@id="sidebar-nav"]//a[@aria-current="page"]')->length, $path);
                }
            }
            foreach ([['/', []], ['/', ['pane' => 'boards']], ['/c/route-board', []], ['/t/' . $topic['thread_id'] . '-' . $topic['slug'], []]] as [$path, $query]) {
                self::assertSame(['boards'], $current($this->get($path, $query)->body()), $path);
            }
        }
        (new SettingRepository($this->db))->set('features', ['tags' => false]);
        self::assertSame(['discussions'], $current($this->get('/discussions')->body()));

        // A person's profile Connections tab is distinct from the viewer's
        // home Connections destination, even when both links share a caption.
        $other = $this->makeUser(['username' => 'other_connections']);
        $profile = $this->get('/u/' . $other['username'], ['tab' => 'connections']);
        $this->assertStatus(200, $profile);
        $profileDom = $this->dom($profile->body());
        self::assertSame(1, $profileDom->query('//nav[@aria-label="Profile activity"]//a[@aria-current="page" and contains(@href, "tab=connections")]')->length);
        self::assertSame(0, $profileDom->query('//*[@id="sidebar-nav"]//a[@data-menu-link="connections" and @aria-current="page"]')->length);
    }

    public function test_plain_error_header_omits_controls_for_panes_that_do_not_exist(): void
    {
        $user = $this->makeUser(['username' => 'error_shell']);
        $private = $this->makeBoard($this->makeCategory(), ['slug' => 'private-error-shell', 'visibility' => 'private']);
        $this->actingAs($user);
        (new UserPreferenceRepository($this->db))->merge((int) $user['id'], ['rail_open' => true]);

        foreach (['/missing-shell' => 404, '/admin/settings' => 403, '/c/' . $private['slug'] => 404] as $path => $status) {
            $response = $this->get($path);
            $this->assertStatus($status, $response);
            $topbar = $this->topbar($response->body());
            self::assertStringContainsString('data-primary-route="boards"', $topbar);
            self::assertStringNotContainsString('data-panel-form=', $topbar);
            self::assertStringNotContainsString('data-nav-toggle', $topbar);
            self::assertStringNotContainsString('data-nav-fallback', $topbar);
            self::assertStringNotContainsString('aria-current="page"', $topbar);
        }

        self::assertTrue((new UserPreferenceRepository($this->db))->get((int) $user['id'])['rail_open']);
        $home = $this->topbar($this->get('/')->body());
        self::assertStringContainsString('data-panel-form="rail"', $home);
    }

    public function test_drawer_close_control_is_a_named_cross_at_the_top_of_the_rail(): void
    {
        $this->actingAs($this->makeUser(['username' => 'drawer_close']));

        $rail = $this->boardRail($this->get('/inbox')->body());
        // The first stop in the drawer, before and after the enhancement: a fragment
        // link back to the content, named for what it does and drawn as the icon set's cross.
        // The community's name stands before it, hidden until the header has to cut it (ADR 0077).
        self::assertMatchesRegularExpression(
            '~^<nav class="board-rail"[^>]*>\s*<div class="nav-drawer-heading">\s*<span class="nav-drawer-name" hidden>[^<]+</span>\s*<a class="nav-close" data-nav-close href="#main" aria-label="Close board rail"><svg class="icon icon-x"[^>]*aria-hidden="true">~',
            $rail,
        );
        self::assertSame(1, substr_count($rail, 'data-nav-close'));
    }

    public function test_folder_shortcuts_share_board_state_without_bypassing_read_gates(): void
    {
        $category = $this->makeCategory('Folder places');
        $user = $this->makeUser(['username' => 'folder_reader']);
        $author = $this->makeUser(['username' => 'folder_author']);
        $public = $this->makeBoard($category, ['slug' => 'folder-public']);
        $private = $this->makeBoard($category, ['slug' => 'folder-private', 'visibility' => 'private']);
        $hidden = $this->makeBoard($category, ['slug' => 'folder-hidden', 'visibility' => 'hidden']);
        $muted = $this->makeBoard($category, ['slug' => 'folder-muted']);
        $denied = $this->makeBoard($category, ['slug' => 'folder-denied', 'visibility' => 'private']);
        (new BoardMemberRepository($this->db))->add((int) $private['id'], (int) $user['id'], null);
        (new BoardMemberRepository($this->db))->add((int) $private['id'], (int) $author['id'], null);
        $folders = new BoardFolderRepository($this->db);
        $folder = $folders->create((int) $user['id'], 'My places');
        foreach ([$public, $private, $hidden, $muted, $denied] as $board) {
            $folders->addBoard($folder, (int) $board['id']);
        }
        $thread = $this->makeThread($public, $author, 'Folder unread');
        $this->makeThread($private, $author, 'Private unread');
        $this->makeThread($hidden, $author, 'Hidden unread');
        $this->makeThread($muted, $author, 'Muted unread');
        (new UserBoardPrefRepository($this->db))->setMuted((int) $user['id'], (int) $muted['id'], true);
        (new SettingRepository($this->db))->set('engagement_cutover_at', '2000-01-01 00:00:00');
        $this->actingAs($user);

        $html = $this->get('/')->body();
        $home = $this->boardRail($html);
        self::assertStringContainsString('data-inbox-unread-count="2"', $this->topbar($html));
        self::assertStringNotContainsString('folder-denied', $home);
        foreach (['folder-public', 'folder-private'] as $slug) {
            self::assertSame(2, preg_match_all('#<a class="board-rail-item[^>]*href="/c/' . $slug . '"[^>]*>.*?</a>#s', $home, $rows));
            self::assertSame($rows[0][0], $rows[0][1], 'Both copies must carry the same board state.');
            self::assertStringContainsString('data-board-unread-count="1"', $rows[0][0]);
        }
        self::assertSame(1, preg_match('#<a class="board-rail-item[^>]*href="/c/folder-hidden"[^>]*>.*?</a>#s', $home, $hiddenRow));
        self::assertStringContainsString('<span class="label-mark" role="img" aria-label="Hidden" title="Hidden">', $hiddenRow[0]);
        self::assertStringNotContainsString('data-board-unread-count', $hiddenRow[0]);
        self::assertSame(2, preg_match_all('#<a class="board-rail-item[^>]*href="/c/folder-muted"[^>]*>.*?</a>#s', $home, $mutedRows));
        foreach ($mutedRows[0] as $row) {
            self::assertStringNotContainsString('data-board-unread-count', $row);
        }

        foreach (['/c/folder-public', '/t/' . $thread['thread_id'] . '-' . $thread['slug']] as $path) {
            $rail = $this->boardRail($this->get($path)->body());
            self::assertSame(2, preg_match_all('#<a class="board-rail-item[^>]*href="/c/folder-public"[^>]*>.*?</a>#s', $rail, $rows));
            self::assertSame(1, substr_count($rail, 'aria-current="page"'));
            self::assertStringContainsString('class="board-rail-item is-active"', $rows[0][1]);
            self::assertStringContainsString('aria-current="page"', $rows[0][1]);
            self::assertSame($rows[0][0], str_replace([' is-active', ' aria-current="page"'], '', $rows[0][1]), 'Both links and their counts stay in sync.');
        }
        // A hidden board appears only in personal folders. The first of two
        // shortcuts should still announce the current page, exactly once.
        $folders->addBoard($folders->create((int) $user['id'], 'More places'), (int) $hidden['id']);
        $rail = $this->boardRail($this->get('/c/folder-hidden')->body());
        self::assertSame(2, substr_count($rail, 'href="/c/folder-hidden"'));
        self::assertSame(1, substr_count($rail, 'aria-current="page"'));
        self::assertMatchesRegularExpression('#class="board-rail-item is-active"[^>]*href="/c/folder-hidden"[^>]*aria-current="page"#', $rail);
        // Losing access must remove a stored private shortcut as well as its category row.
        (new BoardMemberRepository($this->db))->remove((int) $private['id'], (int) $user['id']);
        self::assertStringNotContainsString('folder-private', $this->boardRail($this->get('/')->body()));
    }

    public function test_rail_unread_pills_sum_to_inbox_and_muted_places_remain_without_attention(): void
    {
        $category = $this->makeCategory('Attention places');
        $visible = $this->makeBoard($category, ['slug' => 'visible-attention', 'name' => 'Visible attention']);
        $muted = $this->makeBoard($category, ['slug' => 'muted-attention', 'name' => 'Muted attention']);
        $private = $this->makeBoard($category, ['slug' => 'private-attention', 'name' => 'Private attention', 'visibility' => 'private']);
        $author = $this->makeUser(['username' => 'attention_author']);
        $viewer = $this->makeUser(['username' => 'attention_viewer']);
        (new BoardMemberRepository($this->db))->add((int) $private['id'], (int) $author['id'], null);
        $this->makeThread($visible, $author, 'Visible unread');
        $this->makeThread($muted, $author, 'Muted unread');
        $this->makeThread($private, $author, 'Private unread');
        (new UserBoardPrefRepository($this->db))->setMuted((int) $viewer['id'], (int) $muted['id'], true);
        (new SettingRepository($this->db))->set('engagement_cutover_at', '2000-01-01 00:00:00');
        $this->actingAs($viewer);

        $html = $this->get('/')->body();
        $rail = $this->boardRail($html);
        self::assertStringContainsString('data-board-slug="visible-attention"', $rail);
        self::assertStringContainsString('data-board-unread-count="1"', $rail);
        self::assertStringContainsString('data-board-slug="muted-attention"', $rail);
        self::assertStringNotContainsString('private-attention', $rail);
        // The words live on the Inbox link, singular for one; the digits are hidden.
        self::assertStringContainsString(
            'data-count-name="Inbox" aria-label="Inbox, 1 unread topic">Inbox<span class="forum-bar-count" data-inbox-unread-count="1" aria-hidden="true">1</span>',
            $this->topbar($html),
        );
    }

    public function test_bar_names_its_counts_on_their_links_claims_no_shortcut_and_marks_the_bell_current_on_its_page(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'counted-words']);
        $sender = $this->makeUser(['username' => 'count_sender']);
        $reader = $this->makeUser(['username' => 'count_reader', 'display_name' => 'Count Reader']);
        // The sender posts once, so the new-account throttle lets the letter through.
        $this->makeThread($board, $sender, 'Warm-up', 'hello');
        $this->actingAs($sender);
        $this->post('/messages', ['to' => 'count_reader', 'body' => 'One letter.']);

        $this->actingAs($reader);
        $topbar = $this->topbar($this->get('/inbox')->body());
        // One unread conversation: the link reads it, in the singular; the digits are hidden.
        self::assertStringContainsString(
            'data-count-name="Messages" aria-label="Messages, 1 unread conversation">Messages<span class="forum-bar-count" data-dm-unread-count aria-hidden="true">1</span>',
            $topbar,
        );
        self::assertStringNotContainsString('unread conversations"', $topbar);
        // Without the script nothing answers ⌘K, so the server claims no shortcut.
        self::assertStringContainsString('<a class="forum-bar-search" href="/search" aria-label="Search forums" data-shortcut="k">', $topbar);
        self::assertStringContainsString('<span class="forum-bar-kbd" data-shortcut-hint aria-hidden="true" hidden></span>', $topbar);
        self::assertStringNotContainsString('⌘', $topbar);
        // The summary's expanded state says open or closed; its name carries no verb.
        self::assertStringContainsString('<summary class="forum-bar-user" aria-label="Account menu for Count Reader">', $topbar);
        // The menu's groups, and Settings no longer wearing Profile's person.
        self::assertMatchesRegularExpression('~<a class="identity-menu-break" href="/settings/account"><svg class="icon icon-settings"~', $topbar);
        self::assertStringContainsString('<form class="identity-menu-break" method="post" action="/logout">', $topbar);
        // The bell owns both the canonical page and the retained legacy pane.
        self::assertStringContainsString('<a class="forum-bar-bell bell" href="/notifications" data-bell data-notification-link aria-label=', $topbar);
        foreach ([['/notifications', []], ['/', ['pane' => 'notices']]] as [$path, $query]) {
            $response = $this->get($path, $query);
            $this->assertStatus(200, $response);
            $notices = $this->topbar($response->body());
            self::assertStringContainsString('<a class="forum-bar-bell bell is-active" href="/notifications" data-bell data-notification-link aria-current="page" aria-label=', $notices);
            self::assertSame(0, substr_count($notices, 'forum-bar-surface is-active'));
            self::assertSame(0, $this->dom($response->body())->query('//*[@data-directory-nav]//a[@aria-current="page"]')->length);
        }
    }

    public function test_contextual_surface_preference_persists_without_overwriting_siblings(): void
    {
        $user = $this->makeUser(['username' => 'surface_reader']);
        $repo = new UserPreferenceRepository($this->db);
        $repo->merge((int) $user['id'], [
            'directory_sort' => 'top',
            'directory_peek' => 5,
            'inbox_reading_open' => true,
        ]);
        $this->actingAs($user);

        $response = $this->post('/settings/member-surfaces', [
            'rail_open' => '0',
            'return' => '/inbox?scope=unread&order=newest',
        ]);

        $this->assertRedirect($response, '/inbox?scope=unread&order=newest');
        $stored = $repo->get((int) $user['id']);
        self::assertFalse($stored['rail_open']);
        self::assertTrue($stored['inbox_reading_open']);
        self::assertSame('top', $stored['directory_sort']);
        self::assertSame(5, $stored['directory_peek']);

        $home = $this->get('/')->body();
        self::assertStringContainsString('data-rail-open="0"', $home);
        self::assertStringContainsString('data-inbox-reading-open="1"', $home);
        self::assertStringContainsString('class="variant-app is-rail-closed is-reading-open"', $home);
    }

    public function test_native_pane_forms_submit_the_current_get_destination(): void
    {
        $this->actingAs($this->makeUser());
        foreach ([
            ['/search', ['q' => 'keyboard shortcuts', 'scope' => 'topics'], '/search?q=keyboard%20shortcuts&scope=topics', ['rail' => 'rail_open']],
            ['/', ['pane' => 'tags'], '/?pane=tags', ['rail' => 'rail_open']],
            ['/inbox', ['scope' => 'watching', 'order' => 'newest'], '/inbox?scope=watching&order=newest', ['rail' => 'rail_open', 'reading' => 'inbox_reading_open']],
        ] as [$path, $query, $destination, $panes]) {
            $dom = $this->dom($this->get($path, $query)->body());
            foreach ($panes as $pane => $field) {
                $form = '//form[@data-panel-form="' . $pane . '"]';
                $return = $dom->evaluate('string(' . $form . '/input[@name="return"]/@value)');
                self::assertSame($destination, $return);
                $action = $dom->evaluate('string(' . $form . '/@action)');
                $value = $dom->evaluate('string(' . $form . '/input[@name="' . $field . '"]/@value)');
                $this->assertRedirect($this->post($action, [$field => $value, 'return' => $return]), $destination);
            }
        }
    }

    public function test_pane_form_preserves_the_original_query_encoding(): void
    {
        $this->actingAs($this->makeUser());
        $query = 'q=keyboard+shortcuts&filter=C%2b%2b';
        $page = $this->requestWithServer('GET', '/search', [], ['q' => 'keyboard shortcuts', 'filter' => 'C++'], [
            'QUERY_STRING' => $query,
        ]);
        $dom = $this->dom($page->body());
        self::assertSame('/search?' . $query, $dom->evaluate('string(//form[@data-panel-form="rail"]/input[@name="return"]/@value)'));
    }

    public function test_pane_form_on_a_reply_error_returns_to_the_canonical_topic(): void
    {
        $user = $this->makeUser();
        $thread = $this->makeThread($this->makeBoard($this->makeCategory()), $user);
        $id = $thread['thread_id'];
        $this->actingAs($user);

        $page = $this->post('/t/' . $id . '/reply', ['body' => '']);
        $this->assertStatus(422, $page);
        $dom = $this->dom($page->body());
        self::assertSame('/t/' . $id . '-' . $thread['slug'], $dom->evaluate('string(//form[@data-panel-form="rail"]/input[@name="return"]/@value)'));
    }

    public function test_native_rail_returns_to_the_rendered_settings_page_after_validation(): void
    {
        $this->actingAs($this->makeUser());
        foreach ([
            ['/settings/account', ['website' => 'ftp://example.test']],
            ['/settings/security', ['current_password' => 'incorrect']],
            ['/settings/account/email', ['new_email' => 'invalid']],
        ] as [$path, $input]) {
            $page = $this->post($path, $input);
            $this->assertStatus(422, $page);
            $dom = $this->dom($page->body());
            $rail = '//form[@data-panel-form="rail"]';
            $return = $dom->evaluate('string(' . $rail . '/input[@name="return"]/@value)');
            $toggle = $dom->evaluate('string(' . $rail . '/input[@name="rail_open"]/@value)');
            $action = $dom->evaluate('string(' . $rail . '/@action)');
            $this->assertRedirect($this->post($action, ['rail_open' => $toggle, 'return' => $return]), $path);
        }
    }

    public function test_pane_forms_on_an_inbox_validation_error_keep_the_resolved_filters(): void
    {
        $this->actingAs($this->makeUser());
        $page = $this->post('/inbox/bulk', ['scope' => 'watching', 'order' => 'newest', 'action' => 'hide']);
        $this->assertStatus(422, $page);
        $dom = $this->dom($page->body());
        foreach (['rail', 'reading'] as $pane) {
            $return = $dom->evaluate('string(//form[@data-panel-form="' . $pane . '"]/input[@name="return"]/@value)');
            self::assertSame('/inbox?scope=watching&order=newest', $return);
        }
    }

    public function test_surface_preference_rejects_unknown_values_and_external_returns(): void
    {
        $user = $this->makeUser(['username' => 'surface_guard']);
        $this->actingAs($user);

        $response = $this->post('/settings/member-surfaces', [
            'directory_sort' => 'DROP TABLE',
            'return' => '//outside.example/path',
        ]);

        $this->assertRedirect($response, '/');
        $stored = (new UserPreferenceRepository($this->db))->get((int) $user['id']);
        self::assertArrayNotHasKey('directory_sort', $stored);
    }

    public function test_reading_settings_exposes_server_owned_member_surface_controls(): void
    {
        $user = $this->makeUser(['username' => 'surface_settings']);
        (new UserPreferenceRepository($this->db))->merge((int) $user['id'], [
            'rail_open' => false,
            'inbox_reading_open' => true,
        ]);
        $this->actingAs($user);

        $html = $this->get('/settings/preferences')->body();
        self::assertStringContainsString('action="/settings/member-surfaces"', $html);
        self::assertStringContainsString('name="rail_open" value="1"', $html);
        self::assertStringContainsString('name="inbox_reading_open" value="1" checked', $html);
        self::assertStringContainsString('name="return" value="/settings/preferences"', $html);
    }

    public function test_guest_cannot_write_member_surface_preferences(): void
    {
        $this->get('/login'); // Establish the guest CSRF secret through a form.
        $this->assertRedirectContains(
            $this->post('/settings/member-surfaces', ['rail_open' => '0', 'return' => '/']),
            '/login',
        );
    }

    public function test_board_unread_aggregate_is_read_gated_and_treats_mute_as_attention_only(): void
    {
        $category = $this->makeCategory('Places');
        $visible = $this->makeBoard($category, ['slug' => 'visible-place']);
        $muted = $this->makeBoard($category, ['slug' => 'muted-place']);
        $private = $this->makeBoard($category, ['slug' => 'private-place', 'visibility' => 'private']);
        $author = $this->makeUser(['username' => 'shell_author']);
        $viewer = $this->makeUser(['username' => 'shell_viewer']);
        (new BoardMemberRepository($this->db))->add((int) $private['id'], (int) $author['id'], null);

        $this->makeThread($visible, $author, 'Visible attention');
        $this->makeThread($muted, $author, 'Muted attention');
        $this->makeThread($private, $author, 'Private attention');
        (new UserBoardPrefRepository($this->db))->setMuted((int) $viewer['id'], (int) $muted['id'], true);
        $cutover = '2000-01-01 00:00:00';
        (new SettingRepository($this->db))->set('engagement_cutover_at', $cutover);

        $repo = new ThreadUserRepository($this->db);
        $counts = $repo->unreadCountsByBoard((int) $viewer['id'], false, $cutover);

        self::assertSame([(int) $visible['id'] => 1], $counts);
        self::assertSame(1, $repo->unreadCount((int) $viewer['id'], false, $cutover));
    }

    private function dom(string $html): DOMXPath
    {
        $document = new DOMDocument();
        @$document->loadHTML($html);
        return new DOMXPath($document);
    }

    private function topbar(string $html): string
    {
        self::assertSame(1, preg_match('#<header class="forum-bar">.*?</header>#s', $html, $match));
        return $match[0];
    }

    private function boardRail(string $html): string
    {
        self::assertSame(1, preg_match('#<nav class="board-rail".*?</nav>#s', $html, $match));
        return $match[0];
    }
}
