<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Response;
use App\Repository\BoardModeratorRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadUserRepository;
use DOMDocument;
use DOMXPath;
use Tests\Support\TestCase;

/** The Discussions return (and from_board/board_page) through every covered topic write (Release A). */
final class AppReadingOriginTest extends TestCase
{
    private const RETURN = '/tags/catch-up?sort=newest&unread=1';

    protected function setUp(): void
    {
        parent::setUp();
        // No test here creates an administrator, and without one every request redirects to /setup.
        $this->makeAdmin();
    }

    /** @return array{0:array,1:array,2:array,3:string} board, author, topic, topic URL */
    private function topic(array $boardAttrs = []): array
    {
        $board = $this->makeBoard($this->makeCategory(), $boardAttrs);
        $author = $this->makeUser();
        $topic = $this->makeThread($board, $author, 'Origin topic');
        return [$board, $author, $topic, '/t/' . $topic['thread_id'] . '-' . $topic['slug']];
    }

    private function xpath(Response $response): DOMXPath
    {
        $doc = new DOMDocument();
        $doc->loadHTML($response->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        return new DOMXPath($doc);
    }

    /** Where the topic's way back leads when that is the list it was opened from; null when it is the topic's own board. */
    private function back(Response $response): ?string
    {
        $url = $this->xpath($response)->query('//header//a[@class="phone-back"]')->item(0)?->getAttribute('href');
        self::assertNotNull($url, 'every topic has a way back');

        return str_starts_with($url, '/c/') ? null : $url;
    }

    public function test_return_survives_only_for_listing_paths_on_get_and_post(): void
    {
        [, , $topic, $url] = $this->topic();
        $this->actingAs($this->makeUser());
        foreach (['/discussions', '/discussions?tags=a,b&unread=1', self::RETURN] as $ok) {
            self::assertSame($ok . '#discussion-' . $topic['thread_id'], $this->back($this->get($url, ['return' => $ok])));
        }
        foreach (['//evil.example/discussions', '/\\evil.example', 'https://evil.example/discussions', '/admin',
                  '/tags/../admin', '/tags/Catch-Up', '/discussions/x', "/discussions\t", ['/discussions']] as $bad) {
            self::assertNull($this->back($this->get($url, ['return' => $bad])), var_export($bad, true));
        }
        $reply = '/t/' . $topic['thread_id'] . '/reply';
        $failed = $this->post($reply, ['body' => '   ', 'return' => self::RETURN]);
        $this->assertStatus(422, $failed);
        self::assertSame(self::RETURN . '#discussion-' . $topic['thread_id'], $this->back($failed));
        self::assertNull($this->back($this->post($reply, ['body' => '   ', 'return' => '//evil.example/discussions'])));
    }

    public function test_unread_jump_and_canonical_slug_keep_the_whole_origin(): void
    {
        [$board, $author, $topic, $url] = $this->topic();
        $reader = $this->makeUser();
        (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], (int) $topic['thread_id'], (int) $topic['post_id']);
        $this->posting()->reply($this->userEntity($author), (int) $topic['thread_id'], ['body' => 'Unread for the reader.']);
        $this->actingAs($reader);
        $origin = ['from_board' => (string) $board['id'], 'board_page' => '2', 'return' => self::RETURN];
        $this->assertRedirect($this->get($url, ['unread' => '1'] + $origin), $url . '?' . http_build_query(['page' => 1] + $origin) . '#first-unread');
        $this->assertRedirect($this->get('/t/' . $topic['thread_id'] . '-stale', ['unread' => '1'] + $origin), $url . '?unread=1&' . http_build_query($origin));
    }

    public function test_reply_form_redirects_and_validation_keep_the_origin(): void
    {
        [$board, , $topic, $url] = $this->topic();
        $this->actingAs($this->makeUser());
        $reply = '/t/' . $topic['thread_id'] . '/reply';
        self::assertSame(self::RETURN, $this->xpath($this->get($url, ['return' => self::RETURN]))->evaluate('string(//form[@action="' . $reply . '"]//input[@name="return"]/@value)'));
        $query = http_build_query(['return' => self::RETURN]);
        $this->assertRedirectContains($this->post($reply, ['body' => 'Back to the list after this.', 'return' => self::RETURN]), '?' . $query . '#p');
        $this->db->run('UPDATE boards SET require_approval = 1 WHERE id = ?', [$board['id']]);
        $this->assertRedirect($this->post($reply, ['body' => 'Held for review.', 'return' => self::RETURN]), $url . '?' . $query);
    }

