<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Response;
use App\Repository\TagRepository;
use DOMDocument;
use DOMElement;
use DOMXPath;
use Tests\Support\TestCase;

/**
 * What a computer's layout needs from the server (ADR 0078): one line for the
 * header, one for each page's name and tools, and a place that works without
 * scripts for every control that moved. How it looks is pinned by
 * tests/browser/desk-layout.spec.ts.
 */
final class AppDeskLayoutTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->makeAdmin(['username' => 'desk_layout_admin']);
    }

    private function dom(Response $response, int $status = 200): DOMXPath
    {
        $this->assertStatus($status, $response);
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

    private static function words(DOMElement $element): string
    {
        return trim((string) preg_replace('/\s+/', ' ', $element->textContent));
    }

    /**
     * The elements right inside this one, each by the pane it switches or by its first class.
     *
     * @return list<string>
     */
    private static function parts(DOMElement $element): array
    {
        $parts = [];
        foreach ($element->childNodes as $child) {
            if ($child instanceof DOMElement) {
                $parts[] = $child->getAttribute('data-panel-form') ?: explode(' ', $child->getAttribute('class'))[0];
            }
        }
        return $parts;
    }

    public function test_the_header_reads_from_the_side_lists_switch_to_your_picture(): void
    {
        $this->makeBoard($this->makeCategory());
        $this->actingAs($this->makeUser(['username' => 'reader', 'display_name' => 'Rae Reader']));

        $dom = $this->dom($this->get('/discussions'));
        $bar = $this->one($dom, '//header[@class="forum-bar"]');
        self::assertSame(['nav-toggle', 'nav-toggle', 'rail', 'forum-bar-lockup', 'forum-bar-surfaces', 'forum-bar-searchwrap', 'forum-bar-right'], self::parts($bar));
        self::assertSame(['create-menu', 'forum-bar-bell', 'identity-menu'], self::parts($this->one($dom, './span[@class="forum-bar-right"]', $bar)));

        // The box says what it is for; its name still says what it searches.
        $search = $this->one($dom, './/a[@class="forum-bar-search"]', $bar);
        self::assertSame('Search forums', $search->getAttribute('aria-label'));
        self::assertSame('Search', self::words($this->one($dom, './span[@class="forum-bar-search-label"]', $search)));

        // Your picture says who you are to those who can't see it.
        $you = $this->one($dom, './/summary[@class="forum-bar-user"]', $bar);
        self::assertSame('Account menu for Rae Reader', $you->getAttribute('aria-label'));
        self::assertSame(['avatar-wrap'], self::parts($you));
    }

    public function test_a_visitors_header_has_no_switch_and_ends_with_the_ways_in(): void
    {
        $this->makeBoard($this->makeCategory());
        $dom = $this->dom($this->get('/discussions'));
        $bar = $this->one($dom, '//header[@class="forum-bar"]');
        self::assertSame(['nav-toggle', 'nav-toggle', 'forum-bar-lockup', 'forum-bar-surfaces', 'forum-bar-searchwrap', 'forum-bar-right'], self::parts($bar));
        self::assertSame(['forum-bar-signup', 'forum-bar-signin'], self::parts($this->one($dom, './span[@class="forum-bar-right"]', $bar)));
    }

    public function test_the_reading_panes_switch_is_the_last_of_the_inboxs_tools(): void
    {
        $this->actingAs($this->makeUser(['username' => 'reader']));

        $dom = $this->dom($this->get('/inbox', ['scope' => 'watching', 'order' => 'newest']));
        $line = $this->one($dom, '//main//div[@data-subheader]//div[' . self::class('inbox-toolbar') . ']');
        self::assertSame(['inbox-title-line', 'inbox-view-bar', 'inbox-tools'], self::parts($line));
        // They wrap together, so no button is ever alone on a line.
        $tools = $this->one($dom, './div[' . self::class('inbox-tools') . ']', $line);
        self::assertSame(['inbox-actions', 'reading'], self::parts($tools));
        $switch = $this->one($dom, './form[@data-panel-form="reading"]', $tools);
        self::assertSame('/inbox?scope=watching&order=newest', $dom->evaluate('string(./input[@name="return"]/@value)', $switch));
        self::assertSame('Reading pane', $this->one($dom, './button', $switch)->getAttribute('aria-label'));
        self::assertSame(1, $dom->query('//form[@data-panel-form="reading"]')->length, 'printed once');

        self::assertSame(0, $this->dom($this->get('/discussions'))->query('//form[@data-panel-form="reading"]')->length);
    }

    public function test_the_side_list_has_one_line_of_people_with_the_names_behind_their_pictures(): void
    {
        $this->makeBoard($this->makeCategory());
        $seen = fn (string $username, string $name, int $secondsAgo): mixed => $this->db->run(
            'UPDATE users SET last_seen_at = ? WHERE id = ?',
            [gmdate('Y-m-d H:i:s', time() - $secondsAgo), (int) $this->makeUser(['username' => $username, 'display_name' => $name])['id']],
        );
        $seen('gone_quiet', 'Gone Quiet', 9 * 60);
        foreach (['Ada Moss', 'Ben Low', 'Cleo Dane', 'Dov Ames', 'Eli Hart', 'Fay Noor'] as $i => $name) {
            $seen(strtolower(strtok($name, ' ')), $name, 10 + $i);
        }

        $dom = $this->dom($this->get('/discussions'));
        $line = $this->one($dom, '//nav[@id="sidebar-nav"]//a[@data-presence]');
        self::assertSame('/users-online', $line->getAttribute('href'));
        self::assertSame(['5', '1'], [$line->getAttribute('data-presence-limit'), $line->getAttribute('data-presence-avatars')]);
        self::assertSame('6 online', self::words($this->one($dom, './span[@data-presence-words]', $line)));
        $faces = [];
        foreach ($dom->query('./span[@data-presence-faces][@aria-hidden="true"]/*', $line) as $face) {
            self::assertInstanceOf(DOMElement::class, $face);
            $faces[$face->getAttribute('data-presence-face')] = $face->getAttribute('title');
        }
        self::assertSame(['ada' => 'Ada Moss', 'ben' => 'Ben Low', 'cleo' => 'Cleo Dane', 'dov' => 'Dov Ames', 'eli' => 'Eli Hart'], $faces);
        self::assertSame(0, $dom->query('//nav[@id="sidebar-nav"]//*[@data-presence-list or ' . self::class('presence-widget') . ']')->length, 'the names are on the page this line opens');
    }

    public function test_a_lists_tools_are_one_group_beside_its_name_or_above_its_topics(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'desk-lists']);
        $this->makeThread($board, $this->makeUser(), 'One topic');
        (new TagRepository($this->db))->create('desk-tag', 'Desk tag', 'What the tag is about.', (int) $this->makeAdmin()['id']);

        $places = [
            '/discussions' => '//*[@data-subheader]//div[' . self::class('page-toolbar') . ']/h1/following-sibling::div[' . self::class('discussion-controls') . ']',
            '/tags/desk-tag' => '//div[' . self::class('tag-view') . ']/p[' . self::class('tag-description') . ']/following-sibling::*[1][' . self::class('discussion-controls') . ']',
        ];
        foreach ($places as $path => $place) {
            $dom = $this->dom($this->get($path));
            self::assertSame(['discussion-create', 'discussion-filters'], self::parts($this->one($dom, $place)), $path);
            self::assertSame(['inbox-menu', 'inbox-menu'], self::parts($this->one($dom, '//div[@aria-label="Discussion filters"]')), $path . ': printed once');
        }
        $this->actingAs($this->makeUser(['username' => 'reader']));
        foreach ($places as $path => $place) {
            $dom = $this->dom($this->get($path));
            self::assertSame(['discussion-filters'], self::parts($this->one($dom, $place)), $path . ': New is in the header');
            self::assertSame(['discussion-lens', 'inbox-menu', 'inbox-menu'], self::parts($this->one($dom, '//div[@aria-label="Discussion filters"]')), $path);
        }
    }

    public function test_a_board_counts_its_topics_once(): void
    {
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'desk-count']);
        for ($i = 1; $i <= 20; $i++) { $this->makeThread($board, $author, 'Topic ' . $i); }
        $heading = '//h2[@id="board-topics-heading"]';
        $count = '//*[' . self::class('pagination-count') . ']';

        // The heading has it, so a board that fits one page says it nowhere else.
        $dom = $this->dom($this->get('/c/desk-count'));
        self::assertSame('20 topics', self::words($this->one($dom, $heading)));
        self::assertSame(0, $dom->query($count)->length);

        $this->makeThread($board, $author, 'Topic 21');
        $dom = $this->dom($this->get('/c/desk-count'));
        self::assertSame('21 topics', self::words($this->one($dom, $heading)));
        self::assertSame('Showing 20 of 21 topics', self::words($this->one($dom, $count)));
    }

    public function test_a_boards_row_starts_with_the_title_and_says_the_rest_in_words(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'desk-row']);
        $this->db->run('UPDATE boards SET tags_enabled = 1 WHERE id = ?', [(int) $board['id']]);
        $author = $this->makeUser(['username' => 'wren', 'display_name' => 'Wren Vale']);
        $topic = $this->makeThread($board, $author, 'Where do the keys go?');
        $tags = new TagRepository($this->db);
        $tags->setForThread((int) $topic['thread_id'], [$tags->create('desk-keys', 'Keys', null, (int) $author['id'])], (int) $author['id']);
        $this->threads()->setStatus((int) $topic['thread_id'], 'solved', (int) $author['id']);
        $this->actingAs($this->makeUser(['username' => 'reader']));

        $dom = $this->dom($this->get('/c/desk-row'));
        $row = $this->one($dom, '//ul[' . self::class('board-topics-list') . ']/li');
        self::assertSame(['unread-slot', 'thread-row-main', 'thread-row-status', 'thread-row-activity'], self::parts($row));
        self::assertSame(['thread-title-line', 'board-topic-tags', 'thread-meta'], self::parts($this->one($dom, './div[' . self::class('thread-row-main') . ']', $row)));
        self::assertMatchesRegularExpression('/^Where do the keys go\? Keys by Wren Vale Solved 0 replies /', self::words($row));
        self::assertSame(0, $dom->query('.//*[' . self::class('avatar') . ' or ' . self::class('avatar-wrap') . ']', $row)->length);
    }

    /**
     * What the boards are ordered by and how many topics each one shows are two
     * menus on the page's line. They say the choices in use, and work as forms
     * for a member and as links for a visitor.
     */
    public function test_the_boards_page_has_two_menus_on_its_line_that_say_the_choices_in_use(): void
    {
        $this->makeBoard($this->makeCategory('Harbour'), ['slug' => 'tide-tables', 'name' => 'Tide tables']);
        $menus = '//*[@data-subheader]//h1/parent::*/following-sibling::*[' . self::class('wide-only') . ']//details[@data-directory-menu]';

        $guest = $this->dom($this->get('/', ['sort' => 'top', 'peek' => '0']));
        $order = $this->one($guest, $menus . '[@data-directory-menu="sort"]');
        self::assertSame('Order: Top first', self::words($this->one($guest, './summary', $order)));
        self::assertSame('Ranked by most-commended topic', $this->one($guest, './summary/span[@title]', $order)->getAttribute('title'));
        self::assertSame('Topic previews: Boards only', self::words($this->one($guest, $menus . '[@data-directory-menu="peek"]/summary')));
        self::assertSame('Top first', self::words($this->one($guest, './/a[@aria-current="true"]', $order)));
        self::assertSame('/?pane=boards&sort=newest&peek=0', $this->one($guest, './/a[normalize-space(.)="Newest first"]', $order)->getAttribute('href'));
        self::assertSame('/login?next=%2F', $this->one($guest, './/a[@class="menu-setting"][normalize-space(.)="Log in to save this view"]', $order)->getAttribute('href'));
        self::assertSame(0, $guest->query('//*[@data-subheader]//form')->length, 'a visitor has nothing to save');

        $this->actingAs($this->makeUser());
        $member = $this->dom($this->get('/', ['sort' => 'category', 'peek' => '5']));
        foreach ([
            'sort' => ['Order: By category', ['By category', 'Active first', 'Newest first', 'Unanswered first', 'Top first', 'Solved first'], 'By category'],
            'peek' => ['Topic previews: 5 topics each', ['Boards only', '3 topics each', '5 topics each'], '5 topics each'],
        ] as $axis => [$says, $choices, $current]) {
            $menu = $this->one($member, $menus . '[@data-directory-menu="' . $axis . '"]');
            self::assertSame('directory-view', $menu->getAttribute('name'), 'one of them is open at a time, without scripts too');
            self::assertSame($says, self::words($this->one($member, './summary', $menu)));
            self::assertSame($choices, array_map(self::words(...), iterator_to_array($member->query('.//form[@method="post"][@action="/settings/member-surfaces"]/button', $menu), false)));
            self::assertSame($current, self::words($this->one($member, './/button[@aria-pressed="true"]', $menu)));
        }
        self::assertSame('Row size: Comfortable', self::words($this->one($member, $menus . '//a[@class="menu-setting"][@href="/settings/appearance"]')));
        self::assertSame(0, $member->query('//*[' . self::class('directory-viewbar') . ']')->length, 'the bar of buttons is gone');
    }

    /** A board's whole line is one link, and what a time says exactly is one point away. */
    public function test_a_board_and_its_topics_take_one_line_each_on_boards(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'tide-tables', 'name' => 'Tide tables', 'description' => 'When the water turns.']);
        $topic = $this->makeThread($board, $this->makeUser(['display_name' => 'Ada']), 'Which table do you trust?');
        $dom = $this->dom($this->get('/', ['sort' => 'active', 'peek' => '3']));
        $row = $this->one($dom, '//*[@data-directory-board="tide-tables"]');
        $link = $this->one($dom, './div/a', $row);
        self::assertSame('/c/tide-tables', $link->getAttribute('href'));
        self::assertSame(['forum-directory__board-head', 'forum-directory__board-facts'], self::parts($link));
        self::assertSame('Tide tables When the water turns.', self::words($this->one($dom, './span[1]', $link)));
        // The board's latest time is its first topic's, so with topics under it that one is drawn.
        $this->one($dom, './/span[' . self::class('forum-directory__board-signal') . '][' . self::class('sr-only') . ']', $link);

        $line = $this->one($dom, './/li[@data-directory-topic]', $row);
        self::assertStringStartsWith('/t/' . $topic['thread_id'] . '-', $this->one($dom, './a', $line)->getAttribute('href'));
        self::assertSame('Ada', self::words($this->one($dom, './/span[' . self::class('forum-directory__peek-who') . ']', $line)));
        self::assertMatchesRegularExpression('/^[A-Z][a-z]{2} \d+, \d{4} at \d\d:\d\d UTC$/', $this->one($dom, './/time[@class="row-time"]', $line)->getAttribute('title'));

        $alone = $this->dom($this->get('/', ['sort' => 'active', 'peek' => '0']));
        self::assertSame(0, $alone->query('//li[@data-directory-topic]')->length);
        $this->one($alone, '//*[@data-directory-board="tide-tables"]//span[@class="forum-directory__board-signal"]');
    }

    /** The line over the conversations holds their tools, and the header's New stays the page's only filled button. */
    public function test_messages_has_its_tools_on_the_lists_line_and_a_quiet_way_to_start_beside_it(): void
    {
        $this->makeUser(['username' => 'wren', 'display_name' => 'Wren Vale']);
        $reader = $this->makeUser(['username' => 'reader']);
        $this->actingAs($reader);
        $buttons = fn (): array => array_map(
            static fn (DOMElement $link): array => [self::words($link), $link->getAttribute('class')],
            iterator_to_array($this->dom($this->get('/messages'))->query('//section[' . self::class('dm-threadpane') . ']//div[@class="dm-empty-actions"]/a'), false),
        );
        self::assertSame([['Write your first post', 'btn btn-secondary'], ['New message', 'btn btn-ghost']], $buttons(), 'a newcomer');
        $this->db->run('UPDATE users SET post_count = 1 WHERE id = ?', [(int) $reader['id']]);
        self::assertSame([['New message', 'btn btn-secondary']], $buttons(), 'before the first conversation');

        $sent = $this->post('/messages', ['to' => 'wren', 'body' => 'Are the keys with you?']);
        $this->assertStatus(303, $sent);
        foreach (['/messages', '/messages/new', (string) $sent->getHeader('location')] as $route) {
            $dom = $this->dom($this->get($route));
            $line = $this->one($dom, '//*[@data-subheader]//header[' . self::class('dm-listpane-head') . ']');
            self::assertSame(['dm-listpane-top', 'dm-listpane-filters', 'dm-listpane-tools'], self::parts($line), $route);
            $tools = $this->one($dom, './div[@class="dm-listpane-tools"]', $line);
            self::assertSame(['dm-search-menu', 'dm-write'], self::parts($tools), $route);
            self::assertSame('Search conversations', $this->one($dom, './details/summary', $tools)->getAttribute('aria-label'), $route);
            $write = $this->one($dom, './a[@data-new-message]', $tools);
            self::assertSame(['/messages/new', 'New message', 'New message'], [$write->getAttribute('href'), $write->getAttribute('title'), $write->getAttribute('aria-label')], $route);
        }
        self::assertSame([['New message', 'btn btn-secondary']], $buttons(), 'beside the list');
    }

    public function test_a_topics_head_is_printed_in_the_order_it_is_read(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'desk-topic', 'name' => 'Repairs']);
        $this->db->run('UPDATE boards SET tags_enabled = 1 WHERE id = ?', [(int) $board['id']]);
        $author = $this->makeUser(['username' => 'wren', 'display_name' => 'Wren Vale']);
        $topic = $this->makeThread($board, $author, 'Where do the keys go?');
        $id = (int) $topic['thread_id'];
        $tags = new TagRepository($this->db);
        $tags->setForThread($id, [$tags->create('desk-keys', 'Keys', null, (int) $author['id'])], (int) $author['id']);
        $reply = $this->posting()->reply($this->userEntity($this->makeUser()), $id, ['body' => 'On the hook.']);
        $path = '/t/' . $id . '-' . $topic['slug'];

        $dom = $this->dom($this->get($path));
        $head = $this->one($dom, '//header[' . self::class('thread-head') . ']');
        self::assertSame(['phone-back', 'thread-study-title', 'thread-facts'], array_slice(self::parts($head), 0, 3));

        $this->actingAs($author);
        $this->assertStatus(303, $this->post('/posts/' . $reply . '/accept', ['thread_id' => (string) $id]));
        $this->actingAs($this->makeUser(['username' => 'reader']));
        $dom = $this->dom($this->get($path));
        $head = $this->one($dom, '//header[' . self::class('thread-head') . ']');
        self::assertSame(['phone-back', 'thread-facts-actions', 'thread-study-title', 'thread-facts'], array_slice(self::parts($head), 0, 4));
        $facts = $this->one($dom, './div[' . self::class('thread-facts') . ']', $head);
        self::assertSame(['thread-study-chips', 'thread-facts-identity'], self::parts($facts));
        self::assertSame(['thread-study-tags', 'thread-byline', 'thread-disclosure-wrap'], self::parts($this->one($dom, './div[2]', $facts)));
        // The way back is the only one, and says where it leads.
        self::assertSame(0, $dom->query('//*[' . self::class('breadcrumb') . ' or ' . self::class('discussion-return') . ']')->length);
        self::assertSame('Back to Repairs', self::words($this->one($dom, './a[' . self::class('phone-back') . ']', $head)));

        // A tag follows the state here, and on a phone the opening post it describes; only one of the two is drawn.
        $rows = $dom->query('//div[' . self::class('thread-study-tags') . ']');
        self::assertSame(2, $rows->length);
        foreach (['wide-only', 'phone-only'] as $i => $width) {
            $row = $rows->item($i);
            self::assertInstanceOf(DOMElement::class, $row);
            self::assertContains($width, explode(' ', $row->getAttribute('class')));
            self::assertSame('Keys', self::words($row));
        }

        // The tools' name is whole for those who can't see it, and short for those who can.
        foreach ($dom->query('.//*[' . self::class('topic-tools-open') . ']', $head) as $tools) {
            self::assertInstanceOf(DOMElement::class, $tools);
            self::assertSame('Topic tools', self::words($this->one($dom, './span[' . self::class('topic-tools-label') . ']', $tools)));
            self::assertSame('Tools', self::words($this->one($dom, './span[' . self::class('wide-label') . '][@aria-hidden="true"]', $tools)));
        }
    }

    public function test_a_post_has_one_line_for_who_wrote_it_and_when(): void
    {
        $board = $this->makeBoard($this->makeCategory());
        $this->db->run('UPDATE boards SET allow_anonymous = 1 WHERE id = ?', [(int) $board['id']]);
        $board['allow_anonymous'] = 1;
        $author = $this->makeUser(['username' => 'wren', 'display_name' => 'Wren Vale']);
        $this->db->run('UPDATE users SET reputation = 1234 WHERE id = ?', [(int) $author['id']]);
        $topic = $this->makeThread($board, $author, 'Where do the keys go?');
        $id = (int) $topic['thread_id'];
        $hidden = $this->posting()->reply($this->userEntity($author), $id, ['body' => 'Said without a name.', 'is_anonymous' => true]);
        $reader = $this->makeUser(['username' => 'reader']);
        $this->actingAs($reader);

        $dom = $this->dom($this->get('/t/' . $id . '-' . $topic['slug']));
        $post = $this->one($dom, '//article[@id="p' . (int) $topic['post_id'] . '"]');
        $line = $this->one($dom, './/div[@class="post-head"]', $post);
        self::assertSame(['post-byline', 'post-time-link'], self::parts($line));
        self::assertMatchesRegularExpression('/^Wren Vale OP [A-Z][a-z]+ · 1,234 reputation$/', self::words($this->one($dom, './span[@class="post-byline"]', $line)));
        $time = $this->one($dom, './/time[@class="post-time"]', $line);
        self::assertMatchesRegularExpression('/^[A-Z][a-z]{2} \d+ at \d\d:\d\d$/', self::words($this->one($dom, './span[@class="sr-only"]', $time)));
        self::assertSame('now', self::words($this->one($dom, './span[@aria-hidden="true"]', $time)));
        self::assertSame(0, $dom->query('//*[' . self::class('regard-block') . ' or ' . self::class('post-title-chip') . ']')->length, 'said once');

        // Someone who posts without a name has no standing to tell them by.
        $masked = $this->one($dom, '//article[@id="p' . $hidden . '"]');
        self::assertSame(0, $dom->query('.//*[' . self::class('post-standing') . ']', $masked)->length);
        self::assertStringNotContainsString('1,234', self::words($masked));

        // What a computer shows beside the time is one group, before the menu.
        self::assertSame(['post-toolbar-quick', 'post-menu'], self::parts($this->one($dom, './/div[@data-post-toolbar]', $post)));
        self::assertSame(['reaction-add', 'post-toolbar-button'], self::parts($this->one($dom, './/div[@class="post-toolbar-quick"]', $post)));
        self::assertSame(0, $this->dom($this->get('/t/' . $id . '-' . $topic['slug']))->query('//div[@class="post-toolbar-quick"][not(*)]')->length, 'and is not there without anything to hold');
    }

    public function test_a_page_to_write_on_has_one_line_for_where_the_words_go(): void
    {
        $author = $this->makeUser(['username' => 'wren', 'display_name' => 'Wren Vale']);
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'repairs', 'name' => 'Repairs']);
        $topic = $this->makeThread($board, $author, 'A strap that gave way');
        $this->actingAs($author);
        $form = function (DOMXPath $dom, string $of): DOMElement {
            $form = $this->one($dom, '//form[' . $of . ']');
            self::assertSame(0, $dom->query('.//*[@role="tab" or @role="tablist"]', $form)->length, 'Preview is a button, not one of three tabs');
            $parts = self::parts($form);
            self::assertLessThan(array_search('writing-context-line', $parts, true), array_search('writing-header-submit', $parts, true), 'what the page does comes before what it asks');
            return $form;
        };

        // "In" is short for those who see the board beside it, and a phone has the word it had.
        $dom = $this->dom($this->get('/compose', ['board' => 'repairs']));
        $label = $this->one($dom, './/label[' . self::class('compose-board-field') . ']/span[' . self::class('compose-board-label') . ']', $form($dom, '@id="compose-topic-form"'));
        self::assertSame(['writing-in', 'compose-board-word'], self::parts($label));
        self::assertSame(['In board', 'Board'], array_map(fn (string $part): string => self::words($this->one($dom, './span[' . self::class($part) . ']', $label)), self::parts($label)));

        // A topic started from its board can't take another, so the line is all there is to read.
        $dom = $this->dom($this->get('/compose', ['board' => 'repairs', 'origin' => 'board', 'return' => '/c/repairs']));
        $label = $this->one($dom, './/strong[' . self::class('compose-board-label') . ']', $form($dom, '@id="compose-topic-form"'));
        self::assertSame(['writing-in', 'compose-board-word'], self::parts($label));
        self::assertSame('Repairs', self::words($this->one($dom, './following-sibling::p[1]', $label)));

        // A reply says its board and topic, and opens what it answers from there.
        $dom = $this->dom($this->get('/t/' . $topic['thread_id'] . '-' . $topic['slug']));
        $reply = $form($dom, '@id="reply"');
        self::assertSame('In Repairs A strap that gave way', self::words($this->one($dom, './/details[' . self::class('writing-reference') . ']/summary', $reply)));
        self::assertSame(1, $dom->query('.//span[@data-composer-counter-slot]', $reply)->length, 'the count ends the line under the words');
    }

    public function test_a_profile_is_printed_once_for_every_width(): void
    {
        $author = $this->makeUser(['username' => 'moss', 'display_name' => 'Moss Vale']);
        $this->db->run("UPDATE users SET created_at = '2026-06-18 09:00:00', location = 'Kendal', pronouns = 'she/her', website = 'https://moss.example/walks/', bio = 'Walks first.', reputation = 1204 WHERE id = ?", [(int) $author['id']]);
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'repairs', 'name' => 'Repairs and care']);
        $topic = $this->makeThread($board, $author, 'A strap that gave way', 'It was the stitching.');
        $this->db->run('UPDATE threads SET created_at = ? WHERE id = ?', [gmdate('Y-m-d H:i:s', time() - 2 * 3600 - 60), (int) $topic['thread_id']]);
        $this->actingAs($this->makeAdmin(['username' => 'desk_profile_admin']));

        foreach (['', 'threads', 'posts', 'commends', 'connections'] as $tab) {
            $dom = $this->dom($this->get('/u/moss', $tab === '' ? [] : ['tab' => $tab]));
            $profile = $this->one($dom, '//div[@class="profile"]');
            foreach (['wide-label', 'wide-word', 'wide-only', 'phone-label', 'phone-only', 'phone-mark'] as $copy) {
                self::assertSame(0, $dom->query('.//*[' . self::class($copy) . ']', $profile)->length, "$tab: $copy, a second copy for one width");
            }
        }

        // Who it is: a face, a name, a line of facts and a line of numbers.
        $dom = $this->dom($this->get('/u/moss'));
        $head = $this->one($dom, '//header[@class="profile-cover"]');
        self::assertSame(['profile-avatar', 'profile-who', 'profile-stats', 'profile-aside'], self::parts($head));
        $who = $this->one($dom, './/div[@class="profile-who"]', $head);
        self::assertSame(['Moss Vale Legend', '@moss · she/her', 'Joined Jun 2026 · Kendal', 'moss.example/walks (opens in a new tab)'], array_map(self::words(...), iterator_to_array($dom->query('./*', $who), false)));
        $joined = $this->one($dom, './p[@class="profile-meta"]/time', $who);
        self::assertSame(['2026-06-18T09:00:00+00:00', 'Jun 18, 2026'], [$joined->getAttribute('datetime'), $joined->getAttribute('title')], 'the day is one point away');
        self::assertSame(['1 post', '0 followers', '0 following', '1,204 reputation'], array_map(
            fn (DOMElement $number): string => self::words($this->one($dom, './dd', $number)) . ' ' . self::words($this->one($dom, './dt', $number)),
            iterator_to_array($dom->query('.//dl[@class="profile-stats"]/div', $head), false),
        ));
        self::assertSame('No active sanctions. Member record', self::words($this->one($dom, '//section[@aria-label="Moderator context"]')));
        $tabs = $this->one($dom, '//nav[@aria-label="Profile activity"]');
        self::assertSame([['Overview', 'Topics', 'Posts', 'Commends', 'Connections'], 0], [array_map(self::words(...), iterator_to_array($dom->query('./a', $tabs), false)), $dom->query('.//*[' . self::class('icon') . ']', $tabs)->length]);

        // What it did: what, where and when, and no second step to read it.
        $activity = $this->one($dom, '//section[@id="recent-activity"]');
        self::assertSame(0, $dom->query('.//button | .//*[@hidden]', $activity)->length);
        $row = $this->one($dom, './/li', $activity);
        self::assertSame(['Topic in Repairs and care', 'A strap that gave way', '2 hours ago2h'], array_map(self::words(...), iterator_to_array($dom->query('./*', $row), false)));
        self::assertSame('2h', self::words($this->one($dom, './time/span[@aria-hidden="true"]', $row)));
        self::assertSame('Repairs and care', self::words($this->one($dom, '//ul[@class="profile-active-boards"]//a[@href="/c/repairs"]')));

        // A row that nobody commended says nothing about it.
        $dom = $this->dom($this->get('/u/moss', ['tab' => 'threads']));
        self::assertSame(0, $dom->query('//*[@class="profile-row-commends"]')->length);
        $commends = $this->dom($this->get('/u/moss', ['tab' => 'commends']));
        self::assertSame(['profile-commend-list', 'profile-regard-note'], self::parts($this->one($commends, '//div[@class="profile-commends"]')), 'what the reputation means follows the posts that earned it');
    }

    public function test_a_search_field_has_its_mark_for_a_button_at_every_width(): void
    {
        $this->makeThread($this->makeBoard($this->makeCategory(), ['slug' => 'repairs']), $author = $this->makeUser(['username' => 'moss']), 'A strap');
        $this->actingAs($author);
        foreach (['/u/moss?tab=threads' => 'Search', '/u/moss?tab=connections' => 'Search', '/search' => 'Search', '/tags' => 'Filter', '/users-online' => 'Search'] as $url => $word) {
            parse_str((string) parse_url($url, PHP_URL_QUERY), $query);
            $dom = $this->dom($this->get((string) parse_url($url, PHP_URL_PATH), $query));
            $button = $this->one($dom, '//*[' . self::class('phone-field') . ']/button[@type="submit"]');
            self::assertSame($word, self::words($this->one($dom, './span[@class="sr-only"]', $button)), $url);
            self::assertSame($word, self::words($button), "$url: the mark adds no words of its own");
            self::assertSame(1, $dom->query('./*[' . self::class('icon-search') . ']', $button)->length, $url);
        }
    }
}
