<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\App;
use App\Core\Config;
use App\Core\Response;
use App\Repository\BoardMemberRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadUserRepository;
use App\Repository\UserPreferenceRepository;
use DOMDocument;
use DOMXPath;
use Tests\Support\TestCase;

/** The Unread lens and the unread row cues on /discussions and /tags/{slug} (Release A). */
final class AppDiscussionLensTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        // Until an administrator exists, every request redirects to /setup.
        $this->makeAdmin();
        (new SettingRepository($this->db))->set('engagement_cutover_at', '2026-01-01 00:00:00');
    }

    private function dom(Response $response): DOMXPath
    {
        $this->assertStatus(200, $response);
        $doc = new DOMDocument();
        $doc->loadHTML($response->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        return new DOMXPath($doc);
    }

    public function test_member_rows_show_unread_cues_and_guests_and_engagement_off_see_none(): void
    {
        $author = $this->makeUser();
        $reader = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $new = $this->makeThread($board, $author, 'Never opened');
        $read = $this->makeThread($board, $author, 'Already read');
        (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], (int) $read['thread_id'], (int) $read['post_id']);
        $row = static fn (array $t): string => '//li[@data-discussion-id="' . $t['thread_id'] . '"]';
        $cues = '//li[contains(@class,"is-unread")] | //span[contains(@class,"unread-dot")] | //*[contains(@class,"chip-new")]'
            . ' | //a[@class="discussion-title"][contains(@href,"unread=1")] | //*[@aria-label="Read filter"]';
        self::assertSame(0, $this->dom($this->get('/discussions'))->query($cues)->length);

        $this->actingAs($reader);
        $dom = $this->dom($this->get('/discussions'));
        self::assertSame('discussion-row is-unread', $dom->evaluate('string(' . $row($new) . '/@class)'));
        self::assertSame('discussion-row', $dom->evaluate('string(' . $row($read) . '/@class)'));
        self::assertSame(1, $dom->query($row($new) . '/div[@class="discussion-subject"]/div[@class="discussion-headline"]/span[1][@class="unread-dot" and @role="img" and @aria-label="Unread"]')->length);
        self::assertSame('New topic', $dom->evaluate('string(' . $row($new) . '//span[@class="chip chip-new"])'));
        $jump = '/t/' . $new['thread_id'] . '-' . $new['slug'] . '?' . http_build_query(['unread' => 1, 'return' => '/discussions']);
        self::assertSame($jump, $dom->evaluate('string(' . $row($new) . '//a[@class="discussion-title"]/@href)'), 'the title opens a topic at what is new');
        self::assertSame('/t/' . $read['thread_id'] . '-' . $read['slug'] . '?' . http_build_query(['return' => '/discussions']),
            $dom->evaluate('string(' . $row($read) . '//a[@class="discussion-title"]/@href)'));
        self::assertSame(0, $dom->query($row($read) . '//*[contains(@class,"unread-dot") or contains(@class,"chip-new")]')->length);

        (new SettingRepository($this->db))->set('features', ['engagement' => false]);
        self::assertSame(0, $this->dom($this->get('/discussions'))->query($cues)->length);
    }

    public function test_read_filter_keeps_tags_and_sort_and_every_list_link_keeps_the_lens(): void
    {
        $items = $this->config->all();
        $items['pagination']['threads_per_page'] = 1;
        $this->app = new App(new Config($items), $this->db, $this->rateLimiter);
        $owner = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory());
        $tags = new TagRepository($this->db);
        $alpha = $tags->create('alpha', 'Alpha', null, (int) $owner['id']);
        $beta = $tags->create('beta', 'Beta', null, (int) $owner['id']);
        for ($i = 0; $i < 3; ++$i) {
            $tags->setForThread((int) $this->makeThread($board, $owner)['thread_id'], [$alpha, $beta], (int) $owner['id']);
        }
        $this->actingAs($this->makeUser());
        $filter = '//*[@aria-label="Read filter"]';
        $all = $this->dom($this->get('/tags/alpha', ['sort' => 'newest', 'page' => 2]));
        self::assertSame(['All', '/tags/alpha?sort=newest'], [
            trim($all->evaluate("string($filter/a[@aria-current='page'])")), $all->evaluate("string($filter/a[@aria-current='page']/@href)"),
        ]);
        self::assertSame('/tags/alpha?sort=newest&unread=1', $all->evaluate("string($filter/a[normalize-space(.)='Unread']/@href)"));
        $removeTag = 'string(//div[@data-menu-panel]/a[normalize-space(.)="Remove Alpha filter"]/@href)';
        self::assertSame('/discussions?sort=newest', $all->evaluate($removeTag), 'removing a tag starts on page one');
        $lens = $this->dom($this->get('/tags/alpha', ['sort' => 'newest', 'unread' => '1']));
        self::assertSame('Unread', trim($lens->evaluate("string($filter/a[@aria-current='page'])")));
        self::assertSame('/tags/alpha?sort=solved&unread=1', $lens->evaluate('string(//a[.="Solved"]/@href)'));
        self::assertSame('/discussions?tags=alpha,beta&sort=newest&unread=1', $lens->evaluate('string(//a[@data-related-tag="beta"]/@href)'));
        self::assertSame('/discussions?sort=newest&unread=1', $lens->evaluate($removeTag));
        self::assertSame('/discussions?sort=newest&unread=1', $this->dom($this->get('/discussions', ['tag' => 'alpha', 'sort' => 'newest', 'unread' => '1']))->evaluate('string(//a[@aria-label="Remove Alpha filter"]/@href)'));
        self::assertSame('/tags/alpha?sort=newest&unread=1&page=2', $lens->evaluate('string(//a[@rel="next"]/@href)'));
        self::assertSame(1, $lens->query('//form[@action="/discussions"]//input[@name="unread" and @value="1"]')->length);
        self::assertStringContainsString(rawurlencode('/tags/alpha?sort=newest&unread=1'), $lens->evaluate('string(//a[@class="discussion-title"]/@href)'));
        self::assertStringEndsWith('/tags/alpha', $lens->evaluate('string(//link[@rel="canonical"]/@href)'));
        self::assertStringEndsWith('/discussions?tag=alpha',
            $this->dom($this->get('/discussions', ['tag' => 'alpha', 'unread' => '1']))->evaluate('string(//link[@rel="canonical"]/@href)'));
    }

    public function test_other_unread_values_guests_and_engagement_off_render_the_all_lens(): void
    {
        $author = $this->makeUser();
        $reader = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $read = $this->makeThread($board, $author, 'Read topic');
        $this->makeThread($board, $author, 'Unread topic');
        (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], (int) $read['thread_id'], (int) $read['post_id']);
        $lensLinks = '//a[contains(@href,"unread=1")] | //link[contains(@href,"unread=1")]';
        $guest = $this->dom($this->get('/discussions', ['unread' => '1']));
        self::assertSame([2, 0], [$guest->query('//li[@data-discussion-id]')->length, $guest->query($lensLinks)->length]);
        $this->actingAs($reader);
        foreach (['0', 'yes', ['1']] as $value) {
            $dom = $this->dom($this->get('/discussions', ['unread' => $value]));
            self::assertSame(2, $dom->query('//li[@data-discussion-id]')->length);
            self::assertSame('All', trim($dom->evaluate('string(//*[@aria-label="Read filter"]/a[@aria-current="page"])')));
        }
        (new SettingRepository($this->db))->set('features', ['engagement' => false]);
        $off = $this->dom($this->get('/discussions', ['unread' => '1']));
        self::assertSame([2, 0], [$off->query('//li[@data-discussion-id]')->length, $off->query($lensLinks)->length]);
    }

    public function test_alias_redirects_keep_the_lens_for_members_only(): void
    {
        $tags = new TagRepository($this->db);
        $tags->insertAlias($tags->create('alpha', 'Alpha', null, (int) $this->makeAdmin()['id']), 'old-alpha');
        $this->assertRedirect($this->get('/tags/old-alpha', ['unread' => '1']), '/tags/alpha');
        $this->actingAs($this->makeUser());
        $member = $this->get('/tags/old-alpha', ['sort' => 'newest', 'unread' => '1']);
        $this->assertRedirect($member, '/tags/alpha?sort=newest&unread=1');
        self::assertStringContainsString('no-store', (string) $member->getHeader('Cache-Control'));
        $this->assertRedirect($this->get('/discussions', ['tags' => 'old-alpha', 'unread' => '1']), '/discussions?tag=alpha&unread=1');
    }

    public function test_rows_name_the_starter_mask_anonymous_openers_for_everyone_and_lock_private_boards(): void
    {
        $starter = $this->makeUser(['username' => 'row_starter', 'display_name' => 'Row Starter']);
        $member = $this->makeUser();
        $admin = $this->makeAdmin();
        $category = $this->makeCategory();
        $open = $this->makeBoard($category, ['allow_anonymous' => 1]);
        $private = $this->makeBoard($category, ['visibility' => 'private']);
        foreach ([$starter, $member] as $user) {
            (new BoardMemberRepository($this->db))->add((int) $private['id'], (int) $user['id'], (int) $admin['id']);
        }
        $named = $this->makeThread($open, $starter, 'Named starter');
        $masked = $this->posting()->createThread($this->userEntity($starter), [
            'board_id' => (int) $open['id'], 'title' => 'Masked starter', 'body' => 'Posted anonymously.', 'is_anonymous' => '1',
        ]);
        $secret = $this->makeThread($private, $starter, 'Members only');
        foreach ([$member, $starter, $admin] as $viewer) {
            $this->actingAs($viewer);
            $dom = $this->dom($this->get('/discussions'));
            $maskedRow = $dom->query('//li[@data-discussion-id="' . $masked['thread_id'] . '"]')->item(0);
            self::assertSame('by Anonymous', trim($dom->evaluate('string(.//span[@class="discussion-author"])', $maskedRow)));
            self::assertDoesNotMatchRegularExpression('/row_starter|Row Starter/', $dom->document->saveHTML($maskedRow));
            self::assertSame('by Row Starter', trim($dom->evaluate('string(//li[@data-discussion-id="' . $named['thread_id'] . '"]//span[@class="discussion-author"])')));
        }
        $this->actingAs($member);
        $dom = $this->dom($this->get('/discussions'));
        $lock = '//li[@data-discussion-id="' . $secret['thread_id'] . '"]//a[@class="discussion-board"]';
        self::assertSame([1, 'Private board '], [$dom->query($lock . '/svg')->length, $dom->evaluate("string($lock/span[@class='sr-only'])")]);
        self::assertSame(0, $dom->query('//li[@data-discussion-id="' . $named['thread_id'] . '"]//a[@class="discussion-board"]/span[@class="sr-only"]')->length);
        $this->logoutClient();
        self::assertSame(0, $this->dom($this->get('/discussions'))->query('//li[@data-discussion-id="' . $secret['thread_id'] . '"]')->length);
    }

    /**
     * A row says replies, time and state with marks (ADR 0072): the count is a
     * mark and a number, the time a short stamp, Pinned and Locked marks after
     * the title, and the words each replaces stay for a screen reader, once.
     */
    public function test_rows_say_replies_time_and_state_with_marks(): void
    {
        $author = $this->makeUser(['display_name' => 'Row Marker']);
        $board = $this->makeBoard($this->makeCategory());
        $this->makeBoard($this->makeCategory()); // two boards, so rows name theirs
        $topic = $this->makeThread($board, $author, 'Marked topic');
        $id = (int) $topic['thread_id'];
        $threads = $this->threads();
        $threads->setPinned($id, true);
        $threads->setLocked($id, true);
        $threads->setStatus($id, 'solved', (int) $author['id']);
        $this->db->run('UPDATE threads SET last_post_at = ? WHERE id = ?', [gmdate('Y-m-d H:i:s', time() - 150), $id]);

        $dom = $this->dom($this->get('/discussions'));
        $row = '//li[@data-discussion-id="' . $id . '"]';

        self::assertSame('0 replies', $dom->evaluate("normalize-space($row//span[@class='discussion-replies'])"));
        self::assertSame(1, $dom->query("$row//span[@class='discussion-replies']//*[local-name()='svg' and @class='icon icon-replies']")->length);
        self::assertSame('2m', $dom->evaluate("string($row//span[@class='discussion-activity']/time/span[@aria-hidden='true'])"));
        self::assertSame('2 minutes ago', $dom->evaluate("string($row//span[@class='discussion-activity']/time/span[@class='sr-only'])"));

        $headline = "$row/div[@class='discussion-subject']/div[@class='discussion-headline']";
        // The title and its marks are one item, as on a board and in the Inbox (ADR 0077).
        $marks = "$headline/span[@class='discussion-title-text']/a[@class='discussion-title']/following-sibling::span[@class='thread-marks']";
        self::assertSame(1, $dom->query("$marks/span[@class='thread-mark is-pinned' and @role='img' and @aria-label='Pinned']")->length);
        self::assertSame(1, $dom->query("$marks/span[@class='thread-mark is-locked' and @role='img' and @aria-label='Locked']")->length);
        self::assertSame(0, $dom->query("$row//*[contains(@class,'chip-pinned') or contains(@class,'chip-locked')]")->length);
        self::assertSame('Solved', $dom->evaluate("normalize-space($headline/span[@class='chip chip-solved'])"));
        self::assertSame(1, $dom->query("$headline/span[@class='chip chip-solved']/*[local-name()='svg' and @class='icon icon-solved']")->length);

        $meta = "$row/div[@class='discussion-subject']/div[@class='discussion-meta']";
        $who = "$meta/span[@class='row-who']";
        self::assertSame('by Row Marker', $dom->evaluate("string($who/span[@class='discussion-author'])"));
        self::assertSame('by ', $dom->evaluate("string($who/span[@class='discussion-author']/span[@class='sr-only'])"));
        self::assertSame(1, $dom->query("$who/a[@class='discussion-board']")->length);
        // With "by" out of sight, the board keeps the sign it wears in every other line of text.
        self::assertSame('#', $dom->evaluate("string($who/a[@class='discussion-board']/span[@class='hash'])"));
    }

    public function test_newest_sort_dates_rows_by_when_they_opened(): void
    {
        $topic = $this->makeThread($this->makeBoard($this->makeCategory()), $this->makeUser());
        $this->db->run("UPDATE threads SET created_at = '2026-03-01 10:00:00', last_post_at = '2026-04-01 12:00:00' WHERE id = ?", [$topic['thread_id']]);
        $row = '//li[@data-discussion-id="' . $topic['thread_id'] . '"]';
        $cell = $row . '//span[@class="discussion-activity"]';
        $active = $this->dom($this->get('/discussions'));
        self::assertSame([iso_datetime('2026-04-01 12:00:00'), 'Last activity', '0 replies'], [
            $active->evaluate("string($cell/time/@datetime)"), trim($active->evaluate("string($cell/span[@class='sr-only'])")),
            $active->evaluate("normalize-space($row//span[@class='discussion-replies'])"),
        ]);
        $newest = $this->dom($this->get('/discussions', ['sort' => 'newest']));
        self::assertSame([iso_datetime('2026-03-01 10:00:00'), 'Opened'], [
            $newest->evaluate("string($cell/time/@datetime)"), $newest->evaluate("string($cell/span[@class='discussion-activity-label'])"),
        ]);
    }

    public function test_tag_filter_groups_primary_tags_first_only_when_both_kinds_exist(): void
    {
        $actor = (int) $this->makeAdmin()['id'];
        $tags = new TagRepository($this->db);
        $tags->create('zeta', 'Zeta', null, $actor);
        $tags->create('alpha', 'Alpha', null, $actor);
        $second = $tags->create('second', 'Second subject', null, $actor, 'primary', 'teal', 2);
        $first = $tags->create('first', 'First subject', null, $actor, 'primary', 'blue', 1);
        $values = fn (DOMXPath $dom, string $path): array => array_map(static fn (\DOMAttr $a): string => $a->value, iterator_to_array($dom->query($path)));
        $grouped = $this->dom($this->get('/discussions'));
        self::assertSame('Filter by tag', $grouped->evaluate('string(//label[@for="discussion-tag"])'));
        self::assertSame('Any tag', $grouped->evaluate('string(//select[@id="discussion-tag"]/option[@value=""])'));
        self::assertSame('Browse all tags', $grouped->evaluate('string(//nav[@aria-labelledby="discussion-subjects"]//a[@href="/tags"])'));
        self::assertSame(['Primary tags', 'More tags'], $values($grouped, '//select[@id="discussion-tag"]/optgroup/@label'));
        self::assertSame(['first', 'second'], $values($grouped, '//select[@id="discussion-tag"]/optgroup[1]/option/@value'));
        self::assertSame(['alpha', 'zeta'], $values($grouped, '//select[@id="discussion-tag"]/optgroup[2]/option/@value'));
        foreach ([[$first, 'first', 'First subject'], [$second, 'second', 'Second subject']] as [$id, $slug, $name]) {
            $tags->update($id, $slug, $name, null, true, 'public', 'secondary');
        }
        $flat = $this->dom($this->get('/discussions'));
        self::assertSame(['', 'alpha', 'first', 'second', 'zeta'], $values($flat, '//select[@id="discussion-tag"]/option/@value'));
        self::assertSame(0, $flat->query('//select[@id="discussion-tag"]/optgroup')->length);
    }

    public function test_the_subject_menu_stays_in_the_unread_lens_and_lists_offer_row_density(): void
    {
        $member = $this->makeUser();
        (new TagRepository($this->db))->create('first', 'First subject', null, (int) $member['id'], 'primary', 'blue', 1);
        $this->actingAs($member);
        $shortcuts = '//nav[@aria-labelledby="discussion-subjects"]';
        $plain = $this->dom($this->get('/discussions'));
        self::assertSame(1, $plain->query($shortcuts)->length);
        self::assertSame(1, $this->dom($this->get('/discussions', ['unread' => '1']))->query($shortcuts)->length);
        self::assertSame(['Row size: Comfortable', '/settings/appearance'], [
            $plain->evaluate('normalize-space(//a[@class="menu-setting"])'), $plain->evaluate('string(//a[@class="menu-setting"]/@href)'),
        ]);
        (new UserPreferenceRepository($this->db))->merge((int) $member['id'], ['density' => 'compact']);
        self::assertSame('Row size: Compact', $this->dom($this->get('/tags/first'))->evaluate('normalize-space(//a[@class="menu-setting"])'));
    }
}
