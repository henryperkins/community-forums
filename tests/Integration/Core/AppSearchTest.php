<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\App;
use App\Core\Database;
use App\Domain\User;
use App\Search\MysqlSearchService;
use App\Search\SearchQuery;
use App\Security\ArrayRateLimiter;
use PDO;
use Tests\Support\TestCase;

/**
 * FULLTEXT search (P2-06). InnoDB FULLTEXT does not index rows inside an open
 * transaction, so this suite commits its fixtures (no per-test transaction) and
 * truncates everything in tearDown. Covers the read gate (the security-critical
 * part), deleted-content exclusion, and snippet escaping.
 */
final class AppSearchTest extends TestCase
{
    protected function setUp(): void
    {
        // Deliberately NOT calling parent::setUp() — we must commit fixtures so
        // the FULLTEXT index sees them, so we skip the rolling-back transaction.
        $this->pdo = $GLOBALS['__RB_TEST_PDO'];
        $this->config = $GLOBALS['__RB_TEST_CONFIG'];
        $this->db = new Database($GLOBALS['__RB_TEST_DBCONFIG']);
        $this->db->setPdo($this->pdo);
        $this->resetDatabase();
        $this->rateLimiter = new ArrayRateLimiter();
        $this->app = new App($this->config, $this->db, $this->rateLimiter);
        $this->cookies = [];
        $this->csrfSecret = null;
        $this->makeAdmin();
    }

    protected function tearDown(): void
    {
        $this->resetDatabase();
    }

