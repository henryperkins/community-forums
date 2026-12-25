<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\App;
use App\Core\Config;
use App\Core\Database;
use App\Core\Response;
use App\Repository\BoardMemberRepository;
use App\Repository\SavedFeedRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use App\Support\SavedFeedFilter;
use DOMDocument;
use DOMXPath;
use Tests\Support\TestCase;

final class AppTagTaxonomyTest extends TestCase
{
    private function dom(Response $response, int $status = 200): DOMXPath
    {
        $this->assertStatus($status, $response);
        $doc = new DOMDocument();
        $doc->loadHTML($response->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        return new DOMXPath($doc);
    }

    public function test_migration_0088_columns_defaults_legacy_inserts_and_idempotent_replay(): void
    {
        $admin = $this->makeAdmin();

        foreach ([
            'kind' => ['enum(\'primary\',\'secondary\')', 'secondary'],
            'tone' => ['varchar(24)', 'neutral'],
            'position' => ['int', '0'],
        ] as $column => [$typePrefix, $default]) {
            $row = $this->db->fetch(
                "SELECT COLUMN_TYPE AS column_type, IS_NULLABLE AS is_nullable, COLUMN_DEFAULT AS column_default
                 FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tags' AND COLUMN_NAME = ?",
                [$column],
            );
            self::assertNotNull($row, "Missing tags.{$column}");
            self::assertStringStartsWith($typePrefix, strtolower((string) $row['column_type']));
            self::assertSame('NO', $row['is_nullable']);
            self::assertSame($default, trim((string) $row['column_default'], "'"));
        }

        // Legacy Release 3 INSERT without the new columns receives Secondary/neutral/0 defaults.
        $legacyId = (int) $this->db->insert(
            "INSERT INTO tags (slug, name, description, created_by, created_at) VALUES ('legacy-insert', 'Legacy Insert', NULL, ?, UTC_TIMESTAMP())",
            [(int) $admin['id']],
        );
        $legacy = $this->db->fetch('SELECT kind, tone, position FROM tags WHERE id = ?', [$legacyId]);
        self::assertSame('secondary', $legacy['kind']);
        self::assertSame('neutral', $legacy['tone']);
        self::assertSame(0, (int) $legacy['position']);

        // Replay is guarded: up() emits zero DDL and leaves this test transaction uncommitted.
        $admins = (int) $this->db->fetchValue("SELECT COUNT(*) FROM users WHERE role = 'admin'");
        (require dirname(__DIR__, 3) . '/database/migrations/0088_tag_taxonomy.php')->up($this->pdo);
        self::assertTrue($this->pdo->inTransaction());
        self::assertSame(
            $admins - 1,
            (int) (new Database($GLOBALS['__RB_TEST_DBCONFIG']))->fetchValue("SELECT COUNT(*) FROM users WHERE role = 'admin'"),
        );
    }

    public function test_admin_curation_validation_omitted_fields_zero_position_and_restricted_writes(): void
    {
        $admin = $this->makeAdmin(['username' => 'taxonomy_admin']);
        $this->actingAs($admin);

        // Create with omitted taxonomy fields takes defaults (secondary / neutral / 0).
        $this->assertRedirect($this->post('/admin/tags', ['name' => 'Defaulted', 'slug' => 'defaulted']));
        $defaulted = $this->db->fetch("SELECT * FROM tags WHERE slug = 'defaulted'");
        self::assertSame('secondary', $defaulted['kind']);
        self::assertSame('neutral', $defaulted['tone']);
        self::assertSame(0, (int) $defaulted['position']);

        // Create with explicit primary, teal, and position "0" + max int.
        $this->assertRedirect($this->post('/admin/tags', [
            'name' => 'Accessibility', 'slug' => 'accessibility',
            'kind' => 'primary', 'tone' => 'teal', 'position' => '0',
        ]));
        $a11y = $this->db->fetch("SELECT * FROM tags WHERE slug = 'accessibility'");
        self::assertSame('primary', $a11y['kind']);
        self::assertSame('teal', $a11y['tone']);
        self::assertSame(0, (int) $a11y['position']);

        $this->assertRedirect($this->post('/admin/tags', [
            'name' => 'Max Order', 'slug' => 'max-order',
            'kind' => 'primary', 'tone' => 'rose', 'position' => '2147483647',
        ]));
        self::assertSame(2147483647, (int) $this->db->fetchValue("SELECT position FROM tags WHERE slug = 'max-order'"));

        // Invalid create fields return 422 preserving typed values.
        foreach ([
            ['kind' => 'invalid', 'tone' => 'teal', 'position' => '3'],
            ['kind' => 'primary', 'tone' => 'neon', 'position' => '3'],
            ['kind' => 'primary', 'tone' => 'blue', 'position' => ''],
            ['kind' => 'primary', 'tone' => 'blue', 'position' => '-1'],
            ['kind' => 'primary', 'tone' => 'blue', 'position' => '2147483648'],
            ['kind' => 'primary', 'tone' => 'blue', 'position' => 'abc'],
        ] as $bad) {
            $res = $this->post('/admin/tags', ['name' => 'Kept Name', 'slug' => 'kept-bad-slug'] + $bad);
            $this->assertStatus(422, $res);
            self::assertStringContainsString('Kept Name', $res->body());
            self::assertStringContainsString('kept-bad-slug', $res->body());
            if ($bad['position'] !== '') {
                self::assertStringContainsString('value="' . $bad['position'] . '"', $res->body());
            }
        }
        self::assertSame(0, (int) $this->db->fetchValue("SELECT COUNT(*) FROM tags WHERE slug = 'kept-bad-slug'"));

        // Update with omitted kind/tone/position preserves stored metadata (legacy form compatibility).
        $id = (int) $a11y['id'];
        $this->db->run('UPDATE tags SET position = 12 WHERE id = ?', [$id]);
        $this->assertRedirect($this->post("/admin/tags/{$id}", [
            'name' => 'Accessibility Renamed', 'slug' => 'accessibility',
            'description' => 'Updated note', 'visibility' => 'public', 'enabled' => '1',
        ]));
        $afterLegacyEdit = $this->db->fetch('SELECT * FROM tags WHERE id = ?', [$id]);
        self::assertSame('Accessibility Renamed', $afterLegacyEdit['name']);
        self::assertSame('primary', $afterLegacyEdit['kind']);
        self::assertSame('teal', $afterLegacyEdit['tone']);
        self::assertSame(12, (int) $afterLegacyEdit['position']);

        // Explicit blank position on update returns 422 preserving the blank input and leaving DB intact.
        $blank = $this->post("/admin/tags/{$id}", [
            'name' => 'Accessibility Renamed', 'slug' => 'accessibility',
            'kind' => 'primary', 'tone' => 'teal', 'position' => '',
            'visibility' => 'public', 'enabled' => '1',
        ]);
        $blankDom = $this->dom($blank, 422);
        $posInput = $blankDom->query('//input[@id="tag-position-' . $id . '"]');
        self::assertSame(1, $posInput->length);
        self::assertSame('', $posInput->item(0)->getAttribute('value'));
        self::assertSame('true', $posInput->item(0)->getAttribute('aria-invalid'));
        self::assertSame(12, (int) $this->db->fetchValue('SELECT position FROM tags WHERE id = ?', [$id]));

        // Explicit "0" on update saves 0.
        $this->assertRedirect($this->post("/admin/tags/{$id}", [
            'name' => 'Accessibility Renamed', 'slug' => 'accessibility',
            'kind' => 'primary', 'tone' => 'indigo', 'position' => '0',
            'visibility' => 'public', 'enabled' => '1',
        ]));
        $updated = $this->db->fetch('SELECT kind, tone, position FROM tags WHERE id = ?', [$id]);
        self::assertSame(['kind' => 'primary', 'tone' => 'indigo', 'position' => 0], [
            'kind' => $updated['kind'], 'tone' => $updated['tone'], 'position' => (int) $updated['position'],
        ]);

        // Demoting retains tone and position for later re-promotion while keeping ID.
        $this->db->run('UPDATE tags SET position = 9 WHERE id = ?', [$id]);
        $this->assertRedirect($this->post("/admin/tags/{$id}", [
            'name' => 'Accessibility Renamed', 'slug' => 'accessibility',
            'kind' => 'secondary', 'tone' => 'indigo', 'position' => '9',
            'visibility' => 'public', 'enabled' => '1',
        ]));
        $demoted = $this->db->fetch('SELECT kind, tone, position FROM tags WHERE id = ?', [$id]);
        self::assertSame('secondary', $demoted['kind']);
        self::assertSame('indigo', $demoted['tone']);
        self::assertSame(9, (int) $demoted['position']);

        // Suspended admin is write-gated on create and update (state beats role).
        $this->db->run("UPDATE users SET status = 'suspended' WHERE id = ?", [(int) $admin['id']]);
        $this->assertStatus(403, $this->post('/admin/tags', ['name' => 'Blocked', 'kind' => 'primary', 'tone' => 'blue', 'position' => '1']));
        $this->assertStatus(403, $this->post("/admin/tags/{$id}", ['name' => 'Blocked', 'slug' => 'accessibility', 'kind' => 'primary', 'tone' => 'blue', 'position' => '1', 'enabled' => '1']));
    }

    public function test_admin_primary_order_sort_runs_before_pagination_and_ignores_secondary_position(): void
    {
        $admin = $this->makeAdmin(['username' => 'sort_admin']);
        $repo = new TagRepository($this->db);

        // 4 Primary tags (with tie-breaks by name and ID) + 6 Secondary tags (including retained low position on Zulu).
        $repo->create('p-late', 'P Late', null, (int) $admin['id'], 'primary', 'amber', 20);
        $pTieB = $repo->create('p-tie-b', 'P Tie', null, (int) $admin['id'], 'primary', 'blue', 5);
        $pTieA = $repo->create('p-tie-a', 'P Tie', null, (int) $admin['id'], 'primary', 'teal', 5);
        $repo->create('p-first', 'P First', null, (int) $admin['id'], 'primary', 'indigo', 1);

        $repo->create('s-zulu', 'S Zulu', null, (int) $admin['id'], 'secondary', 'rose', 0);
        $repo->create('s-yankee', 'S Yankee', null, (int) $admin['id'], 'secondary', 'blue', 1);
        $repo->create('s-alpha', 'S Alpha', null, (int) $admin['id'], 'secondary', 'neutral', 99);
        $repo->create('s-bravo', 'S Bravo', null, (int) $admin['id'], 'secondary', 'neutral', 50);
        $repo->create('s-charlie', 'S Charlie', null, (int) $admin['id'], 'secondary', 'neutral', 10);
        $repo->create('s-delta', 'S Delta', null, (int) $admin['id'], 'secondary', 'neutral', 5);

        $this->actingAs($admin);
        $slugs = function (int $page): array {
            $dom = $this->dom($this->get('/admin/tags', ['sort' => 'primary', 'page' => (string) $page]));
            $values = [];
            foreach ($dom->query('//input[contains(@class,"content-tag-slug")]') as $node) {
                $values[] = $node->getAttribute('value');
            }
            return $values;
        };

        // Note $pTieB was inserted before $pTieA, so $pTieB has smaller numeric ID for identical (position=5, name='P Tie').
        self::assertTrue($pTieB < $pTieA);
        self::assertSame(
            ['p-first', 'p-tie-b', 'p-tie-a', 'p-late', 's-alpha', 's-bravo', 's-charlie', 's-delta'],
            $slugs(1),
        );
        self::assertSame(['s-yankee', 's-zulu'], $slugs(2));
    }

    public function test_merge_keeps_destination_taxonomy_and_retired_source_leaves_saved_feed_unavailable(): void
    {
        $admin = $this->makeAdmin(['username' => 'merge_tax_admin']);
        $member = $this->makeUser(['username' => 'merge_tax_member']);
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $admin, 'Merged subject topic');
        $repo = new TagRepository($this->db);

        $source = $repo->create('source-primary', 'Source Primary', null, (int) $admin['id'], 'primary', 'rose', 1);
        $target = $repo->create('target-secondary', 'Target Secondary', null, (int) $admin['id'], 'secondary', 'emerald', 42);
        $repo->setForThread((int) $thread['thread_id'], [$source], (int) $admin['id']);

        $feedId = (new SavedFeedRepository($this->db))->create(
            (int) $member['id'],
            'Source feed',
            SavedFeedFilter::encode([], [$source]),
            false,
        );

        $this->actingAs($admin);
        $this->assertRedirect($this->post("/admin/tags/{$source}/merge", ['target_id' => (string) $target]));

        // Destination retains its own kind, tone and position; source slug aliases to destination.
        $dest = $repo->find($target);
        self::assertSame('secondary', $dest['kind']);
        self::assertSame('emerald', $dest['tone']);
        self::assertSame(42, (int) $dest['position']);
        $redirect = $this->get('/tags/source-primary');
        $this->assertStatus(301, $redirect);
        $this->assertRedirect($redirect, '/tags/target-secondary');

        // Saved feed keeps original tag ID and fails closed as unavailable.
        $this->actingAs($member);
        $feedPage = $this->get('/feeds/saved/' . $feedId);
        $this->assertStatus(200, $feedPage);
        $this->assertSeeText($feedPage, 'One selected tag is unavailable.');
        $this->assertDontSeeText($feedPage, 'Merged subject topic');
    }

