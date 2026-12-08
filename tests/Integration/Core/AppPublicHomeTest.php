<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\SettingRepository;
use Tests\Support\TestCase;

final class AppPublicHomeTest extends TestCase
{
    private const SAVE = '/admin/settings/public-home';

    public function test_missing_or_unknown_settings_show_boards_to_guests_and_in_the_editor(): void
    {
        $admin = $this->makeAdmin();
        $settings = new SettingRepository($this->db);
        self::assertFalse($settings->has('public_home'));
        foreach ([null, 'unknown', ['discussions']] as $value) {
            if ($value !== null) {
                $settings->set('public_home', $value);
            }
            $this->assertSeeText($this->get('/'), 'data-directory-pane="boards"');
            $this->actingAs($admin);
            $this->assertSeeText($this->get('/admin/settings'), '<option value="boards" selected>Boards</option>');
            $this->logoutClient();
        }
    }

    public function test_discussions_only_redirects_the_bare_guest_root_even_with_tags_disabled(): void
    {
        $this->makeAdmin();
        $settings = new SettingRepository($this->db);
        $settings->set('public_home', 'discussions');
        $redirect = $this->get('/');
        self::assertSame(302, $redirect->status());
        self::assertSame('/discussions', $redirect->getHeader('Location'));
        self::assertSame('private, no-store', $redirect->getHeader('Cache-Control'));
        self::assertSame([], $redirect->cookieHeaders());

        foreach ([
            ['pane' => 'boards'], ['sort' => 'newest'], ['peek' => '0'], ['q' => 'keyboards'], ['unknown' => ''],
        ] as $query) {
            $this->assertSeeText($this->get('/', $query), 'data-directory-pane="boards"');
        }
        $this->assertSeeText($this->get('/', ['pane' => 'tags', 'q' => 'keyboards']), 'data-directory-pane="tags"');
        $settings->set('features', ['tags' => false]);
        $this->assertRedirect($this->get('/'), '/discussions');
        $this->assertSeeText($this->get('/discussions'), '>Discussions</h1>');
    }

    public function test_public_home_preserves_member_directory_and_sign_in_destinations(): void
    {
        $this->makeAdmin();
        $member = $this->makeUser(['email' => 'reader@example.test', 'password' => 'password123']);
        (new SettingRepository($this->db))->set('public_home', 'discussions');
        foreach (['' => '/inbox', '/?pane=boards' => '/?pane=boards'] as $next => $destination) {
            $this->get('/login');
            $this->assertRedirect($this->post('/login', [
                'email' => $member['email'], 'password' => 'password123', 'next' => $next,
            ]), $destination);
            $this->assertSeeText($this->get('/'), 'data-directory-pane="boards"');
            $this->logoutClient();
        }
    }

    public function test_admin_changes_take_effect_on_the_next_guest_visit_and_audit_both_directions(): void
    {
        $admin = $this->makeAdmin();
        $settings = new SettingRepository($this->db);
        $settings->set('registration_mode', 'invite');
        $before = 'boards';
        foreach (['discussions', 'boards'] as $home) {
            $this->actingAs($admin);
            $this->assertRedirect($this->post(self::SAVE, [
                'public_home' => $home, 'registration_mode' => 'closed',
            ]), '/admin/settings');
            $this->assertSeeText($this->get('/admin/settings'), '<option value="' . $home . '" selected>');
            self::assertSame('invite', $settings->getString('registration_mode'));
            $audit = $this->db->fetch(
                "SELECT actor_id, before_json, after_json FROM moderation_log
                 WHERE action = 'update_setting' AND reason = 'public_home' ORDER BY id DESC LIMIT 1",
            );
            self::assertSame((int) $admin['id'], (int) $audit['actor_id']);
            self::assertSame(['public_home' => $before], json_decode($audit['before_json'], true));
            self::assertSame(['public_home' => $home], json_decode($audit['after_json'], true));
            $this->logoutClient();
            self::assertSame($home === 'boards' ? 200 : 302, $this->get('/')->status());
            $before = $home;
        }
    }

    public function test_invalid_or_unauthorized_submissions_preserve_the_current_setting(): void
    {
        $admin = $this->makeAdmin();
        $settings = new SettingRepository($this->db);
        $settings->set('public_home', 'discussions');
        $this->get('/login');
        $body = ['public_home' => 'boards'];
        $this->assertRedirectContains($this->post(self::SAVE, $body), '/login');
        $this->actingAs($this->makeUser());
        $this->assertStatus(403, $this->post(self::SAVE, $body));
        $this->actingAs($admin);
        $this->assertStatus(403, $this->post(self::SAVE, $body, false));
        $this->assertStatus(405, $this->get(self::SAVE));
        foreach ([[], ['public_home' => 'topics'], ['public_home' => ['boards']]] as $invalid) {
            $response = $this->post(self::SAVE, $invalid);
            $this->assertStatus(422, $response);
            $this->assertSeeText($response, 'Choose Boards or Discussions.');
            $this->assertSeeText($response, 'aria-invalid="true"');
            if (($invalid['public_home'] ?? null) === 'topics') {
                $this->assertSeeText($response, 'value="topics" selected disabled>topics</option>');
            }
        }
        $this->db->run("UPDATE users SET status = 'suspended', suspended_until = NULL WHERE id = ?", [$admin['id']]);
        $this->assertStatus(403, $this->post(self::SAVE, $body));
        self::assertSame('discussions', $settings->publicHome());
        self::assertSame(0, (int) $this->db->fetchValue("SELECT COUNT(*) FROM moderation_log WHERE reason = 'public_home'"));
    }
}