    public function test_inline_edit_redirect_replay_conflict_and_validation_keep_the_origin(): void
    {
        [, , $topic, $url] = $this->topic();
        $writer = $this->makeUser();
        $postId = $this->posting()->reply($this->userEntity($writer), (int) $topic['thread_id'], ['body' => 'First words.']);
        $this->actingAs($writer);
        $edit = '/posts/' . $postId . '/edit';
        self::assertSame(self::RETURN, $this->xpath($this->get($url, ['return' => self::RETURN]))->evaluate('string(//form[@action="' . $edit . '"]//input[@name="return"]/@value)'));
        $payload = ['body' => 'Corrected once.', 'edit_base' => $this->editBase($postId), 'idempotency_key' => 'release-a-edit', 'return' => self::RETURN];
        $saved = $this->post($edit, $payload);
        $this->assertRedirectContains($saved, '?' . http_build_query(['return' => self::RETURN]) . '#p' . $postId);
        self::assertSame($saved->getHeader('location'), $this->post($edit, $payload)->getHeader('location'));
        $conflict = $this->post($edit, ['body' => 'From a stale tab.', 'idempotency_key' => 'release-a-stale'] + $payload);
        $this->assertStatus(409, $conflict);
        self::assertSame(self::RETURN . '#discussion-' . $topic['thread_id'], $this->back($conflict));
        $invalid = $this->post($edit, ['body' => '', 'edit_base' => $this->editBase($postId), 'idempotency_key' => 'release-a-empty', 'return' => self::RETURN]);
        $this->assertStatus(422, $invalid);
        self::assertSame(self::RETURN . '#discussion-' . $topic['thread_id'], $this->back($invalid));
    }

    public function test_deletes_keep_the_origin_and_a_removed_topic_returns_to_its_list(): void
    {
        [$board, $author, $topic, $url] = $this->topic();
        $writer = $this->makeUser();
        $moderator = $this->makeUser(['role' => 'moderator']);
        (new BoardModeratorRepository($this->db))->assign((int) $board['id'], (int) $moderator['id']);
        $first = $this->posting()->reply($this->userEntity($writer), (int) $topic['thread_id'], ['body' => 'First reply.']);
        $second = $this->posting()->reply($this->userEntity($writer), (int) $topic['thread_id'], ['body' => 'Second reply.']);
        $query = http_build_query(['return' => self::RETURN]);
        $this->actingAs($writer);
        $this->assertRedirectContains($this->post('/posts/' . $first . '/delete', ['return' => self::RETURN]), '?' . $query . '#p' . $first);
        $this->assertRedirect($this->post('/posts/' . $first . '/delete', ['confirm' => '1', 'return' => self::RETURN]), $url . '?' . $query . '#post-delete-feedback');
        $this->assertRedirect($this->post('/posts/' . $first . '/delete', ['confirm' => '1', 'return' => self::RETURN]), $url . '?' . $query);
        $own = $this->makeThread($board, $writer, 'Retracted alone');
        $this->assertRedirect($this->post('/posts/' . $own['post_id'] . '/delete', ['confirm' => '1', 'return' => self::RETURN]), self::RETURN);
        $this->actingAs($moderator);
        $this->assertRedirectContains($this->post('/posts/' . $second . '/delete', ['reason' => 'Off topic', 'return' => self::RETURN]), '?' . $query . '#post-feedback-' . $second);
        $this->assertRedirect($this->post('/posts/' . $topic['post_id'] . '/delete', ['reason' => 'Duplicate', 'return' => self::RETURN]), self::RETURN);
        $plain = $this->makeThread($board, $author, 'No list to return to');
        $this->assertRedirect($this->post('/posts/' . $plain['post_id'] . '/delete', ['reason' => 'Duplicate']), '/c/' . $board['slug']);
        // Removing an opening post is the one place return becomes the whole
        // Location, so an unsafe value falls back to the board.
        $hostile = $this->makeThread($board, $author, 'Removed with a hostile return');
        $this->assertRedirect($this->post('/posts/' . $hostile['post_id'] . '/delete', ['reason' => 'Duplicate', 'return' => 'https://evil.example/discussions']), '/c/' . $board['slug']);
        $this->actingAs($writer);
        $retracted = $this->makeThread($board, $writer, 'Retracted with a hostile return');
        $this->assertRedirect($this->post('/posts/' . $retracted['post_id'] . '/delete', ['confirm' => '1', 'return' => '//evil.example/discussions']), '/c/' . $board['slug']);
    }

    public function test_tag_update_returns_to_the_same_page_and_origin(): void
    {
        [$board, $author, $topic, $url] = $this->topic();
        $tag = (new TagRepository($this->db))->create('origin-tag', 'Origin tag', null, (int) $author['id']);
        $this->actingAs($author);
        $form = '//form[@action="/t/' . $topic['thread_id'] . '/tags"]';
        $page = $this->xpath($this->get($url, ['return' => self::RETURN]));
        self::assertSame([self::RETURN, 1], [$page->evaluate("string($form//input[@name='return']/@value)"), $page->query("$form//input[@name='page']")->length]);
        $origin = ['from_board' => (string) $board['id'], 'board_page' => '3', 'return' => self::RETURN];
        $this->assertRedirect(
            $this->post('/t/' . $topic['thread_id'] . '/tags', ['tag_ids' => [(string) $tag], 'page' => '2'] + $origin),
            $url . '?' . http_build_query(['page' => 2] + $origin),
        );
    }
}