    public function test_rail_promotion_deduplication_current_state_and_global_flag(): void
    {
        $admin = $this->makeAdmin(['username' => 'rail_admin']);
        $member = $this->makeUser(['username' => 'rail_member']);
        $repo = new TagRepository($this->db);

        // All-Secondary catalogue: no Primary rail group; flat list on /tags and /?pane=tags.
        $secOnly = $repo->create('secondary-only', 'Secondary Only', null, (int) $admin['id']);
        foreach ([['/tags', []], ['/', ['pane' => 'tags']]] as [$path, $query]) {
            $dom = $this->dom($this->get($path, $query));
            self::assertSame(0, $dom->query('//*[@data-primary-tags]')->length, $path);
            self::assertSame(0, $dom->query('//*[@id="tag-catalogue-primary"]')->length, $path);
            self::assertSame(1, $dom->query('//a[@data-directory-tag="secondary-only" and @data-tag-kind="secondary"]')->length, $path);
        }

        // Add enabled public Primary tags (with zero topics!), plus hidden/disabled Primary tags that must stay hidden.
        $pSecond = $repo->create('keyboards', 'Keyboards', null, (int) $admin['id'], 'primary', 'blue', 10);
        $pFirst = $repo->create('accessibility', 'Accessibility', null, (int) $admin['id'], 'primary', 'teal', 2);
        $pHidden = $repo->create('staff-only', 'Staff Only', null, (int) $admin['id'], 'primary', 'rose', 0);
        $repo->update($pHidden, 'staff-only', 'Staff Only', null, true, 'hidden', 'primary', 'rose', 0);
        $pDisabled = $repo->create('retired-primary', 'Retired Primary', null, (int) $admin['id'], 'primary', 'amber', 0);
        $repo->update($pDisabled, 'retired-primary', 'Retired Primary', null, false, 'public', 'primary', 'amber', 0);

        // Guest sees enabled public Primary tags immediately below Explore, ordered by position/name/id, linking to /tags/{slug}.
        $guestDom = $this->dom($this->get('/'));
        $primaryLinks = $guestDom->query('//*[@data-primary-tags]//a');
        self::assertSame(2, $primaryLinks->length);
        self::assertSame('/tags/accessibility', $primaryLinks->item(0)->getAttribute('href'));
        self::assertSame('teal', $primaryLinks->item(0)->getAttribute('data-tag-tone'));
        self::assertSame('/tags/keyboards', $primaryLinks->item(1)->getAttribute('href'));
        self::assertSame('blue', $primaryLinks->item(1)->getAttribute('data-tag-tone'));
        self::assertSame(0, $guestDom->query('//*[@data-primary-tags]//a[@data-primary-tag="staff-only" or @data-primary-tag="retired-primary"]')->length);
        // Primary group appears immediately after data-directory-nav.
        self::assertSame(1, $guestDom->query('//*[@data-directory-nav]/following-sibling::*[1][@data-primary-tags]')->length);

        // Zero-count public Primary tag shows 0 topics in catalogue.
        $catDom = $this->dom($this->get('/tags'));
        self::assertSame(1, $catDom->query('//*[@id="tag-catalogue-primary"]')->length);
        self::assertSame(1, $catDom->query('//*[@id="tag-catalogue-secondary"]')->length);
        self::assertStringContainsString('0 topics', $catDom->query('//a[@data-directory-tag="accessibility"]')->item(0)->textContent);

        // Member follows Primary tag Accessibility ONLY: deduplicated by ID -> Followed tags section omitted!
        $this->actingAs($member);
        $this->assertRedirect($this->post('/tags/accessibility/follow'));
        $afterFollow = $this->dom($this->get('/tags/accessibility'));
        self::assertSame(0, $afterFollow->query('//*[contains(@class,"followed-tags")]')->length);
        self::assertSame(1, $afterFollow->query('//*[@id="sidebar-nav"]//a[@aria-current="page"]')->length);
        self::assertSame('/tags/accessibility', $afterFollow->query('//*[@id="sidebar-nav"]//a[@aria-current="page"]')->item(0)->getAttribute('href'));
        // Helper copy omits "adds it to Followed tags in your navigation" for Primary tags.
        $help = $afterFollow->query('//*[@data-tag-follow-help]');
        self::assertSame(2, $help->length, 'above the topics on a computer, after them on a phone');
        foreach ($help as $place) { self::assertStringNotContainsString('Followed tags', $place->textContent); }

        // Single-tag Discussions view marks the same Primary rail link current (exactly one).
        $singleDisc = $this->dom($this->get('/discussions', ['tag' => 'accessibility']));
        self::assertSame(1, $singleDisc->query('//*[@id="sidebar-nav"]//a[@aria-current="page"]')->length);
        self::assertSame('/tags/accessibility', $singleDisc->query('//*[@id="sidebar-nav"]//a[@aria-current="page"]')->item(0)->getAttribute('href'));

        // Multi-tag intersection marks Discussions current (exactly one).
        $multiDisc = $this->dom($this->get('/discussions', ['tags' => 'accessibility,keyboards']));
        self::assertSame(1, $multiDisc->query('//*[@id="sidebar-nav"]//a[@aria-current="page"]')->length);
        self::assertSame('discussions', $multiDisc->query('//*[@id="sidebar-nav"]//a[@aria-current="page"]')->item(0)->getAttribute('data-directory-link'));

        // Following a Secondary tag brings back Followed tags without duplicating the followed Primary tag.
        $this->assertRedirect($this->post('/tags/secondary-only/follow'));
        $both = $this->dom($this->get('/discussions'));
        self::assertSame(1, $both->query('//*[contains(@class,"followed-tags")]//a')->length);
        self::assertSame('/tags/secondary-only', $both->query('//*[contains(@class,"followed-tags")]//a')->item(0)->getAttribute('href'));

        // Primary tag helper omits entire paragraph when engagement and community are both off.
        $settings = new SettingRepository($this->db);
        $settings->set('features', ['expanded_feeds' => true, 'engagement' => false, 'community' => false]);
        $noDest = $this->dom($this->get('/tags/accessibility'));
        self::assertSame(0, $noDest->query('//*[@data-tag-follow-help]')->length);

        // Global tags flag off removes Primary tags group from the rail completely.
        $settings->set('features', ['tags' => false]);
        $off = $this->dom($this->get('/discussions'));
        self::assertSame(0, $off->query('//*[@data-primary-tags]')->length);
        self::assertSame(0, $off->query('//*[contains(@class,"followed-tags")]')->length);
    }

