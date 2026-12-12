<?php

declare(strict_types=1);

namespace Tests\Integration\Admin;

use App\Repository\BadgeRepository;
use App\Repository\SessionRepository;
use Tests\Support\TestCase;

final class AppAdminUserRecordTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        // An admin must exist so the first-run setup gate is satisfied; otherwise
        // every request (guest or non-admin) is shadowed by a /setup redirect
        // before it can reach the real auth checks. Matches the sibling admin
        // tests' pattern (e.g. AppUserSettingsTest).
        $this->makeAdmin();
    }

    public function test_guest_is_redirected_to_login(): void
    {
        $user = $this->makeUser(['username' => 'subject0']);
        $this->assertRedirectContains($this->get('/admin/users/' . (int) $user['id']), '/login');
    }

    public function test_non_admin_is_forbidden(): void
    {
        $this->actingAs($this->makeUser(['username' => 'plainuser']));
        $user = $this->makeUser(['username' => 'subject1']);
        $this->assertStatus(403, $this->get('/admin/users/' . (int) $user['id']));
    }

    public function test_missing_subject_is_404(): void
    {
        $this->actingAs($this->makeAdmin());
        $this->assertStatus(404, $this->get('/admin/users/999999'));
    }

    public function test_directory_lists_a_user(): void
    {
        $this->actingAs($this->makeAdmin());
        $this->makeUser(['username' => 'listedperson']);
        self::assertStringContainsString('listedperson', $this->get('/admin/users')->body());
    }

    public function test_directory_filters_by_role_via_get(): void
    {
        $this->actingAs($this->makeAdmin());
        $this->makeUser(['username' => 'plainmember']);
        $this->makeAdmin(['username' => 'anotheradmin']);
        $body = $this->get('/admin/users', ['role' => 'admin'])->body();
        self::assertStringContainsString('anotheradmin', $body);
        self::assertStringNotContainsString('>plainmember<', $body);
    }

    public function test_directory_exposes_sortable_headers_and_bulk_foundation(): void
    {
        $this->actingAs($this->makeAdmin());
        $this->makeUser(['username' => 'sortablesub']);
        $body = $this->get('/admin/users')->body();
        // Sortable header links carry the sort key as a shareable GET URL.
        self::assertStringContainsString('sort=username', $body);
        self::assertStringContainsString('sort=reputation', $body);
        // Bulk selection is wired to the two-step confirm flow (2026-07-18 remediation).
        self::assertStringContainsString('name="selected[]"', $body);
        self::assertStringContainsString('action="/admin/users/bulk"', $body);
        self::assertStringContainsString('name="bulk_action"', $body);
    }

    public function test_directory_filter_values_are_preserved_in_controls(): void
    {
        $this->actingAs($this->makeAdmin());
        $this->makeUser(['username' => 'statefiltersub', 'status' => 'suspended']);
        $body = $this->get('/admin/users', ['status' => 'suspended', 'sort' => 'username', 'direction' => 'asc'])->body();
        // The selected filter is repopulated so the GET URL is shareable + sticky.
        self::assertStringContainsString('value="suspended" selected', $body);
    }

    public function test_admin_grants_manual_badge_visible_and_notified(): void
    {
        $this->actingAs($this->makeAdmin(['username' => 'grantadmin']));
        $sub = $this->makeUser(['username' => 'badgeme']);
        $sid = (int) $sub['id'];

        $this->assertRedirectContains(
            $this->post('/admin/users/' . $sid . '/badges/grant', ['slug' => 'staff', 'reason' => 'core team']),
            '/admin/users/' . $sid,
        );

        self::assertStringContainsString('Staff', $this->get('/u/badgeme')->body()); // visible on the profile
        self::assertSame(1, (int) $this->db->fetchValue(
            "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = 'badge'",
            [$sid],
        ));
        self::assertSame(1, (int) $this->db->fetchValue(
            "SELECT COUNT(*) FROM moderation_log WHERE action = 'badge.grant' AND target_id = ?",
            [$sid],
        ));
    }

    public function test_grant_auto_slug_is_422(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'noauto'])['id'];
        $this->assertStatus(422, $this->post('/admin/users/' . $sid . '/badges/grant', ['slug' => 'welcome']));
        self::assertFalse((new BadgeRepository($this->db))->hasBadgeSlug($sid, 'welcome'));
    }

    public function test_failed_manual_badge_grant_preserves_typed_reason(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'badgereason'])['id'];

        $res = $this->post('/admin/users/' . $sid . '/badges/grant', [
            'slug' => 'welcome',
            'reason' => 'manual badge reason survives',
        ]);

        $this->assertStatus(422, $res);
        self::assertStringContainsString('manual badge reason survives', $res->body());
        self::assertFalse((new BadgeRepository($this->db))->hasBadgeSlug($sid, 'welcome'));
    }

    public function test_revoke_auto_slug_is_422(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'noauto2'])['id'];
        $this->assertStatus(422, $this->post('/admin/users/' . $sid . '/badges/revoke', ['slug' => 'welcome']));
    }

    public function test_revoke_clears_held_manual_badge(): void
    {
        $this->actingAs($this->makeAdmin());
        $sub = $this->makeUser(['username' => 'revoke_me']);
        $sid = (int) $sub['id'];
        (new BadgeRepository($this->db))->awardBySlug($sid, 'staff');

        $this->assertRedirectContains(
            $this->post('/admin/users/' . $sid . '/badges/revoke', ['slug' => 'staff']),
            '/admin/users/' . $sid,
        );
        self::assertFalse((new BadgeRepository($this->db))->hasBadgeSlug($sid, 'staff'));
        self::assertSame(1, (int) $this->db->fetchValue(
            "SELECT COUNT(*) FROM moderation_log WHERE action = 'badge.revoke' AND target_id = ?",
            [$sid],
        ));
    }

    public function test_title_override_wins_then_clear_reverts_to_derived(): void
    {
        $this->actingAs($this->makeAdmin());
        $sub = $this->makeUser(['username' => 'titled']);
        $sid = (int) $sub['id'];
        $this->db->run('UPDATE users SET reputation = 60 WHERE id = ?', [$sid]); // derived ladder = 'Regular'

        $this->post('/admin/users/' . $sid . '/title', ['title' => 'Grand Poobah']);
        self::assertStringContainsString('Grand Poobah', $this->get('/u/titled')->body());

        $this->post('/admin/users/' . $sid . '/title', ['title' => '']);
        $profile = $this->get('/u/titled')->body();
        self::assertStringNotContainsString('Grand Poobah', $profile);
        self::assertStringContainsString('Regular', $profile);

        self::assertSame(1, (int) $this->db->fetchValue(
            "SELECT COUNT(*) FROM moderation_log WHERE action = 'set_title' AND target_id = ?",
            [$sid],
        ));
        self::assertSame(1, (int) $this->db->fetchValue(
            "SELECT COUNT(*) FROM moderation_log WHERE action = 'clear_title' AND target_id = ?",
            [$sid],
        ));
    }

    public function test_title_over_64_chars_is_422_and_preserves_typed_text(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'longtitle'])['id'];
        $long = str_repeat('x', 65);
        $res = $this->post('/admin/users/' . $sid . '/title', ['title' => $long]);
        $this->assertStatus(422, $res);
        self::assertStringContainsString($long, $res->body()); // anti-draft-loss: typed text re-rendered
    }

    public function test_csrf_rejected_without_token(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'csrfsub'])['id'];
        $this->assertStatus(403, $this->post('/admin/users/' . $sid . '/badges/grant', ['slug' => 'staff'], withToken: false));
    }

    public function test_grant_does_not_change_reputation(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'repsub'])['id'];
        $before = (int) $this->db->fetchValue('SELECT reputation FROM users WHERE id = ?', [$sid]);
        $this->post('/admin/users/' . $sid . '/badges/grant', ['slug' => 'staff']);
        self::assertSame($before, (int) $this->db->fetchValue('SELECT reputation FROM users WHERE id = ?', [$sid]));
    }

    public function test_record_shows_moderation_controls_for_a_normal_user(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'controlsub'])['id'];
        $body = $this->get('/admin/users/' . $sid)->body();
        self::assertStringContainsString('action="/admin/users/' . $sid . '/warn"', $body);
        self::assertStringContainsString('action="/admin/users/' . $sid . '/suspend"', $body);
        self::assertStringContainsString('action="/admin/users/' . $sid . '/ban"', $body);
    }

    public function test_record_copies_the_imladris_anatomy_without_weakening_forms(): void
    {
        $this->actingAs($this->makeAdmin());
        $subject = $this->makeUser([
            'username' => 'recordshape',
            'display_name' => 'Record Shape',
            'status' => 'suspended',
            'suspended_until' => '2030-01-02 03:04:05',
        ]);
        $sid = (int) $subject['id'];
        $this->db->run('UPDATE users SET reputation = 8740, post_count = 12 WHERE id = ?', [$sid]);
        (new BadgeRepository($this->db))->awardBySlug($sid, 'staff');

        $body = $this->get('/admin/users/' . $sid)->body();

        self::assertSame(1, substr_count($body, '<h1'));
        self::assertStringContainsString('<h1 class="admin-title">Members &amp; invitations</h1>', $body);
        self::assertStringContainsString('class="admin-tab is-active" aria-current="page">Directory</span>', $body);
        self::assertStringContainsString('class="member-record-identity"', $body);
        self::assertStringContainsString('class="member-record-monogram"', $body);
        self::assertStringContainsString('monogram-gilt', $body);
        self::assertStringContainsString('<h2>Record Shape</h2>', $body);
        self::assertStringContainsString('class="member-record-summary-grid"', $body);

        self::assertMatchesRegularExpression(
            '~<dl class="member-record-status-list">.*?<dt>Role</dt><dd>user</dd>.*?<dt>State</dt><dd>Suspended</dd>.*?<dt>Reputation</dt><dd>8,740</dd>.*?<dt>Posts</dt><dd>12</dd>.*?<dt>Joined</dt>.*?<dt>Last seen</dt>.*?</dl>\s*<p class="member-record-suspended">Suspended until Jan 2, 2030 at 03:04 UTC</p>\s*<p class="member-record-profile-link"><a href="/u/recordshape">View public profile</a></p>~s',
            $body,
        );
        self::assertStringContainsString('class="member-record-restriction-grid"', $body);
        self::assertStringContainsString('Until (UTC, optional)', $body);
        self::assertStringContainsString('the record’s most consequential action', $body);
        self::assertStringContainsString('Type recordshape to confirm', $body);
        self::assertStringContainsString('Warning reason (shown to the member)', $body);
        self::assertStringContainsString('Private staff note', $body);
        self::assertStringContainsString('placeholder="(none)"', $body);
        self::assertSame(2, substr_count($body, 'action="/admin/users/' . $sid . '/title"'));
        self::assertStringContainsString('aria-label="Revoke the Staff badge"', $body);
        self::assertStringContainsString('href="/admin/audit?target_type=user&amp;target_id=' . $sid . '"', $body);

        foreach (['/suspend', '/ban', '/role', '/warn', '/note', '/badges/grant'] as $action) {
            self::assertMatchesRegularExpression(
                '~<form[^>]+action="/admin/users/' . $sid . preg_quote($action, '~') . '".*?name="_token"~s',
                $body,
            );
        }
        self::assertMatchesRegularExpression('~name="reason"[^>]*required~', $body);
        self::assertMatchesRegularExpression('~name="confirm_username"[^>]*required~', $body);
        self::assertMatchesRegularExpression('~name="current_password"[^>]*required~', $body);
        self::assertMatchesRegularExpression('~name="slug"[^>]*required~', $body);
    }

    public function test_record_ban_error_uses_design_copy_and_stays_in_its_form(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'bancontext'])['id'];

        $res = $this->post('/admin/users/' . $sid . '/ban', [
            'reason' => 'ban-specific draft',
            'confirm_username' => 'wrong-name',
        ]);

        $this->assertStatus(422, $res);
        $body = $res->body();
        self::assertStringContainsString('The username does not match — type bancontext exactly to confirm.', $body);
        self::assertMatchesRegularExpression('~action="/admin/users/' . $sid . '/suspend".*?name="reason"[^>]*value=""~s', $body);
        self::assertMatchesRegularExpression('~action="/admin/users/' . $sid . '/ban".*?name="reason"[^>]*value="ban-specific draft"~s', $body);
        self::assertSame('active', (string) $this->db->fetchValue('SELECT status FROM users WHERE id = ?', [$sid]));
    }

    public function test_pii_reveal_is_audited_once_and_only_for_that_response(): void
    {
        $this->actingAs($this->makeAdmin());
        $subject = $this->makeUser(['username' => 'piionce', 'email' => 'piionce@example.test']);
        $sid = (int) $subject['id'];

        $before = $this->get('/admin/users/' . $sid);
        self::assertStringNotContainsString('piionce@example.test', $before->body());
        self::assertStringContainsString('action="/admin/users/' . $sid . '/pii"', $before->body());

        $revealed = $this->post('/admin/users/' . $sid . '/pii');
        $this->assertStatus(200, $revealed);
        self::assertStringContainsString('class="member-record-pii-value"', $revealed->body());
        self::assertStringContainsString('piionce@example.test', $revealed->body());
        self::assertSame(1, (int) $this->db->fetchValue(
            "SELECT COUNT(*) FROM moderation_log WHERE action = 'view_pii' AND target_id = ? AND reason = 'admin_record_reveal'",
            [$sid],
        ));

        $later = $this->get('/admin/users/' . $sid);
        self::assertStringNotContainsString('piionce@example.test', $later->body());
        self::assertSame(1, (int) $this->db->fetchValue(
            "SELECT COUNT(*) FROM moderation_log WHERE action = 'view_pii' AND target_id = ?",
            [$sid],
        ));
    }

    public function test_admin_cannot_see_suspend_ban_controls_on_own_record(): void
    {
        $admin = $this->makeAdmin(['username' => 'selfadmin']);
        $this->actingAs($admin);
        $body = $this->get('/admin/users/' . (int) $admin['id'])->body();
        self::assertStringContainsString('cannot suspend or ban your own account', $body);
        self::assertStringNotContainsString('action="/admin/users/' . (int) $admin['id'] . '/ban"', $body);
        // The explanation is the whole card, never hidden behind a disclosure
        // whose summary would promise controls that are not there.
        self::assertStringNotContainsString('class="member-record-restrict"', $body);
        self::assertStringNotContainsString('<summary>Suspend or ban', $body);
    }

    public function test_peer_admin_record_explains_restrictions_without_a_disclosure(): void
    {
        $this->actingAs($this->makeAdmin());
        $peer = $this->makeAdmin(['username' => 'peerrecord']);
        $body = $this->get('/admin/users/' . (int) $peer['id'])->body();

        self::assertMatchesRegularExpression(
            '~<section class="card member-record-card member-record-restrictions">\s*<h3>Account restrictions</h3>\s*<p class="member-record-copy">Administrators cannot be suspended or banned here.</p>\s*</section>~',
            $body,
        );
        self::assertStringNotContainsString('class="member-record-restrict"', $body);
    }

    public function test_restrict_disclosure_is_closed_for_an_active_member_and_follows_history(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'restrictclosed'])['id'];
        $body = $this->get('/admin/users/' . $sid)->body();

        $history = strpos($body, 'member-record-history');
        $restrictions = strpos($body, 'member-record-restrictions');
        self::assertNotFalse($history);
        self::assertNotFalse($restrictions);
        self::assertLessThan($restrictions, $history, 'History must precede the restrictions card');

        // A real heading as the card's first child (not inside <summary>), then a
        // closed disclosure that holds both forms and nothing else.
        self::assertMatchesRegularExpression(
            '~<section class="card member-record-card member-record-restrictions">\s*<h3>Account restrictions</h3>\s*<details class="member-record-restrict">\s*<summary>Suspend or ban\s*<svg class="icon icon-plus"[^>]*aria-hidden="true">.*?</svg>\s*<svg class="icon icon-minus"[^>]*aria-hidden="true">.*?</svg>\s*</summary>\s*<div class="member-record-restriction-grid">.*?action="/admin/users/' . $sid . '/suspend".*?action="/admin/users/' . $sid . '/ban".*?</details>\s*</section>~s',
            $body,
        );
        self::assertStringNotContainsString('class="member-record-restriction-banner"', $body);
        self::assertSame(1, substr_count($body, 'most consequential'));
    }

    public function test_restrict_disclosure_opens_for_a_suspended_or_banned_member_below_the_lift_banner(): void
    {
        $this->actingAs($this->makeAdmin());
        foreach (['suspended' => 'This account is suspended (read-only).', 'banned' => 'This account is banned. Lifting restores it to active.'] as $status => $banner) {
            $sid = (int) $this->makeUser(['username' => 'restrict' . $status, 'status' => $status])['id'];
            $body = $this->get('/admin/users/' . $sid)->body();

            self::assertMatchesRegularExpression(
                '~<div class="member-record-restriction-banner">\s*<span>' . preg_quote($banner, '~') . '</span>\s*<form method="post" action="/admin/users/' . $sid . '/lift".*?</div>\s*<details class="member-record-restrict" open>~s',
                $body,
                $status . ': Lift stays outside the disclosure and the forms start open',
            );
        }
    }

    public function test_restrict_disclosure_reopens_on_a_failed_suspend_or_ban_submit(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'restrictreopen'])['id'];

        $ban = $this->post('/admin/users/' . $sid . '/ban', ['reason' => 'typed ban', 'confirm_username' => 'nope']);
        $this->assertStatus(422, $ban);
        self::assertMatchesRegularExpression(
            '~<details class="member-record-restrict" open>.*?The username does not match.*?</details>~s',
            $ban->body(),
        );

        $suspend = $this->post('/admin/users/' . $sid . '/suspend', ['reason' => 'typed suspend', 'until' => 'not-a-date']);
        $this->assertStatus(422, $suspend);
        self::assertMatchesRegularExpression(
            '~<details class="member-record-restrict" open>.*?name="reason"[^>]*value="typed suspend".*?</details>~s',
            $suspend->body(),
        );

        // A failure on any other record form leaves the disclosure as it was.
        $warn = $this->post('/admin/users/' . $sid . '/warn', ['reason' => '']);
        $this->assertStatus(422, $warn);
        self::assertStringContainsString('<details class="member-record-restrict">', $warn->body());
    }

    public function test_warn_records_warning_and_returns_to_admin_record(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'warnme'])['id'];
        $this->assertRedirectContains(
            $this->post('/admin/users/' . $sid . '/warn', ['reason' => 'mind the rules']),
            '/admin/users/' . $sid,
        );
        self::assertSame(1, (int) $this->db->fetchValue('SELECT COUNT(*) FROM warnings WHERE user_id = ?', [$sid]));
        self::assertSame(1, (int) $this->db->fetchValue(
            "SELECT COUNT(*) FROM moderation_log WHERE action = 'warn' AND target_id = ?",
            [$sid],
        ));
    }

    public function test_empty_warn_reason_is_422(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'warnempty'])['id'];
        $this->assertStatus(422, $this->post('/admin/users/' . $sid . '/warn', ['reason' => '']));
        self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM warnings WHERE user_id = ?', [$sid]));
    }

    public function test_note_adds_private_note_and_returns_to_admin_record(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'noteme'])['id'];
        $this->assertRedirectContains(
            $this->post('/admin/users/' . $sid . '/note', ['body' => 'watch this account']),
            '/admin/users/' . $sid,
        );
        self::assertSame(1, (int) $this->db->fetchValue('SELECT COUNT(*) FROM user_notes WHERE subject_user_id = ?', [$sid]));
    }

    public function test_empty_note_is_422(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'noteempty'])['id'];
        $this->assertStatus(422, $this->post('/admin/users/' . $sid . '/note', ['body' => '   ']));
    }

    public function test_suspend_sets_status_and_returns_to_admin_record(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'suspendme'])['id'];
        $this->assertRedirectContains(
            $this->post('/admin/users/' . $sid . '/suspend', ['reason' => 'cooling off', 'until' => '2030-01-01 00:00:00']),
            '/admin/users/' . $sid,
        );
        self::assertSame('suspended', (string) $this->db->fetchValue('SELECT status FROM users WHERE id = ?', [$sid]));
    }

    public function test_suspend_without_reason_is_422_and_preserves_until(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'suspendbad'])['id'];
        $res = $this->post('/admin/users/' . $sid . '/suspend', ['reason' => '', 'until' => '2031-05-05 12:00:00']);
        $this->assertStatus(422, $res);
        self::assertStringContainsString('2031-05-05 12:00:00', $res->body()); // anti-draft-loss
        self::assertSame('active', (string) $this->db->fetchValue('SELECT status FROM users WHERE id = ?', [$sid]));
    }

    public function test_suspend_with_invalid_until_is_422_and_preserves_reason(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'suspenddatebad'])['id'];
        $res = $this->post('/admin/users/' . $sid . '/suspend', ['reason' => 'typed justification', 'until' => '2026-13-99']);
        $this->assertStatus(422, $res);
        self::assertStringContainsString('typed justification', $res->body());
        self::assertStringContainsString('2026-13-99', $res->body());
        self::assertSame('active', (string) $this->db->fetchValue('SELECT status FROM users WHERE id = ?', [$sid]));
    }

    public function test_warn_reason_over_255_chars_is_422_and_preserves_typed_text(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'warnlong'])['id'];
        $long = str_repeat('r', 256);
        $res = $this->post('/admin/users/' . $sid . '/warn', ['reason' => $long]);
        $this->assertStatus(422, $res);
        self::assertStringContainsString($long, $res->body()); // anti-draft-loss
        self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM warnings WHERE user_id = ?', [$sid]));
    }

    public function test_suspend_reason_over_255_chars_is_422_and_user_stays_active(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'susplong'])['id'];
        $long = str_repeat('s', 256);
        $res = $this->post('/admin/users/' . $sid . '/suspend', ['reason' => $long, 'until' => '']);
        $this->assertStatus(422, $res);
        self::assertStringContainsString($long, $res->body());
        self::assertSame('active', (string) $this->db->fetchValue('SELECT status FROM users WHERE id = ?', [$sid]));
    }

    public function test_ban_reason_over_255_chars_is_422_and_user_stays_active(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'banlong'])['id'];
        $long = str_repeat('b', 256);
        $res = $this->post('/admin/users/' . $sid . '/ban', ['reason' => $long, 'confirm_username' => 'banlong']);
        $this->assertStatus(422, $res);
        self::assertSame('active', (string) $this->db->fetchValue('SELECT status FROM users WHERE id = ?', [$sid]));
    }

    public function test_admin_warn_form_carries_an_idempotency_key(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'warnform'])['id'];
        self::assertStringContainsString('name="idempotency_key"', $this->get('/admin/users/' . $sid)->body());
    }

    public function test_admin_warn_double_submit_records_one_warning_and_replays_redirect(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'warnonce'])['id'];
        $key = bin2hex(random_bytes(16));
        $body = ['reason' => 'unique-idem-reason', 'idempotency_key' => $key];
        $this->assertRedirectContains($this->post('/admin/users/' . $sid . '/warn', $body), '/admin/users/' . $sid);
        $this->assertRedirectContains($this->post('/admin/users/' . $sid . '/warn', $body), '/admin/users/' . $sid);
        self::assertSame(1, (int) $this->db->fetchValue('SELECT COUNT(*) FROM warnings WHERE user_id = ?', [$sid]));
    }

    public function test_note_body_over_64kb_is_422_and_preserved(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'notelong'])['id'];
        $big = str_repeat('n', 65536);
        $res = $this->post('/admin/users/' . $sid . '/note', ['body' => $big]);
        $this->assertStatus(422, $res);
        self::assertStringContainsString('64 KB', $res->body());
        self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM user_notes WHERE subject_user_id = ?', [$sid]));
    }

    public function test_ban_then_lift_returns_to_admin_record(): void
    {
        $this->actingAs($this->makeAdmin());
        $sid = (int) $this->makeUser(['username' => 'banme'])['id'];
        $this->assertRedirectContains(
            $this->post('/admin/users/' . $sid . '/ban', ['reason' => 'abuse', 'confirm_username' => 'banme']),
            '/admin/users/' . $sid,
        );
        self::assertSame('banned', (string) $this->db->fetchValue('SELECT status FROM users WHERE id = ?', [$sid]));

        $this->assertRedirectContains(
            $this->post('/admin/users/' . $sid . '/lift', []),
            '/admin/users/' . $sid,
        );
        self::assertSame('active', (string) $this->db->fetchValue('SELECT status FROM users WHERE id = ?', [$sid]));
    }

    public function test_admin_cannot_suspend_self(): void
    {
        $admin = $this->makeAdmin(['username' => 'selfsuspend']);
        $this->actingAs($admin);
        $this->assertStatus(422, $this->post('/admin/users/' . (int) $admin['id'] . '/suspend', ['reason' => 'x']));
        self::assertSame('active', (string) $this->db->fetchValue('SELECT status FROM users WHERE id = ?', [(int) $admin['id']]));
    }

    public function test_admin_cannot_ban_another_admin(): void
    {
        $this->actingAs($this->makeAdmin(['username' => 'banneradmin']));
        $other = $this->makeAdmin(['username' => 'targetadmin']);
        // Correct typed confirmation so the request reaches the peer-admin rule
        // (the confirmation 422 would otherwise mask the 403).
        $this->assertStatus(403, $this->post('/admin/users/' . (int) $other['id'] . '/ban', ['reason' => 'x', 'confirm_username' => 'targetadmin']));
        self::assertSame('active', (string) $this->db->fetchValue('SELECT status FROM users WHERE id = ?', [(int) $other['id']]));
    }

    public function test_pii_reveal_lists_most_recent_ips_first(): void
    {
        // Packed-byte order inverts recency here (inet_pton: .9 < .10, but
        // .10 is the newest activity) — "recently observed" must mean time,
        // not VARBINARY collation (PR #44 spec §6).
        $this->actingAs($this->makeAdmin());
        $subject = $this->makeUser(['username' => 'ipsubject']);
        $sid = (int) $subject['id'];

        $sessions = new SessionRepository($this->db);
        $expires = gmdate('Y-m-d H:i:s', time() + 3600);
        $oldSession = hash('sha256', 'pii-old-session');
        $newSession = hash('sha256', 'pii-new-session');
        $sessions->create(['id' => $oldSession, 'user_id' => $sid, 'csrf_secret' => 's1', 'ip' => '10.0.0.9', 'user_agent' => 'phpunit', 'expires_at' => $expires]);
        $sessions->create(['id' => $newSession, 'user_id' => $sid, 'csrf_secret' => 's2', 'ip' => '10.0.0.10', 'user_agent' => 'phpunit', 'expires_at' => $expires]);
        $this->db->run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', ['2026-07-01 00:00:00', $oldSession]);
        $this->db->run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', ['2026-07-15 00:00:00', $newSession]);

        $board = $this->makeBoard($this->makeCategory('Pii'));
        $this->makeThread($board, $subject, 'First topic', 'First body.');
        $this->makeThread($board, $subject, 'Second topic', 'Second body.');
        $postIds = array_map(
            static fn (array $r): int => (int) $r['id'],
            $this->db->fetchAll('SELECT id FROM posts WHERE user_id = ? ORDER BY id ASC', [$sid]),
        );
        $this->db->run('UPDATE posts SET ip = ?, created_at = ? WHERE id = ?', [inet_pton('10.0.1.9'), '2026-07-01 00:00:00', $postIds[0]]);
        $this->db->run('UPDATE posts SET ip = ?, created_at = ? WHERE id = ?', [inet_pton('10.0.1.10'), '2026-07-15 00:00:00', $postIds[1]]);

        $res = $this->post('/admin/users/' . $sid . '/pii');

        $this->assertStatus(200, $res);
        $body = $res->body();
        foreach (['10.0.0.9', '10.0.0.10', '10.0.1.9', '10.0.1.10'] as $ip) {
            self::assertStringContainsString($ip, $body);
        }
        self::assertLessThan(strpos($body, '10.0.0.9'), strpos($body, '10.0.0.10'), 'most recent session IP must list first');
        self::assertLessThan(strpos($body, '10.0.1.9'), strpos($body, '10.0.1.10'), 'most recent post IP must list first');
    }
}
