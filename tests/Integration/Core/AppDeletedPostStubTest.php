<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\BoardMemberRepository;
use App\Repository\BoardModeratorRepository;
use App\Repository\BoardRepository;
use App\Repository\ModerationLogRepository;
use App\Repository\UserPreferenceRepository;
use App\Security\BoardAuthority;
use App\Security\BoardPolicy;
use App\Security\WriteGate;
use App\Service\ModerationService;
use App\Service\ThreadReadService;
use Tests\Support\TestCase;

/**
 * Deleted-reply stubs (ADMIN §3.3): staff who can moderate the board see a
 * restorable stub — preserved content included — in place of a deleted reply;
 * members see nothing, exactly as before. The /mod/p/{id}/restore endpoint
 * predates this UI; these tests pin the surface that exposes it.
 */
final class AppDeletedPostStubTest extends TestCase
{
    /** @return array{thread:array{thread_id:int,slug:string},reply:int,board:array<string,mixed>} */
    private function seedDeletedReply(): array
    {
        $this->makeAdmin(); // satisfy the first-run setup gate
        $board = $this->makeBoard($this->makeCategory('Stubs'), ['slug' => 'stub-board']);
        $author = $this->makeUser(['username' => 'stubauthor']);
        $t = $this->makeThread($board, $author, 'Stub topic', 'Opening body.');
        $reply = $this->posting()->reply($this->userEntity($author), $t['thread_id'], ['body' => 'Recoverable reply body.']);
        $this->actingAs($this->makeAdmin(['username' => 'stubadmin']));
        $this->post('/posts/' . $reply . '/delete', ['reason' => 'cleanup']);
        self::assertSame(1, (int) $this->posts()->find($reply)['is_deleted']);
        return ['thread' => $t, 'reply' => $reply, 'board' => $board];
    }

    private function moderation(): ModerationService
    {
        $boards = new BoardRepository($this->db);
        $moderators = new BoardModeratorRepository($this->db);
        $authority = new BoardAuthority(new WriteGate(), $moderators, $boards);
        return new ModerationService(
            db: $this->db,
            threads: $this->threads(),
            posts: $this->posts(),
            log: new ModerationLogRepository($this->db),
            posting: $this->posting(),
            writeGate: new WriteGate(),
            boardMods: $moderators,
            boards: $boards,
            users: $this->users(),
            boardAuthority: $authority,
            readService: new ThreadReadService(
                $this->threads(),
                new BoardPolicy(),
                new BoardMemberRepository($this->db),
                $authority,
            ),
        );
    }

    public function test_admin_sees_deleted_reply_stub_with_restore_control(): void
    {
        $seed = $this->seedDeletedReply();
        $res = $this->get('/t/' . $seed['thread']['thread_id'] . '-' . $seed['thread']['slug']);
        $this->assertStatus(200, $res);
        self::assertStringContainsString('Removed by a moderator', $res->body());
        self::assertStringContainsString('/mod/p/' . $seed['reply'] . '/restore', $res->body());
        self::assertStringContainsString('Recoverable reply body.', $res->body()); // preserved for accountability
    }

    public function test_moderator_http_repeat_remove_returns_to_the_stub_with_neutral_feedback(): void
    {
        $seed = $this->seedDeletedReply();
        $topic = '/t/' . $seed['thread']['thread_id'] . '-' . $seed['thread']['slug'];

        $repeat = $this->post('/posts/' . $seed['reply'] . '/delete', ['reason' => 'concurrent cleanup']);

        $this->assertRedirect($repeat, $topic . '#post-feedback-' . $seed['reply']);
        $page = $this->get($topic);
        $this->assertSeeText($page, 'This reply is already hidden. You can restore it.');
        self::assertSame(1, (int) $this->db->fetchValue("SELECT COUNT(*) FROM moderation_log WHERE action = 'delete_post' AND target_id = ?", [$seed['reply']]));
    }

    public function test_members_see_no_stub_or_deleted_content(): void
    {
        $seed = $this->seedDeletedReply();
        $this->actingAs($this->makeUser(['username' => 'bystander']));
        $res = $this->get('/t/' . $seed['thread']['thread_id'] . '-' . $seed['thread']['slug']);
        $this->assertStatus(200, $res);
        self::assertStringNotContainsString('Removed by a moderator', $res->body());
        self::assertStringNotContainsString('Recoverable reply body.', $res->body());
    }