    public function test_subject_entries_follow_public_curation_on_every_list(): void
    {
        $config = $this->config->all();
        $config['pagination']['threads_per_page'] = 1;
        $this->app = new App(new Config($config), $this->db, $this->rateLimiter);
        $owner = $this->makeAdmin();
        $ownerId = (int) $owner['id'];
        $board = $this->makeBoard($this->makeCategory());
        $this->makeThread($board, $owner, 'First topic');
        $this->makeThread($board, $owner, 'Second topic');
        $repo = new TagRepository($this->db);
        $boardsLink = '//a[@href="/tags#first-primary-tag"]';
        $navigation = '//nav[@aria-labelledby="discussion-subjects"]';
        $anchor = '//a[@id="first-primary-tag"]';
        $repo->create('secondary', 'Secondary', null, $ownerId);
        self::assertCount(0, $this->dom($this->get('/'))->query($boardsLink));
        self::assertCount(0, $this->dom($this->get('/discussions'))->query($navigation));
        self::assertCount(0, $this->dom($this->get('/tags'))->query($anchor));
        self::assertCount(0, $this->dom($this->get('/tags/secondary'))->query('//h1//span[@data-tag-kind]'));

        $one = $repo->create('only', 'Only', 'A public subject.', $ownerId, 'primary', 'teal', 9);
        // A visitor's stands under the introduction, a member's under the boards (ADR 0077).
        self::assertCount(1, $this->dom($this->get('/'))->query('//header[@class="forum-directory__hero"]/*[last()][@href="/tags#first-primary-tag"]'));
        self::assertCount(1, $this->dom($this->get('/discussions'))->query($navigation . '//li/a[@href="/tags/only"]'));
        $detail = $this->dom($this->get('/tags/only'));
        self::assertCount(1, $detail->query('//h1[normalize-space(.)="Only"]//span[@data-tag-tone="teal" and @aria-hidden="true"]'));
        self::assertCount(1, $detail->query('//p[normalize-space(.)="A public subject."]'));
        $repo->create('zulu', 'Zulu', null, $ownerId, 'primary', 'amber', 1);
        $repo->create('alpha-one', 'Alpha', null, $ownerId, 'primary', 'rose', 1);
        $repo->create('alpha-two', 'Alpha', null, $ownerId, 'primary', 'indigo', 1);
        // The tag menu opens with every subject, on whichever list it stands (ADR 0077).
        $subjects = ['/tags/alpha-one', '/tags/alpha-two', '/tags/zulu', '/tags/only', '/tags'];
        foreach ([['/discussions', []], ['/discussions', ['page' => '2']], ['/discussions', ['sort' => 'newest']],
            ['/discussions', ['tags' => 'alpha-one,zulu']], ['/tags/only', []]] as [$path, $query]) {
            $list = $this->dom($this->get($path, $query));
            self::assertSame($subjects, array_map(
                static fn ($node) => $node->nodeValue, iterator_to_array($list->query($navigation . '//li/a/@href')),
            ), $path . '?' . http_build_query($query));
            self::assertSame($path === '/tags/only' ? '/tags/only' : '', $list->evaluate("string($navigation//a[@aria-current='page']/@href)"));
        }
        foreach ([['/tags', []], ['/', ['pane' => 'tags']]] as [$path, $query]) {
            self::assertCount(1, $this->dom($this->get($path, $query))->query($anchor . '[@href="/tags/alpha-one"]'));
            self::assertCount(0, $this->dom($this->get($path, $query + ['q' => 'Alpha']))->query($anchor));
        }
        $repo->update($one, 'only', 'Only', null, true, 'public', 'primary', 'teal', 0);
        self::assertCount(1, $this->dom($this->get('/tags'))->query($anchor . '[@href="/tags/only"]'));
        $this->actingAs($this->makeUser());
        self::assertCount(1, $this->dom($this->get('/'))->query($boardsLink));
        self::assertCount(1, $this->dom($this->get('/'))->query('//section[@class="forum-directory__about"]' . $boardsLink));
        self::assertCount(1, $this->dom($this->get('/tags/only'))->query('//h1//span[@data-tag-tone="teal"]'));
        (new SettingRepository($this->db))->set('features', ['tags' => false]);
        self::assertCount(0, $this->dom($this->get('/'))->query($boardsLink));
        self::assertCount(0, $this->dom($this->get('/discussions'))->query($navigation));
    }

