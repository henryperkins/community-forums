<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Response;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use Tests\Support\TestCase;

final class AppTopicPlacementNoticeTest extends TestCase
{
    private const NOTICE = 'It does not match your previous tag filter.';

    /** @param list<int> $tagIds */
    private function publish(array $board, array $tagIds, string $return, string $key): Response
    {
        $created = $this->post('/threads', [
            'board_id' => (int) $board['id'], 'title' => 'Placement ' . $key, 'body' => 'Body for ' . $key,
            'tag_ids' => $tagIds, 'return' => $return, 'idempotency_key' => 'placement-' . $key,
        ]);
        $this->assertRedirectContains($created, '/t/');
        return $this->get((string) parse_url((string) $created->getHeader('location'), PHP_URL_PATH));
    }

    public function test_a_topic_outside_its_origin_filter_says_where_it_went(): void
    {
        $admin = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory(), ['name' => 'Open Room']);
        $repo = new TagRepository($this->db);
        $alpha = $repo->create('alpha', 'Alpha', null, (int) $admin['id']);
        $beta = $repo->create('beta', 'Beta', null, (int) $admin['id']);
        $repo->insertAlias($beta, 'old-beta');
        $this->actingAs($admin);
        $this->assertSeeText($this->publish($board, [$alpha], '/discussions?tags=alpha,old-beta', 'miss'), 'Topic published in #Open Room. ' . self::NOTICE);
        $this->assertSeeText($this->publish($board, [], '/tags/alpha?sort=newest', 'path-miss'), self::NOTICE);
        foreach ([
            'both' => [[$alpha, $beta], '/discussions?tags=alpha,old-beta'],
            'path' => [[$alpha], '/tags/alpha'],
            'path-and-query' => [[$alpha, $beta], '/tags/alpha?tags=beta&unread=1'],
            'unfiltered' => [[], '/discussions?sort=newest'],
            'board' => [[], '/c/' . $board['slug']],
            'unknown' => [[$alpha], '/discussions?tags=alpha,nope-1,nope-2,nope-3,nope-4,nope-5'],
        ] as $key => [$ids, $return]) {
            $this->assertDontSeeText($this->publish($board, $ids, $return, $key), self::NOTICE);
        }
        (new SettingRepository($this->db))->set('features', ['tags' => false]);
        $this->assertDontSeeText($this->publish($board, [], '/discussions?tag=alpha', 'flag-off'), self::NOTICE);
    }

    public function test_a_crafted_return_never_breaks_a_published_topic(): void
    {
        $admin = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory());
        $repo = new TagRepository($this->db);
        foreach (range(1, 6) as $n) {
            $repo->create("crafted-$n", "Crafted $n", null, (int) $admin['id']);
        }
        $this->actingAs($admin);
        $page = $this->publish($board, [], '/discussions?tags=crafted-1,crafted-2,crafted-3,crafted-4,crafted-5,crafted-6', 'crafted');
        $this->assertStatus(200, $page);
        $this->assertSeeText($page, 'Placement crafted');
        $this->assertDontSeeText($page, self::NOTICE);
        // parse_str() turns tags[]= into an array; TagFilter::resolve() takes strings.
        foreach (['array-tags' => '/discussions?tags[]=crafted-1', 'array-tag' => '/tags/crafted-1?tag[]=crafted-2'] as $key => $return) {
            $this->assertSeeText($this->publish($board, [], $return, $key), 'Placement ' . $key);
        }
    }

    public function test_over_budget_returns_skip_all_placement_lookups_on_replay(): void
    {
        $admin = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory());
        $repo = new TagRepository($this->db);
        $alpha = $repo->create('alpha', 'Alpha', null, (int) $admin['id']);
        $repo->insertAlias($alpha, 'old-alpha');
        foreach (['one', 'two', 'three', 'four'] as $slug) {
            $repo->create($slug, ucfirst($slug), null, (int) $admin['id']);
        }
        $this->actingAs($admin);
        $input = [
            'board_id' => (int) $board['id'], 'title' => 'Placement budget', 'body' => 'Body for placement budget',
            'idempotency_key' => 'placement-budget',
        ];
        $created = $this->post('/threads', $input);
        $this->assertRedirectContains($created, '/t/');
        $topic = (string) parse_url((string) $created->getHeader('location'), PHP_URL_PATH);

        // Compare like-for-like replays so the cost of creating a topic is excluded.
        $replay = function (string $return, bool $notice = false) use ($input, $topic): int {
            $before = $this->db->metrics()['queries'];
            $response = $this->post('/threads', $input + ['return' => $return]);
            $queries = $this->db->metrics()['queries'] - $before;
            $this->assertRedirectContains($response, $topic);
            $page = $this->get($topic);
            if ($notice) {
                $this->assertSeeText($page, self::NOTICE);
            } else {
                $this->assertDontSeeText($page, self::NOTICE);
            }
            return $queries;
        };
        $baseline = $replay('/discussions');
        $atLimit = str_pad('/tags/one?tags=two,three,four&tag=old-alpha&sort=', 2048, 'x');
        foreach ([
            '/discussions?tags=a,b,c,d,e,f',
            '/tags/a?tags=b,c,d&tag=e%2Cf',
            $atLimit . 'x',
        ] as $return) {
            self::assertSame($baseline, $replay($return));
        }
        self::assertGreaterThan($baseline, $replay($atLimit, true));
    }

    public function test_an_untagged_board_and_a_replayed_submission_get_the_same_notice(): void
    {
        $admin = $this->makeAdmin();
        $quiet = $this->makeBoard($this->makeCategory(), ['name' => 'Quiet Room']);
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [(int) $quiet['id']]);
        $alpha = (new TagRepository($this->db))->create('alpha', 'Alpha', null, (int) $admin['id']);
        $this->actingAs($admin);
        for ($attempt = 0; $attempt < 2; $attempt++) {
            $this->assertSeeText($this->publish($quiet, [$alpha], '/tags/alpha', 'quiet'), 'Topic published in #Quiet Room. ' . self::NOTICE);
        }
        self::assertSame(1, (int) $this->db->fetchValue('SELECT COUNT(*) FROM threads WHERE title = ?', ['Placement quiet']));
    }
}