    public function test_scoped_board_moderator_sees_stub_and_restore(): void
    {
        $seed = $this->seedDeletedReply();
        $mod = $this->makeUser(['username' => 'stubmod']);
        (new BoardModeratorRepository($this->db))->assign((int) $seed['board']['id'], (int) $mod['id']);
        $this->actingAs($mod);
        $res = $this->get('/t/' . $seed['thread']['thread_id'] . '-' . $seed['thread']['slug']);
        self::assertStringContainsString('Removed by a moderator', $res->body());
        self::assertStringContainsString('/mod/p/' . $seed['reply'] . '/restore', $res->body());
    }

    /** State beats role: the page and the restore route refuse the same moderator. */
    public function test_suspended_board_moderator_gets_no_restore_control_and_cannot_restore(): void
    {
        $seed = $this->seedDeletedReply();
        $mod = $this->makeUser(['username' => 'stubsuspendedmod']);
        (new BoardModeratorRepository($this->db))->assign((int) $seed['board']['id'], (int) $mod['id']);
        $this->users()->setStatus((int) $mod['id'], 'suspended', null);
        $this->actingAs($mod);

        $page = $this->get('/t/' . $seed['thread']['thread_id'] . '-' . $seed['thread']['slug']);
        $this->assertStatus(200, $page);
        $this->assertDontSeeText($page, '/mod/p/' . $seed['reply'] . '/restore');
        $this->assertStatus(403, $this->post('/mod/p/' . $seed['reply'] . '/restore', ['reason' => 'on reflection']));
        self::assertSame(1, (int) $this->posts()->find($seed['reply'])['is_deleted']);
    }

    public function test_page_of_post_matches_the_staff_stream_when_deleted_rows_precede(): void
    {
        // Review finding: staff paginate the with-deleted stream, so the failed
        // inline-edit refocus (pageOfPost) must rank against the same stream or
        // the re-render opens a page that does not contain the edited post.
        $seed = $this->seedDeletedReply(); // OP + one soft-deleted reply
        $author2 = $this->makeUser(['username' => 'stubauthor2']);
        $after = $this->posting()->reply($this->userEntity($author2), $seed['thread']['thread_id'], ['body' => 'After the removal.']);

        // Staff stream: OP, deleted stub, this reply → rank 3 (page 3 at perPage=1).
        self::assertSame(3, $this->posts()->pageOfPost($seed['thread']['thread_id'], $after, 1, includeDeleted: true));
        // Member stream is unchanged: OP, this reply → rank 2.
        self::assertSame(2, $this->posts()->pageOfPost($seed['thread']['thread_id'], $after, 1));
    }

    public function test_restore_from_stub_returns_post_to_members(): void
    {
        $seed = $this->seedDeletedReply();
        // Still acting as the deleting admin — restore exactly as the stub form posts it.
        $this->post('/mod/p/' . $seed['reply'] . '/restore', ['reason' => 'on reflection']);
        self::assertSame(0, (int) $this->posts()->find($seed['reply'])['is_deleted']);

        $this->actingAs($this->makeUser(['username' => 'reader2']));
        $res = $this->get('/t/' . $seed['thread']['thread_id'] . '-' . $seed['thread']['slug']);
        self::assertStringContainsString('Recoverable reply body.', $res->body());
        self::assertStringNotContainsString('Removed by a moderator', $res->body());
    }

    public function test_moderator_repeat_delete_is_neutral_and_does_not_repeat_accounting_or_audit(): void
    {
        $admin = $this->makeAdmin(['username' => 'repeatmoderator']);
        $board = $this->makeBoard($this->makeCategory('Repeat removal'));
        $author = $this->makeUser(['username' => 'repeatauthor']);
        $thread = $this->makeThread($board, $author, 'Repeat removal topic', 'Opening body.');
        $reply = $this->posting()->reply($this->userEntity($author), $thread['thread_id'], ['body' => 'Remove once only.']);
        $moderator = $this->userEntity($admin);
        $moderation = $this->moderation();

        $first = $moderation->deletePost($moderator, $reply, 'first removal');
        $second = $moderation->deletePost($moderator, $reply, 'concurrent removal');

        self::assertTrue($first['did_delete_reply']);
        self::assertFalse($second['did_delete_reply']);
        self::assertSame(0, (int) $this->threads()->find($thread['thread_id'])['reply_count']);
        self::assertSame(1, (int) $this->boards()->find((int) $board['id'])['post_count']);
        self::assertSame(1, (int) $this->users()->find((int) $author['id'])['post_count']);
        self::assertSame(1, (int) $this->db->fetchValue("SELECT COUNT(*) FROM moderation_log WHERE action = 'delete_post' AND target_id = ?", [$reply]));
    }

