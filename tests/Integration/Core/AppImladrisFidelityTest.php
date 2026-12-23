<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\BoardMemberRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use Tests\Support\TestCase;

/**
 * Imladris Engineering-Handoff fidelity pass: the server-rendered behaviour behind
 * the conversation and profile fidelity work — the participant avatar stack, the
 * grouped (consecutive same-author) posts, the accepted-answer plate caption, the
 * one-line topic action bar, and the tabbed profile activity. Pure render assertions
 * over the real kernel (DESIGN §13: behaviour must be exercised, not just drawn).
 */
final class AppImladrisFidelityTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->makeAdmin(); // initialise the app so the setup gate doesn't intercept HTTP routes
    }

    public function test_thread_header_shows_participant_stack_for_multi_author_thread(): void
    {
        $opener = $this->makeUser(['username' => 'opener']);
        $replier = $this->makeUser(['username' => 'replier']);
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $opener, 'Many voices', 'Opening.');
        $tid = (int) $thread['thread_id'];

        $this->actingAs($replier);
        $this->post('/t/' . $tid . '/reply', ['body' => 'A second voice joins the topic.']);

        $res = $this->get('/t/' . $tid . '-' . $thread['slug']);
        $this->assertStatus(200, $res);
        $this->assertSeeText($res, '<nav class="breadcrumb" aria-label="Breadcrumb">');
        $this->assertSeeText($res, 'Forum index</a>');
        $this->assertSeeText($res, 'thread-participants');   // two distinct authors → the stack renders
    }

    public function test_login_renders_the_ceremonial_auth_gate(): void
    {
        $res = $this->get('/login');

        $this->assertStatus(200, $res);
        $this->assertSeeText($res, 'auth-stage');
        $this->assertDontSeeText($res, 'auth-stage-star');
        self::assertMatchesRegularExpression('/<svg class="auth-brand-star"[^>]*viewBox="0 0 24 24"[^>]*aria-hidden="true"/', $res->body());
        $this->assertSeeText($res, 'auth-brand');
        $this->assertSeeText($res, 'auth-eyebrow');
        $this->assertSeeText($res, 'auth-form');
        // Slice 19 de-fiction: the auth colophon carried a decorative
        // quotation with no truthful replacement, so the element is deleted
        // (ledger §3.2). The Forum theme also retires the large decorative star.
        self::assertStringNotContainsString('auth-colophon', $res->body());
    }

    public function test_settings_account_renders_the_lapidary_console(): void
    {
        $user = $this->makeUser(['username' => 'scribe', 'display_name' => 'House Scribe']);
        $this->actingAs($user);

        $res = $this->get('/settings/account');

        $this->assertStatus(200, $res);
        $this->assertSeeText($res, 'settings-screen');
        $this->assertSeeText($res, 'settings-head');
        $this->assertSeeText($res, 'settings-pane');
        $this->assertSeeText($res, 'scribe-panel');
        $this->assertSeeText($res, 'field-grid');
    }

    public function test_account_panel_heads_are_real_headings(): void
    {
        // Security and Notifications already render their panel heads as <h2>, and
        // AppImladrisFidelityTest pins those literals. Slice 15 converted
        // /settings/account and recorded it as "the last page still emitting a
        // <span class="scribe-panel-head">" -- which was wrong: privacy,
        // appearance, preferences and composing all still did, and this test only
        // ever fetched /settings/account so it never noticed. Slice 16 converted
        // those four and pins them in
        // test_settings_pages_keep_one_main_landmark_and_real_section_headings.
        // C-17 forbids the reverse conversion; this pins the direction that is safe.
        $this->actingAs($this->makeUser(['username' => 'heading-scribe']));

        $body = $this->get('/settings/account')->body();

        self::assertStringContainsString('<h2 class="scribe-panel-head">About you</h2>', $body);
        self::assertStringNotContainsString('<span class="scribe-panel-head">', $body);
    }

    public function test_admin_dashboard_renders_the_operator_console_register(): void
    {
        $admin = $this->makeAdmin(['username' => 'operator']);
        $this->actingAs($admin);

        $res = $this->get('/admin');

        $this->assertStatus(200, $res);
        $this->assertSeeText($res, 'admin-tier');
        $this->assertSeeText($res, 'admin-pane');
        $this->assertSeeText($res, 'pane-intro');
        $this->assertSeeText($res, 'Recent activity');   // the audit register section renders (empty-state here)
    }

    public function test_admin_branding_renders_inside_the_operator_console_register(): void
    {
        $admin = $this->makeAdmin(['username' => 'brandkeeper']);
        $this->actingAs($admin);

        $res = $this->get('/admin/branding');

        $this->assertStatus(200, $res);
        $this->assertSeeText($res, 'admin-tier');
        $this->assertSeeText($res, 'admin-pane');
        $this->assertSeeText($res, 'brand-cols');
        $this->assertSeeText($res, 'brand-preview');
    }

    public function test_app_chrome_brand_link_keeps_the_dynamic_site_name_as_its_accessible_name(): void
    {
        (new SettingRepository($this->db))->set('site_name', 'Rivendell & Sons');
        $user = $this->makeUser(['username' => 'brand_reader']);
        $this->actingAs($user);

        $res = $this->get('/');

        $this->assertStatus(200, $res);
        self::assertStringContainsString(
            '<a class="forum-bar-brand" href="/" aria-label="Rivendell &amp; Sons">',
            $res->body(),
        );
    }

    public function test_admin_sibling_pages_render_inside_the_operator_console_register(): void
    {
        $admin = $this->makeAdmin(['username' => 'consolekeeper']);
        $this->actingAs($admin);

        foreach (['/admin/users', '/admin/email', '/admin/structure'] as $path) {
            $res = $this->get($path);
            $this->assertStatus(200, $res);
            $this->assertSeeText($res, 'admin-pane');
        }
    }

    public function test_settings_sibling_pages_render_inside_the_lapidary_console(): void
    {
        $user = $this->makeUser(['username' => 'console_scribe']);
        $this->actingAs($user);

        foreach (['/settings/privacy', '/settings/appearance', '/settings/preferences', '/settings/composing'] as $path) {
            $res = $this->get($path);
            $this->assertStatus(200, $res);
            $this->assertSeeText($res, 'settings-screen');
            $this->assertSeeText($res, 'settings-pane');
            $this->assertSeeText($res, 'scribe-panel');
        }

        // Slice 16: the account panes carry the one boolean control the design
        // models — the DS Switch, in all 13 of its positions on
        // AccountSettings.dc.html. This assertion used to name `gem-check`,
        // which production shipped on privacy and reading only; the design uses
        // no gem checkbox anywhere on this screen, so the class it described is
        // gone. The substrate claim it was making is what is re-pinned here
        // (ledger FA-05, R-account-settings #112).
        $privacy = $this->get('/settings/privacy');
        $this->assertSeeText($privacy, 'switchline');
        $this->assertSeeText($privacy, 'switch-text');
        self::assertStringNotContainsString('gem-check', $privacy->body(), 'Privacy must not mix a second boolean idiom.');

        foreach (['/settings/privacy', '/settings/appearance', '/settings/preferences', '/settings/composing', '/settings/notifications'] as $path) {
            $body = $this->get($path)->body();
            self::assertStringContainsString('class="switch"', $body, $path . ' should use the design Switch.');
            self::assertStringNotContainsString('gem-check', $body, $path . ' should carry no gem checkbox.');
            self::assertStringNotContainsString('class="checkline"', $body, $path . ' should carry no third boolean idiom.');
        }
    }

    public function test_settings_pages_keep_one_main_landmark_and_real_section_headings(): void
    {
        $user = $this->makeUser(['username' => 'landmark_scribe']);
        $this->actingAs($user);

        foreach ([
            '/settings/account',
            '/settings/privacy',
            '/settings/security',
            '/settings/appearance',
            '/settings/preferences',
            '/settings/composing',
            '/settings/notifications',
            '/settings/connections',
            '/settings/sessions',
            '/settings/blocks',
            '/settings/boards',
            '/drafts',
        ] as $path) {
            $res = $this->get($path);
            $this->assertStatus(200, $res);
            self::assertSame(1, substr_count($res->body(), '<main '), $path . ' should render only the layout main landmark.');
        }

        $security = $this->get('/settings/security')->body();
        self::assertStringContainsString('<h2 class="scribe-panel-head">Password</h2>', $security);
        self::assertStringContainsString('<h2 class="scribe-panel-head">Two-factor authentication</h2>', $security);

        $notifications = $this->get('/settings/notifications')->body();
        self::assertStringContainsString('<h2 class="scribe-panel-head">Daily digest</h2>', $notifications);

        // Slice 16 closes the gap between this test's name and its body. Four
        // panes still emitted `<span class="scribe-panel-head">`, so their
        // panels sat outside the heading outline — the same conversion Slice 15
        // made on /settings/account, and the direction C-17 permits (never the
        // reverse). Each pane's head is the design's own eyebrow string.
        foreach ([
            '/settings/privacy' => 'Who can see you',
            '/settings/appearance' => 'Theme',
            '/settings/preferences' => 'Pagination',
            '/settings/composing' => 'Composing',
            '/settings/connections' => 'Connected accounts',
            '/settings/sessions' => 'Active sessions &amp; devices',
            '/settings/blocks' => 'Blocked members',
        ] as $path => $head) {
            $body = $this->get($path)->body();
            // Where the panel is the whole page, a phone only reads its title out: the page is already called that (ADR 0077).
            self::assertMatchesRegularExpression('#<h2 class="scribe-panel-head(?: wide-word)?">' . preg_quote($head, '#') . '</h2>#', $body, $path . ' should title its panel with a real heading.');
            self::assertStringNotContainsString('<span class="scribe-panel-head">', $body, $path . ' should not demote a panel head to a span.');
        }

        // The second and third sections inside a single panel are h3, so the
        // outline never skips a level (design :290, :343, :349).
        self::assertStringContainsString('<h3 class="account-subhead">Density</h3>', $this->get('/settings/appearance')->body());
        self::assertStringContainsString('<h3 class="account-subhead">What appears in a thread</h3>', $this->get('/settings/preferences')->body());
    }

    public function test_board_preference_toggles_keep_link_button_active_state(): void
    {
        $user = $this->makeUser(['username' => 'board_toggler']);
        $board = $this->makeBoard($this->makeCategory(), ['name' => 'Toggled Board', 'slug' => 'toggled-board']);
        $this->actingAs($user);

        $this->assertRedirect($this->post('/settings/boards/toggle', [
            'board_id' => (int) $board['id'],
            'pref' => 'favorite',
        ]));
        $this->assertRedirect($this->post('/settings/boards/toggle', [
            'board_id' => (int) $board['id'],
            'pref' => 'mute',
        ]));

        $body = $this->get('/settings/boards')->body();
        self::assertStringNotContainsString('toggle-link', $body);
        self::assertStringContainsString('class="linkbtn btn-on"', $body);
        self::assertStringContainsString('Favorited', $body);
        self::assertStringContainsString('Muted', $body);
    }

    public function test_tag_index_counts_match_each_viewers_visible_topics(): void
    {
        (new SettingRepository($this->db))->set('features', ['tags' => true]);
        $author = $this->makeUser(['username' => 'tag_counter']);
        $member = $this->makeUser(['username' => 'tag_member']);
        $admin = $this->makeAdmin(['username' => 'tag_admin']);
        $tagRepo = new TagRepository($this->db);
        $tagId = $tagRepo->create('counted-tag', 'Counted Tag', 'A counted public tag.', (int) $author['id']);

        $categoryId = $this->makeCategory('Tagged spaces');
        $publicBoard = $this->makeBoard($categoryId, ['name' => 'Public Tags', 'slug' => 'public-tags']);
        $privateBoard = $this->makeBoard($categoryId, ['name' => 'Private Tags', 'slug' => 'private-tags', 'visibility' => 'private']);
        $hiddenBoard = $this->makeBoard($categoryId, ['name' => 'Hidden Tags', 'slug' => 'hidden-tags', 'visibility' => 'hidden']);
        $boardMembers = new BoardMemberRepository($this->db);
        $boardMembers->add((int) $privateBoard['id'], (int) $author['id'], (int) $admin['id']);
        $boardMembers->add((int) $privateBoard['id'], (int) $member['id'], (int) $admin['id']);

        $publicThread = $this->makeThread($publicBoard, $author, 'Public tagged topic', 'Visible to everyone.');
        $privateThread = $this->makeThread($privateBoard, $author, 'Private tagged topic', 'Visible only to members.');
        $hiddenThread = $this->makeThread($hiddenBoard, $author, 'Hidden tagged topic', 'Readable by direct link.');

        $tagRepo->setForThread((int) $publicThread['thread_id'], [$tagId], (int) $author['id']);
        $tagRepo->setForThread((int) $privateThread['thread_id'], [$tagId], (int) $author['id']);
        $tagRepo->setForThread((int) $hiddenThread['thread_id'], [$tagId], (int) $author['id']);

        $guestIndex = $this->get('/tags')->body();
        self::assertStringContainsString('Counted Tag', $guestIndex);
        self::assertStringContainsString('<span class="tag-count">1<span class="tag-count-unit"> topic</span></span>', $guestIndex);
        self::assertStringNotContainsString('<span class="tag-count">1<span class="tag-count-unit"> topics</span></span>', $guestIndex);

        $guestDetail = $this->get('/tags/counted-tag')->body();
        self::assertStringContainsString('Public tagged topic', $guestDetail);
        self::assertStringNotContainsString('Private tagged topic', $guestDetail);
        self::assertStringNotContainsString('Hidden tagged topic', $guestDetail);

        $this->actingAs($member);
        $memberIndex = $this->get('/tags')->body();
        self::assertStringContainsString('<span class="tag-count">2<span class="tag-count-unit"> topics</span></span>', $memberIndex);

        $memberDetail = $this->get('/tags/counted-tag')->body();
        self::assertStringContainsString('Public tagged topic', $memberDetail);
        self::assertStringContainsString('Private tagged topic', $memberDetail);
        self::assertStringNotContainsString('Hidden tagged topic', $memberDetail);

        $this->actingAs($admin);
        $adminIndex = $this->get('/tags')->body();
        self::assertStringContainsString('<span class="tag-count">2<span class="tag-count-unit"> topics</span></span>', $adminIndex);

        $adminDetail = $this->get('/tags/counted-tag')->body();
        self::assertStringContainsString('Public tagged topic', $adminDetail);
        self::assertStringContainsString('Private tagged topic', $adminDetail);
        self::assertStringNotContainsString('Hidden tagged topic', $adminDetail);
    }

    /**
     * Slice 17 -- Boards, Drafts and Account lifecycle. The three panes join the
     * register slices 4, 15 and 16 certified: one `.scribe-panel` per section,
     * a real `<h2 class="scribe-panel-head">` per section, and -- on /drafts --
     * the pane's own row vocabulary rather than the moderation queue's
     * `.report-*`, which templates/mod/reports.php owns.
     */
    public function test_slice17_account_panes_carry_the_console_register(): void
    {
        $this->makeAdmin();
        $user = $this->makeUser(['username' => 'slice17_scribe']);
        $this->actingAs($user);

        foreach ([
            '/settings/boards' => 'Organize your boards',
            '/drafts' => 'Drafts',
            '/settings/account/lifecycle' => 'Export account data',
        ] as $path => $head) {
            $res = $this->get($path);
            $this->assertStatus(200, $res);
            $body = $res->body();
            self::assertStringContainsString('scribe-panel', $body, $path . ' should sit on the console panel.');
            // Where the panel is the whole page, a phone only reads its title out: the page is already called that (ADR 0077).
            self::assertMatchesRegularExpression('#<h2 class="scribe-panel-head(?: wide-word)?">' . preg_quote($head, '#') . '</h2>#', $body, $path . ' should title its panel with a real heading.');
            self::assertStringNotContainsString('<span class="scribe-panel-head">', $body, $path . ' should not demote a panel head to a span.');
            self::assertSame(1, substr_count($body, '<main '), $path . ' should render only the layout main landmark.');
        }

        // The drafts pane keeps the hooks composer.js reads for the
        // browser-local list, and no longer borrows the reports vocabulary.
        $drafts = $this->get('/drafts')->body();
        self::assertStringContainsString('data-drafts-list', $drafts);
        self::assertStringContainsString('data-local-drafts-list', $drafts);
        self::assertStringNotContainsString('report-row', $drafts);
        self::assertStringNotContainsString('report-excerpt', $drafts);

        // Lifecycle marks its destructive section, and both re-auth fields carry
        // their own scoped error ids.
        $lifecycle = $this->get('/settings/account/lifecycle')->body();
        self::assertStringContainsString('scribe-panel danger-zone', $lifecycle);
        self::assertStringContainsString('Delete account', $lifecycle);

        // The invented folder name the ledger flagged is gone (fiction table 3.2).
        $boards = $this->get('/settings/boards')->body();
        self::assertStringNotContainsString('Vilya', $boards);
    }

    /**
     * Slice 16 unified every boolean on the design system's Switch, which left
     * the lapidary toggle register in app.css with zero template consumers —
     * ADR 0024's closeout recorded that as C-50 and deferred deleting it. This
     * assertion used to require those selectors to be PRESENT, which pinned dead
     * CSS in place. ADR 0033 deletes the register from the application
     * stylesheet, so the check inverts: the application must not carry a boolean
     * idiom nothing renders, and must not reintroduce the gem glyph's polygon.
     *
     * The design system keeps its own copy — `.gem-*` is still a documented
     * component there with a gallery card — so this is scoped to app.css only.
     */
    public function test_the_orphaned_lapidary_toggle_register_is_gone_from_the_application_css(): void
    {
        $css = file_get_contents(__DIR__ . '/../../../public/assets/app.css');
        self::assertIsString($css);

        // Every check below reads declarations, not prose: the comment that
        // records this removal necessarily names the selectors it removed.
        $declarations = preg_replace('#/\*.*?\*/#s', '', $css);
        self::assertIsString($declarations);

        foreach (['.gem-field', '.gem-check', '.toggle-stack', '.gem-leaf', '.gem-gold', '.gem-river', '.gem-sub'] as $selector) {
            self::assertStringNotContainsString(
                $selector,
                $declarations,
                $selector . ' has no template consumer; it must not return to app.css.',
            );
        }

        // The gem glyph was the last clip-path polygon in the application
        // stylesheet, and the diamond bullets the last rotated squares.
        // ADR 0033: a corner is a radius, and ornament is not a polygon.
        self::assertStringNotContainsString('clip-path: polygon', $declarations);
        self::assertStringNotContainsString('rotate(45deg)', $declarations);
    }

    public function test_reading_surfaces_keep_the_reading_shell_while_search_owns_its_top_level_surface(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['name' => 'Audit trails', 'slug' => 'audit-trails']);
        $user = $this->makeUser(['username' => 'reader']);
        $this->makeThread($board, $user, 'Who changed what', 'The diff is small; the audit trail must be whole.');
        $this->actingAs($user);

        foreach (['/', '/c/audit-trails', '/feed'] as $path) {
            $res = $this->get($path);
            $this->assertStatus(200, $res);
            $this->assertSeeText($res, 'read-main');
            $this->assertSeeText($res, 'read-pad');
        }

        $search = $this->get('/search', ['q' => 'audit']);
        $this->assertStatus(200, $search);
        self::assertStringNotContainsString('class="read-main', $search->body());
        self::assertStringContainsString('class="search-surface"', $search->body());
        $this->assertSeeText($search, 'search-form');
    }

    public function test_messages_index_renders_the_private_counsel_reading_room(): void
    {
        $sender = $this->makeUser(['username' => 'imladris_dm_sender', 'display_name' => 'Imladris Sender']);
        $recipient = $this->makeUser(['username' => 'imladris_dm_recipient', 'display_name' => 'Imladris Recipient']);
        $this->makeThread($this->makeBoard($this->makeCategory()), $sender, 'Introductions', 'I can now write private counsel.');

        $this->actingAs($sender);
        $this->assertRedirect($this->post('/messages', [
            'to' => $recipient['username'],
            'body' => 'Private counsel opens here.',
        ]));

        $res = $this->get('/messages');

        $this->assertStatus(200, $res);
        $this->assertSeeText($res, 'dm-shell');
        $this->assertSeeText($res, 'dm-listpane');
        $this->assertSeeText($res, 'dm-listpane-head');
        $this->assertSeeText($res, 'Private counsel');
        $this->assertSeeText($res, 'dm-row');
    }

    public function test_message_thread_renders_grouped_letters_and_report_form(): void
    {
        $sender = $this->makeUser(['username' => 'letter_sender', 'display_name' => 'Letter Sender']);
        $recipient = $this->makeUser(['username' => 'letter_recipient', 'display_name' => 'Letter Recipient']);
        $this->makeThread($this->makeBoard($this->makeCategory()), $sender, 'Letters', 'I can now start conversations.');

        $this->actingAs($sender);
        $this->assertRedirect($this->post('/messages', [
            'to' => $recipient['username'],
            'body' => 'First private counsel.',
        ]));
        $conversationId = (int) $this->db->fetchValue('SELECT id FROM conversations ORDER BY id DESC LIMIT 1');

        $this->actingAs($recipient);
        $this->assertRedirect($this->post('/messages/' . $conversationId, ['body' => 'An open-letter reply.']));

        $this->actingAs($sender);
        $res = $this->get('/messages/' . $conversationId);

        $this->assertStatus(200, $res);
        $this->assertSeeText($res, 'dm-shell reading');
        $this->assertSeeText($res, 'dm-threadpane');
        $this->assertSeeText($res, 'dm-thread-head');
        $this->assertSeeText($res, 'dm-scroll');
        // Reimagine: messages are de-boxed into grouped "letters" (one author line
        // per run), not the old bordered .dm-bubble cards.
        $this->assertSeeText($res, 'dm-scroll-inner');
        $this->assertSeeText($res, 'dm-day-begin');
        $this->assertSeeText($res, 'Only those named here can read it.');
        $this->assertSeeText($res, 'dm-group');
        $this->assertSeeText($res, 'dm-body');
        $this->assertDontSeeText($res, 'dm-bubble');
        // Mine wears the one ceremonial gold plate; both message bodies render.
        $this->assertSeeText($res, 'class="dm-group mine"');
        $this->assertSeeText($res, 'First private counsel.');
        $this->assertSeeText($res, 'An open-letter reply.');
        // The per-message report is a hover-revealed ··· that still opens the
        // report form with no JavaScript (native <details>).
        $this->assertSeeText($res, 'dm-line-menu');
        $this->assertSeeText($res, 'dm-report-form');
    }

    public function test_moderation_reports_render_the_wardens_table(): void
    {
        $admin = $this->makeAdmin(['username' => 'warden_admin']);
        $reporter = $this->makeUser(['username' => 'warden_reporter']);
        $reported = $this->makeUser(['username' => 'warden_reported']);
        $this->makeThread($this->makeBoard($this->makeCategory()), $reporter, 'Reporter introduction', 'I can now start conversations.');

        $this->actingAs($reporter);
        $this->assertRedirect($this->post('/messages', [
            'to' => $reported['username'],
            'body' => 'Opening counsel.',
        ]));
        $conversationId = (int) $this->db->fetchValue('SELECT id FROM conversations ORDER BY id DESC LIMIT 1');

        $this->actingAs($reported);
        $this->assertRedirect($this->post('/messages/' . $conversationId, ['body' => 'wardens-table-report-marker']));
        $messageId = (int) $this->db->fetchValue(
            'SELECT id FROM dm_messages WHERE conversation_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1',
            [$conversationId, (int) $reported['id']],
        );

        $this->actingAs($reporter);
        $this->assertRedirect($this->post('/dm/' . $messageId . '/report', [
            'reason_code' => 'harassment',
            'reason' => 'Please review this.',
        ]));

        $this->actingAs($admin);
        $res = $this->get('/mod/reports');

        $this->assertStatus(200, $res);
        // Slice 18: the moderation queues moved onto the shared operator console
        // chrome, which ADR 0024 decision 2 makes the eleventh area. The three
        // classes this used to name (`mod-head`, `mod-subnav`, `mod-pane`) were
        // this surface's own chrome and are deliberately gone, together with the
        // `Warden's table` eyebrow they carried.
        $this->assertSeeText($res, 'admin-tier');
        $this->assertSeeText($res, 'admin-tabs');
        $this->assertSeeText($res, 'admin-pane');
        self::assertStringNotContainsString("Warden's table", $res->body());
        self::assertStringNotContainsString('mod-subnav', $res->body());
        $this->assertSeeText($res, 'report-row is-urgent');
        $this->assertSeeText($res, 'wardens-table-report-marker');
    }

    /** Both responsive menus must resolve the same server-owned navigation. */
    public function test_operator_responsive_area_menus_share_flag_gates_and_non_link_current_state(): void
    {
        $admin = $this->makeAdmin();
        (new \App\Repository\SettingRepository($this->db))->set('features', [
            'api_tokens' => false, 'webhooks' => false, 'provider_registry' => false,
        ]);
        $this->actingAs($admin);
        $response = $this->get('/admin/settings');
        $this->assertStatus(200, $response);
        $html = $response->body();

        self::assertStringContainsString('<details class="admin-area-menu">', $html);
        self::assertStringContainsString('<summary data-admin-current-area><span>Admin areas</span><strong>Settings</strong>', $html);
        foreach (['admin-tier-item', 'admin-area-item'] as $class) {
            self::assertMatchesRegularExpression('#<span class="' . $class . ' is-active" aria-current="page"><svg class="icon icon-settings label-mark"[^>]*>.*?</svg>\s*Settings</span>#', $html);
            self::assertMatchesRegularExpression('#<span class="' . $class . ' is-disabled" aria-disabled="true" data-destination="/admin/api-tokens">#', $html);
        }
        foreach (['/admin/api-tokens', '/admin/webhooks', '/admin/providers'] as $disabled) {
            self::assertStringNotContainsString('href="' . $disabled . '"', $html);
        }
        self::assertSame(1, preg_match('#<nav class="admin-tier".*?</nav>#s', $html, $desktop));
        self::assertSame(1, preg_match('#<nav class="admin-mobile-areas".*?</nav>#s', $html, $mobile));
        preg_match_all('#<a class="admin-tier-item" href="([^"]+)"#', $desktop[0], $desktopLinks);
        preg_match_all('#<a class="admin-area-item" href="([^"]+)"#', $mobile[0], $mobileLinks);
        self::assertSame($desktopLinks[1], $mobileLinks[1]);
    }

    /** ADMIN §9.4: a board moderator keeps only the area they can open. */
    public function test_moderator_sees_only_the_moderation_area_on_a_queue(): void
    {
        // Board authority comes from board_moderators, not users.role: a bare
        // 'moderator' role reaches nothing, so assign the board explicitly.
        $board = $this->makeBoard($this->makeCategory('Warden Scope'), ['name' => 'Warden Scope']);
        $mod = $this->makeUser(['username' => 'queue_warden']);
        (new \App\Repository\BoardModeratorRepository($this->db))->assign((int) $board['id'], (int) $mod['id']);
        $this->actingAs($mod);

        $res = $this->get('/mod/reports');
        $this->assertStatus(200, $res);
        $body = $res->body();
        self::assertStringContainsString('admin-tier', $body);
        self::assertSame(1, preg_match('#<nav class="admin-mobile-areas".*?</nav>#s', $body, $mobile));
        self::assertSame(1, substr_count($mobile[0], 'admin-area-item'));
        self::assertMatchesRegularExpression('#aria-current="page"><svg class="icon icon-shield label-mark"[^>]*>.*?</svg>\s*Moderation</span>#', $mobile[0]);
        // Pin the area label itself, not the substring: aria-label="Moderation
        // sections" satisfied a bare 'Moderation' unconditionally, so this
        // assertion used to hold even with the tier empty. The label follows its
        // mark (ADR 0072, release 4); a bare '>Moderation</span>' would now match
        // only the bar's Moderation badge.
        self::assertMatchesRegularExpression('#<span class="admin-tier-item is-active" aria-current="page"><svg class="icon icon-shield label-mark"[^>]*>.*?</svg>\s*Moderation</span>#', $body, 'the moderation area is the one area offered');
        // No admin-only destination is offered -- neither as an AREA on the rail
        // nor as a TAB inside the one area the moderator keeps. /admin/moderation
        // is the tab case: it sits in the Moderation area but is behind
        // requireAdmin(), so it must be filtered out rather than rendered and denied.
        foreach (['/admin/structure', '/admin/users', '/admin/settings', '/admin/branding', '/admin/moderation'] as $adminOnly) {
            self::assertStringNotContainsString('href="' . $adminOnly . '"', $body, $adminOnly . ' must not appear in a moderator tier.');
        }
        self::assertStringNotContainsString('Anti-abuse', $body, 'the admin-only tab is dropped, not rendered disabled');
        // The mode chip names the mode they are actually in.
        self::assertStringNotContainsString('Admin mode', $body, 'a board moderator is not in admin mode');
        // The queue still titles itself from the area, and no leaf emits an h1.
        self::assertSame(1, substr_count($body, '<h1'), 'the area owns the single h1');
    }

    /**
     * The other side of the filter: an admin keeps every tab, so the fix above
     * cannot have hidden the Anti-abuse console from the role that owns it.
     */
    public function test_admin_still_sees_the_anti_abuse_tab_on_a_moderation_queue(): void
    {
        $this->actingAs($this->makeAdmin());

        $res = $this->get('/mod/reports');
        $this->assertStatus(200, $res);
        $body = $res->body();
        self::assertStringContainsString('href="/admin/moderation"', $body, 'an admin keeps the anti-abuse tab');
        self::assertStringContainsString('Anti-abuse', $body);
        self::assertStringContainsString('Admin mode', $body);
    }

    public function test_topic_workflow_renders_topic_tools_controls(): void
    {
        (new SettingRepository($this->db))->set('features', ['topic_workflow' => true]);
        $admin = $this->makeAdmin(['username' => 'warden_bar_admin']);
        $author = $this->makeUser(['username' => 'warden_bar_author']);
        $board = $this->makeBoard($this->makeCategory('Warden Bar'), ['name' => 'Warden Bar']);
        $thread = $this->makeThread($board, $author, 'Reading attention as a map', 'Opening body.');

        $this->actingAs($admin);
        $res = $this->get('/t/' . (int) $thread['thread_id'] . '-' . $thread['slug']);

        $this->assertStatus(200, $res);
        $this->assertSeeText($res, 'data-topic-tools');
        $this->assertSeeText($res, 'data-topic-tools-section="standing"');
        $this->assertSeeText($res, 'action="/t/' . (int) $thread['thread_id'] . '/status"');
        $this->assertSeeText($res, 'action="/t/' . (int) $thread['thread_id'] . '/snooze"');
        $this->assertDontSeeText($res, 'class="workflow-bar');
    }

    public function test_split_merge_flag_renders_topic_restructuring_surface(): void
    {
        (new SettingRepository($this->db))->set('features', ['split_merge' => true]);
        $admin = $this->makeAdmin(['username' => 'split_surface_admin']);
        $author = $this->makeUser(['username' => 'split_surface_author']);
        $board = $this->makeBoard($this->makeCategory('Split Surface'), ['name' => 'Split Surface']);
        $thread = $this->makeThread($board, $author, 'Split this topic', 'Opening body.');
        $this->actingAs($author);
        $this->post('/t/' . (int) $thread['thread_id'] . '/reply', ['body' => 'Reply that can be moved.']);

        $this->actingAs($admin);
        $res = $this->get('/t/' . (int) $thread['thread_id'] . '-' . $thread['slug']);

        $this->assertStatus(200, $res);
        $this->assertSeeText($res, 'data-thread-restructure');
        $this->assertSeeText($res, 'data-thread-restructure-close');
        $this->assertSeeText($res, 'data-topic-tools-section="management"');
        $this->assertSeeText($res, 'post_ids[]');
        $this->assertSeeText($res, 'action="/mod/t/' . (int) $thread['thread_id'] . '/split"');
        $this->assertSeeText($res, 'action="/mod/t/' . (int) $thread['thread_id'] . '/merge"');
    }

    public function test_single_author_thread_has_no_participant_stack(): void
    {
        $opener = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $opener, 'One voice', 'Opening.');

        $res = $this->get('/t/' . (int) $thread['thread_id'] . '-' . $thread['slug']);
        $this->assertStatus(200, $res);
        $this->assertDontSeeText($res, 'thread-participants');   // a single participant gets no stack
    }

    public function test_consecutive_same_author_posts_are_grouped(): void
    {
        $opener = $this->makeUser();
        $replier = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $opener, 'Grouped', 'Opening.');
        $tid = (int) $thread['thread_id'];

        $this->actingAs($replier);
        $this->post('/t/' . $tid . '/reply', ['body' => 'First reply.']);
        $this->post('/t/' . $tid . '/reply', ['body' => 'Immediate follow-up by the same author.']);

        $res = $this->get('/t/' . $tid . '-' . $thread['slug']);
        $this->assertStatus(200, $res);
        $this->assertSeeText($res, 'post-grouped');   // the second consecutive reply drops its repeated header
    }

    public function test_accepted_answer_renders_the_plate_caption(): void
    {
        $opener = $this->makeUser();
        $replier = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $opener, 'Solve me', 'Opening question.');
        $tid = (int) $thread['thread_id'];

        $this->actingAs($replier);
        $this->post('/t/' . $tid . '/reply', ['body' => 'Here is the answer.']);
        $reply = $this->db->fetch(
            'SELECT id FROM posts WHERE thread_id = ? AND is_op = 0 ORDER BY id DESC LIMIT 1',
            [$tid],
        );
        $this->assertNotNull($reply, 'Expected the reply submission to create a reply before accepting it.');

        $this->actingAs($opener);   // the OP accepts the reply
        $this->post('/posts/' . (int) $reply['id'] . '/accept');

        $res = $this->get('/t/' . $tid . '-' . $thread['slug']);
        $this->assertStatus(200, $res);
        $this->assertSeeText($res, 'Marked as the answer');
        $this->assertSeeText($res, 'accepted-flag');
    }

    public function test_quiet_thread_header_and_topic_tools_keep_member_controls_once(): void
    {
        $opener = $this->makeUser();
        $reader = $this->makeUser();
        $assignee = $this->makeUser(['username' => 'thread_tender']);
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $opener, 'Actions', 'Opening.');
        (new \App\Repository\ThreadAssignmentRepository($this->db))->assign(
            (int) $thread['thread_id'],
            (int) $assignee['id'],
            (int) $opener['id'],
        );
        (new \App\Repository\ThreadUserRepository($this->db))->setSnooze(
            (int) $reader['id'],
            (int) $thread['thread_id'],
            '2030-01-02 03:04:05',
        );

        $this->actingAs($reader);
        $res = $this->get('/t/' . (int) $thread['thread_id'] . '-' . $thread['slug']);
        $this->assertStatus(200, $res);
        $this->assertSeeText($res, 'thread-facts');
        self::assertSame(1, preg_match('/<p class="thread-byline">(?<byline>.*?)<\/p>/s', $res->body(), $match));
        // The snooze is the reader's own, like the reply count beside it, so it
        // rides in the byline's tail exactly as the design's `bylineTail` does
        // (ThreadView.dc.html:1568). The assignment does not: it is not the
        // reader's, and the header is the reader's line — it is stated where it
        // is changed, on the drawer's Topic management summary. Before ADR 0030
        // both lived in a third group on the same nowrap row, and with five
        // items competing the byline gave up all of its width to an ellipsis.
        self::assertStringNotContainsString('Tended by', $match['byline']);
        self::assertStringContainsString('Until Jan 2, 2030', $match['byline']);
        self::assertStringNotContainsString('class="thread-operational-facts"', $res->body());
        self::assertStringContainsString('@thread_tender', $res->body());
        $this->assertSeeText($res, 'star-btn');
        // The watch has one home, the head's Watch control (thread-view audit
        // U1); the drawer no longer repeats it.
        self::assertSame(1, substr_count($res->body(), ' data-thread-watch'));
        self::assertStringNotContainsString('data-topic-tools-section="watch"', $res->body());
        // Three one-click frequency forms and one explicit channel editor.
        self::assertSame(3, substr_count($res->body(), 'name="intent" value="frequency"'));
        self::assertSame(4, substr_count($res->body(), 'action="/t/' . (int) $thread['thread_id'] . '/subscribe"'));
        self::assertSame(1, substr_count($res->body(), 'Edit delivery channels'));
        self::assertStringContainsString('class="watch-segmented"', $res->body());
    }

    public function test_profile_tabs_render_and_posts_tab_lists_activity(): void
    {
        $user = $this->makeUser(['username' => 'tabbed', 'display_name' => 'Tabbed User']);
        $board = $this->makeBoard($this->makeCategory());
        $this->makeThread($board, $user, 'Tabbed topic', 'Body of the tabbed topic.');

        $overview = $this->get('/u/tabbed');
        $this->assertStatus(200, $overview);
        $this->assertSeeText($overview, 'profile-tabs');
        // Default view: the Overview tab is the active one, Posts is not. Each
        // tab's label follows its mark (ADR 0072).
        $tab = static fn (string $href, string $label): string => '#aria-current="page" href="' . preg_quote($href, '#') . '">(?:<svg\b[^>]*>.*?</svg>\s*)?' . $label . '</a>#s';
        self::assertMatchesRegularExpression($tab('/u/tabbed', 'Overview'), $overview->body());
        self::assertDoesNotMatchRegularExpression($tab('/u/tabbed?tab=posts', 'Posts'), $overview->body());

        // ?tab=posts switches the active tab (proves the param is honoured, not ignored)…
        $posts = $this->get('/u/tabbed', ['tab' => 'posts']);
        $this->assertStatus(200, $posts);
        self::assertMatchesRegularExpression($tab('/u/tabbed?tab=posts', 'Posts'), $posts->body());
        self::assertDoesNotMatchRegularExpression($tab('/u/tabbed', 'Overview'), $posts->body());
        // …and the Posts tab lists the user's activity.
        $this->assertSeeText($posts, 'Tabbed topic');
    }

    /**
     * ADR 0032: the topbar and the rail are the design system's ForumNav and
     * BoardRail, rendered in their own class vocabulary and styled by the layer;
     * app.css restates none of the retired transfer chrome. Since ADR 0057 the
     * component layer is the generated Forum base (the Imladris build is retired).
     */
    public function test_member_chrome_wears_the_design_systems_vocabulary_and_app_css_restates_none_of_it(): void
    {
        $root = dirname(__DIR__, 3);
        $runtime = (string) file_get_contents($root . '/public/assets/forum-base.css');
        $application = (string) file_get_contents($root . '/public/assets/app.css');

        foreach (['.forum-bar {', '.forum-bar-surface {', '.forum-bar-search {', '.forum-bar-railtoggle {', '.board-rail {', '.board-rail-item {'] as $rule) {
            self::assertStringContainsString($rule, $runtime, 'Generated runtime missing ' . $rule);
        }
        foreach (['.topbar-primary', '.topbar-search-entry', '.topbar-inner', '.nav-boards', '.nav-cat', '.sidebar {', '.sidebar-home', '.presence-list a {'] as $retired) {
            self::assertStringNotContainsString($retired, $application, $retired . ' was retired with the transfer chrome (ADR 0032)');
        }
        // Decision 1: the current pill and the current rail board keep their
        // href, so the layer must not give them the inert cursor the components
        // drew while they rendered the active entry without one.
        foreach (['.forum-bar-surface.is-active', '.board-rail-item.is-active'] as $current) {
            self::assertSame(
                1,
                preg_match('/' . preg_quote($current, '/') . '\s*\{(?<declarations>[^}]*)\}/', $runtime, $match),
                $current . ' is missing from the generated runtime.',
            );
            self::assertStringNotContainsString('cursor', $match['declarations'], $current . ' must keep the link cursor.');
        }

        $this->actingAs($this->makeUser(['username' => 'chrome_reader']));
        $html = $this->get('/')->body();
        self::assertStringContainsString('<header class="forum-bar">', $html);
        self::assertStringContainsString('<nav class="forum-bar-surfaces" aria-label="Primary">', $html);
        self::assertStringContainsString('class="forum-bar-search" href="/search"', $html);
        self::assertStringContainsString('<summary class="forum-bar-user"', $html);
        self::assertStringContainsString('<nav class="board-rail" id="sidebar-nav" data-sidebar aria-label="Boards"', $html);
        self::assertStringContainsString('<div class="board-rail-people">', $html);
    }

    public function test_member_surface_presentation_is_semantic_source_owned_and_runtime_complete(): void
    {
        $root = dirname(__DIR__, 3);
        $source = (string) file_get_contents($root . '/docs/design-system/imladris/components.css');
        // The archived Imladris source still bounds the reviewed closure; the
        // active component runtime is the generated Forum base (ADR 0057).
        $runtime = (string) file_get_contents($root . '/public/assets/forum-base.css');
        $spacing = (string) file_get_contents($root . '/docs/design-system/imladris/tokens/spacing.css');
        $application = (string) file_get_contents($root . '/public/assets/app.css');

        self::assertMatchesRegularExpression('/--topbar-h\s*:\s*62px/', $spacing);
        self::assertMatchesRegularExpression('/--sidebar-w\s*:\s*272px/', $spacing);
        self::assertSame(
            1,
            preg_match(
                '#/\* ══ Member surfaces — production transfer \(2026-08-27\) ══ \*/(?<css>.*?)/\* ══ End member surfaces production transfer ══ \*/#s',
                $source,
                $match,
            ),
            'The reviewed member-surface closure must have one bounded Imladris source section.',
        );

        $memberCss = $match['css'];
        foreach ([
            '.forum-directory__tabs',
            '.inbox-scope-menu',
            '.search-query-well',
            '@media (min-width: 1280px)',
            '@media (prefers-reduced-motion: reduce)',
            'box-shadow: 0 0 0 3px var(--focus-ring)',
        ] as $contract) {
            self::assertStringContainsString($contract, $memberCss, $contract);
            self::assertStringContainsString($contract, $runtime, 'Generated runtime missing ' . $contract);
        }
        self::assertDoesNotMatchRegularExpression('/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i', $memberCss);
        self::assertStringContainsString(
            '/* Generated compatibility bridge: member-surfaces-production */',
            $application,
        );
        // Since the Imladris build was retired (ADR 0057) the bridge is
        // maintained in app.css. It must still equal the archived closure once
        // ADR 0057's two mechanical rewrites are reversed (metadata face and
        // text floor), apart from the deliberate edits listed here.
        $startMarker = '/* ══ Member surfaces — production transfer (2026-08-27) ══ */';
        $bridgeStart = strpos($application, $startMarker);
        $bridgeEnd = strpos($application, '/* ══ End member surfaces production transfer ══ */');
        self::assertIsInt($bridgeStart);
        self::assertIsInt($bridgeEnd);
        $bridge = substr($application, $bridgeStart + strlen($startMarker), $bridgeEnd - $bridgeStart - strlen($startMarker));
        self::assertStringNotContainsString('var(--font-mono)', $bridge);
        $reversed = str_replace('var(--font-meta)', 'var(--font-mono)', $bridge);
        $reversed = (string) preg_replace('/max\(var\(--text-floor\), ((?:[^()]|\([^()]*\))*)\)/', '$1', $reversed);
        $deliberate = [
            // ADR 0060: every icon is filled Fluent artwork and nothing strokes
            // one, so the overrides that undid `.chip svg`'s stroke for the
            // stars (ADR 0057 had already removed the eight-point star) and
            // the outline star's stroke are gone, as is the stroked
            // notification glyph rule.
            "/* `.chip svg` paints every mark as a stroked Lucide glyph, and CSS outranks the\n"
                . "   presentation attributes the filled brand stars carry — so the commend star\n"
                . "   inside a chip was drawn hollow, at a stroke width of 2 in a 0-100 viewBox. */\n"
                . ".badge .icon-commend-star,\n.chip .icon-commend-star,\n.badge .icon-eight-point-star,\n"
                . ".chip .icon-eight-point-star { fill: currentColor; stroke: none; }\n"
                . "/* The commend star is the one esteem glyph. In outline it is the unset state of\n"
                . "   a control that sets it, so a toggle's two states differ in shape as well as\n"
                . "   in ink: the two inks it moves between are close in lightness. */\n"
                . ".icon-commend-star.is-outline { fill: none; stroke: currentColor; stroke-width: 7; stroke-linejoin: round; }\n"
                => '',
            ".notification-icon svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }\n"
                => '',
            // ADR 0073: the queue and preview still scroll independently.
            'body[data-route="inbox"] .main { overflow: hidden; }'
                => "/* Let the page reach the Inbox's minimum height under tall headers (ADR 0073). */\n"
                . 'body[data-route="inbox"] .main { overflow: visible; }',
            // ADR 0078: the page's padding is a token, not 24px.
            "/* `.main > .read-main` carries `margin: -24px` to cancel `.main`'s own 24px\n"
                => "/* `.main > .read-main` has a negative margin that cancels `.main`'s own\n",
            "   negative margin uncompensated: it dragged the reading column 24px left and,\n"
                => "   negative margin uncompensated: it dragged the reading column to the left and,\n",
            // ADR 0072: a pill's mark is the pill's own type size (theme.css);
            // the Inbox title and its Pinned and Locked marks are one inline
            // item; the meta line keeps the count and the time together and
            // shows the author.
            ".thread-row-inbox .thread-row-chips .icon { width: 9px; height: 9px; }\n"
                => "/* The title and its Pinned and Locked marks are one item of the line, set as\n"
                . "   text, so the marks follow the title's last word (ADR 0072). A short line\n"
                . "   height here leaves the title's own leading in charge of its lines. A pill's\n"
                . "   mark is the pill's own type size (theme.css). */\n"
                . ".thread-row-inbox .thread-title-text { order: 1; flex: 0 1 auto; min-width: 0; line-height: 1.3; text-wrap: pretty; }\n"
                . ".thread-row-inbox .thread-title-text > .thread-title { display: inline; }\n"
                . "/* How much and when, kept on one line when the meta line wraps. The author\n"
                . "   is shown here; the design system hides the class outside list variants. */\n"
                . ".thread-row-inbox .thread-meta-activity { display: inline-flex; align-items: center; gap: var(--space-2); white-space: nowrap; }\n"
                . ".thread-row-inbox .thread-meta-author { display: inline; }\n",
            // ADR 0057: the empty-state mark is a muted inline Inbox icon.
            "   rendered in the SVG's own stroke. The design uses the quiet four-point star,\n"
                . "   filled, at 30px (ForumInbox.dc.html:236, 302) - already in the icon map as\n"
                . "   `eight-point-star`, and inline, so the colour lands. A 56px rule left over\n"
                . '   from the pre-Imladris inbox had also been sizing it. */'
                => "   rendered in the SVG's own stroke. The mark is now an inline icon at 30px,\n"
                . "   so the colour lands; the Forum theme draws it as a muted Inbox outline\n"
                . "   (ADR 0057). A 56px rule left over from an earlier inbox had also been\n"
                . '   sizing it. */',
        ];
        foreach (array_keys($deliberate) as $archived) {
            self::assertSame(1, substr_count($memberCss, $archived), 'The archived text for a deliberate edit moved.');
        }
        self::assertSame(trim(strtr($memberCss, $deliberate)), trim($reversed));
        self::assertDoesNotMatchRegularExpression('/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i', (string) preg_replace('#/\*.*?\*/#s', '', $bridge));
    }
}
