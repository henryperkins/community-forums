<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use Tests\Support\TestCase;

/**
 * Council-topic (thread) visual-fidelity pass against the Imladris UI kit
 * (ui_kits/retroboards Conversation + components/forum Post / JoinBar).
 *
 * These assert OBSERVABLE render behaviour, not the presence of static markup:
 *  - each post's byline says the author's standing, read from the real
 *    users.reputation;
 *  - an anonymous post says none, so masking a byline never leaks the real
 *    author's reputation (a deanonymisation channel);
 *  - the guest reply link follows the conversation;
 *  - one way back, to the topic's own board.
 */
final class AppCouncilTopicFidelityTest extends TestCase
{
    private int $cat;

    protected function setUp(): void
    {
        parent::setUp();
        $this->makeAdmin(['username' => 'siteadmin']);
        $this->cat = $this->makeCategory();
    }

    private function setReputation(int $userId, int $rep): void
    {
        $this->db->run('UPDATE users SET reputation = ? WHERE id = ?', [$rep, $userId]);
    }

    private function xpath(string $html): \DOMXPath
    {
        $document = new \DOMDocument();
        $previous = libxml_use_internal_errors(true);
        $document->loadHTML('<?xml encoding="UTF-8">' . $html);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);

        return new \DOMXPath($document);
    }

    public function test_a_posts_byline_says_the_authors_reputation(): void
    {
        $board = $this->makeBoard($this->cat, ['slug' => 'commons']);
        $author = $this->makeUser(['username' => 'erestor', 'display_name' => 'Erestor']);
        $this->setReputation((int) $author['id'], 4242);
        $t = $this->makeThread($board, $author, 'Who changed what', 'The diff is small.');

        $resp = $this->get('/t/' . $t['thread_id'] . '-' . $t['slug']);

        $this->assertStatus(200, $resp);
        // The author's line carries their real reputation and says in words what
        // the number counts: the star that once stood beside it also marks a
        // starred topic and the Commend reaction, and a phone has no tooltip
        // (thread-view audit U11, owner's reputation-label decision; ADRs 0074,
        // 0078). It is said once, in plain text that is read out as it is drawn.
        $standing = $this->xpath($resp->body())->query('//article//span[@class="post-standing"]');
        self::assertSame(1, $standing->length);
        self::assertSame('Legend · 4,242 reputation', trim((string) $standing->item(0)?->textContent));
        self::assertSame(1, substr_count($resp->body(), '4,242'));
    }

    public function test_anonymous_post_does_not_leak_the_author_regard(): void
    {
        $board = $this->makeBoard($this->cat, ['slug' => 'anon', 'allow_anonymous' => 1]);
        $author = $this->makeUser(['username' => 'galadriel', 'display_name' => 'Galadriel Real']);
        $this->setReputation((int) $author['id'], 7777);
        $t = $this->posting()->createThread($this->userEntity($author), [
            'board_id' => (int) $board['id'], 'title' => 'Masked counsel', 'body' => 'secret', 'is_anonymous' => '1',
        ]);

        $resp = $this->get('/t/' . $t['thread_id'] . '-' . $t['slug']);

        $this->assertStatus(200, $resp);
        $this->assertSeeText($resp, 'Anonymous');
        // No standing at all (the only post is anonymous) and the real
        // author's reputation never appears on the page.
        $this->assertDontSeeText($resp, 'post-standing');
        $this->assertDontSeeText($resp, '7,777');
    }

    public function test_guest_can_log_in_to_reply_after_the_conversation(): void
    {
        $board = $this->makeBoard($this->cat, ['slug' => 'hall']);
        $author = $this->makeUser(['username' => 'mithrandir']);
        $t = $this->makeThread($board, $author, 'Open topic', 'Body.');

        $resp = $this->get('/t/' . $t['thread_id'] . '-' . $t['slug']);

        $this->assertStatus(200, $resp);
        $this->assertSeeText($resp, 'Log in to reply</a>');
        $this->assertDontSeeText($resp, 'class="thread-dock"');
    }

    public function test_the_way_back_names_the_board_and_leads_to_it(): void
    {
        $board = $this->makeBoard($this->cat, ['slug' => 'audit-trails', 'name' => 'audit-trails']);
        $author = $this->makeUser(['username' => 'cirdan']);
        $t = $this->makeThread($board, $author, 'A topic', 'Body.');

        $resp = $this->get('/t/' . $t['thread_id'] . '-' . $t['slug']);

        $this->assertStatus(200, $resp);
        // The header's Boards section opens the directory, so the topic itself
        // needs one way back: to its board (ADR 0078).
        $xpath = $this->xpath($resp->body());
        $back = $xpath->query('//header//a[@class="phone-back"]')->item(0);
        self::assertInstanceOf(\DOMElement::class, $back);
        self::assertSame(['/c/audit-trails', 'Back to audit-trails'], [$back->getAttribute('href'), trim($back->textContent)]);
        self::assertSame(1, $xpath->query('//nav//a[@href="/?pane=boards"]')->length);
    }
}
