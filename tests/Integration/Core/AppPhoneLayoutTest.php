<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Response;
use App\Repository\BoardFolderRepository;
use App\Repository\ConversationRepository;
use App\Repository\DmMessageRepository;
use App\Repository\FollowRepository;
use App\Repository\SavedFeedRepository;
use App\Repository\ServerDraftRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadUserRepository;
use App\Support\SavedFeedFilter;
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

    /** A search box ends in its button: its word at a computer, a mark on a phone. */
    private function assertSearchMark(DOMXPath $dom, DOMElement $form, string $word): void
    {
        $button = $this->one($dom, './button[@type="submit"]', $form);
        self::assertSame($word, self::words($this->one($dom, './span[@class="wide-word"]', $button)));
        $this->one($dom, './span[@class="phone-mark"]/*[' . self::class('icon-search') . ']', $button);
        self::assertSame($word, self::words($button), 'the mark adds no words of its own');
    }

    private static function words(DOMElement $element): string
    {
        return trim((string) preg_replace('/\s+/', ' ', $element->textContent));
    }

    /** What a phone draws of this element: its words without the ones only a computer has. */
    private static function phoneWords(DOMXPath $dom, DOMElement $element): string
    {
        return self::wordsWithout($dom, $element, ['wide-label', 'wide-only', 'wide-word', 'sr-only']);
    }

    /** What a computer draws of it. */
    private static function wideWords(DOMXPath $dom, DOMElement $element): string
    {
        return self::wordsWithout($dom, $element, ['phone-label', 'phone-only', 'phone-mark', 'sr-only']);
    }

    /** @param list<string> $classes */
    private static function wordsWithout(DOMXPath $dom, DOMElement $element, array $classes): string
    {
        $drawn = $element->cloneNode(true);
        self::assertInstanceOf(DOMElement::class, $drawn);
        $hidden = implode(' or ', array_map(self::class(...), $classes));
        foreach (iterator_to_array($dom->query('.//*[' . $hidden . ']', $drawn), false) as $part) {
            $part->parentNode?->removeChild($part);
        }
        return self::words($drawn);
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

    public function test_a_board_starts_with_its_way_back_and_keeps_every_fact(): void
    {
        $category = $this->makeCategory('Field office');
        $boards = [
            'open-office' => [[], true, 'Public board in Field office', ['Public']],
            'back-office' => [['visibility' => 'private'], false, 'Private board in Field office', ['Private']],
            'old-office' => [['is_archived' => 1], false, 'Public board in Field office', ['Public', 'Archived']],
        ];
        foreach ($boards as $slug => [$state]) {
            $board = $this->makeBoard($category, ['slug' => $slug, 'name' => ucfirst($slug)]);
            foreach ($state as $column => $value) {
                $this->db->run("UPDATE boards SET {$column} = ? WHERE id = ?", [$value, (int) $board['id']]);
            }
        }
        $this->actingAs($this->makeAdmin(['username' => 'field_office_admin']));
        foreach ($boards as $slug => [, $ordinary, $says, $words]) {
            $dom = $this->dom($this->get('/c/' . $slug));
            // The title row leaves a phone's page because the board has its own way back.
            self::assertSame('none', $this->one($dom, '//*[@data-subheader]')->getAttribute('data-phone'), $slug);
            $back = $this->one($dom, '//header[@data-board-identity]//a[' . self::class('phone-back') . ']');
            self::assertSame('/?pane=boards', $back->getAttribute('href'));
            self::assertSame('Back to Boards', trim($back->textContent));
            // Public is said once, behind the info mark; anything else is printed as well.
            $facts = $this->one($dom, '//dl[' . self::class('board-identity-facts') . ']');
            self::assertSame($ordinary, str_contains($facts->getAttribute('class'), 'is-ordinary'), $slug);
            self::assertSame($words, array_map(static fn (DOMElement $fact): string => trim($fact->textContent), iterator_to_array($dom->query('.//dd', $facts), false)), $slug);
            $details = $this->one($dom, '//details[@data-board-details]');
            self::assertSame('Board details', trim($this->one($dom, './summary', $details)->textContent));
            self::assertSame($says, trim($this->one($dom, './/p[' . self::class('board-details-access') . ']', $details)->textContent), $slug);
            $this->one($dom, './/p[@data-board-fact="posts"]', $details);
            // New is the header's; the board prints no floating copy of it.
            self::assertSame(0, $dom->query('//*[' . self::class('fab') . ']')->length, $slug);
        }
    }

    /**
     * New is printed once, in the header, so on a board it writes in that board
     * and brings along what the board's own button does. The board can still be
     * changed there, except an unlisted one: no picker names it, so the general
     * form would offer another board instead.
     */
    public function test_new_topic_in_the_header_writes_in_the_board_being_read(): void
    {
        $category = $this->makeCategory('Posting places');
        $this->makeBoard($category, ['slug' => 'first-listed', 'name' => 'First listed']);
        $this->makeBoard($category, ['slug' => 'reading-room', 'name' => 'Reading room']);
        $this->makeBoard($category, ['slug' => 'by-link-only', 'name' => 'By link only', 'visibility' => 'hidden']);
        $this->makeBoard($category, ['slug' => 'staff-notes', 'name' => 'Staff notes', 'post_min_role' => 'moderator']);
        $member = $this->makeUser();
        (new TagRepository($this->db))->create('atlases', 'Atlases', null, (int) $member['id']);
        $this->actingAs($member);
        $opens = function (string $slug, array $on = []): array {
            $dom = $this->dom($this->get('/c/' . $slug, $on));
            parse_str((string) parse_url($this->one($dom, '//header[@class="forum-bar"]//a[starts-with(@href,"/compose")]')->getAttribute('href'), PHP_URL_QUERY), $query);
            parse_str((string) parse_url($this->one($dom, '//a[@data-board-new-topic]')->getAttribute('href'), PHP_URL_QUERY), $own);
            self::assertSame(['board' => $slug, 'origin' => 'board'] + $on + ['return' => '/c/' . $slug], $own, 'the button on the board fixes it');
            return [$query, $this->dom($this->get('/compose', $query))];
        };

        foreach ([[], ['tag' => 'atlases']] as $on) {
            [$query, $form] = $opens('reading-room', $on);
            self::assertSame(['board' => 'reading-room'] + $on + ['return' => '/c/reading-room'], $query);
            self::assertSame('Reading room', self::words($this->one($form, '//select[@name="board_id"]/option[@selected]')));
            self::assertSame(['First listed', 'Reading room'], array_map(self::words(...), iterator_to_array($form->query('//button[@data-compose-board-picker]/span[@class="board-rail-name"]'), false)), 'the side list still chooses the board');
        }

        [$query, $form] = $opens('by-link-only');
        self::assertSame(['board' => 'by-link-only', 'origin' => 'board', 'return' => '/c/by-link-only'], $query);
        self::assertSame('By link only', trim($this->one($form, '//p[@class="writing-fixed-board"]')->textContent));

        // Where the member may not post, New still works, on a board where they may.
        $dom = $this->dom($this->get('/c/staff-notes'));
        self::assertSame(0, $dom->query('//a[@data-board-new-topic]')->length);
        $link = $this->one($dom, '//header[@class="forum-bar"]//a[starts-with(@href,"/compose")]')->getAttribute('href');
        parse_str((string) parse_url($link, PHP_URL_QUERY), $query);
        self::assertArrayNotHasKey('origin', $query);
        $this->assertStatus(200, $this->get('/compose', $query));
    }

    /**
     * Return in a field presses its form's first button in the page. The boards
     * in the side list are buttons of the new topic, and stand before it.
     */
    public function test_return_in_a_new_topics_title_does_not_press_a_board(): void
    {
        $category = $this->makeCategory();
        foreach (['first-board', 'second-board'] as $slug) { $this->makeBoard($category, ['slug' => $slug]); }
        $this->actingAs($this->makeUser());

        $dom = $this->dom($this->get('/compose', ['board' => 'second-board']));
        $buttons = $dom->query('//button[@type="submit"][@form="compose-topic-form" or (not(@form) and ancestor::form[@id="compose-topic-form"])]');
        self::assertSame(2, $dom->query('//button[@data-compose-board-picker][@form="compose-topic-form"]')->length);
        $first = $buttons->item(0);
        self::assertInstanceOf(DOMElement::class, $first);
        self::assertSame(['', ''], [$first->getAttribute('formaction'), $first->getAttribute('name')], 'it sends the form as it is');
        self::assertSame(['true', '-1'], [$first->getAttribute('aria-hidden'), $first->getAttribute('tabindex')], 'nobody meets it');

        // A form whose board is fixed has no boards beside it, and needs no such button.
        $fixed = $this->dom($this->get('/compose', ['board' => 'second-board', 'origin' => 'board']));
        self::assertSame(0, $fixed->query('//button[@form="compose-topic-form"]')->length);
    }

    /**
     * A phone keeps New topic's board and tags in one closed line, so the line
     * says where the topic goes and how many tags it has.
     */
    public function test_new_topic_says_in_one_line_which_board_it_is_for_and_how_many_tags_it_has(): void
    {
        $member = $this->makeAdmin();
        $category = $this->makeCategory();
        $this->makeBoard($category, ['slug' => 'walking', 'name' => 'Walking']);
        $this->makeBoard($category, ['slug' => 'untagged', 'name' => 'Plain & simple']);
        $this->db->run("UPDATE boards SET tags_enabled = 0 WHERE slug = 'untagged'");
        $this->actingAs($member);
        $line = fn (array $query): array => [
            self::phoneWords($dom = $this->dom($this->get('/compose', $query)), $part = $this->one($dom, '//summary/span[' . self::class('compose-details-dest') . ']')),
            self::wideWords($dom, $part),
        ];

        // There is nothing to add until the forum has a tag.
        self::assertSame(['Walking', '#Walking'], $line(['board' => 'walking']));
        $tags = new TagRepository($this->db);
        foreach (['boots', 'maps'] as $slug) {
            $tags->create($slug, ucfirst($slug), null, (int) $member['id']);
        }
        foreach ([[], ['origin' => 'board', 'return' => '/c/walking']] as $origin) {
            self::assertSame(['Walking · Add tags', '#Walking'], $line(['board' => 'walking'] + $origin));
            self::assertSame(['Walking · 1 tag', '#Walking'], $line(['board' => 'walking', 'tag' => 'boots'] + $origin));
            self::assertSame(['Walking · 2 tags', '#Walking'], $line(['board' => 'walking', 'tags' => 'boots,maps'] + $origin));
            self::assertSame(['Plain & simple', '#Plain & simple'], $line(['board' => 'untagged'] + $origin));
        }

        // A draft that was saved without its board has no name to mark.
        $draft = (new ServerDraftRepository($this->db))->save((int) $member['id'], '~2Fthreads', 0, 'Wet ground', 'Which boots?', []);
        self::assertSame(['Choose a board', 'Choose a board'], $line(['draft' => (int) $draft['draft']['id']]));
    }

    /** A correction opened full screen names itself, then says where it is and who wrote it. */
    public function test_a_correction_has_a_name_and_one_line_that_says_where_it_goes_and_who_writes_it(): void
    {
        $author = $this->makeUser(['username' => 'phone_corrector', 'display_name' => 'Ada']);
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'repairs', 'name' => 'Repairs']);
        $topic = $this->makeThread($board, $author, 'A strap that gave way');
        $this->actingAs($author);
        $dom = $this->dom($this->get('/t/' . $topic['thread_id'] . '-' . $topic['slug']));
        $head = $this->one($dom, '//div[' . self::class('post-edit-head') . ']');
        $name = $this->one($dom, './div[' . self::class('writing-edit-name') . ']', $head);
        self::assertSame('Edit your post', self::words($this->one($dom, './strong', $name)));
        self::assertSame('Back to topic', self::words($this->one($dom, './/summary/span[' . self::class('writing-edit-back') . ']', $name)));
        $line = $this->one($dom, './div[' . self::class('writing-edit-line') . ']', $head);
        $where = $this->one($dom, './span[' . self::class('writing-edit-topic') . ']', $line);
        self::assertSame(['Repairs A strap that gave way', 'A strap that gave way'], [self::words($where), self::phoneWords($dom, $where)]);
        self::assertSame('Ada', self::words($this->one($dom, './/span[' . self::class('writing-edit-who') . ']', $line)));
    }

    public function test_a_topic_starts_with_the_way_back_to_the_list_it_was_opened_from(): void
    {
        $author = $this->makeUser(['username' => 'phone_topic_author', 'display_name' => 'Ada']);
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'way-back', 'name' => 'Way & back']);
        $topic = $this->makeThread($board, $author, 'Where this came from');
        $id = (int) $topic['thread_id'];
        $tag = $this->db->insert("INSERT INTO tags (slug, name, visibility, is_enabled, created_at) VALUES ('maps-plans', 'Maps & plans', 'public', 1, UTC_TIMESTAMP())");
        $this->db->run('INSERT INTO thread_tags (thread_id, tag_id, created_at) VALUES (?, ?, UTC_TIMESTAMP())', [$id, $tag]);
        $day = gmdate('M j');

        // [the address asked for, where back leads, what it is called, whether the byline names the board]
        $origins = [
            [[], '/c/way-back', 'Way & back', false],
            [['from_board' => (int) $board['id'], 'board_page' => 2], '/c/way-back?page=2#board-topic-' . $id, 'Way & back', false],
            [['return' => '/discussions?sort=newest'], '/discussions?sort=newest#discussion-' . $id, 'Discussions', true],
            [['return' => '/tags/maps-plans?page=2'], '/tags/maps-plans?page=2#discussion-' . $id, 'Maps & plans', true],
            // A subject the topic has since lost still has a name to go by.
            [['return' => '/tags/old-name'], '/tags/old-name#discussion-' . $id, 'Subjects', true],
            [['return' => 'https://elsewhere.example/'], '/c/way-back', 'Way & back', false],
        ];
        foreach ([null, $this->makeUser()] as $reader) {
            if ($reader !== null) {
                $this->actingAs($reader);
            }
            foreach ($origins as [$query, $url, $name, $elsewhere]) {
                $dom = $this->dom($this->get('/t/' . $id . '-' . $topic['slug'], $query));
                self::assertSame('none', $this->one($dom, '//*[@data-subheader]')->getAttribute('data-phone'), $name);
                $back = $this->one($dom, '//header[' . self::class('thread-head') . ']/*[1][self::a][' . self::class('phone-back') . ']');
                self::assertSame($url, $back->getAttribute('href'));
                self::assertSame('Back to ' . $name, trim($back->textContent));

                $byline = $this->one($dom, '//p[@class="thread-byline"]');
                $where = $dom->query('.//span[@class="thread-byline-board"]/a', $byline);
                self::assertSame($elsewhere ? 1 : 0, $where->length, $name);
                if ($elsewhere) {
                    $link = $where->item(0);
                    self::assertInstanceOf(DOMElement::class, $link);
                    self::assertSame(['/c/way-back', 'Way & back'], [$link->getAttribute('href'), $link->textContent]);
                }
                self::assertStringStartsWith('Opened by Ada' . ($elsewhere ? ' in Way & back' : '') . ' · ' . $day . ' · ', self::words($byline));
            }
        }
    }

    public function test_a_topic_whose_opener_is_gone_still_says_which_board_it_is_in(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'no-opener', 'name' => 'No opener']);
        $topic = $this->makeThread($board, $this->makeUser(), 'Opened and gone');
        $id = (int) $topic['thread_id'];
        $this->posting()->reply($this->userEntity($this->makeUser()), $id, ['body' => 'A reply that stays.']);
        $this->db->run('UPDATE posts SET is_deleted = 1 WHERE id = ?', [(int) $topic['post_id']]);

        $dom = $this->dom($this->get('/t/' . $id . '-' . $topic['slug'], ['return' => '/discussions']));
        self::assertStringStartsWith('No opener · ' . gmdate('M j') . ' · ', self::words($this->one($dom, '//p[@class="thread-byline"]')));
    }

    public function test_a_post_says_who_is_speaking_in_one_line_and_when_in_two_lengths(): void
    {
        $board = $this->makeBoard($this->makeCategory());
        $author = $this->makeUser(['username' => 'phone_post_author']);
        $this->db->run('UPDATE users SET reputation = 1234 WHERE id = ?', [(int) $author['id']]);
        $this->db->run('UPDATE boards SET allow_anonymous = 1 WHERE id = ?', [(int) $board['id']]);
        $board['allow_anonymous'] = 1;
        $topic = $this->makeThread($board, $author, 'Two lengths of time');
        $anonymous = $this->posting()->reply($this->userEntity($author), (int) $topic['thread_id'], ['body' => 'Said without a name.', 'is_anonymous' => true]);
        $old = $this->posting()->reply($this->userEntity($this->makeUser()), (int) $topic['thread_id'], ['body' => 'Said long ago.']);
        $this->db->run("UPDATE posts SET created_at = '2019-03-07 05:09:00' WHERE id = ?", [$old]);
        $this->actingAs($this->makeUser());

        $url = '/t/' . $topic['thread_id'] . '-' . $topic['slug'];
        $dom = $this->dom($this->get($url));
        $post = fn (int $id): DOMElement => $this->one($dom, '//article[@id="p' . $id . '"]');
        // The line restates the rank and the reputation a computer draws as a
        // chip and a column, so each layout reads out its own and never both.
        $standing = './/span[@class="post-standing"]';
        self::assertSame('Legend · 1,234 reputation', self::words($this->one($dom, $standing, $post((int) $topic['post_id']))));
        self::assertSame(0, $dom->query($standing, $post($anonymous))->length, 'an anonymous post has no standing');

        $time = $this->one($dom, './/a[@class="post-time-link"]/time[@class="post-time"]', $post($old));
        self::assertSame('Mar 7, 2019 at 05:09', self::words($this->one($dom, './span[@class="wide-word"]', $time)));
        $short = $this->one($dom, './span[@class="phone-label"]', $time);
        self::assertSame('Mar 7, 2019', self::words($short));
        self::assertSame('true', $short->getAttribute('aria-hidden'), 'the full time is what is read out');
        self::assertSame('now', self::words($this->one($dom, './/time[@class="post-time"]/span[@class="phone-label"]', $post((int) $topic['post_id']))));

        // A reader who hides pictures hides the number that stands under them.
        $this->post('/settings/preferences', ['show_signatures' => '1', 'show_reactions' => '1']);
        $dom = $this->dom($this->get($url));
        self::assertSame('Legend', self::words($this->one($dom, '//article[@id="p' . $topic['post_id'] . '"]' . substr($standing, 1))));
    }

    public function test_the_conversations_say_when_in_two_lengths_and_each_page_under_them_starts_with_its_way_back(): void
    {
        $reader = $this->makeUser(['username' => 'phone_dm_reader']);
        $wren = $this->makeUser(['username' => 'phone_dm_wren', 'display_name' => 'Wren Hale']);
        $conversations = new ConversationRepository($this->db);
        $id = $conversations->findOrCreateBetween((int) $reader['id'], (int) $wren['id']);
        (new DmMessageRepository($this->db))->create($id, (int) $wren['id'], 'On the early bus.', '<p>On the early bus.</p>');
        $conversations->touch($id, gmdate('Y-m-d H:i:s', time() - 54 * 60 - 20));
        $this->actingAs($reader);

        $list = $this->dom($this->get('/messages'));
        $row = $this->one($list, '//a[' . self::class('dm-row') . ']');
        $long = $this->one($list, './time[@class="dm-time"]', $row);
        $short = $this->one($list, './time[' . self::class('phone-label') . ']', $row);
        self::assertSame(['54 minutes ago', 'relative', ''], [self::words($long), $long->getAttribute('data-dm-time'), $long->getAttribute('aria-hidden')]);
        self::assertSame(['54m', 'short', 'true'], [self::words($short), $short->getAttribute('data-dm-time'), $short->getAttribute('aria-hidden')]);
        self::assertSame([$long->getAttribute('datetime'), $long->getAttribute('title')], [$short->getAttribute('datetime'), $short->getAttribute('title')]);
        self::assertFalse($this->one($list, '//*[@data-subheader]')->hasAttribute('data-phone'), 'the list keeps its tools');

        // One line says who a conversation is with; the lock is drawn and its words are read out.
        foreach (['/messages/' . $id => 'Private conversation', '/messages/new' => 'Private conversation'] as $route => $words) {
            $page = $this->dom($this->get($route));
            self::assertSame('none', $this->one($page, '//*[@data-subheader]')->getAttribute('data-phone'), $route);
            $this->one($page, '//header[' . self::class('dm-thread-head') . ']/a[@class="dm-back"][@href="/messages"]');
            self::assertSame($words, self::words($this->one($page, '//span[@class="dm-thread-eyebrow"]/span[@class="wide-word"]')), $route);
        }
        $group = $conversations->createGroup((int) $reader['id'], 'Winter walk', [(int) $wren['id'], (int) $this->makeUser()['id']]);
        self::assertSame('Private group', self::words($this->one($this->dom($this->get('/messages/' . $group)), '//span[@class="dm-thread-eyebrow"]/span[@class="wide-word"]')));
    }

    /** New message on a phone rests on one line under the names it is for. */
    public function test_new_message_asks_for_names_then_words_and_reopens_where_the_mistake_is(): void
    {
        $writer = $this->makeUser(['username' => 'phone_dm_writer']);
        $this->db->run('UPDATE users SET post_count = 1 WHERE id = ?', [$writer['id']]);
        $this->actingAs($writer);
        $form = '//div[@class="dm-compose"]//form[' . self::class('dm-letter') . ']';

        $page = $this->dom($this->get('/messages/new'));
        self::assertStringNotContainsString('is-expanded', $this->one($page, $form)->getAttribute('class'));
        self::assertSame('Write a message…', $this->one($page, $form . '//textarea[@name="body"]')->getAttribute('placeholder'));
        self::assertSame('Separate usernames with commas to start a group.', self::words($this->one($page, $form . '//p[@class="field-hint"]')), 'without scripts only usernames find anyone');

        // The page starts in the name's box, as the window it replaces on a phone does, until a name or words are there.
        $asks = fn (array $query): int => $this->dom($this->get('/messages/new', $query))->query($form . '//input[@name="to"][@autofocus]')->length;
        self::assertSame(1, $asks([]));
        self::assertSame(0, $asks(['to' => 'phone_layout_admin']));
        self::assertSame(0, $this->dom($this->get('/messages'))->query('//*[@data-dm-compose]//input[@autofocus]')->length, 'the closed window takes no focus');

        $open = fn (array $sent): bool => str_contains($this->letterClass($form, $sent), ' is-expanded');
        self::assertTrue($open(['to' => 'nobody_here', 'body' => 'Kept as it was typed.']), 'words that came back are open');
        self::assertTrue($open(['to' => 'phone_layout_admin', 'body' => '']), 'missing words are where the box opens');
        self::assertFalse($open(['to' => '', 'body' => '']), 'a missing name is above the box');
    }

    private function letterClass(string $form, array $sent): string
    {
        $response = $this->post('/messages', $sent);
        self::assertSame(422, $response->status());
        $document = new DOMDocument();
        self::assertTrue($document->loadHTML('<?xml encoding="UTF-8">' . $response->body(), LIBXML_NOERROR | LIBXML_NOWARNING));
        return $this->one(new DOMXPath($document), $form)->getAttribute('class');
    }

    public function test_notifications_offer_a_phone_their_filters_help_and_older_pages_where_it_reads_them(): void
    {
        $reader = $this->makeUser();
        $actor = $this->makeUser(['display_name' => 'Ada']);
        $board = $this->makeBoard($this->makeCategory());
        $topic = $this->makeThread($board, $reader, 'A question of maps');
        $then = gmdate('Y-m-d H:i:s', time() - 2 * 3600 - 60);
        for ($i = 0; $i < 32; $i++) {
            $this->db->run('INSERT INTO notifications (user_id, type, actor_id, thread_id, post_id, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [(int) $reader['id'], 'new_thread', (int) $actor['id'], (int) $topic['thread_id'], (int) $topic['post_id'], $i < 3 ? 1 : 0, $then]);
        }
        $this->actingAs($reader);

        $dom = $this->dom($this->get('/notifications'));
        $pair = $this->one($dom, '//*[@data-subheader]//nav[' . self::class('phone-pair') . '][' . self::class('phone-only') . '][@aria-label="Notification history"]');
        $links = iterator_to_array($dom->query('./a', $pair), false);
        self::assertSame(['All', 'Unread 29'], array_map(self::words(...), $links));
        self::assertSame(['page', ''], array_map(static fn (DOMElement $link): string => $link->getAttribute('aria-current'), $links));
        self::assertSame('/notifications?filter=unread', $links[1]->getAttribute('href'));
        // The count is the one the bell's poll keeps up to date.
        self::assertSame(1, $dom->query('.//span[@data-notification-count]', $links[1])->length);

        $panel = $this->one($dom, '//section[@class="notification-panel"]');
        $after = $dom->query('./ul[@data-notification-list]/following-sibling::*[' . self::class('phone-only') . ']', $panel);
        self::assertSame(['nav', 'p'], array_map(static fn (DOMElement $node): string => $node->tagName, iterator_to_array($after, false)));
        self::assertSame(['Next'], array_map(self::words(...), iterator_to_array($dom->query('./a[@rel="next"]', $after->item(0)), false)));
        self::assertSame('Topics you follow are in your inbox. Notification settings', self::words($after->item(1)));
        $before = $this->one($dom, './ul[@data-notification-list]/preceding-sibling::p[' . self::class('wide-only') . ']', $panel);
        self::assertStringStartsWith('Activity involving your account.', self::words($before));

        $row = $dom->query('//li[' . self::class('notification-row') . ']')->item(0);
        self::assertSame('Ada started a topic', self::words($this->one($dom, './/span[@class="notification-message"]', $row)));
        $context = $this->one($dom, './/span[@class="notification-context"]', $row);
        self::assertSame('“A question of maps”', self::words($context));
        self::assertSame(['“', '”'], array_map(self::words(...), iterator_to_array($dom->query('./span[@class="wide-label"]', $context), false)));
        $time = $this->one($dom, './/time', $row);
        self::assertSame('2 hours ago', self::words($this->one($dom, './span[@class="wide-word"]', $time)));
        self::assertSame('2h', self::words($this->one($dom, './span[@class="phone-label"][@aria-hidden="true"]', $time)));

        $older = $this->dom($this->get('/notifications', ['before' => preg_replace('/\D/', '', $dom->evaluate('string((//li[' . self::class('notification-row') . '])[last()]//form/@action)'))]));
        $foot = $this->one($older, '//nav[' . self::class('phone-only') . '][' . self::class('pager') . ']');
        self::assertSame(['Latest'], array_map(self::words(...), iterator_to_array($older->query('./a', $foot), false)));
    }

    /**
     * A phone's choices are buttons of the search form, after its other fields,
     * so words that have been typed and not searched for yet go along with them
     * and the button that was pressed has the last word.
     */
    public function test_search_offers_a_phone_its_choices_inside_the_form(): void
    {
        $reader = $this->makeUser();
        foreach ([['soundings', 'Soundings', 'secondary', 0], ['tides', 'Tides', 'primary', 2], ['stars', 'Stars', 'primary', 1]] as [$slug, $name, $kind, $position]) {
            $this->db->run('INSERT INTO tags (slug, name, kind, position, is_enabled, visibility, created_by) VALUES (?, ?, ?, ?, 1, ?, ?)', [$slug, $name, $kind, $position, 'public', (int) $reader['id']]);
        }

        foreach (['a visitor' => null, 'a member' => $reader] as $who => $user) {
            if ($user !== null) { $this->actingAs($user); }
            $dom = $this->dom($this->get('/search', ['q' => 'Compass', 'scope' => 'topics']));
            self::assertSame('Search forums', self::words($this->one($dom, '//h1')), $who);
            $form = $this->one($dom, '//form[@role="search"][' . self::class('search-form') . ']');
            $tools = $this->one($dom, './div[' . self::class('search-tools') . '][' . self::class('phone-only') . ']', $form);
            self::assertSame('0 results', self::words($this->one($dom, './span[@class="search-count"]', $tools)), $who);
            self::assertSame(['Topics', 'Subjects', 'Relevance'], array_map(self::words(...), iterator_to_array($dom->query('./div/details/summary', $tools), false)), $who);
            $offers = static fn (string $name): array => array_map(
                static fn (DOMElement $button): string => $button->getAttribute('value') . ($button->getAttribute('aria-current') === 'true' ? '*' : ''),
                iterator_to_array($dom->query('.//button[@type="submit"][@name="' . $name . '"]', $tools), false),
            );
            self::assertSame(['everything', 'topics*', 'replies', 'mine'], $offers('scope'), $who);
            self::assertSame(['relevance*', 'newest'], $offers('order'), $who);
            // Primary subjects come first, in the order the rail lists them.
            self::assertSame(['stars', 'tides', 'soundings'], array_values(array_intersect($offers('tag'), ['stars', 'tides', 'soundings'])), $who);
            self::assertSame(0, $dom->query('./following::*[self::input or self::select][@name="scope" or @name="order" or @name="tag" or @name="tags"][ancestor::form[@role="search"]]', $tools)->length, $who);
        }

        $chosen = $this->dom($this->get('/search', ['q' => 'Compass', 'tag' => 'stars']));
        $tools = $this->one($chosen, '//div[' . self::class('search-tools') . ']');
        self::assertSame(0, $chosen->query('.//button[@name="tag"][@value="stars"]', $tools)->length, 'a subject that is on is offered again only as its chip');
        $this->one($chosen, '//a[@aria-label="Remove Stars"]');

        (new SettingRepository($this->db))->set('features', ['tags' => false]);
        self::assertSame(['Everything', 'Relevance'], array_map(self::words(...), iterator_to_array(
            ($off = $this->dom($this->get('/search', ['q' => 'Compass'])))->query('//div[' . self::class('search-tools') . ']/div/details/summary'), false)));
    }

    public function test_following_offers_a_phone_its_views_and_says_who_where_and_when_in_its_rows(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'field-notes', 'name' => 'Notes from the field']);
        $author = $this->makeUser(['username' => 'ada', 'display_name' => 'Ada Moss']);
        $topic = $this->makeThread($board, $author, 'A question of maps', 'Which sheet covers the coast?');
        $this->db->run('UPDATE posts SET created_at = ? WHERE id = ?', [gmdate('Y-m-d H:i:s', time() - 2 * 3600 - 60), (int) $topic['post_id']]);
        $this->db->run('UPDATE users SET avatar_path = ? WHERE id = ?', ['/media/77', (int) $author['id']]);
        $reader = $this->makeUser();
        (new FollowRepository($this->db))->follow((int) $reader['id'], (int) $author['id']);
        $savedId = $this->db->insert('INSERT INTO saved_feed_filters (user_id, name, filter_json) VALUES (?, ?, ?)', [(int) $reader['id'], 'Only the field', SavedFeedFilter::encode([(int) $board['id']])]);
        $this->actingAs($reader);

        $pages = [
            'Following' => ['/feed', ['page', '']],
            'Latest' => ['/feed?view=latest', ['', 'page']],
            'Only the field' => ['/feeds/saved/' . $savedId, null],
        ];
        foreach ($pages as $name => [$url, $current]) {
            parse_str((string) parse_url($url, PHP_URL_QUERY), $query);
            $dom = $this->dom($this->get((string) parse_url($url, PHP_URL_PATH), $query));
            $line = $this->one($dom, '//*[@data-subheader]//div[' . self::class('feed-toolbar') . ']');
            $title = $this->one($dom, './h1', $line);
            self::assertSame($name, self::words($title));
            $introduction = $this->one($dom, '//div[' . self::class('feed') . ']/header');
            if ($current === null) {
                self::assertSame('forum-page-title', $title->getAttribute('class'), 'a saved feed has only its name to go by');
                self::assertSame(0, $dom->query('//nav[' . self::class('phone-pair') . ']')->length);
                self::assertSame('Manage saved feeds', self::words($this->one($dom, './/a[@href="/settings/boards"][not(ancestor::*[' . self::class('wide-only') . '])]', $line)));
                self::assertSame('board-header', $introduction->getAttribute('class'));
            } else {
                self::assertSame('forum-page-title wide-word', $title->getAttribute('class'), 'the lit view already says which one this is');
                $pair = $this->one($dom, './nav[' . self::class('phone-pair') . '][' . self::class('phone-only') . '][@aria-label="Feed views"]', $line);
                $views = iterator_to_array($dom->query('./a', $pair), false);
                self::assertSame(['Following', 'Latest'], array_map(self::words(...), $views), $name);
                self::assertSame(['/feed?view=following', '/feed?view=latest'], array_map(static fn (DOMElement $view): string => $view->getAttribute('href'), $views), $name);
                self::assertSame($current, array_map(static fn (DOMElement $view): string => $view->getAttribute('aria-current'), $views), $name);
                $this->one($dom, './/details[' . self::class('feed-view-menu') . '][ancestor-or-self::*[' . self::class('wide-only') . ']]', $line);
                self::assertSame('board-header wide-only', $introduction->getAttribute('class'));
            }

            $row = $this->one($dom, '//li[@class="feed-item"]');
            self::assertSame('/media/77', $this->one($dom, './div[' . self::class('phone-only') . ']/img', $row)->getAttribute('src'), $name);
            self::assertSame('Ada Moss started a topic', self::words($this->one($dom, './div[@class="feed-meta"]/span[@class="feed-who"]', $row)), $name);
            $time = $this->one($dom, './div[@class="feed-meta"]/time[@class="post-time"]', $row);
            self::assertStringEndsWith(' UTC', self::words($this->one($dom, './span[@class="wide-word"]', $time)), $name);
            self::assertSame('2h', self::words($this->one($dom, './span[@class="phone-label"][@aria-hidden="true"]', $time)), $name);
            $where = $this->one($dom, './span[' . self::class('feed-board') . ']', $row);
            self::assertSame('in #field-notes', self::words($this->one($dom, './span[@class="wide-label"]', $where)), $name);
            self::assertSame('Notes from the field', self::words($this->one($dom, './span[@class="phone-label"]', $where)), $name);
        }

        // A reader who hides avatars has none in a feed, and no room left for one.
        self::assertSame(0, $dom->query('//ul[' . self::class('feed-list') . '][' . self::class('is-flat') . ']')->length);
        $this->post('/settings/preferences', ['show_signatures' => '1', 'show_reactions' => '1']);
        foreach ($pages as $name => [$url]) {
            parse_str((string) parse_url($url, PHP_URL_QUERY), $query);
            $dom = $this->dom($this->get((string) parse_url($url, PHP_URL_PATH), $query));
            $this->one($dom, '//ul[' . self::class('feed-list') . '][' . self::class('is-flat') . ']/li[@class="feed-item"]');
            self::assertSame(0, $dom->query('//li[@class="feed-item"]//img | //li[@class="feed-item"]//*[' . self::class('monogram') . ']')->length, $name);
        }

        // With one view there is nothing to choose between, so the page says its name.
        (new SettingRepository($this->db))->set('features', ['expanded_feeds' => false]);
        $dom = $this->dom($this->get('/feed'));
        self::assertSame('forum-page-title', $this->one($dom, '//*[@data-subheader]//h1')->getAttribute('class'));
        self::assertSame(0, $dom->query('//nav[' . self::class('phone-pair') . ']')->length);
        $this->one($dom, '//*[@data-subheader]//details[ancestor-or-self::*[' . self::class('wide-only') . ']]');
    }

    public function test_top_contributors_have_plain_ranks_on_a_phone_and_what_the_list_means_after_it(): void
    {
        foreach (['Ada Moss' => 1200, 'Ben Ode' => 90, 'Cy Finch' => 30, 'Di Lund' => 4] as $name => $points) {
            $this->db->run('UPDATE users SET reputation = ? WHERE id = ?', [$points, (int) $this->makeUser(['username' => strtolower(strtok($name, ' ')), 'display_name' => $name])['id']]);
        }
        $meaning = 'Members are ranked by the appreciation they receive. It is recognition only: it unlocks nothing, and you can keep yourself off this list at any time.';

        foreach (['a visitor' => null, 'a member' => $this->makeUser()] as $who => $user) {
            if ($user !== null) { $this->actingAs($user); }
            $dom = $this->dom($this->get('/leaderboard'));
            $page = $this->one($dom, '//div[@class="leaderboard"]');
            self::assertSame('Top contributors', self::words($this->one($dom, '//h1')), $who);
            $choices = $this->one($dom, '//nav[@aria-label="Leaderboard windows"]');
            self::assertSame(['Week', 'Month', 'All time'], array_map(self::words(...), iterator_to_array($dom->query('./a', $choices), false)), $who);
            self::assertSame('All time', self::words($this->one($dom, './a[@aria-current="page"]', $choices)), $who);
            if ($user === null) {
                self::assertStringContainsString('phone-pair', $choices->getAttribute('class'), 'a visitor chooses under the name');
                self::assertSame(['p', 'p'], array_map(static fn (DOMElement $node): string => $node->tagName, iterator_to_array($dom->query('./header/*[' . self::class('wide-only') . ']', $page), false)));
            } else {
                $this->one($dom, '//*[@data-subheader]//details[' . self::class('phone-menu') . ']//nav[@aria-label="Leaderboard windows"]');
                self::assertSame('board-header wide-only', $this->one($dom, './header', $page)->getAttribute('class'));
            }

            $rows = iterator_to_array($dom->query('.//li[' . self::class('leaderboard-row') . ']', $page), false);
            self::assertCount(4, $rows, $who);
            foreach (['I', 'II', 'III'] as $place => $roman) {
                $rank = $this->one($dom, './span[' . self::class('lb-rank') . ']', $rows[$place]);
                self::assertSame($roman, self::words($this->one($dom, './span[@class="wide-label"]', $rank)), $who);
                self::assertSame((string) ($place + 1), self::words($this->one($dom, './span[@class="phone-label"]', $rank)), $who);
                $this->one($dom, './/span[' . self::class('lb-handle') . '][' . self::class('wide-only') . ']', $rows[$place]);
            }
            self::assertSame('4', self::words($this->one($dom, './span[@class="lb-rank"]', $rows[3])), $who);

            $after = iterator_to_array($dom->query('./ol/following-sibling::p', $page), false);
            self::assertSame(['lb-note wide-only', 'lb-note phone-only'], array_map(static fn (DOMElement $note): string => $note->getAttribute('class'), $after), $who);
            self::assertSame($meaning, self::words($after[1]), $who);
        }
    }

    public function test_a_phone_finds_a_tag_or_a_member_in_one_box(): void
    {
        foreach (['a visitor' => null, 'a member' => $this->makeUser()] as $who => $user) {
            if ($user !== null) { $this->actingAs($user); }

            $dom = $this->dom($this->get('/tags'));
            $form = $this->one($dom, '//form[' . self::class('tag-catalogue-filter') . '][' . self::class('phone-field') . '][@role="search"]');
            self::assertSame('wide-word', $this->one($dom, './label[@for="tag-query"]', $form)->getAttribute('class'), "$who: the label is read out");
            self::assertSame('Find a tag', $this->one($dom, './input[@id="tag-query"]', $form)->getAttribute('placeholder'), $who);
            $this->assertSearchMark($dom, $form, 'Filter');
            self::assertSame($user === null ? 'board-header' : 'board-header wide-only', $this->one($dom, '//div[' . self::class('tag-view') . ']/header')->getAttribute('class'), "$who: an empty header takes no room");

            $dom = $this->dom($this->get('/users-online'));
            $page = $this->one($dom, '//*[@data-users-online]');
            self::assertSame('Who is online', self::words($this->one($dom, '//h1')), $who);
            $this->one($dom, './/header/p[' . self::class('users-online-lede') . '][' . self::class('wide-only') . ']', $page);
            self::assertSame($user === null ? 1 : 0, $dom->query('.//header/p[' . self::class('eyebrow') . '][' . self::class('wide-only') . ']', $page)->length, $who);
            $choices = $this->one($dom, './/nav[' . self::class('phone-pair') . '][@aria-label="Filter by presence"]', $page);
            self::assertSame(3, $dom->query('./a/span[' . self::class('users-online-filter-count') . ']', $choices)->length, $who);
            $form = $this->one($dom, './/form[' . self::class('users-online-search') . '][' . self::class('phone-field') . ']', $page);
            $this->assertSearchMark($dom, $form, 'Search');
            self::assertStringContainsString('wide-word', $this->one($dom, './/*[@data-users-online-count][@aria-live]', $page)->getAttribute('class'), "$who: the lit choice has the number");

            $dom = $this->dom($this->get('/users-online', ['q' => 'nobody']));
            self::assertSame('Everyone here0', self::words($this->one($dom, '//nav[@aria-label="Filter by presence"]/a[@aria-current="page"]')), "$who: so it does after a search");
            self::assertSame('/users-online', $this->one($dom, '//form[' . self::class('users-online-search') . ']/a[' . self::class('users-online-clear') . ']')->getAttribute('href'));
        }
    }

    /**
     * A phone's tag page is one line, the way back, the tag and Follow, and then
     * its topics. What else the page can do is in the Subjects menu, and where a
     * tag's topics turn up is said after the list.
     */
    public function test_a_tags_page_starts_with_its_way_back_and_keeps_every_link_a_phone_moved(): void
    {
        (new SettingRepository($this->db))->set('features', ['tags' => true, 'search' => true, 'saved_feeds' => true, 'expanded_feeds' => true, 'engagement' => true, 'community' => true]);
        $owner = $this->makeAdmin();
        $tags = new TagRepository($this->db);
        $ids = [];
        foreach (['gates' => ['Gates', 'Every way in and out.', 'primary'], 'hinges' => ['Hinges', null, 'secondary'], 'locks' => ['Locks', null, 'secondary']] as $slug => [$name, $about, $kind]) {
            $ids[$slug] = $tags->create($slug, $name, $about, (int) $owner['id'], $kind);
        }
        $topic = $this->makeThread($this->makeBoard($this->makeCategory()), $owner, 'A gate that swings shut');
        $tags->setForThread($topic['thread_id'], array_values($ids), (int) $owner['id']);
        $back = './/a[' . self::class('phone-back') . '][@href="/tags"]';
        $menu = '//details[' . self::class('discussion-control') . '][./summary//span[@class="phone-label"][normalize-space(.)="Subjects"]]';

        $guest = $this->dom($this->get('/tags/gates'));
        $heading = $this->one($guest, '//header[' . self::class('board-header') . ']/div[@class="discussion-heading"]');
        self::assertSame('Back to Tags', self::words($this->one($guest, $back, $heading)));
        self::assertSame('Gates', self::words($this->one($guest, './h1', $heading)));
        $this->one($guest, './a[' . self::class('discussion-create') . ']', $heading);
        $this->one($guest, '//header/p[@class="breadcrumb wide-only"]');
        self::assertSame(0, $guest->query('//*[@data-tag-follow-help] | //*[normalize-space(text())="Save as feed"]')->length);
        self::assertSame('/search?tag=gates', $this->one($guest, './div/a[' . self::class('phone-only') . ']', $this->one($guest, $menu))->getAttribute('href'));

        $this->actingAs($this->makeUser());
        $member = $this->dom($this->get('/tags/gates'));
        $line = $this->one($member, '//*[@data-subheader]//div[' . self::class('tag-toolbar') . ']');
        self::assertSame('Back to Tags', self::words($this->one($member, $back, $line)));
        $this->one($member, './/nav[' . self::class('wide-only') . '][@aria-label="Breadcrumb"]', $line);
        self::assertSame('tag', self::words($this->one($member, './/form/button[normalize-space(.)="Follow tag"]/span[@class="wide-word"]', $line)));

        // The page's own tag is no filter to take off there, and a phone's rows leave it out.
        self::assertSame('discussion-chip wide-only', $this->one($member, '//a[@aria-label="Remove Gates filter"]')->getAttribute('class'));
        $row = $this->one($member, '//li[@data-discussion-id="' . $topic['thread_id'] . '"]');
        self::assertSame('/tags/gates', $this->one($member, './/a[@class="discussion-tag"][@data-tag-here]', $row)->getAttribute('href'));
        self::assertSame('/tags/hinges', $this->one($member, './/a[@class="discussion-tag"][not(@data-tag-here)]', $row)->getAttribute('href'));

        $panel = $this->one($member, './div[' . self::class('discussion-filter-panel') . ']', $this->one($member, $menu));
        foreach (['Search within Gates' => '/search?tag=gates', 'Save as feed' => '/settings/boards?tag=gates#saved-feeds-create'] as $words => $href) {
            self::assertSame($words, self::words($this->one($member, './a[' . self::class('phone-only') . '][@href="' . $href . '"]', $panel)));
            self::assertSame($words, self::words($this->one($member, '//div[@class="discussion-controls"]/a[@class="discussion-search wide-only"][@href="' . $href . '"]')));
        }
        $links = static function (string $nav) use ($member): array {
            $found = [];
            foreach ($member->query($nav . '//a[@data-related-tag]') as $link) { $found[$link->getAttribute('href')] = self::words($link); }
            return $found;
        };
        $related = ['/discussions?tags=gates,hinges' => 'Add Hinges · 1 topic', '/discussions?tags=gates,locks' => 'Add Locks · 1 topic'];
        self::assertSame($related, $links('//div[' . self::class('discussion-filter-panel') . ']/nav[' . self::class('phone-only') . ']'));
        self::assertSame($related, $links('//nav[@class="discussion-related wide-only"]'));

        $this->assertRedirect($this->post('/tags/gates/follow'));
        $followed = $this->dom($this->get('/tags/gates'));
        $button = $this->one($followed, '//form[@action="/tags/gates/follow"]/button');
        self::assertSame('Unfollow tag', self::words($this->one($followed, './span[@class="wide-label"]', $button)));
        $label = $this->one($followed, './span[@class="phone-label"]', $button);
        self::assertSame('Following. Unfollow tag', self::words($label), 'the state first, then what a tap does');
        $this->one($followed, './*[' . self::class('icon-check') . ']', $label);

        foreach (['//header[' . self::class('board-header') . ']/p[' . self::class('wide-only') . ']', '//ul[@class="discussion-list"]/following-sibling::p[' . self::class('phone-only') . ']'] as $place) {
            $help = $this->one($followed, $place . '[@data-tag-follow-help]');
            self::assertSame('See its topics in For You. See its activity in Following.', self::words($help));
            self::assertSame(['/inbox?scope=for_you', '/feed'], array_map(static fn (DOMElement $link): string => $link->getAttribute('href'), iterator_to_array($followed->query('./a', $help))));
        }
    }

    /** A computer says the row size over the topics. A phone has no such line, so the menu that orders them ends with it. */
    public function test_a_phones_order_menu_ends_with_the_row_size(): void
    {
        (new TagRepository($this->db))->create('gates', 'Gates', null, (int) $this->makeAdmin()['id'], 'primary');
        $last = '//details[' . self::class('discussion-control') . '][starts-with(./summary/@aria-label, "Sort by ")]/div/a[last()][' . self::class('phone-only') . ']';
        self::assertSame(0, $this->dom($this->get('/discussions'))->query($last)->length, 'a visitor has no row size to choose');

        $this->actingAs($this->makeUser());
        foreach (['comfortable' => 'Row size: Comfortable', 'compact' => 'Row size: Compact'] as $density => $words) {
            $this->assertRedirect($this->post('/settings/appearance', ['theme' => 'system', 'density' => $density, 'font_size' => 'medium', 'icon_size' => 'standard']));
            foreach (['/discussions', '/tags/gates'] as $page) {
                $link = $this->one($this->dom($this->get($page)), $last);
                self::assertSame([$words, '/settings/appearance'], [self::words($link), $link->getAttribute('href')], $page);
            }
            $sheet = $this->one($this->dom($this->get('/', ['pane' => 'boards'])), '//details[@data-directory-view-sheet]//a[' . self::class('directory-viewbar-mobile-settings') . ']');
            self::assertSame([$words, '/settings/appearance'], [self::words($sheet), $sheet->getAttribute('href')], 'the Boards page says it the same way');
        }
    }

    /** With as many tags as a list can have there is none to add, but the menu still holds a phone's other links. */
    public function test_a_list_with_every_tag_it_can_have_still_offers_a_phone_its_other_links(): void
    {
        $tags = new TagRepository($this->db);
        $owner = (int) $this->makeAdmin()['id'];
        foreach (['ash', 'birch', 'cedar', 'elm', 'fir', 'yew'] as $slug) { $tags->create($slug, ucfirst($slug), null, $owner, 'primary'); }
        $dom = $this->dom($this->get('/discussions', ['tags' => 'ash,birch,cedar,elm,fir']));
        self::assertSame(0, $dom->query('//*[@id="discussion-tag"]')->length);
        $menu = $this->one($dom, '//details[' . self::class('discussion-control') . '][' . self::class('phone-only') . ']');
        self::assertSame('Subjects', self::words($this->one($dom, './summary', $menu)));
        self::assertSame('/search?tags=ash,birch,cedar,elm,fir', $this->one($dom, './/a[normalize-space(.)="Search within these 5 tags"]', $menu)->getAttribute('href'));
        self::assertSame('/tags/yew', $this->one($dom, './/a[normalize-space(.)="Yew"]', $menu)->getAttribute('href'));
        self::assertSame(5, $dom->query('//a[@class="discussion-chip"]')->length);
    }

    /** @return array{0:array<string,mixed>,1:array<string,mixed>,2:array<string,mixed>} the board, a member who wrote in it, and their follower */
    private function profileOfAda(): array
    {
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'field-notes', 'name' => 'Notes from the field']);
        $ada = $this->makeUser(['username' => 'ada', 'display_name' => 'Ada Moss']);
        $this->db->run("UPDATE users SET created_at = '2026-06-18 09:00:00', location = 'Kendal', pronouns = 'she/her', bio = 'Walks, then writes it down.' WHERE id = ?", [(int) $ada['id']]);
        $topic = $this->makeThread($board, $ada, 'A question of maps', 'Which sheet covers the coast?');
        $when = gmdate('Y-m-d H:i:s', time() - 2 * 3600 - 60);
        $this->db->run('UPDATE threads SET created_at = ? WHERE id = ?', [$when, (int) $topic['thread_id']]);
        $this->db->run('UPDATE posts SET created_at = ? WHERE id = ?', [$when, (int) $topic['post_id']]);
        $fan = $this->makeUser(['username' => 'bel', 'display_name' => 'Bel Hart']);
        (new FollowRepository($this->db))->follow((int) $fan['id'], (int) $ada['id']);

        return [$board, $ada, $fan];
    }

    public function test_a_profile_says_who_it_is_in_a_few_words_on_a_phone(): void
    {
        [, $ada, $fan] = $this->profileOfAda();
        $this->db->run('UPDATE users SET reputation = 1204 WHERE id = ?', [(int) $ada['id']]);
        $this->actingAs($fan);

        $dom = $this->dom($this->get('/u/ada'));
        $head = $this->one($dom, '//header[@class="profile-cover"]');
        $who = $this->one($dom, './div[@class="profile-id"]/div[@class="profile-who"]', $head);
        self::assertSame('Ada Moss Legend', self::words($this->one($dom, './h1', $who)));
        self::assertSame('@ada · she/her', self::words($this->one($dom, './p[@class="profile-handle"]', $who)));
        $since = $this->one($dom, './p[@class="profile-meta"]', $who);
        self::assertSame('Member since Jun 18, 2026', self::words($this->one($dom, './span[@class="wide-label"]', $since)));
        self::assertSame('Joined Jun 2026 · Kendal', self::phoneWords($dom, $since));

        // Each number is said with its own word, one or many.
        $stats = iterator_to_array($dom->query('.//dl[@class="profile-stats"]/div', $head), false);
        self::assertSame(['Posts 1', 'Followers 1', 'Following 0'], array_map(
            fn (DOMElement $stat): string => self::words($this->one($dom, './dt//span[@class="wide-label"]', $stat)) . ' ' . self::words($this->one($dom, './dd', $stat)),
            array_slice($stats, 0, 3),
        ));
        $onPhone = fn (DOMXPath $page, DOMElement $stat): string => self::words($this->one($page, './dd', $stat)) . ' ' . self::phoneWords($page, $this->one($page, './dt', $stat));
        self::assertSame(['1 post', '1 follower', '0 following', '1,204 reputation'], array_map(static fn (DOMElement $stat): string => $onPhone($dom, $stat), $stats));
        self::assertSame(['', '', '', 'phone-only'], array_map(static fn (DOMElement $stat): string => $stat->getAttribute('class'), $stats), 'a computer has a box for the last one');
        self::assertSame('1,204 Reputation', self::words($this->one($dom, './/div[@class="profile-rep wide-only"]', $head)));

        $this->makeThread($this->boards()->findBySlug('field-notes'), $ada, 'And the tides', 'Which table is right?');
        $dom = $this->dom($this->get('/u/ada'));
        self::assertSame('2 posts', $onPhone($dom, $this->one($dom, '//dl[@class="profile-stats"]/div[1]')));

        // What can be done keeps its place for scripts, screen readers and tests.
        $this->one($dom, '//div[@class="profile-actions"]/form[@data-follow]/button');
        $this->one($dom, '//div[@class="profile-actions"]/a[' . self::class('profile-message') . '][@href="/messages/new?to=ada"]');
        $this->one($dom, '//div[@class="profile-actions"]/details[@class="dm-menu"]/summary[@aria-label="More actions"]');

        $this->actingAs($this->makeAdmin());
        $dom = $this->dom($this->get('/u/ada'));
        $context = $this->one($dom, '//section[@aria-label="Moderator context"]');
        self::assertSame('No active sanctions. Member record', self::phoneWords($dom, $context));
        self::assertSame('Open member record', self::words($this->one($dom, './a/span[@class="wide-label"]', $context)));
    }

    public function test_a_profile_says_what_where_and_when_in_its_rows(): void
    {
        [$board, $ada, $fan] = $this->profileOfAda();
        $this->actingAs($fan);
        $time = function (DOMXPath $dom, DOMElement $row): void {
            $when = $this->one($dom, './/time', $row);
            self::assertSame('2 hours ago', self::words($this->one($dom, './span[@class="wide-word"]', $when)));
            self::assertSame('2h', self::words($this->one($dom, './span[@class="phone-label"][@aria-hidden="true"]', $when)));
        };

        $overview = $this->dom($this->get('/u/ada'));
        self::assertSame('About', self::words($this->one($overview, '//section[@class="profile-bio"]/h2[@class="wide-word"]')));
        self::assertSame(['All', 'Topics', 'Replies'], array_map(self::words(...), iterator_to_array($overview->query('//section[@id="recent-activity"]//nav[' . self::class('phone-pair') . ']/a'), false)));
        $row = $this->one($overview, '//li[@class="profile-activity-row"]');
        self::assertSame('Topic in Notes from the field', self::phoneWords($overview, $this->one($overview, './/span[@class="profile-activity-kind"]', $row)));
        self::assertSame('in Notes from the field', self::words($this->one($overview, './/span[@class="profile-activity-kind"]/span[@class="phone-only"]', $row)), 'a computer says it in the part that opens');
        $time($overview, $row);
        // The topic's own words are one tap away, so a phone needs no preview of them.
        $this->one($overview, './/button[@data-activity-toggle][' . self::class('wide-only') . ']', $row);
        $this->one($overview, './div[' . self::class('profile-activity-detail') . '][' . self::class('wide-only') . '][@hidden]', $row);
        $busy = $this->one($overview, '//ul[@class="profile-active-boards"]/li/a[@href="/c/field-notes"]');
        self::assertSame('Notes from the field', self::phoneWords($overview, $busy));
        self::assertSame('#field-notes', self::words($this->one($overview, './span[@class="wide-label"]', $busy)));

        foreach (['threads', 'posts'] as $tab) {
            $dom = $this->dom($this->get('/u/ada', ['tab' => $tab]));
            $form = $this->one($dom, '//form[@class="profile-list-tools"]');
            $field = $this->one($dom, './div[' . self::class('phone-field') . ']', $form);
            $this->one($dom, './label/input[@name="q"]', $field);
            $this->assertSearchMark($dom, $field, 'Search');
            self::assertSame(['Newest', 'Most commended'], array_map(self::words(...), iterator_to_array($dom->query('./nav[' . self::class('phone-pair') . ']/a', $form), false)), $tab);
            $row = $this->one($dom, '//li[@class="profile-row"]');
            $where = $this->one($dom, './/span[@class="profile-row-board"]', $row);
            self::assertSame('#field-notes', self::words($this->one($dom, './span[@class="wide-label"]', $where)), $tab);
            self::assertSame('Notes from the field', self::phoneWords($dom, $where), $tab);
            $time($dom, $row);
            self::assertSame('0 commends', self::words($this->one($dom, './span[' . self::class('profile-row-commends') . '][' . self::class('wide-only') . ']', $row)), 'none is worth no words on a phone');
        }

        $post = (int) $this->db->fetchValue('SELECT p.id FROM posts p JOIN threads t ON t.id = p.thread_id WHERE t.board_id = ?', [(int) $board['id']]);
        $this->db->run('INSERT INTO reactions (post_id, user_id, emoji, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$post, (int) $fan['id'], '👍']);
        $dom = $this->dom($this->get('/u/ada', ['tab' => 'posts']));
        self::assertSame('1 commend', self::words($this->one($dom, '//li[@class="profile-row"]/span[@class="profile-row-commends"]')));

        // The head has said the reputation, so only what it means is left to say.
        $commends = $this->dom($this->get('/u/ada', ['tab' => 'commends']));
        self::assertSame('Reputation recognises contribution; it does not grant permissions.', self::phoneWords($commends, $this->one($commends, '//section[@class="profile-regard-card"]')));
        self::assertSame('A question of maps', self::words($this->one($commends, '//ul[@class="profile-commend-rows"]/li//a')));
    }

    public function test_a_profiles_people_are_found_in_one_box_and_have_reputation_like_everyone_else(): void
    {
        [, $ada, $fan] = $this->profileOfAda();
        $this->db->run('UPDATE users SET reputation = 27 WHERE id = ?', [(int) $fan['id']]);
        $this->actingAs($ada);

        $dom = $this->dom($this->get('/u/ada', ['tab' => 'connections']));
        $views = iterator_to_array($dom->query('//nav[' . self::class('phone-pair') . '][@aria-label="Connections"]/a'), false);
        self::assertSame(['Followers · 1', 'Following · 0'], array_map(self::words(...), $views));
        self::assertSame(['Followers 1', 'Following 0'], array_map(static fn (DOMElement $view): string => self::phoneWords($dom, $view), $views));
        $form = $this->one($dom, '//form[' . self::class('profile-conn-search') . '][' . self::class('phone-field') . ']');
        $this->one($dom, './label/input[@name="cq"]', $form);
        $this->assertSearchMark($dom, $form, 'Search');
        $person = $this->one($dom, '//li[@class="profile-conn-card"]');
        self::assertSame('@bel · 27 reputation', self::words($this->one($dom, './/span[@class="profile-conn-meta"]', $person)));
        $remove = $this->one($dom, './form/button', $person);
        self::assertSame('Remove follower Bel Hart (@bel)', self::words($remove));
        self::assertSame('Remove', self::phoneWords($dom, $remove));

        $followers = $this->dom($this->get('/u/ada/followers'));
        $name = $this->one($followers, '//*[@data-subheader]//h1');
        self::assertSame('Followers · @ada', self::words($name));
        self::assertSame('Followers @ada', self::phoneWords($followers, $name));
        $this->one($followers, './span/a[@href="/u/ada"]', $name);
        $person = $this->one($followers, '//li[@class="person-row"]');
        self::assertSame('@bel · 27 reputation', self::words($this->one($followers, './span[@class="person-id"]/span[@class="person-facts"]', $person)));
    }

    public function test_connections_lists_people_the_way_a_profile_does(): void
    {
        [, $ada, $fan] = $this->profileOfAda();
        $this->db->run('UPDATE users SET reputation = 38 WHERE id = ?', [(int) $fan['id']]);
        $this->actingAs($ada);

        $dom = $this->dom($this->get('/', ['pane' => 'connections']));
        $name = $this->one($dom, '//h1[@class="forum-page-title"]');
        self::assertSame('Connections · @ada', self::words($name));
        self::assertSame('Connections @ada', self::phoneWords($dom, $name));

        $page = $this->one($dom, '//section[@data-connection-mode="followers"]');
        $lists = $this->one($dom, './nav[@aria-label="Connection lists"]', $page);
        self::assertStringContainsString('phone-pair', $lists->getAttribute('class'));
        self::assertSame(['Followers 1', 'People you follow 0'], array_map(self::words(...), iterator_to_array($dom->query('./a', $lists), false)));

        $row = $this->one($dom, './ul/li', $page);
        self::assertSame('Bel Hart', self::words($this->one($dom, './span/a[@href="/u/bel"]', $row)));
        self::assertSame('@bel · 38 reputation', self::words($this->one($dom, './span/span', $row)));
        self::assertSame('Remove Bel Hart (@bel)', self::words($this->one($dom, './form//button', $row)), 'which one is said, not only shown');

        // Where the topics of these people are is said once at each width: before the list, or after it.
        foreach (['wide-only' => 'following-sibling::nav', 'phone-only' => 'preceding-sibling::ul'] as $width => $list) {
            $where = $this->one($dom, './p[contains(., "Read new topics")][' . self::class($width) . ']', $page);
            self::assertSame('Following feed', self::words($this->one($dom, './a[@href="/feed"]', $where)));
            self::assertSame(1, $dom->query($list, $where)->length);
        }
    }

    public function test_a_settings_page_names_itself_on_a_phone_with_every_other_section_beside_its_name(): void
    {
        $this->actingAs($this->makeUser());
        foreach (AppAccountConsoleTest::accountRoutes() as [$path]) {
            $dom = $this->dom($this->get($path));
            $name = $this->one($dom, '//*[@data-subheader]//h1');
            $here = self::words($this->one($dom, '//nav[' . self::class('settings-rail-desktop') . ']//a[@aria-current="page"]'));
            self::assertSame('Account settings', self::words($this->one($dom, './span[@class="wide-label"]', $name)), $path);
            self::assertSame($here, self::phoneWords($dom, $name), $path);
            // What settings are for is said beside a computer's heading only.
            $this->one($dom, '//header[' . self::class('settings-head') . ']/p[@class="wide-only"]');
            $this->assertSettingsMenu($dom, $here);
        }
        // A step inside a section, and the page that is not about a setting, keep their own names.
        foreach (['/settings/account/email' => ['Change email address', 'Profile'], '/appeals' => ['Appeals', 'Appeals']] as $path => [$name, $here]) {
            $dom = $this->dom($this->get($path));
            self::assertSame($name, self::phoneWords($dom, $this->one($dom, '//*[@data-subheader]//h1')), $path);
            $this->assertSettingsMenu($dom, $here);
        }
    }

    /** The one chooser says where you are at a computer, and what it holds on a phone. */
    private function assertSettingsMenu(DOMXPath $dom, string $here): void
    {
        $menu = $this->one($dom, '//details[@data-settings-mobile-nav]');
        self::assertFalse($menu->hasAttribute('open'), $here);
        self::assertFalse($menu->hasAttribute('data-inbox-menu'), 'only a script makes it float');
        $summary = $this->one($dom, './summary', $menu);
        self::assertSame('Settings: ' . $here, self::words($this->one($dom, './span[@class="wide-label"]', $summary)));
        self::assertSame('All settings', self::phoneWords($dom, $summary));
        $this->one($dom, './span[@class="phone-label"]/*[' . self::class('icon-chevron-down') . ']', $summary);
        self::assertSame($here, self::words($this->one($dom, './nav[@data-menu-panel]//a[@aria-current="page"]', $menu)));
    }

    public function test_a_members_picture_is_a_photo_and_says_what_it_may_be(): void
    {
        $this->actingAs($this->makeUser(['username' => 'lena', 'display_name' => 'Lena Ott']));
        $dom = $this->dom($this->get('/settings/account'));
        $panel = $this->one($dom, '//section[@data-photo-panel]');
        self::assertFalse($panel->hasAttribute('data-photo'), 'only a script folds the plain file field away');
        self::assertSame(['Photo', 'About you'], array_map(self::words(...), iterator_to_array($dom->query('//div[@class="settings-pane"]//h2'), false)));
        self::assertSame('LO', self::words($this->one($dom, './/*[' . self::class('photo-none') . ' and ' . self::class('phone-only') . ']', $panel)));
        self::assertSame('Change photo', self::words($this->one($dom, './/label[input[@type="file" and @name="avatar"]]', $panel)));
        self::assertSame('PNG, JPG, GIF or WebP', self::words($this->one($dom, './/p[@data-photo-file and ' . self::class('phone-only') . ']', $panel)));
        self::assertSame(['Upload photo'], array_map(self::words(...), iterator_to_array($dom->query('.//button', $panel), false)), 'nothing to remove yet');
    }

    public function test_what_a_member_has_is_listed_with_what_changes_it_folded_under_its_row(): void
    {
        $member = $this->makeUser(['username' => 'lena']);
        $board = $this->makeBoard($this->makeCategory(), ['name' => 'Field notes', 'slug' => 'field-notes']);
        $this->actingAs($member);
        $this->post('/b/' . $board['id'] . '/subscribe', ['frequency' => 'daily', 'email' => '1']);
        $id = (int) $this->db->fetchValue('SELECT id FROM subscriptions WHERE user_id = ?', [(int) $member['id']]);

        $row = fn (DOMXPath $dom): DOMElement => $this->one($dom, '//li[' . self::class('account-subscription-row') . ']');
        $dom = $this->dom($this->get('/settings/notifications'));
        self::assertSame('#Field notes', self::words($this->one($dom, './/a[@href="/c/field-notes"]', $row($dom))));
        self::assertSame('Email only', self::words($this->one($dom, './/*[' . self::class('phone-only') . ']', $row($dom))), 'how it is delivered, without opening it');
        $fold = $this->one($dom, './details[' . self::class('phone-fold') . ']', $row($dom));
        self::assertFalse($fold->hasAttribute('open'));
        self::assertSame('Delivery for #Field notes: Daily', self::words($this->one($dom, './summary', $fold)));
        self::assertSame('Daily', self::phoneWords($dom, $this->one($dom, './summary', $fold)));
        self::assertSame(['frequency', 'in_app', 'email'], array_map(
            static fn (DOMElement $field): string => $field->getAttribute('name'),
            iterator_to_array($dom->query('./form[1]//select | ./form[1]//input[@type="checkbox"]', $fold), false),
        ));
        self::assertSame(
            ['Save subscription for #Field notes', 'Turn off notifications for #Field notes'],
            array_map(static fn (DOMElement $button): string => $button->getAttribute('aria-label'), iterator_to_array($dom->query('./form/button', $fold), false)),
        );

        // A choice that was turned down is open where it was made, with the reason over it.
        $dom = $this->dom($this->post('/settings/notifications/subscriptions/' . $id, ['frequency' => 'hourly', 'in_app' => '1']), 422);
        $fold = $this->one($dom, './details[' . self::class('phone-fold') . ']', $row($dom));
        self::assertTrue($fold->hasAttribute('open'));
        self::assertSame('Choose Instant, Daily, or Off.', self::words($this->one($dom, './p[@role="alert"]', $row($dom))));
    }

    public function test_the_settings_lists_say_when_in_two_lengths(): void
    {
        $member = $this->makeUser(['username' => 'lena']);
        $this->makeUser(['username' => 'sten', 'display_name' => 'Sten Aho']);
        $this->actingAs($member);
        $this->post('/u/sten/block');
        $this->db->run('UPDATE blocks SET created_at = ? WHERE user_id = ?', ['2026-01-05 09:30:00', (int) $member['id']]);
        (new \App\Repository\ServerDraftRepository($this->db))->save((int) $member['id'], 'thread-2', 0, 'Two nights', 'What we carried.', []);
        $this->db->run('UPDATE server_drafts SET updated_at = ? WHERE user_id = ?', ['2026-01-05 09:30:00', (int) $member['id']]);
        $this->db->run('UPDATE sessions SET last_seen_at = ? WHERE user_id = ?', ['2026-01-05 09:30:00', (int) $member['id']]);

        $full = human_datetime('2026-01-05 09:30:00');
        $short = post_short_datetime('2026-01-05 09:30:00');
        foreach ([
            '/settings/blocks' => ['//li[@class="account-ruled-row"]//span[@class="account-row-meta"]', '@sten · blocked ' . $full, '@sten · blocked ' . $short],
            '/drafts' => ['//li[@class="account-draft-row"]//span[@class="account-draft-meta"]', 'saved ' . $full . ' Revision 1', $short . ' Revision 1'],
        ] as $path => [$where, $computer, $phone]) {
            $dom = $this->dom($this->get($path));
            $line = $this->one($dom, $where);
            $time = $this->one($dom, './/time', $line);
            self::assertSame($full, $time->getAttribute('title'), $path);
            self::assertSame($phone, self::phoneWords($dom, $line), $path);
            $aloud = $time->getElementsByTagName('span');
            self::assertSame([$full, 'true'], [trim($aloud->item(0)->textContent), $aloud->item(1)->getAttribute('aria-hidden')], $path);
            self::assertSame($computer, self::wideWords($dom, $line), $path);
        }
        $dom = $this->dom($this->get('/settings/sessions'));
        $line = $this->one($dom, '//li[@class="account-ruled-row"]//span[@class="account-row-meta"]');
        self::assertStringStartsWith('IP ', self::words($line));
        self::assertStringNotContainsString('last active', self::phoneWords($dom, $line), 'a device and a time say that');
    }

    public function test_the_side_menu_has_subjects_then_boards_then_people_on_a_phone(): void
    {
        $board = $this->makeBoard($this->makeCategory('Community'), ['slug' => 'field-notes', 'name' => 'Field notes']);
        $reader = $this->makeUser(['username' => 'reader', 'display_name' => 'Rae Reader']);
        $readerId = (int) $reader['id'];
        $tags = new TagRepository($this->db);
        $tags->create('questions', 'Questions', null, $readerId, 'primary', 'blue', 1);
        (new FollowRepository($this->db))->followTarget($readerId, 'tag', $tags->create('keyboards', 'Keyboards', null, $readerId));
        $folders = new BoardFolderRepository($this->db);
        $folders->addBoard($folders->create($readerId, 'On the road'), (int) $board['id']);
        (new SavedFeedRepository($this->db))->create($readerId, 'Only the field', SavedFeedFilter::encode([(int) $board['id']]), false);
        $seen = fn (array $who, int $secondsAgo): mixed => $this->db->run('UPDATE users SET last_seen_at = ? WHERE id = ?', [gmdate('Y-m-d H:i:s', time() - $secondsAgo), (int) $who['id']]);
        $ada = $this->makeUser(['username' => 'ada', 'display_name' => 'Ada Moss']);
        $this->db->run('UPDATE users SET avatar_path = ? WHERE id = ?', ['/media/77', (int) $ada['id']]);
        $seen($ada, 30);
        $seen($this->makeUser(['username' => 'tam', 'display_name' => 'Tam Reed']), 9 * 60);
        $this->actingAs($reader);

        $links = function (DOMXPath $dom, string $hidden): array {
            $drawn = [];
            foreach ($dom->query('//*[@id="sidebar-nav"]//a[not(@data-nav-close)][not(ancestor::*[' . self::class($hidden) . '])]') as $link) {
                self::assertInstanceOf(DOMElement::class, $link);
                $drawn[] = [self::wordsWithout($dom, $link, ['monogram']), $link->getAttribute('href')];
            }
            return $drawn;
        };
        $dom = $this->dom($this->get('/discussions'));
        self::assertSame([
            ['Questions', '/tags/questions'], ['Keyboards', '/tags/keyboards'], ['All tags', '/tags'],
            ['Field notes', '/c/field-notes'], ['Only the field', $dom->evaluate('string(//*[@id="sidebar-nav"]//a[starts-with(@href, "/feeds/saved/")]/@href)')], ['Field notes', '/c/field-notes'],
            ['Connections', '/?pane=connections'], ['2 online', '/users-online'],
        ], $links($dom, 'wide-only'), 'the header right above a phone\'s menu already has Discussions and Boards');
        $computer = $links($dom, 'phone-only');
        self::assertSame(['Discussions', 'Boards', 'Tags', 'Connections', 'Questions', 'Keyboards'], array_slice(array_column($computer, 0), 0, 6), 'a computer keeps Explore first');
        self::assertSame([['Online', '/users-online'], ['See everyone online', '/users-online']], [$computer[array_search('Online', array_column($computer, 0), true)], $computer[array_key_last($computer)]]);

        // The pictures belong to whoever is here now, and add nothing to the line's words.
        $people = $this->one($dom, '//*[@id="sidebar-nav"]//a[@data-menu-link="online"]');
        $faces = $this->one($dom, './span[@data-presence-faces][@aria-hidden="true"]', $people);
        self::assertSame(['RR', '/media/77'], array_map(static fn (DOMElement $face): string => $face->nodeName === 'img' ? $face->getAttribute('src') : self::words($face), iterator_to_array($dom->query('./*', $faces), false)));
        self::assertSame('2 online', self::words($this->one($dom, './*[@data-presence-words]', $people)));

        // The menu names the forum only where the header has to cut the name (app.js).
        self::assertTrue($this->one($dom, '//*[@id="sidebar-nav"]/div[@class="nav-drawer-heading"]/span[@class="nav-drawer-name"]')->hasAttribute('hidden'));

        foreach (['/tags' => ['tags', []], '/' => ['connections', ['pane' => 'connections']], '/users-online' => ['online', []]] as $path => [$link, $query]) {
            $dom = $this->dom($this->get($path, $query));
            $current = iterator_to_array($dom->query('//*[@id="sidebar-nav"]//a[@aria-current="page"][not(ancestor::*[' . self::class('wide-only') . '])]'), false);
            self::assertSame([$link], array_map(static fn (DOMElement $at): string => $at->getAttribute('data-menu-link'), $current), $path);
            self::assertStringContainsString('is-active', $current[0]->getAttribute('class'), $path);
        }
    }

    public function test_the_side_menu_says_nothing_about_what_the_forum_or_the_reader_turned_off(): void
    {
        $this->makeBoard($this->makeCategory());
        $reader = $this->makeUser(['username' => 'reader', 'display_name' => 'Rae Reader']);
        $this->actingAs($reader);
        $menu = '//*[@id="sidebar-nav"]//a[@data-menu-link]';
        $kept = static fn (DOMXPath $dom): array => array_map(static fn (DOMElement $link): string => $link->getAttribute('data-menu-link'), iterator_to_array($dom->query($menu), false));

        // "Show avatars" off takes the pictures, never the count.
        $this->post('/settings/preferences', ['show_signatures' => '1', 'show_reactions' => '1']);
        $dom = $this->dom($this->get('/discussions'));
        self::assertSame(['tags', 'connections', 'online'], $kept($dom));
        self::assertSame(0, $dom->query('//*[@data-presence-faces]/*')->length);
        self::assertSame('1 online', self::words($this->one($dom, '//*[@data-presence-words]')));

        // Nobody else can see a member who keeps to themselves, so nobody is counted.
        $this->db->run('UPDATE users SET show_presence = 0 WHERE id = ?', [(int) $reader['id']]);
        self::assertSame('No one online', self::words($this->one($this->dom($this->get('/discussions')), '//*[@data-presence-words]')));

        $settings = new SettingRepository($this->db);
        $settings->set('features', ['tags' => false]);
        self::assertSame(['connections', 'online'], $kept($this->dom($this->get('/discussions'))));
        $settings->set('features', ['tags' => false, 'community' => false]);
        self::assertSame(['online'], $kept($this->dom($this->get('/discussions'))));
        $settings->set('features', ['tags' => false, 'community' => false, 'presence' => false]);
        $dom = $this->dom($this->get('/discussions'));
        self::assertSame([], $kept($dom));
        self::assertSame(0, $dom->query('//*[@id="sidebar-nav"]//*[' . self::class('phone-only') . ']')->length, 'no empty group and no line around it');
    }

    public function test_a_curators_empty_brief_opens_from_one_line(): void
    {
        $topic = $this->makeThread($this->makeBoard($this->makeCategory()), $this->makeUser(), 'No brief on this one');
        $this->actingAs($this->makeAdmin(['username' => 'phone_brief_admin']));
        $dom = $this->dom($this->get('/t/' . $topic['thread_id'] . '-' . $topic['slug']));
        $brief = $this->one($dom, '//details[' . self::class('living-brief-empty') . ']');
        self::assertFalse($brief->hasAttribute('open'));
        self::assertSame('No brief yet', self::words($this->one($dom, './summary', $brief)));
        $this->one($dom, './/p[' . self::class('living-brief-empty-copy') . ']', $brief);
        $this->one($dom, './/*[@id="living-brief-curator-' . $topic['thread_id'] . '"]', $brief);
    }

    /**
     * A phone's Boards page starts with its name and what the list is ordered
     * by. A member has read the introduction, so it comes after the boards; a
     * visitor has not.
     */
    public function test_the_boards_page_offers_its_order_beside_its_name_and_says_the_introduction_where_it_helps(): void
    {
        $this->makeBoard($this->makeCategory('Harbour'), ['slug' => 'tide-tables', 'name' => 'Tide tables']);
        $control = '//*[@data-directory-view-shell]//summary';

        $guest = $this->dom($this->get('/', ['sort' => 'active', 'peek' => '0']));
        $hero = $this->one($guest, '//header[@class="forum-directory__hero"]');
        self::assertSame('Viewing Active · no previews', self::words($this->one($guest, $control)));
        $this->one($guest, './h1/following-sibling::*[1][@data-directory-view-shell]', $hero);
        self::assertSame(0, $guest->query('//*[' . self::class('forum-directory__about') . ']')->length);

        $this->actingAs($this->makeUser());
        $member = $this->dom($this->get('/', ['sort' => 'category', 'peek' => '3']));
        self::assertSame('Viewing By category · 3 previews', self::words($this->one($member, $control)));
        $this->one($member, '//*[@data-subheader]//h1/parent::*/following-sibling::*[1][@data-directory-view-shell]');
        $about = $this->one($member, '//*[' . self::class('forum-directory__groups') . ']/following-sibling::*[' . self::class('forum-directory__about') . ']');
        self::assertSame(
            self::words($this->one($member, '//header[@class="forum-directory__hero"]')),
            self::words($about),
            'the same words, so whichever one is in sight says everything',
        );
        self::assertStringContainsString('Follow your topics in the inbox.', self::words($about));
        self::assertStringContainsString('1 board', self::words($about));
    }

    public function test_a_board_and_its_topics_say_in_a_few_characters_what_they_are_ranked_by(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'short-facts']);
        $author = $this->makeUser(['display_name' => 'Ada']);
        $topic = $this->makeThread($board, $author, 'Ranked in every way');
        $hour = gmdate('Y-m-d H:i:s', time() - 2 * 3600 - 60);
        $this->db->run('UPDATE threads SET created_at = ?, last_post_at = ? WHERE id = ?', [$hour, $hour, (int) $topic['thread_id']]);
        $this->db->run('UPDATE boards SET last_post_at = ? WHERE id = ?', [$hour, (int) $board['id']]);

        // [the order, the board's fact in short, the topic's in short, the topic's whole]
        foreach ([
            ['category', null, '2h', 'Ada · 2 hours ago'],
            ['active', '2h', '2h', 'Ada · 2 hours ago'],
            ['newest', '2h', '2h', 'Ada · opened 2 hours ago'],
            ['unanswered', null, '2h', 'Ada · opened 2 hours ago · no answer'],
            ['top', null, '0', 'Ada · 0 commends'],
        ] as [$order, $boardShort, $topicShort, $whole]) {
            $dom = $this->dom($this->get('/', ['sort' => $order, 'peek' => '3']));
            $facts = $this->one($dom, '//*[@data-directory-board="short-facts"]//span[@class="forum-directory__board-facts"]');
            $short = $dom->query('.//span[' . self::class('phone-label') . '][@aria-hidden="true"]', $facts);
            self::assertSame($boardShort === null ? [] : [$boardShort], array_map(self::words(...), iterator_to_array($short, false)), $order);
            self::assertStringEndsWith('1 topic · 1 post', self::words($facts), $order);

            $meta = $this->one($dom, '//*[@data-directory-topic]/span[last()]');
            self::assertSame($whole, self::words($this->one($dom, './span[@class="wide-word"]', $meta)), $order);
            self::assertSame($topicShort, self::words($this->one($dom, './span[' . self::class('phone-label') . '][@aria-hidden="true"]', $meta)), $order);
        }

        $this->db->run("UPDATE threads SET status = 'solved', status_changed_at = ? WHERE id = ?", [$hour, (int) $topic['thread_id']]);
        $dom = $this->dom($this->get('/', ['sort' => 'solved', 'peek' => '3']));
        $meta = $this->one($dom, '//*[@data-directory-topic]/span[last()]');
        self::assertSame('Ada · solved · 2 hours ago', self::words($this->one($dom, './span[@class="wide-word"]', $meta)));
        self::assertSame('2h', self::words($this->one($dom, './span[' . self::class('phone-label') . ']', $meta)));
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
