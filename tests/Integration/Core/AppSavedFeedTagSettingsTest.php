<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Response;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use Tests\Support\TestCase;

final class AppSavedFeedTagSettingsTest extends TestCase
{
    private TagRepository $tags;
    private int $adminId;
    private int $memberId;
    private const CREATE = '/settings/saved-feeds';

    protected function setUp(): void
    {
        parent::setUp();
        $this->adminId = (int) $this->makeAdmin()['id'];
        $member = $this->makeUser();
        $this->memberId = (int) $member['id'];
        $this->actingAs($member);
        $this->tags = new TagRepository($this->db);
    }

    private function tag(string $slug, string $name): int
    {
        return $this->tags->create($slug, $name, null, $this->adminId);
    }

    private function create(array $input): int
    {
        $this->assertRedirect($this->post(self::CREATE, $input), '/settings/boards');
        return (int) $this->db->fetchValue('SELECT id FROM saved_feed_filters WHERE user_id = ? AND name = ?', [$this->memberId, $input['name']]);
    }

    private function row(int $id): array
    {
        return $this->db->fetch('SELECT * FROM saved_feed_filters WHERE id = ?', [$id]);
    }

    private function xpath(Response $page): \DOMXPath
    {
        $dom = new \DOMDocument();
        @$dom->loadHTML($page->body());
        return new \DOMXPath($dom);
    }

    /** @return list<int> Checked tags within this form only. */
    private function checkedTags(Response $page, string $action): array
    {
        $nodes = $this->xpath($page)->query('//form[@action="' . $action . '"]//input[@name="tag_ids[]" and @checked]');
        $ids = [];
        foreach ($nodes as $node) { $ids[] = (int) $node->getAttribute('value'); }
        sort($ids, SORT_NUMERIC);
        return $ids;
    }

    public function test_create_edit_and_clear_preserve_independent_board_and_tag_dimensions(): void
    {
        $a = $this->tag('alpha', 'Alpha');
        $b = $this->tag('beta', 'Beta');
        $board = (int) $this->makeBoard($this->makeCategory())['id'];
        // MySQL normalizes JSON object keys and whitespace on storage. Lists
        // must still retain their order and stay distinct from JSON objects.
        $boardOnly = '{"board_ids":[' . $board . '],"sort":"latest"}';
        $id = $this->create(['name' => 'Field notes', 'board_id' => (string) $board, 'tag_filter_present' => '1']);
        $edit = self::CREATE . '/' . $id;
        self::assertJsonStringEqualsJsonString($boardOnly, $this->row($id)['filter_json']);

        $this->assertRedirect($this->post($edit, ['tag_ids' => [(string) $b, (string) $a]]));
        $filter = $this->row($id)['filter_json'];
        self::assertJsonStringEqualsJsonString(
            json_encode(['board_ids' => [$board], 'sort' => 'latest', 'tag_ids' => [$a, $b]], JSON_THROW_ON_ERROR),
            $filter,
        );
        $this->assertRedirect($this->post($edit, ['name' => 'Renamed', 'board_id' => $board, 'digest_enabled' => '1']));
        self::assertSame($filter, $this->row($id)['filter_json']);
        $settings = $this->get('/settings/boards');
        $this->assertSeeText($settings, '1 board filter · 2 tag filters (Alpha, Beta)');
        self::assertSame([$a, $b], $this->checkedTags($settings, $edit));

        $this->assertRedirect($this->post($edit, ['tag_filter_present' => '1']));
        self::assertJsonStringEqualsJsonString($boardOnly, $this->row($id)['filter_json']);
        $all = $this->create(['name' => 'All boards']);
        self::assertJsonStringEqualsJsonString('{"board_ids":[],"sort":"latest"}', $this->row($all)['filter_json']);
    }

