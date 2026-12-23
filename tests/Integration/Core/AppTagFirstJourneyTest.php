<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\App;
use App\Core\Config;
use App\Core\Response;
use App\Repository\BoardMemberRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use DOMDocument;
use DOMXPath;
use Tests\Support\TestCase;

final class AppTagFirstJourneyTest extends TestCase
{
    private function dom(Response $response): DOMXPath
    {
        $this->assertStatus(200, $response);
        $doc = new DOMDocument();
        $doc->loadHTML($response->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        return new DOMXPath($doc);
    }

    private function rowIds(Response $response): array
    {
        $ids = [];
        foreach ($this->dom($response)->query('//*[@data-discussion-id]') as $row) {
            $ids[] = (int) $row->getAttribute('data-discussion-id');
        }
        return $ids;
    }

    public function test_tag_help_only_links_to_available_follow_destinations(): void
    {
        $owner = $this->makeAdmin();
        $this->actingAs($this->makeUser());
        (new TagRepository($this->db))->create('follow-help', 'Follow help', null, (int) $owner['id']);
        $settings = new SettingRepository($this->db);
        foreach ([false, true] as $expanded) {
            foreach ([false, true] as $engagement) {
                foreach ([false, true] as $community) {
                    $settings->set('features', ['expanded_feeds' => $expanded, 'engagement' => $engagement, 'community' => $community]);
                    $dom = $this->dom($this->get('/tags/follow-help'));
                    self::assertCount((int) $expanded, $dom->query('//form[@action="/tags/follow-help/follow"]'));
                    // Above the topics on a computer, after them on a phone (ADR 0077).
                    foreach (['wide-only', 'phone-only'] as $place) {
                        $help = '//*[@data-tag-follow-help and contains(@class,"' . $place . '")]';
                        self::assertCount((int) $expanded, $dom->query($help . '[contains(.,"Followed tags")]'));
                        self::assertCount((int) ($expanded && $engagement), $dom->query($help . '//a[@href="/inbox?scope=for_you"]'));
                        self::assertCount((int) ($expanded && $community), $dom->query($help . '//a[@href="/feed"]'));
                    }
                }
            }
        }
    }

    public function test_guest_discovery_member_follow_draft_retry_and_return_to_filtered_list(): void
    {
        $owner = $this->makeAdmin();
        $member = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $tags = new TagRepository($this->db);
        $subject = $tags->create('accessibility', 'Accessibility', 'Inclusive interfaces', (int) $owner['id']);
        $tags->create('accessibility-reviews', 'Accessibility reviews', null, (int) $owner['id']);
        $source = $this->makeThread($board, $owner, 'A clearer focus indicator');
        $tags->setForThread($source['thread_id'], [$subject], (int) $owner['id']);
        $hit = $this->dom($this->get('/search', ['q' => 'Accessibility']));
        $links = $hit->query('//section[@aria-labelledby="matching-tags"]//a');
        self::assertSame('/tags/accessibility', $links->item(0)->getAttribute('href'));
        self::assertStringContainsString('1 topic', $links->item(0)->textContent);
        self::assertSame([$source['thread_id']], $this->rowIds($this->get('/tags/accessibility')));
        $route = '/discussions?tag=accessibility';
        $list = $this->dom($this->get('/discussions', ['tag' => 'accessibility']));
        self::assertSame(0, $list->query('//*[@class="discussion-board"]')->length);
        self::assertSame('public', $this->boards()->find((int) $board['id'])['visibility']);
        self::assertSame('/compose?tag=accessibility&return=' . rawurlencode($route),
            $list->query('//a[contains(@class,"discussion-create")]')->item(0)->getAttribute('href'));

        $this->actingAs($member);
        $this->assertRedirect($this->post('/tags/accessibility/follow'), '/tags/accessibility');
        $currentRail = '//*[@id="sidebar-nav"]//a[@aria-current="page"]';
        foreach (['/discussions' => ['tag' => 'accessibility', 'sort' => 'newest'], '/tags/accessibility' => []] as $path => $query) {
            $dom = $this->dom($this->get($path, $query));
            $current = $dom->query($currentRail);
            self::assertCount(1, $current);
            // Followed tags open the subject page itself.
            self::assertSame('/tags/accessibility', $current->item(0)->getAttribute('href'));
            self::assertStringContainsString('is-active', $current->item(0)->getAttribute('class'));
            self::assertCount(1, $dom->query('//*[@data-subheader]//h1'));
            self::assertCount(0, $dom->query('//*[@data-subheader]//a[contains(@class,"discussion-create")]'));
            $pageAction = $dom->query('//*[@data-subheader]/following-sibling::*//a[contains(@class,"discussion-create")]');
            self::assertCount(1, $pageAction);
            $topicLink = $dom->query('//*[@data-create-menu]//a[1]');
            self::assertCount(1, $topicLink);
            self::assertSame($pageAction->item(0)->getAttribute('href'), $topicLink->item(0)->getAttribute('href'));
        }
        foreach ([[], ['tag' => 'accessibility-reviews']] as $query) {
            $dom = $this->dom($this->get('/discussions', $query));
            self::assertCount(0, $dom->query($currentRail));
            self::assertCount(1, $dom->query('//header//a[@data-primary-route="discussions" and @aria-current="page"]'));
        }
        $this->assertSeeText($this->get('/inbox', ['scope' => 'for_you']), 'Because you follow Accessibility');
        $this->assertSeeText($this->get('/tags'), 'class="tag-followed">Following');
        $checked = 'name="tag_ids[]" value="' . $subject . '" checked';
        $this->assertSeeText($this->get('/compose', ['tag' => 'accessibility']), $checked);
        $draftFields = ['board_id' => (string) $board['id'], 'tag_ids' => [(string) $subject]];
        $post = $draftFields + ['body' => 'Keep this draft text.', 'return' => $route, 'idempotency_key' => 'tag-journey'];
        $rejected = $this->post('/threads', $post);
        $this->assertStatus(422, $rejected);
        $this->assertSeeText($rejected, $checked);
        $this->assertSeeText($rejected, $post['body']);
        $save = $this->post('/api/drafts/~2Fthreads', [
            'body' => $post['body'], 'metadata' => json_encode(['state' => ['version' => 1, 'fields' => $draftFields]]),
        ]);
        $this->assertStatus(200, $save);
        $savedId = json_decode($save->body(), true, flags: JSON_THROW_ON_ERROR)['draft']['id'];
        $this->assertSeeText($this->get('/compose', ['draft' => $savedId]), $checked);
        $post['title'] = 'Readable keyboard shortcuts';
        $created = $this->post('/threads', $post);
        $this->assertRedirectContains($created, '?return=' . rawurlencode($route));
        $location = $created->getHeader('Location');
        $this->assertRedirect($this->post('/threads', $post), $location);
        $topic = $this->db->fetch('SELECT id FROM threads WHERE title = ?', [$post['title']]);
        self::assertSame([$subject], array_map('intval', array_column($tags->forThread((int) $topic['id']), 'id')));
        self::assertSame([(int) $topic['id'], $source['thread_id']], $this->rowIds($this->get('/discussions', ['tag' => 'accessibility'])));
        $reader = $this->dom($this->get(explode('?', $location)[0], ['return' => $route]));
        self::assertSame($route . '#discussion-' . $topic['id'], $reader->query('//a[normalize-space(.)="Back to Discussions"]')->item(0)->getAttribute('href'));
    }

    public function test_counts_and_lists_apply_the_same_board_and_topic_visibility_for_every_viewer(): void
    {
        $admin = $this->makeAdmin();
        $member = $this->makeUser();
        $category = $this->makeCategory();
        $tags = new TagRepository($this->db);
        $tag = $tags->create('accessibility', 'Accessibility', null, (int) $admin['id']);
        $ids = [];
        foreach (['public', 'private', 'hidden', 'off', 'pending', 'deleted'] as $kind) {
            $visibility = in_array($kind, ['private', 'hidden'], true) ? $kind : 'public';
            $board = $this->makeBoard($category, ['visibility' => $visibility]);
            $ids[$kind] = $this->makeThread($board, $admin, $kind)['thread_id'];
            $tags->setForThread($ids[$kind], [$tag], (int) $admin['id']);
            if ($kind === 'private') {
                (new BoardMemberRepository($this->db))->add((int) $board['id'], (int) $member['id'], (int) $admin['id']);
            } elseif ($kind === 'off') {
                $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [$board['id']]);
            } elseif ($kind === 'pending' || $kind === 'deleted') {
                $this->db->run('UPDATE threads SET is_' . $kind . ' = 1 WHERE id = ?', [$ids[$kind]]);
            }
        }
        foreach ([null, $member, $admin] as $viewer) {
            if ($viewer !== null) { $this->actingAs($viewer); }
            $expected = $viewer === null ? [$ids['public']] : [$ids['private'], $ids['public']];
            foreach ([['/discussions', ['tag' => 'accessibility']], ['/tags/accessibility', []]] as [$path, $query]) {
                self::assertSame($expected, $this->rowIds($this->get($path, $query)), $path);
            }
            foreach ([['/search', ['q' => 'Accessibility']], ['/tags', ['q' => 'access']], ['/', ['pane' => 'tags', 'q' => 'access']]] as [$path, $query]) {
                $cards = $this->dom($this->get($path, $query))->query('//a[@data-directory-tag="accessibility"]');
                self::assertSame(1, $cards->length, $path);
                self::assertStringContainsString(count($expected) . ' topic', $cards->item(0)->textContent);
            }
            $all = $this->dom($this->get('/discussions'));
            self::assertSame(1, $all->query('//*[@data-discussion-id="' . $ids['off'] . '"]')->length);
            self::assertSame(0, $all->query('//*[@data-discussion-id="' . $ids['off'] . '"]//a[@class="discussion-tag"]')->length);
        }
    }

