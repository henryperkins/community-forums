<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\App;
use App\Core\Config;
use App\Core\Response;
use App\Repository\BoardMemberRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use App\Support\TagFilter;
use DOMDocument;
use DOMXPath;
use Tests\Support\TestCase;

final class AppDiscussionIntersectionTest extends TestCase
{
    private TagRepository $tags;
    private array $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->owner = $this->makeAdmin();
        $this->tags = new TagRepository($this->db);
    }

    private function createTags(string ...$slugs): array
    {
        $ids = [];
        foreach ($slugs as $slug) {
            $ids[$slug] = $this->tags->create($slug, ucfirst($slug), null, (int) $this->owner['id']);
        }
        return $ids;
    }

    private function topic(array $board, string $title, array $tagIds): int
    {
        $id = $this->makeThread($board, $this->owner, $title)['thread_id'];
        $this->tags->setForThread($id, $tagIds, (int) $this->owner['id']);
        return $id;
    }

    private function oneTopicPerPage(): void
    {
        $items = $this->config->all();
        $items['pagination']['threads_per_page'] = 1;
        $this->app = new App(new Config($items), $this->db, $this->rateLimiter);
    }

    private function dom(Response $response): DOMXPath
    {
        $this->assertStatus(200, $response);
        $doc = new DOMDocument();
        $doc->loadHTML($response->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        return new DOMXPath($doc);
    }

    private function relatedCounts(DOMXPath $dom): array
    {
        $counts = [];
        foreach ($dom->query('//a[@data-related-tag]') as $link) {
            $counts[$link->getAttribute('data-related-tag')] = (int) $dom->evaluate('string(.//*[@class="discussion-related-count"])', $link);
        }
        return $counts;
    }

    public function test_canonical_redirects_resolve_aliases_and_duplicates_and_preserve_sort_and_page(): void
    {
        $ids = $this->createTags('former', 'beta', 'gamma', 'delta', 'epsilon', 'zeta');
        $this->tags->update($ids['former'], 'alpha', 'Alpha', null, true);
        foreach ([
            ['/discussions', ['tags' => 'BETA,former,beta'], '/discussions?tags=alpha,beta'],
            ['/discussions', ['tags' => 'beta', 'tag' => 'former'], '/discussions?tags=alpha,beta'],
            ['/discussions', ['tags' => 'former,alpha'], '/discussions?tag=alpha'],
            ['/discussions', ['tags' => 'alpha,former,beta,gamma,delta,epsilon'], '/discussions?tags=alpha,beta,delta,epsilon,gamma'],
            ['/tags/former', [], '/tags/alpha'],
            ['/tags/alpha', ['tag' => 'former'], '/tags/alpha'],
            ['/tags/former', ['tags' => 'beta'], '/discussions?tags=alpha,beta'],
        ] as [$path, $selection, $prefix]) {
            $response = $this->get($path, $selection + ['sort' => 'newest', 'page' => 3]);
            $expected = $prefix . (str_contains($prefix, '?') ? '&' : '?') . 'sort=newest&page=3';
            $this->assertStatus(301, $response);
            self::assertSame($expected, $response->getHeader('Location'));
            self::assertSame('no-store', $response->getHeader('Cache-Control'));
        }
        $this->assertStatus(400, $this->get('/discussions', ['tags' => 'alpha,beta,gamma,delta,epsilon,zeta']));
        $this->assertStatus(400, $this->get('/discussions', ['tags' => ['alpha', 'beta']]));
        $this->assertStatus(404, $this->get('/tags/alpha,beta'));
        $this->assertStatus(404, $this->get('/discussions', ['tags' => 'alpha,unknown']));
        foreach ([[true, 'hidden'], [false, 'public']] as [$enabled, $visibility]) {
            $this->tags->update($ids['former'], 'alpha', 'Alpha', null, $enabled, $visibility);
            $this->assertStatus(404, $this->get('/discussions', ['tags' => 'former,beta']));
        }
    }

    public function test_removed_aliases_and_previously_resolved_unavailable_tags_stop_matching(): void
    {
        $ids = $this->createTags('alpha', 'beta', 'gamma');
        $board = $this->makeBoard($this->makeCategory());
        $this->topic($board, 'First joint topic', array_values($ids));
        $this->topic($board, 'Second joint topic', array_values($ids));
        $this->actingAs($this->owner);
        $aliases = '/admin/tags/' . $ids['beta'] . '/aliases';
        $this->assertRedirect($this->post($aliases, ['alias_slug' => 'shortcut']));
        $filter = TagFilter::resolve($this->tags, '', 'alpha,shortcut');
        $list = fn (): array => $this->threads()->discussions(0, false, $filter->ids(), 'active', 2, 1, true);
        $available = $list();
        self::assertCount(1, $available['threads']);
        self::assertSame(2, $available['pages']);
        self::assertSame(['gamma'], array_column($available['related_tags'], 'slug'));
        self::assertSame(2, (int) $available['related_tags'][0]['thread_count']);

        $alias = $this->get('/tags/shortcut');
        $this->assertRedirect($alias, '/tags/beta');
        self::assertSame('no-store', $alias->getHeader('Cache-Control'));
        $this->assertRedirect($this->post($aliases . '/remove', ['alias_slug' => 'shortcut']));
        $this->assertStatus(404, $this->get('/tags/shortcut'));
        $this->assertStatus(404, $this->get('/discussions', ['tags' => 'alpha,shortcut']));
        $this->assertStatus(200, $this->get('/discussions', ['tags' => 'alpha,beta']));

        // The filter holds the IDs a request resolved while both tags were public.
        foreach ([[true, 'hidden'], [false, 'public']] as [$enabled, $visibility]) {
            $this->tags->update($ids['beta'], 'beta', 'Beta', null, $enabled, $visibility);
            $unavailable = $list();
            self::assertSame([], $unavailable['threads']);
            self::assertSame(1, $unavailable['pages']);
            self::assertSame([], $unavailable['related_tags']);
        }
    }

    public function test_related_counts_and_every_page_require_all_tags_on_the_viewers_listed_boards(): void
    {
        $this->oneTopicPerPage();
        $member = $this->makeUser();
        $moderator = $this->makeUser(['role' => 'moderator']);
        $category = $this->makeCategory();
        $public = $this->makeBoard($category);
        $private = $this->makeBoard($category, ['visibility' => 'private']);
        $otherPrivate = $this->makeBoard($category, ['visibility' => 'private']);
        $hidden = $this->makeBoard($category, ['visibility' => 'hidden']);
        $off = $this->makeBoard($category);
        (new BoardMemberRepository($this->db))->add((int) $private['id'], (int) $member['id'], (int) $this->owner['id']);
        $ids = $this->createTags('alpha', 'beta', 'gamma', 'member', 'admin', 'excluded', 'secret', 'disabled');
        $pair = [$ids['alpha'], $ids['beta']];
        $common = [...$pair, $ids['gamma']];
        $publicA = $this->topic($public, 'First public match', [...$common, $ids['secret'], $ids['disabled']]);
        $publicB = $this->topic($public, 'Second public match', $common);
        $memberTopic = $this->topic($private, 'Private member match', [...$common, $ids['member']]);
        $adminTopic = $this->topic($otherPrivate, 'Another private board', [...$common, $ids['admin']]);
        $excluded = [...$pair, $ids['excluded']];
        $this->topic($hidden, 'Hidden board', $excluded);
        $this->topic($off, 'Tags disabled here', $excluded);
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [$off['id']]);
        $pending = $this->topic($public, 'Awaiting moderation', $excluded);
        $deleted = $this->topic($public, 'Removed topic', $excluded);
        $this->db->run('UPDATE threads SET is_pending = 1 WHERE id = ?', [$pending]);
        $this->db->run('UPDATE threads SET is_deleted = 1 WHERE id = ?', [$deleted]);
        $this->topic($public, 'Only alpha', [$ids['alpha'], $ids['excluded']]);
        $this->topic($public, 'Only beta', [$ids['beta'], $ids['excluded']]);
        $this->tags->update($ids['secret'], 'secret', 'Secret', null, true, 'hidden');
        $this->tags->update($ids['disabled'], 'disabled', 'Disabled', null, false);

        foreach ([
            [null, [$publicA, $publicB], ['gamma' => 2]],
            [$moderator, [$publicA, $publicB], ['gamma' => 2]],
            [$member, [$publicA, $publicB, $memberTopic], ['gamma' => 3, 'member' => 1]],
            [$this->owner, [$publicA, $publicB, $memberTopic, $adminTopic], ['gamma' => 4, 'admin' => 1, 'member' => 1]],
        ] as [$viewer, $expectedIds, $expectedCounts]) {
            if ($viewer !== null) { $this->actingAs($viewer); }
            $rowIds = [];
            foreach (range(1, count($expectedIds)) as $page) {
                $dom = $this->dom($this->get('/discussions', ['tags' => 'alpha,beta', 'page' => $page]));
                self::assertSame($expectedCounts, $this->relatedCounts($dom));
                self::assertCount(1, $dom->query('//*[@data-discussion-id]'));
                $rowIds[] = (int) $dom->evaluate('string(//*[@data-discussion-id]/@data-discussion-id)');
                self::assertCount((int) ($page < count($expectedIds)), $dom->query('//a[@rel="next"]'));
            }
            sort($rowIds);
            self::assertSame($expectedIds, $rowIds);
        }
    }

    public function test_native_controls_preserve_context_and_limit_the_related_aggregate(): void
    {
        $this->oneTopicPerPage();
        $manySlugs = array_map(static fn (int $n): string => sprintf('extra-%02d', $n), range(1, 10));
        $ids = $this->createTags('alpha', 'beta', 'winner', ...$manySlugs);
        $board = $this->makeBoard($this->makeCategory());
        $this->topic($board, 'Historical topic with many subjects', array_values($ids));
        $pair = [$ids['alpha'], $ids['beta']];
        $this->topic($board, 'Another topic', [...$pair, $ids['winner']]);
        $this->actingAs($this->makeUser());
        $this->post('/tags/alpha/follow');

        $detail = $this->dom($this->get('/tags/alpha', ['sort' => 'newest']));
        self::assertSame('/discussions?tags=alpha,beta&sort=newest', $detail->evaluate('string(//a[@data-related-tag="beta"]/@href)'));
        self::assertCount(1, $detail->query('//form[@action="/discussions"]//input[@name="tags" and @value="alpha"]'));
        self::assertCount(1, $detail->query('//select[@id="discussion-tag"]/option[@value="beta"]'));
        self::assertCount(1, $detail->query('//form[@action="/tags/alpha/follow"]'));

        $dom = $this->dom($this->get('/discussions', ['tags' => 'alpha,beta', 'sort' => 'newest', 'page' => 2]));
        $origin = '/discussions?tags=alpha,beta&sort=newest&page=2';
        $compose = '/compose?tags=alpha,beta&return=' . rawurlencode($origin);
        self::assertStringEndsWith($origin, $dom->evaluate('string(//link[@rel="canonical"]/@href)'));
        self::assertSame($compose, $dom->evaluate('string(//a[contains(@class,"discussion-create")]/@href)'));
        self::assertSame($compose, $dom->evaluate('string(//*[@data-create-menu]//a[normalize-space(.)="New topic"]/@href)'));
        self::assertStringEndsWith('?return=' . rawurlencode($origin), $dom->evaluate('string(//a[@class="discussion-title"]/@href)'));
        self::assertSame('/discussions?tags=alpha,beta&sort=newest&page=1', $dom->evaluate('string(//a[@rel="prev"]/@href)'));
        self::assertSame('/discussions?tags=alpha,beta&sort=solved', $dom->evaluate('string(//a[.="Solved"]/@href)'));
        self::assertSame('/discussions?tag=beta&sort=newest', $dom->evaluate('string(//a[@aria-label="Remove Alpha filter"]/@href)'));
        self::assertSame('/discussions?tag=alpha&sort=newest', $dom->evaluate('string(//a[@aria-label="Remove Beta filter"]/@href)'));
        self::assertSame('/search?tags=alpha,beta', $dom->evaluate('string(//a[.="Search within Alpha, Beta"]/@href)'));
        self::assertCount(0, $dom->query('//*[@id="sidebar-nav"]//a[@aria-current="page"]'));
        self::assertCount(1, $dom->query('//header//a[@aria-current="page" and @data-primary-route="discussions"]'));
        $expectedCounts = ['winner' => 2] + array_fill_keys(array_slice($manySlugs, 0, 7), 1);
        self::assertSame($expectedCounts, $this->relatedCounts($dom));
        // A related tag adds itself with Add from the set, not a typed plus,
        // and still reads "Add <name>" to assistive technology.
        $related = $dom->query('//a[@data-related-tag]');
        self::assertGreaterThan(0, $related->length);
        foreach ($related as $link) {
            self::assertCount(1, $dom->query('./svg[contains(@class, "icon-plus") and @aria-hidden="true"]', $link));
            self::assertSame('Add ', $dom->evaluate('string(./span[@class="sr-only"])', $link));
            self::assertStringNotContainsString('+', $link->textContent);
        }

        $before = $this->db->metrics()['queries'];
        $this->threads()->discussions(0, false, $pair, 'active', 1, 20, true);
        self::assertLessThanOrEqual(4, $this->db->metrics()['queries'] - $before, 'The list, total, board labels and all related counts each need at most one query.');
        $four = $this->dom($this->get('/discussions', ['tags' => 'alpha,beta,extra-01,extra-02']));
        self::assertSame('/discussions?tags=alpha,beta,extra-01,extra-02,extra-03', $four->evaluate('string(//a[@data-related-tag="extra-03"]/@href)'));
        $five = $this->dom($this->get('/discussions', ['tags' => 'alpha,beta,extra-01,extra-02,extra-03']));
        self::assertCount(5, $five->query('//a[@class="discussion-chip"]'));
        self::assertCount(0, $five->query('//*[@data-related-tag] | //*[@id="discussion-tag"]'));
        self::assertSame('/discussions?tags=alpha,beta,extra-01,extra-03', $five->evaluate('string(//a[@aria-label="Remove Extra-02 filter"]/@href)'));
    }

    public function test_suggestions_follow_status_filters_workflow_rollback_and_empty_results(): void
    {
        $ids = $this->createTags('alpha', 'beta', 'question', 'decision', 'accepted', 'unused');
        $board = $this->makeBoard($this->makeCategory());
        $pair = [$ids['alpha'], $ids['beta']];
        $open = $this->topic($board, 'Open without replies', [...$pair, $ids['question']]);
        $solved = $this->topic($board, 'Workflow solution', [...$pair, $ids['decision']]);
        $answered = $this->topic($board, 'Accepted reply', [...$pair, $ids['accepted']]);
        $author = $this->userEntity($this->owner);
        $this->posting()->reply($author, $solved, ['body' => 'This fixes the issue.']);
        $answerId = $this->posting()->reply($author, $answered, ['body' => 'Accepted solution.']);
        $this->db->run("UPDATE threads SET status = 'solved' WHERE id = ?", [$solved]);
        $this->db->run('UPDATE threads SET accepted_answer_post_id = ? WHERE id = ?', [$answerId, $answered]);
        $settings = new SettingRepository($this->db);
        foreach ([
            [true, 'unanswered', [$open], ['question' => 1]],
            [true, 'solved', [$solved, $answered], ['accepted' => 1, 'decision' => 1]],
            [false, 'solved', [$answered], ['accepted' => 1]],
        ] as [$workflow, $sort, $rowIds, $expectedCounts]) {
            $settings->set('features', ['topic_workflow' => $workflow, 'search' => false]);
            $dom = $this->dom($this->get('/discussions', ['tags' => 'alpha,beta', 'sort' => $sort]));
            self::assertSame($expectedCounts, $this->relatedCounts($dom));
            self::assertCount(count($rowIds), $dom->query('//*[@data-discussion-id]'));
            foreach ($rowIds as $id) {
                self::assertCount(1, $dom->query('//*[@data-discussion-id="' . $id . '"]'));
            }
            self::assertCount(0, $dom->query('//a[contains(@class,"discussion-search") or starts-with(normalize-space(.),"Search within")]'));
        }
        $empty = $this->dom($this->get('/discussions', ['tags' => 'alpha,unused']));
        self::assertCount(0, $empty->query('//*[@data-discussion-id or @data-related-tag] | //*[normalize-space(text())="Related tags"]'));
        self::assertCount(2, $empty->query('//a[@class="discussion-chip"]'));
        self::assertSame('No visible topics use all of these tags yet.', $empty->evaluate('normalize-space(//section[@class="discussion-empty-recovery"]/h2)'));
        $settings->set('features', ['tags' => false]);
        $this->assertStatus(404, $this->get('/discussions', ['tags' => 'alpha,beta']));
        $plain = $this->dom($this->get('/discussions'));
        self::assertCount(0, $plain->query('//*[@id="discussion-tag" or @data-related-tag or @class="discussion-tag"]'));
    }
}
