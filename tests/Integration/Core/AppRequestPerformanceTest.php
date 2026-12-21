<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Request;
use App\Core\Response;
use App\Repository\SettingRepository;
use App\Repository\ThreadUserRepository;
use Tests\Support\TestCase;

final class AppRequestPerformanceTest extends TestCase
{
    private function install(): void
    {
        $this->makeAdmin(['username' => 'performanceadmin']);
        (new SettingRepository($this->db))->set('installed_at', '2026-09-20 00:00:00');
    }

    /** Measure only kernel queries, excluding the test client's CSRF refresh. */
    private function measured(string $path, string $method = 'GET', array $body = []): Response
    {
        $this->db->resetMetrics();
        return $this->app->handle(new Request($method, $path, [], $body, $this->cookies, [
            'REMOTE_ADDR' => '127.0.0.1', 'HTTP_USER_AGENT' => 'phpunit',
        ]));
    }

    public function test_home_and_thread_round_trips_stay_bounded(): void
    {
        $this->install();
        $author = $this->makeUser(['username' => 'performanceauthor']);
        $viewer = $this->makeUser(['username' => 'performancereader']);
        $this->users()->updateLastSeen((int) $viewer['id']);
        $board = $this->makeBoard($this->makeCategory('Performance'), ['slug' => 'performance']);
        $thread = $this->makeThread($board, $author, 'Performance fixture', 'A **public** post.');
        $path = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];

        // Guest home reads settings, categories, boards, directory topic signals,
        // theme state, public presence and the enabled public Primary tags for the rail.
        // The thread also loads its enabled workflow/intelligence/poll surfaces, and
        // for a member on a topic's last page the next unread topic (thread-view
        // audit O3, ADR 0076): one query whatever the Inbox holds.
        foreach (['guest' => [7, 27], 'member' => [19, 52]] as $viewerType => [$homeBudget, $threadBudget]) {
            if ($viewerType === 'member') {
                $this->actingAs($viewer);
            }
            foreach (['/' => $homeBudget, $path => $threadBudget] as $route => $budget) {
                $response = $this->measured($route);
                self::assertSame(200, $response->status());
                self::assertLessThanOrEqual($budget, $this->db->metrics()['queries'], $viewerType . ' ' . $route);
            }
        }

