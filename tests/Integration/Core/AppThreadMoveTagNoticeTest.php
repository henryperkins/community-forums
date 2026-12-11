<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Response;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use Tests\Support\TestCase;

final class AppThreadMoveTagNoticeTest extends TestCase
{
    /** @param array{thread_id:int,slug:string} $topic */
    private function move(array $topic, array $to): Response
    {
        $moved = $this->post('/mod/t/' . (int) $topic['thread_id'] . '/move', ['board_id' => (int) $to['id']]);
        $this->assertRedirect($moved);
        return $this->get((string) parse_url((string) $moved->getHeader('location'), PHP_URL_PATH));
    }

    public function test_moving_a_tagged_topic_to_a_board_without_tags_says_its_tags_are_hidden(): void
    {
        $admin = $this->makeAdmin();
        $category = $this->makeCategory();
        $from = $this->makeBoard($category, ['name' => 'Open Room']);
        $quiet = $this->makeBoard($category, ['name' => 'Quiet Room']);
        $other = $this->makeBoard($category, ['name' => 'Other Room']);
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [(int) $quiet['id']]);
        $repo = new TagRepository($this->db);
        $visible = $repo->create('visible', 'Visible', null, (int) $admin['id']);
        $retired = $repo->create('retired', 'Retired', null, (int) $admin['id']);
        $tagged = $this->makeThread($from, $admin, 'Tagged topic');
        $plain = $this->makeThread($from, $admin, 'Plain topic');
        $stale = $this->makeThread($from, $admin, 'Stale topic');
        $repo->setForThread((int) $tagged['thread_id'], [$visible], (int) $admin['id']);
        $repo->setForThread((int) $stale['thread_id'], [$retired], (int) $admin['id']);
        $repo->update($retired, 'retired', 'Retired', null, false);
        $this->actingAs($admin);

        $this->assertSeeText($this->move($tagged, $quiet), 'Thread moved. Tags are hidden on #Quiet Room because tagging is disabled there.');
        foreach ([[$tagged, $other], [$plain, $quiet], [$stale, $quiet]] as [$topic, $to]) {
            $page = $this->move($topic, $to);
            $this->assertSeeText($page, 'Thread moved.');
            $this->assertDontSeeText($page, 'Tags are hidden');
        }
        $this->assertSeeText($this->move($plain, $quiet), 'Thread already in that board.');
        (new SettingRepository($this->db))->set('features', ['tags' => false]);
        $page = $this->move($tagged, $quiet);
        $this->assertSeeText($page, 'Thread moved.');
        $this->assertDontSeeText($page, 'Tags are hidden');
    }
}
