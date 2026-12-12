<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Response;
use App\Repository\TagRepository;
use App\Support\ComposerDraft;
use Tests\Support\TestCase;

final class AppTopicComposerTagsTest extends TestCase
{
    public function test_board_subject_links_and_guest_compose_preserve_an_intersection(): void
    {
        $admin = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory());
        $topic = $this->makeThread($board, $admin);
        $tags = new TagRepository($this->db);
        $ids = [];
        foreach (['keyboards', 'switches', 'accessibility'] as $slug) {
            $ids[$slug] = $tags->create($slug, ucfirst($slug), null, (int) $admin['id']);
        }
        $tags->setForThread($topic['thread_id'], array_values($ids), (int) $admin['id']);
        $boardUrl = '/c/' . $board['slug'];
        $page = $this->get($boardUrl);
        $dom = new \DOMDocument();
        $dom->loadHTML($page->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        $links = (new \DOMXPath($dom))->query('//span[@class="board-topic-tags"]/a');
        $subjects = [];
        foreach ($links as $link) {
            $subjects[] = [$link->getAttribute('href'), trim($link->textContent)];
        }
        self::assertSame([['/tags/accessibility', 'Accessibility'], ['/tags/keyboards', 'Keyboards']], $subjects);
        $origin = '/discussions?tags=accessibility,keyboards';
        $query = ['tags' => 'accessibility,keyboards', 'return' => $origin];
        $this->assertRedirect($this->get('/compose', $query), '/login?next=' . rawurlencode('/compose?tags=accessibility,keyboards&return=' . rawurlencode($origin)));
        $this->actingAs($admin);
        foreach ([$this->get('/compose', $query), $this->fixedBoardComposer($board['slug'], $query)] as $form) {
            foreach (['accessibility', 'keyboards'] as $slug) {
                $this->assertSeeText($form, 'name="tag_ids[]" value="' . $ids[$slug] . '" checked');
            }
            $this->assertDontSeeText($form, 'name="tag_ids[]" value="' . $ids['switches'] . '" checked');
        }
        $this->assertSeeText($this->get('/compose', $query), 'type="hidden" name="tags" value="accessibility,keyboards"');
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [$board['id']]);
        $this->assertDontSeeText($this->get($boardUrl), 'class="board-topic-tags"');
        $this->db->run('UPDATE boards SET tags_enabled = 1 WHERE id = ?', [$board['id']]);
        (new \App\Repository\SettingRepository($this->db))->set('features', ['tags' => false]);
        $this->assertDontSeeText($this->get($boardUrl), 'class="board-topic-tags"');
    }

    public function test_six_distinct_eligible_tags_replay_the_form_and_retry_keeps_original_set(): void
    {
        $user = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory());
        $repo = new TagRepository($this->db);
        $ids = [];
        foreach (range(1, 6) as $n) {
            $ids[] = $repo->create("composer-tag-$n", "Composer Tag $n", "Description $n", (int) $user['id']);
        }
        $this->actingAs($user);
        $input = ['board_id' => $board['id'], 'title' => 'My topic', 'body' => 'Preserve my text.', 'idempotency_key' => 'tag-retry'];
        $invalid = $this->post('/threads', $input + ['tag_ids' => $ids]);
        $this->assertStatus(422, $invalid);
        foreach (['Choose up to five tags.', 'Remove one tag to create this topic.', 'My topic', 'Preserve my text.'] as $text) {
            $this->assertSeeText($invalid, $text);
        }
        foreach ($ids as $id) {
            $this->assertSeeText($invalid, 'name="tag_ids[]" value="' . $id . '" checked');
        }
        $seventh = $repo->create('composer-tag-7', 'Composer Tag 7', null, (int) $user['id']);
        $invalid = $this->post('/threads', $input + ['tag_ids' => [...$ids, $seventh, $ids[0]]]);
        $this->assertStatus(422, $invalid);
        $this->assertSeeText($invalid, 'Remove 2 tags to create this topic.');

        $repo->update($ids[5], 'composer-tag-6', 'Composer Tag 6', null, false);
        $sent = $this->post('/threads', $input + ['tag_ids' => [...$ids, $ids[0], 'bad', 0]]);
        $this->assertRedirectContains($sent, '/t/');
        $this->assertRedirect($this->post('/threads', $input + ['tag_ids' => array_reverse($ids)]), $sent->getHeader('location'));
        $this->assertStatus(422, $this->post('/threads', $input + ['tag_ids' => []]));
        $thread = (int) $this->db->fetchValue('SELECT id FROM threads WHERE title = ?', [$input['title']]);
        self::assertSame(5, count($repo->forThread($thread)));
        self::assertSame(1, (int) $this->db->fetchValue('SELECT COUNT(*) FROM threads WHERE title = ?', [$input['title']]));
    }

    public function test_fixed_and_global_composer_resolve_alias_and_disabled_board_ignores_tags(): void
    {
        $user = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory());
        $repo = new TagRepository($this->db);
        $id = $repo->create('early-name', 'Earlier', null, (int) $user['id']);
        $repo->update($id, 'current-name', 'Current', 'Shown in picker', true);
        $this->assertRedirect($this->get('/compose', ['tag' => 'early-name']), '/login?next=' . rawurlencode('/compose?tag=early-name'));
        $this->actingAs($user);
        $query = ['tag' => 'early-name'];
        foreach ([$this->get('/compose', $query), $this->fixedBoardComposer($board['slug'], $query)] as $form) {
            $this->assertSeeText($form, 'name="tag_ids[]" value="' . $id . '" checked');
            $this->assertSeeText($form, 'Shown in picker');
            $dom = new \DOMDocument();
            $dom->loadHTML($form->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
            $fieldsets = (new \DOMXPath($dom))->query('//fieldset[@data-composer-tags]');
            self::assertCount(1, $fieldsets);
            $fieldset = $fieldsets->item(0);
            self::assertInstanceOf(\DOMElement::class, $fieldset);
            self::assertTrue($fieldset->hasAttribute('data-compose-prefilled-tag'));
            self::assertSame('composer-tags-hint', $fieldset->getAttribute('aria-describedby'));
        }
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [$board['id']]);
        $this->assertSeeText($this->get('/compose'), 'data-board-tags-enabled="0"');
        $this->assertRedirect($this->post('/threads', ['board_id' => $board['id'], 'title' => 'Untagged topic', 'body' => 'Content', 'tag_ids' => [$id]]));
        self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM thread_tags WHERE tag_id = ?', [$id]));
    }

    public function test_native_form_can_create_untagged_when_only_tagging_permission_is_missing(): void
    {
        $admin = $this->makeAdmin();
        $member = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $repo = new TagRepository($this->db);
        $id = $repo->create('requested-tag', 'Requested tag', null, (int) $admin['id']);
        $this->db->run(
            'DELETE rc FROM role_capabilities rc JOIN capabilities c ON c.id = rc.capability_id WHERE c.capability_key = ?',
            ['core.thread.tag'],
        );
        $this->withCapabilitiesEnforced();
        $this->actingAs($member);
        $form = $this->get('/compose', ['tag' => 'requested-tag', 'board' => $board['slug']]);
        $this->assertStatus(200, $form);
        $this->assertSeeText($form, 'data-board-tags-enabled="0"');
        $this->assertSeeText($form, 'name="tag_ids[]" value="' . $id . '" checked');
        $this->assertRedirectContains($this->post('/threads', [
            'board_id' => $board['id'], 'title' => 'Authorized topic', 'body' => 'Body', 'tag_ids' => [$id],
        ]), '/t/');
        $thread = (int) $this->db->fetchValue('SELECT id FROM threads WHERE title = ?', ['Authorized topic']);
        self::assertGreaterThan(0, $thread);
        self::assertSame([], $repo->forThread($thread));
    }

    public function test_pending_topics_keep_tags_but_archived_or_disabled_tagging_never_applies_them(): void
    {
        $admin = $this->makeAdmin();
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $repo = new TagRepository($this->db);
        $id = $repo->create('hold-tag', 'Held tag', null, (int) $admin['id']);
        $this->db->run('UPDATE boards SET require_approval = 1 WHERE id = ?', [$board['id']]);
        $this->actingAs($author);
        $input = ['board_id' => $board['id'], 'title' => 'Held with tag', 'body' => 'Content', 'tag_ids' => [$id]];
        $this->assertRedirect($this->post('/threads', $input), '/c/' . $board['slug']);
        $thread = $this->db->fetch('SELECT * FROM threads WHERE title = ?', [$input['title']]);
        self::assertSame(1, (int) $thread['is_pending']);
        self::assertSame([$id], array_map('intval', array_column($repo->forThread((int) $thread['id']), 'id')));
        self::assertSame(0, $repo->publicThreadCount($id));

        $this->boards()->setArchived((int) $board['id'], true);
        $this->assertStatus(403, $this->post('/threads', $input));
        $this->boards()->setArchived((int) $board['id'], false);
        (new \App\Repository\SettingRepository($this->db))->set('features', ['tags' => false]);
        $this->assertDontSeeText($this->get('/compose'), 'name="tag_ids[]"');
        $this->assertRedirect($this->post('/threads', ['title' => 'Feature off'] + $input));
        $off = (int) $this->db->fetchValue('SELECT id FROM threads WHERE title = ?', ['Feature off']);
        self::assertSame([], $repo->forThread($off));
    }

    public function test_server_draft_explicit_selection_wins_and_cleanup_compares_tag_sets(): void
    {
        $user = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory());
        $repo = new TagRepository($this->db);
        $id = $repo->create('draft-tag', 'Draft tag', null, (int) $user['id']);
        $this->actingAs($user);
        $fields = ['board_id' => (string) $board['id'], 'tag_ids' => []];
        $save = $this->post('/api/drafts/~2Fthreads', [
            'body' => '', 'metadata' => json_encode(['state' => ['version' => 1, 'fields' => $fields]]),
        ]);
        $this->assertStatus(200, $save);
        $draft = json_decode($save->body(), true)['draft'];
        $form = $this->get('/compose', ['draft' => $draft['id'], 'tag' => 'draft-tag']);
        $this->assertStatus(200, $form);
        $this->assertDontSeeText($form, 'name="tag_ids[]" value="' . $id . '" checked');
        $draft['metadata']['state']['fields']['tag_ids'] = [10, '02', 2, 'x'];
        self::assertSame(['2', '10'], ComposerDraft::values($draft)['tag_ids']);
        self::assertTrue(ComposerDraft::matchesSubmission($draft, ['tag_ids' => [2, 10]] + $fields));
        self::assertFalse(ComposerDraft::matchesSubmission($draft, $fields));
    }

    private function xpath(Response $page): \DOMXPath
    {
        $dom = new \DOMDocument();
        $dom->loadHTML($page->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        return new \DOMXPath($dom);
    }

    public function test_options_list_primary_subjects_first_with_tones_and_aliases(): void
    {
        $admin = $this->makeAdmin();
        $this->makeBoard($this->makeCategory(), ['slug' => 'open-room']);
        $repo = new TagRepository($this->db);
        $zeta = $repo->create('zeta', 'Zeta', null, (int) $admin['id']);
        $repo->create('alpha', 'Alpha', null, (int) $admin['id']);
        $repo->create('software', 'Software', null, (int) $admin['id'], 'primary', 'indigo', 2);
        $repo->create('hardware', 'Hardware', null, (int) $admin['id'], 'primary', 'teal', 1);
        $repo->insertAlias($zeta, 'omega');
        $this->actingAs($admin);
        $xpath = $this->xpath($this->get('/compose', ['board' => 'open-room']));
        $rows = [];
        foreach ($xpath->query('//*[@data-tag-checkboxes]//label[@class="composer-tag-choice"]') as $label) {
            $rows[] = implode('|', array_map(static fn (string $name): string => $label->getAttribute($name), ['data-tag-slug', 'data-tag-name', 'data-tag-kind', 'data-tag-tone', 'data-tag-aliases']));
        }
        self::assertSame([
            'hardware|Hardware|primary|teal|',
            'software|Software|primary|indigo|',
            'alpha|Alpha|secondary|neutral|',
            'zeta|Zeta|secondary|neutral|omega',
        ], $rows);
        self::assertSame(2, $xpath->query('//label[@data-tag-kind="primary"]/span[@class="primary-tag-dot"]')->length);
        self::assertSame(1, $xpath->query('//*[@data-tag-checkboxes]')->length);
        self::assertSame('composer-tags-primary-label', $xpath->evaluate('string(//div[@class="composer-tags-primary"][@role="group"]/@aria-labelledby)'));
        self::assertSame('Primary tags', $xpath->evaluate('string(//*[@id="composer-tags-primary-label"])'));
        self::assertSame('More tags (2)', trim($xpath->evaluate('string(//details[@class="composer-tags-secondary"]/summary)')));
        self::assertSame(0, $xpath->query('//details[@class="composer-tags-secondary"][@open]')->length);
        self::assertSame(2, $xpath->query('//details[@class="composer-tags-secondary"]//input[@name="tag_ids[]"]')->length);
    }

    public function test_more_tags_opens_for_a_chosen_or_rejected_secondary_and_is_absent_without_primaries(): void
    {
        $admin = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'open-room']);
        $repo = new TagRepository($this->db);
        $primary = $repo->create('hardware', 'Hardware', null, (int) $admin['id'], 'primary', 'teal', 1);
        $ids = [$primary];
        foreach (['alpha', 'beta', 'gamma', 'delta', 'epsilon'] as $slug) {
            $ids[] = $repo->create($slug, ucfirst($slug), null, (int) $admin['id']);
        }
        $this->actingAs($admin);
        $openMore = '//details[@class="composer-tags-secondary"][@open]';
        self::assertSame(1, $this->xpath($this->get('/compose', ['board' => 'open-room', 'tag' => 'beta']))->query($openMore)->length);
        self::assertSame(0, $this->xpath($this->get('/compose', ['board' => 'open-room', 'tag' => 'hardware']))->query($openMore)->length);
        $rejected = $this->post('/threads', ['board_id' => $board['id'], 'title' => 'Six subjects', 'body' => 'Too many tags.', 'tag_ids' => $ids]);
        $this->assertStatus(422, $rejected);
        self::assertSame(1, $this->xpath($rejected)->query($openMore)->length);
        $repo->update($primary, 'hardware', 'Hardware', null, true, 'public', 'secondary');
        $flat = $this->xpath($this->get('/compose', ['board' => 'open-room']));
        self::assertSame(0, $flat->query('//details[@class="composer-tags-secondary"] | //div[@class="composer-tags-primary"]')->length);
        self::assertSame(6, $flat->query('//*[@data-tag-checkboxes]/label[@class="composer-tag-choice"]')->length);
    }

    public function test_fixed_board_details_open_only_when_the_board_takes_tags(): void
    {
        $admin = $this->makeAdmin();
        $category = $this->makeCategory();
        $this->makeBoard($category, ['slug' => 'tagged-room']);
        $quiet = $this->makeBoard($category, ['slug' => 'quiet-room']);
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [(int) $quiet['id']]);
        $repo = new TagRepository($this->db);
        $alpha = $repo->create('alpha', 'Alpha', null, (int) $admin['id']);
        $this->actingAs($admin);
        $open = static fn (Response $page): bool => str_contains($page->body(), '<details class="compose-details-section" data-compose-details open>');
        self::assertTrue($open($this->fixedBoardComposer('tagged-room')));
        self::assertFalse($open($this->fixedBoardComposer('quiet-room')));
        self::assertFalse($open($this->fixedBoardComposer('quiet-room', ['tag' => 'alpha'])));
        self::assertTrue($open($this->get('/compose', ['board' => 'quiet-room'])));
        $repo->update($alpha, 'alpha', 'Alpha', null, false);
        self::assertFalse($open($this->fixedBoardComposer('tagged-room')));
    }
}