        // Repeat the same first visit. Opening the topic above left a cursor,
        // and loading that existing context has its own cost.
        $this->db->run('DELETE FROM thread_user WHERE user_id = ? AND thread_id = ?', [$viewer['id'], $thread['thread_id']]);
        $this->addUnreadTopic($board, $author, $viewer);
        $response = $this->measured($path);
        self::assertLessThanOrEqual(52, $this->db->metrics()['queries']);
        self::assertStringContainsString('class="thread-next-count">(1 new)', $response->body());
    }

    private function addUnreadTopic(array $board, array $author, array $viewer): void
    {
        $other = $this->makeThread($board, $author, 'Another unread topic');
        (new ThreadUserRepository($this->db))->markUnread((int) $viewer['id'], (int) $other['thread_id']);
    }

    public function test_poll_and_preview_queries_do_not_include_the_html_shell(): void
    {
        $this->install();
        $viewer = $this->makeUser(['username' => 'performanceviewer']);
        $this->users()->updateLastSeen((int) $viewer['id']);
        $this->actingAs($viewer);

        // The bell now carries the Messages count: one bounded unread query.
        foreach (['/presence' => 6, '/notifications/bell' => 10] as $path => $budget) {
            $response = $this->measured($path);
            self::assertSame(200, $response->status());
            self::assertSame('application/json; charset=UTF-8', $response->getHeader('Content-Type'));
            self::assertLessThanOrEqual($budget, $this->db->metrics()['queries'], $path);
            self::assertNull($response->getHeader('Link'));
        }

        $preview = $this->measured('/composer/preview', 'POST', [
            '_token' => $this->csrfToken(), 'body' => '**Preview**',
        ]);
        self::assertSame(200, $preview->status());
        self::assertStringContainsString('<strong>Preview</strong>', $preview->body());
        self::assertLessThanOrEqual(6, $this->db->metrics()['queries']);
    }

    public function test_unread_context_links_do_not_add_queries_per_item(): void
    {
        $this->install();
        $author = $this->makeUser();
        $viewer = $this->makeUser();
        $this->users()->updateLastSeen((int) $viewer['id']);
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $author);
        $threadId = (int) $thread['thread_id'];
        $opId = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$threadId]);
        $replies = [];
        for ($i = 1; $i <= 6; $i++) {
            $replies[] = $this->posting()->reply($this->userEntity($author), $threadId, ['body' => 'Unread context item ' . $i]);
        }
        $this->addUnreadTopic($board, $author, $viewer);
        $this->actingAs($viewer);
        $counts = [];
        foreach ([$replies[4] => [$replies[5]], $opId => $replies] as $cursor => $expectedItems) {
            $this->db->run(
                'INSERT INTO thread_user (user_id, thread_id, last_read_post_id) VALUES (?, ?, ?)
                 ON DUPLICATE KEY UPDATE last_read_post_id = VALUES(last_read_post_id)',
                [$viewer['id'], $threadId, $cursor],
            );
            $response = $this->measured('/t/' . $threadId . '-' . $thread['slug']);
            $counts[] = $this->db->metrics()['queries'];
            self::assertSame(200, $response->status());
            self::assertStringContainsString('class="thread-next-count">(1 new)', $response->body());
            foreach ($expectedItems as $postId) {
                self::assertStringContainsString('href="#p' . $postId . '"', $response->body());
            }
            self::assertSame((int) $replies[5], (int) $this->db->fetchValue(
                'SELECT last_read_post_id FROM thread_user WHERE user_id = ? AND thread_id = ?',
                [$viewer['id'], $threadId],
            ));
        }
        self::assertSame($counts[0], $counts[1], 'One and six unread items must use the same number of database exchanges.');
        // Both the Messages badge and Primary rail tags cost one query per page, and
        // so does the next unread topic on a topic's last page (O3, ADR 0076).
        self::assertLessThanOrEqual(56, $counts[1]);
    }

    public function test_cookie_free_guest_reads_and_guest_forms_keep_csrf_protection(): void
    {
        $this->install();
        $home = $this->get('/');
        self::assertSame(200, $home->status());
        self::assertSame([], $home->cookieHeaders());
        self::assertSame([], $this->get('/presence')->cookieHeaders());

        $login = $this->get('/login');
        self::assertSame(200, $login->status());
        self::assertNotEmpty($login->cookieHeaders());
        self::assertNotEmpty($this->csrfToken());
        $invalid = $this->post('/login', ['email' => 'missing@example.test', 'password' => 'incorrect']);
        // A valid token reaches login validation; it is not a CSRF rejection.
        self::assertSame(422, $invalid->status());
        self::assertSame(403, $this->post('/login', [], false)->status());
    }

    public function test_json_endpoint_errors_still_render_the_complete_shell(): void
    {
        $this->install();
        $settings = new SettingRepository($this->db);
        $settings->set('site_name', 'Performance Community');
        $settings->set('features', ['presence' => false]);
        $disabled = $this->get('/presence');
        self::assertSame(404, $disabled->status());
        self::assertStringContainsString('Performance Community', $disabled->body());
        self::assertStringContainsString('<!doctype html>', $disabled->body());

        $invalidCsrf = $this->post('/composer/preview', [], false);
        self::assertSame(403, $invalidCsrf->status());
        self::assertStringContainsString('Performance Community', $invalidCsrf->body());
        self::assertNotNull($invalidCsrf->getHeader('Content-Security-Policy'));
    }

    public function test_reused_kernel_does_not_keep_settings_or_permissions_between_requests(): void
    {
        $this->install();
        $settings = new SettingRepository($this->db);
        $settings->set('site_name', 'Before update');
        self::assertStringContainsString('Before update', $this->get('/')->body());
        $settings->set('site_name', 'After update');
        $settings->set('features', ['presence' => false]);
        self::assertStringContainsString('After update', $this->get('/')->body());
        self::assertSame(404, $this->get('/presence')->status());
    }

    public function test_html_preloads_the_same_public_assets_that_the_page_uses(): void
    {
        $this->install();
        $response = $this->get('/');
        $links = (string) $response->getHeader('Link');
        self::assertNotSame('', $links);
        preg_match_all('/<link rel="stylesheet" href="([^"]+)"/', $response->body(), $styles);
        foreach (array_slice($styles[1], 0, 3) as $url) {
            self::assertStringContainsString('<' . html_entity_decode($url) . '>; rel=preload; as=style', $links);
        }
        self::assertMatchesRegularExpression('/; rel=preload; as=script/', $links);
        self::assertStringNotContainsString('as=font', $links);
        self::assertStringNotContainsString('imladris', $links);
        self::assertStringNotContainsString('/theme/', $links);
        self::assertNull($this->get('/healthz')->getHeader('Link'));
    }

    public function test_session_touch_is_throttled_without_extending_expiry_or_revocation(): void
    {
        $this->install();
        $viewer = $this->makeUser(['username' => 'sessionperformance']);
        $this->actingAs($viewer);
        $id = hash('sha256', $this->cookies['rb_session']);
        $recent = gmdate('Y-m-d H:i:s', time() - 20);
        $this->db->run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', [$recent, $id]);

        self::assertSame(200, $this->get('/notifications/bell')->status());
        self::assertSame($recent, $this->db->fetchValue('SELECT last_seen_at FROM sessions WHERE id = ?', [$id]));

        $stale = gmdate('Y-m-d H:i:s', time() - 120);
        $this->db->run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', [$stale, $id]);
        self::assertSame(200, $this->get('/notifications/bell')->status());
        self::assertNotSame($stale, $this->db->fetchValue('SELECT last_seen_at FROM sessions WHERE id = ?', [$id]));

        $this->db->run('UPDATE sessions SET revoked_at = UTC_TIMESTAMP() WHERE id = ?', [$id]);
        self::assertSame(302, $this->get('/notifications/bell')->status());
        $this->db->run('UPDATE sessions SET revoked_at = NULL, expires_at = ? WHERE id = ?', [$stale, $id]);
        self::assertSame(302, $this->get('/notifications/bell')->status());
    }
}
