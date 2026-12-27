<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\BoardMemberRepository;
use DOMDocument;
use DOMElement;
use DOMXPath;
use Tests\Support\TestCase;

/**
 * ADR 0072, release 3 (topic and board headers): a topic's header states its
 * standing, its counts and the reader's watch with the marks the lists and
 * menus use; a board's header marks its access and archive; the header
 * disclosures turn the set's chevron.
 */
final class AppHeaderMarksTest extends TestCase
{
    /** @var array<string, mixed> */
    private array $admin;

    protected function setUp(): void
    {
        parent::setUp();
        // An administrator completes setup, so the setup gate lets readers in.
        $this->admin = $this->makeAdmin(['username' => 'headmarks_admin']);
    }

    public function test_the_header_pills_lead_with_their_marks(): void
    {
        $author = $this->makeUser(['username' => 'headmarks_pills']);
        $board = $this->makeBoard($this->makeCategory('Header pills'), ['slug' => 'header-pills']);
        $standing = $this->makeThread($board, $author, 'Where the ratified decisions live');
        $this->setStanding((int) $standing['thread_id'], true, true, 'decision_made');

        $page = $this->get('/t/' . (int) $standing['thread_id'] . '-' . $standing['slug']);
        $this->assertStatus(200, $page);
        $dom = $this->dom($page->body());
        foreach ([
            ['span[contains(@class, "thread-state-chip") and contains(@class, "is-pinned")]', 'icon-pin', 'Pinned'],
            ['span[contains(@class, "thread-state-chip") and contains(@class, "is-locked")]', 'icon-lock', 'Locked'],
            ['span[contains(@class, "thread-status-chip")][@data-thread-status="decision_made"]', 'icon-decision', 'Decision made'],
        ] as [$chip, $icon, $word]) {
            $query = '//div[contains(@class, "thread-study-chips")]/' . $chip;
            self::assertSame(1, $dom->query($query)->length, $word);
            $mark = $this->firstChild($dom, $query);
            self::assertSame('svg', $mark->localName, $word);
            self::assertTrue(self::hasClass($mark, $icon), $word . ' leads with ' . $icon);
            self::assertSame('true', $mark->getAttribute('aria-hidden'), $word);
            self::assertSame($word, trim((string) $dom->query($query)->item(0)?->textContent), $word);
        }
        $heading = $dom->query('//h1[contains(@class, "thread-study-title")]')->item(0);
        self::assertInstanceOf(DOMElement::class, $heading);
        self::assertSame(0, $dom->query('.//*[local-name()="svg"]', $heading)->length, 'The heading names the topic alone.');
        self::assertSame('Where the ratified decisions live', trim($heading->textContent));

        foreach ([['open', 'icon-open', 'Open'], ['solved', 'icon-solved', 'Solved']] as [$status, $icon, $word]) {
            $topic = $this->makeThread($board, $author, 'A topic that is ' . $status);
            $this->setStanding((int) $topic['thread_id'], false, false, $status);
            $page = $this->get('/t/' . (int) $topic['thread_id'] . '-' . $topic['slug']);
            $this->assertStatus(200, $page);
            $dom = $this->dom($page->body());
            $query = '//div[contains(@class, "thread-study-chips")]/span[contains(@class, "thread-status-chip")][@data-thread-status="' . $status . '"]';
            self::assertSame(1, $dom->query($query)->length, $word);
            $mark = $this->firstChild($dom, $query);
            self::assertTrue(self::hasClass($mark, $icon), $word . ' leads with ' . $icon);
            self::assertSame($word, trim((string) $dom->query($query)->item(0)?->textContent), $word);
        }
    }

