<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use Tests\Support\TestCase;

final class AppPostingTest extends TestCase
{
    /** @var array<string,mixed> */
    private array $author;
    /** @var array<string,mixed> */
    private array $board;
    private int $boardId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->makeAdmin();
        $this->author = $this->makeUser(['username' => 'poster']);
        $categoryId = $this->makeCategory('General');
        $this->board = $this->makeBoard($categoryId, ['slug' => 'general', 'name' => 'General']);
        $this->boardId = (int) $this->board['id'];
    }

    public function test_user_creates_a_thread_with_consistent_counters(): void
    {
        $this->actingAs($this->author);
        $this->get('/c/general');
        $response = $this->post('/threads', [
            'board_id' => $this->boardId,
            'title' => 'My first topic',
            'body' => 'Hello everyone!',
        ]);
        $this->assertRedirectContains($response, '/t/');

        $thread = $this->db->fetch('SELECT * FROM threads WHERE board_id = ?', [$this->boardId]);
        self::assertNotNull($thread);
        self::assertSame(0, (int) $thread['reply_count']); // reply_count excludes the OP

        $op = $this->db->fetch('SELECT * FROM posts WHERE thread_id = ?', [$thread['id']]);
        self::assertSame(1, (int) $op['is_op']);

        $board = $this->boards()->find($this->boardId);
        self::assertSame(1, (int) $board['thread_count']);
        self::assertSame(1, (int) $board['post_count']);
        self::assertSame(1, (int) $this->users()->find((int) $this->author['id'])['post_count']);
    }

    public function test_reply_updates_counters_transactionally(): void
    {
        $thread = $this->makeThread($this->board, $this->author, 'Topic', 'OP body');
        $replier = $this->makeUser(['username' => 'replier']);

        $this->actingAs($replier);
        $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $response = $this->post('/t/' . $thread['thread_id'] . '/reply', ['body' => 'Nice topic!']);
        $this->assertRedirectContains($response, '#p');

        $row = $this->threads()->find($thread['thread_id']);
        self::assertSame(1, (int) $row['reply_count']);
        self::assertSame(2, (int) $this->boards()->find($this->boardId)['post_count']);
        self::assertSame(1, (int) $this->users()->find((int) $replier['id'])['post_count']);
    }

    public function test_locked_thread_rejects_replies(): void
    {
        $thread = $this->makeThread($this->board, $this->author, 'Locked topic');
        $this->threads()->setLocked($thread['thread_id'], true);

        $replier = $this->makeUser();
        $this->actingAs($replier);
        $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $response = $this->post('/t/' . $thread['thread_id'] . '/reply', ['body' => 'let me in']);
        $this->assertStatus(403, $response);
        self::assertSame(0, (int) $this->threads()->find($thread['thread_id'])['reply_count']);
    }

    public function test_owner_can_edit_their_post(): void
    {
        $thread = $this->makeThread($this->board, $this->author, 'Topic', 'original body');
        $postId = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ?', [$thread['thread_id']]);

        $this->actingAs($this->author);
        $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $response = $this->post('/posts/' . $postId . '/edit', ['edit_base' => $this->editBase($postId), 'body' => 'edited body']);
        $this->assertRedirectContains($response, '#p' . $postId);

        $post = $this->posts()->find($postId);
        self::assertSame('edited body', $post['body']);
        self::assertNotNull($post['edited_at']);
    }

    public function test_user_cannot_edit_another_users_post(): void
    {
        $thread = $this->makeThread($this->board, $this->author, 'Topic');
        $postId = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ?', [$thread['thread_id']]);

        $other = $this->makeUser(['username' => 'intruder']);
        $this->actingAs($other);
        $this->get('/');
        $response = $this->post('/posts/' . $postId . '/edit', ['edit_base' => $this->editBase($postId), 'body' => 'hijacked']);
        $this->assertStatus(403, $response);
        self::assertNotSame('hijacked', $this->posts()->find($postId)['body']);
    }

    public function test_user_cannot_delete_another_users_post(): void
    {
        $thread = $this->makeThread($this->board, $this->author, 'Topic');
        $postId = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ?', [$thread['thread_id']]);

        $other = $this->makeUser(['username' => 'notyours']);
        $this->actingAs($other);
        $this->get('/');
        $this->assertStatus(403, $this->post('/posts/' . $postId . '/delete'));
        self::assertSame(0, (int) $this->posts()->find($postId)['is_deleted']);
    }

    public function test_owner_soft_delete_hides_post_and_decrements_counters(): void
    {
        $thread = $this->makeThread($this->board, $this->author, 'Topic', 'OP');
        $replier = $this->makeUser(['username' => 'rep']);
        $reply = $this->posting()->reply($this->userEntity($replier), $thread['thread_id'], ['body' => 'zzz-reply-marker-xyz']);

        $this->actingAs($replier);
        $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $response = $this->post('/posts/' . $reply . '/delete', ['confirm' => '1']);
        $this->assertRedirectContains($response, '/t/');

        $post = $this->posts()->find($reply);
        self::assertSame(1, (int) $post['is_deleted']);
        self::assertSame(0, (int) $this->threads()->find($thread['thread_id'])['reply_count']);
        self::assertSame(1, (int) $this->boards()->find($this->boardId)['post_count']); // OP remains
        self::assertSame(0, (int) $this->users()->find((int) $replier['id'])['post_count']);

        // Deleted post is hidden from the thread view.
        $this->assertDontSeeText($this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']), 'zzz-reply-marker-xyz');
    }

    public function test_owner_repeat_delete_is_neutral_and_does_not_repeat_accounting(): void
    {
        $thread = $this->makeThread($this->board, $this->author, 'Topic', 'OP');
        $replier = $this->makeUser(['username' => 'repeatowner']);
        $reply = $this->posting()->reply($this->userEntity($replier), $thread['thread_id'], ['body' => 'Delete once only.']);
        $user = $this->userEntity($replier);

        $first = $this->posting()->deleteOwnPost($user, $reply, true);
        $second = $this->posting()->deleteOwnPost($user, $reply, true);

        self::assertTrue($first['did_delete_reply']);
        self::assertFalse($second['did_delete_reply']);
        self::assertSame(0, (int) $this->threads()->find($thread['thread_id'])['reply_count']);
        self::assertSame(1, (int) $this->boards()->find($this->boardId)['post_count']);
        self::assertSame(0, (int) $this->users()->find((int) $replier['id'])['post_count']);
        $this->assertDontSeeText($this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']), 'Delete once only.');
    }

    public function test_owner_http_repeat_delete_gets_neutral_feedback_without_leaking_to_others(): void
    {
        $thread = $this->makeThread($this->board, $this->author, 'Topic', 'OP');
        $replier = $this->makeUser(['username' => 'repeathttpowner']);
        $reply = $this->posting()->reply($this->userEntity($replier), $thread['thread_id'], ['body' => 'Delete once only.']);
        $topic = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];

        $this->actingAs($replier);
        $this->get($topic);
        $this->post('/posts/' . $reply . '/delete', ['confirm' => '1']);
        $repeat = $this->post('/posts/' . $reply . '/delete', ['confirm' => '1']);

        $this->assertRedirect($repeat, $topic);
        $this->assertSeeText($this->get($topic), 'This reply is already hidden. A moderator with permission can restore it.');

        $this->actingAs($this->makeUser(['username' => 'repeathttpstranger']));
        $this->assertStatus(404, $this->post('/posts/' . $reply . '/delete', ['confirm' => '1']));
    }

    /**
     * WCAG 2.2 SC 3.3.4: deleting your own post is checked before it happens.
     * The menu's "Delete reply" button carries confirm=1; a POST without it —
     * a stale one-click form, or a crafted request — deletes nothing.
     */
    public function test_owner_delete_without_confirmation_changes_nothing(): void
    {
        $thread = $this->makeThread($this->board, $this->author, 'Topic', 'OP');
        $replier = $this->makeUser(['username' => 'unconfirmed']);
        $reply = $this->posting()->reply($this->userEntity($replier), $thread['thread_id'], ['body' => 'still here']);

        $this->actingAs($replier);
        $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $response = $this->post('/posts/' . $reply . '/delete');

        $this->assertRedirectContains($response, '#p' . $reply);
        self::assertSame(0, (int) $this->posts()->find($reply)['is_deleted']);
        self::assertSame(1, (int) $this->threads()->find($thread['thread_id'])['reply_count']);
        $this->assertSeeText($this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']), 'Nothing was deleted.');
    }

    public function test_owner_topic_retraction_requires_confirmation(): void
    {
        $thread = $this->makeThread($this->board, $this->author, 'Solo topic', 'The opening body stays until confirmation.');
        $postId = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$thread['thread_id']]);
        $topic = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];

        $this->actingAs($this->author);
        $this->get($topic);
        $refused = $this->post('/posts/' . $postId . '/delete');

        $this->assertRedirectContains($refused, '#p' . $postId);
        $landing = $this->get($topic);
        $this->assertStatus(200, $landing);
        $this->assertSeeText($landing, 'Nothing was deleted.');
        $this->assertSeeText($landing, 'The opening body stays until confirmation.');

        $confirmed = $this->post('/posts/' . $postId . '/delete', ['confirm' => '1']);
        $this->assertRedirect($confirmed, '/c/' . $this->board['slug']);
        $this->assertStatus(404, $this->get($topic));
    }

    /**
     * D8: a member deleting their reply on page 3 lands back on page 3, where
     * the post was, with a focusable deletion notice in the scoped feedback
     * slot that now stands in the post's place.
     */
    public function test_owner_delete_returns_to_the_page_that_held_the_reply(): void
    {
        $thread = $this->makeThread($this->board, $this->author, 'A long topic', 'OP');
        $replier = $this->makeUser(['username' => 'pagethree']);
        $filler = $this->makeUser(['username' => 'filler']);
        $ids = [];
        for ($n = 1; $n <= 45; $n++) {
            $ids[$n] = $this->posting()->reply($this->userEntity($n === 42 ? $replier : $filler), $thread['thread_id'], ['body' => 'reply number ' . $n]);
        }
        $topic = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];

        $this->actingAs($replier);
        $this->get($topic, ['page' => 3]);
        $response = $this->post('/posts/' . $ids[42] . '/delete', ['confirm' => '1']);

        $this->assertRedirect($response, $topic . '?page=3#post-delete-feedback');
        self::assertSame(1, (int) $this->posts()->find($ids[42])['is_deleted']);
        $landing = $this->get($topic, ['page' => 3])->body();
        self::assertMatchesRegularExpression(
            '~<div class="flash" role="status" id="post-delete-feedback" data-thread-feedback tabindex="-1" autofocus>Reply deleted\. A moderator with permission can restore it\.</div>\s*<article[^>]+id="p' . $ids[43] . '"~',
            $landing,
            'the feedback stands where the deleted reply was, right before the reply that took its place',
        );
        self::assertSame(1, substr_count($landing, 'Reply deleted.'), 'the message is shown once, in its scoped slot');
    }

    public function test_staff_self_delete_focuses_the_retained_stub_on_its_page(): void
    {
        $thread = $this->makeThread($this->board, $this->author, 'Staff deletion placement', 'OP');
        $staff = $this->makeAdmin(['username' => 'staffselfdelete']);
        $filler = $this->makeUser(['username' => 'stafffiller']);
        for ($n = 1; $n <= 18; $n++) {
            $this->posting()->reply($this->userEntity($filler), $thread['thread_id'], ['body' => 'Filler reply ' . $n]);
        }
        $target = $this->posting()->reply($this->userEntity($staff), $thread['thread_id'], ['body' => 'The staff reply on page one.']);
        $next = $this->posting()->reply($this->userEntity($filler), $thread['thread_id'], ['body' => 'An already removed reply on page two.']);
        $this->posting()->reply($this->userEntity($filler), $thread['thread_id'], ['body' => 'A live reply on page two.']);
        $topic = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];

        $this->actingAs($staff);
        $this->get($topic);
        $this->post('/posts/' . $next . '/delete', ['reason' => 'remove the successor']);
        $response = $this->post('/posts/' . $target . '/delete', ['confirm' => '1']);

        $feedback = 'post-feedback-' . $target;
        $this->assertRedirect($response, $topic . '#' . $feedback);
        $landing = $this->get($topic);
        $this->assertStatus(200, $landing);
        self::assertStringContainsString('id="' . $feedback . '" data-thread-feedback', $landing->body());
        $this->assertSeeText($landing, 'Reply deleted.');
        $this->assertSeeText($landing, 'The staff reply on page one.');
    }

    public function test_deleting_the_only_reply_on_the_last_page_lands_on_the_new_last_page(): void
    {
        $thread = $this->makeThread($this->board, $this->author, 'Twenty-one posts', 'OP');
        $replier = $this->makeUser(['username' => 'lastpage']);
        $filler = $this->makeUser(['username' => 'filler2']);
        $last = 0;
        for ($n = 1; $n <= 20; $n++) {
            $last = $this->posting()->reply($this->userEntity($n === 20 ? $replier : $filler), $thread['thread_id'], ['body' => 'reply number ' . $n]);
        }
        $topic = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];

        $this->actingAs($replier);
        $this->get($topic, ['page' => 2]);
        $response = $this->post('/posts/' . $last . '/delete', ['confirm' => '1']);

        // Page 2 held only this reply and no longer exists.
        $this->assertRedirect($response, $topic . '#post-delete-feedback');
        $landing = $this->get($topic)->body();
        self::assertMatchesRegularExpression(
            '~</article>\s*(?:<div class="post-day-divider"[^>]*>.*?</div>\s*)?<div class="flash" role="status" id="post-delete-feedback" data-thread-feedback tabindex="-1" autofocus>Reply deleted\. A moderator with permission can restore it\.</div>\s*</div>~s',
            $landing,
            'the feedback closes the stream when the deleted reply was the last post',
        );
    }

    public function test_xss_payload_in_post_is_sanitised_on_render(): void
    {
        $this->actingAs($this->author);
        $this->get('/c/general');
        $this->post('/threads', [
            'board_id' => $this->boardId,
            'title' => 'XSS attempt',
            'body' => "Hi <script>alert('x')</script> [bad](javascript:alert(1))",
        ]);

        $thread = $this->db->fetch('SELECT * FROM threads WHERE board_id = ?', [$this->boardId]);

        // The cached, sanitised render contains no executable content.
        $op = $this->db->fetch('SELECT body_html FROM posts WHERE thread_id = ? AND is_op = 1', [$thread['id']]);
        self::assertStringNotContainsString('<script', (string) $op['body_html']);
        self::assertStringNotContainsString('javascript:', (string) $op['body_html']);

        // A reader (guest) never sees a live script or javascript: link in the page.
        $this->logoutClient();
        $view = $this->get('/t/' . $thread['id'] . '-' . $thread['slug']);
        $this->assertStatus(200, $view);
        $this->assertDontSeeText($view, '<script>alert');
        $this->assertDontSeeText($view, 'href="javascript:');
    }

    public function test_guest_cannot_create_thread(): void
    {
        // Guest with a valid CSRF token still gets bounced to login.
        $this->get('/login');
        $response = $this->post('/threads', [
            'board_id' => $this->boardId,
            'title' => 'guest topic',
            'body' => 'nope',
        ]);
        $this->assertRedirectContains($response, '/login');
    }

    public function test_empty_body_is_rejected_with_validation_error(): void
    {
        $this->actingAs($this->author);
        $this->get('/c/general');
        $response = $this->post('/threads', [
            'board_id' => $this->boardId,
            'title' => 'Has title',
            'body' => '   ',
        ]);
        $this->assertStatus(422, $response);
        $this->assertSeeText($response, 'Write something');
    }
}
