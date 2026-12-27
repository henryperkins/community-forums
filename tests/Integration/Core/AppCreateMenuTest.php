<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\ConversationRepository;
use App\Repository\SettingRepository;
use DOMDocument;
use DOMXPath;
use Tests\Support\TestCase;

final class AppCreateMenuTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->makeAdmin();
    }

    private function dom(string $html): DOMXPath
    {
        $document = new DOMDocument();
        @$document->loadHTML($html);
        return new DOMXPath($document);
    }

    public function test_members_can_create_from_every_member_surface_even_the_destinations_and_errors(): void
    {
        $member = $this->makeUser(['username' => 'creator']);
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'create-room']);
        $topic = $this->makeThread($board, $member);
        $this->actingAs($member);

        foreach (['/', '/c/create-room', '/tags', '/t/' . $topic['thread_id'] . '-' . $topic['slug'], '/inbox',
            '/messages', '/messages/new', '/compose', '/search', '/notifications',
            '/feed', '/u/creator', '/drafts', '/settings/account', '/missing-create-page'] as $path) {
            $response = $this->get($path);
            self::assertNotSame('', $response->body(), $path . ' status ' . $response->status());
            $dom = $this->dom($response->body());
            // Printed once, in the header (ADR 0077): a page's own row holds
            // its heading and tools, and a page without a heading has no row.
            self::assertCount(1, $dom->query('//*[@data-create-trigger]'), $path);
            self::assertCount(0, $dom->query('//*[@data-subheader]//*[@data-create-trigger]'), $path);
            foreach ($dom->query('//*[@data-subheader]') as $row) {
                self::assertNotSame('', trim((string) $row->textContent), $path . ' prints no empty row');
            }
            $expected = str_starts_with($path, '/c/') || str_starts_with($path, '/t/')
                ? '/compose?board=create-room&return=' . rawurlencode($path) : '/compose';
            $topicLinks = $dom->query('//header[@class="forum-bar"]//a[starts-with(@href,"/compose")]');
            $messageLinks = $dom->query('//header[@class="forum-bar"]//a[@href="/messages/new"]');
            self::assertCount(1, $topicLinks, $path);
            self::assertCount(1, $messageLinks, $path);
            self::assertSame($expected, $topicLinks->item(0)->getAttribute('href'), $path);
            self::assertSame($path === '/c/create-room' ? 'new-topic' : '', $topicLinks->item(0)->getAttribute('id'), $path);
            self::assertSame($path === '/compose' ? 'page' : '', $topicLinks->item(0)->getAttribute('aria-current'));
            self::assertSame($path === '/messages/new' ? 'page' : '', $messageLinks->item(0)->getAttribute('aria-current'));
        }
        self::assertCount(0, $dom->query('//*[@data-subheader]'), 'an error page has no heading row');
    }

    public function test_guests_get_only_leading_content_and_no_empty_band_or_create_control(): void
    {
        $board = $this->makeBoard($this->makeCategory());
        $topic = $this->makeThread($board, $this->makeUser());
        // A list has its name and its tools on one line for a visitor too. A board and a topic say in their own first line
        // where the reader is, so neither needs a trail above it (ADR 0078).
        foreach (['/' => 1, '/c/' . $board['slug'] => 0, '/t/' . $topic['thread_id'] . '-' . $topic['slug'] => 0, '/tags' => 1, '/search' => 1, '/missing-create-page' => 0] as $path => $rows) {
            $response = $this->get($path);
            self::assertNotSame('', $response->body(), $path . ' status ' . $response->status());
            $dom = $this->dom($response->body());
            self::assertSame($rows, $dom->query('//*[@data-subheader]')->length, $path);
            self::assertSame($rows, $dom->query('//*[@data-subheader]//h1')->length, $path . ' prints no line without its name');
            self::assertSame(0, $dom->query('//*[@data-create-menu] | //*[@data-create-trigger]')->length, $path);
        }
    }

    public function test_leading_navigation_moves_once_and_the_page_keeps_its_heading(): void
    {
        $member = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $topic = $this->makeThread($board, $member);
        $this->actingAs($member);
        $response = $this->get('/t/' . $topic['thread_id'] . '-' . $topic['slug']);
        $this->assertStatus(200, $response);
        $dom = $this->dom($response->body());
        self::assertSame(0, $dom->query('//*[@data-subheader] | //nav[@aria-label="Breadcrumb"]')->length);
        self::assertSame(1, $dom->query('//main//h1')->length);
        self::assertSame(1, $dom->query('//header//a[@class="page-back"][@href="/c/' . $board['slug'] . '"]')->length);

        $response = $this->get('/c/' . $board['slug']);
        $this->assertStatus(200, $response);
        $dom = $this->dom($response->body());
        self::assertSame(0, $dom->query('//*[@data-subheader] | //nav[@aria-label="Breadcrumb"]')->length);
        self::assertSame(1, $dom->query('//main//h1')->length);
        self::assertSame(1, $dom->query('//header[@data-board-identity]//h1')->length);

        $home = $this->get('/');
        $this->assertStatus(200, $home);
        $dom = $this->dom($home->body());
        self::assertSame(1, $dom->query('//*[@id="sidebar-nav"]//a[@data-menu-link="tags"]')->length);
        self::assertSame(0, $dom->query('//main//a[@data-menu-link] | //nav[@aria-label="Board index panes"]')->length);
        self::assertSame(0, $dom->query('//*[@data-directory-context]')->length);
        self::assertSame(1, $dom->query('//*[@data-subheader]//h1[normalize-space(.)="Community boards"]')->length);
        self::assertSame(1, $dom->query('//main//h1')->length);

        foreach (['tags' => 'Tags', 'connections' => 'Connections'] as $pane => $heading) {
            $response = $this->get('/', ['pane' => $pane]);
            $this->assertStatus(200, $response);
            $dom = $this->dom($response->body());
            self::assertSame(1, $dom->query('//main//h1')->length, $pane . ' retains one page heading.');
            self::assertSame(1, $dom->query('//*[@data-subheader]//h1[starts-with(normalize-space(.), "' . $heading . '")]')->length);
            self::assertSame(0, $dom->query('//*[contains(concat(" ", @class, " "), " directory-light-pane ")]//h1')->length);
            if ($pane === 'connections') {
                self::assertSame(1, $dom->query('//*[@data-subheader]//h1//a[@href="/u/' . $member['username'] . '"]')->length);
            }
        }

        $this->logoutClient();
        foreach (['boards', 'tags', 'connections', 'notices'] as $pane) {
            $response = $this->get('/', ['pane' => $pane]);
            $this->assertStatus(200, $response);
            $dom = $this->dom($response->body());
            self::assertSame(1, $dom->query('//*[@data-subheader]//h1')->length, $pane . ' has its name on its line.');
            self::assertSame(0, $dom->query('//*[@data-create-menu] | //*[@data-create-trigger]')->length, $pane . ' offers a visitor nothing to create.');
            self::assertSame(1, $dom->query('//main//h1')->length, $pane . ' keeps its content heading.');
        }
    }

    public function test_dm_rollback_leaves_a_direct_board_aware_topic_link(): void
    {
        (new SettingRepository($this->db))->set('features', ['dms' => false]);
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'topic-only']);
        $this->actingAs($this->makeUser());
        foreach (['/', '/c/topic-only', '/compose', '/messages', '/missing-create-page'] as $path) {
            $response = $this->get($path);
            self::assertNotSame('', $response->body(), $path . ' status ' . $response->status());
            $dom = $this->dom($response->body());
            self::assertCount(0, $dom->query('//*[@data-create-menu] | //*[@data-new-message]'), $path);
            $link = $dom->query('//a[@data-create-trigger]');
            self::assertCount(1, $link, $path);
            self::assertSame($path === '/c/topic-only' ? '/compose?board=topic-only&return=%2Fc%2Ftopic-only' : '/compose', $link->item(0)->getAttribute('href'));
            self::assertSame($path === '/c/topic-only' ? 'new-topic' : '', $link->item(0)->getAttribute('id'), $path);
        }
        self::assertGreaterThan(0, $board['id']);
    }

    public function test_the_single_new_topic_trigger_draws_comment_add_and_the_new_menu_add(): void
    {
        $this->makeBoard($this->makeCategory(), ['slug' => 'icon-board']);
        $this->actingAs($this->makeUser());

        // The New menu also starts messages, so it keeps Add (ADR 0060 §3).
        $menu = $this->dom($this->get('/')->body());
        $triggers = $menu->query('//summary[@data-create-trigger]');
        self::assertGreaterThan(0, $triggers->length);
        foreach ($triggers as $trigger) {
            self::assertCount(1, $menu->query('.//svg[contains(@class, "icon-plus")]', $trigger));
            self::assertCount(0, $menu->query('.//svg[contains(@class, "icon-new-topic")]', $trigger));
        }

        // With Messages off the control only starts a topic: Comment Add.
        (new SettingRepository($this->db))->set('features', ['dms' => false]);
        $single = $this->dom($this->get('/')->body());
        $links = $single->query('//a[@data-create-trigger]');
        self::assertGreaterThan(0, $links->length);
        foreach ($links as $link) {
            self::assertCount(1, $single->query('.//svg[contains(@class, "icon-new-topic")]', $link));
            self::assertCount(0, $single->query('.//svg[contains(@class, "icon-plus")]', $link));
        }
    }

    public function test_account_write_restrictions_leave_creation_available(): void
    {
        foreach (['active', 'suspended', 'banned'] as $status) {
            $member = $this->makeUser(['username' => 'create' . $status, 'status' => $status,
                'suspended_until' => $status === 'suspended' ? '2999-01-01 00:00:00' : null]);
            $this->actingAs($member);
            $dom = $this->dom($this->get('/missing-create-page')->body());
            self::assertCount(1, $dom->query('//header[@class="forum-bar"]//*[@data-create-trigger]'), $status);
            self::assertCount(1, $dom->query('//header[@class="forum-bar"]//a[@href="/messages/new"]'), $status);
        }
    }

    public function test_shared_message_panel_stays_outside_responsive_room_panes(): void
    {
        $member = $this->makeUser(['username' => 'dialogmember', 'display_name' => 'Dialog member']);
        $other = $this->makeUser();
        $conversationId = (new ConversationRepository($this->db))->findOrCreateBetween((int) $member['id'], (int) $other['id']);
        $this->actingAs($member);

        foreach ([true, false] as $groupsEnabled) {
            (new SettingRepository($this->db))->set('features', ['group_dms' => $groupsEnabled]);
            foreach (['/messages', '/messages/new', '/messages/' . $conversationId] as $path) {
                $response = $this->get($path);
                $this->assertStatus(200, $response);
                $dom = $this->dom($response->body());
                self::assertSame(1, $dom->query('//main[@id="main"]/*[@data-dm-compose]')->length, $path . ': hidden list/thread panes must not hide shared creation');
                self::assertSame(1, $dom->query('//*[@data-dm-compose]')->length, $path);
                self::assertSame(1, $dom->query('//*[@data-dm-compose][@hidden]')->length, $path . ': ordinary visits keep the dialog closed');
                self::assertSame(1, $dom->query('//*[@data-dm-compose]//form[@action="/messages"]//input[@name="origin"][@value="dialog"]')->length, $path);
                self::assertSame(1, $dom->query('//*[@id="dm-to-dm-new-dialog"]')->length, $path . ': recipient IDs stay distinct from the dedicated composer');
                self::assertSame($groupsEnabled ? 1 : 0, $dom->query('//*[@data-dm-compose]//input[@name="title"]')->length, $path);
                self::assertSame($groupsEnabled ? '1' : '0', $dom->query('//*[@data-dm-compose]//*[@data-dm-picker]')->item(0)->getAttribute('data-dm-allow-groups'), $path);
                self::assertStringContainsString('Dialog member', $dom->query('//*[@data-dm-compose]')->item(0)->textContent, $path . ': the dialog keeps the current identity');
            }
        }
    }

    public function test_dialog_errors_keep_the_form_visible_without_an_implicit_details_summary(): void
    {
        $this->actingAs($this->makeUser(['username' => 'dialogcreator']));
        $response = $this->post('/messages', ['origin' => 'dialog', 'to' => 'unknown_member', 'title' => 'Keep my group title', 'body' => 'Keep my typed letter']);
        $this->assertStatus(422, $response);
        $dom = $this->dom($response->body());
        self::assertSame(1, $dom->query('//main[@id="main"]/*[@data-dm-compose][not(@hidden)]')->length);
        self::assertSame(1, $dom->query('//*[@data-dm-compose][not(@hidden)]')->length);
        self::assertSame(0, $dom->query('//summary[contains(@class,"dm-new-btn")] | //details[not(summary)]')->length);
        self::assertSame('Keep my typed letter', $dom->query('//*[@data-dm-compose]//textarea[@name="body"]')->item(0)->textContent);
        self::assertSame('unknown_member', $dom->query('//*[@data-dm-compose]//input[@name="to"]')->item(0)->getAttribute('value'));
        self::assertSame('Keep my group title', $dom->query('//*[@data-dm-compose]//input[@name="title"]')->item(0)->getAttribute('value'));
        self::assertSame(2, $dom->query('//*[@data-dm-compose]//a[@data-close-compose][@href="/messages"]')->length);
    }
}
