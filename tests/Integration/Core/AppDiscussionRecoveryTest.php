<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Response;
use App\Repository\BoardMemberRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadUserRepository;
use DOMDocument;
use DOMXPath;
use Tests\Support\TestCase;

/** Empty Unread views and empty tag intersections offer a way forward (Release A). */
final class AppDiscussionRecoveryTest extends TestCase
{
    private array $actor;

    protected function setUp(): void
    {
        parent::setUp();
        $this->actor = $this->makeAdmin();
        (new SettingRepository($this->db))->set('engagement_cutover_at', '2026-01-01 00:00:00');
    }

    private function dom(Response $response): DOMXPath
    {
        $this->assertStatus(200, $response);
        $doc = new DOMDocument();
        $doc->loadHTML($response->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        return new DOMXPath($doc);
    }

    private function tag(string $slug, string $name, string $kind = 'secondary'): int
    {
        return (new TagRepository($this->db))->create($slug, $name, null, (int) $this->actor['id'], $kind, 'teal');
    }

    public function test_empty_unread_lens_offers_every_topic_with_the_same_tags_and_sort(): void
    {
        $reader = $this->makeUser();
        $topic = $this->makeThread($this->makeBoard($this->makeCategory()), $this->actor);
        (new TagRepository($this->db))->setForThread((int) $topic['thread_id'], [$this->tag('alpha', 'Alpha')], (int) $this->actor['id']);
        (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], (int) $topic['thread_id'], (int) $topic['post_id']);
        $this->actingAs($reader);
        $dom = $this->dom($this->get('/tags/alpha', ['sort' => 'newest', 'unread' => '1']));
        self::assertSame('You’re caught up — no unread topics match this view.', $dom->evaluate('normalize-space(//div[@class="discussion-caught-up"]/p)'));
        self::assertSame('/tags/alpha?sort=newest', $dom->evaluate('string(//a[normalize-space(.)="Show all topics"]/@href)'));
        self::assertSame(0, $dom->query('//section[@class="discussion-empty-recovery"]')->length);
    }

