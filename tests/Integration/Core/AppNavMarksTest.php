<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\BoardFolderRepository;
use App\Repository\BoardMemberRepository;
use App\Repository\FollowRepository;
use App\Repository\SavedFeedRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadUserRepository;
use DOMDocument;
use DOMElement;
use DOMXPath;
use Tests\Support\TestCase;

/**
 * ADR 0072, release 2 (navigation and menus): every item in the board rail and
 * its drawer, the New menu, the Inbox's menus and the profile tabs leads with
 * one mark beside its label, and a private or hidden board is told by a named
 * lock or eye-off instead of a word pill.
 */
final class AppNavMarksTest extends TestCase
{
    /** @var array<string, mixed> */
    private array $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = $this->makeAdmin(['username' => 'navmarks_admin']);
    }

    public function test_the_rail_draws_one_mark_before_each_label(): void
    {
        $member = $this->makeUser(['username' => 'navmarks_member']);
        $category = $this->makeCategory('Mark rooms');
        $public = $this->makeBoard($category, ['slug' => 'mark-public', 'name' => 'Mark public']);
        $private = $this->makeBoard($category, ['slug' => 'mark-private', 'name' => 'Mark private', 'visibility' => 'private']);
        $hidden = $this->makeBoard($category, ['slug' => 'mark-hidden', 'name' => 'Mark hidden', 'visibility' => 'hidden']);
        (new BoardMemberRepository($this->db))->add((int) $private['id'], (int) $member['id'], null);
        $folders = new BoardFolderRepository($this->db);
        $folder = $folders->create((int) $member['id'], 'Mark places');
        foreach ([$public, $private, $hidden] as $board) {
            $folders->addBoard($folder, (int) $board['id']);
        }
        $tagId = (new TagRepository($this->db))->create('mark-lore', 'Mark lore', null, (int) $this->admin['id']);
        (new FollowRepository($this->db))->followTarget((int) $member['id'], 'tag', $tagId);
        (new SavedFeedRepository($this->db))->create(
            (int) $member['id'],
            'Mark watch',
            json_encode(['board_ids' => [(int) $public['id']], 'sort' => 'latest'], JSON_THROW_ON_ERROR),
            false,
        );
        $this->actingAs($member);

        $page = $this->get('/');
        $this->assertStatus(200, $page);
        $dom = $this->dom($page->body());
        $rail = $dom->query('//nav[contains(concat(" ", normalize-space(@class), " "), " board-rail ")]')->item(0);
        self::assertInstanceOf(DOMElement::class, $rail);

        $rows = $dom->query('.//*[contains(concat(" ", normalize-space(@class), " "), " board-rail-item ")]', $rail);
        // The followed tag and All tags, the folder's three boards, the saved
        // feed, the two boards listed for this member, Connections and who is online.
        self::assertSame(10, $rows->length);
        foreach ($rows as $row) {
            self::assertInstanceOf(DOMElement::class, $row);
            $first = $row->firstElementChild;
            self::assertInstanceOf(DOMElement::class, $first, 'A rail row is empty: ' . trim($row->textContent));
            self::assertTrue(
                self::hasClass($first, 'label-mark') || self::hasClass($first, 'primary-tag-dot'),
                'A rail row does not lead with its mark: ' . trim($row->textContent),
            );
        }

        foreach (['tags' => 'tag', 'connections' => 'users'] as $link => $icon) {
            $first = $this->firstChild($dom, '//*[@data-menu-link="' . $link . '"]');
            self::assertSame('svg', $first->nodeName, $link);
            self::assertTrue(self::hasClass($first, 'icon-' . $icon), $link . ' draws ' . $icon);
        }

        $publicMarks = $dom->query('.//a[@href="/c/mark-public"]/*[1]', $rail);
        self::assertSame(2, $publicMarks->length, 'The folder and the category each list the public board.');
        foreach ($publicMarks as $mark) {
            self::assertInstanceOf(DOMElement::class, $mark);
            self::assertSame('svg', $mark->nodeName);
            self::assertTrue(self::hasClass($mark, 'icon-number-symbol'));
            self::assertTrue(self::hasClass($mark, 'label-mark'));
            self::assertSame('true', $mark->getAttribute('aria-hidden'));
        }

        foreach (['mark-private' => ['Private', 'lock', 2], 'mark-hidden' => ['Hidden', 'hidden', 1]] as $slug => [$word, $icon, $copies]) {
            $marks = $dom->query('.//a[@href="/c/' . $slug . '"]/*[1]', $rail);
            self::assertSame($copies, $marks->length, $slug);
            foreach ($marks as $mark) {
                self::assertInstanceOf(DOMElement::class, $mark);
                self::assertSame('span', $mark->nodeName, $slug);
                self::assertTrue(self::hasClass($mark, 'label-mark'), $slug);
                self::assertSame('img', $mark->getAttribute('role'), $slug);
                self::assertSame($word, $mark->getAttribute('aria-label'), $slug);
                self::assertSame($word, $mark->getAttribute('title'), $slug);
                self::assertSame(1, $dom->query('./*[local-name()="svg"][contains(@class, "icon-' . $icon . '")][@aria-hidden="true"]', $mark)->length, $slug);
            }
        }

        $feed = $this->firstChild($dom, '//nav[contains(@class, "board-rail")]//a[starts-with(@href, "/feeds/saved/")]');
        self::assertTrue(self::hasClass($feed, 'icon-saved-feed'));
        self::assertTrue(self::hasClass($feed, 'label-mark'));
        $tag = $this->firstChild($dom, '//nav[contains(@class, "board-rail")]//a[@href="/tags/mark-lore"]');
        self::assertTrue(self::hasClass($tag, 'icon-tag'));
        self::assertTrue(self::hasClass($tag, 'label-mark'));

        self::assertStringNotContainsString('board-rail-tag', $page->body());
    }

    public function test_the_compose_picker_marks_boards_like_the_rail(): void
    {
        $member = $this->makeUser(['username' => 'navmarks_writer']);
        $category = $this->makeCategory('Pick rooms');
        $this->makeBoard($category, ['slug' => 'pick-public', 'name' => 'Pick public']);
        $wardens = $this->makeBoard($category, [
            'slug' => 'pick-wardens',
            'name' => 'Pick wardens',
            'visibility' => 'private',
            'post_min_role' => 'admin',
        ]);
        (new BoardMemberRepository($this->db))->add((int) $wardens['id'], (int) $member['id'], null);
        $this->actingAs($member);

        $page = $this->get('/compose', ['board' => 'pick-public']);
        $this->assertStatus(200, $page);
        $dom = $this->dom($page->body());

        $pick = $this->firstChild($dom, '//button[@data-compose-board-picker="pick-public"]');
        self::assertSame('svg', $pick->nodeName);
        self::assertTrue(self::hasClass($pick, 'icon-number-symbol'));
        self::assertTrue(self::hasClass($pick, 'label-mark'));

        $locked = $dom->query('//*[@data-compose-board-disabled="pick-wardens"]')->item(0);
        self::assertInstanceOf(DOMElement::class, $locked);
        self::assertSame('Only administrators can open a topic here.', $locked->getAttribute('title'));
        self::assertNotSame('button', $locked->nodeName, 'A board you cannot post to is not a control.');
        $lead = $locked->firstElementChild;
        self::assertInstanceOf(DOMElement::class, $lead);
        self::assertSame('span', $lead->nodeName);
        self::assertTrue(self::hasClass($lead, 'label-mark'));
        self::assertSame('img', $lead->getAttribute('role'));
        self::assertSame('Private', $lead->getAttribute('aria-label'));
        $trail = $locked->lastElementChild;
        self::assertInstanceOf(DOMElement::class, $trail);
        self::assertTrue(self::hasClass($trail, 'board-rail-lock'));
        self::assertFalse(self::hasClass($trail, 'label-mark'));
    }

    public function test_the_new_menu_marks_each_item(): void
    {
        $this->makeBoard($this->makeCategory('New rooms'), ['slug' => 'new-room']);
        $this->actingAs($this->makeUser(['username' => 'navmarks_creator']));

        $dom = $this->dom($this->get('/')->body());
        $panels = $dom->query('//*[contains(concat(" ", normalize-space(@class), " "), " create-menu-panel ")]');
        self::assertGreaterThan(0, $panels->length);
        foreach ($panels as $panel) {
            $links = $dom->query('./a', $panel);
            self::assertSame(2, $links->length);
            foreach ([['new-topic', 'New topic'], ['new-message', 'New message']] as $index => [$icon, $label]) {
                $link = $links->item($index);
                self::assertInstanceOf(DOMElement::class, $link);
                $mark = $link->firstElementChild;
                self::assertInstanceOf(DOMElement::class, $mark, $label);
                self::assertSame('svg', $mark->nodeName, $label);
                self::assertTrue(self::hasClass($mark, 'icon-' . $icon), $label);
                self::assertTrue(self::hasClass($mark, 'label-mark'), $label);
                self::assertSame('true', $mark->getAttribute('aria-hidden'), $label);
                self::assertSame($label, trim($link->textContent));
            }
        }
    }

    public function test_every_inbox_view_choice_carries_its_mark(): void
    {
        $member = $this->makeUser(['username' => 'navmarks_reader']);
        $board = $this->makeBoard($this->makeCategory('View rooms'), ['slug' => 'view-room']);
        $this->makeThread($board, $member, 'A topic to sort');
        $this->actingAs($member);

        $page = $this->get('/inbox');
        $this->assertStatus(200, $page);
        $dom = $this->dom($page->body());
        $choices = $dom->query('//nav[contains(@class, "inbox-view-bar")]//*[contains(concat(" ", normalize-space(@class), " "), " inbox-menu-panel ")]/a');
        self::assertGreaterThan(0, $choices->length);

        $scopes = 0;
        $sorts = 0;
        foreach ($choices as $choice) {
            self::assertInstanceOf(DOMElement::class, $choice);
            parse_str((string) parse_url($choice->getAttribute('href'), PHP_URL_QUERY), $query);
            if ($dom->query('./span[contains(@class, "inbox-choice-state")]', $choice)->length === 0) {
                $sorts++;
                self::assertSame(0, $dom->query('.//*[contains(@class, "label-mark")]', $choice)->length, 'A sort choice stays a word.');
                continue;
            }
            $scopes++;
            $scope = (string) $query['scope'];
            $labels = $dom->query('./span[@class="inbox-choice-label"]', $choice);
            self::assertSame(1, $labels->length, $scope);
            $label = $labels->item(0);
            self::assertInstanceOf(DOMElement::class, $label);
            $mark = $label->firstElementChild;
            self::assertInstanceOf(DOMElement::class, $mark, $scope);
            self::assertSame('svg', $mark->nodeName, $scope);
            self::assertTrue(self::hasClass($mark, 'label-mark'), $scope);
            self::assertTrue(self::hasClass($mark, 'icon-' . \App\Support\InboxView::ICONS[$scope]), $scope);
            self::assertSame(\App\Support\InboxView::LABELS[$scope], trim($label->textContent), $scope);
            if ($scope === 'for_you') {
                self::assertSame('page', $choice->getAttribute('aria-current'));
                self::assertSame(1, $dom->query('./span[contains(@class, "inbox-choice-state")]/*[local-name()="svg"][contains(@class, "icon-check")]', $choice)->length);
                self::assertSame(1, $dom->query('./span[contains(@class, "inbox-choice-state")]/span[@data-inbox-scope-count="for_you"]', $choice)->length);
            }
        }
        self::assertSame(2 * count(\App\Support\InboxView::SCOPES), $scopes, 'The scope menu and the compact menu each list every view.');
        self::assertSame(2 * count(\App\Support\InboxView::ORDERS), $sorts, 'The sort menu and the compact menu each list every order.');
    }

    public function test_the_row_menu_marks_its_actions_and_its_read_state(): void
    {
        $member = $this->makeUser(['username' => 'navmarks_triager']);
        $board = $this->makeBoard($this->makeCategory('Triage rooms'), ['slug' => 'triage-room']);
        $unread = $this->makeThread($board, $member, 'An unread topic');
        $read = $this->makeThread($board, $member, 'A read topic');
        (new SettingRepository($this->db))->set('engagement_cutover_at', '2000-01-01 00:00:00');
        $states = new ThreadUserRepository($this->db);
        $states->markUnread((int) $member['id'], (int) $unread['thread_id']);
        $states->markRead((int) $member['id'], (int) $read['thread_id'], (int) $read['post_id']);
        $this->actingAs($member);

        $page = $this->get('/inbox', ['scope' => 'mine']);
        $this->assertStatus(200, $page);
        $dom = $this->dom($page->body());
        foreach ([[$unread, 'read', 'mark-read', 'unread', 'unread', 'Mark read'], [$read, 'unread', 'unread', 'read', 'mark-read', 'Mark unread']] as [$thread, $shownState, $shownIcon, $hiddenState, $hiddenIcon, $label]) {
            $id = (int) $thread['thread_id'];
            $button = $dom->query('//li[@data-thread-id="' . $id . '"]//form[@data-inbox-action="read"]/button')->item(0);
            self::assertInstanceOf(DOMElement::class, $button, $label);
            $shown = $dom->query('./span[@data-read-mark="' . $shownState . '"]', $button)->item(0);
            $other = $dom->query('./span[@data-read-mark="' . $hiddenState . '"]', $button)->item(0);
            self::assertInstanceOf(DOMElement::class, $shown, $label);
            self::assertInstanceOf(DOMElement::class, $other, $label);
            self::assertTrue(self::hasClass($shown, 'label-mark'), $label);
            self::assertFalse($shown->hasAttribute('hidden'), $label . ' shows its own mark.');
            self::assertTrue($other->hasAttribute('hidden'), $label . ' hides the other state\'s mark.');
            self::assertSame(1, $dom->query('./*[local-name()="svg"][contains(@class, "icon-' . $shownIcon . '")]', $shown)->length, $label);
            self::assertSame(1, $dom->query('./*[local-name()="svg"][contains(@class, "icon-' . $hiddenIcon . '")]', $other)->length, $label);
            self::assertSame($label, trim($dom->query('./span[@data-read-label]', $button)->item(0)?->textContent ?? ''));
            self::assertSame($label, trim($button->textContent));

            $snooze = $this->firstChild($dom, '//li[@data-thread-id="' . $id . '"]//form[@data-inbox-snooze="tomorrow"]/button');
            self::assertTrue(self::hasClass($snooze, 'icon-snooze'));
            self::assertTrue(self::hasClass($snooze, 'label-mark'));
            $switch = $this->firstChild($dom, '//li[@data-thread-id="' . $id . '"]//form[@data-inbox-visibility]/button[@role="switch"]');
            self::assertTrue(self::hasClass($switch, 'icon-eye'));
            self::assertTrue(self::hasClass($switch, 'label-mark'));
        }

        // Topic tools draws the same switch with the same mark (release 3).
        $topic = $this->get('/t/' . (int) $read['thread_id'] . '-' . $read['slug']);
        $this->assertStatus(200, $topic);
        $tools = $this->dom($topic->body());
        self::assertSame(1, $tools->query('//form[@data-inbox-visibility]')->length);
        self::assertSame(1, $tools->query('//form[@data-inbox-visibility]/button[@role="switch"]/*[local-name()="svg"][contains(@class, "label-mark")][contains(@class, "icon-eye")]')->length);
    }

    public function test_the_actions_and_more_menus_mark_their_actions(): void
    {
        $member = $this->makeUser(['username' => 'navmarks_sweeper']);
        $board = $this->makeBoard($this->makeCategory('Sweep rooms'), ['slug' => 'sweep-room']);
        $this->makeThread($board, $member, 'A topic to sweep');
        $parked = $this->makeThread($board, $member, 'A parked topic');
        (new ThreadUserRepository($this->db))->setSnooze((int) $member['id'], (int) $parked['thread_id'], null, true);
        $this->actingAs($member);

        $marks = [];
        foreach (['mine', 'snoozed'] as $scope) {
            $page = $this->get('/inbox', ['scope' => $scope]);
            $this->assertStatus(200, $page);
            $dom = $this->dom($page->body());
            $buttons = $dom->query('//details[@data-inbox-bulk-menu]/div[contains(@class, "inbox-menu-panel")]/button');
            self::assertSame(4, $buttons->length, $scope);
            foreach ($buttons as $button) {
                self::assertInstanceOf(DOMElement::class, $button);
                $mark = $button->firstElementChild;
                self::assertInstanceOf(DOMElement::class, $mark, $button->getAttribute('value'));
                self::assertTrue(self::hasClass($mark, 'label-mark'), $button->getAttribute('value'));
                $marks[$button->getAttribute('value')] = preg_replace('/^icon-/', '', (string) array_values(array_filter(
                    preg_split('/\s+/', $mark->getAttribute('class')) ?: [],
                    static fn (string $class): bool => str_starts_with($class, 'icon-'),
                ))[0]);
                if ($button->getAttribute('value') === 'hide') {
                    self::assertSame('Until you restore them', trim($dom->query('./span[contains(@class, "inbox-menu-note")]', $button)->item(0)?->textContent ?? ''));
                }
            }

            $pageRead = $this->firstChild($dom, '//details[contains(@class, "inbox-actions")]//form[contains(@class, "inbox-mark-all")]/button');
            self::assertTrue(self::hasClass($pageRead, 'icon-mark-read'), $scope);
            self::assertTrue(self::hasClass($pageRead, 'label-mark'), $scope);
            foreach (['//details[contains(@class, "inbox-help")]/summary', '//button[@data-inbox-help-open]'] as $help) {
                $info = $this->firstChild($dom, $help);
                self::assertTrue(self::hasClass($info, 'icon-info'), $help);
                self::assertTrue(self::hasClass($info, 'label-mark'), $help);
            }
        }
        ksort($marks);
        self::assertSame(['hide' => 'hidden', 'restore' => 'eye', 'snooze' => 'snooze', 'star' => 'commend-star', 'unread' => 'unread'], $marks);
    }

    public function test_profile_tabs_lead_with_their_marks(): void
    {
        $member = $this->makeUser(['username' => 'navmarks_profile']);
        $this->actingAs($member);
        $tabs = [['user', 'Overview'], ['discussions', 'Topics'], ['comment', 'Posts'], ['commend-star', 'Commends'], ['users', 'Connections']];

        foreach ([true => 5, false => 3] as $community => $count) {
            (new SettingRepository($this->db))->set('features', ['community' => (bool) $community]);
            $page = $this->get('/u/navmarks_profile');
            $this->assertStatus(200, $page);
            $dom = $this->dom($page->body());
            $links = $dom->query('//nav[@aria-label="Profile activity"]/a[contains(@class, "profile-tab")]');
            self::assertSame($count, $links->length);
            foreach ($links as $index => $link) {
                self::assertInstanceOf(DOMElement::class, $link);
                [$icon, $label] = $tabs[$index];
                $mark = $link->firstElementChild;
                self::assertInstanceOf(DOMElement::class, $mark, $label);
                self::assertSame('svg', $mark->nodeName, $label);
                self::assertTrue(self::hasClass($mark, 'icon-' . $icon), $label);
                self::assertTrue(self::hasClass($mark, 'label-mark'), $label);
                self::assertSame($label, trim($link->textContent));
            }
        }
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

    private static function hasClass(DOMElement $element, string $class): bool
    {
        return in_array($class, preg_split('/\s+/', trim($element->getAttribute('class'))) ?: [], true);
    }
}
