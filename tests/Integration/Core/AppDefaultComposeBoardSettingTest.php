<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Response;
use App\Repository\SettingRepository;
use Tests\Support\TestCase;

final class AppDefaultComposeBoardSettingTest extends TestCase
{
    private const SAVE = '/admin/settings/default-compose-board';

    /** @return list<string> The card's option values; a selected one ends in "*". */
    private function optionValues(Response $page): array
    {
        $dom = new \DOMDocument();
        $dom->loadHTML($page->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        $values = [];
        foreach ((new \DOMXPath($dom))->query('//select[@name="default_compose_board_id"]/option') as $option) {
            $values[] = $option->getAttribute('value') . ($option->hasAttribute('selected') ? '*' : '');
        }
        return $values;
    }

    public function test_the_card_offers_automatic_and_every_board_that_is_neither_archived_nor_hidden(): void
    {
        $admin = $this->makeAdmin();
        $category = $this->makeCategory();
        $open = $this->makeBoard($category, ['name' => 'Open Room']);
        $private = $this->makeBoard($category, ['name' => 'Staff Room', 'visibility' => 'private']);
        $this->makeBoard($category, ['visibility' => 'hidden']);
        $archived = $this->makeBoard($category);
        $this->boards()->setArchived((int) $archived['id'], true);
        $this->actingAs($admin);
        $page = $this->get('/admin/settings');
        $this->assertSeeText($page, '<h2 id="default-compose-board-heading">Default topic board</h2>');
        $this->assertSeeText($page, 'A private board applies only to its members; everyone else gets the automatic choice.');
        self::assertSame(['*', (string) $open['id'], (string) $private['id']], $this->optionValues($page));
    }

    public function test_saving_and_clearing_take_effect_and_audit_both_directions(): void
    {
        $admin = $this->makeAdmin();
        $settings = new SettingRepository($this->db);
        $settings->set('site_name', 'Harbour');
        $id = (int) $this->makeBoard($this->makeCategory())['id'];
        $this->actingAs($admin);
        $before = null;
        foreach ([[(string) $id, $id], ['0', null], [(string) $id, $id], ['', null]] as [$submitted, $after]) {
            $this->assertRedirect($this->post(self::SAVE, ['default_compose_board_id' => $submitted, 'site_name' => 'Ignored']), '/admin/settings');
            $page = $this->get('/admin/settings');
            $this->assertSeeText($page, 'Default topic board updated.');
            self::assertSame($after === null ? ['*', (string) $id] : ['', $id . '*'], $this->optionValues($page));
            self::assertSame($after, $settings->defaultComposeBoardId());
            $audit = $this->db->fetch(
                "SELECT actor_id, before_json, after_json FROM moderation_log
                 WHERE action = 'update_setting' AND reason = 'default_compose_board_id' ORDER BY id DESC LIMIT 1",
            );
            self::assertSame((int) $admin['id'], (int) $audit['actor_id']);
            self::assertSame(['default_compose_board_id' => $before], json_decode($audit['before_json'], true));
            self::assertSame(['default_compose_board_id' => $after], json_decode($audit['after_json'], true));
            $before = $after;
        }
        self::assertSame('Harbour', $settings->getString('site_name'));
    }

    public function test_rejected_or_unauthorized_saves_change_nothing(): void
    {
        $admin = $this->makeAdmin();
        $settings = new SettingRepository($this->db);
        $category = $this->makeCategory();
        $hidden = $this->makeBoard($category, ['visibility' => 'hidden']);
        $archived = $this->makeBoard($category);
        $this->boards()->setArchived((int) $archived['id'], true);
        $body = ['default_compose_board_id' => ''];

        $this->get('/login');
        $this->assertRedirectContains($this->post(self::SAVE, $body), '/login');
        $this->actingAs($this->makeUser());
        $this->assertStatus(403, $this->post(self::SAVE, $body));
        $this->actingAs($admin);
        $this->assertStatus(403, $this->post(self::SAVE, $body, false));
        $this->assertStatus(405, $this->get(self::SAVE));
        foreach ([(string) $archived['id'], (string) $hidden['id'], '999999', '-1', '1.5', 'abc', ['1']] as $invalid) {
            $response = $this->post(self::SAVE, ['default_compose_board_id' => $invalid, 'site_name' => 'Typed elsewhere']);
            $this->assertStatus(422, $response);
            $this->assertSeeText($response, 'Choose Automatic or a board that is not archived or hidden.');
            $this->assertSeeText($response, 'aria-invalid="true"');
            $this->assertDontSeeText($response, 'Typed elsewhere');
        }
        $this->assertStatus(422, $this->post(self::SAVE, []));
        // Validation runs before lockForUpdate(), so a rejected save leaves no seed row.
        self::assertFalse($settings->has('default_compose_board_id'));
        $this->db->run("UPDATE users SET status = 'suspended', suspended_until = NULL WHERE id = ?", [$admin['id']]);
        $this->assertStatus(403, $this->post(self::SAVE, $body));
        self::assertFalse($settings->has('default_compose_board_id'));
        self::assertSame(0, (int) $this->db->fetchValue("SELECT COUNT(*) FROM moderation_log WHERE reason = 'default_compose_board_id'"));
    }

    public function test_a_saved_board_that_is_no_longer_eligible_shows_automatic(): void
    {
        $admin = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory());
        (new SettingRepository($this->db))->set('default_compose_board_id', (int) $board['id']);
        $this->boards()->setArchived((int) $board['id'], true);
        $this->actingAs($admin);
        self::assertSame(['*'], $this->optionValues($this->get('/admin/settings')));
    }
}
