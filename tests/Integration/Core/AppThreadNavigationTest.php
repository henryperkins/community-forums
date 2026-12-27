<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Response;
use App\Repository\BoardModeratorRepository;
use App\Repository\PostRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadUserRepository;
use App\Repository\UserPreferenceRepository;
use DOMDocument;
use DOMXPath;
use Tests\Support\TestCase;

/**
 * Thread-view audit Stage 3: finding your place in a topic, hearing what an
 * action did, and a locked topic that explains itself.
 */
final class AppThreadNavigationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        // Until an administrator exists, every request redirects to /setup.
        $this->makeAdmin();
    }

    public function test_a_long_topic_has_a_windowed_pager_that_says_which_page_is_open(): void
    {
        $topic = $this->topicWithReplies(45);

        $dom = $this->dom($this->get($topic['url'], ['page' => 2]));
        $pager = '//nav[@aria-label="Topic pages"]';
        self::assertSame(1, $dom->query($pager)->length);
        self::assertSame('Page 2 of 3', $this->text($dom, $pager . '/span[@class="pagination-count"]'));
        self::assertSame($topic['url'] . '?page=1', $dom->evaluate('string(' . $pager . '//a[@rel="prev"]/@href)'));
        self::assertSame($topic['url'] . '?page=3', $dom->evaluate('string(' . $pager . '//a[@rel="next"]/@href)'));
        self::assertSame('Previous page', $this->text($dom, $pager . '//a[@rel="prev"]'));
        self::assertSame('Next page', $this->text($dom, $pager . '//a[@rel="next"]'));
        self::assertSame('Page 2', $this->text($dom, $pager . '//*[@aria-current="page"]'));
        self::assertSame(0, $dom->query($pager . '//a[normalize-space()="Page 2"]')->length);
        self::assertSame(['Page 1', 'Page 3'], $this->texts($dom, $pager . '//a[not(@rel)]'));
        self::assertSame(0, $dom->query('//nav[@aria-label="Pagination"]')->length);

        // A reader who chose ten posts a page has five: from page 1 the wide
        // strip reads 1 2 … 5 and a phone's 1 … 5.
        $reader = $this->makeUser();
        (new UserPreferenceRepository($this->db))->merge((int) $reader['id'], ['posts_per_page' => 10]);
        $this->actingAs($reader);
        $dom = $this->dom($this->get($topic['url']));
        self::assertSame('Page 1 of 5', $this->text($dom, $pager . '/span[@class="pagination-count"]'));
        self::assertSame(['Page 2'], $this->texts($dom, $pager . '//a[contains(concat(" ", @class, " "), " is-wide-only ")]'));
        self::assertSame(1, $dom->query($pager . '//span[@class="page-gap" and @aria-hidden="true"]')->length);
        self::assertSame(0, $dom->query($pager . '//a[@rel="prev"]')->length);
    }

    public function test_the_head_says_where_the_reader_is_and_jumps_to_the_first_unread_reply(): void
    {
        $topic = $this->topicWithReplies(45);
        $reader = $this->makeUser();
        // Read up to reply 25, the sixth post of page 2: reply 26 is the first unread.
        (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], $topic['thread_id'], $topic['replies'][24]);
        $this->actingAs($reader);
        $origin = ['from_board' => $topic['board_id'], 'board_page' => 1];

        $first = $this->dom($this->get($topic['url'], $origin));
        self::assertSame('Page 1 of 3', $this->text($first, '//header//p[@class="thread-position"]/span'));
        self::assertSame(
            $topic['url'] . '?unread=1&from_board=' . $topic['board_id'] . '&board_page=1',
            $first->evaluate('string(//header//p[@class="thread-position"]/a[@class="thread-position-jump"]/@href)'),
        );
        self::assertSame('Jump to first unread', $this->text($first, '//a[@class="thread-position-jump"]'));

        $jump = $this->get($topic['url'], ['unread' => 1]);
        $this->assertRedirect($jump, $topic['url'] . '?page=2#first-unread');

        $second = $this->dom($this->get($topic['url'], ['page' => 2]));
        self::assertSame('Page 2 of 3', $this->text($second, '//header//p[@class="thread-position"]/span'));
        self::assertSame('#first-unread', $second->evaluate('string(//a[@class="thread-position-jump"]/@href)'));
        self::assertSame(1, $second->query('//*[@id="first-unread"]')->length);
    }

    public function test_a_read_topic_says_its_page_only_past_page_one_and_a_short_topic_has_no_pager(): void
    {
        $topic = $this->topicWithReplies(45);
        $reader = $this->makeUser();
        (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], $topic['thread_id'], $topic['replies'][44]);
        $this->actingAs($reader);

        $first = $this->dom($this->get($topic['url']));
        self::assertSame(0, $first->query('//p[@class="thread-position"]')->length);
        $last = $this->dom($this->get($topic['url'], ['page' => 3]));
        self::assertSame('Page 3 of 3', $this->text($last, '//header//p[@class="thread-position"]/span'));
        self::assertSame(0, $last->query('//a[@class="thread-position-jump"]')->length);
        self::assertSame(0, $last->query('//nav[@aria-label="Topic pages"]//a[@rel="next"]')->length);

        $short = $this->topicWithReplies(2);
        $dom = $this->dom($this->get($short['url']));
        self::assertSame(0, $dom->query('//nav[contains(@class, "pagination")]')->length);
        self::assertSame(0, $dom->query('//p[@class="thread-position"]')->length);
    }

    public function test_each_post_is_headed_by_its_kind_author_and_time_after_the_title(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['allow_anonymous' => 1]);
        $author = $this->makeUser(['display_name' => 'Opal Opener']);
        $replier = $this->makeUser(['display_name' => 'Rhea Replier']);
        $thread = $this->posting()->createThread($this->userEntity($author), [
            'board_id' => (int) $board['id'], 'title' => 'Headings for every post', 'body' => 'Opening words.',
        ]);
        $reply = $this->posting()->reply($this->userEntity($replier), (int) $thread['thread_id'], ['body' => 'A named reply.']);
        $masked = $this->posting()->reply($this->userEntity($replier), (int) $thread['thread_id'], ['body' => 'A masked reply.', 'is_anonymous' => '1']);
        $op = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [(int) $thread['thread_id']]);
        // This year's date, so the stamp needs no year.
        $this->db->run('UPDATE posts SET created_at = ? WHERE id IN (?, ?, ?)', [gmdate('Y') . '-03-04 09:05:00', $op, $reply, $masked]);
        $this->actingAs($replier);

        $dom = $this->dom($this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']));
        $headings = $dom->query('//h1 | //h2 | //h3 | //h4 | //h5 | //h6');
        self::assertGreaterThan(0, $headings->length);
        self::assertSame('h1', $headings->item(0)->nodeName);
        self::assertSame('Headings for every post', trim($headings->item(0)->textContent));

        foreach ([[$op, 'Opening post by Opal Opener, Mar 4 at 09:05'], [$reply, 'Reply by Rhea Replier, Mar 4 at 09:05'], [$masked, 'Reply by Anonymous, Mar 4 at 09:05']] as [$postId, $label]) {
            $heading = '//article[@id="p' . $postId . '"]/h2[@id="post-heading-' . $postId . '"]';
            self::assertSame($label, $this->text($dom, $heading));
            self::assertSame('sr-only post-heading', $dom->evaluate('string(' . $heading . '/@class)'));
            self::assertSame('post-heading-' . $postId, $dom->evaluate('string(//article[@id="p' . $postId . '"]/@aria-labelledby)'));
        }
        self::assertStringNotContainsString('Rhea Replier', $this->text($dom, '//article[@id="p' . $masked . '"]/h2'));
        // The side list comes before the topic and has no heading of its own, so the title leads the outline.
        self::assertSame(0, $dom->query('//nav[@id="sidebar-nav"]//*[self::h1 or self::h2 or self::h3 or self::h4 or self::h5 or self::h6]')->length);
    }

    public function test_skip_to_reply_leads_to_the_reply_box_only_when_the_reader_can_reply(): void
    {
        $topic = $this->topicWithReplies(1);
        $skip = '//a[@class="skip-link" and @data-skip-to-reply]';
        $member = $this->makeUser();
        $this->actingAs($member);

        $dom = $this->dom($this->get($topic['url']));
        self::assertSame('Skip to reply', $this->text($dom, $skip));
        self::assertSame('#composer-body-reply-thread-' . $topic['thread_id'], $dom->evaluate('string(' . $skip . '/@href)'));
        self::assertSame(1, $dom->query('//textarea[@id="composer-body-reply-thread-' . $topic['thread_id'] . '"]')->length);
        $links = $dom->query('//body/a[@class="skip-link"]');
        self::assertSame(['Skip to content', 'Skip to reply'], [trim($links->item(0)->textContent), trim($links->item(1)?->textContent ?? '')]);

        $this->db->run('UPDATE threads SET is_locked = 1 WHERE id = ?', [$topic['thread_id']]);
        self::assertSame(0, $this->dom($this->get($topic['url']))->query($skip)->length);

        $this->logoutClient();
        $this->db->run('UPDATE threads SET is_locked = 0 WHERE id = ?', [$topic['thread_id']]);
        self::assertSame(0, $this->dom($this->get($topic['url']))->query($skip)->length);
    }

    public function test_a_reaction_without_javascript_says_it_was_added_and_removed_beside_the_post(): void
    {
        $topic = $this->topicWithReplies(2);
        $post = $topic['replies'][1];
        $this->actingAs($this->makeUser());

        $added = $this->post('/posts/' . $post . '/react', ['emoji' => '👍']);
        $this->assertRedirect($added, $topic['url'] . '#p' . $post);
        self::assertSame('Reaction added.', $this->feedbackIn($this->follow($added), $post));

        $removed = $this->post('/posts/' . $post . '/react', ['emoji' => '👍']);
        self::assertSame('Reaction removed.', $this->feedbackIn($this->follow($removed), $post));
        // Said once: the next visit is quiet.
        self::assertSame(0, $this->dom($this->get($topic['url']))->query('//*[@id="post-feedback-' . $post . '"]')->length);
    }

    public function test_a_saved_edit_and_a_posted_reply_say_so_beside_the_post(): void
    {
        $topic = $this->topicWithReplies(1);
        $member = $this->makeUser();
        $this->actingAs($member);

        $sent = $this->post('/t/' . $topic['thread_id'] . '/reply', ['body' => 'My first reply.', 'idempotency_key' => 'nav-reply-1']);
        $reply = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND user_id = ?', [$topic['thread_id'], (int) $member['id']]);
        $this->assertRedirect($sent, $topic['url'] . '#p' . $reply);
        self::assertSame('Reply posted.', $this->feedbackIn($this->follow($sent), $reply));

        $saved = $this->post('/posts/' . $reply . '/edit', ['body' => 'My first reply, corrected.', 'edit_base' => $this->editBase($reply), 'idempotency_key' => 'nav-edit-1']);
        $this->assertRedirect($saved, $topic['url'] . '#p' . $reply);
        self::assertSame('Changes saved.', $this->feedbackIn($this->follow($saved), $reply));
    }

    public function test_a_held_reply_keeps_its_moderation_notice(): void
    {
        $board = $this->makeBoard($this->makeCategory());
        $author = $this->makeUser();
        $thread = $this->makeThread($board, $author, 'Held for review');
        $this->db->run('UPDATE boards SET require_approval = 1 WHERE id = ?', [(int) $board['id']]);
        $member = $this->makeUser();
        $this->actingAs($member);

        $sent = $this->post('/t/' . $thread['thread_id'] . '/reply', ['body' => 'Waiting for a moderator.', 'idempotency_key' => 'nav-held-1']);
        $page = $this->follow($sent);
        $this->assertSeeText($page, 'Your reply was submitted and is awaiting moderator approval.');
        $this->assertDontSeeText($page, 'Reply posted.');
    }

    public function test_the_tags_follow_the_opening_post_and_lead_a_later_page(): void
    {
        // 26 posts: page 1 holds the opening post, page 2 the last six replies.
        $topic = $this->topicWithReplies(25);
        $curator = $this->makeAdmin();
        $tags = new TagRepository($this->db);
        $tags->setForThread($topic['thread_id'], [
            $tags->create('switches', 'Switches', null, (int) $curator['id'], 'primary', 'blue', 1),
            $tags->create('ergonomics', 'Ergonomics', null, (int) $curator['id'], 'secondary', 'teal', 0),
        ], (int) $curator['id']);
        $row = 'contains(concat(" ", normalize-space(@class), " "), " thread-study-tags ")';

        foreach ([null, $this->makeUser()] as $viewer) {
            if ($viewer !== null) {
                $this->actingAs($viewer);
            }
            $dom = $this->dom($this->get($topic['url']));
            // Straight after the opening post on a phone, where the head has no
            // line to spare before the topic's words (ADR 0077); a computer has
            // the room and draws them with the topic's facts (ADR 0078).
            self::assertSame(2, $dom->query('//*[' . $row . ']')->length);
            self::assertSame(['Switches', 'Ergonomics'], $this->texts($dom, '//header//*[' . $row . '][contains(@class, "wide-only")]/a'));
            self::assertSame(['Switches', 'Ergonomics'], $this->texts($dom, '//article[@id="p' . $topic['op'] . '"]/following-sibling::*[1][' . $row . '][contains(@class, "phone-only")]/a'));
            self::assertSame('/tags/switches', $dom->evaluate('string(//*[' . $row . ']/a[1]/@href)'));

            // A later page has no opening post: a phone's row leads its stream.
            $dom = $this->dom($this->get($topic['url'], ['page' => 2]));
            self::assertSame(1, $dom->query('//header//*[' . $row . '][contains(@class, "wide-only")]')->length);
            self::assertSame('p' . $topic['replies'][19], $dom->evaluate('string((//*[' . $row . '][contains(@class, "phone-only")])[1]/following::article[1]/@id)'));
        }
    }

    public function test_mark_unread_from_a_reply_returns_to_the_board_with_the_first_unread_there(): void
    {
        $topic = $this->topicWithReplies(45);
        $reader = $this->makeUser();
        $threadUsers = new ThreadUserRepository($this->db);
        $threadUsers->markRead((int) $reader['id'], $topic['thread_id'], $topic['replies'][44]);
        $this->actingAs($reader);

        // Reply 23 is on page 2. The ⋯ menu offers the action after Copy link,
        // and it returns to the board row the reader came from: staying on the
        // topic would read it again.
        $reply = $topic['replies'][22];
        $dom = $this->dom($this->get($topic['url'], ['page' => 2, 'from_board' => $topic['board_id'], 'board_page' => 1]));
        $form = '//article[@id="p' . $reply . '"]//a[@data-copy-post]/following-sibling::form[1][@action="/posts/' . $reply . '/unread"]';
        self::assertSame('Mark unread from here', $this->text($dom, $form . '//button[@type="submit"]'));
        $return = $dom->evaluate('string(' . $form . '//input[@name="return"]/@value)');
        self::assertSame($topic['board_url'] . '?page=1#board-topic-' . $topic['thread_id'], $return);
        self::assertSame((string) $topic['thread_id'], $dom->evaluate('string(' . $form . '//input[@name="thread_id"]/@value)'));

        $marked = $this->post('/posts/' . $reply . '/unread', ['return' => $return, 'thread_id' => $topic['thread_id']]);
        $this->assertRedirect($marked, $return);
        $board = $this->dom($this->follow($marked));
        self::assertSame(1, $board->query('//form[@action="/t/' . $topic['thread_id'] . '/read"]//button[@aria-label="Unread. Mark as read."]')->length);
        // The message stands in the topic's own row, where the return lands,
        // and the page prints it once.
        $row = '//li[.//a[@id="board-topic-' . $topic['thread_id'] . '"]]';
        self::assertSame(
            'Topic marked unread from ' . $topic['author_label'] . '’s reply.',
            $this->text($board, $row . '//*[@id="topic-row-feedback-' . $topic['thread_id'] . '"][@role="status"]'),
        );
        self::assertSame(1, $board->query('//*[contains(concat(" ", normalize-space(@class), " "), " flash ")]')->length);

        // The next visit lands on reply 23, under the divider.
        $this->assertRedirect($this->get($topic['url'], ['unread' => 1]), $topic['url'] . '?page=2#first-unread');
        $second = $this->dom($this->get($topic['url'], ['page' => 2]));
        self::assertSame('p' . $reply, $second->evaluate('string(//*[@id="first-unread"]/following-sibling::article[1]/@id)'));
    }

    public function test_mark_unread_from_a_topic_opened_from_discussions_answers_in_its_row_there(): void
    {
        $topic = $this->topicWithReplies(3);
        $reader = $this->makeUser();
        (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], $topic['thread_id'], $topic['replies'][2]);
        $this->actingAs($reader);

        $reply = $topic['replies'][1];
        $dom = $this->dom($this->get($topic['url'], ['return' => '/discussions']));
        $return = $dom->evaluate('string(//form[@action="/posts/' . $reply . '/unread"]//input[@name="return"]/@value)');
        self::assertSame('/discussions#discussion-' . $topic['thread_id'], $return);

        $marked = $this->post('/posts/' . $reply . '/unread', ['return' => $return, 'thread_id' => $topic['thread_id']]);
        $this->assertRedirect($marked, $return);
        $list = $this->dom($this->follow($marked));
        $row = '//li[@data-discussion-id="' . $topic['thread_id'] . '"]';
        self::assertSame(1, $list->query($row . '[contains(concat(" ", normalize-space(@class), " "), " is-unread ")]')->length);
        self::assertSame(
            'Topic marked unread from ' . $topic['author_label'] . '’s reply.',
            $this->text($list, $row . '//*[@id="topic-row-feedback-' . $topic['thread_id'] . '"][@role="status"]'),
        );
        self::assertSame(1, $list->query('//*[contains(concat(" ", normalize-space(@class), " "), " flash ")]')->length);
    }

    public function test_mark_unread_answers_at_the_top_of_a_page_that_does_not_list_the_topic(): void
    {
        $topic = $this->topicWithReplies(2);
        $reader = $this->makeUser();
        (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], $topic['thread_id'], $topic['replies'][1]);
        $this->actingAs($reader);

        $page = $this->dom($this->follow($this->post('/posts/' . $topic['replies'][0] . '/unread', [
            'return' => '/settings/appearance',
            'thread_id' => $topic['thread_id'],
        ])));
        self::assertSame(0, $page->query('//*[@id="topic-row-feedback-' . $topic['thread_id'] . '"]')->length);
        self::assertSame(
            'Topic marked unread from ' . $topic['author_label'] . '’s reply.',
            $this->text($page, '//*[contains(concat(" ", normalize-space(@class), " "), " flash ")]'),
        );
    }

    public function test_mark_unread_from_the_opening_post_leaves_the_whole_topic_unread(): void
    {
        $topic = $this->topicWithReplies(3);
        $reader = $this->makeUser();
        (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], $topic['thread_id'], $topic['replies'][2]);
        $this->actingAs($reader);

        $marked = $this->post('/posts/' . $topic['op'] . '/unread', ['thread_id' => $topic['thread_id']]);
        $this->assertRedirect($marked, $topic['board_url'] . '#board-topic-' . $topic['thread_id']);
        $board = $this->follow($marked);
        $this->assertSeeText($board, 'Topic marked unread.');
        self::assertSame(1, $this->dom($board)->query('//form[@action="/t/' . $topic['thread_id'] . '/read"]//button[@aria-label="Unread. Mark as read."]')->length);
        // Nothing has been read, so there is no divider to land on.
        $page = $this->dom($this->get($topic['url'], ['unread' => 1]));
        self::assertSame(0, $page->query('//*[@id="first-unread"]')->length);
    }

    public function test_mark_unread_from_an_anonymous_reply_does_not_name_its_author(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['allow_anonymous' => 1]);
        $author = $this->makeUser(['display_name' => 'Masked Writer']);
        $thread = $this->makeThread($board, $this->makeUser(), 'A question asked plainly');
        $reply = $this->posting()->reply($this->userEntity($author), (int) $thread['thread_id'], ['body' => 'An answer from behind a mask.', 'is_anonymous' => true]);
        $this->actingAs($this->makeUser());

        $board = $this->follow($this->post('/posts/' . $reply . '/unread', ['thread_id' => $thread['thread_id']]));
        $this->assertSeeText($board, 'Topic marked unread from that reply.');
        $this->assertDontSeeText($board, 'Masked Writer');
    }

    public function test_mark_unread_refuses_a_post_it_cannot_use_and_changes_nothing(): void
    {
        $topic = $this->topicWithReplies(4);
        $other = $this->topicWithReplies(1);
        $reader = $this->makeUser();
        $threadUsers = new ThreadUserRepository($this->db);
        $threadUsers->markRead((int) $reader['id'], $topic['thread_id'], $topic['replies'][3]);
        $posts = new PostRepository($this->db);
        $posts->setPending($topic['replies'][1], true);
        $posts->softDelete($topic['replies'][2], (int) $reader['id']);

        // A guest has no menu item, and one who has a form token from the
        // sign-in page is sent back to it.
        $guestPage = $this->dom($this->get($topic['url']));
        self::assertSame(0, $guestPage->query('//form[contains(@action, "/unread")]')->length);
        $this->get('/login');
        $guest = $this->post('/posts/' . $topic['replies'][0] . '/unread', ['thread_id' => $topic['thread_id']]);
        $this->assertRedirect($guest, '/login?next=' . rawurlencode('/posts/' . $topic['replies'][0] . '/unread'));

        $this->actingAs($reader);
        $refused = [
            'pending' => [$topic['replies'][1], $topic['thread_id']],
            'deleted' => [$topic['replies'][2], $topic['thread_id']],
            'another topic' => [$other['replies'][0], $topic['thread_id']],
            'missing' => [999999999, $topic['thread_id']],
        ];
        $private = $this->makeBoard($this->makeCategory(), ['visibility' => 'private']);
        $hidden = $this->makeThread($private, $this->makeAdmin(), 'Staff only');
        $refused['unreadable board'] = [(int) $hidden['post_id'], (int) $hidden['thread_id']];
        // Every refusal reads the same, so the answer never says which topic a
        // post the reader cannot see belongs to.
        foreach ($refused as $case => [$postId, $threadId]) {
            $response = $this->post('/posts/' . $postId . '/unread', ['thread_id' => $threadId]);
            $this->assertStatus(404, $response, $case);
            self::assertStringContainsString('Post not found.', $response->body(), $case);
            self::assertStringNotContainsString('Thread not found.', $response->body(), $case);
        }
        self::assertSame($topic['replies'][3], (int) $threadUsers->find((int) $reader['id'], $topic['thread_id'])['last_read_post_id']);
        self::assertNull($threadUsers->find((int) $reader['id'], (int) $hidden['thread_id']));
    }

    /** GET a redirect's target, as a browser would, without its fragment. */
    public function test_a_new_members_rank_reads_newcomer_not_new(): void
    {
        // Owner decision 7: the rank "New" beside "New since you last read" read as a new post.
        $topic = $this->topicWithReplies(1);
        $this->actingAs($this->makeUser());
        $dom = $this->dom($this->get($topic['url']));
        self::assertSame('Newcomer · 0 reputation', $this->text($dom, '//article[@id="p' . $topic['op'] . '"]//span[@class="post-standing"]'));
    }

    public function test_a_topic_whose_posts_are_all_gone_says_topic(): void
    {
        $topic = $this->topicWithReplies(1);
        $this->db->run('UPDATE posts SET is_deleted = 1 WHERE thread_id = ?', [$topic['thread_id']]);
        $this->actingAs($this->makeUser());
        $page = $this->get($topic['url']);
        $this->assertSeeText($page, 'This topic has no visible posts.');
        $this->assertDontSeeText($page, 'This thread has no visible posts.');
    }

    public function test_a_locked_topic_says_so_once_under_its_title_and_in_place_of_the_reply_box(): void
    {
        $topic = $this->topicWithReplies(2);
        $this->db->run("UPDATE threads SET is_locked = 1, status = 'open' WHERE id = ?", [$topic['thread_id']]);
        $this->actingAs($this->makeUser());
        $dom = $this->dom($this->get($topic['url']));

        // One Locked chip, led by its lock; the workflow's Open is not shown beside it.
        $chips = '//header[contains(@class, "thread-head")]//div[contains(@class, "thread-study-chips")]';
        self::assertSame(['Locked'], $this->texts($dom, $chips . '/*'));
        self::assertSame(1, $dom->query($chips . '/span[contains(@class, "is-locked")]/*[local-name()="svg"][contains(@class, "icon-lock")]')->length);
        self::assertSame(0, $dom->query('//*[@data-thread-status]')->length);
        // Only a status that asks for replies contradicts the lock. A settled
        // one still says how the topic ended (ADR 0072's header shows it).
        foreach ([
            'needs_answer' => ['Locked'],
            'solved' => ['Locked', 'Solved'],
            'decision_made' => ['Locked', 'Decision made'],
        ] as $status => $expected) {
            $this->db->run('UPDATE threads SET status = ? WHERE id = ?', [$status, $topic['thread_id']]);
            self::assertSame($expected, $this->texts($this->dom($this->get($topic['url'])), $chips . '/*'), $status);
        }
        $this->db->run("UPDATE threads SET status = 'open' WHERE id = ?", [$topic['thread_id']]);

        // The notice follows the head's facts, and the same words stand where
        // the reply box would be. Neither says "thread". A member who cannot
        // moderate the board is also told what still works (owner decision 2).
        $sentence = 'This topic is locked. It is not accepting replies.';
        $notice = 'This topic is locked. You can still react, but replies, edits and deletions are closed.';
        $head = '//header[contains(@class, "thread-head")]/div[contains(@class, "thread-facts")]/following-sibling::*[1][self::p][contains(@class, "thread-lock-notice")]';
        self::assertSame($notice, $this->text($dom, $head));
        self::assertSame(1, $dom->query($head . '/*[local-name()="svg"][contains(@class, "icon-lock")]')->length);
        $foot = '//p[contains(@class, "thread-lock-notice")][not(ancestor::header)]';
        self::assertSame($notice, $this->text($dom, $foot));
        self::assertSame(2, $dom->query('//*[contains(@class, "thread-lock-notice")]')->length);
        self::assertSame(0, $dom->query('//form[@id="reply"]')->length);

        // A reply sent anyway is refused in the same words.
        $refused = $this->post('/t/' . $topic['thread_id'] . '/reply', ['body' => 'One more thing.']);
        $this->assertStatus(403, $refused);
        $this->assertSeeText($refused, $sentence);

        // Unlocked, the status comes back and the notices go.
        $this->db->run('UPDATE threads SET is_locked = 0 WHERE id = ?', [$topic['thread_id']]);
        $open = $this->dom($this->get($topic['url']));
        self::assertSame(1, $open->query('//*[@data-thread-status="open"]')->length);
        self::assertSame(0, $open->query('//*[contains(@class, "thread-lock-notice")]')->length);
    }

    public function test_a_locked_topic_lets_a_member_react_but_not_change_or_remove_their_post(): void
    {
        // Owner decision 2, reactions only: a lock keeps the record as the
        // moderators left it, and the page says what still works.
        $topic = $this->topicWithReplies(1);
        $member = $this->makeUser(['display_name' => 'Lamp Writer']);
        $moderator = $this->makeUser(['display_name' => 'Lamp Keeper']);
        (new BoardModeratorRepository($this->db))->assign($topic['board_id'], (int) $moderator['id']);
        $reply = $this->posting()->reply($this->userEntity($member), $topic['thread_id'], ['body' => 'Written before the lock.']);
        $kept = $this->posting()->reply($this->userEntity($moderator), $topic['thread_id'], ['body' => 'Kept by the moderator.']);
        $this->db->run('UPDATE threads SET is_locked = 1 WHERE id = ?', [$topic['thread_id']]);
        $refusal = 'This topic is locked. Ask a moderator to change or remove a post.';

        $this->actingAs($member);
        $dom = $this->dom($this->get($topic['url']));
        $sentence = 'This topic is locked. You can still react, but replies, edits and deletions are closed.';
        self::assertSame([$sentence, $sentence], $this->texts($dom, '//p[contains(@class, "thread-lock-notice")]'));
        // One note in the post's menu instead of Edit and Delete, and no separator before nothing.
        $menu = '//article[@id="p' . $reply . '"]//details[@data-post-menu]';
        self::assertSame([$refusal], $this->texts($dom, $menu . '//p[contains(@class, "post-menu-note")]'));
        self::assertSame(0, $dom->query($menu . '//*[@data-post-disclosure-open="post-edit-' . $reply . '"]')->length);
        self::assertSame(0, $dom->query($menu . '//details[@data-post-delete]')->length);
        self::assertSame(0, $dom->query($menu . '//hr[contains(@class, "post-menu-separator")]')->length);
        self::assertSame(0, $dom->query('//form[@action="/posts/' . $reply . '/edit"]')->length);

        // An edit sent anyway changes nothing and answers beside the post with the words kept.
        $edit = $this->post('/posts/' . $reply . '/edit', ['body' => 'Rewritten after the lock.', 'edit_base' => $this->editBase($reply), 'idempotency_key' => 'locked-edit-1']);
        $this->assertStatus(422, $edit);
        $form = $this->xpathOf($edit);
        self::assertStringContainsString($refusal, $this->text($form, '//article[@id="p' . $reply . '"]'));
        self::assertSame('Rewritten after the lock.', $form->evaluate('string(//form[@action="/posts/' . $reply . '/edit"]//textarea[@name="body"])'));
        self::assertSame('Written before the lock.', (string) $this->posts()->find($reply)['body']);

        // So does a delete.
        $delete = $this->post('/posts/' . $reply . '/delete', ['confirm' => '1']);
        $alert = '//article[@id="p' . $reply . '"]//*[@id="post-feedback-' . $reply . '" and @role="alert"]';
        self::assertSame($refusal, $this->text($this->dom($this->follow($delete)), $alert));
        self::assertSame(0, (int) $this->posts()->find($reply)['is_deleted']);

        // A reaction still counts.
        $reacted = $this->post('/posts/' . $kept . '/react', ['emoji' => '👍']);
        self::assertSame('Reaction added.', $this->feedbackIn($this->follow($reacted), $kept));

        // The board's moderator reads the plain notice and may still correct their own post.
        $this->actingAs($moderator);
        $dom = $this->dom($this->get($topic['url']));
        self::assertSame(['This topic is locked. It is not accepting replies.'], array_values(array_unique($this->texts($dom, '//p[contains(@class, "thread-lock-notice")]'))));
        self::assertSame(1, $dom->query('//article[@id="p' . $kept . '"]//details[@data-post-menu]//*[@data-post-disclosure-open="post-edit-' . $kept . '"]')->length);
        $corrected = $this->post('/posts/' . $kept . '/edit', ['body' => 'Kept, and corrected.', 'edit_base' => $this->editBase($kept), 'idempotency_key' => 'locked-edit-2']);
        $this->assertRedirect($corrected, $topic['url'] . '#p' . $kept);

        // A guest, who could not react either, reads the plain sentence.
        $this->logoutClient();
        self::assertSame(['This topic is locked. It is not accepting replies.'], array_values(array_unique($this->texts($this->dom($this->get($topic['url'])), '//p[contains(@class, "thread-lock-notice")]'))));

        // Unlocked, the member may edit again.
        $this->db->run('UPDATE threads SET is_locked = 0 WHERE id = ?', [$topic['thread_id']]);
        $this->actingAs($member);
        $saved = $this->post('/posts/' . $reply . '/edit', ['body' => 'Rewritten after the lock.', 'edit_base' => $this->editBase($reply), 'idempotency_key' => 'locked-edit-3']);
        $this->assertRedirect($saved, $topic['url'] . '#p' . $reply);
    }

    public function test_catch_me_up_says_how_many_of_the_new_replies_it_shows(): void
    {
        $topic = $this->topicWithReplies(0);
        $arwen = $this->makeUser(['display_name' => 'Arwen Scribe']);
        $elrond = $this->makeUser(['display_name' => 'Elrond Host']);
        $replies = [];
        for ($i = 1; $i <= 8; $i++) {
            $writer = $i % 2 === 1 ? $arwen : $elrond;
            $replies[] = $this->posting()->reply($this->userEntity($writer), $topic['thread_id'], ['body' => 'Catch-up reply ' . $i . '.']);
        }
        $line = '//details[@data-catch-up]//span[@class="catch-up-line"]';

        // Eight new replies, six listed: the count says so, and the names are
        // the six it lists, not the latest.
        $reader = $this->makeUser();
        (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], $topic['thread_id'], $topic['op']);
        $this->actingAs($reader);
        $dom = $this->dom($this->get($topic['url']));
        self::assertSame('First 6 of 8 new replies — Arwen Scribe and Elrond Host', $this->text($dom, $line));
        self::assertSame(6, $dom->query('//details[@data-catch-up]//ul[@class="catch-up-points"]/li')->length);
        // At the divider the reader is already where the new replies start.
        self::assertSame(1, $dom->query('//div[@id="first-unread"]/following-sibling::*[1][self::details[@data-catch-up]]')->length);
        self::assertSame(0, $dom->query('//details[@data-catch-up]//*[@class="catch-up-start"]')->length);

        // Three new replies, all listed: no "First".
        $second = $this->makeUser();
        (new ThreadUserRepository($this->db))->markRead((int) $second['id'], $topic['thread_id'], $replies[4]);
        $this->actingAs($second);
        self::assertSame('3 new replies — Elrond Host and Arwen Scribe', $this->text($this->dom($this->get($topic['url'])), $line));

        // One new reply.
        $third = $this->makeUser();
        (new ThreadUserRepository($this->db))->markRead((int) $third['id'], $topic['thread_id'], $replies[6]);
        $this->actingAs($third);
        self::assertSame('1 new reply — Elrond Host', $this->text($this->dom($this->get($topic['url'])), $line));
    }

    public function test_catch_me_up_away_from_the_divider_starts_with_a_link_to_the_first_new_reply(): void
    {
        $topic = $this->topicWithReplies(45);
        $reader = $this->makeUser();
        // Read up to reply 25: reply 26, on page 2, is the first new one.
        (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], $topic['thread_id'], $topic['replies'][24]);
        $this->actingAs($reader);

        // Page 1 has no divider, so the strip leads the stream and its panel
        // opens with the way to where the new replies start.
        $first = $this->dom($this->get($topic['url'], ['page' => 1]));
        self::assertSame(0, $first->query('//*[@id="first-unread"]')->length);
        self::assertStringStartsWith('First 6 of 20 new replies — ', $this->text($first, '//details[@data-catch-up]//span[@class="catch-up-line"]'));
        $start = '//details[@data-catch-up]/p[@class="catch-up-start"]/a';
        self::assertSame('Start at the first new reply', $this->text($first, $start));
        self::assertSame($topic['url'] . '?page=2#p' . $topic['replies'][25], $first->evaluate('string(' . $start . '/@href)'));
        // It comes before the list of excerpts.
        self::assertSame(1, $first->query('//details[@data-catch-up]/p[@class="catch-up-start"]/following-sibling::ul[@class="catch-up-points"]')->length);

        // On page 2 the strip stands at the divider, with no such link.
        $second = $this->dom($this->get($topic['url'], ['page' => 2]));
        self::assertSame(1, $second->query('//div[@id="first-unread"]/following-sibling::*[1][self::details[@data-catch-up]]')->length);
        self::assertSame(0, $second->query('//details[@data-catch-up]//*[@class="catch-up-start"]')->length);
    }

    public function test_catch_me_up_excerpts_read_as_plain_text_with_blocks_kept_apart(): void
    {
        $topic = $this->topicWithReplies(0);
        $writer = $this->makeUser(['display_name' => 'Lindir Minstrel']);
        $posting = $this->posting();
        $codeReply = $posting->reply($this->userEntity($writer), $topic['thread_id'], ['body' => "Lead in:\n\n```\ncode line one\n```\nAfter the code."]);
        $menuReply = $posting->reply($this->userEntity($writer), $topic['thread_id'], ['body' => 'Fish & chips <3 are "back" on the menu.']);
        $longReply = $posting->reply($this->userEntity($writer), $topic['thread_id'], ['body' => str_repeat('A long reply that keeps going. ', 12)]);
        $reader = $this->makeUser();
        (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], $topic['thread_id'], $topic['op']);
        $this->actingAs($reader);

        $dom = $this->dom($this->get($topic['url']));
        $excerpt = static fn (int $postId): string => '//details[@data-catch-up]//li[a[@href="#p' . $postId . '"]]/span';
        // A block that ends where another starts keeps a space between them.
        self::assertSame('Lead in: code line one After the code.', $this->text($dom, $excerpt($codeReply)));
        // Escaped once, on the page: the reader sees the characters they typed.
        self::assertSame('Fish & chips <3 are "back" on the menu.', $this->text($dom, $excerpt($menuReply)));
        // A long reply is cut, and the cut ends in one ellipsis character.
        $long = $this->text($dom, $excerpt($longReply));
        self::assertStringEndsWith('…', $long);
        self::assertStringNotContainsString('...', $long);
        self::assertLessThanOrEqual(180, mb_strlen($long));
    }

    /**
     * Thread-view audit U18: the byline named the opener only on the page that
     * held the opening post, so every later page said when the topic began but
     * not who began it.
     */
    public function test_every_page_says_who_opened_the_topic(): void
    {
        $topic = $this->topicWithReplies(25);
        $this->actingAs($this->makeUser());

        foreach ([1, 2] as $page) {
            $byline = $this->text($this->dom($this->get($topic['url'], ['page' => $page])), '//p[@class="thread-byline"]');
            self::assertStringStartsWith('Opened by ' . $topic['author_label'] . ' · ', $byline, 'page ' . $page);
        }
    }

    public function test_a_later_page_never_names_an_anonymous_opener(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['allow_anonymous' => 1]);
        $opener = $this->makeUser(['username' => 'hidden_opener', 'display_name' => 'Hidden Opener']);
        $thread = $this->posting()->createThread($this->userEntity($opener), [
            'board_id' => $board['id'], 'title' => 'Asked without a name', 'body' => 'An anonymous question.', 'is_anonymous' => true,
        ]);
        $replier = $this->userEntity($this->makeUser());
        for ($i = 1; $i <= 25; $i++) {
            $this->posting()->reply($replier, (int) $thread['thread_id'], ['body' => 'Answer number ' . $i]);
        }
        $this->actingAs($this->makeUser());

        $response = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug'], ['page' => 2]);
        self::assertStringStartsWith('Opened by Anonymous · ', $this->text($this->dom($response), '//p[@class="thread-byline"]'));
        self::assertStringNotContainsString('Hidden Opener', $response->body());
        self::assertStringNotContainsString('hidden_opener', $response->body());
    }

    /**
     * Thread-view audit O3: a topic's last page says where to go next, the top
     * of the reader's Unread view in the Inbox and the Inbox itself, so a reader
     * working through unread topics need not return to the list after each one.
     */
    public function test_the_last_page_offers_the_next_unread_topic_and_then_only_the_inbox(): void
    {
        $reader = $this->makeUser();
        $readerId = (int) $reader['id'];
        $current = $this->topicWithReplies(25);
        // Latest activity ahead of the last post read keeps the open topic unread
        // in the Inbox; it is never its own next step.
        $this->db->run(
            'UPDATE threads SET last_post_at = ? WHERE id = ?',
            [gmdate('Y-m-d H:i:s', time() + 3600), $current['thread_id']],
        );
        $board = $this->makeBoard($this->makeCategory());
        $writer = $this->makeUser();
        $older = $this->unreadTopicFor($readerId, $board, $writer, 'An older unread question', 2);
        $newer = $this->unreadTopicFor($readerId, $board, $writer, 'The newest unread question', 3);
        // Newer still, on a private board the reader cannot read.
        $private = $this->makeBoard($this->makeCategory(), ['visibility' => 'private']);
        $this->unreadTopicFor($readerId, $private, $this->makeAdmin(), 'A private unread question', 1);
        $this->actingAs($reader);
        $next = '//nav[@aria-label="What to read next"]';

        $response = $this->get($current['url'], ['page' => 2]);
        $last = $this->dom($response);
        self::assertSame(1, $last->query($next)->length);
        self::assertSame(
            ['Next unread: The newest unread question (3 new)', 'Back to Inbox'],
            $this->texts($last, $next . '/a'),
        );
        self::assertSame($newer['url'] . '?unread=1', $last->evaluate('string(' . $next . '/a[1]/@href)'));
        self::assertSame('/inbox', $last->evaluate('string(' . $next . '/a[2]/@href)'));
        self::assertStringNotContainsString('A private unread question', $response->body());
        // After the topic's last post and its pager, before Related.
        self::assertSame(1, $last->query('//nav[@aria-label="Topic pages"]/following-sibling::nav[@aria-label="What to read next"]')->length);

        // Reading that topic moves the offer on to the next one.
        $this->get($newer['url']);
        $last = $this->dom($this->get($current['url'], ['page' => 2]));
        self::assertSame('Next unread: An older unread question (2 new)', $this->text($last, $next . '/a[1]'));

        // With nothing else unread, only the way back to the Inbox is left.
        $this->get($older['url']);
        $last = $this->dom($this->get($current['url'], ['page' => 2]));
        self::assertSame(['Back to Inbox'], $this->texts($last, $next . '/a'));
    }

    public function test_next_unread_counts_only_live_posts_after_a_valid_chronological_cursor(): void
    {
        $reader = (int) $this->makeUser()['id'];
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $author);
        $id = (int) $thread['thread_id'];
        $replies = [];
        for ($i = 0; $i < 5; $i++) {
            $replies[] = $this->posting()->reply($this->userEntity($author), $id, ['body' => 'Chronological reply ' . $i]);
        }
        // The first two replies tie. A higher id imported earlier precedes both.
        $this->db->run("UPDATE posts SET created_at = '2025-02-01' WHERE thread_id = ?", [$id]);
        $this->db->run("UPDATE posts SET created_at = '2025-01-01' WHERE id = ?", [$replies[2]]);
        $this->db->run('UPDATE posts SET is_pending = 1 WHERE id = ?', [$replies[3]]);
        $this->db->run('UPDATE posts SET is_deleted = 1 WHERE id = ?', [$replies[4]]);
        $this->db->run("UPDATE threads SET last_post_at = '2025-02-01', last_post_id = ? WHERE id = ?", [$replies[1], $id]);
        $repo = new ThreadUserRepository($this->db);
        $next = static fn () => $repo->nextUnread($reader, false, ThreadUserRepository::NO_CUTOVER, 0);
        $repo->markUnread($reader, $id);
        self::assertSame(4, $next()['unread_count']);
        $repo->markRead($reader, $id, $replies[0]);
        self::assertSame(1, $next()['unread_count']);
        $this->db->run('UPDATE posts SET is_deleted = 1 WHERE id = ?', [$replies[0]]);
        self::assertSame(3, $next()['unread_count'], 'a deleted cursor starts over');
    }

    public function test_next_unread_skips_muted_boards_and_snoozed_topics_as_the_inbox_does(): void
    {
        $reader = $this->makeUser();
        $readerId = (int) $reader['id'];
        $current = $this->topicWithReplies(25);
        $board = $this->makeBoard($this->makeCategory());
        $muted = $this->makeBoard($this->makeCategory());
        $writer = $this->makeUser();
        $this->unreadTopicFor($readerId, $board, $writer, 'The one to read next', 1);
        // Newer, but the Inbox's Unread view leaves out a muted board's topics
        // and, while the snooze lasts, a snoozed topic.
        $this->unreadTopicFor($readerId, $muted, $writer, 'On a muted board', 1);
        (new \App\Repository\UserBoardPrefRepository($this->db))->setMuted($readerId, (int) $muted['id'], true);
        $snoozed = $this->unreadTopicFor($readerId, $board, $writer, 'Snoozed until next week', 1);
        (new ThreadUserRepository($this->db))->setSnooze($readerId, $snoozed['thread_id'], gmdate('Y-m-d H:i:s', time() + 7 * 86400));
        $this->actingAs($reader);
        $next = '//nav[@aria-label="What to read next"]';

        $inbox = $this->get('/inbox', ['scope' => 'unread', 'order' => 'active']);
        $this->assertStatus(200, $inbox);
        $inbox = $inbox->body();
        self::assertStringContainsString('The one to read next', $inbox);
        self::assertStringNotContainsString('On a muted board', $inbox);
        self::assertStringNotContainsString('Snoozed until next week', $inbox);
        self::assertSame(
            'Next unread: The one to read next (1 new)',
            $this->text($this->dom($this->get($current['url'], ['page' => 2])), $next . '/a[1]'),
        );
    }

    public function test_no_next_step_before_the_last_page_for_a_guest_or_without_the_inbox(): void
    {
        $current = $this->topicWithReplies(25);
        $reader = $this->makeUser();
        $this->unreadTopicFor((int) $reader['id'], $this->makeBoard($this->makeCategory()), $this->makeUser(), 'Waiting to be read', 1);
        $next = '//nav[@aria-label="What to read next"]';

        self::assertSame(0, $this->dom($this->get($current['url'], ['page' => 2]))->query($next)->length, 'guest');

        $this->actingAs($reader);
        self::assertSame(0, $this->dom($this->get($current['url'], ['page' => 1]))->query($next)->length, 'earlier page');
        self::assertSame(1, $this->dom($this->get($current['url'], ['page' => 2]))->query($next)->length, 'last page');

        // The Inbox and read positions belong to engagement; without it there is
        // nowhere to send the reader back to.
        (new \App\Repository\SettingRepository($this->db))->set('features', ['engagement' => false]);
        self::assertSame(0, $this->dom($this->get($current['url'], ['page' => 2]))->query($next)->length, 'engagement off');
    }

    private function follow(Response $redirect): Response
    {
        $this->assertRedirect($redirect);
        $location = explode('#', (string) $redirect->getHeader('location'), 2)[0];
        $path = (string) parse_url($location, PHP_URL_PATH);
        parse_str((string) parse_url($location, PHP_URL_QUERY), $query);
        return $this->get($path, $query);
    }

    /** The scoped message shown inside a post, as a status. */
    private function feedbackIn(Response $page, int $postId): string
    {
        $dom = $this->dom($page);
        $slot = '//article[@id="p' . $postId . '"]//*[@id="post-feedback-' . $postId . '" and @role="status"]';
        return $this->text($dom, $slot);
    }

    /**
     * A topic opened by its own author with the given number of replies.
     *
     * @return array{thread_id:int, board_id:int, board_url:string, url:string, op:int, replies:list<int>, author_label:string}
     */
    private function topicWithReplies(int $count): array
    {
        $board = $this->makeBoard($this->makeCategory());
        $author = $this->makeUser(['display_name' => 'Reply Writer ' . bin2hex(random_bytes(2))]);
        $thread = $this->makeThread($board, $author, 'Where to start reading');
        $replies = [];
        for ($i = 1; $i <= $count; $i++) {
            $replies[] = $this->posting()->reply($this->userEntity($author), (int) $thread['thread_id'], ['body' => 'Reply number ' . $i]);
        }
        return [
            'thread_id' => (int) $thread['thread_id'],
            'board_id' => (int) $board['id'],
            'board_url' => '/c/' . $board['slug'],
            'url' => '/t/' . $thread['thread_id'] . '-' . $thread['slug'],
            'op' => (int) $thread['post_id'],
            'replies' => $replies,
            'author_label' => (string) $author['display_name'],
        ];
    }

    /**
     * A topic the reader has read up to its opening post, with $newReplies
     * replies since.
     *
     * @param array<string,mixed> $board
     * @param array<string,mixed> $author
     * @return array{thread_id:int, url:string}
     */
    private function unreadTopicFor(int $readerId, array $board, array $author, string $title, int $newReplies): array
    {
        $thread = $this->makeThread($board, $author, $title);
        (new ThreadUserRepository($this->db))->markRead($readerId, (int) $thread['thread_id'], (int) $thread['post_id']);
        for ($i = 1; $i <= $newReplies; $i++) {
            $this->posting()->reply($this->userEntity($author), (int) $thread['thread_id'], ['body' => $title . ', reply ' . $i]);
        }
        return ['thread_id' => (int) $thread['thread_id'], 'url' => '/t/' . $thread['thread_id'] . '-' . $thread['slug']];
    }

    /** The page of a response of any status, for a refusal re-rendered as 422. */
    private function xpathOf(Response $response): DOMXPath
    {
        $doc = new DOMDocument();
        $doc->loadHTML($response->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        return new DOMXPath($doc);
    }

    private function dom(Response $response): DOMXPath
    {
        $this->assertStatus(200, $response);
        $doc = new DOMDocument();
        $doc->loadHTML($response->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        return new DOMXPath($doc);
    }

    private function text(DOMXPath $dom, string $query): string
    {
        $node = $dom->query($query)->item(0);
        self::assertNotNull($node, $query);
        return trim((string) preg_replace('/\s+/u', ' ', $node->textContent));
    }

    /** @return list<string> */
    private function texts(DOMXPath $dom, string $query): array
    {
        $texts = [];
        foreach ($dom->query($query) as $node) {
            $texts[] = trim((string) preg_replace('/\s+/u', ' ', $node->textContent));
        }
        return $texts;
    }
}