    public function test_topic_tools_states_the_status_with_its_mark(): void
    {
        $author = $this->makeUser(['username' => 'headmarks_tools_author']);
        $admin = $this->admin;
        $board = $this->makeBoard($this->makeCategory('Header tools'), ['slug' => 'header-tools']);
        $topic = $this->makeThread($board, $author, 'A decision recorded');
        $this->setStanding((int) $topic['thread_id'], false, false, 'decision_made');
        $path = '/t/' . (int) $topic['thread_id'] . '-' . $topic['slug'];

        // Staff may change a staff-set status, so Status is a disclosure; its
        // author may not, so Status is the drawer's static row.
        foreach ([[$admin, '//details[@data-topic-tools-section="standing"]/summary'], [$author, '//div[contains(@class, "topic-tools-status")][@data-topic-tools-section="standing"]']] as [$reader, $holder]) {
            $this->actingAs($reader);
            $page = $this->get($path);
            $this->assertStatus(200, $page);
            $dom = $this->dom($page->body());
            $values = $dom->query($holder . '/span[contains(@class, "topic-tools-value")]');
            self::assertSame(1, $values->length, $holder);
            $value = $values->item(0);
            self::assertInstanceOf(DOMElement::class, $value);
            $mark = $value->firstElementChild;
            self::assertInstanceOf(DOMElement::class, $mark, $holder);
            self::assertSame('svg', $mark->localName, $holder);
            self::assertTrue(self::hasClass($mark, 'label-mark'), $holder);
            self::assertTrue(self::hasClass($mark, 'icon-decision'), $holder);
            self::assertSame('Decision made', trim($value->textContent), $holder);
            $this->logoutClient();
        }
    }

    public function test_the_row_pill_draws_the_shared_mark(): void
    {
        $author = $this->makeUser(['username' => 'headmarks_rows']);
        $board = $this->makeBoard($this->makeCategory('Header rows'), ['slug' => 'header-rows']);
        $decided = $this->makeThread($board, $author, 'A decided topic');
        $open = $this->makeThread($board, $author, 'An open topic');
        $this->setStanding((int) $decided['thread_id'], false, false, 'decision_made');

        $page = $this->get('/c/header-rows');
        $this->assertStatus(200, $page);
        $dom = $this->dom($page->body());
        // A board row is found by its title link's id.
        $row = static fn (array $topic): string => '//li[.//a[@id="board-topic-' . (int) $topic['thread_id'] . '"]]';
        $pill = $row($decided) . '//span[contains(@class, "thread-row-status")]/span[contains(@class, "chip")]';
        self::assertSame(1, $dom->query($pill)->length);
        $mark = $this->firstChild($dom, $pill);
        self::assertTrue(self::hasClass($mark, 'icon-decision'));
        self::assertSame('Decision', trim((string) $dom->query($pill)->item(0)?->textContent));
        self::assertSame(1, $dom->query($row($open) . '//span[contains(@class, "thread-row-status")]')->length);
        self::assertSame(0, $dom->query($row($open) . '//span[contains(@class, "thread-row-status")]/*')->length, 'An open topic prints no pill.');
    }

    public function test_the_byline_counts_with_marks(): void
    {
        $author = $this->makeUser(['username' => 'headmarks_byline']);
        $other = $this->makeUser(['username' => 'headmarks_byline_reply']);
        $board = $this->makeBoard($this->makeCategory('Header byline'), ['slug' => 'header-byline']);
        $topic = $this->makeThread($board, $author, 'A topic with a tally');
        $path = '/t/' . (int) $topic['thread_id'] . '-' . $topic['slug'];

        foreach ([['1', ' reply', '1 reply'], ['2', ' replies', '2 replies']] as [$number, $noun, $spoken]) {
            $this->posting()->reply($this->userEntity($other), (int) $topic['thread_id'], ['body' => 'A reply that counts as ' . $number . '.']);
            $page = $this->get($path);
            $this->assertStatus(200, $page);
            $dom = $this->dom($page->body());
            $byline = $dom->query('//p[contains(@class, "thread-byline")]')->item(0);
            self::assertInstanceOf(DOMElement::class, $byline);
            $counts = $dom->query('./span[contains(@class, "row-count")]', $byline);
            self::assertSame(1, $counts->length, $spoken);
            $count = $counts->item(0);
            self::assertInstanceOf(DOMElement::class, $count);
            $mark = $count->firstElementChild;
            self::assertInstanceOf(DOMElement::class, $mark);
            self::assertTrue(self::hasClass($mark, 'icon-replies'), $spoken);
            self::assertSame($number, $dom->query('./span[@class="row-count-n"]', $count)->item(0)?->textContent);
            self::assertSame($noun, $dom->query('./span[@class="row-count-noun"]', $count)->item(0)?->textContent);
            self::assertSame(1, substr_count(preg_replace('/\s+/', ' ', $byline->textContent) ?? '', $spoken), 'The count is read once: ' . $spoken);

            $summary = $dom->query('//details[contains(@class, "thread-participants-rule")]/summary')->item(0);
            self::assertInstanceOf(DOMElement::class, $summary);
            $people = $summary->firstElementChild;
            self::assertInstanceOf(DOMElement::class, $people);
            self::assertTrue(self::hasClass($people, 'row-count'));
            self::assertTrue(self::hasClass($this->firstChild($dom, '//details[contains(@class, "thread-participants-rule")]/summary/span[contains(@class, "row-count")]'), 'icon-users'));
            self::assertSame('2', $dom->query('./span[@class="row-count-n"]', $people)->item(0)?->textContent);
            self::assertSame(' participants', $dom->query('./span[@class="row-count-noun"]', $people)->item(0)?->textContent);
        }
    }