    public function test_empty_public_catalogue_only_renders_a_picker_to_repair_an_existing_tag_filter(): void
    {
        $tag = $this->tag('retired-subject', 'Retired subject');
        $tagged = $this->create(['name' => 'My subjects', 'tag_ids' => [$tag]]);
        $ordinary = $this->create(['name' => 'All boards']);
        $this->db->run('UPDATE tags SET is_enabled=0');
        $page = $this->get('/settings/boards');
        $xp = $this->xpath($page);
        foreach ([self::CREATE, self::CREATE . '/' . $ordinary] as $form) {
            self::assertSame(0, $xp->query('//form[@action="' . $form . '"]//input[@name="tag_filter_present"]')->length);
        }
        self::assertSame([$tag], $this->checkedTags($page, self::CREATE . '/' . $tagged));
        $this->assertSeeText($page, '1 unavailable tag');
        $this->assertDontSeeText($page, 'Retired subject');
    }

    public function test_six_choices_and_an_explicitly_cleared_edit_survive_validation(): void
    {
        $ids = [];
        foreach (range(1, 6) as $i) { $ids[] = $this->tag('choice-' . $i, 'Choice ' . $i); }
        $create = $this->post(self::CREATE, ['name' => 'Draft name', 'digest_enabled' => '1', 'tag_ids' => $ids]);
        $this->assertStatus(422, $create);
        $this->assertSeeText($create, 'Select five tags or fewer.');
        self::assertSame($ids, $this->checkedTags($create, self::CREATE));
        $xp = $this->xpath($create);
        self::assertSame(1, $xp->query('//*[@id="feed-create-errors" and @autofocus and @role="alert"]')->length);
        self::assertSame(1, $xp->query('//form[@id="saved-feeds-create"]//fieldset[@aria-invalid="true" and contains(@aria-describedby, "feed-create-tag_ids-error")]')->length);
        self::assertSame(1, $xp->query('//form[@id="saved-feeds-create"]//input[@name="name" and @value="Draft name"]')->length);
        self::assertSame(1, $xp->query('//form[@id="saved-feeds-create"]//input[@name="digest_enabled" and @checked]')->length);

        $five = array_slice($ids, 0, 5);
        $id = $this->create(['name' => 'My five', 'tag_ids' => $five]);
        $edit = self::CREATE . '/' . $id;
        $invalid = $this->post($edit, ['name' => '', 'tag_filter_present' => '1', 'digest_enabled' => '1']);
        $this->assertStatus(422, $invalid);
        self::assertSame([], $this->checkedTags($invalid, $edit));
        self::assertSame(1, $this->xpath($invalid)->query('//details[@open]//form[@action="' . $edit . '"]//input[@name="name" and @value=""]')->length);
        self::assertSame($five, json_decode($this->row($id)['filter_json'], true)['tag_ids']);
        $editingSix = $this->post($edit, ['name' => 'Edited draft', 'tag_ids' => $ids]);
        $this->assertStatus(422, $editingSix);
        self::assertSame($ids, $this->checkedTags($editingSix, $edit));
    }

    public function test_rejects_malformed_ids_and_new_hidden_disabled_missing_or_merged_tags(): void
    {
        $public = $this->tag('public-choice', 'Public choice');
        $hidden = $this->tag('concealed', 'Concealed subject');
        $disabled = $this->tag('retired', 'Retired subject');
        $merged = $this->tag('old-name', 'Archived subject name');
        $this->db->run("UPDATE tags SET visibility = 'hidden' WHERE id = ?", [$hidden]);
        $this->db->run('UPDATE tags SET is_enabled = 0 WHERE id = ?', [$disabled]);
        $this->tags->mergeInto($merged, $public);
        $id = $this->create(['name' => 'Original', 'tag_ids' => [$public]]);
        $edit = self::CREATE . '/' . $id;
        foreach (['1', null, [[1]], [true], [0], [-1], ['1.2'], ['1e2'], ['9223372036854775808'], [$public, (string) $public], ['bad' => $public]] as $values) {
            $this->assertStatus(422, $this->post($edit, ['name' => 'Changed', 'tag_ids' => $values]));
        }
        $this->assertStatus(422, $this->post($edit, ['tag_filter_present' => ['1']]));
        foreach ([$hidden, $disabled, $merged, 9999999] as $unavailable) {
            $page = $this->post($edit, ['name' => 'Changed', 'tag_ids' => [$public, $unavailable]]);
            $this->assertStatus(422, $page);
            $this->assertSeeText($page, 'One or more selected tags are no longer available.');
            self::assertSame([$public], $this->checkedTags($page, $edit));
            $this->assertDontSeeText($page, 'Unavailable tag');
            $this->assertDontSeeText($page, 'Concealed subject');
            $this->assertDontSeeText($page, 'Retired subject');
            $this->assertDontSeeText($page, 'Archived subject name');
            $this->assertStatus(422, $this->post(self::CREATE, ['name' => 'Rejected', 'tag_ids' => [$unavailable]]));
        }
        self::assertSame('Original', $this->row($id)['name']);
        self::assertSame([$public], json_decode($this->row($id)['filter_json'], true)['tag_ids']);
    }

