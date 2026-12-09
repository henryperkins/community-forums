<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\AttachmentRepository;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\TestCase;

/**
 * Real child PHP requests have separate DB connections, login sessions and
 * transactions. Barriers make both requests reach the nominated SQL before the
 * winner can commit. The observer reads committed rows outside the test wrapper.
 */
final class AppComposerCommittedRaceTest extends TestCase
{
    private string $dir;
    private array $children = [];

    private function committedFixture(callable $exercise): void
    {
        $this->withoutHarnessTransaction(function () use ($exercise): void {
            $category = $this->makeCategory('Composer concurrency');
            $board = $this->makeBoard($category);
            $author = $this->makeAdmin();
            $recipient = $this->makeUser();
            $ids = [$author['id'], $recipient['id']];
            $this->dir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'rb-composer-' . bin2hex(random_bytes(12));
            mkdir($this->dir);
            try {
                $exercise($board, $author, $recipient, $category);
            } finally {
                foreach ($this->children as $child) {
                    if (is_resource($child)) { proc_terminate($child); proc_close($child); }
                }
                foreach (glob($this->dir . DIRECTORY_SEPARATOR . '*') ?: [] as $file) { unlink($file); }
                rmdir($this->dir);
                $this->db->run('DELETE FROM moderation_log WHERE actor_id IN (?, ?)', $ids);
                $this->db->run('DELETE FROM attachments WHERE user_id IN (?, ?)', $ids);
                $this->db->run('DELETE FROM posts WHERE user_id IN (?, ?)', $ids);
                $this->db->run('DELETE FROM threads WHERE user_id IN (?, ?)', $ids);
                $this->db->run('DELETE FROM boards WHERE category_id = ?', [$category]);
                $this->db->run('DELETE FROM categories WHERE id = ?', [$category]);
                $this->db->run('DELETE FROM users WHERE id IN (?, ?)', $ids);
            }
        });
    }

    private function launch(array $user, string $path, array $payload, string $point): string
    {
        $this->actingAs($user);
        $prefix = $this->dir . DIRECTORY_SEPARATOR . count($this->children);
        $child = proc_open([PHP_BINARY, dirname(__DIR__, 2) . '/Support/composer-race-request.php'], [
            0 => ['pipe', 'r'], 1 => ['file', $prefix . '.out', 'w'], 2 => ['file', $prefix . '.err', 'w'],
        ], $pipes);
        self::assertIsResource($child);
        $this->children[$prefix] = $child;
        // The test configuration and each session's credentials go only through
        // the child's stdin. The child never reads a default DB name or a .env.
        fwrite($pipes[0], json_encode([
            'db' => $GLOBALS['__RB_TEST_DBCONFIG'], 'config' => $this->config->all(),
            'point' => $point, 'ready' => $prefix . '.ready', 'go' => $prefix . '.go',
            'path' => $path, 'payload' => ['_token' => $this->csrfToken()] + $payload, 'cookies' => $this->cookies,
        ], JSON_THROW_ON_ERROR));
        fclose($pipes[0]);
        return $prefix;
    }

    private function ready(string $prefix): void
    {
        $until = microtime(true) + 15;
        while (!is_file($prefix . '.ready') && microtime(true) < $until && proc_get_status($this->children[$prefix])['running']) { usleep(10000); }
        self::assertFileExists($prefix . '.ready', 'Request did not reach its SQL barrier. ' . file_get_contents($prefix . '.err') . file_get_contents($prefix . '.out'));
    }

    private function finish(string $prefix): array
    {
        $until = microtime(true) + 25;
        do {
            $status = proc_get_status($this->children[$prefix]);
            if (!$status['running']) { break; }
            usleep(10000);
        } while (microtime(true) < $until);
        self::assertFalse($status['running'], 'Timed out finishing the concurrent request');
        proc_close($this->children[$prefix]);
        unset($this->children[$prefix]);
        self::assertSame('', file_get_contents($prefix . '.err'));
        $result = json_decode(file_get_contents($prefix . '.out'), true, flags: JSON_THROW_ON_ERROR);
        self::assertTrue($result['barrier']);
        return $result;
    }

