<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\BlockRepository;
use App\Repository\BoardMemberRepository;
use App\Repository\BoardModeratorRepository;
use App\Repository\FollowRepository;
use App\Repository\SettingRepository;
use App\Repository\UserPreferenceRepository;
use Tests\Support\TestCase;

/**
 * Profile activity surfaces aligned to the Imladris user-profile reference:
 * five progressive-enhancement tabs, read-gated activity, bounded paging,
 * searchable connections, and scope-aware moderator context.
 */
final class AppProfileActivityTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->makeAdmin(['username' => 'siteadmin']);
    }

    /** @return array{0:array<string,mixed>,1:array<string,mixed>} board, author */
    private function seedAuthor(string $username = 'galadriel'): array
    {
        $author = $this->makeUser(['username' => $username, 'display_name' => 'Galadriel']);
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'counsel', 'name' => 'Counsel']);

        return [$board, $author];
    }

    private function assertTextOrder(string $body, string $first, string $second): void
    {
        $firstAt = strpos($body, $first);
        $secondAt = strpos($body, $second);
        self::assertNotFalse($firstAt, 'First marker was not rendered.');
        self::assertNotFalse($secondAt, 'Second marker was not rendered.');
        self::assertLessThan($secondAt, $firstAt, sprintf('Expected "%s" before "%s".', $first, $second));
    }

    public function test_overview_merges_six_latest_topics_and_replies_without_counting_opening_posts_twice(): void
    {
        [$board, $author] = $this->seedAuthor();
        $starter = $this->makeUser(['username' => 'activity-starter']);
        $replyThread = $this->makeThread($board, $starter, 'Reply destination');
        for ($i = 1; $i <= 7; $i++) {
            $topic = $this->makeThread($board, $author, 'Activity topic ' . $i, 'Topic excerpt ' . $i);
            $reply = $this->posting()->reply($this->userEntity($author), $replyThread['thread_id'], ['body' => 'Reply excerpt ' . $i]);
            $this->db->run('UPDATE threads SET created_at = ? WHERE id = ?', ['2026-01-0' . $i . ' 10:00:00', $topic['thread_id']]);
            $this->db->run('UPDATE posts SET created_at = ? WHERE id = ?', ['2026-01-0' . $i . ' 11:00:00', $reply]);
            $topics[$i] = 'Activity topic ' . $i . ' | Topic in Counsel | /t/' . $topic['thread_id'] . '-' . $topic['slug'];
            $replies[$i] = 'Reply destination | Reply in Counsel | /posts/' . $reply;
        }
        $rows = static fn (\DOMXPath $dom): array => array_map(
            static fn (\DOMNode $row): string => implode(' | ', [$dom->evaluate('normalize-space(a)', $row), $dom->evaluate('normalize-space(span)', $row), $dom->evaluate('string(a/@href)', $row)]),
            iterator_to_array($dom->query('//section[@id="recent-activity"]//li'), false),
        );

        $page = $this->get('/u/galadriel');
        $this->assertStatus(200, $page);
        self::assertSame([$replies[7], $topics[7], $replies[6], $topics[6], $replies[5], $topics[5]], $rows($this->xpath($page)));

        foreach (['threads' => 'Topic', 'posts' => 'Reply'] as $filter => $kind) {
            $filtered = $this->get('/u/galadriel', ['activity' => $filter]);
            $filteredXpath = $this->xpath($filtered);
            $listed = $kind === 'Topic' ? $topics : $replies;
            self::assertSame([$listed[7], $listed[6], $listed[5], $listed[4], $listed[3], $listed[2]], $rows($filteredXpath));
            self::assertSame(1, $filteredXpath->query('//nav[@aria-label="Show"]/a[@aria-current="page" and @href="/u/galadriel?activity=' . $filter . '#recent-activity"]')->length);
        }
        foreach (['unknown', ['threads']] as $invalid) {
            $fallback = $this->get('/u/galadriel', ['activity' => $invalid]);
            $this->assertStatus(200, $fallback);
            self::assertSame(1, $this->xpath($fallback)->query('//nav[@aria-label="Show"]/a[@aria-current="page" and normalize-space()="All"]')->length);
        }
    }

    public function test_activity_links_open_the_page_containing_the_reply_for_each_reader(): void
    {
        [$board, $author] = $this->seedAuthor();
        $reader = $this->makeUser();
        $topic = $this->makeThread($board, $reader, 'A longer conversation');
        $path = '/t/' . $topic['thread_id'] . '-' . $topic['slug'];
        $posting = $this->posting();
        $starter = $this->userEntity($reader);
        for ($i = 1; $i <= 9; $i++) {
            $posting->reply($starter, $topic['thread_id'], ['body' => 'Earlier reply ' . $i]);
        }
        $reply = $posting->reply($this->userEntity($author), $topic['thread_id'], ['body' => 'The eleventh post']);

        $activity = $this->xpath($this->get('/u/galadriel'));
        $link = $activity->evaluate('string(//section[@id="recent-activity"]//li/a/@href)');
        self::assertSame('/posts/' . $reply, $link);
        $this->assertRedirect($this->get($link), $path . '#p' . $reply);

        // The same link crosses a page boundary for a reader who chose ten posts per page.
        (new UserPreferenceRepository($this->db))->merge((int) $reader['id'], ['posts_per_page' => 10]);
        (new FollowRepository($this->db))->follow((int) $reader['id'], (int) $author['id']);
        $this->db->run('INSERT INTO reactions (post_id, user_id, emoji, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$reply, (int) $reader['id'], '👍']);
        $this->actingAs($reader);
        foreach ([
            [$this->get('/u/galadriel', ['activity' => 'posts']), '//section[@id="recent-activity"]//li/a'],
            [$this->get('/u/galadriel', ['tab' => 'posts']), '//a[@class="profile-row-title"]'],
            [$this->get('/u/galadriel', ['tab' => 'commends']), '//span[@class="profile-commend-body"]/a'],
            [$this->get('/feed'), '//a[@class="feed-thread"]'],
        ] as [$page, $selector]) {
            $this->assertStatus(200, $page);
            self::assertSame($link, $this->xpath($page)->evaluate('string(' . $selector . '/@href)'), $selector);
        }
        $this->assertRedirect($this->get($link), $path . '?page=2#p' . $reply);
        $target = '//article[@id="p' . $reply . '"]';
        self::assertSame(0, $this->xpath($this->get($path))->query($target)->length);
        $second = $this->xpath($this->get($path, ['page' => '2']));
        self::assertStringContainsString('The eleventh post', $second->evaluate('string(' . $target . ')'));
    }

    public function test_sort_and_connection_links_announce_only_the_current_selection(): void
    {
        $this->seedAuthor();
        foreach (['newest' => 'Newest', 'commends' => 'Most commended'] as $sort => $label) {
            $page = $this->get('/u/galadriel', ['tab' => 'posts', 'sort' => $sort]);
            $selected = $this->xpath($page)->query('//nav[@aria-label="Order"]/a[@aria-current="page"]');
            self::assertSame(1, $selected->length);
            self::assertSame($label, trim($selected->item(0)->textContent));
        }
        foreach (['followers' => 'Followers', 'following' => 'Following'] as $mode => $label) {
            $page = $this->get('/u/galadriel', ['tab' => 'connections', 'c' => $mode]);
            $selected = $this->xpath($page)->query('//nav[@aria-label="Connections"]/a[@aria-current="page"]');
            self::assertSame(1, $selected->length);
            self::assertStringStartsWith($label, trim($selected->item(0)->textContent));
        }
    }

    public function test_moderator_context_matches_actual_member_record_scope(): void
    {
        [$board, $author] = $this->seedAuthor();
        $otherBoard = $this->makeBoard($this->makeCategory('Elsewhere'), ['slug' => 'elsewhere']);
        $plain = $this->makeUser(['username' => 'plain-viewer']);
        $globalModerator = $this->makeUser(['username' => 'global-moderator', 'role' => 'moderator']);
        $inScope = $this->makeUser(['username' => 'in-scope-moderator']);
        $outOfScope = $this->makeUser(['username' => 'out-of-scope-moderator']);
        $admin = $this->makeAdmin(['username' => 'profile-admin']);
        (new BoardModeratorRepository($this->db))->assign((int) $board['id'], (int) $inScope['id']);
        (new BoardModeratorRepository($this->db))->assign((int) $otherBoard['id'], (int) $outOfScope['id']);
        $this->makeThread($board, $author, 'Scoped participation');

        foreach ([$plain, $globalModerator, $outOfScope, $author] as $viewer) {
            $this->actingAs($viewer);
            $page = $this->get('/u/galadriel');
            $this->assertStatus(200, $page);
            $this->assertDontSeeText($page, 'Moderator context');
            $this->assertDontSeeText($page, '/mod/u/' . (int) $author['id']);
        }

        foreach ([$inScope, $admin] as $viewer) {
            $this->actingAs($viewer);
            $page = $this->get('/u/galadriel');
            $this->assertStatus(200, $page);
            $this->assertSeeText($page, 'Moderator context');
            $this->assertSeeText($page, 'No active sanctions.');
            $this->assertSeeText($page, '/mod/u/' . (int) $author['id']);
            self::assertSame('Member record', trim($this->xpath($page)->evaluate('string(//section[@aria-label="Moderator context"]/a)')));
        }
    }

    public function test_moderator_context_states_a_live_suspension(): void
    {
        $author = $this->makeUser([
            'username' => 'sanctioned',
            'status' => 'suspended',
            'suspended_until' => '2099-01-01 00:00:00',
        ]);
        $this->actingAs($this->makeAdmin(['username' => 'sanction-admin']));

        $page = $this->get('/u/sanctioned');

        $this->assertStatus(200, $page);
        $this->assertSeeText($page, 'Moderator context');
        $this->assertSeeText($page, 'This member is suspended.');
        $this->assertSeeText($page, '/mod/u/' . (int) $author['id']);
    }

    public function test_topics_search_pagination_and_page_clamping(): void
    {
        [$board, $author] = $this->seedAuthor();
        for ($i = 1; $i <= 22; $i++) {
            $this->makeThread($board, $author, sprintf('Topic number %02d', $i));
        }

        $first = $this->get('/u/galadriel', ['tab' => 'threads']);
        $this->assertStatus(200, $first);
        self::assertStringContainsString('22 entries', strip_tags(($first)->body()));
        self::assertStringContainsString('Page 1 of 2', strip_tags(($first)->body()));
        $this->assertSeeText($first, 'Topic number 22');
        $this->assertDontSeeText($first, 'Topic number 01');

        $clamped = $this->get('/u/galadriel', ['tab' => 'threads', 'page' => '999']);
        $this->assertStatus(200, $clamped);
        self::assertStringContainsString('Page 2 of 2', strip_tags(($clamped)->body()));
        $this->assertSeeText($clamped, 'Topic number 01');
        $this->assertDontSeeText($clamped, 'Topic number 22');

        $hit = $this->get('/u/galadriel', ['tab' => 'threads', 'q' => 'number 07']);
        $this->assertStatus(200, $hit);
        $this->assertSeeText($hit, 'Topic number 07');
        self::assertStringContainsString('1 entry', strip_tags($hit->body()));
        $this->assertDontSeeText($hit, 'Topic number 08');

        $literalWildcard = $this->get('/u/galadriel', ['tab' => 'threads', 'q' => '%']);
        $this->assertStatus(200, $literalWildcard);
        $this->assertSeeText($literalWildcard, 'Nothing matches');
    }

    public function test_posts_search_pagination_and_page_clamping(): void
    {
        [$board, $author] = $this->seedAuthor();
        $starter = $this->makeUser(['username' => 'post-starter']);
        $thread = $this->makeThread($board, $starter, 'A long exchange');
        for ($i = 1; $i <= 22; $i++) {
            $this->posting()->reply(
                $this->userEntity($author),
                (int) $thread['thread_id'],
                ['body' => sprintf('Profile response %02d', $i)],
            );
        }

        $first = $this->get('/u/galadriel', ['tab' => 'posts']);
        $this->assertStatus(200, $first);
        self::assertStringContainsString('22 entries', strip_tags(($first)->body()));
        self::assertStringContainsString('Page 1 of 2', strip_tags(($first)->body()));
        $this->assertSeeText($first, 'Profile response 22');
        $this->assertDontSeeText($first, 'Profile response 01');

        $clamped = $this->get('/u/galadriel', ['tab' => 'posts', 'page' => '999']);
        $this->assertStatus(200, $clamped);
        self::assertStringContainsString('Page 2 of 2', strip_tags(($clamped)->body()));
        $this->assertSeeText($clamped, 'Profile response 01');

        $hit = $this->get('/u/galadriel', ['tab' => 'posts', 'q' => 'response 13']);
        $this->assertStatus(200, $hit);
        $this->assertSeeText($hit, 'Profile response 13');
        self::assertStringContainsString('1 entry', strip_tags($hit->body()));

        $literalWildcard = $this->get('/u/galadriel', ['tab' => 'posts', 'q' => '_']);
        $this->assertStatus(200, $literalWildcard);
        $this->assertSeeText($literalWildcard, 'Nothing matches');
    }

    public function test_topics_and_posts_sort_by_newest_or_external_commends(): void
    {
        [$board, $author] = $this->seedAuthor();
        $reader = $this->makeUser(['username' => 'commend-reader']);
        $starter = $this->makeUser(['username' => 'sort-starter']);

        $olderTopic = $this->makeThread($board, $author, 'Older admired topic');
        $newerTopic = $this->makeThread($board, $author, 'Newer quiet topic');
        $olderOp = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$olderTopic['thread_id']]);
        $this->db->run('UPDATE threads SET created_at = ? WHERE id = ?', ['2026-01-01 00:00:00', $olderTopic['thread_id']]);
        $this->db->run('UPDATE threads SET created_at = ? WHERE id = ?', ['2026-01-02 00:00:00', $newerTopic['thread_id']]);
        $this->db->run(
            'INSERT INTO reactions (post_id, user_id, emoji, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())',
            [$olderOp, (int) $reader['id'], '👍'],
        );

        $replyThread = $this->makeThread($board, $starter, 'Reply sorting topic');
        $olderPost = $this->posting()->reply($this->userEntity($author), $replyThread['thread_id'], ['body' => 'Older admired reply']);
        $newerPost = $this->posting()->reply($this->userEntity($author), $replyThread['thread_id'], ['body' => 'Newer quiet reply']);
        $this->db->run('UPDATE posts SET created_at = ? WHERE id = ?', ['2026-01-01 00:00:00', $olderPost]);
        $this->db->run('UPDATE posts SET created_at = ? WHERE id = ?', ['2026-01-02 00:00:00', $newerPost]);
        $this->db->run(
            'INSERT INTO reactions (post_id, user_id, emoji, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())',
            [$olderPost, (int) $reader['id'], '👍'],
        );

        $topicNewest = $this->get('/u/galadriel', ['tab' => 'threads', 'sort' => 'newest']);
        $this->assertTextOrder($topicNewest->body(), 'Newer quiet topic', 'Older admired topic');
        $topicCommends = $this->get('/u/galadriel', ['tab' => 'threads', 'sort' => 'commends']);
        $this->assertTextOrder($topicCommends->body(), 'Older admired topic', 'Newer quiet topic');

        $postNewest = $this->get('/u/galadriel', ['tab' => 'posts', 'sort' => 'newest']);
        $this->assertTextOrder($postNewest->body(), 'Newer quiet reply', 'Older admired reply');
        $postCommends = $this->get('/u/galadriel', ['tab' => 'posts', 'sort' => 'commends']);
        $this->assertTextOrder($postCommends->body(), 'Older admired reply', 'Newer quiet reply');
    }

    public function test_profile_activity_excludes_nonpublic_pending_deleted_and_anonymous_content(): void
    {
        [$public, $author] = $this->seedAuthor();
        $hidden = $this->makeBoard($this->makeCategory('Hidden'), ['slug' => 'hidden-seat', 'visibility' => 'hidden']);
        $private = $this->makeBoard($this->makeCategory('Private'), ['slug' => 'private-seat', 'visibility' => 'private']);
        $privateMembers = new BoardMemberRepository($this->db);
        $privateMembers->add((int) $private['id'], (int) $author['id'], null);

        $visible = $this->makeThread($public, $author, 'Visible public topic', 'Visible public opening');
        $this->makeThread($hidden, $author, 'Hidden topic marker', 'Hidden opening marker');
        $this->makeThread($private, $author, 'Private topic marker', 'Private opening marker');
        $deleted = $this->makeThread($public, $author, 'Deleted topic marker', 'Deleted opening marker');
        $pending = $this->makeThread($public, $author, 'Pending topic marker', 'Pending opening marker');
        $anonymous = $this->makeThread($public, $author, 'Anonymous topic marker', 'Anonymous opening marker');
        $this->db->run('UPDATE threads SET is_deleted = 1 WHERE id = ?', [$deleted['thread_id']]);
        $this->db->run('UPDATE threads SET is_pending = 1 WHERE id = ?', [$pending['thread_id']]);
        $this->db->run('UPDATE posts SET is_anonymous = 1 WHERE thread_id = ? AND is_op = 1', [$anonymous['thread_id']]);

        $starter = $this->makeUser(['username' => 'visibility-starter']);
        $privateMembers->add((int) $private['id'], (int) $starter['id'], null);
        $publicThread = $this->makeThread($public, $starter, 'Public reply container');
        $hiddenThread = $this->makeThread($hidden, $starter, 'Hidden reply container');
        $privateThread = $this->makeThread($private, $starter, 'Private reply container');
        $visibleReply = $this->posting()->reply($this->userEntity($author), $publicThread['thread_id'], ['body' => 'Visible reply marker']);
        $hiddenReply = $this->posting()->reply($this->userEntity($author), $hiddenThread['thread_id'], ['body' => 'Hidden reply marker']);
        $privateReply = $this->posting()->reply($this->userEntity($author), $privateThread['thread_id'], ['body' => 'Private reply marker']);
        $deletedReply = $this->posting()->reply($this->userEntity($author), $publicThread['thread_id'], ['body' => 'Deleted reply marker']);
        $pendingReply = $this->posting()->reply($this->userEntity($author), $publicThread['thread_id'], ['body' => 'Pending reply marker']);
        $anonymousReply = $this->posting()->reply($this->userEntity($author), $publicThread['thread_id'], ['body' => 'Anonymous reply marker']);
        $this->db->run('UPDATE posts SET is_deleted = 1 WHERE id = ?', [$deletedReply]);
        $this->db->run('UPDATE posts SET is_pending = 1 WHERE id = ?', [$pendingReply]);
        $this->db->run('UPDATE posts SET is_anonymous = 1 WHERE id = ?', [$anonymousReply]);

        $topics = $this->get('/u/galadriel', ['tab' => 'threads']);
        $this->assertStatus(200, $topics);
        $this->assertSeeText($topics, 'Visible public topic');
        foreach (['Hidden topic marker', 'Private topic marker', 'Deleted topic marker', 'Pending topic marker', 'Anonymous topic marker'] as $marker) {
            $this->assertDontSeeText($topics, $marker);
        }

        $posts = $this->get('/u/galadriel', ['tab' => 'posts']);
        $this->assertStatus(200, $posts);
        $this->assertSeeText($posts, 'Visible public opening');
        $this->assertSeeText($posts, 'Visible reply marker');
        foreach (['Hidden opening marker', 'Private opening marker', 'Deleted opening marker', 'Pending opening marker', 'Anonymous opening marker', 'Hidden reply marker', 'Private reply marker', 'Deleted reply marker', 'Pending reply marker', 'Anonymous reply marker'] as $marker) {
            $this->assertDontSeeText($posts, $marker);
        }
        foreach (['all', 'threads', 'posts'] as $filter) {
            $overview = $this->get('/u/galadriel', ['activity' => $filter]);
            $this->assertStatus(200, $overview);
            foreach (['Hidden topic marker', 'Private topic marker', 'Deleted topic marker', 'Pending topic marker', 'Anonymous topic marker', 'Hidden opening marker', 'Private opening marker', 'Deleted opening marker', 'Pending opening marker', 'Anonymous opening marker', 'Hidden reply marker', 'Private reply marker', 'Deleted reply marker', 'Pending reply marker', 'Anonymous reply marker'] as $marker) {
                $this->assertDontSeeText($overview, $marker);
            }
            // A reply is listed by the topic it is in, so each row's link says which one it is.
            $listed = array_map(static fn (\DOMNode $link): string => $link->nodeValue, iterator_to_array($this->xpath($overview)->query('//section[@id="recent-activity"]//li/a/@href'), false));
            $rows = ['posts' => '/posts/' . $visibleReply, 'threads' => '/t/' . $visible['thread_id'] . '-' . $visible['slug']];
            sort($listed);
            $expected = $filter === 'all' ? array_values($rows) : [$rows[$filter]];
            sort($expected);
            self::assertSame($expected, $listed, $filter);
        }
        self::assertGreaterThan(0, $visibleReply);
        self::assertGreaterThan(0, $hiddenReply);
        self::assertGreaterThan(0, $privateReply);
    }

    public function test_commends_lists_only_externally_commended_public_posts(): void
    {
        [$board, $author] = $this->seedAuthor();
        $reader = $this->makeUser(['username' => 'commend-reader-two']);
        $admired = $this->makeThread($board, $author, 'Externally commended post');
        $selfOnly = $this->makeThread($board, $author, 'Self-commended post');
        $quiet = $this->makeThread($board, $author, 'Uncommended post');
        $admiredOp = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$admired['thread_id']]);
        $selfOp = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$selfOnly['thread_id']]);
        $this->db->run('INSERT INTO reactions (post_id, user_id, emoji, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$admiredOp, (int) $reader['id'], '👍']);
        $this->db->run('INSERT INTO reactions (post_id, user_id, emoji, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$selfOp, (int) $author['id'], '👍']);

        $page = $this->get('/u/galadriel', ['tab' => 'commends']);

        $this->assertStatus(200, $page);
        $this->assertSeeText($page, 'Most commended');
        $this->assertSeeText($page, 'Externally commended post');
        $this->assertDontSeeText($page, 'Self-commended post');
        $this->assertDontSeeText($page, 'Uncommended post');
        unset($quiet);
    }

    public function test_connections_support_search_modes_legacy_routes_and_owner_removal(): void
    {
        [, $author] = $this->seedAuthor();
        $follower = $this->makeUser(['username' => 'lindir', 'display_name' => 'Lindir']);
        $followed = $this->makeUser(['username' => 'celeborn', 'display_name' => 'Celeborn']);
        $follows = new FollowRepository($this->db);
        $follows->follow((int) $follower['id'], (int) $author['id']);
        $follows->follow((int) $author['id'], (int) $followed['id']);
        $this->actingAs($author);

        $followers = $this->get('/u/galadriel', ['tab' => 'connections']);
        $this->assertStatus(200, $followers);
        self::assertStringContainsString('Followers 1', strip_tags(($followers)->body()));
        self::assertStringContainsString('Following 1', strip_tags(($followers)->body()));
        $this->assertSeeText($followers, 'Lindir');
        $this->assertSeeText($followers, '/u/galadriel/followers/' . (int) $follower['id'] . '/remove');
        // The button says "Remove"; every reader hears whom.
        self::assertSame(1, $this->xpath($followers)->query('//button[normalize-space()="Remove Lindir (@lindir)"]')->length);

        $following = $this->get('/u/galadriel', ['tab' => 'connections', 'c' => 'following', 'cq' => 'cele']);
        $this->assertStatus(200, $following);
        $this->assertSeeText($following, 'Celeborn');
        $this->assertDontSeeText($following, 'Lindir');

        $miss = $this->get('/u/galadriel', ['tab' => 'connections', 'cq' => '%']);
        $this->assertStatus(200, $miss);
        $this->assertSeeText($miss, 'Nothing matches');

        $this->assertStatus(200, $this->get('/u/galadriel/followers'));
        $this->assertStatus(200, $this->get('/u/galadriel/following'));
        $removed = $this->post('/u/galadriel/followers/' . (int) $follower['id'] . '/remove');
        $this->assertRedirect($removed, '/u/galadriel/followers');
        self::assertFalse($follows->isFollowing((int) $follower['id'], (int) $author['id']));
    }

    public function test_connections_empty_state_and_privacy_match_legacy_routes(): void
    {
        [, $author] = $this->seedAuthor();
        $viewer = $this->makeUser(['username' => 'connection-viewer']);

        $empty = $this->get('/u/galadriel', ['tab' => 'connections', 'c' => 'following']);
        $this->assertStatus(200, $empty);
        $this->assertSeeText($empty, 'No one here yet');

        $this->db->run("UPDATE users SET profile_visibility = 'members' WHERE id = ?", [(int) $author['id']]);
        $guestGated = $this->get('/u/galadriel', ['tab' => 'connections']);
        $this->assertStatus(200, $guestGated);
        $this->assertSeeText($guestGated, 'signed-in members');

        $this->actingAs($viewer);
        $memberView = $this->get('/u/galadriel', ['tab' => 'connections']);
        $this->assertStatus(200, $memberView);
        $this->assertDontSeeText($memberView, 'signed-in members');

        (new BlockRepository($this->db))->block((int) $author['id'], (int) $viewer['id']);
        $this->assertStatus(404, $this->get('/u/galadriel', ['tab' => 'connections']));
        $this->assertStatus(404, $this->get('/u/galadriel/followers'));
    }

    public function test_community_disabled_hides_community_tabs_and_falls_back_to_overview(): void
    {
        $this->seedAuthor();
        (new SettingRepository($this->db))->set('features', ['community' => false]);

        foreach (['commends', 'connections'] as $tab) {
            $page = $this->get('/u/galadriel', ['tab' => $tab]);
            $this->assertStatus(200, $page);
            $this->assertSeeText($page, 'aria-current="page"');
            $this->assertSeeText($page, 'No public activity yet');
            $this->assertDontSeeText($page, '?tab=commends');
            $this->assertDontSeeText($page, '?tab=connections');
        }
    }

    public function test_unknown_tab_falls_back_to_overview(): void
    {
        $this->seedAuthor();

        $page = $this->get('/u/galadriel', ['tab' => 'not-a-tab']);

        $this->assertStatus(200, $page);
        $this->assertSeeText($page, 'aria-current="page"');
        $this->assertSeeText($page, 'No public activity yet');
    }

    private function xpath(\App\Core\Response $response): \DOMXPath
    {
        $document = new \DOMDocument();
        @$document->loadHTML($response->body());

        return new \DOMXPath($document);
    }

    public function test_guest_invitation_respects_feature_flags_and_message_privacy(): void
    {
        [, $author] = $this->seedAuthor();
        $settings = new SettingRepository($this->db);
        foreach ([
            [true, true, 'members', 'follow Galadriel or send a message'],
            [true, false, 'members', 'follow Galadriel'],
            [false, true, 'everyone', 'send a message to Galadriel'],
            [true, true, 'none', 'follow Galadriel'],
            [false, true, 'none', null],
            [false, false, 'members', null],
        ] as [$community, $dms, $allowDms, $invitation]) {
            $settings->set('features', ['community' => $community, 'dms' => $dms]);
            $this->db->run('UPDATE users SET allow_dms = ? WHERE id = ?', [$allowDms, $author['id']]);
            $page = $this->get('/u/galadriel');
            $this->assertStatus(200, $page);
            $links = $this->xpath($page)->query('//header[contains(@class,"profile-cover")]//a[starts-with(@href,"/login?next=")]');
            self::assertSame($invitation === null ? 0 : 1, $links->length);
            if ($invitation !== null) {
                self::assertSame('/login?next=/u/galadriel', $links->item(0)->getAttribute('href'));
                self::assertSame('Log in to ' . $invitation . '.', trim($links->item(0)->parentNode->textContent));
            }
        }
        $settings->set('features', ['community' => false, 'dms' => true]);
        foreach ([['banned', null], ['suspended', null], ['active', '2999-01-01 00:00:00']] as [$status, $until]) {
            $this->db->run('UPDATE users SET allow_dms = ?, status = ?, suspended_until = ? WHERE id = ?', ['members', $status, $until, $author['id']]);
            $page = $this->get('/u/galadriel');
            $this->assertStatus(200, $page);
            self::assertSame(0, $this->xpath($page)->query('//header[contains(@class,"profile-cover")]//a[starts-with(@href,"/login?next=")]')->length);
        }
    }

    public function test_block_explanation_persists_only_for_the_member_who_blocked(): void
    {
        [, $author] = $this->seedAuthor();
        $viewer = $this->makeUser(['username' => 'profile-viewer']);
        $blocks = new BlockRepository($this->db);
        $this->actingAs($viewer);
        $blocks->block((int) $author['id'], (int) $viewer['id']);
        $otherBlock = $this->get('/u/galadriel');
        $this->assertDontSeeText($otherBlock, 'You blocked');

        $this->assertRedirect($this->post('/u/galadriel/block', ['intent' => 'block']), '/u/galadriel');
        // Check a second GET after the flash was consumed.
        $this->get('/u/galadriel');
        $reloaded = $this->get('/u/galadriel');
        $status = $this->xpath($reloaded)->query('//header[contains(@class,"profile-cover")]//p[@role="status" and contains(.,"You blocked")]');
        self::assertSame(1, $status->length);
        self::assertStringContainsString('Galadriel', $status->item(0)->textContent);
        self::assertStringContainsString('Neither of you can follow or message the other.', $status->item(0)->textContent);
        self::assertSame(0, $this->xpath($reloaded)->query('//header[contains(@class,"profile-cover")]//a[starts-with(@href,"/messages/new")]')->length);
    }

    public function test_remove_follower_buttons_name_the_target_on_both_surfaces(): void
    {
        [, $author] = $this->seedAuthor();
        $follows = new FollowRepository($this->db);
        foreach (['lindir', 'erestor'] as $name) {
            $follower = $this->makeUser(['username' => $name, 'display_name' => 'Same <Name>']);
            $follows->follow((int) $follower['id'], (int) $author['id']);
        }
        $this->actingAs($author);
        foreach ([['/u/galadriel', ['tab' => 'connections']], ['/u/galadriel/followers', []]] as [$route, $query]) {
            $page = $this->get($route, $query);
            $this->assertStatus(200, $page);
            $buttons = $this->xpath($page)->query('//form[contains(@action,"/followers/")]/button');
            self::assertSame(2, $buttons->length);
            $labels = [];
            foreach ($buttons as $button) {
                $labels[] = trim($button->textContent);
            }
            foreach (['lindir', 'erestor'] as $name) {
                self::assertContains('Remove Same <Name> (@' . $name . ')', $labels);
            }
        }
    }

    public function test_most_active_in_speaks_a_singular_or_plural_post_unit(): void
    {
        [$board, $author] = $this->seedAuthor();
        $hearth = $this->makeBoard($this->makeCategory('Hearthside'), ['slug' => 'hearth', 'name' => 'Hearth']);
        $this->makeThread($board, $author, 'The only counsel topic');
        $this->makeThread($hearth, $author, 'First hearth topic');
        $this->makeThread($hearth, $author, 'Second hearth topic');

        // The unit is visually hidden, so only a screen reader hears it: one post is not "1 posts".
        $boards = $this->xpath($this->get('/u/galadriel'));
        foreach (['Hearth' => '2 posts', 'Counsel' => '1 post'] as $name => $count) {
            $row = '//ul[contains(@class,"profile-active-boards")]/li[a="' . $name . '"]';
            self::assertSame($count, $boards->evaluate('normalize-space(' . $row . '/span)'));
        }
    }

    /** @return array<string,string> row title => the commend figure rendered beside it */
    private function rowCommends(\App\Core\Response $response): array
    {
        $counts = [];
        foreach ($this->xpath($response)->query('//li[contains(@class,"profile-row")]') as $row) {
            $title = (new \DOMXPath($row->ownerDocument))->query('.//a[contains(@class,"profile-row-title")]', $row)->item(0);
            $count = (new \DOMXPath($row->ownerDocument))->query('.//span[contains(@class,"profile-row-commends")]', $row)->item(0);
            if ($title !== null && $count !== null) {
                $counts[trim($title->textContent)] = trim($count->textContent);
            }
        }

        return $counts;
    }

    public function test_profile_counts_open_connections_and_excerpts_use_rendered_text(): void
    {
        [$board, $author] = $this->seedAuthor();
        $this->db->run('UPDATE users SET bio = ? WHERE id = ?', ['Keeper of the lamps.', (int) $author['id']]);
        $this->makeThread($board, $author, 'Rendered excerpt topic', 'A **bold claim** and a [record](https://example.com/record).');

        $page = $this->get('/u/galadriel');
        $this->assertStatus(200, $page);
        $this->assertSeeText($page, 'href="/u/galadriel?tab=connections"');
        $this->assertSeeText($page, 'href="/u/galadriel?tab=connections&amp;c=following"');
        $this->assertDontSeeText($page, 'href="/u/galadriel/followers"');
        $this->assertDontSeeText($page, 'href="/u/galadriel/following"');
        self::assertMatchesRegularExpression('#<link rel="canonical" href="[^"]*/u/galadriel">#', $page->body());
        self::assertMatchesRegularExpression('#<meta name="description" content="Galadriel \(@galadriel\) — Keeper of the lamps\.">#', $page->body());

        foreach (['posts', 'threads'] as $tab) {
            $list = $this->get('/u/galadriel', ['tab' => $tab]);
            $this->assertSeeText($list, 'A bold claim and a record.');
            $this->assertDontSeeText($list, '**bold claim**');
            $this->assertDontSeeText($list, 'example.com');
            self::assertMatchesRegularExpression('#<link rel="canonical" href="[^"]*/u/galadriel">#', $list->body());
        }
    }

    public function test_excerpts_render_a_blank_cache_from_the_markdown(): void
    {
        [$board, $author] = $this->seedAuthor();
        $topic = $this->makeThread($board, $author, 'Uncached excerpt topic', 'Words **kept** without a cache.');
        $this->db->run('UPDATE posts SET body_html = NULL WHERE thread_id = ?', [$topic['thread_id']]);

        foreach ([['tab' => 'posts'], ['tab' => 'threads']] as $query) {
            $page = $this->get('/u/galadriel', $query);
            $this->assertSeeText($page, 'Words kept without a cache.');
            $this->assertDontSeeText($page, '**kept**');
        }
    }

    public function test_commend_figures_count_only_other_members(): void
    {
        [$board, $author] = $this->seedAuthor();
        $first = $this->makeUser(['username' => 'first-reader']);
        $second = $this->makeUser(['username' => 'second-reader']);
        $topic = $this->makeThread($board, $author, 'Counted topic');
        $op = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$topic['thread_id']]);
        foreach ([[(int) $author['id'], '👍'], [(int) $first['id'], '👍'], [(int) $second['id'], '🎉']] as [$reactor, $emoji]) {
            $this->db->run('INSERT INTO reactions (post_id, user_id, emoji, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$op, $reactor, $emoji]);
        }

        self::assertSame(['Counted topic' => '2 commends'], $this->rowCommends($this->get('/u/galadriel', ['tab' => 'threads'])));
        self::assertSame(['Counted topic' => '2 commends'], $this->rowCommends($this->get('/u/galadriel', ['tab' => 'posts', 'sort' => 'commends'])));
        // The overview lists the topic, and its opening post not a second time.
        self::assertSame(1, $this->xpath($this->get('/u/galadriel'))->query('//section[@id="recent-activity"]//li')->length);
        $commends = $this->xpath($this->get('/u/galadriel', ['tab' => 'commends']));
        self::assertSame('2 commends', trim($commends->query('//span[contains(@class,"profile-commend-count")]')->item(0)->textContent));
    }

    public function test_commends_empty_state_sits_under_its_section_heading(): void
    {
        $this->seedAuthor();

        $page = $this->get('/u/galadriel', ['tab' => 'commends']);

        $this->assertSeeText($page, '<h3>No commended posts yet.</h3>');
        self::assertSame(1, $this->xpath($page)->query('//section[contains(@class,"profile-commend-list")]/h2')->length);
    }

    public function test_block_asks_before_it_commits_and_applies_its_intent_once(): void
    {
        [, $author] = $this->seedAuthor();
        $blocker = $this->makeUser(['username' => 'blocker']);
        $follows = new FollowRepository($this->db);
        $blocks = new BlockRepository($this->db);
        $follows->follow((int) $blocker['id'], (int) $author['id']);
        $this->actingAs($blocker);

        $page = $this->get('/u/galadriel');
        $this->assertSeeText($page, 'can no longer message you or mention you');
        $this->assertSeeText($page, 'data-copy-status');
        $xpath = $this->xpath($page);
        // The only block form on the page is the confirmation step.
        self::assertSame(1, $xpath->query('//form[@action="/u/galadriel/block"]')->length);
        self::assertSame(1, $xpath->query('//details[@class="profile-block"]/form[@action="/u/galadriel/block"][.//input[@name="intent" and @value="block"]][.//button[normalize-space()="Block @galadriel"]]')->length);

        // A double submit, or a stale tab's confirmation, never undoes a block.
        $this->assertRedirect($this->post('/u/galadriel/block', ['intent' => 'block']), '/u/galadriel');
        $this->assertRedirect($this->post('/u/galadriel/block', ['intent' => 'block']), '/u/galadriel');
        self::assertTrue($blocks->blocks((int) $blocker['id'], (int) $author['id']));
        self::assertFalse($follows->isFollowing((int) $blocker['id'], (int) $author['id']));

        $blocked = $this->get('/u/galadriel');
        $this->assertSeeText($blocked, '>Unblock<');
        $this->assertDontSeeText($blocked, 'Block @galadriel');
        self::assertSame(1, $this->xpath($blocked)->query('//form[@action="/u/galadriel/block"][.//input[@name="intent" and @value="unblock"]]')->length);

        $this->post('/u/galadriel/block', ['intent' => 'unblock']);
        $this->post('/u/galadriel/block', ['intent' => 'unblock']);
        self::assertFalse($blocks->blocks((int) $blocker['id'], (int) $author['id']));

        // A form that sends no intent (an older cached page) still toggles.
        $this->post('/u/galadriel/block');
        self::assertTrue($blocks->blocks((int) $blocker['id'], (int) $author['id']));
        $this->assertRedirect($this->post('/u/galadriel/block', ['return' => "/\t/evil.example"]), '/u/galadriel');
        self::assertFalse($blocks->blocks((int) $blocker['id'], (int) $author['id']));

        // The block list's Unblock names its intent too: a double submit stays unblocked.
        $blocks->block((int) $blocker['id'], (int) $author['id']);
        $settings = $this->xpath($this->get('/settings/blocks'));
        self::assertSame(1, $settings->query('//form[@action="/u/galadriel/block"][.//input[@name="intent" and @value="unblock"]]')->length);
        $this->post('/u/galadriel/block', ['intent' => 'unblock', 'return' => '/settings/blocks']);
        $this->assertRedirect($this->post('/u/galadriel/block', ['intent' => 'unblock', 'return' => '/settings/blocks']), '/settings/blocks');
        self::assertFalse($blocks->blocks((int) $blocker['id'], (int) $author['id']));
    }

    public function test_connections_page_past_the_first_screen_and_honor_a_local_return(): void
    {
        [, $author] = $this->seedAuthor();
        $follows = new FollowRepository($this->db);
        $first = null;
        for ($i = 1; $i <= 21; $i++) {
            $follower = $this->makeUser(['username' => sprintf('follower%02d', $i), 'display_name' => sprintf('Followers Fan %02d', $i)]);
            $follows->follow((int) $follower['id'], (int) $author['id']);
            $first ??= $follower;
        }
        self::assertNotNull($first);
        $this->actingAs($author);

        $firstPage = $this->get('/u/galadriel', ['tab' => 'connections']);
        self::assertStringContainsString('Page 1 of 2', strip_tags(($firstPage)->body()));
        $this->assertSeeText($firstPage, 'Followers Fan 21');
        $this->assertDontSeeText($firstPage, 'Followers Fan 01');

        $secondPage = $this->get('/u/galadriel', ['tab' => 'connections', 'page' => '2']);
        self::assertStringContainsString('Page 2 of 2', strip_tags(($secondPage)->body()));
        $this->assertSeeText($secondPage, 'Followers Fan 01');
        $this->assertDontSeeText($secondPage, 'Followers Fan 21');
        $this->assertSeeText($secondPage, 'name="return" value="/u/galadriel?tab=connections&amp;page=2"');
        self::assertStringContainsString('Page 2 of 2', strip_tags(($this->get('/u/galadriel', ['tab' => 'connections', 'page' => '99']))->body()));

        // A search for the word "followers" is a search, not the default mode.
        $search = $this->get('/u/galadriel', ['tab' => 'connections', 'cq' => 'followers']);
        self::assertStringContainsString('Page 1 of 2', strip_tags(($search)->body()));
        $this->assertSeeText($search, 'href="/u/galadriel?tab=connections&amp;cq=followers&amp;page=2"');

        $legacy = $this->get('/u/galadriel/followers', ['page' => '2']);
        self::assertStringContainsString('Page 2 of 2', strip_tags(($legacy)->body()));
        $this->assertSeeText($legacy, 'Followers Fan 01');
        self::assertSame('@follower01 · 0 reputation', $this->xpath($legacy)->evaluate('normalize-space(//span[@class="person-facts"])'));
        $this->assertSeeText($legacy, 'name="return" value="/u/galadriel/followers?page=2"');
        self::assertMatchesRegularExpression('#<link rel="canonical" href="[^"]*/u/galadriel">#', $legacy->body());

        $removed = $this->post('/u/galadriel/followers/' . (int) $first['id'] . '/remove', [
            'return' => '/u/galadriel?tab=connections&page=2',
        ]);
        $this->assertRedirect($removed, '/u/galadriel?tab=connections&page=2');
        self::assertFalse($follows->isFollowing((int) $first['id'], (int) $author['id']));

        foreach (['https://evil.example/phish', '//evil.example', "/\t/evil.example", '/\\evil.example'] as $offSite) {
            $next = $this->makeUser();
            $follows->follow((int) $next['id'], (int) $author['id']);
            $rejected = $this->post('/u/galadriel/followers/' . (int) $next['id'] . '/remove', ['return' => $offSite]);
            $this->assertRedirect($rejected, '/u/galadriel/followers');
        }
    }

    public function test_following_pages_on_the_tab_and_the_standalone_list(): void
    {
        [, $author] = $this->seedAuthor();
        $follows = new FollowRepository($this->db);
        for ($i = 1; $i <= 21; $i++) {
            $followed = $this->makeUser(['username' => sprintf('followed%02d', $i), 'display_name' => sprintf('Followed %02d', $i)]);
            $follows->follow((int) $author['id'], (int) $followed['id']);
        }

        $tab = $this->get('/u/galadriel', ['tab' => 'connections', 'c' => 'following', 'page' => '2']);
        self::assertStringContainsString('Page 2 of 2', strip_tags(($tab)->body()));
        $this->assertSeeText($tab, 'Followed 01');
        $this->assertDontSeeText($tab, 'Followed 21');
        $this->assertSeeText($tab, 'href="/u/galadriel?tab=connections&amp;c=following"');

        $legacy = $this->get('/u/galadriel/following');
        self::assertStringContainsString('Page 1 of 2', strip_tags(($legacy)->body()));
        $this->assertSeeText($legacy, 'Followed 21');
        $this->assertDontSeeText($legacy, 'Followed 01');
    }

    public function test_guest_connection_lists_leave_out_members_only_accounts(): void
    {
        [, $author] = $this->seedAuthor();
        $follows = new FollowRepository($this->db);
        $open = $this->makeUser(['username' => 'lindir', 'display_name' => 'Lindir']);
        $private = $this->makeUser(['username' => 'celebrian', 'display_name' => 'Celebrian']);
        $privateFollowed = $this->makeUser(['username' => 'arwen', 'display_name' => 'Arwen']);
        $this->db->run("UPDATE users SET profile_visibility = 'members' WHERE id IN (?, ?)", [(int) $private['id'], (int) $privateFollowed['id']]);
        $follows->follow((int) $open['id'], (int) $author['id']);
        $follows->follow((int) $private['id'], (int) $author['id']);
        $follows->follow((int) $author['id'], (int) $privateFollowed['id']);

        $guestTab = $this->get('/u/galadriel', ['tab' => 'connections']);
        $this->assertSeeText($guestTab, 'Lindir');
        $this->assertDontSeeText($guestTab, 'celebrian');
        // A guest's counts agree with the people a guest is shown.
        self::assertStringContainsString('Followers 1', strip_tags(($guestTab)->body()));
        self::assertStringContainsString('Following 0', strip_tags(($guestTab)->body()));
        $this->assertSeeText($this->get('/u/galadriel', ['tab' => 'connections', 'c' => 'following']), 'No one here yet');
        $this->assertSeeText($this->get('/u/galadriel', ['tab' => 'connections', 'cq' => 'celeb']), 'Nothing matches');
        $this->assertDontSeeText($this->get('/u/galadriel', ['tab' => 'connections', 'c' => 'following']), 'arwen');
        $guestLegacy = $this->get('/u/galadriel/followers');
        $this->assertSeeText($guestLegacy, 'Lindir');
        $this->assertDontSeeText($guestLegacy, 'celebrian');
        $this->assertDontSeeText($this->get('/u/galadriel/following'), 'arwen');

        $this->actingAs($this->makeUser(['username' => 'signed-in-reader']));
        $memberTab = $this->get('/u/galadriel', ['tab' => 'connections']);
        $this->assertSeeText($memberTab, 'Celebrian');
        self::assertStringContainsString('Followers 2', strip_tags(($memberTab)->body()));
        self::assertStringContainsString('Following 1', strip_tags(($memberTab)->body()));
        $this->assertSeeText($this->get('/u/galadriel', ['tab' => 'connections', 'c' => 'following']), 'Arwen');
        $this->assertSeeText($this->get('/u/galadriel/followers'), 'Celebrian');
    }

    public function test_standalone_empty_list_names_what_will_appear(): void
    {
        $this->seedAuthor();

        $followers = $this->get('/u/galadriel/followers');
        $this->assertSeeText($followers, 'No followers yet.');
        $this->assertSeeText($followers, 'When members follow Galadriel, they will be listed here.');
        $this->assertSeeText($this->get('/u/galadriel/following'), 'Galadriel is not following anyone yet.');
    }

    public function test_profile_pages_skip_the_composer_script(): void
    {
        [$board, $author] = $this->seedAuthor();
        $this->makeUser(['username' => 'gated-seat']);
        $this->db->run("UPDATE users SET profile_visibility = 'members' WHERE username = 'gated-seat'");
        $composer = '#/assets/(?:dist/)?composer[-.]#';

        // Use the editor as the positive control; the directory has no composer.
        $this->actingAs($author);
        self::assertMatchesRegularExpression($composer, $this->get('/compose', ['board' => $board['slug']])->body());
        $this->logoutClient();
        foreach (['/u/galadriel', '/u/galadriel/followers', '/u/galadriel/following', '/u/gated-seat'] as $path) {
            self::assertDoesNotMatchRegularExpression($composer, $this->get($path)->body(), $path);
        }
    }

    public function test_gated_profile_is_not_indexed(): void
    {
        $author = $this->makeUser(['username' => 'gated-seat']);
        $this->db->run("UPDATE users SET profile_visibility = 'members' WHERE id = ?", [(int) $author['id']]);

        foreach (['/u/gated-seat', '/u/gated-seat/followers'] as $path) {
            $page = $this->get($path);
            $this->assertSeeText($page, 'name="robots" content="noindex, nofollow"');
            $this->assertSeeText($page, 'content="This profile is visible to signed-in members."');
            self::assertMatchesRegularExpression('#<link rel="canonical" href="[^"]*/u/gated-seat">#', $page->body());
        }

        // A member's own view of a members-only profile is not for an index either.
        $this->actingAs($this->makeUser(['username' => 'gated-reader']));
        $memberView = $this->get('/u/gated-seat');
        $this->assertDontSeeText($memberView, 'visible to signed-in members');
        $this->assertSeeText($memberView, 'name="robots" content="noindex, nofollow"');
        $this->makeUser(['username' => 'open-seat']);
        $this->assertDontSeeText($this->get('/u/open-seat'), 'noindex');
    }
}