    public function test_stale_selections_stay_anonymous_checked_and_repairable(): void
    {
        $public = $this->tag('gardens', 'Gardens');
        $hidden = $this->tag('staff', 'Staff subject');
        $source = $this->tag('plants', 'Old plants subject');
        $id = $this->create(['name' => 'My notes', 'tag_ids' => [$public, $hidden, $source], 'digest_enabled' => '1']);
        $edit = self::CREATE . '/' . $id;
        $original = $this->row($id)['filter_json'];
        $this->db->run("UPDATE tags SET visibility = 'hidden' WHERE id = ?", [$hidden]);
        $this->tags->mergeInto($source, $public);
        $settings = $this->get('/settings/boards');
        $this->assertDontSeeText($settings, 'Staff subject');
        $this->assertDontSeeText($settings, 'Old plants subject');
        $this->assertSeeText($settings, '0 board filters · 1 tag filter (Gardens)');
        $xp = $this->xpath($settings);
        self::assertSame(2, $xp->query('//form[@action="' . $edit . '"]//label[span="Unavailable tag"]/input[@checked]')->length);
        self::assertSame(0, $xp->query('//form[@id="saved-feeds-create"]//label[span="Unavailable tag"]')->length);
        $this->assertRedirect($this->post($edit, ['name' => 'Retitled', 'board_id' => '', 'tag_filter_present' => '1', 'tag_ids' => [$source, $public, $hidden], 'digest_enabled' => '1']));
        self::assertSame($original, $this->row($id)['filter_json']);
        $this->assertRedirect($this->post($edit, ['digest_enabled' => '0']));
        self::assertSame($original, $this->row($id)['filter_json']);
        $this->assertRedirect($this->post($edit, ['tag_ids' => [$public, $source]]));
        self::assertSame([$public, $source], json_decode($this->row($id)['filter_json'], true)['tag_ids']);
        $this->assertRedirect($this->post($edit, ['tag_ids' => [$public]]));
        self::assertSame([$public], json_decode($this->row($id)['filter_json'], true)['tag_ids']);
    }