    public function test_topic_ordering_catalogue_and_viewer_scoped_counts_across_roles(): void
    {
        $admin = $this->makeAdmin(['username' => 'order_admin']);
        $member = $this->makeUser(['username' => 'order_member']);
        $cat = $this->makeCategory();
        $publicBoard = $this->makeBoard($cat, ['slug' => 'public-order', 'visibility' => 'public']);
        $privateBoard = $this->makeBoard($cat, ['slug' => 'private-order', 'visibility' => 'private']);
        $hiddenBoard = $this->makeBoard($cat, ['slug' => 'hidden-order', 'visibility' => 'hidden']);
        $offBoard = $this->makeBoard($cat, ['slug' => 'off-order', 'visibility' => 'public']);
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [(int) $offBoard['id']]);
        (new BoardMemberRepository($this->db))->add((int) $privateBoard['id'], (int) $member['id'], (int) $admin['id']);

        $repo = new TagRepository($this->db);
        $secEarly = $repo->create('aaa-early', 'AAA Early', null, (int) $admin['id'], 'secondary', 'rose', 0);
        $secDemoted = $repo->create('zzz-demoted', 'ZZZ Demoted', null, (int) $admin['id'], 'secondary', 'teal', 0);
        $secMiddle = $repo->create('mmm-middle', 'MMM Middle', null, (int) $admin['id'], 'secondary', 'neutral', 50);
        $primOne = $repo->create('zed-primary', 'Zed Primary', null, (int) $admin['id'], 'primary', 'rose', 1);
        $primTwo = $repo->create('alpha-primary', 'Alpha Primary', null, (int) $admin['id'], 'primary', 'blue', 2);