    /** @return array{array,array} responses to concurrent requests from different sessions */
    private function overlap(array $author, string $path, array $first, array $second, string $point): array
    {
        $a = $this->launch($author, $path, $first, $point);
        $b = $this->launch($author, $path, $second, $point);
        $this->ready($a);
        $this->ready($b);
        self::assertNotSame(file_get_contents($a . '.ready'), file_get_contents($b . '.ready'));
        touch($a . '.go');
        touch($b . '.go');
        return [$this->finish($a), $this->finish($b)];
    }

    public static function writeModes(): array
    {
        return [['edit', false], ['edit', true], ['topic', false], ['topic', true], ['reply', false], ['reply', true]];
    }

    #[DataProvider('writeModes')]
    public function test_overlapping_same_key_writes_commit_only_the_winners_payload(string $operation, bool $changed): void
    {
        $this->committedFixture(function (array $board, array $author, array $recipient) use ($operation, $changed): void {
            $thread = $this->makeThread($board, $author, 'Committed topic', 'Initial correction base');
            $attachment = (new AttachmentRepository($this->db))->create([
                'user_id' => $author['id'], 'storage_key' => 'composer-test-' . bin2hex(random_bytes(8)),
                'sha256' => str_repeat('a', 64), 'mime' => 'image/png', 'size_bytes' => 8,
            ]);
            $text = 'Hello @' . $recipient['username'] . ' ![image](/media/' . $attachment . ')';
            $payload = ['body' => $text, 'idempotency_key' => 'concurrent-attempt'];
            $path = match ($operation) {
                'topic' => '/threads',
                'edit' => '/posts/' . $thread['post_id'] . '/edit',
                'reply' => '/t/' . $thread['thread_id'] . '/reply',
            };
            if ($operation === 'topic') { $payload += ['board_id' => $board['id'], 'title' => 'Racing writers']; }
            if ($operation === 'edit') { $payload['edit_base'] = $this->editBase($thread['post_id']); }
            $changedText = $text . ' amended';
            $other = $changed ? (['body' => $changedText] + $payload) : $payload;
            [$a, $b] = $this->overlap($author, $path, $payload, $other, $operation);
            $statuses = [$a['status'], $b['status']];
            sort($statuses);
            self::assertSame($changed ? [303, $operation === 'edit' ? 409 : 422] : [303, 303], $statuses);
            if (!$changed) { self::assertSame($a['location'], $b['location']); }
            $winnerBody = $a['status'] === 303 ? $text : $other['body'];
            $rows = $this->db->fetchAll('SELECT id, body FROM posts WHERE user_id = ? AND body IN (?, ?)', [$author['id'], $text, $changedText]);
            self::assertCount(1, $rows);
            self::assertSame($winnerBody, $rows[0]['body']);
            self::assertSame(1, (int) $this->db->fetchValue('SELECT COUNT(*) FROM submission_idempotency WHERE user_id = ?', [$author['id']]));
            self::assertSame((int) $rows[0]['id'], (int) $this->db->fetchValue('SELECT post_id FROM attachments WHERE id = ? AND status = ?', [$attachment, 'finalized']));
            self::assertSame(1, $a['writes']['attachment_update'] + $b['writes']['attachment_update']);
            self::assertSame($operation === 'edit' ? 1 : 0, $a['writes']['post_update'] + $b['writes']['post_update']);
            self::assertSame(1, (int) $this->db->fetchValue("SELECT COUNT(*) FROM notifications WHERE type = 'mention' AND user_id = ? AND post_id = ?", [$recipient['id'], $rows[0]['id']]));
            self::assertSame($operation === 'topic' ? 2 : 1, (int) $this->db->fetchValue('SELECT thread_count FROM boards WHERE id = ?', [$board['id']]));
            self::assertSame($operation === 'reply' ? 1 : 0, (int) $this->db->fetchValue('SELECT reply_count FROM threads WHERE id = ?', [$thread['thread_id']]));
        });
    }


    public static function crossTargets(): array { return [['topic'], ['reply'], ['edit']]; }