    public function test_tags_disabled_hides_controls_preserves_old_tags_and_allows_board_only_writes_and_repair(): void
    {
        $stored = $this->tag('stored', 'Stored tag name');
        $second = $this->tag('second', 'Second stored tag');
        $other = $this->tag('other', 'Other tag name');
        $board = (int) $this->makeBoard($this->makeCategory())['id'];
        $id = $this->create(['name' => 'Watching', 'tag_ids' => [$stored, $second]]);
        $edit = self::CREATE . '/' . $id;
        (new SettingRepository($this->db))->set('features', ['tags' => false]);
        $settings = $this->get('/settings/boards', ['tag' => 'stored']);
        $this->assertStatus(200, $settings);
        $this->assertDontSeeText($settings, 'name="tag_filter_present"');
        $this->assertDontSeeText($settings, 'name="tag_ids[]"');
        $this->assertDontSeeText($settings, 'Stored tag name');
        $this->assertSeeText($settings, 'Tag filters unavailable');
        $this->assertRedirect($this->post($edit, ['name' => 'Renamed', 'board_id' => $board]));
        $this->assertRedirect($this->post($edit, ['name' => 'Renamed again', 'tag_filter_present' => '1']));
        $this->assertRedirect($this->post($edit, ['tag_filter_present' => '1', 'tag_ids' => []]));
        $this->assertRedirect($this->post($edit, ['name' => 'Stale form', 'tag_filter_present' => '1', 'tag_ids' => [$second]]));
        $filter = json_decode($this->row($id)['filter_json'], true);
        self::assertSame([$board], $filter['board_ids']);
        self::assertSame([$stored, $second], $filter['tag_ids']);
        self::assertSame('Stale form', $this->row($id)['name']);
        $this->assertStatus(422, $this->post($edit, ['tag_ids' => [$other]]));
        $this->assertStatus(422, $this->post(self::CREATE, ['name' => 'Injected', 'tag_ids' => [$stored]]));

        $legacy = $this->create(['name' => 'Legacy', 'board_ids' => [$board, $board]]);
        self::assertJsonStringEqualsJsonString('{"board_ids":[' . $board . '],"sort":"latest"}', $this->row($legacy)['filter_json']);
        $invalid = '{"board_ids":{},"sort":"latest"}';
        $this->db->run('UPDATE saved_feed_filters SET filter_json = ? WHERE id = ?', [$invalid, $legacy]);
        $repair = self::CREATE . '/' . $legacy;
        $xp = $this->xpath($this->get('/settings/boards'));
        self::assertSame(1, $xp->query('//form[@action="' . $repair . '"]//option[@selected and @disabled and text()="Unavailable filter"]')->length);
        self::assertSame(0, $xp->query('//form[@action="' . $repair . '"]//input[@name="board_filter_present"]')->length);
        $this->assertRedirect($this->post($repair, ['name' => 'Retitled legacy']));
        self::assertJsonStringEqualsJsonString($invalid, $this->row($legacy)['filter_json']);
        $this->assertRedirect($this->post($repair, ['board_id' => $board]));
        self::assertJsonStringEqualsJsonString('{"board_ids":[' . $board . '],"sort":"latest"}', $this->row($legacy)['filter_json']);

        (new SettingRepository($this->db))->set('features', ['tags' => true]);
        $this->db->run('UPDATE saved_feed_filters SET filter_json = ? WHERE id = ?', [$invalid, $legacy]);
        $this->assertRedirect($this->post($repair, ['name' => 'Still unavailable', 'tag_filter_present' => '1']));
        self::assertJsonStringEqualsJsonString($invalid, $this->row($legacy)['filter_json']);
        $this->assertStatus(422, $this->post($repair, ['tag_ids' => [$stored]]));
        $this->assertRedirect($this->post($repair, ['board_id' => '', 'tag_ids' => [$stored]]));
        self::assertJsonStringEqualsJsonString(
            json_encode(['board_ids' => [], 'sort' => 'latest', 'tag_ids' => [$stored]], JSON_THROW_ON_ERROR),
            $this->row($legacy)['filter_json'],
        );
    }