        $pubThread = $this->makeThread($publicBoard, $admin, 'Shared taxonomy topic');
        $privThread = $this->makeThread($privateBoard, $admin, 'Private taxonomy topic');
        $hidThread = $this->makeThread($hiddenBoard, $admin, 'Hidden taxonomy topic');
        $offThread = $this->makeThread($offBoard, $admin, 'Tags off taxonomy topic');

        $repo->setForThread((int) $pubThread['thread_id'], [$secEarly, $secDemoted, $primTwo, $primOne], (int) $admin['id']);
        $repo->setForThread((int) $privThread['thread_id'], [$primOne], (int) $admin['id']);
        $repo->setForThread((int) $hidThread['thread_id'], [$primOne], (int) $admin['id']);
        $repo->setForThread((int) $offThread['thread_id'], [$primOne], (int) $admin['id']);

        // Discussion row, board row, and topic header share exact ordering (Primary by position, then Secondary alphabetically).
        $disc = $this->dom($this->get('/discussions'));
        $discTags = [];
        foreach ($disc->query('//*[@data-discussion-id="' . $pubThread['thread_id'] . '"]//a[@class="discussion-tag"]') as $node) {
            $discTags[] = [trim($node->textContent), $node->getAttribute('data-tag-kind'), $node->getAttribute('data-tag-tone')];
        }
        self::assertSame([
            ['Zed Primary', 'primary', 'rose'],
            ['Alpha Primary', 'primary', 'blue'],
        ], $discTags);