    public function test_the_watch_state_carries_its_bell(): void
    {
        $author = $this->makeUser(['username' => 'headmarks_watch_author']);
        $reader = $this->makeUser(['username' => 'headmarks_watcher']);
        $board = $this->makeBoard($this->makeCategory('Header watch'), ['slug' => 'header-watch']);
        $topic = $this->makeThread($board, $author, 'A topic worth watching');
        $path = '/t/' . (int) $topic['thread_id'] . '-' . $topic['slug'];
        $this->actingAs($reader);

        // The bell stands in the head's Watch control (thread-view audit U1),
        // which took it over from the Topic tools button's tail and the drawer.
        foreach ([['instant', 'icon-bell', 'Watching · every reply'], ['daily', 'icon-bell', 'Watching · daily digest'], ['off', 'icon-bell-off', 'Not watching']] as [$frequency, $icon, $words]) {
            $this->assertRedirect($this->post('/t/' . (int) $topic['thread_id'] . '/subscribe', [
                'intent' => 'frequency',
                'frequency' => $frequency,
                'return' => $path,
            ]));
            $page = $this->get($path);
            $this->assertStatus(200, $page);
            $dom = $this->dom($page->body());
            $summary = '//div[contains(@class, "thread-facts-actions")]/details[@data-thread-watch]/summary';
            self::assertSame(1, $dom->query($summary)->length, $frequency);
            $bell = $this->firstChild($dom, $summary);
            self::assertSame('svg', $bell->localName, $frequency);
            self::assertTrue(self::hasClass($bell, $icon), $frequency . ' leads with ' . $icon);
            self::assertSame('true', $bell->getAttribute('aria-hidden'), $frequency);
            self::assertSame(1, $dom->query($summary . '/*[local-name()="svg"][contains(@class, "icon-bell")]')->length, $frequency . ': one bell');
            $control = $dom->query($summary)->item(0);
            self::assertInstanceOf(DOMElement::class, $control, $frequency);
            self::assertSame($words, self::text($control), 'The words state what the bell shows.');

            $controls = $dom->query('//*[contains(@class, "topic-tools-open")]');
            self::assertSame(2, $controls->length, 'The link without scripts and the button with them.');
            foreach ($controls as $tools) {
                self::assertInstanceOf(DOMElement::class, $tools);
                $marks = $dom->query('.//*[local-name()="svg"]', $tools);
                self::assertSame(1, $marks->length, 'Topic tools keeps its gear and carries no bell.');
                $gear = $marks->item(0);
                self::assertInstanceOf(DOMElement::class, $gear);
                self::assertTrue(self::hasClass($gear, 'icon-settings'));
            }
        }
    }

