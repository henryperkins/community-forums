<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\BoardMemberRepository;
use App\Repository\BoardModeratorRepository;
use App\Repository\ReactionRepository;
use App\Repository\SettingRepository;
use App\Service\ReactionService;
use App\Service\RepairService;
use Tests\Support\TestCase;

/**
 * Reactions + reaction-derived reputation (P2-02). Covers the acceptance
 * scenarios: reaction retry/idempotency, self-reaction = 0 rep, delete adjusts
 * reputation, and the write gate.
 */
final class AppReactionTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->makeAdmin(); // initialise the app so the setup gate doesn't intercept HTTP routes
    }

    /** @return array{author:array<string,mixed>, board:array<string,mixed>, thread:array{thread_id:int,slug:string}, op_id:int} */
    private function scenario(): array
    {
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $author, 'React to me', 'Opening post.');
        $opId = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$thread['thread_id']]);
        return compact('author', 'board', 'thread') + ['op_id' => $opId];
    }

    private function reputation(int $userId): int
    {
        return (int) $this->db->fetchValue('SELECT reputation FROM users WHERE id = ?', [$userId]);
    }

    private function reactionRows(int $postId): int
    {
        return (int) $this->db->fetchValue('SELECT COUNT(*) FROM reactions WHERE post_id = ?', [$postId]);
    }

    public function testReactionFromAnotherUserTogglesReputation(): void
    {
        $s = $this->scenario();
        $fan = $this->makeUser();
        $this->actingAs($fan);

        $r = $this->post('/posts/' . $s['op_id'] . '/react', ['emoji' => '👍']);
        $this->assertRedirect($r);
        self::assertSame(1, $this->reactionRows($s['op_id']));
        self::assertSame(1, $this->reputation((int) $s['author']['id']), 'received reaction grants +1');

        // Toggling the same emoji removes it and the reputation.
        $this->post('/posts/' . $s['op_id'] . '/react', ['emoji' => '👍']);
        self::assertSame(0, $this->reactionRows($s['op_id']));
        self::assertSame(0, $this->reputation((int) $s['author']['id']));
    }

    public function testSelfReactionContributesZeroReputation(): void
    {
        $s = $this->scenario();
        $this->actingAs($s['author']);

        $this->post('/posts/' . $s['op_id'] . '/react', ['emoji' => '🎉']);
        self::assertSame(1, $this->reactionRows($s['op_id']), 'self-reaction may exist');
        self::assertSame(0, $this->reputation((int) $s['author']['id']), 'but never grants the author reputation');
    }

    public function testToggleIsIdempotentAndNeverDuplicates(): void
    {
        $s = $this->scenario();
        $fan = $this->makeUser();
        $repo = new ReactionRepository($this->db);

        self::assertSame('added', $repo->toggle($s['op_id'], (int) $fan['id'], '👍'));
        self::assertSame(1, $this->reactionRows($s['op_id']));
        self::assertSame('removed', $repo->toggle($s['op_id'], (int) $fan['id'], '👍'));
        self::assertSame(0, $this->reactionRows($s['op_id']));

        // Distinct emoji accumulate; same emoji never duplicates.
        $repo->toggle($s['op_id'], (int) $fan['id'], '👍');
        $repo->toggle($s['op_id'], (int) $fan['id'], '❤️');
        self::assertSame(2, $this->reactionRows($s['op_id']));
        $counts = $repo->countsForPost($s['op_id']);
        self::assertCount(2, $counts);
        self::assertSame(1, $counts['👍']);
        self::assertSame(1, $counts['❤️']);
    }

    public function testSupplementaryEmojiToggleIndependentlyAndKeepReputationInSync(): void
    {
        $s = $this->scenario();
        $this->actingAs($this->makeUser());
        $url = '/posts/' . $s['op_id'] . '/react';

        foreach (['👍', '🎉'] as $emoji) {
            $response = $this->post($url, ['emoji' => $emoji, 'format' => 'json']);
            $this->assertStatus(200, $response);
            $data = json_decode($response->body(), true, 512, JSON_THROW_ON_ERROR);
            self::assertSame('added', $data['state']);
        }
        self::assertEquals(['👍' => 1, '🎉' => 1], $data['counts']);
        self::assertSame(2, $this->reputation((int) $s['author']['id']));

        $response = $this->post($url, ['emoji' => '🎉', 'format' => 'json']);
        $this->assertStatus(200, $response);
        $data = json_decode($response->body(), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('removed', $data['state']);
        self::assertSame(['👍' => 1], $data['counts']);
        self::assertSame(1, $this->reputation((int) $s['author']['id']));

        (new RepairService($this->db))->repairReputation();
        self::assertSame(1, $this->reputation((int) $s['author']['id']));
    }

    public function testDisallowedEmojiIsRejected(): void
    {
        $s = $this->scenario();
        $fan = $this->makeUser();
        $this->actingAs($fan);

        $r = $this->post('/posts/' . $s['op_id'] . '/react', ['emoji' => '💀', 'format' => 'json']);
        $this->assertStatus(422, $r);
        self::assertSame(0, $this->reactionRows($s['op_id']));
    }

    public function testDeletingReactedPostRemovesReputation(): void
    {
        $s = $this->scenario();
        $fan = $this->makeUser();
        // Author writes a reply; the fan reacts to it (the reply earns rep).
        $replyId = $this->posting()->reply($this->userEntity($s['author']), $s['thread']['thread_id'], ['body' => 'A reply that gets a reaction.']);
        (new ReactionRepository($this->db))->toggle($replyId, (int) $fan['id'], '🔥');
        (new RepairService($this->db))->repairReputation();
        self::assertSame(1, $this->reputation((int) $s['author']['id']));

        // Author deletes the reacted reply → reputation recomputes downward.
        $this->actingAs($s['author']);
        $this->post('/posts/' . $replyId . '/delete', ['confirm' => '1']);
        self::assertSame(0, $this->reputation((int) $s['author']['id']));
    }

    public function testSuspendedUserCannotReact(): void
    {
        $s = $this->scenario();
        $suspended = $this->makeUser(['status' => 'suspended']);
        $this->actingAs($suspended);

        $r = $this->post('/posts/' . $s['op_id'] . '/react', ['emoji' => '👍']);
        $this->assertStatus(403, $r);
        self::assertSame(0, $this->reactionRows($s['op_id']));
    }

    public function testReactionJsonReturnsState(): void
    {
        $s = $this->scenario();
        $fan = $this->makeUser();
        $this->actingAs($fan);

        $r = $this->post('/posts/' . $s['op_id'] . '/react', ['emoji' => '💯', 'format' => 'json']);
        $this->assertStatus(200, $r);
        $data = json_decode($r->body(), true);
        self::assertTrue($data['ok']);
        self::assertSame('added', $data['state']);
        self::assertSame(1, $data['counts']['💯']);
    }

    public function testPrivateBoardMemberCanReactAndStarButOutsiderCannot(): void
    {
        // A private-board member can read/post, so engagement must work for them
        // too — the gate must resolve membership, not fail closed (ENG-1).
        $members = new \App\Repository\BoardMemberRepository($this->db);
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory(), ['visibility' => 'private']);
        $members->add((int) $board['id'], (int) $author['id'], null); // author must belong to post the OP
        $thread = $this->makeThread($board, $author, 'Members only', 'Opening post.');
        $opId = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$thread['thread_id']]);

        $fan = $this->makeUser();
        $members->add((int) $board['id'], (int) $fan['id'], null);
        $this->actingAs($fan);

        // React (service path) and star (controller path) both succeed for a member.
        $this->assertRedirect($this->post('/posts/' . $opId . '/react', ['emoji' => '👍']));
        self::assertSame(1, $this->reactionRows($opId));
        self::assertSame(1, $this->reputation((int) $author['id']));
        $this->assertRedirect($this->post('/t/' . $thread['thread_id'] . '/star'));

        // A non-member is still blocked (404, no existence leak, no rep change).
        $outsider = $this->makeUser();
        $this->actingAs($outsider);
        $blocked = $this->post('/posts/' . $opId . '/react', ['emoji' => '❤️', 'format' => 'json']);
        $this->assertStatus(404, $blocked);
        self::assertSame(1, $this->reactionRows($opId), 'outsider reaction is rejected');
    }

    public function testThreadNamesIconGesturesForAssistiveTechnology(): void
    {
        $s = $this->scenario();
        $fan = $this->makeUser();
        $this->actingAs($fan);
        $this->assertRedirect($this->post('/posts/' . $s['op_id'] . '/react', ['emoji' => '👍']));

        $page = $this->get('/t/' . $s['thread']['thread_id'] . '-' . $s['thread']['slug']);
        $this->assertStatus(200, $page);
        $html = $page->body();

        self::assertStringContainsString('class="reaction-name sr-only">Commend</span>', $html);
        self::assertStringContainsString('icon-commend-star', $html);
        self::assertStringNotContainsString('reaction-bare', $html);
        // Picker choices expose their names before activation on touch as well.
        self::assertStringContainsString('class="reaction-name">Fire</span>', $html);
        self::assertStringContainsString('class="reaction-name">Agree</span>', $html);
        self::assertStringContainsString('class="reaction-name">Insightful</span>', $html);
        foreach (['Kindled', 'Seconded', 'Illuminating'] as $retired) {
            self::assertStringNotContainsString('>' . $retired . '</span>', $html);
        }
        self::assertStringContainsString('icon-flame', $html);
        // Agree draws its own 20px Checkmark, like its neighbours, not the
        // 16px one other controls share.
        self::assertMatchesRegularExpression('~value="💯">.{0,400}?<svg class="icon icon-seconded"~su', $html);
        self::assertDoesNotMatchRegularExpression('~value="💯">.{0,400}?icon-check\b~su', $html);
        self::assertStringContainsString('icon-lightbulb', $html);
        self::assertStringContainsString('name="emoji" value="👍"', $html);
    }

    public function testStaticReactionsKeepVisibleGestureNamesWithoutReactorIdentities(): void
    {
        $s = $this->scenario();
        $fan = $this->makeUser(['username' => 'staticprivatereactor', 'profile_visibility' => 'members']);
        $repo = new ReactionRepository($this->db);
        foreach (\App\Service\ReactionService::ALLOWED as $emoji) {
            $repo->toggle($s['op_id'], (int) $fan['id'], $emoji);
        }

        $viewers = [
            'guest' => null,
            'suspended' => $this->makeUser(['status' => 'suspended']),
            'banned' => $this->makeUser(['status' => 'banned']),
        ];
        foreach ($viewers as $state => $viewer) {
            if ($viewer === null) {
                $this->logoutClient();
            } else {
                $this->actingAs($viewer);
            }
            $page = $this->get('/t/' . $s['thread']['thread_id'] . '-' . $s['thread']['slug']);
            $this->assertStatus(200, $page);
            $html = $page->body();
            $dom = new \DOMDocument();
            @$dom->loadHTML($html);
            $xpath = new \DOMXPath($dom);
            $tray = '//article[@id="p' . $s['op_id'] . '"]//div[@class="reactions"]';
            $labels = $xpath->query($tray . '//span[@class="reaction reaction-static"]/span[@class="reaction-name"]');
            self::assertCount(9, $labels, $state . ' sees all built-in gesture names');
            self::assertEqualsCanonicalizing(
                array_values(\App\Service\ReactionService::LABELS),
                array_map(static fn (\DOMNode $label): string => $label->textContent, iterator_to_array($labels)),
            );
            self::assertSame(0, $xpath->query($tray . '//button | ' . $tray . '//form')->length, $state . ' gets aggregate-only chips');
            self::assertStringNotContainsString('reaction-tip', $html);
            self::assertStringNotContainsString('staticprivatereactor', $html);
        }
    }

    public function testReactionNamesAreNewestCappedAndFilteredWithoutChangingCounts(): void
    {
        $s = $this->scenario();
        $viewer = $this->makeUser();
        $repo = new ReactionRepository($this->db);
        $names = [];
        for ($i = 0; $i < 8; $i++) {
            $fan = $this->makeUser(['username' => 'reactor' . $i]);
            $names[] = $fan['username'];
            $repo->toggle($s['op_id'], (int) $fan['id'], '👍');
        }
        $blocked = $this->makeUser(['username' => 'blockedreactor']);
        $blocks = new \App\Repository\BlockRepository($this->db);
        $blocks->block((int) $blocked['id'], (int) $viewer['id']);
        $repo->toggle($s['op_id'], (int) $blocked['id'], '👍');
        $otherBlocked = $this->makeUser(['username' => 'otherblockedreactor']);
        $blocks->block((int) $viewer['id'], (int) $otherBlocked['id']);
        $repo->toggle($s['op_id'], (int) $otherBlocked['id'], '👍');
        $inactive = $this->makeUser(['username' => 'inactivereactor', 'status' => 'banned']);
        $repo->toggle($s['op_id'], (int) $inactive['id'], '👍');
        $repo->toggle($s['op_id'], (int) $viewer['id'], '👍');

        $this->actingAs($viewer);
        $response = $this->post('/posts/' . $s['op_id'] . '/react', ['emoji' => '👍', 'format' => 'json']);
        $this->assertStatus(200, $response);
        $data = json_decode($response->body(), true);
        self::assertArrayHasKey('reactors', $data);
        self::assertSame(array_slice(array_reverse($names), 0, 6), $data['reactors']);
        self::assertSame(11, $data['counts']['👍'], 'hidden names remain in aggregate counts');

        $html = $this->get('/t/' . $s['thread']['thread_id'] . '-' . $s['thread']['slug'])->body();
        self::assertStringContainsString('@reactor7, @reactor6, @reactor5, @reactor4, @reactor3, @reactor2 and 5 others', $html);
        self::assertStringNotContainsString('blockedreactor', $html);
        self::assertStringNotContainsString('inactivereactor', $html);
    }

    public function testPrivateBoardReactionNamesExcludeFormerMembers(): void
    {
        $members = new \App\Repository\BoardMemberRepository($this->db);
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory(), ['visibility' => 'private']);
        $members->add((int) $board['id'], (int) $author['id'], null);
        $thread = $this->makeThread($board, $author);
        $postId = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ?', [$thread['thread_id']]);
        $former = $this->makeUser(['username' => 'formerreactor']);
        $admin = $this->makeAdmin(['username' => 'adminreactor']);
        $repo = new ReactionRepository($this->db);
        $repo->toggle($postId, (int) $former['id'], '👍');
        $repo->toggle($postId, (int) $admin['id'], '👍');
        $this->actingAs($author);
        $response = $this->post('/posts/' . $postId . '/react', ['emoji' => '👍', 'format' => 'json']);
        $this->assertStatus(200, $response);
        $data = json_decode($response->body(), true);
        self::assertArrayHasKey('reactors', $data);
        self::assertSame(['adminreactor'], $data['reactors']);
        self::assertSame(3, $data['counts']['👍']);
        $html = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug'])->body();
        self::assertStringContainsString('You, @adminreactor and 1 other', $html);
        self::assertStringNotContainsString('formerreactor', $html);
    }

    public function testReactionNamesFollowTheEffectiveSuspensionState(): void
    {
        $s = $this->scenario();
        $repo = new ReactionRepository($this->db);
        // Mirrors User::isActive(): an elapsed timed suspension names its member
        // again, while current and indefinite suspensions only count.
        $restored = $this->makeUser(['username' => 'restoredreactor', 'status' => 'suspended',
            'suspended_until' => gmdate('Y-m-d H:i:s', time() - 3600)]);
        $current = $this->makeUser(['username' => 'currentreactor', 'status' => 'suspended',
            'suspended_until' => gmdate('Y-m-d H:i:s', time() + 3600)]);
        $indefinite = $this->makeUser(['username' => 'indefinitereactor', 'status' => 'suspended']);
        foreach ([$indefinite, $current, $restored] as $fan) {
            $repo->toggle($s['op_id'], (int) $fan['id'], '👍');
        }

        $this->actingAs($s['author']);
        $response = $this->post('/posts/' . $s['op_id'] . '/react', ['emoji' => '👍', 'format' => 'json']);
        $this->assertStatus(200, $response);
        $data = json_decode($response->body(), true);
        self::assertSame(['restoredreactor'], $data['reactors']);
        self::assertSame(4, $data['counts']['👍']);
        $html = $this->get('/t/' . $s['thread']['thread_id'] . '-' . $s['thread']['slug'])->body();
        self::assertStringContainsString('You, @restoredreactor and 2 others', $html);
        self::assertStringNotContainsString('currentreactor', $html);
        self::assertStringNotContainsString('indefinitereactor', $html);
    }

    public function testNativeTogglesSkipTheJsonSummaryReads(): void
    {
        $s = $this->scenario();
        $this->actingAs($s['author']);
        $this->get('/t/' . $s['thread']['thread_id'] . '-' . $s['thread']['slug']); // settle the session first
        $path = '/posts/' . $s['op_id'] . '/react';
        $queries = function (array $fields) use ($path): int {
            $before = $this->db->metrics()['queries'];
            $response = $this->post($path, $fields);
            self::assertContains($response->status(), [200, 303]);
            return $this->db->metrics()['queries'] - $before;
        };
        // A self-reaction has no reputation, notification or badge side effects,
        // so each pair below performs the same toggle. JSON pays two reads for
        // its counts and reactor names; the native path pays two for the post's
        // page in its redirect, and must not also pay for the unused summary.
        $nativeAdd = $queries(['emoji' => '👍']);
        $nativeRemove = $queries(['emoji' => '👍']);
        $jsonAdd = $queries(['emoji' => '👍', 'format' => 'json']);
        $jsonRemove = $queries(['emoji' => '👍', 'format' => 'json']);
        self::assertSame($jsonAdd, $nativeAdd);
        self::assertSame($jsonRemove, $nativeRemove);
        self::assertSame(0, $this->reactionRows($s['op_id']));
    }

    public function testReactorNamesAreReadOnlyForViewersWhoSeeThem(): void
    {
        $board = $this->makeBoard($this->makeCategory());
        $author = $this->makeUser();
        $reactor = $this->makeUser(['username' => 'unseenreactor']);
        // One reaction adds exactly the batched names read for a member who can
        // see the tip; a viewer who cannot write is shown no names, so skips it.
        // Each viewer is measured on its own topic with nothing in between.
        foreach ([[$this->makeUser(), 1, true], [$this->makeUser(['status' => 'suspended']), 0, false]] as [$viewer, $extra, $named]) {
            $thread = $this->makeThread($board, $author);
            $path = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];
            $postId = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$thread['thread_id']]);
            $this->actingAs($viewer);
            $this->get($path); // settle the session first
            $before = $this->db->metrics()['queries'];
            $this->get($path);
            $quiet = $this->db->metrics()['queries'] - $before;
            (new ReactionRepository($this->db))->toggle($postId, (int) $reactor['id'], '👍');
            $before = $this->db->metrics()['queries'];
            $html = $this->get($path)->body();
            self::assertSame($quiet + $extra, $this->db->metrics()['queries'] - $before);
            self::assertSame($named, str_contains($html, '@unseenreactor'));
        }
    }

    public function testThreadRendersOneEmptyReactionAnnouncerOnlyWithEngagement(): void
    {
        $s = $this->scenario();
        $this->actingAs($s['author']);
        $path = '/t/' . $s['thread']['thread_id'] . '-' . $s['thread']['slug'];
        // Enhanced failures write into this region; it must already exist and
        // be empty, because a region inserted with its message may stay silent.
        $html = $this->get($path)->body();
        self::assertSame(1, substr_count($html, 'data-reaction-announcer'));
        self::assertStringContainsString('<p class="sr-only" role="status" data-reaction-announcer></p>', $html);

        (new \App\Repository\SettingRepository($this->db))->set('features', ['engagement' => false]);
        self::assertStringNotContainsString('data-reaction-announcer', $this->get($path)->body());
    }

    public function testReactionMarkupHasAccessibleMemberTipAndNoGuestNames(): void
    {
        $s = $this->scenario();
        $fan = $this->makeUser(['username' => 'namedreactor']);
        $this->db->run("UPDATE users SET profile_visibility = 'members' WHERE id = ?", [$fan['id']]);
        (new ReactionRepository($this->db))->toggle($s['op_id'], (int) $fan['id'], '👍');
        $guestHtml = $this->get('/t/' . $s['thread']['thread_id'] . '-' . $s['thread']['slug'])->body();
        self::assertStringNotContainsString('namedreactor', $guestHtml);
        self::assertStringNotContainsString('reaction-tip', $guestHtml);
        self::assertStringContainsString('<span class="reaction-n"><span class="reaction-n-val">1</span></span>', $guestHtml);
        $this->actingAs($s['author']);
        $html = $this->get('/t/' . $s['thread']['thread_id'] . '-' . $s['thread']['slug'])->body();
        self::assertStringContainsString('data-label="Commend"', $html);
        self::assertStringContainsString('aria-describedby="reaction-tip-' . $s['op_id'] . '-0"', $html);
        self::assertStringContainsString('class="reaction-tip" aria-hidden="true"', $html);
        self::assertStringContainsString('<span class="reaction-tip-label">Commend</span><span>@namedreactor</span>', $html);
        $dom = new \DOMDocument();
        @$dom->loadHTML($html);
        $xpath = new \DOMXPath($dom);
        $chips = $xpath->query('//div[@class="reactions"]//button[@data-label="Commend"]');
        self::assertCount(1, $chips);
        self::assertFalse($chips->item(0)->hasAttribute('title'), 'The member tip replaces the chip title; picker icons retain their names.');
        self::assertStringContainsString('aria-pressed="false" data-label="Commend"', $html);
    }

    public function testReactionNamesAreBatchedAcrossPostsAndEmoji(): void
    {
        $s = $this->scenario();
        $fan = $this->makeUser(['username' => 'batchreactor']);
        $replyId = $this->posting()->reply($this->userEntity($s['author']), $s['thread']['thread_id'], ['body' => 'Reply']);
        $repo = new ReactionRepository($this->db);
        $repo->toggle($s['op_id'], (int) $fan['id'], '👍');
        $repo->toggle($s['op_id'], (int) $fan['id'], '🔥');
        $repo->toggle($replyId, (int) $fan['id'], '👍');
        $queryCount = $this->db->metrics()['queries'];
        self::assertEquals([
            $s['op_id'] => ['👍' => ['batchreactor'], '🔥' => ['batchreactor']],
            $replyId => ['👍' => ['batchreactor']],
        ], $repo->reactorsForPosts((int) $s['author']['id'], [$s['op_id'], $replyId]));
        self::assertSame(1, $this->db->metrics()['queries'] - $queryCount);
    }

    public function testAnonymousSelfReactionNeverNamesTheAuthorInHtmlOrJson(): void
    {
        $author = $this->makeUser(['username' => 'maskedreactor']);
        $board = $this->makeBoard($this->makeCategory(), ['allow_anonymous' => 1]);
        $thread = $this->posting()->createThread($this->userEntity($author), [
            'board_id' => $board['id'], 'title' => 'Anonymous topic', 'body' => 'Anonymous opening.', 'is_anonymous' => true,
        ]);
        $postId = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ?', [$thread['thread_id']]);
        $repo = new ReactionRepository($this->db);
        $repo->toggle($postId, (int) $author['id'], '👍');
        $fan = $this->makeUser(['username' => 'publicreactor']);
        $repo->toggle($postId, (int) $fan['id'], '👍');
        $viewer = $this->makeUser();
        $this->actingAs($viewer);

        $response = $this->post('/posts/' . $postId . '/react', ['emoji' => '👍', 'format' => 'json']);
        $this->assertStatus(200, $response);
        $data = json_decode($response->body(), true);
        self::assertSame(['publicreactor'], $data['reactors']);
        self::assertSame(3, $data['counts']['👍'], 'masked self-reactions still contribute to aggregate counts');
        $html = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug'])->body();
        self::assertStringNotContainsString('maskedreactor', $html);
        self::assertStringContainsString('You, @publicreactor and 1 other', $html);

        $this->actingAs($author);
        $html = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug'])->body();
        self::assertStringContainsString('<span>You, @' . $viewer['username'] . ' and @publicreactor</span>', $html, 'the author sees only the viewer-relative You label');
        $response = $this->post('/posts/' . $postId . '/react', ['emoji' => '👍', 'format' => 'json']);
        self::assertNotContains('maskedreactor', json_decode($response->body(), true)['reactors']);
    }

    public function testReactionCannotRevealNamesOnDeletedOrHeldTargets(): void
    {
        $s = $this->scenario();
        $fan = $this->makeUser(['username' => 'protectedreactor']);
        (new ReactionRepository($this->db))->toggle($s['op_id'], (int) $fan['id'], '👍');
        $this->actingAs($this->makeUser());
        foreach (['deleted_thread', 'held_thread', 'held_post'] as $state) {
            $this->db->run('UPDATE threads SET is_deleted = ?, is_pending = ? WHERE id = ?', [
                $state === 'deleted_thread' ? 1 : 0, $state === 'held_thread' ? 1 : 0, $s['thread']['thread_id'],
            ]);
            $this->db->run('UPDATE posts SET is_pending = ? WHERE id = ?', [$state === 'held_post' ? 1 : 0, $s['op_id']]);
            $response = $this->post('/posts/' . $s['op_id'] . '/react', ['emoji' => '👍', 'format' => 'json']);
            $this->assertStatus(404, $response);
            self::assertStringNotContainsString('protectedreactor', $response->body());
        }
    }

    public function testOnlyUnknownReactorsKeepTheNativeTitle(): void
    {
        $s = $this->scenario();
        $fan = $this->makeUser(['username' => 'hiddenreactor', 'status' => 'suspended']);
        (new ReactionRepository($this->db))->toggle($s['op_id'], (int) $fan['id'], '👍');
        $this->actingAs($s['author']);
        $response = $this->get('/t/' . $s['thread']['thread_id'] . '-' . $s['thread']['slug']);
        $this->assertStatus(200, $response);
        self::assertStringContainsString('title="Commend"', $response->body());
        self::assertStringNotContainsString('class="reaction-tip"', $response->body());
        self::assertStringNotContainsString('hiddenreactor', $response->body());
        self::assertStringContainsString('<span class="reaction-n-val">1</span>', $response->body());
    }

    private function xpath(string $html): \DOMXPath
    {
        $dom = new \DOMDocument();
        $previous = libxml_use_internal_errors(true);
        $dom->loadHTML('<?xml encoding="UTF-8">' . $html);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);
        return new \DOMXPath($dom);
    }

    /** @return array{thread:array{thread_id:int,slug:string}, reply_id:int, board:array<string,mixed>} */
    private function replyBy(array $author, string $body, array $boardAttrs = []): array
    {
        $board = $this->makeBoard($this->makeCategory(), $boardAttrs);
        $thread = $this->makeThread($board, $author, 'Paths through the pass', 'Which road should we take?');
        $replyId = $this->posting()->reply($this->userEntity($author), (int) $thread['thread_id'], ['body' => $body]);
        return ['thread' => $thread, 'reply_id' => $replyId, 'board' => $board];
    }

    /**
     * Without JavaScript a post's reaction control is a link to this page
     * (thread-view audit U17): every reaction the post's picker offers, as
     * submit buttons, with the reader's own marked.
     */
    public function test_reaction_page_offers_every_allowed_reaction_with_your_own_pressed(): void
    {
        $author = $this->makeUser(['username' => 'glorfindel', 'display_name' => 'Glorfindel']);
        $s = $this->replyBy($author, 'Take the east road, not the west.');
        $this->db->insert(
            "INSERT INTO custom_emoji (shortcode, name, image_path, mime, is_enabled, allow_reactions, created_by)
             VALUES ('party', 'Party', '/emoji/party.webp', 'image/webp', 1, 1, ?)",
            [(int) $this->makeAdmin()['id']],
        );
        $this->actingAs($this->makeUser());
        $this->assertRedirect($this->post('/posts/' . $s['reply_id'] . '/react', ['emoji' => '🔥']));

        $response = $this->get('/posts/' . $s['reply_id'] . '/react');
        $this->assertStatus(200, $response);
        $xpath = $this->xpath($response->body());
        self::assertSame('React to Glorfindel’s reply', trim($xpath->evaluate('string(//h1)')));
        self::assertStringContainsString('Take the east road, not the west.', $xpath->evaluate('string(//blockquote)'));
        $offered = [];
        $forms = $xpath->query('//form[@method="post"][@action="/posts/' . $s['reply_id'] . '/react"]');
        self::assertSame(1, $forms->length);
        self::assertSame(1, $xpath->query('./input[@name="_token"]', $forms->item(0))->length);
        foreach ($xpath->query('.//button[@type="submit"][@name="emoji"]', $forms->item(0)) as $button) {
            $offered[$button->getAttribute('value')] = $button->getAttribute('aria-pressed');
        }
        self::assertSame([...ReactionService::ALLOWED, ':party:'], array_keys($offered));
        self::assertSame('true', $offered['🔥']);
        unset($offered['🔥']);
        self::assertSame(['false'], array_values(array_unique($offered)));
        self::assertStringContainsString('Fire', $xpath->evaluate('string(//form//button[@value="🔥"])'));
        $back = $xpath->query('//a[normalize-space()="Back to the post"]')->item(0);
        self::assertInstanceOf(\DOMElement::class, $back);
        self::assertSame('/t/' . $s['thread']['thread_id'] . '-' . $s['thread']['slug'] . '#p' . $s['reply_id'], $back->getAttribute('href'));

        // A reaction chosen there returns to the post and says what it did.
        $this->assertRedirect(
            $this->post('/posts/' . $s['reply_id'] . '/react', ['emoji' => '👀']),
            '/t/' . $s['thread']['thread_id'] . '-' . $s['thread']['slug'] . '#p' . $s['reply_id'],
        );
    }

    public function test_reaction_returns_follow_the_viewers_stream_across_a_deleted_reply(): void
    {
        $author = $this->makeUser();
        $s = $this->replyBy($author, 'A reply removed later.');
        $thread = $s['thread'];
        for ($i = 2; $i <= 20; $i++) {
            $target = $this->posting()->reply($this->userEntity($author), (int) $thread['thread_id'], ['body' => 'Reply ' . $i]);
        }
        $this->db->run('UPDATE posts SET is_deleted = 1 WHERE id = ?', [$s['reply_id']]);
        $path = '/posts/' . $target . '/react';
        $topic = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];
        foreach ([[$this->makeAdmin(), '?page=2'], [$this->makeUser(), '']] as [$viewer, $page]) {
            $this->actingAs($viewer);
            $expected = $topic . $page . '#p' . $target;
            $back = $this->xpath($this->get($path)->body())->evaluate('string(//a[normalize-space()="Back to the post"]/@href)');
            self::assertSame($expected, $back);
            $redirect = $this->post($path, ['emoji' => '🔥']);
            $this->assertRedirect($redirect, $expected);
            $landed = $this->get($topic, $page === '' ? [] : ['page' => '2']);
            $this->assertStatus(200, $landed);
            self::assertSame(1, $this->xpath($landed->body())->query('//article[@id="p' . $target . '"]//*[@id="post-feedback-' . $target . '"]')->length);
        }
    }

    public function test_private_board_moderation_alone_does_not_offer_reactions(): void
    {
        $author = $this->makeAdmin();
        $s = $this->replyBy($author, 'Private board reply.', ['visibility' => 'private']);
        $board = (int) $s['board']['id'];
        $mod = $this->makeUser();
        (new BoardModeratorRepository($this->db))->assign($board, (int) $mod['id']);
        (new ReactionRepository($this->db))->toggle($s['reply_id'], (int) $author['id'], '🔥');
        $this->actingAs($mod);
        $path = '/posts/' . $s['reply_id'] . '/react';
        $topic = '/t/' . $s['thread']['thread_id'] . '-' . $s['thread']['slug'];
        $response = $this->get($topic);
        $this->assertStatus(200, $response);
        self::assertStringContainsString('reaction reaction-static', $response->body());
        self::assertStringNotContainsString('thread-reactions', $response->body());
        self::assertStringNotContainsString($path, $response->body());
        $this->assertStatus(404, $this->get($path));
        $this->assertStatus(404, $this->post($path, ['emoji' => '🔥']));

        (new BoardMemberRepository($this->db))->add($board, (int) $mod['id'], null);
        $html = $this->get($topic)->body();
        self::assertStringContainsString('formaction="' . $path . '"', $html);
        self::assertStringContainsString('href="' . $path . '"', $html);
        $this->assertStatus(200, $this->get($path));
        $this->assertRedirect($this->post($path, ['emoji' => '🔥']));
    }

    public function test_reaction_excerpt_renders_missing_cache_in_memory_and_masks_spoilers(): void
    {
        $s = $this->replyBy($this->makeUser(), 'Cache fallback **please** ||sensitive||');
        $this->actingAs($this->makeUser());
        $path = '/posts/' . $s['reply_id'] . '/react';
        $cached = $this->xpath($this->get($path)->body())->evaluate('string(//blockquote)');
        self::assertSame('Cache fallback please [Spoiler]', $cached);
        $this->db->run("UPDATE posts SET body_html = '' WHERE id = ?", [$s['reply_id']]);
        $response = $this->get($path);
        $this->assertStatus(200, $response);
        self::assertSame($cached, $this->xpath($response->body())->evaluate('string(//blockquote)'));
        self::assertStringNotContainsString('sensitive', $response->body());
        self::assertSame('', $this->db->fetchValue('SELECT body_html FROM posts WHERE id = ?', [$s['reply_id']]));
    }

    public function test_reaction_page_never_names_an_anonymous_author(): void
    {
        $author = $this->makeUser(['username' => 'maskedopener', 'display_name' => 'Masked Opener']);
        $board = $this->makeBoard($this->makeCategory(), ['allow_anonymous' => 1]);
        $thread = $this->posting()->createThread($this->userEntity($author), [
            'board_id' => $board['id'], 'title' => 'Anonymous topic', 'body' => 'Anonymous opening.', 'is_anonymous' => true,
        ]);
        $opId = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$thread['thread_id']]);
        $this->actingAs($this->makeUser());

        $response = $this->get('/posts/' . $opId . '/react');
        $this->assertStatus(200, $response);
        self::assertSame('React to this opening post', trim($this->xpath($response->body())->evaluate('string(//h1)')));
        self::assertStringNotContainsString('maskedopener', $response->body());
        self::assertStringNotContainsString('Masked Opener', $response->body());
    }

    /** On your own post the heading says so, anonymous or not, rather than naming you to yourself. */
    public function test_reaction_page_on_your_own_post_says_your(): void
    {
        $author = $this->makeUser(['username' => 'selfreactor', 'display_name' => 'Self Reactor']);
        $s = $this->replyBy($author, 'My own reply.');
        $this->actingAs($author);

        $response = $this->get('/posts/' . $s['reply_id'] . '/react');
        $this->assertStatus(200, $response);
        self::assertSame('React to your reply', trim($this->xpath($response->body())->evaluate('string(//h1)')));
    }

    /** The page refuses whatever the toggle refuses, and says the same thing. */
    public function test_reaction_page_refuses_like_the_toggle(): void
    {
        $author = $this->makeUser();
        $s = $this->replyBy($author, 'A reply to react to.');
        $path = '/posts/' . $s['reply_id'] . '/react';

        $this->assertRedirect($this->get($path), '/login?next=' . rawurlencode($path));

        $reader = $this->makeUser();
        $this->actingAs($reader);
        $private = $this->makeBoard($this->makeCategory(), ['visibility' => 'private']);
        $hidden = $this->makeThread($private, $this->makeAdmin(), 'Staff only');
        $held = $this->posting()->reply($this->userEntity($author), (int) $s['thread']['thread_id'], ['body' => 'Held for review.']);
        $this->db->run('UPDATE posts SET is_pending = 1 WHERE id = ?', [$held]);
        $deleted = $this->posting()->reply($this->userEntity($author), (int) $s['thread']['thread_id'], ['body' => 'Withdrawn.']);
        $this->db->run('UPDATE posts SET is_deleted = 1 WHERE id = ?', [$deleted]);
        $refused = [
            'unreadable board' => (int) $hidden['post_id'],
            'held' => $held,
            'deleted' => $deleted,
            'missing' => 999999999,
        ];
        foreach ($refused as $case => $postId) {
            $response = $this->get('/posts/' . $postId . '/react');
            $this->assertStatus(404, $response);
            self::assertStringContainsString('Post not found.', $response->body(), $case);
            self::assertStringNotContainsString('Thread not found.', $response->body(), $case);
        }

        $this->boards()->setArchived((int) $s['board']['id'], true);
        $this->assertStatus(403, $this->get($path));
        $this->boards()->setArchived((int) $s['board']['id'], false);

        $this->actingAs($this->makeUser(['status' => 'suspended']));
        $this->assertStatus(403, $this->get($path));

        $this->actingAs($reader);
        (new SettingRepository($this->db))->set('features', ['engagement' => false]);
        $this->assertStatus(404, $this->get($path));
    }

    /**
     * The read gate answers "Thread not found."; a post the reader cannot see
     * must read like a post that does not exist, or the answer says which
     * topic it belongs to (the same rule as Mark unread, ADR 0075).
     */
    public function test_reacting_to_a_post_in_an_unreadable_topic_says_post_not_found(): void
    {
        $private = $this->makeBoard($this->makeCategory(), ['visibility' => 'private']);
        $hidden = $this->makeThread($private, $this->makeAdmin(), 'Staff only');
        $this->actingAs($this->makeUser());

        $response = $this->post('/posts/' . (int) $hidden['post_id'] . '/react', ['emoji' => '👍']);
        $this->assertStatus(404, $response);
        self::assertStringContainsString('Post not found.', $response->body());
        self::assertStringNotContainsString('Thread not found.', $response->body());
    }
}
