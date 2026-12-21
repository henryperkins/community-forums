<?php

declare(strict_types=1);
namespace Tests\Integration\Core;

use App\Repository\SubscriptionRepository;
use App\Repository\UserPreferenceRepository;
use Tests\Support\TestCase;

final class AppNotificationPreferencesRepairTest extends TestCase
{
    protected function setUp(): void { parent::setUp(); $this->makeAdmin(); }

    public function test_topic_watch_frequency_preserves_both_delivery_channels_even_through_off(): void
    {
        $author = $this->makeUser();
        $member = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $author);
        $threadId = $thread['thread_id'];
        $memberId = (int) $member['id'];
        $subscriptions = new SubscriptionRepository($this->db);
        $subscriptions->set($memberId, 'thread', $threadId, true, false, 'daily');
        $this->actingAs($member);

        $page = $this->get('/t/' . $threadId . '-' . $thread['slug']);
        self::assertStringContainsString('In-app on · Email off', $page->body());
        self::assertStringContainsString('Edit delivery channels', $page->body());
        self::assertSame(3, substr_count($page->body(), 'name="intent" value="frequency"'));
        $path = '/t/' . $threadId . '/subscribe';
        foreach (['instant', 'off', 'daily'] as $frequency) {
            $this->assertStatus(303, $this->post($path, [
                'intent' => 'frequency', 'frequency' => $frequency, 'in_app' => '0', 'email' => '1',
            ]));
            $row = $subscriptions->get($memberId, 'thread', $threadId);
            self::assertSame($frequency, $row['frequency']);
            self::assertSame(1, (int) $row['in_app_enabled']);
            self::assertSame(0, (int) $row['email_enabled']);
        }

