<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\BoardModeratorRepository;
use App\Repository\TagRepository;
use Tests\Support\TestCase;

/**
 * Tag-edit display matches the tag-write gate one-to-one, because both call
 * TagService::canEditThreadTags() (Release B, spec B3.1). It has two arms: the
 * topic's author edits through Cap::THREAD_TAG (posting rights on the board),
 * and the board's moderators and administrators through
 * Cap::THREAD_MANAGE_WORKFLOW. Neither arm runs on a board that takes no tags,
 * on an archived board, or for an account that cannot write. A control the
 * write gate would refuse is never rendered, and a staff edit to someone
 * else's tags is audited.
 */
final class AppThreadTagDisplayTest extends TestCase
{
    /** @return array{thread:array<string,mixed>,url:string} */
    private function threadUrl(array $thread): array
    {
        $slug = (string) $this->db->fetchValue('SELECT slug FROM threads WHERE id = ?', [(int) $thread['thread_id']]);

        return ['thread' => $thread, 'url' => '/t/' . (int) $thread['thread_id'] . '-' . $slug];
    }

    public function test_member_who_can_post_sees_the_editor_and_can_save(): void
    {
        $this->makeAdmin(); // installed site (setup gate)
        $member = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $member);
        $tagId = (new TagRepository($this->db))->create('display-guard', 'Display Guard', null, (int) $member['id']);

        $this->actingAs($member);
        $page = $this->get($this->threadUrl($thread)['url']);
        $this->assertStatus(200, $page);
        $this->assertSeeText($page, 'Edit tags');

        $resp = $this->post('/t/' . (int) $thread['thread_id'] . '/tags', ['tag_ids' => [$tagId]]);
        $this->assertRedirect($resp);
        self::assertSame(1, (int) $this->db->fetchValue(
            'SELECT COUNT(*) FROM thread_tags WHERE thread_id = ? AND tag_id = ?',
            [(int) $thread['thread_id'], $tagId],
        ));
    }

    public function test_a_board_moderator_below_the_posting_floor_edits_tags_and_is_audited(): void
    {
        $admin = $this->makeAdmin();
        $deputy = $this->makeUser(['username' => 'tagdeputy']);
        $board = $this->makeBoard($this->makeCategory(), ['post_min_role' => 'moderator']);
        (new BoardModeratorRepository($this->db))->assign((int) $board['id'], (int) $deputy['id']);
        $thread = $this->makeThread($board, $admin);
        $tagId = (new TagRepository($this->db))->create('phantom-probe', 'Phantom Probe', null, (int) $admin['id']);

        // A plain-user board moderator cannot post past the board's floor, but
        // edits tags through the moderation arm, so the control renders…
        $this->actingAs($deputy);
        $page = $this->get($this->threadUrl($thread)['url']);
        $this->assertStatus(200, $page);
        $this->assertSeeText($page, 'Edit tags');

        // …and the save succeeds and is audited with the deputy as actor.
        $this->assertRedirect($this->post('/t/' . (int) $thread['thread_id'] . '/tags', ['tag_ids' => [$tagId]]));
        $rows = $this->db->fetchAll(
            "SELECT actor_id FROM moderation_log WHERE action = 'update_thread_tags' AND target_id = ?",
            [(int) $thread['thread_id']],
        );
        self::assertCount(1, $rows);
        self::assertSame((int) $deputy['id'], (int) $rows[0]['actor_id']);
    }

    public function test_archived_board_shows_no_tag_control_even_to_admins(): void
    {
        $admin = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $admin);
        (new TagRepository($this->db))->create('archive-probe', 'Archive Probe', null, (int) $admin['id']);
        $this->db->run('UPDATE boards SET is_archived = 1 WHERE id = ?', [(int) $board['id']]);

        $this->actingAs($admin);
        $this->assertStatus(403, $this->post('/t/' . (int) $thread['thread_id'] . '/tags', ['tag_ids' => []]));

        $page = $this->get($this->threadUrl($thread)['url']);
        $this->assertStatus(200, $page);
        $this->assertDontSeeText($page, 'Edit tags');
    }

    public function test_admin_who_can_post_still_sees_the_editor(): void
    {
        $admin = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory(), ['post_min_role' => 'moderator']);
        $thread = $this->makeThread($board, $admin);
        (new TagRepository($this->db))->create('admin-guard', 'Admin Guard', null, (int) $admin['id']);

        $this->actingAs($admin);
        $page = $this->get($this->threadUrl($thread)['url']);
        $this->assertStatus(200, $page);
        $this->assertSeeText($page, 'Edit tags');
    }
}
