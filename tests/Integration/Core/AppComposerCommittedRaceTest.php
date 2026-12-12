<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\AttachmentRepository;
use App\Repository\WebhookRepository;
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
    private int $nextChild = 0;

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
                // Delivery jobs outlive their users. Remove only this fixture's
                // committed jobs so a later worker test cannot consume them.
                $this->db->run('DELETE FROM email_deliveries WHERE user_id IN (?, ?)', $ids);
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

    private function launch(array $user, string $path, array $payload, string $point, ?string $capabilitiesMode = null): string
    {
        $this->actingAs($user);
        // A finished child leaves its barrier files until fixture teardown.
        $prefix = $this->dir . DIRECTORY_SEPARATOR . $this->nextChild++;
        $child = proc_open([PHP_BINARY, dirname(__DIR__, 2) . '/Support/composer-race-request.php'], [
            0 => ['pipe', 'r'], 1 => ['file', $prefix . '.out', 'w'], 2 => ['file', $prefix . '.err', 'w'],
        ], $pipes);
        self::assertIsResource($child);
        $this->children[$prefix] = $child;
        // The test configuration and each session's credentials go only through
        // the child's stdin. The child never reads a default DB name or a .env.
        $config = $this->config->all();
        if ($capabilitiesMode !== null) { $config['capabilities']['mode'] = $capabilitiesMode; }
        fwrite($pipes[0], json_encode([
            'db' => $GLOBALS['__RB_TEST_DBCONFIG'], 'config' => $config,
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

    public function test_two_overlapping_moderators_only_commit_one_state_change_per_intent(): void
    {
        $this->committedFixture(function (array $board, array $admin, array $mod): void {
            (new \App\Repository\BoardModeratorRepository($this->db))->assign((int) $board['id'], (int) $mod['id']);
            $id = $this->makeThread($board, $admin)['thread_id'];
            foreach (['pin' => 'pinned', 'lock' => 'locked'] as $action => $field) {
                foreach (['1', '0'] as $desired) {
                    $path = "/mod/t/$id/$action";
                    $a = $this->launch($admin, $path, [$field => $desired], 'topic_tool');
                    $b = $this->launch($mod, $path, [$field => $desired], 'topic_tool');
                    $this->ready($a);
                    $this->ready($b);
                    touch($a . '.go');
                    touch($b . '.go');
                    foreach ([$a, $b] as $request) {
                        self::assertSame(303, $this->finish($request)['status']);
                    }
                    self::assertSame((int) $desired, (int) $this->threads()->find($id)['is_' . $field]);
                    self::assertSame(1, (int) $this->db->fetchValue(
                        "SELECT COUNT(*) FROM moderation_log WHERE target_type = 'thread' AND target_id = ? AND action = ?",
                        [$id, $desired === '1' ? $action : 'un' . $action],
                    ));
                }
            }
        });
    }

    public function test_answer_acceptance_and_split_serialize_in_both_orders(): void
    {
        $this->committedFixture(function (array $board, array $admin, array $author): void {
            $id = $this->makeThread($board, $admin)['thread_id'];
            $reply = $this->posting()->reply($this->userEntity($author), $id, ['body' => 'A useful answer']);
            $path = "/mod/t/$id/split";
            $payload = ['title' => 'New discussion', 'post_ids' => [$reply]];
            $accept = "/posts/$reply/accept";

            // Both requests reached the server. Accept commits just before
            // the pending split acquires the source topic.
            $split = $this->launch($admin, $path, $payload, 'topic_tool');
            $this->ready($split);
            $this->actingAs($admin);
            $this->assertRedirect($this->post($accept, ['thread_id' => $id]));
            touch($split . '.go');
            self::assertSame(422, $this->finish($split)['status']);
            self::assertSame($reply, (int) $this->threads()->find($id)['accepted_answer_post_id']);
            self::assertSame(5, (int) $this->users()->find($author['id'])['reputation']);

            // Now the acceptance request already resolved its post, but the
            // post moves before it obtains the thread lock.
            $this->assertRedirect($this->post("/t/$id/unaccept"));
            $mark = $this->launch($admin, $accept, ['thread_id' => $id], 'topic_tool');
            $this->ready($mark);
            $this->actingAs($admin);
            $this->assertRedirect($this->post($path, $payload));
            touch($mark . '.go');
            self::assertSame(404, $this->finish($mark)['status']);
            self::assertNotSame($id, (int) $this->posts()->find($reply)['thread_id']);
            self::assertNull($this->threads()->find($id)['accepted_answer_post_id']);
            self::assertSame('open', $this->threads()->find($id)['status']);
            self::assertSame(0, (int) $this->users()->find($author['id'])['reputation']);
        });
    }

    public function test_a_move_after_acceptance_cannot_queue_a_solved_event_for_the_previous_board(): void
    {
        $this->committedFixture(function (array $board, array $admin, array $author, int $category): void {
            $destination = $this->makeBoard($category);
            $id = (int) $this->makeThread($board, $admin)['thread_id'];
            $reply = $this->posting()->reply($this->userEntity($author), $id, ['body' => 'A useful answer']);
            $hooks = new WebhookRepository($this->db);
            $hook = $hooks->insert('Solved event test', 'https://example.test/hook', '["thread.solved"]', 'svcsec_test', (int) $admin['id']);
            try {
                $mark = $this->launch($admin, "/posts/$reply/accept", ['thread_id' => $id], 'solved_event');
                $this->ready($mark);
                self::assertSame($reply, (int) $this->threads()->find($id)['accepted_answer_post_id']);
                // The answer is committed. A change of board before enqueue
                // must not send a stale board ID, even if both are public.
                $this->actingAs($admin);
                $this->assertRedirect($this->post("/mod/t/$id/move", ['board_id' => $destination['id']]));
                self::assertSame((int) $destination['id'], (int) $this->threads()->find($id)['board_id']);
                touch($mark . '.go');
                self::assertContains($this->finish($mark)['status'], [302, 303]);
                self::assertSame(0, (int) $this->db->fetchValue(
                    'SELECT COUNT(*) FROM webhook_deliveries WHERE webhook_id = ?', [$hook],
                ));
            } finally {
                $hooks->delete($hook);
            }
        });
    }

    public function test_competing_poll_forms_keep_one_ballot_and_return_the_other_draft(): void
    {
        $this->committedFixture(function (array $board, array $admin): void {
            $id = $this->makeThread($board, $admin)['thread_id'];
            $ballots = [
                ['question' => 'Which month?', 'options' => "March\nApril"],
                ['question' => 'Which day?', 'options' => "Saturday\nSunday"],
            ];
            $requests = $this->overlap($admin, "/t/$id/poll", $ballots[0], $ballots[1], 'topic_tool');
            $statuses = array_column($requests, 'status');
            self::assertEqualsCanonicalizing([303, 422], $statuses);
            $winner = array_search(303, $statuses, true);
            $other = 1 - $winner;
            self::assertStringContainsString('Your poll draft', $requests[$other]['body']);
            self::assertStringContainsString($ballots[$other]['question'], $requests[$other]['body']);
            self::assertStringContainsString($ballots[$other]['options'], $requests[$other]['body']);
            $polls = $this->db->fetchAll('SELECT id, question FROM polls WHERE thread_id = ?', [$id]);
            self::assertCount(1, $polls);
            self::assertSame($ballots[$winner]['question'], $polls[0]['question']);
            $options = $this->db->fetchAll('SELECT body FROM poll_options WHERE poll_id = ? ORDER BY position', [$polls[0]['id']]);
            self::assertSame(explode("\n", $ballots[$winner]['options']), array_column($options, 'body'));
        });
    }

    public function test_archiving_while_a_poll_post_waits_blocks_the_pending_write(): void
    {
        $this->committedFixture(function (array $board, array $admin): void {
            $id = $this->makeThread($board, $admin)['thread_id'];
            $poll = $this->launch($admin, "/t/$id/poll", ['question' => 'When?', 'options' => "Today\nTomorrow"], 'topic_tool');
            $this->ready($poll);
            $this->boards()->setArchived((int) $board['id'], true);
            touch($poll . '.go');
            self::assertSame(403, $this->finish($poll)['status']);
            self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM polls WHERE thread_id = ?', [$id]));
        });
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

    #[DataProvider('crossTargets')]
    public function test_concurrent_distinct_users_and_keys_both_commit_without_idempotency_deadlock(string $operation): void
    {
        $this->committedFixture(function (array $board, array $firstUser, array $secondUser, int $category) use ($operation): void {
            $otherBoard = $this->makeBoard($category);
            $firstTopic = $this->makeThread($board, $firstUser, 'First concurrent topic', 'First original');
            $secondTopic = $this->makeThread($otherBoard, $secondUser, 'Second concurrent topic', 'Second original');
            $pairs = [
                [$firstUser, $board, $firstTopic, 'distinct-key-one', 'First user simultaneous write'],
                [$secondUser, $otherBoard, $secondTopic, 'distinct-key-two', 'Second user simultaneous write'],
            ];
            $children = [];
            foreach ($pairs as [$actor, $targetBoard, $topic, $key, $body]) {
                $payload = ['body' => $body, 'idempotency_key' => $key];
                $path = match ($operation) {
                    'topic' => '/threads',
                    'reply' => '/t/' . $topic['thread_id'] . '/reply',
                    'edit' => '/posts/' . $topic['post_id'] . '/edit',
                };
                if ($operation === 'topic') { $payload += ['board_id' => $targetBoard['id'], 'title' => 'Distinct ' . $key]; }
                if ($operation === 'edit') { $payload['edit_base'] = $this->editBase($topic['post_id']); }
                $children[] = $this->launch($actor, $path, $payload, 'idempotency_insert');
            }
            foreach ($children as $child) { $this->ready($child); }
            foreach ($children as $child) { touch($child . '.go'); }
            $responses = array_map($this->finish(...), $children);
            self::assertSame([303, 303], array_column($responses, 'status'));
            foreach ($pairs as [$actor, , , $key, $body]) {
                self::assertSame(1, (int) $this->db->fetchValue('SELECT COUNT(*) FROM posts WHERE user_id = ? AND body = ?', [$actor['id'], $body]));
                self::assertSame(1, (int) $this->db->fetchValue('SELECT COUNT(*) FROM submission_idempotency WHERE user_id = ? AND idem_key = ?', [$actor['id'], hash('sha256', $key)]));
            }
        });
    }

    public static function deleteActors(): array
    {
        return ['owner delete' => [true], 'moderator delete' => [false]];
    }

    #[DataProvider('deleteActors')]
    public function test_edit_racing_delete_never_deadlocks_with_500(bool $ownerDeletes): void
    {
        $this->committedFixture(function (array $board, array $admin, array $member) use ($ownerDeletes): void {
            $topic = $this->makeThread($board, $admin, 'Edit vs delete topic', 'Opening post');
            $replyId = $this->posting()->reply($this->userEntity($member), (int) $topic['thread_id'], ['body' => 'Reply before race']);
            $edit = $this->launch($member, '/posts/' . $replyId . '/edit', [
                'body' => 'Reply edited during delete race',
                'edit_base' => $this->editBase($replyId),
                'idempotency_key' => 'edit-vs-delete-' . ($ownerDeletes ? 'owner' : 'mod'),
            ], 'edit');
            $delete = $this->launch(
                $ownerDeletes ? $member : $admin,
                '/posts/' . $replyId . '/delete',
                $ownerDeletes ? ['confirm' => '1'] : ['reason' => 'Concurrent moderation removal'],
                'edit',
            );
            $this->ready($edit);
            $this->ready($delete);
            touch($edit . '.go');
            touch($delete . '.go');
            $editResult = $this->finish($edit);
            $deleteResult = $this->finish($delete);

            self::assertSame(303, $deleteResult['status']);
            self::assertContains($editResult['status'], [303, 404]);
            self::assertSame(1, (int) $this->db->fetchValue('SELECT is_deleted FROM posts WHERE id = ?', [$replyId]));
            self::assertSame(0, (int) $this->db->fetchValue('SELECT reply_count FROM threads WHERE id = ?', [$topic['thread_id']]));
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

    #[DataProvider('crossTargets')]
    public function test_binary_keys_commit_once_and_return_the_same_unambiguous_receipt_for_each_route(string $operation): void
    {
        $this->committedFixture(function (array $board, array $author) use ($operation): void {
            $topic = $this->makeThread($board, $author, 'Binary-key receipt fixture');
            $key = str_repeat(chr(255), 200);
            $path = match ($operation) {
                'topic' => '/threads',
                'reply' => '/t/' . $topic['thread_id'] . '/reply',
                'edit' => '/posts/' . $topic['post_id'] . '/edit',
            };
            $payload = ['body' => 'A durable accepted mutation', 'idempotency_key' => $key];
            if ($operation === 'topic') { $payload += ['board_id' => $board['id'], 'title' => 'Binary-key topic']; }
            if ($operation === 'edit') { $payload['edit_base'] = $this->editBase($topic['post_id']); }
            $this->actingAs($author);
            $observer = new \App\Core\Database($GLOBALS['__RB_TEST_DBCONFIG']);
            $locations = [];
            $receipts = [];
            for ($attempt = 0; $attempt < 2; $attempt++) {
                $response = $this->post($path, $payload);
                $this->assertStatus(303, $response);
                $locations[] = $response->getHeader('location');
                $page = $this->get('/t/' . $topic['thread_id'] . '-' . $topic['slug']);
                $this->assertStatus(200, $page);
                $dom = new \DOMDocument();
                $dom->loadHTML($page->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
                $receipt = json_decode((new \DOMXPath($dom))->evaluate('string(//*[@data-composer-completion]/@data-composer-completion)'), true, flags: JSON_THROW_ON_ERROR);
                self::assertSame($path, $receipt['context']);
                self::assertArrayNotHasKey('submission', $receipt);
                self::assertSame($key, base64_decode($receipt['submission_base64'], true));
                self::assertSame($observer->fetchValue('SELECT request_fingerprint FROM submission_idempotency WHERE user_id = ? AND idem_key = ?', [$author['id'], hash('sha256', $key)]), $receipt['fingerprint']);
                self::assertSame(1, (int) $observer->fetchValue('SELECT COUNT(*) FROM posts WHERE user_id = ? AND body = ?', [$author['id'], $payload['body']]));
                $receipts[] = $receipt;
            }
            self::assertSame($locations[0], $locations[1]);
            self::assertSame($receipts[0], $receipts[1]);
        });
    }

    public function test_a_concurrent_tag_disable_cannot_confirm_a_different_draft_than_the_accepted_topic(): void
    {
        $this->committedFixture(function (array $board, array $admin, array $member): void {
            $tags = new \App\Repository\TagRepository($this->db);
            $name = 'committed-tag-' . bin2hex(random_bytes(4));
            $tag = $tags->create($name, 'Concurrent tag', null, $admin['id']);
            try {
                $this->actingAs($member);
                $url = '/api/drafts/~2Fthreads';
                $fields = ['title' => 'Native checked tag', 'board_id' => (string) $board['id'], 'tag_ids' => [(string) $tag]];
                $body = 'Retain the tagged account copy.';
                $key = 'concurrent-tag-disable';
                $saved = $this->post($url, ['body' => $body, 'title' => $fields['title'],
                    'metadata' => json_encode(['submission' => $key, 'state' => ['version' => 1, 'fields' => $fields]])]);
                $this->assertStatus(200, $saved);
                $draft = json_decode($saved->body(), true, flags: JSON_THROW_ON_ERROR)['draft'];
                $child = $this->launch($member, '/threads', $fields + ['body' => $body, 'idempotency_key' => $key, 'draft_source' => $draft['id'] . ':1'], 'tag');
                $this->ready($child);
                $tags->update($tag, $name, 'Concurrent tag', null, false);
                touch($child . '.go');
                self::assertSame(303, $this->finish($child)['status']);
                $claim = (new \App\Repository\IdempotencyRepository($this->db))->findClaim($member['id'], hash('sha256', $key));
                self::assertSame(\App\Support\SubmissionFingerprint::forThread($board['id'], $fields['title'], $body, [], false), $claim['request_fingerprint']);
                self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM thread_tags WHERE thread_id = ?', [$claim['result_id']]));
                $retained = json_decode($this->get($url)->body(), true, flags: JSON_THROW_ON_ERROR)['draft'];
                self::assertSame($draft['id'], $retained['id']);
                self::assertSame($draft['revision'], $retained['revision']);
            } finally {
                $this->db->run('DELETE FROM tags WHERE id = ?', [$tag]);
            }
        });
    }

    public static function destinationChanges(): array
    {
        return [
            'topic archived' => ['topic', 'archive', 403],
            'reply archived' => ['reply', 'archive', 403],
            'topic now requires approval' => ['topic', 'approval', 303],
            'reply now requires approval' => ['reply', 'approval', 303],
            'reply topic newly held' => ['reply', 'hold', 404],
            'reply topic newly locked' => ['reply', 'lock', 403],
            'reply topic moved to private board' => ['reply', 'move', 403],
            'deprivileged topic author' => ['topic', 'demote', 403],
            'deprivileged reply author' => ['reply', 'demote', 403],
            'enforced topic membership withdrawn' => ['topic', 'membership', 403],
            'enforced reply membership withdrawn' => ['reply', 'membership', 403],
        ];
    }

    #[DataProvider('destinationChanges')]
    public function test_the_locked_target_and_actor_control_the_write_after_preflight(string $operation, string $change, int $status): void
    {
        $this->committedFixture(function (array $board, array $admin, array $member, int $category) use ($operation, $change, $status): void {
            $private = $this->makeBoard($category, ['visibility' => 'private', 'name' => 'Protected committed sentinel']);
            $target = in_array($change, ['demote', 'membership'], true) ? $private : $board;
            $actor = $change === 'demote' ? $admin : $member;
            $thread = $this->makeThread($target, $admin, 'Initial topic', 'First post');
            $threadId = (int) $thread['thread_id'];
            $path = $operation === 'topic' ? '/threads' : '/t/' . $threadId . '/reply';
            $payload = ['body' => 'Submission in flight', 'idempotency_key' => 'current-destination'];
            if ($operation === 'topic') { $payload += ['board_id' => $target['id'], 'title' => 'Current destination']; }
            $members = new \App\Repository\BoardMemberRepository($this->db);
            if ($change === 'membership') { $members->add($target['id'], $actor['id'], $admin['id']); }
            $child = $this->launch($actor, $path, $payload, $change === 'membership' ? 'membership' : $operation, 'enforce');
            $this->ready($child);
            match ($change) {
                'archive' => $this->db->run('UPDATE boards SET is_archived = 1 WHERE id = ?', [$target['id']]),
                'approval' => $this->db->run('UPDATE boards SET require_approval = 1 WHERE id = ?', [$target['id']]),
                'hold' => $this->db->run('UPDATE threads SET is_pending = 1 WHERE id = ?', [$threadId]),
                'lock' => $this->db->run('UPDATE threads SET is_locked = 1 WHERE id = ?', [$threadId]),
                'move' => $this->db->run('UPDATE threads SET board_id = ? WHERE id = ?', [$private['id'], $threadId]),
                'demote' => $this->db->run("UPDATE users SET role = 'user' WHERE id = ?", [$actor['id']]),
                'membership' => $members->remove($target['id'], $actor['id']),
            };
            touch($child . '.go');
            $response = $this->finish($child);
            self::assertSame($status, $response['status']);
            $posts = $this->db->fetchAll('SELECT is_pending FROM posts WHERE user_id = ? AND body = ?', [$actor['id'], $payload['body']]);
            if ($change === 'approval') {
                self::assertCount(1, $posts);
                self::assertSame(1, (int) $posts[0]['is_pending']);
                self::assertStringStartsWith($operation === 'topic' ? '/c/' : '/t/', $response['location']);
            } else {
                self::assertNull($response['location']);
                self::assertFalse($response['disclosed']);
                self::assertFalse($response['staff_link']);
                self::assertSame([], $posts);
            }
            self::assertSame($change === 'approval' ? 1 : 0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM submission_idempotency WHERE user_id = ?', [$actor['id']]));
            self::assertSame(1, (int) $this->db->fetchValue('SELECT thread_count FROM boards WHERE id = ?', [$target['id']]));
            self::assertSame(0, (int) $this->db->fetchValue('SELECT reply_count FROM threads WHERE id = ?', [$threadId]));
        });
    }

    public static function publicRoleChangeOperations(): array
    {
        return ['topic' => ['topic'], 'reply' => ['reply']];
    }

    #[DataProvider('publicRoleChangeOperations')]
    public function test_mid_write_role_change_on_still_writable_board_preserves_typed_text_in_422(string $operation): void
    {
        $this->committedFixture(function (array $board, array $admin) use ($operation): void {
            $thread = $this->makeThread($board, $admin, 'Public discussion', 'Opening post');
            $path = $operation === 'topic' ? '/threads' : '/t/' . $thread['thread_id'] . '/reply';
            $typedBody = 'Preserved draft text across role change';
            $typedTitle = 'Preserved topic title across role change';
            $payload = ['body' => $typedBody, 'idempotency_key' => 'role-change-public-' . $operation];
            if ($operation === 'topic') {
                $payload += ['board_id' => $board['id'], 'title' => $typedTitle];
            }
            $child = $this->launch($admin, $path, $payload, $operation, 'enforce');
            $this->ready($child);
            $this->db->run("UPDATE users SET role = 'user' WHERE id = ?", [$admin['id']]);
            touch($child . '.go');
            $response = $this->finish($child);

            self::assertSame(422, $response['status']);
            self::assertStringContainsString('Your posting permissions changed. Please review your post again.', $response['body']);
            self::assertStringContainsString($typedBody, $response['body']);
            if ($operation === 'topic') {
                self::assertStringContainsString($typedTitle, $response['body']);
            }
            self::assertFalse($response['staff_link']);
            self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM posts WHERE user_id = ? AND body = ?', [$admin['id'], $typedBody]));
            self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM submission_idempotency WHERE user_id = ?', [$admin['id']]));
        });
    }

    public function test_edit_validation_render_loses_staff_only_content_after_a_demotion(): void
    {
        $this->committedFixture(function (array $board, array $admin, array $member): void {
            $thread = $this->makeThread($board, $admin, 'Readable topic', 'Visible OP');
            $deleted = $this->posting()->reply($this->userEntity($member), $thread['thread_id'], ['body' => 'Protected committed sentinel']);
            $this->db->run('UPDATE posts SET is_deleted = 1 WHERE id = ?', [$deleted]);
            $postId = (int) $thread['post_id'];
            $child = $this->launch($admin, '/posts/' . $postId . '/edit', ['body' => '', 'edit_base' => $this->editBase($postId)], 'after_response_hint', 'enforce');
            $this->ready($child);
            $this->db->run("UPDATE users SET role = 'user' WHERE id = ?", [$admin['id']]);
            touch($child . '.go');
            $response = $this->finish($child);
            self::assertSame(422, $response['status']);
            self::assertFalse($response['disclosed']);
            self::assertFalse($response['staff_link']);
        });
    }

    public static function failedThreadResponses(): array
    {
        return ['reply validation' => ['reply', 422], 'edit validation' => ['edit', 422], 'edit conflict' => ['edit', 409]];
    }

    #[DataProvider('failedThreadResponses')]
    public function test_error_render_releases_the_posting_locks(string $operation, int $expectedStatus): void
    {
        $this->committedFixture(function (array $board, array $admin, array $member) use ($operation, $expectedStatus): void {
            $thread = $this->makeThread($board, $member, 'Thread with recoverable errors');
            $threadId = (int) $thread['thread_id'];
            $postId = (int) $thread['post_id'];
            $path = $operation === 'reply' ? '/t/' . $threadId . '/reply' : '/posts/' . $postId . '/edit';
            $payload = $expectedStatus === 409
                ? ['body' => 'Correction missing its published base']
                : ['body' => '', 'edit_base' => $this->editBase($postId)];

            $child = $this->launch($member, $path, $payload, 'thread_render');
            $this->ready($child);
            try {
                // A second posting transaction can acquire the same rows while
                // the first request is paused in the thread renderer.
                $this->db->transaction(function () use ($threadId, $board, $member): void {
                    self::assertSame($threadId, (int) $this->db->fetchValue('SELECT id FROM threads WHERE id = ? FOR UPDATE NOWAIT', [$threadId]));
                    self::assertSame($board['id'], (int) $this->db->fetchValue('SELECT id FROM boards WHERE id = ? FOR UPDATE NOWAIT', [$board['id']]));
                    self::assertSame($member['id'], (int) $this->db->fetchValue('SELECT id FROM users WHERE id = ? FOR UPDATE NOWAIT', [$member['id']]));
                });
            } finally {
                touch($child . '.go');
            }
            $response = $this->finish($child);
            self::assertSame($expectedStatus, $response['status']);
            self::assertStringContainsString('Thread with recoverable errors', $response['body']);
        });
    }

    public static function responseOutcomes(): iterable
    {
        foreach (['saved', 'replayed', 'validation', 'conflict'] as $outcome) {
            foreach (['response', 'after_response_hint'] as $point) { yield "$outcome $point" => [$outcome, $point]; }
        }
    }

    #[DataProvider('responseOutcomes')]
    public function test_move_between_the_transaction_and_response_gates_every_render_or_redirect(string $outcome, string $point): void
    {
        $this->committedFixture(function (array $board, array $admin, array $owner, int $category) use ($outcome, $point): void {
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
            $child = $this->launch($owner, $path, $payload, $point);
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
