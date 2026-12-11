<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\TagRepository;
use Tests\Support\TestCase;

final class AppComposeBoardHintTest extends TestCase
{
    public function test_the_hint_describes_the_selected_board_and_each_option_carries_its_own(): void
    {
        $admin = $this->makeAdmin();
        $category = $this->makeCategory();
        $this->makeBoard($category, ['slug' => 'open-room', 'name' => 'Open Room']);
        $this->makeBoard($category, ['slug' => 'staff-room', 'name' => 'Staff Room', 'visibility' => 'private', 'post_min_role' => 'moderator']);
        $this->actingAs($admin);

        $page = $this->get('/compose', ['board' => 'open-room']);
        $this->assertStatus(200, $page);
        $this->assertSeeText($page, '<p class="field-hint compose-board-helper" id="compose-board-helper" data-compose-board-helper>Public · Any signed-in member can post</p>');
        self::assertMatchesRegularExpression('~<select name="board_id"[^>]*\baria-describedby="compose-board-helper"~', $page->body());
        self::assertMatchesRegularExpression('~data-board-slug="staff-room"[^>]*data-board-anonymous="0"\s+data-board-helper="Private · Moderators and administrators can post"~', $page->body());

        $rejected = $this->post('/threads', ['board_id' => '999999', 'title' => 'Hint check', 'body' => 'Body text.']);
        $this->assertStatus(422, $rejected);
        self::assertMatchesRegularExpression('~<select name="board_id"[^>]*\baria-describedby="compose-board-helper err-board_id"~', $rejected->body());

        $this->assertSeeText($this->fixedBoardComposer('open-room'), 'data-compose-board-helper>Public · Any signed-in member can post</p>');
        $this->assertSeeText($this->get('/compose', ['resume' => 'local']), 'data-compose-board-helper hidden>');
    }

    public function test_the_surface_carries_the_canonical_tag_query(): void
    {
        $admin = $this->makeAdmin();
        $this->makeBoard($this->makeCategory(), ['slug' => 'open-room']);
        $tags = new TagRepository($this->db);
        $renamed = $tags->create('early-name', 'Earlier', null, (int) $admin['id']);
        $tags->update($renamed, 'current-name', 'Current', null, true);
        $tags->create('beta', 'Beta', null, (int) $admin['id']);
        $this->actingAs($admin);
        $this->assertSeeText($this->get('/compose', ['tags' => 'early-name,beta']), 'data-compose-tag-query="tags=beta,current-name"');
        $this->assertSeeText($this->get('/compose', ['tag' => 'early-name']), 'data-compose-tag-query="tag=current-name"');
        $this->assertSeeText($this->get('/compose'), 'data-compose-tag-query=""');
    }
}