    private function resetDatabase(): void
    {
        if ($this->pdo->inTransaction()) {
            $this->pdo->rollBack();
        }
        // Preserve migration-seeded reference tables so the seeded rows other
        // tests depend on survive this destructive reset. TRUNCATE auto-commits,
        // so wiping these would leak an empty seed into every later test in the
        // suite (badges -> 0040, roles -> 0050, identity_providers /
        // provider_aliases -> 0052, capabilities / role_capabilities -> 0066,
        // theme_state -> 0072).
        $preserve = [
            'schema_migrations', 'badges', 'roles', 'identity_providers', 'provider_aliases',
            'capabilities', 'role_capabilities', 'theme_state',
        ];
        $this->pdo->exec('SET FOREIGN_KEY_CHECKS=0');
        foreach ($this->pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN) as $t) {
            if (!in_array($t, $preserve, true)) {
                $this->pdo->exec('TRUNCATE TABLE `' . str_replace('`', '', (string) $t) . '`');
            }
        }
        $this->pdo->exec('SET FOREIGN_KEY_CHECKS=1');
    }

    private function service(): MysqlSearchService
    {
        return new MysqlSearchService($this->db);
    }

    /** @return list<array<string,mixed>> */
    private function search(
        string $term,
        ?User $viewer = null,
        string $scope = 'everything',
        string $order = 'relevance',
        int $limit = 20,
    ): array {
        return $this->service()->search(new SearchQuery($term, $scope, $order, $limit), $viewer);
    }

    public function test_tags_intersect_on_both_result_types_and_require_listed_tag_enabled_boards(): void
    {
        $admin = $this->makeAdmin();
        $repo = new \App\Repository\TagRepository($this->db);
        $one = $repo->create('planet', 'Planet', null, (int) $admin['id']);
        $two = $repo->create('orbit', 'Orbit', null, (int) $admin['id']);
        $ids = [];
        foreach (['both', 'one', 'disabled', 'hidden'] as $kind) {
            $board = $this->makeBoard($this->makeCategory(), ['visibility' => $kind === 'hidden' ? 'hidden' : 'public']);
            $thread = $this->makeThread($board, $admin, "Astrometry $kind", 'Opening.');
            $id = (int) $thread['thread_id'];
            $ids[$kind] = $id;
            $this->posting()->reply($this->userEntity($admin), $id, ['body' => 'Astrometry reply.']);
            $repo->setForThread($id, $kind === 'one' ? [$one] : [$one, $two], (int) $admin['id']);
            if ($kind === 'disabled') { $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [$board['id']]); }
        }
        $query = new SearchQuery('Astrometry', tagIds: [$one, $two], tagSlugs: ['orbit', 'planet']);
        $matches = $this->service()->search($query, $this->userEntity($admin));
        self::assertCount(2, $matches);
        self::assertSame([$ids['both']], array_values(array_unique(array_column($matches, 'thread_id'))));
        self::assertEqualsCanonicalizing(['post', 'thread'], array_column($matches, 'type'));
        self::assertSame([], $this->service()->search(new SearchQuery('', tagIds: [$one]), null));
        $redirect = $this->get('/search', ['tag' => 'planet', 'tags' => 'orbit', 'scope' => 'replies']);
        $this->assertStatus(301, $redirect);
        self::assertSame('no-store', $redirect->getHeader('cache-control'));
        $this->assertRedirectContains($redirect, 'tags=orbit,planet');
        $ready = $this->get('/search', ['tags' => 'orbit,planet']);
        $this->assertSeeText($ready, 'Remove Orbit');
        // A chosen tag's chip removes it with Dismiss from the set, not a typed cross.
        self::assertMatchesRegularExpression('~<a class="chip" aria-label="Remove Orbit" href="[^"]+">Orbit\s*<svg class="icon icon-x"~', $ready->body());
        self::assertStringNotContainsString('×', $ready->body());
        $this->assertDontSeeText($ready, 'Astrometry both');
        $this->assertDontSeeText($ready, 'Enter a search phrase.');
        $short = $this->get('/search', ['q' => 'ab', 'tag' => 'planet']);
        $this->assertSeeText($short, 'Search phrases must be at least 3 characters.');
        $page = $this->get('/search', ['q' => 'Astrometry', 'tags' => 'orbit,planet', 'scope' => 'replies']);
        $this->assertSeeText($page, '<mark>Astrometry</mark> both');
        self::assertStringNotContainsString('Astrometry one', strip_tags($page->body()));
        $this->assertStatus(404, $this->get('/search', ['tag' => 'unknown']));
        $this->assertStatus(400, $this->get('/search', ['tag' => ['planet']]));
        $this->assertStatus(400, $this->get('/search', ['tags' => ['planet', 'orbit']]));
        foreach (["visibility = 'hidden'", "visibility = 'public', is_enabled = 0"] as $change) {
            $this->db->run("UPDATE tags SET $change WHERE id = ?", [$one]);
            self::assertSame([], $this->service()->search($query, $this->userEntity($admin)));
        }
        (new \App\Repository\SettingRepository($this->db))->set('features', ['tags' => false]);
        $this->assertStatus(404, $this->get('/search', ['tag' => 'planet']));
        $this->assertDontSeeText($this->get('/search', ['q' => 'Astrometry']), 'Filter by tag');
    }

    public function testGuestSeesPublicButNotPrivateContent(): void
    {
        $author = $this->makeUser();
        $admin = $this->makeAdmin();
        $public = $this->makeBoard($this->makeCategory(), ['visibility' => 'public']);
        $private = $this->makeBoard($this->makeCategory(), ['visibility' => 'private']);
        $this->makeThread($public, $author, 'Galápagos tortoise sightings', 'A public thread about tortoises.');
        $this->makeThread($private, $admin, 'Galápagos secret expedition', 'Private planning notes.');

        $results = $this->search('Galápagos');
        $titles = array_column($results, 'title');
        self::assertContains('Galápagos tortoise sightings', $titles);
        self::assertNotContains('Galápagos secret expedition', $titles, 'guest never sees private-board content');
    }

    public function testMemberSeesPrivateBoardTheyBelongTo(): void
    {
        $admin = $this->makeAdmin();
        $member = $this->makeUser();
        $private = $this->makeBoard($this->makeCategory(), ['visibility' => 'private']);
        $this->makeThread($private, $admin, 'Antikythera mechanism notes', 'members only.');
        $this->db->run('INSERT INTO board_members (board_id, user_id, created_at) VALUES (?, ?, UTC_TIMESTAMP())', [(int) $private['id'], (int) $member['id']]);

        $asMember = $this->search('Antikythera', $this->userEntity($member));
        self::assertNotEmpty($asMember, 'a board member can find private content');

        $stranger = $this->makeUser();
        $asStranger = $this->search('Antikythera', $this->userEntity($stranger));
        self::assertEmpty($asStranger, 'a non-member cannot find private content');
    }

    public function testEveryScopeSupportsBothOrdersAndMineIsEmptyForGuests(): void
    {
        $viewer = $this->makeUser();
        $other = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $viewerTopic = $this->makeThread($board, $viewer, 'Scopequasar viewer topic', 'A plain opening.');
        $otherTopic = $this->makeThread($board, $other, 'Scopequasar other topic', 'Another plain opening.');
        $this->posting()->reply($this->userEntity($viewer), (int) $otherTopic['thread_id'], [
            'body' => 'Scopequasar viewer reply.',
        ]);
        $this->posting()->reply($this->userEntity($other), (int) $viewerTopic['thread_id'], [
            'body' => 'Scopequasar other reply.',
        ]);

        foreach (['relevance', 'newest'] as $order) {
            $everything = $this->search('Scopequasar', $this->userEntity($viewer), 'everything', $order);
            $everythingTypes = array_values(array_unique(array_column($everything, 'type')));
            sort($everythingTypes);
            self::assertSame(['post', 'thread'], $everythingTypes);

            $topics = $this->search('Scopequasar', $this->userEntity($viewer), 'topics', $order);
            self::assertCount(2, $topics);
            self::assertSame(['thread'], array_values(array_unique(array_column($topics, 'type'))));

            $replies = $this->search('Scopequasar', $this->userEntity($viewer), 'replies', $order);
            self::assertCount(2, $replies);
            self::assertSame(['post'], array_values(array_unique(array_column($replies, 'type'))));

            $mine = $this->search('Scopequasar', $this->userEntity($viewer), 'mine', $order);
            self::assertCount(2, $mine);
            self::assertSame([(int) $viewer['id']], array_values(array_unique(array_map(
                static fn (array $row): int => (int) $row['author_id'],
                $mine,
            ))));
        }

        self::assertSame([], $this->search('Scopequasar', null, 'mine'));
    }

    public function testUnionIsGloballyLimitedAfterScopeAndNewestOrder(): void
    {
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $oldTopic = $this->makeThread($board, $author, 'Unionmeteor old topic', 'Plain opening.');
        $newTopic = $this->makeThread($board, $author, 'Unionmeteor newest topic', 'Plain opening.');
        $replyHost = $this->makeThread($board, $author, 'Reply host', 'Plain opening.');
        $olderReplyId = $this->posting()->reply($this->userEntity($author), (int) $replyHost['thread_id'], [
            'body' => 'Unionmeteor older reply.',
        ]);
        $newestReplyId = $this->posting()->reply($this->userEntity($author), (int) $replyHost['thread_id'], [
            'body' => 'Unionmeteor newest reply.',
        ]);
        $this->db->run("UPDATE threads SET created_at = '2024-01-01 00:00:00' WHERE id = ?", [(int) $oldTopic['thread_id']]);
        $this->db->run("UPDATE threads SET created_at = '2026-02-01 00:00:00' WHERE id = ?", [(int) $newTopic['thread_id']]);
        $this->db->run("UPDATE posts SET created_at = '2026-01-01 00:00:00' WHERE id = ?", [$olderReplyId]);
        $this->db->run("UPDATE posts SET created_at = '2026-03-01 00:00:00' WHERE id = ?", [$newestReplyId]);

        $results = $this->search('Unionmeteor', null, 'everything', 'newest', 2);
        self::assertCount(2, $results);
        self::assertSame(['post', 'thread'], array_column($results, 'type'));
        self::assertStringEndsWith('#p' . $newestReplyId, (string) $results[0]['url']);
        self::assertSame((int) $newTopic['thread_id'], (int) $results[1]['thread_id']);
    }

    public function testNewestAndRelevanceTiesAreDeterministic(): void
    {
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $first = $this->makeThread($board, $author, 'Tiefalcon alpha', 'Plain opening.');
        $second = $this->makeThread($board, $author, 'Tiefalcon bravo', 'Plain opening.');
        $this->db->run(
            "UPDATE threads SET created_at = '2026-04-01 00:00:00' WHERE id IN (?, ?)",
            [(int) $first['thread_id'], (int) $second['thread_id']],
        );

        foreach (['relevance', 'newest'] as $order) {
            self::assertSame(
                [(int) $second['thread_id'], (int) $first['thread_id']],
                array_map('intval', array_column($this->search('Tiefalcon', null, 'topics', $order), 'thread_id')),
                $order,
            );
        }
    }

    public function testDeletedContentIsExcluded(): void
    {
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $author, 'Brontosaurus discovery', 'Original visible post.');
        $replyId = $this->posting()->reply($this->userEntity($author), $thread['thread_id'], ['body' => 'Brontosaurus reply that will be deleted.']);
        $this->db->run('UPDATE posts SET is_deleted = 1 WHERE id = ?', [$replyId]);

        $results = $this->search('Brontosaurus');
        foreach ($results as $r) {
            self::assertStringNotContainsString('will be deleted', (string) $r['snippet'], 'deleted posts never appear in results');
        }
    }

    public function testSnippetIsHtmlEscaped(): void
    {
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $author, 'Quarknado warning', 'Opening post.');
        $this->posting()->reply($this->userEntity($author), (int) $thread['thread_id'], [
            'body' => 'Beware the <script>alert(1)</script> Quarknado event.',
        ]);

        $results = $this->search('Quarknado', null, 'replies');
        $post = array_values(array_filter($results, static fn (array $r): bool => $r['type'] === 'post'));
        self::assertNotEmpty($post);
        self::assertStringNotContainsString('<script>', (string) $post[0]['snippet'], 'snippet must be HTML-escaped');
        self::assertStringContainsString('&lt;script', (string) $post[0]['snippet']);
        self::assertStringEndsWith('#p' . (int) ($post[0]['post_id'] ?? 0), (string) $post[0]['url']);
    }

    public function test_excerpt_keeps_whole_words_around_a_match_near_and_far_from_the_start(): void
    {
        $board = $this->makeBoard($this->makeCategory());
        $author = $this->makeUser();
        foreach (['', str_repeat('yesterday ', 8)] as $prefix) {
            $this->makeThread($board, $author, 'Quicksilver route', $prefix . 'after ' . str_repeat('sunrise ', 7) . 'Quicksilver ' . str_repeat('landscape ', 18));
        }
        $results = $this->search('Quicksilver', null, 'topics');
        self::assertCount(2, $results);
        foreach ($results as $row) {
            self::assertMatchesRegularExpression('/^…?after (sunrise ){7}Quicksilver( landscape)+…$/u', $row['snippet']);
            self::assertLessThanOrEqual(182, mb_strlen($row['snippet']));
        }
    }

    public function test_highlights_only_literal_words_and_escapes_original_titles_excerpts_and_names(): void
    {
        $board = $this->makeBoard($this->makeCategory());
        $author = $this->makeUser(['display_name' => 'Jules <b>Field</b>']);
        $this->makeThread($board, $author, 'Stargazer & <em>Étoile</em> stargazers', 'STARGAZER & <script>hi</script> says &lt;hello.');
        $page = $this->get('/search', ['q' => 'stargazer (étoile)']);
        $this->assertStatus(200, $page);
        $this->assertSeeText($page, '<mark>Stargazer</mark> &amp; &lt;em&gt;<mark>Étoile</mark>&lt;/em&gt; stargazers');
        $this->assertSeeText($page, '<mark>STARGAZER</mark> &amp; &lt;script hi&lt;/script says &amp;lt;hello.');
        $this->assertSeeText($page, 'Jules &lt;b&gt;Field&lt;/b&gt;');
        $this->assertDontSeeText($page, '<script>hi');
        $this->assertDontSeeText($page, '<mark>stargazer</mark>s');
    }

    public function test_result_author_respects_each_posts_anonymity_and_missing_openings_fail_closed(): void
    {
        $board = $this->makeBoard($this->makeCategory(), ['allow_anonymous' => 1]);
        $secret = $this->userEntity($this->makeUser(['username' => 'byline_secret', 'display_name' => 'Never Show']));
        $public = $this->userEntity($this->makeUser(['username' => 'reader_lee', 'display_name' => 'Lee Moss']));
        $topic = $this->posting()->createThread($secret, [
            'board_id' => (int) $board['id'], 'title' => 'Pinecrest routes', 'body' => 'Masked opening.', 'is_anonymous' => '1',
        ]);
        $this->posting()->reply($secret, $topic['thread_id'], ['body' => 'Masked Pinecrest reply.', 'is_anonymous' => '1']);
        $this->posting()->reply($public, $topic['thread_id'], ['body' => 'Public Pinecrest reply.']);
        $page = fn () => $this->get('/search', ['q' => 'pinecrest'])->body();
        $initial = $page();
        self::assertSame(2, substr_count($initial, '<span class="search-author">Anonymous</span>'));
        self::assertSame(1, substr_count($initial, '<span class="search-author">Lee Moss</span>'));
        self::assertStringNotContainsString('Never Show', $initial);
        foreach (['is_pending', 'is_deleted'] as $column) {
            $this->db->run("UPDATE posts SET $column = 1 WHERE thread_id = ? AND is_op = 1", [$topic['thread_id']]);
            $body = $page();
            self::assertSame(3, substr_count($body, '<li class="search-result"'));
            self::assertSame(1, substr_count($body, '<span class="search-author">Anonymous</span>'));
            self::assertStringNotContainsString('Masked opening', $body);
            self::assertStringNotContainsString('Never Show', $body);
            self::assertStringNotContainsString('byline_secret', $body);
            $this->db->run("UPDATE posts SET $column = 0 WHERE thread_id = ? AND is_op = 1", [$topic['thread_id']]);
        }
        // A public opening belonging to another member is not consent to
        // identify the original topic owner.
        $this->db->run('UPDATE posts SET user_id = ?, is_anonymous = 0 WHERE thread_id = ? AND is_op = 1', [$public->id(), $topic['thread_id']]);
        $body = $page();
        self::assertSame(3, substr_count($body, '<li class="search-result"'));
        self::assertStringNotContainsString('Never Show', $body);
        self::assertStringNotContainsString('byline_secret', $body);
    }

    public function testSearchRouteRendersApprovedControlsResultsAndStates(): void
    {
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory(), ['name' => 'Orbital Mechanics']);
        $thread = $this->makeThread($board, $author, 'Hyperloop velocity tests', 'Public opening.');
        $this->posting()->reply($this->userEntity($author), (int) $thread['thread_id'], [
            'body' => 'Hyperloop reply evidence.',
        ]);

        $r = $this->get('/search', ['q' => 'Hyperloop', 'scope' => 'everything', 'order' => 'newest']);
        $this->assertStatus(200, $r);
        $this->assertSeeText($r, 'Search forums');
        self::assertSame(2, substr_count($r->body(), '<mark>Hyperloop</mark> velocity tests'));
        self::assertSame(1, substr_count($r->body(), '<mark>Hyperloop</mark> reply evidence.'));
        self::assertStringContainsString('<span class="search-count">2 results</span>', $r->body());
        foreach (['Topic', 'Reply'] as $kind) {
            self::assertStringContainsString('<span class="phone-label">' . $kind . ' in</span><a href="/c/' . $board['slug'] . '">Orbital Mechanics</a>', $r->body());
            self::assertMatchesRegularExpression('/aria-describedby="(search-kind-\d+)"><mark>Hyperloop<\/mark> velocity tests<\/a>\s*'
                . '<span class="wide-label search-result-kind" id="\1">' . $kind . '<\/span>/', $r->body());
        }
        self::assertSame(2, substr_count($r->body(), '>Orbital Mechanics</a>'));
        self::assertStringContainsString('class="search-query-well"', $r->body());
        self::assertStringContainsString('name="q" value="Hyperloop"', $r->body());
        self::assertStringContainsString('minlength="3"', $r->body());
        self::assertStringContainsString('data-search-scope="everything"', $r->body());
        self::assertStringContainsString('data-search-order="newest"', $r->body());
        // Every choice is a button of the search form, so words typed and not searched for yet go along (ADRs 0077, 0078).
        foreach (['name="scope" value="topics"', 'name="scope" value="everything" aria-current="true"', 'name="order" value="relevance"', 'name="order" value="newest" aria-current="true"'] as $choice) {
            self::assertSame(1, substr_count($r->body(), '<button type="submit" formnovalidate ' . $choice . '>'), $choice);
        }

        $invalid = $this->get('/search', ['q' => 'ab', 'scope' => 'topics', 'order' => 'relevance']);
        $this->assertStatus(200, $invalid);
        self::assertStringContainsString('aria-invalid="true"', $invalid->body());
        $this->assertSeeText($invalid, 'Search phrases must be at least 3 characters.');

        $empty = $this->get('/search', ['q' => 'Nothingmatchingthisphrase', 'scope' => 'replies']);
        $this->assertSeeText($empty, 'Nothing matches that.');
        $this->assertSeeText($empty, 'Try a shorter phrase, or widen the scope above.');
        self::assertStringContainsString('icon-search-empty search-state-icon', $empty->body());

        $initial = $this->get('/search');
        $this->assertStatus(200, $initial);
        $this->assertSeeText($initial, 'Search topic titles and replies across every board you can read.');
        $this->assertDontSeeText($initial, 'Nothing matches that.');
    }

    /**
     * Every choice sends the words along, so before anything is typed it asks
     * for q= with nothing in it. That is a choice, not a search that went wrong.
     * The form's own scope goes first and the pressed button's last, and the last
     * is the one that is read.
     */
    public function testAChoiceMadeBeforeTypingIsNotAFailedSearch(): void
    {
        self::assertSame(1, substr_count($this->get('/search')->body(), '<button type="submit" formnovalidate name="scope" value="topics">Topics</button>'));
        parse_str('q=&scope=everything&order=relevance&scope=topics', $pressed);

        foreach (['a button' => $pressed, 'an address kept from before' => ['q' => '', 'scope' => 'topics', 'order' => 'newest'], 'only spaces' => ['q' => '   ', 'scope' => 'topics']] as $how => $query) {
            $page = $this->get('/search', $query);
            $this->assertStatus(200, $page);
            self::assertStringContainsString('data-search-scope="topics"', $page->body(), $how);
            self::assertStringNotContainsString('id="search-query-error"', $page->body(), $how);
            self::assertStringNotContainsString('aria-invalid', $page->body(), $how);
            $this->assertSeeText($page, 'Search topic titles and replies across every board you can read.');
        }
    }

    public function testShortQueriesReturnNoServiceResults(): void
    {
        self::assertSame([], $this->search('ab'));
    }

    public function testArchivedBoardContentStaysSearchable(): void
    {
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $this->makeThread($board, $author, 'Stegosaurus retrospective', 'Public thread before archive.');
        $this->boards()->setArchived((int) $board['id'], true); // archive AFTER seeding

        $results = $this->search('Stegosaurus');
        self::assertContains(
            'Stegosaurus retrospective',
            array_column($results, 'title'),
            'archived boards remain searchable — read-only is not hidden',
        );
    }
}
