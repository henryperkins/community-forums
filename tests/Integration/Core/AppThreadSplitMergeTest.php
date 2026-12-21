<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\BoardModeratorRepository;
use App\Repository\ThreadUserRepository;
use App\Repository\UserPreferenceRepository;
use Tests\Support\ReviewsThreadMerges;
use Tests\Support\TestCase;

final class AppThreadSplitMergeTest extends TestCase
{
    use ReviewsThreadMerges;

    /** @var array<string,mixed> */
    private array $admin;
    /** @var array<string,mixed> */
    private array $member;
    /** @var array<string,mixed> */
    private array $board;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setFlags(['split_merge' => true]);
        $this->admin = $this->makeAdmin(['username' => 'split-admin']);
        $this->member = $this->makeUser(['username' => 'split-member']);
        $this->board = $this->makeBoard($this->makeCategory(), ['slug' => 'split']);
    }

    /** @param array<string,bool> $flags */
    private function setFlags(array $flags): void
    {
        $this->db->run(
            "INSERT INTO settings (`key`, value, updated_at) VALUES ('features', ?, UTC_TIMESTAMP())
             ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = UTC_TIMESTAMP()",
            [json_encode($flags, JSON_THROW_ON_ERROR)],
        );
    }

    public function test_admin_splits_selected_replies_into_new_thread(): void
    {
        $thread = $this->makeThread($this->board, $this->member, 'Original topic', 'Opening post');
        $firstReply = $this->posting()->reply($this->userEntity($this->member), $thread['thread_id'], ['body' => 'First reply']);
        $secondReply = $this->posting()->reply($this->userEntity($this->member), $thread['thread_id'], ['body' => 'Second reply']);

        $this->actingAs($this->admin);
        $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $response = $this->post('/mod/t/' . $thread['thread_id'] . '/split', [
            'title' => 'Split topic',
            'post_ids' => (string) $firstReply,
        ]);

        $newThreadId = (int) $this->db->fetchValue("SELECT id FROM threads WHERE title = 'Split topic'");
        self::assertGreaterThan(0, $newThreadId);
        $this->assertRedirect($response, '/t/' . $newThreadId . '-split-topic');
        // The new topic says what happened in the word every other page uses (thread-view audit U15).
        $this->assertSeeText($this->get('/t/' . $newThreadId . '-split-topic'), 'Topic split.');
        self::assertSame($newThreadId, (int) $this->posts()->find($firstReply)['thread_id']);
        self::assertSame(1, (int) $this->posts()->find($firstReply)['is_op']);
        self::assertSame((int) $thread['thread_id'], (int) $this->posts()->find($secondReply)['thread_id']);
        self::assertSame(1, (int) $this->threads()->find($thread['thread_id'])['reply_count']);
        self::assertSame(0, (int) $this->threads()->find($newThreadId)['reply_count']);
        self::assertSame(1, (int) $this->db->fetchValue("SELECT COUNT(*) FROM moderation_log WHERE action = 'split_thread' AND target_id = ?", [(int) $thread['thread_id']]));
    }

    public function test_split_updates_touched_counters_without_global_repair(): void
    {
        $unrelated = $this->makeUser(['username' => 'split-unrelated']);
        $this->db->run('UPDATE users SET post_count = 123 WHERE id = ?', [(int) $unrelated['id']]);
        $thread = $this->makeThread($this->board, $this->member, 'Counter source', 'Opening post');
        $firstReply = $this->posting()->reply($this->userEntity($this->member), $thread['thread_id'], ['body' => 'Counter reply one']);
        $this->posting()->reply($this->userEntity($this->member), $thread['thread_id'], ['body' => 'Counter reply two']);

        $this->actingAs($this->admin);
        $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $this->post('/mod/t/' . $thread['thread_id'] . '/split', [
            'title' => 'Counter split',
            'post_ids' => (string) $firstReply,
        ]);
        $newThreadId = (int) $this->db->fetchValue("SELECT id FROM threads WHERE title = 'Counter split'");

        self::assertSame(1, (int) $this->threads()->find($thread['thread_id'])['reply_count']);
        self::assertSame(0, (int) $this->threads()->find($newThreadId)['reply_count']);
        self::assertSame(123, (int) $this->db->fetchValue('SELECT post_count FROM users WHERE id = ?', [(int) $unrelated['id']]));
    }

    public function test_admin_merges_source_thread_into_target_and_redirects_old_url(): void
    {
        $source = $this->makeThread($this->board, $this->member, 'Source topic', 'Source OP');
        $sourceReply = $this->posting()->reply($this->userEntity($this->member), $source['thread_id'], ['body' => 'Source reply']);
        $target = $this->makeThread($this->board, $this->member, 'Target topic', 'Target OP');

        $this->actingAs($this->admin);
        $this->get('/t/' . $source['thread_id'] . '-' . $source['slug']);
        $response = $this->reviewAndMerge($source['thread_id'], $target['thread_id']);

        $this->assertRedirect($response, '/t/' . $target['thread_id'] . '-' . $target['slug']);
        self::assertSame(1, (int) $this->threads()->find($source['thread_id'])['is_deleted']);
        self::assertSame((int) $target['thread_id'], (int) $this->posts()->find($sourceReply)['thread_id']);
        self::assertSame(0, (int) $this->db->fetchValue('SELECT is_op FROM posts WHERE thread_id = ? AND body = ?', [(int) $target['thread_id'], 'Source OP']));
        self::assertSame(2, (int) $this->threads()->find($target['thread_id'])['reply_count']);
        self::assertSame(1, (int) $this->db->fetchValue('SELECT COUNT(*) FROM thread_redirects WHERE old_thread_id = ? AND canonical_thread_id = ?', [(int) $source['thread_id'], (int) $target['thread_id']]));
        self::assertSame(1, (int) $this->db->fetchValue("SELECT COUNT(*) FROM moderation_log WHERE action = 'merge_thread' AND target_id = ?", [(int) $source['thread_id']]));

        $old = $this->get('/t/' . $source['thread_id'] . '-' . $source['slug']);
        $this->assertRedirect($old, '/t/' . $target['thread_id'] . '-' . $target['slug']);
    }

    public function test_merge_updates_touched_counters_without_global_repair(): void
    {
        $unrelated = $this->makeUser(['username' => 'merge-unrelated']);
        $this->db->run('UPDATE users SET post_count = 456 WHERE id = ?', [(int) $unrelated['id']]);
        $source = $this->makeThread($this->board, $this->member, 'Merge counter source', 'Source OP');
        $this->posting()->reply($this->userEntity($this->member), $source['thread_id'], ['body' => 'Source reply']);
        $target = $this->makeThread($this->board, $this->member, 'Merge counter target', 'Target OP');

        $this->actingAs($this->admin);
        $this->get('/t/' . $source['thread_id'] . '-' . $source['slug']);
        $this->reviewAndMerge($source['thread_id'], $target['thread_id']);

        self::assertSame(1, (int) $this->threads()->find($source['thread_id'])['is_deleted']);
        self::assertSame(2, (int) $this->threads()->find($target['thread_id'])['reply_count']);
        self::assertSame(456, (int) $this->db->fetchValue('SELECT post_count FROM users WHERE id = ?', [(int) $unrelated['id']]));
    }

    public function test_scoped_board_moderator_sees_the_split_merge_surface(): void
    {
        $moderator = $this->makeUser(['username' => 'split-board-mod']);
        (new BoardModeratorRepository($this->db))->assign((int) $this->board['id'], (int) $moderator['id']);
        $thread = $this->makeThread($this->board, $this->member, 'Moderator topic', 'Opening post');
        $this->posting()->reply($this->userEntity($this->member), $thread['thread_id'], ['body' => 'Reply to move']);

        $this->actingAs($moderator);
        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);

        $this->assertStatus(200, $page);
        self::assertStringContainsString('Split replies out', $page->body());
        self::assertStringContainsString('Merge into another topic', $page->body());
        self::assertStringContainsString('/mod/t/' . $thread['thread_id'] . '/split', $page->body());
        self::assertStringContainsString('/mod/t/' . $thread['thread_id'] . '/merge', $page->body());
    }

    public function test_merge_recounts_last_activity_by_timestamp_not_post_id(): void
    {
        $source = $this->makeThread($this->board, $this->member, 'Timestamp source', 'Source OP');
        $sourceReply = $this->posting()->reply($this->userEntity($this->member), $source['thread_id'], ['body' => 'Source reply']);
        $target = $this->makeThread($this->board, $this->member, 'Timestamp target', 'Target OP');
        $this->posting()->reply($this->userEntity($this->member), $target['thread_id'], ['body' => 'Target reply']);

        $late = gmdate('Y-m-d H:i:s', time() + 3600);
        $early = gmdate('Y-m-d H:i:s', time() - 3600);
        $this->db->run('UPDATE posts SET created_at = ? WHERE id = ?', [$late, $sourceReply]);
        $this->db->run('UPDATE posts SET created_at = ? WHERE thread_id = ? AND is_op = 0', [$early, (int) $target['thread_id']]);

        $this->actingAs($this->admin);
        $this->get('/t/' . $source['thread_id'] . '-' . $source['slug']);
        $this->reviewAndMerge($source['thread_id'], $target['thread_id']);

        $targetAfter = $this->threads()->find($target['thread_id']);
        self::assertNotNull($targetAfter);
        self::assertSame($late, (string) $targetAfter['last_post_at']);
        self::assertSame($late, (string) $this->db->fetchValue('SELECT last_post_at FROM boards WHERE id = ?', [(int) $this->board['id']]));
        self::assertSame((int) $target['thread_id'], (int) $this->db->fetchValue('SELECT last_thread_id FROM boards WHERE id = ?', [(int) $this->board['id']]));
    }

    public function test_split_rebases_a_cursor_whose_post_moves_to_the_new_thread(): void
    {
        $reader = $this->makeUser(['username' => 'split-cursor-reader']);
        $thread = $this->makeThread($this->board, $this->member, 'Cursor split source', 'Opening post');
        $firstReply = $this->posting()->reply(
            $this->userEntity($this->member),
            (int) $thread['thread_id'],
            ['body' => 'Cursor predecessor'],
        );
        $movedCursor = $this->posting()->reply(
            $this->userEntity($this->member),
            (int) $thread['thread_id'],
            ['body' => 'Cursor row to move'],
        );
        $this->db->run(
            'INSERT INTO thread_user (user_id, thread_id, last_read_post_id, is_starred) VALUES (?, ?, ?, 0)',
            [(int) $reader['id'], (int) $thread['thread_id'], $movedCursor],
        );

        $this->actingAs($this->admin);
        $response = $this->post('/mod/t/' . $thread['thread_id'] . '/split', [
            'title' => 'Cursor split destination',
            'post_ids' => [$movedCursor],
            'page' => '1',
        ]);

        $this->assertRedirectContains($response, '/t/');
        self::assertSame($firstReply, (int) $this->db->fetchValue(
            'SELECT last_read_post_id FROM thread_user WHERE user_id = ? AND thread_id = ?',
            [(int) $reader['id'], (int) $thread['thread_id']],
        ));
    }

    public function test_merge_clears_source_cursors_and_keeps_target_cursor_tuple_semantics(): void
    {
        $reader = $this->makeUser(['username' => 'merge-cursor-reader']);
        $source = $this->makeThread($this->board, $this->member, 'Cursor merge source', 'Source OP');
        $sourceReply = $this->posting()->reply(
            $this->userEntity($this->member),
            (int) $source['thread_id'],
            ['body' => 'Lower id but later time'],
        );
        $target = $this->makeThread($this->board, $this->member, 'Cursor merge target', 'Target OP');
        $targetCursor = $this->posting()->reply(
            $this->userEntity($this->member),
            (int) $target['thread_id'],
            ['body' => 'Higher id but earlier time'],
        );
        $this->db->run('UPDATE posts SET created_at = ? WHERE id = ?', ['2026-08-27 11:00:00', $sourceReply]);
        $this->db->run('UPDATE posts SET created_at = ? WHERE id = ?', ['2026-08-27 10:00:00', $targetCursor]);
        $this->db->run(
            'INSERT INTO thread_user (user_id, thread_id, last_read_post_id, is_starred) VALUES (?, ?, ?, 0), (?, ?, ?, 0)',
            [
                (int) $reader['id'], (int) $source['thread_id'], $sourceReply,
                (int) $reader['id'], (int) $target['thread_id'], $targetCursor,
            ],
        );

        $this->actingAs($this->admin);
        $response = $this->reviewAndMerge($source['thread_id'], $target['thread_id']);

        $this->assertRedirect($response, '/t/' . $target['thread_id'] . '-' . $target['slug']);
        self::assertNull($this->db->fetchValue(
            'SELECT last_read_post_id FROM thread_user WHERE user_id = ? AND thread_id = ?',
            [(int) $reader['id'], (int) $source['thread_id']],
        ));
        self::assertSame($targetCursor, (int) $this->db->fetchValue(
            'SELECT last_read_post_id FROM thread_user WHERE user_id = ? AND thread_id = ?',
            [(int) $reader['id'], (int) $target['thread_id']],
        ));
        self::assertTrue((new ThreadUserRepository($this->db))->unreadFlags(
            (int) $reader['id'],
            [(int) $target['thread_id']],
            ThreadUserRepository::NO_CUTOVER,
        )[(int) $target['thread_id']]);
    }

    public function test_split_validation_preserves_page_title_and_checked_replies(): void
    {
        (new UserPreferenceRepository($this->db))->merge((int) $this->admin['id'], ['posts_per_page' => 10]);
        $thread = $this->makeThread($this->board, $this->member, 'Paged split validation', 'Opening post');
        $replyIds = [];
        for ($i = 1; $i <= 15; $i++) {
            $replyIds[] = $this->posting()->reply(
                $this->userEntity($this->member),
                (int) $thread['thread_id'],
                ['body' => 'Paged split reply ' . $i],
            );
        }
        $selected = $replyIds[10];
        $this->actingAs($this->admin);

        $response = $this->post('/mod/t/' . $thread['thread_id'] . '/split', [
            'title' => 'Preserved split title',
            'post_ids' => [$selected, 999999999],
            'page' => '2',
        ]);

        $this->assertStatus(422, $response);
        self::assertStringContainsString('A selected reply is no longer available. Review your selection.', $response->body());
        self::assertStringContainsString('name="title" maxlength="160" value="Preserved split title"', $response->body());
        self::assertStringContainsString('Paged split reply 11', $response->body());
        self::assertStringNotContainsString('Paged split reply 1<', $response->body());
        self::assertMatchesRegularExpression(
            '#name="post_ids\[\]" value="' . $selected . '" checked#',
            $response->body(),
        );
        self::assertGreaterThanOrEqual(2, substr_count($response->body(), 'name="page" value="2"'));
    }

    public function test_merge_reviews_the_audience_before_writing_and_preserves_the_destination_answer(): void
    {
        $source = $this->makeThread($this->board, $this->member, 'Move me');
        $sourceId = (int) $source['thread_id'];
        $this->posting()->reply($this->userEntity($this->member), $sourceId, ['body' => 'A second post.']);
        $board = $this->makeBoard($this->makeCategory(), ['name' => 'Private area', 'visibility' => 'private']);
        $target = $this->makeThread($board, $this->admin, 'Target & destination');
        $targetId = (int) $target['thread_id'];
        $reply = $this->posting()->reply($this->userEntity($this->admin), $targetId, ['body' => 'Keep this answer.']);
        $this->actingAs($this->admin);
        $this->assertRedirect($this->post("/posts/$reply/accept"));
        $path = "/mod/t/$sourceId/merge";
        $input = ['target_thread_id' => $targetId];
        $review = $this->post($path, $input);
        $token = $this->mergeToken($review);
        foreach (['Target &amp; destination', 'Private area', 'Private', '2 posts', 'Cancel', 'Merge topics',
            'no automatic undo', 'lose access', 'data-thread-restructure open'] as $text) {
            $this->assertSeeText($review, $text);
        }
        self::assertNull($this->threads()->redirectTarget($sourceId));
        self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM thread_operations WHERE source_thread_id = ?', [$sourceId]));
        self::assertSame(0, (int) $this->db->fetchValue("SELECT COUNT(*) FROM moderation_log WHERE action = 'merge_thread'"));
        $confirm = $input + ['intent' => 'confirm', 'merge_token' => $token];
        $this->assertRedirect($this->post($path, $confirm), '/t/' . $targetId . '-' . $target['slug']);
        $this->assertSeeText($this->get('/t/' . $targetId . '-' . $target['slug']), 'Topic merged.');
        $this->assertStatus(404, $this->post($path, $confirm));
        self::assertSame($reply, (int) $this->threads()->find($targetId)['accepted_answer_post_id']);
        self::assertSame(1, (int) $this->db->fetchValue('SELECT COUNT(*) FROM thread_operations WHERE source_thread_id = ?', [$sourceId]));
        self::assertSame(1, (int) $this->db->fetchValue("SELECT COUNT(*) FROM moderation_log WHERE action = 'merge_thread'"));
    }

    public function test_original_links_follow_later_merges_only_for_readers_of_the_final_destination(): void
    {
        $first = $this->makeThread($this->board, $this->member, 'Original public discussion');
        $intermediate = $this->makeThread($this->board, $this->member, 'Second public discussion');
        $private = $this->makeBoard($this->makeCategory(), ['visibility' => 'private']);
        $final = $this->makeThread($private, $this->admin, 'Private destination title');
        $this->actingAs($this->admin);
        $this->assertRedirect($this->reviewAndMerge($first['thread_id'], $intermediate['thread_id']));
        $this->assertRedirect($this->reviewAndMerge($intermediate['thread_id'], $final['thread_id']));
        $destination = '/t/' . $final['thread_id'] . '-' . $final['slug'];
        foreach ([$first, $intermediate] as $original) {
            $url = '/t/' . $original['thread_id'] . '-' . $original['slug'];
            $this->actingAs($this->admin);
            $allowed = $this->get($url);
            $this->assertStatus(301, $allowed);
            $this->assertRedirect($allowed, $destination);
            self::assertSame('private, no-store', $allowed->getHeader('Cache-Control'));
            $this->actingAs($this->member);
            $denied = $this->get($url);
            $this->assertStatus(404, $denied);
            self::assertNull($denied->getHeader('Location'));
            $this->assertDontSeeText($denied, $final['slug']);
            $this->logoutClient();
            $this->assertStatus(404, $this->get($url));
        }
    }

    public function test_confirmation_rechecks_the_current_target_session_and_source(): void
    {
        $source = $this->makeThread($this->board, $this->member, 'Original');
        $target = $this->makeThread($this->board, $this->member, 'Target');
        $other = $this->makeThread($this->board, $this->member, 'Another target');
        $this->actingAs($this->admin);
        $path = '/mod/t/' . $source['thread_id'] . '/merge';
        $input = ['target_thread_id' => $target['thread_id']];
        $token = $this->mergeToken($this->post($path, $input));
        $confirm = $input + ['intent' => 'confirm', 'merge_token' => $token];
        foreach ([['merge_token' => ''], ['merge_token' => str_repeat('0', 64)], ['target_thread_id' => $other['thread_id']]] as $change) {
            $this->assertStatus(422, $this->post($path, $change + $confirm));
        }
        $this->db->run('UPDATE threads SET title = ? WHERE id = ?', ['Renamed target', $target['thread_id']]);
        $stale = $this->post($path, $confirm);
        $this->assertStatus(422, $stale);
        $this->assertSeeText($stale, 'Review the merge again');
        $confirm['merge_token'] = $this->mergeToken($this->post($path, $input));
        $this->actingAs($this->admin); // Different authenticated session.
        $this->assertStatus(422, $this->post($path, $confirm));
        $confirm['merge_token'] = $this->mergeToken($this->post($path, $input));
        $reply = $this->posting()->reply($this->userEntity($this->member), $source['thread_id'], ['body' => 'New reply']);
        $this->assertStatus(422, $this->post($path, $confirm));
        $confirm['merge_token'] = $this->mergeToken($this->post($path, $input));
        $this->assertRedirect($this->post("/posts/$reply/accept"));
        $blocked = $this->post($path, $confirm);
        $this->assertStatus(422, $blocked);
        $this->assertSeeText($blocked, 'Clear the accepted answer');
        self::assertNull($this->threads()->redirectTarget($source['thread_id']));
    }

    public function test_confirmation_rechecks_board_state_authority_and_feature_availability(): void
    {
        $dest = $this->makeBoard($this->makeCategory());
        $mod = $this->makeUser();
        $mods = new BoardModeratorRepository($this->db);
        foreach ([$this->board, $dest] as $board) {
            $mods->assign((int) $board['id'], (int) $mod['id']);
        }
        $source = $this->makeThread($this->board, $this->member, 'Original');
        $target = $this->makeThread($dest, $this->member, 'Target');
        $this->actingAs($mod);
        $path = '/mod/t/' . $source['thread_id'] . '/merge';
        $input = ['target_thread_id' => $target['thread_id']];
        $confirm = $input + ['intent' => 'confirm', 'merge_token' => $this->mergeToken($this->post($path, $input))];
        foreach ([$dest, $this->board] as $board) {
            $this->boards()->setArchived((int) $board['id'], true);
            $this->assertStatus(403, $this->post($path, $confirm));
            $this->boards()->setArchived((int) $board['id'], false);
        }
        $mods->unassign((int) $dest['id'], (int) $mod['id']);
        $this->assertStatus(403, $this->post($path, $confirm));
        $this->setFlags(['split_merge' => false]);
        $this->assertStatus(404, $this->post($path, $confirm));
        $page = $this->get('/t/' . $source['thread_id'] . '-' . $source['slug']);
        $this->assertDontSeeText($page, 'data-thread-restructure');
        self::assertNull($this->threads()->redirectTarget($source['thread_id']));
    }
}
