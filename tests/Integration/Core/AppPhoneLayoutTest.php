<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Response;
use App\Repository\ThreadUserRepository;
use DOMDocument;
use DOMElement;
use DOMXPath;
use Tests\Support\TestCase;

/**
 * What the phone layout needs from the server (ADR 0077): the controls that
 * left a phone's rows and title bars keep a home that works without scripts.
 * How the layout looks is pinned by tests/browser/phone-layout.spec.ts.
 */
final class AppPhoneLayoutTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->makeAdmin(['username' => 'phone_layout_admin']);
    }

    private function dom(Response $response): DOMXPath
    {
        $this->assertStatus(200, $response);
        $document = new DOMDocument();
        self::assertTrue($document->loadHTML('<?xml encoding="UTF-8">' . $response->body(), LIBXML_NOERROR | LIBXML_NOWARNING));
        return new DOMXPath($document);
    }

    private static function class(string $name): string
    {
        return 'contains(concat(" ", normalize-space(@class), " "), " ' . $name . ' ")';
    }

    private function one(DOMXPath $dom, string $query, ?DOMElement $context = null): DOMElement
    {
        $nodes = $dom->query($query, $context);
        self::assertNotFalse($nodes, $query);
        self::assertSame(1, $nodes->length, $query);
        $node = $nodes->item(0);
        self::assertInstanceOf(DOMElement::class, $node, $query);
        return $node;
    }

    public function test_an_inbox_row_marks_a_starred_title_and_offers_the_star_in_its_menu(): void
    {
        $board = $this->makeBoard($this->makeCategory());
        $author = $this->makeUser();
        $reader = $this->makeUser();
        $states = new ThreadUserRepository($this->db);
        $topics = [];
        foreach (['Kept for later', 'Passing through'] as $title) {
            $topics[$title] = (int) $this->makeThread($board, $author, $title)['thread_id'];
            $states->markUnread((int) $reader['id'], $topics[$title]);
        }
        $states->setStar((int) $reader['id'], $topics['Kept for later'], true);
        $this->actingAs($reader);

        $view = '/inbox?scope=unread&order=newest';
        $dom = $this->dom($this->get('/inbox', ['scope' => 'unread', 'order' => 'newest']));
        foreach (['Kept for later' => [1, 'Unstar', '0'], 'Passing through' => [0, 'Star', '1']] as $title => [$marks, $label, $next]) {
            $row = $this->one($dom, '//li[@data-inbox-row][@data-thread-id="' . $topics[$title] . '"]');
            // The mark is the title's neighbour, never part of the link's own name.
            $mark = './/span[@class="thread-title-text"]/a[@class="thread-title"]/following-sibling::span[@class="thread-star-mark"][@role="img"][@aria-label="Starred"]';
            self::assertSame($marks, $dom->query($mark, $row)->length, $title);

            $form = $this->one($dom, './/div[@class="thread-row-menu-panel"]/form[' . self::class('thread-row-menu-star') . ']', $row);
            self::assertSame('/t/' . $topics[$title] . '/star', $form->getAttribute('action'));
            self::assertSame('post', strtolower($form->getAttribute('method')));
            self::assertSame($label, trim($this->one($dom, './button[@type="submit"]', $form)->textContent));
            self::assertSame($next, $dom->evaluate('string(./input[@name="starred"]/@value)', $form));
            self::assertSame($view, $dom->evaluate('string(./input[@name="return"]/@value)', $form));
            self::assertNotSame('', $dom->evaluate('string(./input[@name="_token"]/@value)', $form));
            // The s shortcut keeps to the one toggle that carries its hook.
            self::assertSame(1, $dom->query('.//form[@data-inbox-action="star"]', $row)->length, $title);
        }

        $response = $this->post('/t/' . $topics['Kept for later'] . '/star', ['starred' => '0', 'return' => $view]);
        $this->assertRedirect($response, $view);
        self::assertFalse($states->isStarred((int) $reader['id'], $topics['Kept for later']));
    }

    public function test_a_reader_who_cannot_write_gets_no_star_in_the_row_menu(): void
    {
        $board = $this->makeBoard($this->makeCategory());
        $reader = $this->makeUser();
        $topic = $this->makeThread($board, $this->makeUser(), 'Read only');
        $states = new ThreadUserRepository($this->db);
        $states->setStar((int) $reader['id'], (int) $topic['thread_id'], true);
        $states->markUnread((int) $reader['id'], (int) $topic['thread_id']);
        $this->db->run("UPDATE users SET status = 'suspended', suspended_until = ? WHERE id = ?", [gmdate('Y-m-d H:i:s', time() + 3600), (int) $reader['id']]);
        $this->actingAs($reader);

        $dom = $this->dom($this->get('/inbox', ['scope' => 'unread', 'order' => 'newest']));
        $row = $this->one($dom, '//li[@data-inbox-row][@data-thread-id="' . (int) $topic['thread_id'] . '"]');
        self::assertSame(0, $dom->query('.//form[' . self::class('thread-row-menu-star') . ']', $row)->length);
        self::assertSame(1, $dom->query('.//span[@class="thread-star-mark"]', $row)->length, 'the star itself still shows');
    }

    public function test_a_board_row_marks_a_starred_title(): void
    {
        $board = $this->makeBoard($this->makeCategory());
        $author = $this->makeUser();
        $reader = $this->makeUser();
        $starred = (int) $this->makeThread($board, $author, 'Starred here')['thread_id'];
        $plain = (int) $this->makeThread($board, $author, 'Plain here')['thread_id'];
        (new ThreadUserRepository($this->db))->setStar((int) $reader['id'], $starred, true);
        $this->actingAs($reader);

        $dom = $this->dom($this->get('/c/' . $board['slug']));
        $mark = '/following-sibling::span[@class="thread-star-mark"][@role="img"][@aria-label="Starred"]';
        self::assertSame(1, $dom->query('//a[@id="board-topic-' . $starred . '"]' . $mark)->length);
        self::assertSame(0, $dom->query('//a[@id="board-topic-' . $plain . '"]' . $mark)->length);
    }
}