    public function test_the_watch_panel_marks_its_inbox_controls(): void
    {
        $author = $this->makeUser(['username' => 'headmarks_inbox_author']);
        $reader = $this->makeUser(['username' => 'headmarks_inbox_reader']);
        $board = $this->makeBoard($this->makeCategory('Header inbox'), ['slug' => 'header-inbox']);
        $topic = $this->makeThread($board, $author, 'A topic to set aside');
        $this->actingAs($reader);

        $page = $this->get('/t/' . (int) $topic['thread_id'] . '-' . $topic['slug']);
        $this->assertStatus(200, $page);
        $dom = $this->dom($page->body());
        // Snooze and the Inbox switch moved with the watch into its panel (U1).
        $panel = '//details[@data-thread-watch]/div[contains(@class, "thread-watch-panel")]';
        $snooze = $dom->query($panel . '//form[@action="/t/' . (int) $topic['thread_id'] . '/snooze"]/button[contains(@class, "snooze-choice")]')->item(0);
        self::assertInstanceOf(DOMElement::class, $snooze);
        $mark = $snooze->firstElementChild;
        self::assertInstanceOf(DOMElement::class, $mark);
        self::assertTrue(self::hasClass($mark, 'label-mark'));
        self::assertTrue(self::hasClass($mark, 'icon-snooze'));
        // One snooze label everywhere, as ADR 0044 chose (thread-view audit U15).
        self::assertSame('Til tomorrow', self::text($snooze));
        $switch = $this->firstChild($dom, $panel . '//form[@data-inbox-visibility]/button[@role="switch"]');
        self::assertTrue(self::hasClass($switch, 'label-mark'));
        self::assertTrue(self::hasClass($switch, 'icon-eye'));
    }

    public function test_the_board_header_marks_access_and_archive(): void
    {
        $member = $this->makeUser(['username' => 'headmarks_board_member']);
        $category = $this->makeCategory('Header boards');
        $public = $this->makeBoard($category, ['slug' => 'header-public', 'name' => 'Header public']);
        $private = $this->makeBoard($category, ['slug' => 'header-private', 'name' => 'Header private', 'visibility' => 'private']);
        $hidden = $this->makeBoard($category, ['slug' => 'header-hidden', 'name' => 'Header hidden', 'visibility' => 'hidden']);
        $archived = $this->makeBoard($category, ['slug' => 'header-archived', 'name' => 'Header archived']);
        $this->db->run('UPDATE boards SET is_archived = 1 WHERE id = ?', [(int) $archived['id']]);
        (new BoardMemberRepository($this->db))->add((int) $private['id'], (int) $member['id'], null);
        $this->actingAs($member);

        $fact = '//dl[contains(@class, "board-identity-facts")]/div[@data-board-fact="visibility"]';
        foreach ([['header-private', 'icon-lock', 'Private'], ['header-hidden', 'icon-hidden', 'Hidden']] as [$slug, $icon, $word]) {
            $page = $this->get('/c/' . $slug);
            $this->assertStatus(200, $page);
            $dom = $this->dom($page->body());
            self::assertSame('Access', self::text($this->only($dom, $fact . '/dt')), $slug);
            $value = $this->only($dom, $fact . '/dd');
            $mark = $value->firstElementChild;
            self::assertInstanceOf(DOMElement::class, $mark, $slug);
            self::assertSame('svg', $mark->localName, $slug);
            self::assertTrue(self::hasClass($mark, 'label-mark'), $slug);
            self::assertTrue(self::hasClass($mark, $icon), $slug . ' leads its access with ' . $icon);
            self::assertSame('true', $mark->getAttribute('aria-hidden'), $slug);
            self::assertSame($word, self::text($value), $slug);
        }
        // That a board is public goes without saying beside its name; Board details says it (ADR 0078).
        foreach (['header-public', 'header-archived'] as $slug) {
            $dom = $this->dom($this->get('/c/' . $slug)->body());
            self::assertSame(0, $dom->query($fact)->length, $slug);
            self::assertStringStartsWith('Public board', self::text($this->only($dom, '//details[@data-board-details]//p[1]')), $slug);
        }

        $dom = $this->dom($this->get('/c/header-archived')->body());
        $archive = $this->only($dom, '//dl[contains(@class, "board-identity-facts")]/div[@data-board-fact="archive"]/dd');
        $mark = $archive->firstElementChild;
        self::assertInstanceOf(DOMElement::class, $mark);
        self::assertTrue(self::hasClass($mark, 'label-mark'));
        self::assertTrue(self::hasClass($mark, 'icon-archived'));
        self::assertSame('Archived', self::text($archive));
    }

