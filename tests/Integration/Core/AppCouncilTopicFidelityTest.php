<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use Tests\Support\TestCase;

/**
 * Council-topic (thread) visual-fidelity pass against the Imladris UI kit
 * (ui_kits/retroboards Conversation + components/forum Post / JoinBar).
 *
 * These assert OBSERVABLE render behaviour, not the presence of static markup:
 *  - the per-post identity column carries the author's "regard" (commends)
 *    plinth, drawn from the real users.reputation;
 *  - that plinth is suppressed for an anonymous post, so masking a byline never
 *    leaks the real author's reputation (a deanonymisation channel);
 *  - the guest reply link follows the conversation;
 *  - the breadcrumb resolves to a two-hop Forum index / #board back-trail.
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

    public function test_post_avatar_shows_the_author_regard_plinth(): void
    {
        $board = $this->makeBoard($this->cat, ['slug' => 'commons']);
        $author = $this->makeUser(['username' => 'erestor', 'display_name' => 'Erestor']);
        $this->setReputation((int) $author['id'], 4242);
        $t = $this->makeThread($board, $author, 'Who changed what', 'The diff is small.');

        $resp = $this->get('/t/' . $t['thread_id'] . '-' . $t['slug']);

        $this->assertStatus(200, $resp);
        // The regard plinth renders, carrying the author's real reputation, and
        // says what the number counts in words: the same star also marks a
        // starred topic and the Commend reaction, and a phone has no tooltip
        // (thread-view audit U11, owner's reputation-label decision; ADR 0074
        // revises ADR 0030 #10). Assistive technology reads one phrase.
        $this->assertSeeText($resp, 'regard-block');
        $this->assertSeeText($resp, '4,242');
        $this->assertSeeText($resp, 'title="4,242 reputation"');
        $xpath = $this->xpath($resp->body());
        $block = $xpath->query('//span[contains(concat(" ", normalize-space(@class), " "), " regard-block ")]')->item(0);
        self::assertNotNull($block);
        $label = $xpath->query('.//span[contains(concat(" ", normalize-space(@class), " "), " regard-label ")]', $block)->item(0);
        self::assertNotNull($label, 'the unit is printed under the number');
        self::assertSame('reputation', trim($label->textContent));
        self::assertSame('true', $label->getAttribute('aria-hidden'));
        $spoken = $xpath->query('.//span[contains(concat(" ", normalize-space(@class), " "), " sr-only ")]', $block)->item(0);
        self::assertSame('4,242 reputation', trim((string) $spoken?->textContent));
        self::assertStringNotContainsString('commends', $block->ownerDocument->saveHTML($block));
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
        // No regard plinth at all (the only post is anonymous) and the real
        // author's reputation never appears on the page.
        $this->assertDontSeeText($resp, 'regard-block');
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

    public function test_breadcrumb_back_trail_resolves_to_forum_index_and_board(): void
    {
        $board = $this->makeBoard($this->cat, ['slug' => 'audit-trails', 'name' => 'audit-trails']);
        $author = $this->makeUser(['username' => 'cirdan']);
        $t = $this->makeThread($board, $author, 'A topic', 'Body.');

        $resp = $this->get('/t/' . $t['thread_id'] . '-' . $t['slug']);

        $this->assertStatus(200, $resp);
        // The first breadcrumb always opens the Boards directory.
        $this->assertSeeText($resp, '<nav class="breadcrumb" aria-label="Breadcrumb">');
        $this->assertSeeText($resp, 'class="breadcrumb-back" href="/?pane=boards"');
        $this->assertSeeText($resp, 'Forum index</a>');
        $this->assertSeeText($resp, 'breadcrumb-board');
    }
}