    #[DataProvider('crossTargets')]
    public function test_a_shared_key_cannot_acknowledge_two_concurrent_authorized_targets(string $operation): void
    {
        $this->committedFixture(function (array $board, array $author, array $recipient, int $category) use ($operation): void {
            $other = $this->makeBoard($category);
            $targets = [$this->makeThread($board, $author, 'Target one'), $this->makeThread($other, $author, 'Target two')];
            $children = [];
            foreach ($targets as $i => $thread) {
                $payload = ['body' => 'One cross-target request', 'idempotency_key' => 'cross-target-race'];
                $path = match ($operation) {
                    'topic' => '/threads',
                    'edit' => '/posts/' . $thread['post_id'] . '/edit',
                    'reply' => '/t/' . $thread['thread_id'] . '/reply',
                };
                if ($operation === 'topic') { $payload += ['board_id' => [$board, $other][$i]['id'], 'title' => 'Topic claim']; }
                if ($operation === 'edit') { $payload['edit_base'] = $this->editBase($thread['post_id']); }
                $children[] = $this->launch($author, $path, $payload, $operation);
            }
            foreach ($children as $child) { $this->ready($child); }
            foreach ($children as $child) { touch($child . '.go'); }
            $statuses = array_column(array_map($this->finish(...), $children), 'status');
            sort($statuses);
            self::assertSame([303, $operation === 'edit' ? 409 : 422], $statuses);
            self::assertSame(1, (int) $this->db->fetchValue('SELECT COUNT(*) FROM posts WHERE user_id = ? AND body = ?', [$author['id'], 'One cross-target request']));
            self::assertSame(1, (int) $this->db->fetchValue('SELECT COUNT(*) FROM submission_idempotency WHERE user_id = ?', [$author['id']]));
        });
    }


    public function test_membership_withdrawn_before_the_edit_lock_prevents_the_write_and_comparison(): void
    {
        $this->committedFixture(function (array $board, array $admin, array $member): void {
            $members = new \App\Repository\BoardMemberRepository($this->db);
            $this->db->run("UPDATE boards SET visibility = 'private' WHERE id = ?", [$board['id']]);
            $members->add($board['id'], $member['id'], $admin['id']);
            $topic = $this->makeThread($board, $member, 'Protected original', 'Protected committed sentinel');
            $post = (int) $topic['post_id'];
            $payload = ['body' => 'Attempt from a previously authorized tab', 'edit_base' => $this->editBase($post), 'idempotency_key' => 'withdraw-before-write'];
            $child = $this->launch($member, '/posts/' . $post . '/edit', $payload, 'edit');
            $this->ready($child);
            $members->remove($board['id'], $member['id']);
            touch($child . '.go');
            $response = $this->finish($child);
            self::assertSame(404, $response['status']);
            self::assertFalse($response['disclosed']);
            self::assertSame(0, $response['writes']['post_update']);
            self::assertSame('Protected committed sentinel', $this->posts()->find($post)['body']);
            self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM submission_idempotency WHERE user_id = ?', [$member['id']]));
        });
    }

    public static function responseOutcomes(): array { return [['saved'], ['replayed'], ['validation'], ['conflict']]; }

    #[DataProvider('responseOutcomes')]
    public function test_move_between_the_transaction_and_response_gates_every_render_or_redirect(string $outcome): void
    {
        $this->committedFixture(function (array $board, array $admin, array $owner, int $category) use ($outcome): void {
            $original = $this->makeThread($board, $owner, 'Public original topic', 'Protected committed sentinel');
            $private = $this->makeBoard($category, ['visibility' => 'private']);
            $destination = $this->makeThread($private, $admin, 'Private new home', 'Hidden discussion body');
            $post = (int) $original['post_id'];
            $path = '/posts/' . $post . '/edit';
            $payload = ['body' => 'Protected committed sentinel changed', 'edit_base' => $this->editBase($post), 'idempotency_key' => 'before-move'];
            if ($outcome === 'replayed') {
                $this->actingAs($owner);
                $this->assertRedirect($this->post($path, $payload));
            } elseif ($outcome === 'validation') {
                $payload['body'] = '';
            } elseif ($outcome === 'conflict') {
                unset($payload['edit_base']);
            }
            $child = $this->launch($owner, $path, $payload, 'response');
            $this->ready($child);
            $this->db->run('UPDATE posts SET thread_id = ? WHERE id = ?', [$destination['thread_id'], $post]);
            touch($child . '.go');
            $response = $this->finish($child);
            self::assertSame(404, $response['status']);
            self::assertNull($response['location']);
            self::assertFalse($response['disclosed']);
            self::assertSame(in_array($outcome, ['saved', 'replayed'], true) ? 'Protected committed sentinel changed' : 'Protected committed sentinel', $this->posts()->find($post)['body']);
        });
    }
}