        $bad = $this->post($path, ['intent' => 'frequency', 'frequency' => ['instant']]);
        $this->assertStatus(422, $bad);
        self::assertSame('daily', $subscriptions->get($memberId, 'thread', $threadId)['frequency']);
    }

    public function test_new_topic_watch_uses_inherited_channels_or_defaults_to_in_app(): void
    {
        $member = $this->makeUser();
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $boardId = (int) $board['id'];
        $memberId = (int) $member['id'];
        $subscriptions = new SubscriptionRepository($this->db);
        $this->actingAs($member);

        $first = $this->makeThread($board, $author)['thread_id'];
        $second = $this->makeThread($board, $author)['thread_id'];
        $input = ['intent' => 'frequency', 'frequency' => 'instant'];
        $this->assertStatus(303, $this->post('/t/' . $first . '/subscribe', $input));
        $default = $subscriptions->get($memberId, 'thread', $first);
        self::assertSame(1, (int) $default['in_app_enabled']);
        self::assertSame(0, (int) $default['email_enabled']);

        $subscriptions->set($memberId, 'board', $boardId, false, true, 'daily');
        $this->assertStatus(303, $this->post('/t/' . $second . '/subscribe', $input));
        $inherited = $subscriptions->get($memberId, 'thread', $second);
        self::assertSame(0, (int) $inherited['in_app_enabled']);
        self::assertSame(1, (int) $inherited['email_enabled']);
        self::assertSame('daily', $subscriptions->get($memberId, 'board', $boardId)['frequency']);
    }

    public function test_topic_watch_without_saved_channels_requires_an_explicit_choice(): void
    {
        $author = $this->makeUser();
        $member = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $savedThread = $this->makeThread($board, $author)['thread_id'];
        $inheritedThread = $this->makeThread($board, $author)['thread_id'];
        $memberId = (int) $member['id'];
        $subscriptions = new SubscriptionRepository($this->db);
        $subscriptions->set($memberId, 'board', (int) $board['id'], false, false, 'off');
        $subscriptions->set($memberId, 'thread', $savedThread, false, false, 'off');
        $this->actingAs($member);

        foreach ([$savedThread => 'instant', $inheritedThread => 'daily'] as $threadId => $frequency) {
            $path = '/t/' . $threadId . '/subscribe';
            $before = $subscriptions->get($memberId, 'thread', $threadId);
            $response = $this->post($path, ['intent' => 'frequency', 'frequency' => $frequency, 'email' => '1']);
            $this->assertStatus(422, $response);
            self::assertStringContainsString('Choose at least one delivery channel to turn on this watch.', $response->body());
            // The head's Watch panel reopens on its channel editor, which
            // carries the attempted frequency unseen (thread-view audit U1).
            self::assertStringContainsString('<details class="thread-watch-channels" open>', $response->body());
            self::assertStringContainsString('<input type="hidden" name="frequency" value="' . $frequency . '">', $response->body());
            self::assertStringNotContainsString('name="email" value="1" checked', $response->body());
            self::assertSame($before, $subscriptions->get($memberId, 'thread', $threadId));

            $this->assertStatus(303, $this->post($path, ['frequency' => $frequency, 'in_app' => '1']));
            $row = $subscriptions->get($memberId, 'thread', $threadId);
            self::assertSame($frequency, $row['frequency']);
            self::assertSame(1, (int) $row['in_app_enabled']);
            self::assertSame(0, (int) $row['email_enabled']);
        }
    }

    public function test_topic_watch_can_be_paused_from_a_drawer_opened_before_access_was_lost(): void
    {
        $author = $this->makeUser();
        $member = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $author);
        $threadId = $thread['thread_id'];
        $memberId = (int) $member['id'];
        $subscriptions = new SubscriptionRepository($this->db);
        $subscriptions->set($memberId, 'thread', $threadId, true, false, 'daily');
        $path = '/t/' . $threadId . '/subscribe';
        $topic = '/t/' . $threadId . '-' . $thread['slug'];
        $input = ['intent' => 'frequency', 'return' => $topic . '#topic-tools-' . $threadId];
        $this->actingAs($member);

        $this->assertStatus(200, $this->get($topic));
        $this->db->run("UPDATE boards SET visibility = 'private' WHERE id = ?", [$board['id']]);
        $this->assertStatus(404, $this->post($path, $input + ['frequency' => 'instant']));
        $this->assertRedirect($this->post($path, $input + ['frequency' => 'off']), '/settings/notifications');
        $row = $subscriptions->get($memberId, 'thread', $threadId);
        self::assertSame('off', $row['frequency']);
        self::assertSame(1, (int) $row['in_app_enabled']);
        self::assertSame(0, (int) $row['email_enabled']);
        $settings = $this->get('/settings/notifications')->body();
        self::assertStringContainsString('Subscription updated.', $settings);
        self::assertStringNotContainsString($topic, $settings);

        $otherMember = $this->makeUser();
        $this->actingAs($otherMember);
        $this->assertStatus(404, $this->post($path, $input + ['frequency' => 'off']));
        self::assertNull($subscriptions->get((int) $otherMember['id'], 'thread', $threadId));
    }

    public function test_owned_reductions_and_atomic_escalation_for_every_restricted_state(): void
    {
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $author);
        $subs = new SubscriptionRepository($this->db);
        foreach (['suspended', 'banned', 'deactivated', 'pending_deletion'] as $state) {
            $member = $this->makeUser(['status' => $state, 'suspended_until' => '2099-01-01 00:00:00']);
            $uid = (int) $member['id'];
            $this->db->run('UPDATE users SET timezone = ?, digest_hour = 9 WHERE id = ?', ['UTC', $uid]);
            $subs->set($uid, 'thread', $thread['thread_id'], true, true, 'daily');
            $id = $subs->get($uid, 'thread', $thread['thread_id'])['id'];
            $this->actingAs($member);
            $path = '/settings/notifications/subscriptions/' . $id;
            $invalid = $this->post('/t/' . $thread['thread_id'] . '/subscribe', ['frequency' => 'weekly', 'email' => '1']);
            $this->assertStatus(422, $invalid);
            // The topic page has no frequency field to correct, so the refusal
            // is stated and the saved frequency goes back with the kept channels.
            self::assertStringContainsString('id="watch-error-frequency"', $invalid->body());
            self::assertStringContainsString('<input type="hidden" name="frequency" value="daily">', $invalid->body());
            self::assertStringContainsString('name="email" value="1" checked', $invalid->body());
            $this->assertStatus(403, $this->post('/settings/notifications', ['timezone' => 'America/New_York', 'digest_hour' => '10', 'pause_all_email' => '1']));
            self::assertFalse((new UserPreferenceRepository($this->db))->get($uid)['pause_all_email'] ?? false);
            self::assertSame(9, (int) $this->users()->find($uid)['digest_hour']);

            $this->assertRedirect($this->post($path, ['frequency' => 'daily', 'in_app' => '1']), '/settings/notifications');
            self::assertSame(0, (int) $subs->get($uid, 'thread', $thread['thread_id'])['email_enabled']);
            $this->assertStatus(403, $this->post($path, ['frequency' => 'instant', 'email' => '1']));
            self::assertSame('daily', $subs->get($uid, 'thread', $thread['thread_id'])['frequency']);
            $this->db->run("UPDATE boards SET visibility = 'private' WHERE id = ?", [$board['id']]);
            $subs->set($uid, 'board', (int) $board['id'], true, true, 'daily');
            $this->assertStatus(403, $this->post('/b/' . $board['id'] . '/subscribe', ['frequency' => 'instant', 'in_app' => '1']));
            self::assertSame(1, (int) $subs->get($uid, 'board', (int) $board['id'])['email_enabled']);
            $this->assertRedirect($this->post('/b/' . $board['id'] . '/subscribe', ['frequency' => 'off']), '/settings/notifications');
            self::assertSame('off', $subs->get($uid, 'board', (int) $board['id'])['frequency']);
            $subs->set($uid, 'thread', $thread['thread_id'], true, true, 'daily');
            $this->assertRedirect($this->post($path, ['frequency' => 'daily', 'email' => '1']), '/settings/notifications');
            self::assertSame(0, (int) $subs->get($uid, 'thread', $thread['thread_id'])['in_app_enabled']);
            $this->assertStatus(403, $this->post($path, ['frequency' => 'instant', 'email' => '1']));

            $this->assertRedirect($this->post('/t/' . $thread['thread_id'] . '/subscribe', ['frequency' => 'off']), '/settings/notifications');
            self::assertSame('off', $subs->get($uid, 'thread', $thread['thread_id'])['frequency']);
            $this->assertRedirect($this->post('/settings/notifications', ['timezone' => '', 'digest_hour' => '', 'pause_all_email' => '1']), '/settings/notifications');
            $this->assertStatus(403, $this->post('/settings/notifications', ['timezone' => 'UTC', 'digest_hour' => '8', 'pause_all_email' => '1']));
            $this->assertStatus(403, $this->post('/settings/notifications', ['timezone' => 'UTC', 'digest_hour' => '']));
            self::assertNull($this->users()->find($uid)['digest_hour']);
            self::assertTrue((new UserPreferenceRepository($this->db))->get($uid)['pause_all_email']);
            $this->db->run("UPDATE boards SET visibility = 'public' WHERE id = ?", [$board['id']]);
        }
    }

    public function test_settings_validation_retains_draft_and_normalizes_utc(): void
    {
        $member = $this->makeUser(); $this->actingAs($member);
        foreach (['Mars/Olympus', ['array']] as $zone) {
            $page = $this->post('/settings/notifications', ['timezone' => $zone, 'digest_hour' => '25', 'pause_all_email' => '1']);
            $this->assertStatus(422, $page);
            self::assertStringContainsString('value="25" selected', $page->body());
            self::assertNull($this->users()->find((int) $member['id'])['digest_hour']);
        }
        foreach (['-1', '24', '9abc', '1.5', ['crafted']] as $hour) {
            $this->assertStatus(422, $this->post('/settings/notifications', ['timezone' => 'UTC', 'digest_hour' => $hour]));
            self::assertNull($this->users()->find((int) $member['id'])['digest_hour']);
        }
        foreach ([null, ''] as $zone) {
            $this->assertRedirect($this->post('/settings/notifications', ['timezone' => $zone, 'digest_hour' => '0']), '/settings/notifications');
            self::assertSame('UTC', $this->users()->find((int) $member['id'])['timezone']);
        }
        $this->assertStatus(403, $this->post('/settings/notifications', ['digest_hour' => ''], false));
    }

    public function test_owned_controls_validate_all_channels_off_and_keep_thread_override(): void
    {
        $member = $this->makeUser(); $other = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory()); $thread = $this->makeThread($board, $other);
        $subs = new SubscriptionRepository($this->db);
        $subs->set((int) $member['id'], 'board', (int) $board['id'], true, true, 'instant');
        $subs->set((int) $member['id'], 'thread', $thread['thread_id'], true, true, 'daily');
        $id = $subs->get((int) $member['id'], 'thread', $thread['thread_id'])['id'];
        $this->actingAs($member);
        $path = '/settings/notifications/subscriptions/' . $id;
        $bad = $this->post($path, ['frequency' => 'weekly', 'email' => '1']);
        $this->assertStatus(422, $bad);
        $this->assertStatus(422, $this->post($path, ['frequency' => 'off', 'email' => ['crafted']]));
        self::assertSame('daily', $subs->get((int) $member['id'], 'thread', $thread['thread_id'])['frequency']);

        self::assertStringContainsString('value="weekly" selected', $bad->body());
        $this->assertRedirect($this->post($path, ['frequency' => 'daily']), '/settings/notifications');
        self::assertSame('off', $subs->effectiveForThread((int) $member['id'], $thread['thread_id'], (int) $board['id'])['frequency']);
        self::assertStringContainsString('action="' . $path . '"', $this->get('/settings/notifications')->body());
        $this->assertStatus(403, $this->post($path, ['frequency' => 'off'], false));
        $this->actingAs($other); $this->assertStatus(404, $this->post($path, ['frequency' => 'off']));
    }

    public function test_legacy_validation_keeps_drafts_on_thread_and_settings_fallbacks(): void
    {
        $member = $this->makeUser(); $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $member);
        $subs = new SubscriptionRepository($this->db);
        $subs->set((int) $member['id'], 'thread', $thread['thread_id'], true, true, 'daily');
        $this->actingAs($member);
        $threadPage = $this->post('/t/' . $thread['thread_id'] . '/subscribe', ['frequency' => 'weekly', 'email' => '1']);
        $this->assertStatus(422, $threadPage);
        // On the topic the channel draft is kept; the frequency nobody can see
        // or correct there falls back to the saved one beside its error.
        self::assertStringContainsString('Choose Instant, Daily, or Off.', $threadPage->body());
        self::assertStringContainsString('<input type="hidden" name="frequency" value="daily">', $threadPage->body());
        self::assertStringNotContainsString('value="weekly"', $threadPage->body());
        self::assertStringContainsString('name="email" value="1" checked', $threadPage->body());
        self::assertStringNotContainsString('name="in_app" value="1" checked', $threadPage->body());
        $this->db->run("UPDATE boards SET visibility = 'private' WHERE id = ?", [$board['id']]);
        foreach (['/t/' . $thread['thread_id'] . '/subscribe', '/b/' . $board['id'] . '/subscribe'] as $path) {
            $page = $this->post($path, ['frequency' => 'weekly', 'in_app' => '1']);
            $this->assertStatus(422, $page);
            self::assertStringContainsString('value="weekly" selected', $page->body());
            self::assertStringContainsString('Notification settings', $page->body());
        }
    }

    /** @return array{0:array,1:array,2:array,3:SubscriptionRepository} */
    private function assignedPrivateBoardSubscriptions(): array
    {
        $moderator = $this->makeUser(['role' => 'moderator']);
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory(), ['name' => 'Private board subscription']);
        $thread = $this->makeThread($board, $author, 'Assigned moderator readable thread');
        $this->db->run("UPDATE boards SET visibility = 'private' WHERE id = ?", [$board['id']]);
        (new \App\Repository\BoardModeratorRepository($this->db))->assign((int) $board['id'], (int) $moderator['id']);
        $subs = new SubscriptionRepository($this->db);
        $subs->set((int) $moderator['id'], 'board', (int) $board['id'], true, true, 'daily');
        $subs->set((int) $moderator['id'], 'thread', $thread['thread_id'], true, true, 'daily');
        $this->actingAs($moderator);
        return [$moderator, $board, $thread, $subs];
    }

    public function test_assigned_nonmember_private_board_off_returns_to_accessible_settings(): void
    {
        [$moderator, $board, $thread, $subs] = $this->assignedPrivateBoardSubscriptions();
        $this->assertStatus(404, $this->get('/c/' . $board['slug']));
        $this->assertStatus(200, $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']));
        $response = $this->post('/b/' . $board['id'] . '/subscribe', ['frequency' => 'off']);
        $this->assertRedirect($response, '/settings/notifications');
        $this->assertStatus(200, $this->get('/settings/notifications'));
        $row = $subs->get((int) $moderator['id'], 'board', (int) $board['id']);
        self::assertSame('off', $row['frequency']);
        self::assertSame(0, (int) $row['in_app_enabled']);
        self::assertSame(0, (int) $row['email_enabled']);
    }

    public function test_assigned_nonmember_board_escalation_denied_while_thread_assignment_is_readable(): void
    {
        [$moderator, $board, $thread, $subs] = $this->assignedPrivateBoardSubscriptions();
        $row = $subs->get((int) $moderator['id'], 'board', (int) $board['id']);
        foreach (['/b/' . $board['id'] . '/subscribe', '/settings/notifications/subscriptions/' . $row['id']] as $path) {
            $this->assertStatus(404, $this->post($path, ['frequency' => 'instant', 'in_app' => '1', 'email' => '1']));
            self::assertSame('daily', $subs->get((int) $moderator['id'], 'board', (int) $board['id'])['frequency']);
        }
        $this->assertRedirect($this->post('/t/' . $thread['thread_id'] . '/subscribe', [
            'frequency' => 'instant', 'in_app' => '1', 'email' => '1',
        ]), '/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        self::assertSame('instant', $subs->get((int) $moderator['id'], 'thread', $thread['thread_id'])['frequency']);
    }

    public function test_subscription_labels_distinguish_private_board_and_thread_read_authority(): void
    {
        [$moderator, $board, $thread, $subs] = $this->assignedPrivateBoardSubscriptions();
        $rows = array_column($subs->listForUserWithContext((int) $moderator['id']), null, 'target_type');
        self::assertSame(0, (int) $rows['board']['available']);
        self::assertNull($rows['board']['board_slug']);
        self::assertSame('Unavailable subscription', $rows['board']['board_name']);
        self::assertSame(1, (int) $rows['thread']['available']);
        self::assertSame($thread['slug'], $rows['thread']['thread_slug']);
        $response = $this->get('/settings/notifications');
        $this->assertStatus(200, $response);
        self::assertStringContainsString('Unavailable subscription', $response->body());
        self::assertStringContainsString('href="/t/' . $thread['thread_id'] . '-' . $thread['slug'] . '"', $response->body());
        // Real membership authorizes the board row again, matching BoardController.
        $this->db->run('INSERT INTO board_members (board_id, user_id) VALUES (?, ?)', [$board['id'], $moderator['id']]);
        $rows = array_column($subs->listForUserWithContext((int) $moderator['id']), null, 'target_type');
        self::assertSame(1, (int) $rows['board']['available']);
        $this->assertStatus(200, $this->get('/c/' . $board['slug']));
    }
}
