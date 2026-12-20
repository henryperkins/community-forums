<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\App;
use App\Core\Config;
use App\Core\Response;
use App\Repository\BoardModeratorRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use Tests\Support\TagEditActors;
use Tests\Support\TestCase;

final class AppThreadTagGovernanceTest extends TestCase
{
    use TagEditActors;

    /** Rebuild the kernel with this capability mode, whatever CAPABILITIES_MODE says in .env. */
    private function decideWith(string $mode): void
    {
        $items = $this->config->all();
        $items['capabilities']['mode'] = $mode;
        $this->app = new App(new Config($items), $this->db, $this->rateLimiter);
    }

    /** @var array<string,mixed> */
    private array $admin;
    private int $tagId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = $this->makeAdmin();
        $this->tagId = (new TagRepository($this->db))->create('governed', 'Governed', null, (int) $this->admin['id']);
    }

    /** @param array{thread_id:int,slug:string} $topic */
    private function topicUrl(array $topic): string
    {
        return '/t/' . (int) $topic['thread_id'] . '-' . $topic['slug'];
    }

    /** @param array{thread_id:int,slug:string} $topic @param list<int|string> $ids @param array<string,string> $extra */
    private function saveTags(array $topic, array $ids, array $extra = []): Response
    {
        return $this->post('/t/' . (int) $topic['thread_id'] . '/tags', ['tag_ids' => $ids] + $extra);
    }

    private function tagControl(Response $response, int $id): \DOMElement
    {
        $dom = new \DOMDocument();
        $dom->loadHTML($response->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        $controls = (new \DOMXPath($dom))->query('//input[@name="tag_ids[]" and @value="' . $id . '"]');
        self::assertCount(1, $controls);
        $control = $controls->item(0);
        self::assertInstanceOf(\DOMElement::class, $control);
        return $control;
    }

    public function test_authors_and_board_staff_edit_tags_alike_in_legacy_and_enforced_modes(): void
    {
        $cases = $this->tagEditCases($this->admin);
        // In shadow mode the legacy checks decide; in enforce mode the resolver does.
        foreach (['shadow', 'enforce'] as $mode) {
            $this->decideWith($mode);
            foreach ($cases as $name => [$actor, $topic, $allowed]) {
                $this->actingAs($actor);
                $page = $this->get($this->topicUrl($topic));
                $this->assertStatus(200, $page);
                self::assertSame($allowed, str_contains($page->body(), 'Edit tags'), "$name ($mode)");
                self::assertSame($allowed ? 303 : 403, $this->saveTags($topic, [$this->tagId])->status(), "$name ($mode)");
            }
        }
    }

    public function test_a_topic_the_actor_cannot_read_answers_404_before_any_403(): void
    {
        $private = $this->makeBoard($this->makeCategory(), ['visibility' => 'private']);
        $topic = $this->makeThread($private, $this->admin);
        $outsider = $this->makeUser();
        $this->actingAs($outsider);
        foreach (['tags_enabled = 0', 'tags_enabled = 1, is_archived = 1'] as $state) {
            $this->db->run("UPDATE boards SET $state WHERE id = ?", [(int) $private['id']]);
            $this->assertStatus(404, $this->saveTags($topic, []));
        }
        $this->db->run("UPDATE users SET status = 'suspended', suspended_until = NULL WHERE id = ?", [(int) $outsider['id']]);
        $this->assertStatus(404, $this->saveTags($topic, []));
        $this->actingAs($this->admin);
        $this->assertStatus(403, $this->saveTags($topic, []));
        $this->assertStatus(404, $this->post('/t/999999/tags', ['tag_ids' => []]));
        (new SettingRepository($this->db))->set('features', ['tags' => false]);
        $this->assertStatus(404, $this->saveTags($topic, []));
    }

    public function test_untagged_or_archived_boards_refuse_even_administrators(): void
    {
        $board = $this->makeBoard($this->makeCategory());
        $topic = $this->makeThread($board, $this->admin);
        $this->actingAs($this->admin);
        foreach (['tags_enabled = 0' => 'tags_enabled = 1', 'is_archived = 1' => 'is_archived = 0'] as $set => $reset) {
            $this->db->run("UPDATE boards SET $set WHERE id = ?", [(int) $board['id']]);
            $this->assertStatus(403, $this->saveTags($topic, [$this->tagId]));
            $this->assertDontSeeText($this->get($this->topicUrl($topic)), 'Edit tags');
            $this->db->run("UPDATE boards SET $reset WHERE id = ?", [(int) $board['id']]);
        }
        self::assertSame([], (new TagRepository($this->db))->forThread((int) $topic['thread_id']));
    }

    public function test_staff_changes_to_someone_elses_tags_are_audited_once_per_change(): void
    {
        $author = $this->makeUser();
        $topic = $this->makeThread($this->makeBoard($this->makeCategory()), $author);
        $second = (new TagRepository($this->db))->create('second', 'Second', null, (int) $this->admin['id']);
        $audits = fn (): array => $this->db->fetchAll(
            "SELECT actor_id, target_type, target_id, before_json, after_json FROM moderation_log WHERE action = 'update_thread_tags' ORDER BY id",
        );
        $this->actingAs($author);
        $this->assertRedirect($this->saveTags($topic, [$this->tagId]));
        self::assertSame([], $audits());

        $this->actingAs($this->admin);
        $this->assertRedirect($this->saveTags($topic, [$second, $this->tagId, (string) $second, 'bad']));
        $this->assertRedirect($this->saveTags($topic, [$this->tagId, $second]));
        $rows = $audits();
        self::assertCount(1, $rows);
        self::assertSame([(int) $this->admin['id'], 'thread', (int) $topic['thread_id']], [(int) $rows[0]['actor_id'], $rows[0]['target_type'], (int) $rows[0]['target_id']]);
        self::assertSame(['tag_ids' => [$this->tagId]], json_decode($rows[0]['before_json'], true));
        self::assertSame(['tag_ids' => [$this->tagId, $second]], json_decode($rows[0]['after_json'], true));
    }

    public function test_staff_can_replace_public_tags_without_removing_unavailable_associations(): void
    {
        $author = $this->makeUser();
        $deputy = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $topic = $this->makeThread($board, $author);
        $threadId = (int) $topic['thread_id'];
        (new BoardModeratorRepository($this->db))->assign((int) $board['id'], (int) $deputy['id']);
        $repo = new TagRepository($this->db);
        $adminId = (int) $this->admin['id'];
        $disabled = $repo->create('disabled-fixture', 'Disabled fixture tag', null, $adminId);
        $hidden = $repo->create('hidden-fixture', 'Hidden fixture tag', null, $adminId);
        $replacement = $repo->create('replacement-fixture', 'Replacement fixture tag', null, $adminId);
        $repo->setForThread($threadId, [$this->tagId, $disabled, $hidden], (int) $author['id']);
        $repo->update($disabled, 'disabled-fixture', 'Disabled fixture tag', null, false);
        $repo->update($hidden, 'hidden-fixture', 'Hidden fixture tag', null, true, 'hidden');

        $links = fn (): array => $this->db->fetchAll(
            'SELECT tag_id, added_by, created_at FROM thread_tags WHERE thread_id = ? ORDER BY tag_id',
            [$threadId],
        );
        $audits = fn (): array => $this->db->fetchAll(
            "SELECT actor_id, before_json, after_json FROM moderation_log
             WHERE action = 'update_thread_tags' AND target_type = 'thread' AND target_id = ? ORDER BY id",
            [$threadId],
        );
        $before = $links();
        $this->actingAs($deputy);
        $page = $this->get($this->topicUrl($topic));
        $this->assertSeeText($page, 'Edit tags');
        $this->assertDontSeeText($page, 'Disabled fixture tag');
        $this->assertDontSeeText($page, 'Hidden fixture tag');

        $this->assertRedirect($this->saveTags($topic, [$this->tagId]));
        self::assertSame($before, $links());
        self::assertSame([], $audits());

        $this->assertRedirect($this->saveTags($topic, [$replacement]));
        self::assertSame([$replacement], array_map('intval', array_column($repo->forThread($threadId), 'id')));
        self::assertSame(array_slice($before, 1), array_slice($links(), 0, 2));
        $audit = $audits();
        self::assertCount(1, $audit);
        self::assertSame((int) $deputy['id'], (int) $audit[0]['actor_id']);
        self::assertSame(['tag_ids' => [$this->tagId, $disabled, $hidden]], json_decode($audit[0]['before_json'], true));
        self::assertSame(['tag_ids' => [$disabled, $hidden, $replacement]], json_decode($audit[0]['after_json'], true));

        $this->assertRedirect($this->saveTags($topic, []));
        self::assertSame([], $repo->forThread($threadId));
        self::assertSame(array_slice($before, 1), $links());
    }

    public function test_more_than_five_tags_reopen_the_tags_section_with_every_choice_kept(): void
    {
        $author = $this->makeUser();
        $topic = $this->makeThread($this->makeBoard($this->makeCategory()), $author);
        $repo = new TagRepository($this->db);
        $ids = [$this->tagId];
        foreach (range(1, 5) as $n) {
            $ids[] = $repo->create("extra-$n", "Extra $n", null, (int) $this->admin['id']);
        }
        $repo->setForThread((int) $topic['thread_id'], [$this->tagId], (int) $author['id']);
        $this->actingAs($author);
        $rejected = $this->saveTags($topic, $ids, ['page' => '1', 'return' => '/discussions?tag=governed']);
        $this->assertStatus(422, $rejected);
        $this->assertSeeText($rejected, '<p class="field-error" id="err-thread-tags-' . (int) $topic['thread_id'] . '" role="alert" data-thread-feedback tabindex="-1" autofocus>Remove one tag to save tags.</p>');
        $this->assertSeeText($rejected, '<details data-topic-tools-section="tags" open>');
        // The head's Watch panel is not part of the drawer and stays closed.
        $this->assertDontSeeText($rejected, ' data-thread-watch open');
        $this->assertSeeText($rejected, ' data-topic-tools-error');
        $description = 'thread-tags-hint-' . (int) $topic['thread_id'] . ' err-thread-tags-' . (int) $topic['thread_id'];
        foreach ($ids as $id) {
            $control = $this->tagControl($rejected, $id);
            self::assertTrue($control->hasAttribute('checked'));
            self::assertSame('true', $control->getAttribute('aria-invalid'));
            self::assertSame($description, $control->getAttribute('aria-describedby'));
        }
        $this->assertSeeText($rejected, 'name="return" value="/discussions?tag=governed"');
        self::assertSame([$this->tagId], array_map('intval', array_column($repo->forThread((int) $topic['thread_id']), 'id')));
        $ids[] = $repo->create('extra-6', 'Extra 6', null, (int) $this->admin['id']);
        $this->assertSeeText($this->saveTags($topic, $ids), 'Remove 2 tags to save tags.');
        // Five is the limit, not one past it, and clearing every tag is a valid save.
        $this->assertRedirect($this->saveTags($topic, array_slice($ids, 0, 5)));
        self::assertCount(5, $repo->forThread((int) $topic['thread_id']));
        $this->assertRedirect($this->saveTags($topic, []));
        self::assertSame([], $repo->forThread((int) $topic['thread_id']));
        self::assertSame(0, (int) $this->db->fetchValue("SELECT COUNT(*) FROM moderation_log WHERE action = 'update_thread_tags'"));
    }

    public function test_topic_tools_lists_primary_tags_first_with_their_tone(): void
    {
        $author = $this->makeUser();
        $topic = $this->makeThread($this->makeBoard($this->makeCategory()), $author);
        $hardware = (new TagRepository($this->db))->create('hardware', 'Hardware', null, (int) $this->admin['id'], 'primary', 'teal', 1);
        $this->actingAs($author);
        $response = $this->get($this->topicUrl($topic));
        $body = $response->body();
        $control = $this->tagControl($response, $hardware);
        self::assertSame('thread-tags-hint-' . (int) $topic['thread_id'], $control->getAttribute('aria-describedby'));
        self::assertFalse($control->hasAttribute('checked'));
        $label = $control->parentNode;
        self::assertInstanceOf(\DOMElement::class, $label);
        self::assertSame('label', $label->tagName);
        self::assertSame('checkline', $label->getAttribute('class'));
        self::assertSame('primary', $label->getAttribute('data-tag-kind'));
        self::assertSame('teal', $label->getAttribute('data-tag-tone'));
        self::assertSame('Hardware', trim($label->textContent));
        self::assertSame(1, (new \DOMXPath($label->ownerDocument))->query('.//span[@class="primary-tag-dot" and @aria-hidden="true"]', $label)->length);
        self::assertLessThan(
            strpos($body, 'name="tag_ids[]" value="' . $this->tagId . '"'),
            strpos($body, 'name="tag_ids[]" value="' . $hardware . '"'),
        );
    }
}