        $boardDom = $this->dom($this->get('/c/public-order'));
        $boardTags = [];
        foreach ($boardDom->query('//li[.//a[@id="board-topic-' . $pubThread['thread_id'] . '"]]//*[contains(@class,"board-topic-tags")]//a') as $node) {
            $boardTags[] = [trim($node->textContent), $node->getAttribute('data-tag-kind'), $node->getAttribute('data-tag-tone')];
        }
        self::assertSame($discTags, $boardTags);

        $topicDom = $this->dom($this->get('/t/' . $pubThread['thread_id'] . '-' . $pubThread['slug']));
        $headerTags = [];
        foreach ($topicDom->query('//*[contains(@class,"thread-study-tags")]//a') as $node) {
            $headerTags[] = [trim($node->textContent), $node->getAttribute('data-tag-kind'), $node->getAttribute('data-tag-tone')];
        }
        self::assertSame([
            ['Zed Primary', 'primary', 'rose'],
            ['Alpha Primary', 'primary', 'blue'],
            ['AAA Early', 'secondary', 'rose'],
            ['ZZZ Demoted', 'secondary', 'teal'],
        ], $headerTags);

        // Catalogue browse: Primary ordered by position, Secondary strictly alphabetical (ignoring retained position=0 vs 50).
        foreach ([['/tags', []], ['/', ['pane' => 'tags']]] as [$path, $query]) {
            $catDom = $this->dom($this->get($path, $query));
            $slugs = [];
            foreach ($catDom->query('//a[@data-directory-tag]') as $node) {
                $slugs[] = $node->getAttribute('data-directory-tag');
            }
            self::assertSame(['zed-primary', 'alpha-primary', 'aaa-early', 'mmm-middle', 'zzz-demoted'], $slugs, $path);
        }

        // Viewer-scoped counts across guest (1), private-board member (2), and admin (2; hidden & tags-off excluded).
        foreach ([[null, '1 topic'], [$member, '2 topics'], [$admin, '2 topics']] as [$viewer, $expectedCount]) {
            if ($viewer !== null) { $this->actingAs($viewer); }
            foreach ([['/tags', []], ['/', ['pane' => 'tags']], ['/search', ['q' => 'Zed Primary']]] as [$path, $query]) {
                $dom = $this->dom($this->get($path, $query));
                $card = $dom->query('//a[@data-directory-tag="zed-primary"]');
                self::assertSame(1, $card->length, $path);
                self::assertStringContainsString($expectedCount, $card->item(0)->textContent, $path);
            }
        }
    }
}