    public function test_remove_and_restore_stay_on_the_same_page_of_the_staff_stream(): void
    {
        $admin = $this->makeAdmin(['username' => 'stubpageradmin']);
        (new UserPreferenceRepository($this->db))->merge((int) $admin['id'], ['posts_per_page' => 10]);
        $board = $this->makeBoard($this->makeCategory('Stub Paging'), ['slug' => 'stub-paging']);
        $author = $this->makeUser(['username' => 'stubpagerauthor']);
        $thread = $this->makeThread($board, $author, 'Stub paging topic', 'Opening body.');
        $earlier = [];
        for ($i = 1; $i <= 9; $i++) {
            $earlier[] = $this->posting()->reply(
                $this->userEntity($author),
                $thread['thread_id'],
                ['body' => 'Earlier reply ' . $i . '.'],
            );
        }
        $target = $this->posting()->reply(
            $this->userEntity($author),
            $thread['thread_id'],
            ['body' => 'Restore me on page two.'],
        );

        $this->actingAs($admin);
        $topic = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];
        $feedback = '#post-feedback-' . $target;
        $this->post('/posts/' . $earlier[0] . '/delete', ['reason' => 'earlier removal']);

        $invalid = $this->post('/posts/' . $target . '/delete', ['reason' => ' ']);
        $this->assertRedirect($invalid, $topic . '?page=2' . $feedback);
        $this->assertSeeText($this->get($topic, ['page' => '2']), 'A reason is required to delete a post.');
        self::assertSame(0, (int) $this->posts()->find($target)['is_deleted']);

        $removal = $this->post('/posts/' . $target . '/delete', ['reason' => 'temporary removal']);
        $this->assertRedirect($removal, $topic . '?page=2' . $feedback);
        $page = $this->get($topic, ['page' => '2']);
        $this->assertStatus(200, $page);
        $this->assertSeeText($page, 'Reply removed. You can restore it.');
        $this->assertSeeText($page, 'Removed by a moderator');
        $this->assertSeeText($page, '/mod/p/' . $target . '/restore');

        $response = $this->post('/mod/p/' . $target . '/restore');

        $this->assertRedirectContains($response, '?page=2#p' . $target);
        self::assertSame(0, (int) $this->posts()->find($target)['is_deleted']);
    }

    public function test_a_moderator_deleting_their_own_reply_sees_an_author_deletion_they_can_restore(): void
    {
        $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory('Author deletion'));
        $author = $this->makeUser(['username' => 'stubownermod']);
        (new BoardModeratorRepository($this->db))->assign((int) $board['id'], (int) $author['id']);
        $thread = $this->makeThread($board, $author, 'A reply by a moderator', 'Opening body.');
        $reply = $this->posting()->reply($this->userEntity($author), $thread['thread_id'], ['body' => 'Author-deleted reply body.']);
        $topic = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];

        $this->actingAs($author);
        self::assertMatchesRegularExpression(
            '~Delete this reply\?</strong>\s*You can restore it\.~',
            $this->get($topic)->body(),
        );
        $deletion = $this->post('/posts/' . $reply . '/delete', ['confirm' => '1']);
        $this->assertRedirect($deletion, $topic . '#post-feedback-' . $reply);
        $page = $this->get($topic);
        $this->assertSeeText($page, 'Reply deleted. You can restore it.');
        $this->assertSeeText($page, 'Deleted by the author');
        $this->assertDontSeeText($page, 'Removed by a moderator');
        $this->assertSeeText($page, '/mod/p/' . $reply . '/restore');

        $reader = $this->makeUser(['username' => 'stubordinaryreader']);
        $this->actingAs($reader);
        $hidden = $this->get($topic);
        $this->assertDontSeeText($hidden, 'Deleted by the author');
        $this->assertDontSeeText($hidden, 'Author-deleted reply body.');
        $this->assertStatus(403, $this->post('/mod/p/' . $reply . '/restore'));

        $this->actingAs($author);
        $this->post('/mod/p/' . $reply . '/restore');
        self::assertSame(0, (int) $this->posts()->find($reply)['is_deleted']);
    }

    public function test_archived_board_stub_explains_when_the_reply_can_be_restored(): void
    {
        $seed = $this->seedDeletedReply();
        $this->db->run('UPDATE boards SET is_archived = 1 WHERE id = ?', [(int) $seed['board']['id']]);

        $page = $this->get('/t/' . $seed['thread']['thread_id'] . '-' . $seed['thread']['slug']);
        $this->assertSeeText($page, 'You can restore it after the board is unarchived.');
        $this->assertDontSeeText($page, '/mod/p/' . $seed['reply'] . '/restore');
        $this->assertStatus(403, $this->post('/mod/p/' . $seed['reply'] . '/restore'));
    }
}
