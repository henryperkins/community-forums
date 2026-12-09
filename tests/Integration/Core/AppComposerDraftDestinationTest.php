<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use Tests\Support\TestCase;

final class AppComposerDraftDestinationTest extends TestCase
{
    public function test_known_hidden_board_is_resumable_without_listing_it_in_the_global_picker(): void
    {
        $this->makeAdmin();
        $member = $this->makeUser();
        $category = $this->makeCategory();
        $public = $this->makeBoard($category);
        $hidden = $this->makeBoard($category, ['name' => 'Unlisted destination', 'visibility' => 'hidden']);
        $this->actingAs($member);
        $global = $this->get('/compose');
        $this->assertStatus(200, $global);
        self::assertStringNotContainsString('Unlisted destination', $global->body());

        $lookup = $this->get('/compose', ['draft_destination' => (string) $hidden['id']]);
        $this->assertStatus(200, $lookup);
        self::assertSame(['user_id' => (int) $member['id'], 'board' => [
            'id' => (int) $hidden['id'], 'name' => 'Unlisted destination',
        ]], json_decode($lookup->body(), true, flags: JSON_THROW_ON_ERROR));

        $saved = $this->post('/api/drafts/~2Fthreads', [
            'body' => 'Draft for the known board',
            'metadata' => json_encode(['state' => ['version' => 1, 'fields' => ['board_id' => (string) $hidden['id']]]]),
        ]);
        $this->assertStatus(200, $saved);
        $draft = json_decode($saved->body(), true, flags: JSON_THROW_ON_ERROR)['draft'];
        $fixed = $this->fixedBoardComposer($public['slug']);
        $this->assertSeeText($fixed, 'href="/compose?draft=' . $draft['id'] . '"');
        foreach ([['draft' => (string) $draft['id']], ['resume' => 'local', 'board_id' => (string) $hidden['id']]] as $entry) {
            $resumed = $this->get('/compose', $entry);
            $this->assertStatus(200, $resumed);
            $this->assertSeeText($resumed, 'data-compose-fixed-board="' . $hidden['id'] . '"');
            $this->assertSeeText($resumed, 'Unlisted destination');
        }

        $this->db->run("UPDATE boards SET visibility = 'private' WHERE id = ?", [$hidden['id']]);
        $denied = $this->get('/compose', ['draft_destination' => (string) $hidden['id']]);
        $this->assertStatus(404, $denied);
        self::assertSame(['user_id' => (int) $member['id'], 'board' => null], json_decode($denied->body(), true, flags: JSON_THROW_ON_ERROR));
        $resumeDenied = $this->get('/compose', ['draft' => (string) $draft['id']]);
        $this->assertStatus(404, $resumeDenied);
        self::assertStringNotContainsString('Draft for the known board', $resumeDenied->body());
    }
}
