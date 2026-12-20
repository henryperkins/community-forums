<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\BoardModeratorRepository;
use App\Repository\ThreadAssignmentRepository;
use App\Repository\UserPreferenceRepository;
use Tests\Support\TestCase;

/**
 * Regression coverage for the thread/board UX audit (2026-07):
 *   #1 deleting the opening post retracts the topic (guarded) instead of
 *      leaving a headless, still-listed thread — and a moderator removing an
 *      opening post removes the whole topic (no sole-participant guard);
 *   #2 an assigned board moderator sees the pin/lock/remove controls their
 *      server permission already allows (previously admin-only in the view);
 *   #3 post actions (reply/react) keep the page + #anchor on paginated threads;
 *   #5 the no-JS board composer carries an idempotency key so a double-submit
 *      cannot create duplicate topics.
 */
final class AppThreadUxAuditTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->makeAdmin(); // initialise the app so the first-run setup gate doesn't intercept HTTP routes
    }

    // ---- #1 OP delete retracts a sole-authored topic ----------------------

    public function test_deleting_opening_post_retracts_a_sole_authored_topic(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'general', 'name' => 'General']);
        $author = $this->makeUser(['username' => 'opener']);
        $thread = $this->makeThread($board, $author, 'Retract me', 'only my post');
        $opId = $this->opPostId($thread['thread_id']);

        $this->actingAs($author);
        $resp = $this->post('/posts/' . $opId . '/delete', ['confirm' => '1']);

        // Sent back to the board, not to the now-removed thread.
        $this->assertRedirectContains($resp, '/c/general');
        // Thread is soft-deleted and drops off the board's thread tally...
        self::assertSame(1, (int) $this->threads()->find($thread['thread_id'])['is_deleted']);
        self::assertSame(0, (int) $this->boards()->find((int) $board['id'])['thread_count']);
        // ...so the board no longer lists an empty, orphaned topic.
        $this->assertDontSeeText($this->get('/c/general'), 'Retract me');
    }

    public function test_opening_post_delete_is_blocked_once_others_have_replied(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'general', 'name' => 'General']);
        $author = $this->makeUser(['username' => 'opener2']);
        $other = $this->makeUser(['username' => 'replier']);
        $thread = $this->makeThread($board, $author, 'Shared topic', 'opening');
        $opId = $this->opPostId($thread['thread_id']);
        $this->posting()->reply($this->userEntity($other), $thread['thread_id'], ['body' => 'a reply from someone else']);

        $this->actingAs($author);
        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $this->assertDontSeeText($page, 'action="/posts/' . $opId . '/delete"');
        $this->assertSeeText($page, 'Ask a moderator to remove this topic.');
        $resp = $this->post('/posts/' . $opId . '/delete', ['confirm' => '1']);

        // Refused: it would erase the other member's reply, so nothing is removed.
        $this->assertRedirectContains($resp, '#p' . $opId);
        self::assertSame(0, (int) $this->threads()->find($thread['thread_id'])['is_deleted']);
        self::assertSame(0, (int) $this->posts()->find($opId)['is_deleted']);
        $this->assertSeeText($this->get('/c/general'), 'Shared topic');
    }

    public function test_expired_edit_is_explained_and_a_stale_submission_keeps_its_text(): void
    {
        $board = $this->makeBoard($this->makeCategory());
        $author = $this->makeUser();
        $thread = $this->makeThread($board, $author);
        $opId = $this->opPostId($thread['thread_id']);
        $this->db->run('UPDATE boards SET edit_window_seconds = 900 WHERE id = ?', [$board['id']]);
        $this->db->run('UPDATE posts SET created_at = UTC_TIMESTAMP() - INTERVAL 1 HOUR WHERE id = ?', [$opId]);
        $this->actingAs($author);

        $topic = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];
        $action = '/posts/' . $opId . '/edit';
        $this->assertDontSeeText($this->get($topic), 'action="' . $action . '"');
        $denied = $this->post($action, ['body' => 'Preserve these edits.', 'edit_base' => $this->editBase($opId)]);
        $this->assertStatus(422, $denied);
        $this->assertSeeText($denied, 'Preserve these edits.');
        $this->assertSeeText($denied, 'The edit window for this board (15 minutes) has closed.');

        (new BoardModeratorRepository($this->db))->assign((int) $board['id'], (int) $author['id']);
        $this->assertSeeText($this->get($topic), 'action="' . $action . '"');
    }

    public function test_topic_tools_offer_unassign_only_to_the_assignee_or_staff(): void
    {
        $board = $this->makeBoard($this->makeCategory());
        $member = $this->makeUser();
        $assignee = $this->makeUser();
        $thread = $this->makeThread($board, $member);
        $threadId = $thread['thread_id'];
        $topic = '/t/' . $threadId . '-' . $thread['slug'];
        $assignments = new ThreadAssignmentRepository($this->db);
        $assignments->assign($threadId, (int) $assignee['id'], (int) $assignee['id']);
        $this->db->run("UPDATE boards SET assignment_mode = 'self' WHERE id = ?", [$board['id']]);
        $this->actingAs($member);

        $page = $this->get($topic);
        $this->assertSeeText($page, 'Assigned to @' . $assignee['username']);
        $this->assertSeeText($page, 'Assign to me');
        $this->assertSeeText($page, 'The assignee or board staff can unassign this topic.');
        $this->assertDontSeeText($page, 'value="unassign"');
        $this->assertStatus(403, $this->post('/t/' . $threadId . '/assign', ['action' => 'unassign']));

        $this->actingAs($assignee);
        $this->assertSeeText($this->get($topic), 'value="unassign"');
        $this->assertRedirect($this->post('/t/' . $threadId . '/assign', ['action' => 'unassign']), $topic);
        self::assertNull($assignments->current($threadId));
    }

    // ---- #2 board-moderator controls are visible (not admin-only) ---------

    public function test_board_moderator_sees_pin_lock_and_remove_controls(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'general', 'name' => 'General']);
        $mod = $this->makeUser(['username' => 'boardmod']);
        $member = $this->makeUser(['username' => 'poster']);
        (new BoardModeratorRepository($this->db))->assign((int) $board['id'], (int) $mod['id']);
        $thread = $this->makeThread($board, $member, 'Moderatable', 'body');
        $reply = $this->posting()->reply($this->userEntity($member), $thread['thread_id'], ['body' => 'a reply']);

        $this->actingAs($mod);
        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);

        $this->assertStatus(200, $page);
        $this->assertSeeText($page, 'action="/mod/t/' . $thread['thread_id'] . '/pin"');
        $this->assertSeeText($page, 'action="/mod/t/' . $thread['thread_id'] . '/lock"');
        $this->assertSeeText($page, 'data-post-menu');
        $this->assertSeeText($page, 'action="/posts/' . $reply . '/delete"');
        $this->assertSeeText($page, 'Remove post');
    }

    public function test_plain_member_sees_no_moderation_controls(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'general', 'name' => 'General']);
        $member = $this->makeUser(['username' => 'poster2']);
        $thread = $this->makeThread($board, $member, 'Ordinary', 'body');
        $this->posting()->reply($this->userEntity($member), $thread['thread_id'], ['body' => 'own reply']);
        $viewer = $this->makeUser(['username' => 'viewer']);

        $this->actingAs($viewer);
        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);

        $this->assertStatus(200, $page);
        $this->assertDontSeeText($page, '/mod/t/' . $thread['thread_id'] . '/pin');
        $this->assertDontSeeText($page, 'Remove post');
    }

    public function test_moderator_removing_the_opening_post_removes_the_whole_topic(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'general', 'name' => 'General']);
        $mod = $this->makeUser(['username' => 'topicmod']);
        $author = $this->makeUser(['username' => 'spammer']);
        $other = $this->makeUser(['username' => 'bystander']);
        (new BoardModeratorRepository($this->db))->assign((int) $board['id'], (int) $mod['id']);
        $thread = $this->makeThread($board, $author, 'Spam topic', 'buy now');
        $opId = $this->opPostId($thread['thread_id']);
        $reply = $this->posting()->reply($this->userEntity($other), $thread['thread_id'], ['body' => 'why is this here']);

        $this->actingAs($mod);
        $resp = $this->post('/posts/' . $opId . '/delete', ['reason' => 'spam topic']);

        // No sole-participant guard for moderators: the whole topic goes, replies
        // and all — and the thread is no longer orphaned on the board.
        $this->assertRedirectContains($resp, '/c/general');
        self::assertSame(1, (int) $this->threads()->find($thread['thread_id'])['is_deleted']);
        self::assertSame(1, (int) $this->posts()->find($opId)['is_deleted']);
        self::assertSame(1, (int) $this->posts()->find($reply)['is_deleted']);
        self::assertSame(0, (int) $this->boards()->find((int) $board['id'])['thread_count']);
        self::assertSame(1, (int) $this->db->fetchValue(
            "SELECT COUNT(*) FROM moderation_log WHERE action = 'delete_thread' AND target_id = ?",
            [$thread['thread_id']],
        ));
        $this->assertDontSeeText($this->get('/c/general'), 'Spam topic');
    }

    // ---- #3 post actions preserve page + anchor on paginated threads ------

    public function test_post_action_redirects_keep_the_page_on_paginated_threads(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'general', 'name' => 'General']);
        $author = $this->makeUser(['username' => 'longthread']);
        $viewer = $this->makeUser(['username' => 'reactor']);
        $thread = $this->makeThread($board, $author, 'Long topic', 'op body'); // post #1 (page 1)
        $opId = $this->opPostId($thread['thread_id']);

        // Ten replies + a 10/page preference for the viewer → the thread spans two pages.
        (new UserPreferenceRepository($this->db))->merge((int) $viewer['id'], ['posts_per_page' => 10]);
        $lastReply = 0;
        for ($i = 0; $i < 10; $i++) {
            $lastReply = $this->posting()->reply($this->userEntity($author), $thread['thread_id'], ['body' => 'reply ' . $i]);
        }
        // $lastReply is the 11th post → page 2 at 10/page.

        $this->actingAs($viewer);
        $threadUrl = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];

        // Reacting to a page-2 post returns to page 2 with its anchor.
        $react = $this->post('/posts/' . $lastReply . '/react', ['emoji' => '👍']);
        $this->assertRedirect($react, $threadUrl . '?page=2#p' . $lastReply);

        $report = $this->post('/posts/' . $lastReply . '/report', ['reason_code' => 'spam']);
        $this->assertRedirect($report, $threadUrl . '?page=2#post-report-feedback-' . $lastReply);
        $afterReport = $this->get($threadUrl, ['page' => '2'])->body();
        self::assertMatchesRegularExpression('~id="p' . $lastReply . '".+id="post-report-feedback-' . $lastReply . '"[^>]*data-thread-feedback[^>]*>Thanks — our moderators will review this\.</div>\s+<div class="post-body~s', $afterReport);

        // Snooze lives in the head's Watch panel (thread-view audit U1) and
        // reports beside the head's controls, on the page it was pressed on.
        $return = $threadUrl . '?page=2#topic-head-feedback-' . $thread['thread_id'];
        $this->assertRedirect($this->post('/t/' . $thread['thread_id'] . '/snooze', ['until' => 'tomorrow', 'return' => $return]), $return);
        $afterSnooze = $this->get($threadUrl, ['page' => '2'])->body();
        self::assertMatchesRegularExpression('~<header class="thread-head[^"]*">.+id="topic-head-feedback-' . $thread['thread_id'] . '"[^>]*data-thread-feedback[^>]*>Topic snoozed until tomorrow\.</div>.+</header>~s', $afterSnooze);

        // Reacting to the opening post stays on the canonical page-1 URL (no ?page).
        $reactOp = $this->post('/posts/' . $opId . '/react', ['emoji' => '👍']);
        $this->assertRedirect($reactOp, $threadUrl . '#p' . $opId);

        // A brand-new reply lands on the last page where the new post actually is.
        $otherThread = $this->makeThread($board, $author, 'Other topic');
        $otherPost = $this->opPostId($otherThread['thread_id']);
        $body = "newest post\n\n> [Quoted from longthread](/posts/$otherPost)\n>\n> > [Quoted from longthread](/posts/$lastReply)\n> >\n> > reply 9";
        $reply = $this->post('/t/' . $thread['thread_id'] . '/reply', [
            'body' => $body,
            'idempotency_key' => bin2hex(random_bytes(16)),
        ]);
        $this->assertRedirectContains($reply, '?page=2#p');
        self::assertSame($lastReply, (int) $this->db->fetchValue('SELECT parent_post_id FROM posts WHERE thread_id = ? AND body = ?', [$thread['thread_id'], $body]));
        $this->assertRedirect($this->get('/posts/' . $lastReply), $threadUrl . '?page=2#p' . $lastReply);
        $this->db->run("UPDATE boards SET visibility = 'private' WHERE id = ?", [$board['id']]);
        $this->assertStatus(404, $this->get('/posts/' . $lastReply));
    }

    public function test_editing_a_reply_updates_and_clears_its_quote_source(): void
    {
        $board = $this->makeBoard($this->makeCategory());
        $author = $this->makeUser();
        $member = $this->makeUser();
        $threadId = $this->makeThread($board, $author)['thread_id'];
        $initialSource = $this->opPostId($threadId);
        $newSource = $this->posting()->reply($this->userEntity($author), $threadId, ['body' => 'Another source.']);
        $body = "> [Quoted from author](/posts/$initialSource)\n>\n> Opening post body.";
        $replyId = $this->posting()->reply($this->userEntity($member), $threadId, ['body' => $body]);
        $this->actingAs($member);
        $path = '/posts/' . $replyId . '/edit';
        self::assertSame($initialSource, (int) $this->db->fetchValue('SELECT parent_post_id FROM posts WHERE id = ?', [$replyId]));

        $replacement = "> [Quoted from me](/posts/$replyId)\n\n> [Quoted from author](/posts/$newSource)\n>\n> Another source.";
        $this->assertRedirect($this->post($path, ['edit_base' => $this->editBase($replyId), 'body' => $replacement]));
        self::assertSame($newSource, (int) $this->db->fetchValue('SELECT parent_post_id FROM posts WHERE id = ?', [$replyId]));

        $this->assertRedirect($this->post($path, ['edit_base' => $this->editBase($replyId), 'body' => 'The quote was removed.']));
        self::assertSame('The quote was removed.', $this->db->fetchValue('SELECT body FROM posts WHERE id = ?', [$replyId]));
        self::assertNull($this->db->fetchValue('SELECT parent_post_id FROM posts WHERE id = ?', [$replyId]));
    }

    public function test_wiki_edits_and_reverts_keep_a_reply_quote_source_in_sync(): void
    {
        $admin = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory());
        $threadId = $this->makeThread($board, $admin)['thread_id'];
        $opId = $this->opPostId($threadId);
        $body = "> [Quoted from author](/posts/$opId)\n>\n> Opening post body.";
        $replyId = $this->posting()->reply($this->userEntity($admin), $threadId, ['body' => $body]);
        $this->db->run('UPDATE boards SET wiki_enabled = 1 WHERE id = ?', [$board['id']]);
        $this->actingAs($admin);
        $path = '/posts/' . $replyId . '/wiki';

        $this->assertRedirect($this->post($path));
        $revision = $this->db->fetchValue('SELECT id FROM post_revisions WHERE post_id = ?', [$replyId]);
        $this->assertRedirect($this->post($path . '/edit', ['body' => 'Edited without the original quote.']));
        self::assertNull($this->db->fetchValue('SELECT parent_post_id FROM posts WHERE id = ?', [$replyId]));
        $this->assertRedirect($this->post($path . '/revert', ['revision_id' => $revision]));
        self::assertSame($opId, (int) $this->db->fetchValue('SELECT parent_post_id FROM posts WHERE id = ?', [$replyId]));
    }

    // ---- #5 no-JS board composer is idempotent ----------------------------

    public function test_board_composer_renders_a_no_js_idempotency_key(): void
    {
        $this->makeBoard($this->makeCategory(), ['slug' => 'general', 'name' => 'General']);
        $this->actingAs($this->makeUser(['username' => 'composer']));

        $page = $this->fixedBoardComposer('general');
        $this->assertSeeText($page, 'name="idempotency_key"');
    }

    public function test_duplicate_new_topic_submit_creates_only_one_topic(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'general', 'name' => 'General']);
        $this->actingAs($this->makeUser(['username' => 'deduper']));

        $body = [
            'board_id' => (int) $board['id'],
            'title' => 'Only once',
            'body' => 'no dupes please',
            'idempotency_key' => bin2hex(random_bytes(16)),
        ];
        $this->assertRedirect($this->post('/threads', $body));
        $this->assertRedirect($this->post('/threads', $body));

        self::assertSame(1, (int) $this->db->fetchValue(
            'SELECT COUNT(*) FROM threads WHERE board_id = ? AND title = ?',
            [(int) $board['id'], 'Only once'],
        ));
    }

    private function opPostId(int $threadId): int
    {
        return (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$threadId]);
    }
}