    public function test_the_participants_end_with_the_chevron_and_board_details_lead_with_a_mark(): void
    {
        $author = $this->makeUser(['username' => 'headmarks_disclosure']);
        $other = $this->makeUser(['username' => 'headmarks_disclosure_reply']);
        $board = $this->makeBoard($this->makeCategory('Header disclosures'), ['slug' => 'header-disclosures']);
        $topic = $this->makeThread($board, $author, 'A topic with two voices');
        $this->posting()->reply($this->userEntity($other), (int) $topic['thread_id'], ['body' => 'A second voice in the topic.']);

        $page = $this->get('/t/' . (int) $topic['thread_id'] . '-' . $topic['slug']);
        $this->assertStatus(200, $page);
        $dom = $this->dom($page->body());
        $summary = $this->only($dom, '//details[contains(@class, "thread-participants-rule")]/summary');
        $this->assertEndsWithTheChevron($summary, 'participants');
        self::assertTrue(self::hasClass($this->firstChild($dom, '//details[contains(@class, "thread-participants-rule")]/summary'), 'row-count'), 'The count still leads the participants summary.');

        $page = $this->get('/c/header-disclosures');
        $this->assertStatus(200, $page);
        $dom = $this->dom($page->body());
        // Board details opens a panel over the page, as a menu does, so its info mark leads it (ADR 0078).
        $summary = $this->only($dom, '//details[contains(@class, "board-details")]/summary');
        self::assertTrue(self::hasClass($this->firstChild($dom, '//details[contains(@class, "board-details")]/summary'), 'icon-info'));
        self::assertSame(1, $dom->query('./*[local-name()="svg"]', $summary)->length);
        self::assertSame('Board details', self::text($summary));
    }

    private function only(DOMXPath $dom, string $query): DOMElement
    {
        $nodes = $dom->query($query);
        self::assertSame(1, $nodes->length, $query);
        $node = $nodes->item(0);
        self::assertInstanceOf(DOMElement::class, $node, $query);

        return $node;
    }

    private static function text(DOMElement $element): string
    {
        return trim(preg_replace('/\s+/', ' ', $element->textContent) ?? '');
    }

    private function setStanding(int $threadId, bool $pinned, bool $locked, string $status): void
    {
        $this->db->run(
            'UPDATE threads SET is_pinned = ?, is_locked = ?, status = ? WHERE id = ?',
            [$pinned ? 1 : 0, $locked ? 1 : 0, $status, $threadId],
        );
    }

    private function dom(string $html): DOMXPath
    {
        $document = new DOMDocument();
        $previous = libxml_use_internal_errors(true);
        $document->loadHTML($html);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);

        return new DOMXPath($document);
    }

    private function firstChild(DOMXPath $dom, string $query): DOMElement
    {
        $node = $dom->query($query)->item(0);
        self::assertInstanceOf(DOMElement::class, $node, $query);
        $first = $node->firstElementChild;
        self::assertInstanceOf(DOMElement::class, $first, $query);

        return $first;
    }

    private function assertEndsWithTheChevron(DOMElement $summary, string $label): void
    {
        $last = $summary->lastElementChild;
        self::assertInstanceOf(DOMElement::class, $last, $label);
        self::assertSame('svg', $last->localName, $label . ' ends with the chevron');
        self::assertTrue(self::hasClass($last, 'disclosure-chevron'), $label);
        self::assertTrue(self::hasClass($last, 'icon-chevron-right'), $label);
        self::assertSame('true', $last->getAttribute('aria-hidden'), $label);
        self::assertSame('', trim((string) $last->nextSibling?->textContent), $label . ': nothing follows the chevron');
    }

    private static function hasClass(DOMElement $element, string $class): bool
    {
        return in_array($class, preg_split('/\s+/', trim($element->getAttribute('class'))) ?: [], true);
    }
}
