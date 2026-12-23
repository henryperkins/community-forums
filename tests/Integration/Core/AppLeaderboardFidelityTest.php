<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Support\IconSet;
use Tests\Support\TestCase;

/**
 * How Top contributors draws its list (ADR 0078):
 *  - regard uses the drawn star, never a text symbol;
 *  - the page has one sentence-case name and no line above it;
 *  - the first three have the same row as everyone after them: a plain rank, the
 *    name, "@handle · title" and the regard.
 */
final class AppLeaderboardFidelityTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->makeAdmin();
    }

    /** Four ranked members, so that one stands after the first three. */
    private function seedRankedCouncil(): void
    {
        foreach ([
            ['galadriel', 'Galadriel', 5000],
            ['elrond', 'Elrond', 4000],
            ['cirdan', 'Círdan', 3000],
            ['glorfindel', 'Glorfindel', 2000],
        ] as [$username, $name, $rep]) {
            $u = $this->makeUser(['username' => $username, 'display_name' => $name]);
            $this->db->run('UPDATE users SET reputation = ? WHERE id = ?', [$rep, (int) $u['id']]);
        }
    }

    public function test_regard_uses_the_supplied_commend_star_not_a_text_symbol(): void
    {
        $this->seedRankedCouncil();
        $res = $this->get('/leaderboard');
        $this->assertStatus(200, $res);
        $this->assertSeeText($res, 'icon-commend-star star-marker');
        // Fluent's Star Filled (ADR 0060).
        $this->assertSeeText($res, IconSet::GLYPHS['commend-star']['filled'][20][0]['d']);
        $this->assertDontSeeText($res, '✦');
        $this->assertDontSeeText($res, '★');
    }

    public function test_the_page_has_one_sentence_case_name_and_no_line_above_it(): void
    {
        $this->seedRankedCouncil();
        $res = $this->get('/leaderboard');
        $this->assertStatus(200, $res);
        self::assertSame(1, substr_count($res->body(), '<h1 class="forum-page-title">Top contributors</h1>'));
        $this->assertDontSeeText($res, 'Top Contributors');
        $this->assertDontSeeText($res, 'eyebrow');
    }

    public function test_the_first_three_have_the_same_row_as_everyone_after_them(): void
    {
        $this->seedRankedCouncil();
        $res = $this->get('/leaderboard');
        $this->assertStatus(200, $res);
        self::assertSame(4, substr_count($res->body(), '<li class="leaderboard-row">'));
        foreach (['galadriel', 'elrond', 'cirdan', 'glorfindel'] as $place => $username) {
            $this->assertSeeText($res, '<span class="lb-rank">' . ($place + 1) . '</span>');
            $this->assertSeeText($res, '<span class="lb-handle wide-only">@' . $username);
        }
    }
}