    public function test_empty_intersection_lists_each_tag_with_the_count_this_viewer_may_see(): void
    {
        $member = $this->makeUser();
        $outsider = $this->makeUser();
        [$alpha, $beta, $gamma] = [$this->tag('alpha', 'Alpha', 'primary'), $this->tag('beta', 'Beta'), $this->tag('gamma', 'Gamma')];
        $category = $this->makeCategory();
        $public = $this->makeBoard($category);
        $private = $this->makeBoard($category, ['visibility' => 'private']);
        $hidden = $this->makeBoard($category, ['visibility' => 'hidden']);
        $untagged = $this->makeBoard($category);
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [$untagged['id']]);
        (new BoardMemberRepository($this->db))->add((int) $private['id'], (int) $member['id'], (int) $this->actor['id']);
        $tags = new TagRepository($this->db);
        foreach ([[$public, $alpha, null], [$public, $alpha, null], [$public, $beta, null], [$private, $alpha, null],
                  [$hidden, $alpha, null], [$untagged, $alpha, null], [$public, $alpha, 'pending'], [$public, $alpha, 'deleted']] as $i => [$board, $tagId, $state]) {
            $topic = $this->makeThread($board, $this->actor, 'Recovery ' . $i);
            $tags->setForThread((int) $topic['thread_id'], [$tagId], (int) $this->actor['id']);
            if ($state !== null) {
                $this->db->run('UPDATE threads SET is_' . $state . ' = 1 WHERE id = ?', [$topic['thread_id']]);
            }
        }
        $panel = '//section[@class="discussion-empty-recovery"]';
        foreach ([[null, '2 topics'], [$outsider, '2 topics'], [$member, '3 topics'], [$this->actor, '3 topics']] as [$viewer, $alphaCount]) {
            $viewer === null ? $this->logoutClient() : $this->actingAs($viewer);
            $dom = $this->dom($this->get('/discussions', ['tags' => 'alpha,beta']));
            self::assertSame('No visible topics use all of these tags yet.', $dom->evaluate("normalize-space($panel/h2)"));
            self::assertSame('Filter by a single tag', $dom->evaluate("normalize-space($panel/p[@id='discussion-relax-heading'])"));
            self::assertStringContainsString($alphaCount, $dom->evaluate("normalize-space($panel//a[@href='/tags/alpha'])"));
            self::assertSame(1, $dom->query("$panel//a[@href='/tags/alpha']/span[@class='primary-tag-dot']")->length);
            self::assertStringContainsString('1 topic', $dom->evaluate("normalize-space($panel//a[@href='/tags/beta'])"));
            self::assertSame('/discussions', $dom->evaluate("string($panel//a[normalize-space(.)='Clear all filters']/@href)"));
            self::assertSame('/compose?tags=alpha,beta&return=' . rawurlencode('/discussions?tags=alpha,beta'),
                $dom->evaluate("string($panel//a[normalize-space(.)='Start a topic with these tags']/@href)"));
        }
        self::assertSame([$alpha => 2, $beta => 1, $gamma => 0], $this->threads()->tagCountsForViewer(0, false, [$alpha, $beta, $gamma], 'active', true, null));
    }

    public function test_relaxation_counts_follow_the_sort_and_unread_lens(): void
    {
        $reader = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $alpha = $this->tag('alpha', 'Alpha');
        $this->tag('beta', 'Beta');
        $tags = new TagRepository($this->db);
        $answered = $this->makeThread($board, $this->actor, 'Answered');
        $quiet = $this->makeThread($board, $this->actor, 'Quiet');
        foreach ([$answered, $quiet] as $topic) {
            $tags->setForThread((int) $topic['thread_id'], [$alpha], (int) $this->actor['id']);
        }
        $this->posting()->reply($this->userEntity($this->actor), (int) $answered['thread_id'], ['body' => 'An answer.']);
        (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], (int) $quiet['thread_id'], (int) $quiet['post_id']);
        $this->actingAs($reader);
        $panel = '//section[@class="discussion-empty-recovery"]';
        $unanswered = $this->dom($this->get('/discussions', ['tags' => 'alpha,beta', 'sort' => 'unanswered']));
        self::assertStringContainsString('1 topic', $unanswered->evaluate("normalize-space($panel//a[@href='/tags/alpha?sort=unanswered'])"));
        $lens = $this->dom($this->get('/discussions', ['tags' => 'alpha,beta', 'unread' => '1']));
        // Read topics may still match, so the lens says what it counts.
        self::assertStringContainsString('1 unread topic', $lens->evaluate("normalize-space($panel//a[@href='/tags/alpha?unread=1'])"));
        self::assertSame('No unread topics use all of these tags.', $lens->evaluate("normalize-space($panel/h2)"));
        self::assertSame('/discussions?tags=alpha,beta', $lens->evaluate('string(//a[normalize-space(.)="Show all topics"]/@href)'));
    }

    public function test_search_fallback_needs_search_and_an_indexable_term(): void
    {
        foreach ([['ai', 'AI'], ['ui', 'UI'], ['css', 'CSS'], ['accessibility', 'Accessibility']] as [$slug, $name]) { $this->tag($slug, $name); }
        $search = '//a[@class="discussion-empty-search"]';
        self::assertSame(0, $this->dom($this->get('/discussions', ['tags' => 'ai,ui']))->query($search)->length);
        self::assertSame('/search?q=css', $this->dom($this->get('/discussions', ['tags' => 'css,ui']))->evaluate("string($search/@href)"));
        $dom = $this->dom($this->get('/discussions', ['tags' => 'accessibility,ui']));
        self::assertSame(['Or search posts mentioning these terms', '/search?q=accessibility'], [$dom->evaluate("normalize-space($search)"), $dom->evaluate("string($search/@href)")]);
        (new SettingRepository($this->db))->set('features', ['search' => false]);
        self::assertSame(0, $this->dom($this->get('/discussions', ['tags' => 'accessibility,ui']))->query($search)->length);
    }
}