    public function test_tag_filters_accept_mixed_or_all_boards_and_reject_changes_to_only_boards_with_tags_disabled(): void
    {
        $tag = $this->tag('needle', 'Needle');
        $other = $this->tag('spool', 'Spool');
        $category = $this->makeCategory();
        $on = (int) $this->makeBoard($category)['id'];
        $off = (int) $this->makeBoard($category)['id'];
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [$off]);
        $all = $this->create(['name' => 'Every board', 'board_id' => '', 'tag_ids' => [$tag]]);
        self::assertSame([], json_decode($this->row($all)['filter_json'], true)['board_ids']);
        $bad = $this->post(self::CREATE, ['name' => 'Off board', 'board_id' => $off, 'tag_ids' => [$tag]]);
        $this->assertStatus(422, $bad);
        $this->assertSeeText($bad, 'Tags are disabled on the selected board.');
        $mixed = $this->create(['name' => 'Mixed', 'board_ids' => [$on, $off], 'tag_ids' => [$tag]]);
        $edit = self::CREATE . '/' . $mixed;
        $original = $this->row($mixed)['filter_json'];
        $this->assertStatus(422, $this->post($edit, ['board_id' => $off]));
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [$on]);
        $bothOff = $this->post(self::CREATE, ['name' => 'Both off', 'board_ids' => [$off, $on], 'tag_ids' => [$tag]]);
        $this->assertStatus(422, $bothOff);
        self::assertSame(2, $this->xpath($bothOff)->query('//select[@id="saved-feed-board-id" and @multiple]//option[@selected]')->length);
        self::assertSame([$tag], $this->checkedTags($bothOff, self::CREATE));
        $this->assertRedirect($this->post($edit, ['name' => 'Retitled', 'board_ids' => [$off, $on], 'tag_ids' => [$tag]]));
        self::assertSame($original, $this->row($mixed)['filter_json']);
        $this->assertStatus(422, $this->post($edit, ['tag_ids' => [$other]]));
        $this->assertRedirect($this->post($edit, ['tag_filter_present' => '1']));
        self::assertArrayNotHasKey('tag_ids', json_decode($this->row($mixed)['filter_json'], true));
    }

    public function test_single_multi_and_alias_prefill_use_only_current_public_tags_and_yield_to_submitted_values(): void
    {
        $first = $this->tag('alpha', 'Alpha');
        $last = $this->tag('zinnia', 'Zinnia');
        $old = $this->tag('aleph', 'Private old spelling');
        $hidden = $this->tag('quiet', 'Hidden label');
        $this->tags->mergeInto($old, $first);
        $this->db->run("UPDATE tags SET visibility = 'hidden' WHERE id = ?", [$hidden]);
        $single = $this->get('/settings/boards', ['tag' => 'aleph']);
        self::assertSame([$first], $this->checkedTags($single, self::CREATE));
        $multi = $this->get('/settings/boards', ['tags' => 'zinnia,aleph,unknown,quiet']);
        self::assertSame([$first, $last], $this->checkedTags($multi, self::CREATE));
        self::assertSame('Alpha + Zinnia', $this->xpath($multi)->evaluate('string(//form[@id="saved-feeds-create"]//input[@name="name"]/@value)'));
        $this->assertDontSeeText($multi, 'Hidden label');
        $none = $this->get('/settings/boards', ['tag' => 'quiet']);
        self::assertSame([], $this->checkedTags($none, self::CREATE));
        self::assertSame('', $this->xpath($none)->evaluate('string(//form[@id="saved-feeds-create"]//input[@name="name"]/@value)'));

        $this->create(['name' => 'Typed name']);
        $duplicate = $this->request('POST', self::CREATE, ['_token' => $this->csrfToken(), 'name' => 'Typed name', 'tag_filter_present' => '1'], ['tag' => 'alpha']);
        $this->assertStatus(422, $duplicate);
        self::assertSame([], $this->checkedTags($duplicate, self::CREATE));
        self::assertSame('Typed name', $this->xpath($duplicate)->evaluate('string(//form[@id="saved-feeds-create"]//input[@name="name"]/@value)'));
    }

    public function test_restricted_digest_opt_out_rejects_any_tag_field_and_preserves_the_filter(): void
    {
        $tag = $this->tag('reminders', 'Reminders');
        $id = $this->create(['name' => 'Briefings', 'tag_ids' => [$tag], 'digest_enabled' => '1']);
        $edit = self::CREATE . '/' . $id;
        $original = $this->row($id)['filter_json'];
        foreach (['suspended', 'banned', 'deactivated', 'pending_deletion'] as $status) {
            $this->db->run("UPDATE users SET status = ?, suspended_until = '2099-01-01' WHERE id = ?", [$status, $this->memberId]);
            $this->db->run('UPDATE saved_feed_filters SET digest_enabled = 1 WHERE id = ?', [$id]);
            foreach ([['tag_ids' => []], ['tag_ids' => [$tag]], ['tag_filter_present' => '1'], ['unrecognized' => '0']] as $extra) {
                $this->assertStatus(403, $this->post($edit, $extra + ['digest_enabled' => '0']));
            }
            self::assertSame(1, (int) $this->row($id)['digest_enabled']);
            $this->assertRedirect($this->post($edit, ['digest_enabled' => '0']));
            self::assertSame(0, (int) $this->row($id)['digest_enabled']);
            self::assertSame($original, $this->row($id)['filter_json']);
        }
    }
}
