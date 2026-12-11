<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Response;
use App\Repository\SettingRepository;
use Tests\Support\TestCase;

final class AppComposeDefaultBoardTest extends TestCase
{
    /** @var array<string,mixed> */
    private array $admin;
    /** @var array<string,array<string,mixed>> */
    private array $rooms = [];
    private SettingRepository $settings;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = $this->makeAdmin();
        $this->settings = new SettingRepository($this->db);
        $category = $this->makeCategory();
        // composeBoards() keeps allOrdered()'s order: category, position, then id.
        $this->rooms['announcements'] = $this->makeBoard($category, ['slug' => 'announcements', 'name' => 'Announcements', 'post_min_role' => 'admin']);
        $this->rooms['notes'] = $this->makeBoard($category, ['slug' => 'notes', 'name' => 'Notes']);
        $this->rooms['general'] = $this->makeBoard($category, ['slug' => 'general', 'name' => 'General Discussion']);
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [(int) $this->rooms['notes']['id']]);
    }

    private function selected(Response $page): string
    {
        $this->assertStatus(200, $page);
        $dom = new \DOMDocument();
        $dom->loadHTML($page->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        return (new \DOMXPath($dom))->evaluate('string(//select[@name="board_id"]/option[@selected]/@data-board-slug)');
    }

    public function test_an_administrator_starts_on_the_first_open_board_that_takes_tags(): void
    {
        $this->actingAs($this->admin);
        self::assertSame('general', $this->selected($this->get('/compose')));
        self::assertSame('general', $this->selected($this->get('/compose', ['return' => '/discussions'])));
    }

    public function test_later_tiers_take_any_open_board_and_then_any_postable_board(): void
    {
        $this->actingAs($this->admin);
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [(int) $this->rooms['general']['id']]);
        self::assertSame('notes', $this->selected($this->get('/compose')));
        $this->db->run(
            "UPDATE boards SET post_min_role = 'moderator' WHERE id IN (?, ?)",
            [(int) $this->rooms['notes']['id'], (int) $this->rooms['general']['id']],
        );
        self::assertSame('announcements', $this->selected($this->get('/compose')));
    }

    public function test_a_configured_board_wins_only_for_members_who_can_post_there(): void
    {
        $this->settings->set('default_compose_board_id', (int) $this->rooms['announcements']['id']);
        $this->actingAs($this->admin);
        self::assertSame('announcements', $this->selected($this->get('/compose')));
        $this->actingAs($this->makeUser());
        self::assertSame('general', $this->selected($this->get('/compose')));
    }

    public function test_a_stale_or_malformed_setting_falls_back_without_an_error(): void
    {
        $member = $this->makeUser();
        $private = $this->makeBoard($this->makeCategory('Staff'), ['slug' => 'staff-room', 'visibility' => 'private']);
        $hidden = $this->makeBoard($this->makeCategory('Side'), ['slug' => 'side-door', 'visibility' => 'hidden']);
        $archived = $this->makeBoard($this->makeCategory('Old'), ['slug' => 'old-room']);
        $this->boards()->setArchived((int) $archived['id'], true);
        $this->actingAs($member);
        foreach ([(int) $private['id'], (int) $hidden['id'], (int) $archived['id'], 999999, 0, -4, 'general', [3], true] as $stored) {
            $this->settings->set('default_compose_board_id', $stored);
            self::assertSame('general', $this->selected($this->get('/compose')), var_export($stored, true));
        }
    }

    public function test_explicit_board_requests_keep_their_meaning(): void
    {
        $this->settings->set('default_compose_board_id', (int) $this->rooms['notes']['id']);
        $this->actingAs($this->makeUser());
        self::assertSame('notes', $this->selected($this->get('/compose')));
        self::assertSame('general', $this->selected($this->get('/compose', ['board' => 'general'])));
        self::assertSame('general', $this->selected($this->get('/compose', ['board' => (string) $this->rooms['general']['id']])));
        // An unpostable slug now falls back through the tiers.
        self::assertSame('notes', $this->selected($this->get('/compose', ['board' => 'announcements'])));
        $this->assertStatus(403, $this->get('/compose', ['board' => 'announcements', 'origin' => 'board']));
    }

    public function test_the_setting_reader_accepts_only_positive_board_ids(): void
    {
        self::assertNull($this->settings->defaultComposeBoardId());
        foreach ([[5, 5], ['7', 7], [0, null], [-1, null], ['07', null], ['x', null], [[3], null], [true, null], [null, null], [1.5, null]] as [$stored, $expected]) {
            $this->settings->set('default_compose_board_id', $stored);
            self::assertSame($expected, $this->settings->defaultComposeBoardId(), var_export($stored, true));
        }
    }
}