    public function test_sort_pagination_and_row_links_preserve_the_filtered_view(): void
    {
        $items = $this->config->all();
        $items['pagination']['threads_per_page'] = 2;
        $this->app = new App(new Config($items), $this->db, $this->rateLimiter);
        $admin = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory());
        $repo = new TagRepository($this->db);
        $tag = $repo->create('accessibility', 'Accessibility', null, (int) $admin['id']);
        $a = $this->makeThread($board, $admin, 'Oldest topic')['thread_id'];
        $b = $this->makeThread($board, $admin, 'Middle topic')['thread_id'];
        $c = $this->makeThread($board, $admin, 'Newest topic')['thread_id'];
        foreach ([$a, $b, $c] as $n => $id) {
            $repo->setForThread($id, [$tag], (int) $admin['id']);
            $this->db->run('UPDATE threads SET created_at = ?, last_post_at = ? WHERE id = ?',
                ['2026-01-0' . (1 + $n), '2026-01-0' . (6 - $n), $id]);
        }
        $this->db->run("UPDATE threads SET reply_count = 1, status = 'solved' WHERE id = ?", [$b]);
        $get = fn (string $sort, int $page = 1) => $this->get('/discussions', ['tag' => 'accessibility', 'sort' => $sort, 'page' => $page]);
        self::assertSame([$a, $b], $this->rowIds($get('active')));
        self::assertSame([$c, $b], $this->rowIds($get('newest')));
        self::assertSame([$a, $c], $this->rowIds($get('unanswered')));
        self::assertSame([$b], $this->rowIds($get('solved')));
        self::assertSame([$a], $this->rowIds($get('newest', 99)));
        $last = $this->dom($get('newest', 2));
        self::assertSame('/discussions?tag=accessibility&sort=newest&page=1', $last->query('//a[@rel="prev"]')->item(0)->getAttribute('href'));
        self::assertStringEndsWith(rawurlencode('/discussions?tag=accessibility&sort=newest&page=2'), $last->query('//a[@class="discussion-title"]')->item(0)->getAttribute('href'));
        self::assertSame('/discussions?sort=newest', $last->query('//a[@class="discussion-chip"]')->item(0)->getAttribute('href'));
    }

    public function test_chained_aliases_redirect_once_and_inactive_destinations_are_absent(): void
    {
        $admin = $this->makeAdmin();
        $repo = new TagRepository($this->db);
        $old = $repo->create('first-name', 'First', null, (int) $admin['id']);
        $repo->update($old, 'renamed', 'Rename', null, true);
        $middle = $repo->create('middle', 'Middle', null, (int) $admin['id']);
        $last = $repo->create('final-subject', 'Final subject', null, (int) $admin['id']);
        $repo->mergeInto($old, $middle);
        $repo->mergeInto($middle, $last);
        self::assertSame([$last], array_values(array_unique(array_map('intval', array_column(
            $this->db->fetchAll('SELECT tag_id FROM tag_aliases'), 'tag_id',
        )))));
        // Reproduce a previously stored chain. It must reach the final URL in a single HTTP redirect.
        $this->db->run('UPDATE tag_aliases SET tag_id = ? WHERE alias_slug = ?', [$middle, 'first-name']);
        foreach (['first-name', 'renamed', 'middle'] as $slug) {
            $query = ['sort' => 'newest', 'page' => 2, 'unknown' => 'discard'];
            $tag = $this->get('/tags/' . $slug, $query);
            $this->assertStatus(301, $tag);
            $this->assertRedirect($tag, '/tags/final-subject?sort=newest&page=2');
            $index = $this->get('/discussions', ['tag' => $slug] + $query);
            $this->assertStatus(301, $index);
            $this->assertRedirect($index, '/discussions?tag=final-subject&sort=newest&page=2');
        }
        $map = $this->get('/sitemap.xml');
        $this->assertSeeText($map, '/tags</loc>');
        $this->assertSeeText($map, '/tags/final-subject</loc>');
        $this->assertDontSeeText($map, '/tags/middle</loc>');
        foreach ([[false, 'public'], [true, 'hidden']] as [$enabled, $visibility]) {
            $repo->update($last, 'final-subject', 'Final subject', null, $enabled, $visibility);
            foreach (['/tags/first-name', '/tags/final-subject'] as $path) { $this->assertStatus(404, $this->get($path)); }
            $this->assertDontSeeText($this->get('/sitemap.xml'), '/tags/final-subject');
        }
    }

    public function test_for_you_names_one_eligible_tag_and_obeys_each_rollback(): void
    {
        $owner = $this->makeAdmin();
        $reader = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $id = $this->makeThread($board, $owner, 'Unique tagged discussion')['thread_id'];
        $repo = new TagRepository($this->db);
        $tags = [];
        $this->actingAs($reader);
        foreach (['keyboard' => 'Keyboard', 'accessibility' => 'Accessibility'] as $slug => $name) {
            $tags[$slug] = $repo->create($slug, $name, null, (int) $owner['id']);
            $this->assertRedirect($this->post("/tags/$slug/follow"));
        }
        $repo->setForThread($id, array_values($tags), (int) $owner['id']);
        $inbox = fn () => $this->get('/inbox', ['scope' => 'for_you', 'order' => 'newest']);
        $this->assertSeeText($inbox(), 'Because you follow Accessibility');
        $repo->update($tags['accessibility'], 'accessibility', 'Accessibility', null, true, 'hidden');
        $this->assertSeeText($inbox(), 'Because you follow Keyboard');
        $repo->update($tags['keyboard'], 'keyboard', 'Keyboard', null, false);
        $this->assertDontSeeText($inbox(), 'Unique tagged discussion');
        $repo->update($tags['keyboard'], 'keyboard', 'Keyboard', null, true);
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [$board['id']]);
        $this->assertDontSeeText($inbox(), 'Unique tagged discussion');
        $this->db->run('UPDATE boards SET tags_enabled = 1 WHERE id = ?', [$board['id']]);
        (new SettingRepository($this->db))->set('features', ['tags' => false]);
        $this->assertDontSeeText($inbox(), 'Unique tagged discussion');
        $this->assertStatus(404, $this->get('/discussions', ['tag' => 'keyboard']));
        $this->assertDontSeeText($this->get('/discussions'), 'Filter by tag');
        $this->assertDontSeeText($this->get('/search', ['q' => 'keyboard']), 'Matching tags');
        $this->assertDontSeeText($this->get('/sitemap.xml'), '/tags</loc>');
    }

    public function test_member_create_button_is_marked_for_the_phone_context_row(): void
    {
        $owner = $this->makeAdmin();
        (new TagRepository($this->db))->create('marker', 'Marker', null, (int) $owner['id']);
        $guest = $this->dom($this->get('/discussions'));
        self::assertCount(1, $guest->query('//a[contains(@class,"discussion-create")]'));
        self::assertCount(0, $guest->query('//*[@data-member-create] | //header[@data-create-only]'));
        $this->actingAs($this->makeUser());
        $list = $this->dom($this->get('/discussions'));
        self::assertCount(1, $list->query('//header[@data-create-only]/a[contains(@class,"discussion-create") and @data-member-create]'));
        self::assertCount(1, $list->query('//header[@data-create-only]/*'));
        $tagPage = $this->dom($this->get('/tags/marker'));
        self::assertCount(1, $tagPage->query('//a[contains(@class,"discussion-create") and @data-member-create]'));
        self::assertCount(0, $tagPage->query('//header[@data-create-only]'), 'the follow help keeps the header');
        (new SettingRepository($this->db))->set('features', ['expanded_feeds' => false]);
        $bare = $this->dom($this->get('/tags/marker'));
        self::assertCount(1, $bare->query('//header[contains(@class,"board-header") and @data-create-only]/*'));
    }
}
