<?php

declare(strict_types=1);
namespace Tests\Integration\Core;

use App\Repository\BlockRepository;
use App\Repository\BoardMemberRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use App\Support\SavedFeedFilter;
use Tests\Support\TestCase;

final class AppSavedFeedReadTest extends TestCase
{
    private function fixture(): array
    {
        $this->makeAdmin(); $user = $this->makeUser(); $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $author, 'Selected visible topic');
        $other = $this->makeThread($this->makeBoard($this->makeCategory()), $author, 'Unrelated public topic');
        $this->actingAs($user);
        $this->post('/settings/saved-feeds', ['name' => 'My scope', 'board_id' => $board['id'], 'digest_enabled' => '1']);
        $id = (int) $this->db->fetchValue('SELECT id FROM saved_feed_filters WHERE user_id = ?', [$user['id']]);
        return compact('user', 'author', 'board', 'thread', 'other', 'id');
    }

    public function test_owned_feed_opens_and_manages_with_rail_shortcut(): void
    {
        $f = $this->fixture(); $id = $f['id'];
        $page = $this->get('/feeds/saved/' . $id); $this->assertStatus(200, $page);
        $this->assertSeeText($page, 'Selected visible topic'); $this->assertDontSeeText($page, 'Unrelated public topic');
        $dom = new \DOMDocument(); @$dom->loadHTML($page->body());
        self::assertSame(1, (new \DOMXPath($dom))->query('//*[@id="sidebar-nav"]//a[@href="/feeds/saved/' . $id . '"]')->length);
        $this->assertRedirect($this->post('/settings/saved-feeds/' . $id, ['name' => 'Renamed', 'board_id' => $f['board']['id']]));
        $this->assertSeeText($this->get('/feeds/saved/' . $id), 'Renamed');
        self::assertSame(0, (int) $this->db->fetchValue('SELECT digest_enabled FROM saved_feed_filters WHERE id = ?', [$id]));
        $this->assertRedirect($this->post('/settings/saved-feeds/' . $id . '/delete'));
        $this->assertStatus(404, $this->get('/feeds/saved/' . $id));
        self::assertNotNull($this->db->fetch('SELECT id FROM threads WHERE id = ?', [$f['thread']['thread_id']]));
    }

    private function taggedFixture(): array
    {
        $f = $this->fixture();
        $tags = new TagRepository($this->db);
        $actor = (int) $f['author']['id'];
        $a = $tags->create('r3-keys', 'Keyboard testing', null, $actor);
        $b = $tags->create('r3-access', 'Accessible navigation', null, $actor);
        $tags->setForThread((int) $f['thread']['thread_id'], [$a, $b], $actor);
        $tags->setForThread((int) $f['other']['thread_id'], [$a], $actor);
        $this->db->run('UPDATE saved_feed_filters SET filter_json=? WHERE id=?', [SavedFeedFilter::encode([], [$a, $b]), $f['id']]);
        return $f + ['a' => $a, 'b' => $b, 'path' => '/feeds/saved/' . $f['id']];
    }

    public function test_tag_intersection_obeys_discovery_selected_board_access_and_live_membership(): void
    {
        $f = $this->taggedFixture();
        $path = $f['path'];
        $board = (int) $f['board']['id'];
        $user = (int) $f['user']['id'];
        $members = new BoardMemberRepository($this->db);
        $page = $this->get($path);
        $this->assertSeeText($page, 'Selected visible topic');
        $this->assertDontSeeText($page, 'Unrelated public topic');
        $this->assertSeeText($page, 'href="/tags/r3-access"');
        $this->assertSeeText($page, 'href="/tags/r3-keys"');
        $this->db->run("UPDATE boards SET visibility='private' WHERE id=?", [$board]);
        $this->assertDontSeeText($this->get($path), 'Selected visible topic');
        $members->add($board, $user, null);
        $this->assertSeeText($this->get($path), 'Selected visible topic');
        $members->remove($board, $user);
        $this->assertDontSeeText($this->get($path), 'Selected visible topic');
        $this->db->run("UPDATE users SET role='admin' WHERE id=?", [$user]);
        $this->assertDontSeeText($this->get($path), 'Selected visible topic');
        $this->db->run("UPDATE boards SET visibility='hidden' WHERE id=?", [$board]);
        $this->assertDontSeeText($this->get($path), 'Selected visible topic');
        $this->db->run('UPDATE saved_feed_filters SET filter_json=? WHERE id=?', [SavedFeedFilter::encode([$board], [$f['a'], $f['b']]), $f['id']]);
        $this->assertSeeText($this->get($path), 'Selected visible topic');
        $this->db->run('UPDATE boards SET tags_enabled=0 WHERE id=?', [$board]);
        $page = $this->get($path);
        $this->assertDontSeeText($page, 'Selected visible topic');
        $this->assertDontSeeText($page, 'Unrelated public topic');
    }

    public function test_unavailable_tag_names_do_not_leak_and_merged_ids_stay_selected(): void
    {
        $f = $this->taggedFixture();
        $tags = new TagRepository($this->db);
        $flags = new SettingRepository($this->db);
        $flags->set('features', ['tags' => false]);
        $page = $this->get($f['path']);
        $this->assertSeeText($page, 'Tags are disabled');
        $this->assertDontSeeText($page, 'Selected visible topic');
        $this->assertDontSeeText($page, 'Keyboard testing');
        $flags->set('features', ['tags' => true]);
        $this->db->run("UPDATE tags SET visibility='hidden' WHERE id=?", [$f['b']]);
        $page = $this->get($f['path']);
        $this->assertSeeText($page, 'One selected tag is unavailable.');
        $this->assertSeeText($page, 'Keyboard testing');
        $this->assertDontSeeText($page, 'Accessible navigation');
        $this->assertDontSeeText($page, 'Selected visible topic');
        $this->db->run("UPDATE tags SET visibility='public' WHERE id=?", [$f['b']]);
        $tags->mergeInto($f['b'], $f['a']);
        $page = $this->get($f['path']);
        $this->assertSeeText($page, 'One selected tag is unavailable.');
        $this->assertDontSeeText($page, 'Selected visible topic');
        $this->assertDontSeeText($page, 'Unrelated public topic');
        $saved = SavedFeedFilter::parse($this->db->fetchValue('SELECT filter_json FROM saved_feed_filters WHERE id=?', [$f['id']]));
        self::assertSame([$f['a'], $f['b']], SavedFeedFilter::tagIds($saved));
    }

    public function test_matching_tags_cannot_include_anonymous_pending_deleted_or_blocked_activity(): void
    {
        $f = $this->taggedFixture();
        $id = $f['thread']['thread_id'];
        foreach (['is_anonymous', 'is_pending', 'is_deleted'] as $column) {
            $this->db->run("UPDATE posts SET $column=1 WHERE thread_id=?", [$id]);
            $this->assertDontSeeText($this->get($f['path']), 'Selected visible topic');
            $this->db->run("UPDATE posts SET $column=0 WHERE thread_id=?", [$id]);
        }
        foreach (['is_pending', 'is_deleted'] as $column) {
            $this->db->run("UPDATE threads SET $column=1 WHERE id=?", [$id]);
            $this->assertDontSeeText($this->get($f['path']), 'Selected visible topic');
            $this->db->run("UPDATE threads SET $column=0 WHERE id=?", [$id]);
        }
        $blocks = new BlockRepository($this->db);
        $viewer = (int) $f['user']['id'];
        $author = (int) $f['author']['id'];
        foreach ([[$viewer, $author], [$author, $viewer]] as [$from, $to]) {
            $blocks->block($from, $to);
            $this->assertDontSeeText($this->get($f['path']), 'Selected visible topic');
            $blocks->unblock($from, $to);
        }
        $this->assertSeeText($this->get($f['path']), 'Selected visible topic');
    }

    public function test_save_as_feed_bridge_uses_canonical_filters_and_both_feature_gates(): void
    {
        $this->taggedFixture();
        $this->assertSeeText($this->get('/tags/r3-keys'), '/settings/boards?tag=r3-keys#saved-feeds-create');
        $this->assertSeeText($this->get('/discussions', ['tags' => 'r3-access,r3-keys']), '/settings/boards?tags=r3-access,r3-keys#saved-feeds-create');
        $this->assertDontSeeText($this->get('/discussions'), 'Save as feed');
        $flags = new SettingRepository($this->db);
        $flags->set('features', ['saved_feeds' => false]);
        $this->assertDontSeeText($this->get('/tags/r3-keys'), 'Save as feed');
        $flags->set('features', ['tags' => false]);
        $this->assertStatus(404, $this->get('/tags/r3-keys'));
        $flags->set('features', ['tags' => true, 'saved_feeds' => true]);
        $this->logoutClient();
        $this->assertDontSeeText($this->get('/tags/r3-keys'), 'Save as feed');
    }

    public function test_selected_revoked_and_corrupt_filters_never_expand_to_all_boards(): void
    {
        $f = $this->fixture(); $path = '/feeds/saved/' . $f['id'];
        $this->db->run("UPDATE boards SET visibility = 'private' WHERE id = ?", [$f['board']['id']]);
        $page = $this->get($path); $this->assertStatus(200, $page);
        $this->assertDontSeeText($page, 'Selected visible topic'); $this->assertDontSeeText($page, 'Unrelated public topic');
        foreach (['null', '{"board_ids":"oops","sort":"latest"}', '{"board_ids":[0],"sort":"latest"}', '{"board_ids":[],"sort":"latest","unsupported_filter":true}'] as $json) {
            $this->db->run('UPDATE saved_feed_filters SET filter_json = ? WHERE id = ?', [$json, $f['id']]);
            $page = $this->get($path); $this->assertStatus(200, $page); $this->assertSeeText($page, 'unavailable');
            $this->assertDontSeeText($page, 'Unrelated public topic');
        }
        $this->db->run('UPDATE saved_feed_filters SET filter_json = ? WHERE id = ?', ['{"board_ids":[],"sort":"latest"}', $f['id']]);
        $this->assertSeeText($this->get($path), 'Unrelated public topic');
    }

    public function test_foreign_ids_are_not_readable_or_mutable(): void
    {
        $f = $this->fixture(); $this->actingAs($f['author']);
        $this->assertStatus(404, $this->get('/feeds/saved/' . $f['id']));
        $this->assertStatus(404, $this->post('/settings/saved-feeds/' . $f['id'], ['digest_enabled' => '0']));
        $this->assertStatus(404, $this->post('/settings/saved-feeds/' . $f['id'] . '/delete'));
    }

    public function test_all_restricted_states_allow_only_digest_reduction(): void
    {
        $f = $this->fixture(); $id = $f['id'];
        $this->db->run("UPDATE boards SET visibility = 'private' WHERE id = ?", [$f['board']['id']]);
        foreach (['suspended', 'deactivated', 'pending_deletion', 'banned'] as $state) {
            $this->db->run("UPDATE users SET status = ?, suspended_until = '2099-01-01' WHERE id = ?", [$state, $f['user']['id']]);
            $this->db->run('UPDATE saved_feed_filters SET digest_enabled = 1 WHERE id = ?', [$id]);
            $this->assertRedirect($this->post('/settings/saved-feeds/' . $id, ['digest_enabled' => '0']));
            $this->assertStatus(403, $this->post('/settings/saved-feeds/' . $id, ['digest_enabled' => '1']));
            $this->assertStatus(403, $this->post('/settings/saved-feeds/' . $id, ['digest_enabled' => '0', 'name' => 'Changed']));
            $this->assertStatus(403, $this->post('/settings/saved-feeds/' . $id, ['digest_enabled' => '0', 'board_filter_present' => '1']));
            $row = $this->db->fetch('SELECT * FROM saved_feed_filters WHERE id = ?', [$id]);
            self::assertSame('My scope', $row['name']); self::assertSame(0, (int) $row['digest_enabled']);
        }
    }

    public function test_folder_management_and_duplicate_names_preserve_records(): void
    {
        $f = $this->fixture();
        $this->assertRedirect($this->post('/settings/board-folders', ['name' => 'Work']));
        $id = (int) $this->db->fetchValue('SELECT id FROM board_folders WHERE user_id = ?', [$f['user']['id']]);
        $this->assertRedirect($this->post('/settings/board-folders/0/boards', ['folder_id' => $id, 'board_id' => $f['board']['id']]));
        $this->assertSeeText($this->get('/feed'), 'Work');
        $this->assertStatus(422, $this->post('/settings/board-folders', ['name' => 'Work']));
        $this->assertStatus(422, $this->post('/settings/saved-feeds', ['name' => 'My scope']));
        $this->db->run("UPDATE boards SET visibility = 'private' WHERE id = ?", [$f['board']['id']]);
        $this->assertRedirect($this->post('/settings/board-folders/' . $id . '/boards/' . $f['board']['id'] . '/remove'));
        $this->assertRedirect($this->post('/settings/board-folders/' . $id . '/rename', ['name' => 'New folder']));
        $this->assertRedirect($this->post('/settings/board-folders/' . $id . '/delete'));
        self::assertNotNull($this->db->fetch('SELECT id FROM boards WHERE id = ?', [$f['board']['id']]));
    }
    public function test_legacy_multiple_selected_boards_survive_updates_and_exclude_blocked_and_anonymous_posts(): void
    {
        $f = $this->fixture(); $otherBoard = (int) $this->db->fetchValue('SELECT board_id FROM threads WHERE id=?', [$f['other']['thread_id']]);
        $ids = [(int) $f['board']['id'], $otherBoard];
        $this->db->run('UPDATE saved_feed_filters SET filter_json=? WHERE id=?', [json_encode(['board_ids' => $ids, 'sort' => 'latest']), $f['id']]);
        $page = $this->get('/feeds/saved/' . $f['id']);
        $this->assertSeeText($page, 'Selected visible topic'); $this->assertSeeText($page, 'Unrelated public topic');
        $settings = $this->get('/settings/boards');
        $dom = new \DOMDocument(); @$dom->loadHTML($settings->body()); $xp = new \DOMXPath($dom);
        self::assertSame(2, $xp->query('//select[@name="board_ids[]"]//option[@selected]')->length);
        $this->assertRedirect($this->post('/settings/saved-feeds/' . $f['id'], ['name' => 'Legacy selection', 'board_ids' => array_map('strval', $ids), 'digest_enabled' => '1']));
        self::assertSame($ids, json_decode($this->db->fetchValue('SELECT filter_json FROM saved_feed_filters WHERE id=?', [$f['id']]), true)['board_ids']);
        $this->db->run('UPDATE posts SET is_anonymous=1 WHERE thread_id=?', [$f['thread']['thread_id']]);
        $page = $this->get('/feeds/saved/' . $f['id']); $this->assertDontSeeText($page, 'Selected visible topic');
        foreach ([[(int) $f['user']['id'], (int) $f['author']['id']], [(int) $f['author']['id'], (int) $f['user']['id']]] as [$a, $b]) {
            $blocks = new \App\Repository\BlockRepository($this->db); $blocks->block($a, $b);
            $this->assertDontSeeText($this->get('/feeds/saved/' . $f['id']), 'Unrelated public topic'); $blocks->unblock($a, $b);
        }
        (new \App\Repository\SettingRepository($this->db))->set('features', ['saved_feeds' => false]);
        $this->assertStatus(404, $this->get('/feeds/saved/' . $f['id']));
        $this->assertStatus(404, $this->post('/settings/saved-feeds/' . $f['id'], ['digest_enabled' => '0']));
    }

    public function test_duplicate_rename_and_invalid_folder_add_preserve_form_selection(): void
    {
        $f = $this->fixture();
        $this->post('/settings/saved-feeds', ['name' => 'Another feed']);
        $response = $this->post('/settings/saved-feeds/' . $f['id'], ['name' => 'Another feed', 'board_id' => $f['board']['id'], 'digest_enabled' => '1']);
        $this->assertStatus(422, $response); $this->assertSeeText($response, 'already have');
        self::assertSame('My scope', $this->db->fetchValue('SELECT name FROM saved_feed_filters WHERE id=?', [$f['id']]));
        $this->post('/settings/board-folders', ['name' => 'First']); $this->post('/settings/board-folders', ['name' => 'Second']);
        $folder = (int) $this->db->fetchValue("SELECT id FROM board_folders WHERE user_id=? AND name='Second'", [$f['user']['id']]);
        $this->assertStatus(422, $this->post('/settings/board-folders/' . $folder . '/rename', ['name' => 'First']));
        $response = $this->post('/settings/board-folders/0/boards', ['folder_id' => $folder, 'board_id' => '']);
        $this->assertStatus(422, $response);
        $dom = new \DOMDocument(); @$dom->loadHTML($response->body()); $xp = new \DOMXPath($dom);
        self::assertSame(1, $xp->query('//select[@name="folder_id"]//option[@value="' . $folder . '" and @selected]')->length);
        $this->actingAs($f['author']);
        foreach (['/rename', '/delete', '/boards/' . $f['board']['id'] . '/remove'] as $suffix) {
            $this->assertStatus(404, $this->post('/settings/board-folders/' . $folder . $suffix, ['name' => 'Foreign']));
        }
    }

    public function test_malformed_form_fields_return_validation_errors_without_mutation(): void
    {
        $f = $this->fixture();
        foreach ([['name' => ['nested']], ['name' => 'Valid', 'digest_enabled' => ['nested']], ['name' => 'Valid', 'board_id' => ['nested']]] as $input) {
            $this->assertStatus(422, $this->post('/settings/saved-feeds', $input));
        }
        self::assertSame(1, (int) $this->db->fetchValue('SELECT COUNT(*) FROM saved_feed_filters WHERE user_id=?', [$f['user']['id']]));
    }

    public function test_explicit_selected_boards_use_direct_read_access_while_all_keeps_latest_discovery(): void
    {
        $f = $this->fixture(); $url = '/feeds/saved/' . $f['id'];
        (new \App\Repository\SettingRepository($this->db))->set('features', ['notifications' => false, 'email' => false]);
        $this->db->run("UPDATE boards SET visibility='hidden' WHERE id=?", [$f['board']['id']]);
        $this->assertSeeText($this->get($url), 'Selected visible topic');
        $this->db->run('UPDATE saved_feed_filters SET filter_json=? WHERE id=?', ['{"board_ids":[],"sort":"latest"}', $f['id']]);
        $this->assertDontSeeText($this->get($url), 'Selected visible topic');
        $this->db->run('UPDATE saved_feed_filters SET filter_json=? WHERE id=?', [json_encode(['board_ids'=>[(int) $f['board']['id']], 'sort'=>'latest']), $f['id']]);
        $this->db->run("UPDATE boards SET visibility='private' WHERE id=?", [$f['board']['id']]);
        $this->db->run("UPDATE users SET role='admin' WHERE id=?", [$f['user']['id']]);
        $this->assertSeeText($this->get($url), 'Selected visible topic');
        $this->db->run("UPDATE users SET role='user' WHERE id=?", [$f['user']['id']]);
        $mods = new \App\Repository\BoardModeratorRepository($this->db); $mods->assign((int) $f['board']['id'], (int) $f['user']['id']);
        $this->assertSeeText($this->get($url), 'Selected visible topic');
        $mods->unassign((int) $f['board']['id'], (int) $f['user']['id']);
        $this->assertDontSeeText($this->get($url), 'Selected visible topic');
    }

    public function test_object_shaped_stored_board_ids_never_become_discovery_filters(): void
    {
        $f = $this->fixture();
        foreach (['{}', '{"0":' . $f['board']['id'] . '}'] as $ids) {
            $this->db->run('UPDATE saved_feed_filters SET filter_json=? WHERE id=?', ['{"board_ids":' . $ids . ',"sort":"latest"}', $f['id']]);
            $page = $this->get('/feeds/saved/' . $f['id']);
            $this->assertStatus(200, $page);
            $this->assertSeeText($page, 'unavailable');
            $this->assertDontSeeText($page, 'Selected visible topic');
            $this->assertDontSeeText($page, 'Unrelated public topic');
        }
        $this->db->run('UPDATE saved_feed_filters SET filter_json=? WHERE id=?', ['{"board_ids":[],"sort":"latest"}', $f['id']]);
        $this->assertSeeText($this->get('/feeds/saved/' . $f['id']), 'Unrelated public topic');
    }

    public function test_cleared_full_multiselect_round_trips_and_partial_update_keeps_original_scope(): void
    {
        $f = $this->fixture();
        $otherBoard = (int) $this->db->fetchValue('SELECT board_id FROM threads WHERE id=?', [$f['other']['thread_id']]);
        $ids = [(int) $f['board']['id'], $otherBoard];
        $this->db->run('UPDATE saved_feed_filters SET filter_json=? WHERE id=?', [json_encode(['board_ids'=>$ids, 'sort'=>'latest']), $f['id']]);
        $url = '/settings/saved-feeds/' . $f['id'];
        $this->assertRedirect($this->post($url, ['name'=>'Partial rename', 'digest_enabled'=>'1']));
        self::assertSame($ids, json_decode($this->db->fetchValue('SELECT filter_json FROM saved_feed_filters WHERE id=?', [$f['id']]), true)['board_ids']);
        $page = $this->get('/settings/boards');
        $dom = new \DOMDocument(); @$dom->loadHTML($page->body()); $xp = new \DOMXPath($dom);
        self::assertSame(1, $xp->query('//form[@action="' . $url . '"]//input[@name="board_filter_present" and @value="1"]')->length);
        $invalid = $this->post($url, ['name'=>'   ', 'board_filter_present'=>'1', 'digest_enabled'=>'1']);
        $this->assertStatus(422, $invalid);
        $dom = new \DOMDocument(); @$dom->loadHTML($invalid->body()); $xp = new \DOMXPath($dom);
        self::assertSame(0, $xp->query('//form[@action="' . $url . '"]//select[@name="board_ids[]"]//option[@selected]')->length);
        self::assertSame(1, $xp->query('//form[@action="' . $url . '"]//input[@name="digest_enabled" and @checked]')->length);
        self::assertSame($ids, json_decode($this->db->fetchValue('SELECT filter_json FROM saved_feed_filters WHERE id=?', [$f['id']]), true)['board_ids']);
        $this->assertRedirect($this->post($url, ['name'=>'All readable boards', 'board_filter_present'=>'1', 'digest_enabled'=>'1']));
        self::assertSame([], json_decode($this->db->fetchValue('SELECT filter_json FROM saved_feed_filters WHERE id=?', [$f['id']]), true)['board_ids']);
    }

}
