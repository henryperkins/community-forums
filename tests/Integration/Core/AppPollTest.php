<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\BoardModeratorRepository;
use App\Repository\BoardMemberRepository;
use App\Repository\SettingRepository;
use Tests\Support\TestCase;

final class AppPollTest extends TestCase
{
    /** @param array<string,bool> $flags */
    private function setFlags(array $flags): void
    {
        (new SettingRepository($this->db))->set('features', $flags);
    }

    public function test_polls_are_available_by_default_and_can_be_disabled(): void
    {
        // polls graduated to default-on (GA 2026-06-30): with no features
        // override, the create route is live. An operator can still take it
        // offline via the features setting (the rollback path).
        $this->makeAdmin();
        $author = $this->makeUser(['username' => 'poll_default_author']);
        $board = $this->makeBoard($this->makeCategory('Poll Default'));
        $thread = $this->makeThread($board, $author, 'Poll default', 'body');
        $this->actingAs($author);

        // Available by default (no override): create succeeds → redirect, not 404.
        $this->assertRedirectContains($this->post('/t/' . $thread['thread_id'] . '/poll', [
            'question' => 'Pick one?',
            'mode' => 'single',
            'options' => "A\nB",
        ]), '/t/' . $thread['thread_id']);

        // Operator rollback: disabling the flag takes the route offline (404).
        $this->setFlags(['polls' => false]);
        $this->assertStatus(404, $this->post('/t/' . $thread['thread_id'] . '/poll', [
            'question' => 'Another?',
            'mode' => 'single',
            'options' => "C\nD",
        ]));
    }

    public function test_voters_see_results_after_vote_and_non_voters_after_close(): void
    {
        $this->makeAdmin();
        $this->setFlags(['polls' => true]);
        $author = $this->makeUser(['username' => 'poll_author']);
        $voter = $this->makeUser(['username' => 'poll_voter']);
        $nonVoter = $this->makeUser(['username' => 'poll_waiter']);
        $board = $this->makeBoard($this->makeCategory('Polls'));
        $thread = $this->makeThread($board, $author, 'Poll thread', 'body');
        $this->actingAs($author);

        $this->assertRedirectContains($this->post('/t/' . $thread['thread_id'] . '/poll', [
            'question' => 'Best option?',
            'mode' => 'single',
            'options' => "Alpha\nBeta",
        ]), '/t/' . $thread['thread_id']);
        $pollId = (int) $this->db->fetchValue('SELECT id FROM polls WHERE thread_id = ?', [$thread['thread_id']]);
        $alphaId = (int) $this->db->fetchValue("SELECT id FROM poll_options WHERE poll_id = ? AND body = 'Alpha'", [$pollId]);

        $this->actingAs($nonVoter);
        $before = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $this->assertStatus(200, $before);
        self::assertStringContainsString('Best option?', $before->body());
        self::assertStringNotContainsString('1 vote', $before->body());

        $this->actingAs($voter);
        $this->assertRedirectContains($this->post('/polls/' . $pollId . '/vote', ['option_ids' => [$alphaId]]), '/t/' . $thread['thread_id']);
        $afterVote = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        self::assertStringContainsString('Alpha', $afterVote->body());
        self::assertStringContainsString('1 vote', $afterVote->body());

        $this->actingAs($nonVoter);
        $stillHidden = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        self::assertStringNotContainsString('1 vote', $stillHidden->body());

        $this->actingAs($author);
        $this->assertRedirectContains($this->post('/polls/' . $pollId . '/close'), '/t/' . $thread['thread_id']);

        $this->actingAs($nonVoter);
        $afterClose = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        self::assertStringContainsString('1 vote', $afterClose->body());
    }

    public function test_poll_panel_uses_the_feature_activation_design_markup(): void
    {
        $this->makeAdmin();
        $this->setFlags(['polls' => true]);
        $author = $this->makeUser(['username' => 'poll_design_author']);
        $voter = $this->makeUser(['username' => 'poll_design_voter']);
        $board = $this->makeBoard($this->makeCategory('Poll Design'));
        $thread = $this->makeThread($board, $author, 'Poll design thread', 'body');
        $this->actingAs($author);

        $this->assertRedirectContains($this->post('/t/' . $thread['thread_id'] . '/poll', [
            'question' => 'Which proposal should the council advance first?',
            'mode' => 'single',
            'options' => "Tagging overhaul\nSaved feeds",
        ]), '/t/' . $thread['thread_id']);
        $pollId = (int) $this->db->fetchValue('SELECT id FROM polls WHERE thread_id = ?', [$thread['thread_id']]);
        $firstOption = (int) $this->db->fetchValue('SELECT id FROM poll_options WHERE poll_id = ? ORDER BY position LIMIT 1', [$pollId]);

        $this->actingAs($voter);
        $before = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $this->assertStatus(200, $before);
        self::assertStringContainsString('class="poll-card poll-panel"', $before->body());
        // ADR 0030: one eyebrow line carries the whole state. `.poll-head` was a
        // gold ✦ tile, a two-line Poll / Choose-one label and an OPEN pill on the
        // far right — three announcements of a control the question below names.
        self::assertStringNotContainsString('poll-head', $before->body());
        self::assertStringNotContainsString('poll-status', $before->body());
        self::assertStringContainsString('<p class="poll-eyebrow">Poll<span class="poll-eyebrow-mode">· Choose one</span></p>', $before->body());
        self::assertStringContainsString('poll-option', $before->body());
        self::assertStringContainsString('Open to members', $before->body());

        $topic = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];
        $vote = '/polls/' . $pollId . '/vote';
        $return = $topic . '?from_board=' . $board['id'] . '&board_page=2';
        $this->assertRedirect($this->post($vote, ['return' => $return]), $return . '#poll-' . $pollId);
        $invalid = $this->get($topic, ['from_board' => (string) $board['id'], 'board_page' => '2'])->body();
        self::assertMatchesRegularExpression('~id="poll-feedback-' . $pollId . '"[^>]*>\s*<div[^>]+role="alert"[^>]*>Choose an option\.</div>~', $invalid);
        self::assertStringContainsString('aria-describedby="poll-feedback-' . $pollId . '"', $invalid);
        $this->assertRedirect($this->post($vote, ['option_ids' => [$firstOption], 'return' => '//example.test/']), $topic . '#poll-' . $pollId);
        $after = $this->get($topic);
        self::assertMatchesRegularExpression('~id="poll-feedback-' . $pollId . '"[^>]*>\s*<div[^>]+role="status"[^>]*>Vote recorded\.</div>~', $after->body());
        self::assertStringContainsString('poll-result', $after->body());
        self::assertStringContainsString('poll-result-bar', $after->body());
        self::assertStringContainsString('class="poll-result-progress"', $after->body());
        self::assertStringContainsString('role="img"', $after->body());
        self::assertStringNotContainsString('<meter', $after->body());
        self::assertStringContainsString('Your vote', $after->body());
    }

    public function test_removed_private_board_member_cannot_reach_poll_routes_by_direct_post(): void
    {
        $this->setFlags(['polls' => true]);
        $admin = $this->makeAdmin(['username' => 'poll_admin']);
        $author = $this->makeUser(['username' => 'poll_private_author']);
        $board = $this->makeBoard($this->makeCategory('Private Polls'), [
            'slug' => 'private-polls',
            'visibility' => 'private',
        ]);

        $members = new BoardMemberRepository($this->db);
        $members->add((int) $board['id'], (int) $author['id'], (int) $admin['id']);
        $thread = $this->makeThread($board, $author, 'Hidden poll thread', 'body');

        $this->actingAs($author);
        $this->assertRedirectContains($this->post('/t/' . $thread['thread_id'] . '/poll', [
            'question' => 'Secret vote?',
            'mode' => 'single',
            'options' => "Yes\nNo",
        ]), '/t/' . $thread['thread_id']);

        $pollId = (int) $this->db->fetchValue('SELECT id FROM polls WHERE thread_id = ?', [$thread['thread_id']]);
        $yesId = (int) $this->db->fetchValue("SELECT id FROM poll_options WHERE poll_id = ? AND body = 'Yes'", [$pollId]);

        $members->remove((int) $board['id'], (int) $author['id']);

        $this->assertStatus(404, $this->post('/t/' . $thread['thread_id'] . '/poll', [
            'question' => 'Second secret vote?',
            'mode' => 'single',
            'options' => "Alpha\nBeta",
        ]));
        $this->assertStatus(404, $this->post('/polls/' . $pollId . '/vote', ['option_ids' => [$yesId]]));
        $this->assertStatus(404, $this->post('/polls/' . $pollId . '/close'));

        self::assertSame('open', (string) $this->db->fetchValue('SELECT status FROM polls WHERE id = ?', [$pollId]));
        self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM poll_votes WHERE poll_id = ?', [$pollId]));
    }

    public function test_poll_management_is_limited_to_the_author_or_an_in_scope_moderator(): void
    {
        $this->setFlags(['polls' => true]);
        $this->makeAdmin();
        $author = $this->makeUser(['username' => 'poll_scope_author']);
        $member = $this->makeUser(['username' => 'poll_scope_member']);
        $modInScope = $this->makeUser(['username' => 'poll_scope_mod_in']);
        $modOutOfScope = $this->makeUser(['username' => 'poll_scope_mod_out']);
        $board = $this->makeBoard($this->makeCategory('Poll Scope A'), ['slug' => 'poll-scope-a']);
        $otherBoard = $this->makeBoard($this->makeCategory('Poll Scope B'), ['slug' => 'poll-scope-b']);
        $thread = $this->makeThread($board, $author, 'Scoped poll', 'body');

        $mods = new BoardModeratorRepository($this->db);
        $mods->assign((int) $board['id'], (int) $modInScope['id']);
        $mods->assign((int) $otherBoard['id'], (int) $modOutOfScope['id']);

        $this->actingAs($member);
        $this->assertStatus(403, $this->post('/t/' . $thread['thread_id'] . '/poll', [
            'question' => 'Who can manage this?',
            'mode' => 'single',
            'options' => "Author\nModerator",
        ]));

        $this->actingAs($modOutOfScope);
        $this->assertStatus(403, $this->post('/t/' . $thread['thread_id'] . '/poll', [
            'question' => 'Wrong board?',
            'mode' => 'single',
            'options' => "Yes\nNo",
        ]));

        $this->actingAs($modInScope);
        $this->assertRedirectContains($this->post('/t/' . $thread['thread_id'] . '/poll', [
            'question' => 'Scoped moderation?',
            'mode' => 'single',
            'options' => "Allowed\nDenied",
        ]), '/t/' . $thread['thread_id']);

        $pollId = (int) $this->db->fetchValue('SELECT id FROM polls WHERE thread_id = ?', [$thread['thread_id']]);

        $this->actingAs($member);
        $this->assertStatus(403, $this->post('/polls/' . $pollId . '/close'));

        $this->actingAs($modOutOfScope);
        $this->assertStatus(403, $this->post('/polls/' . $pollId . '/close'));
        self::assertSame('open', (string) $this->db->fetchValue('SELECT status FROM polls WHERE id = ?', [$pollId]));

        $this->actingAs($modInScope);
        $this->assertRedirectContains($this->post('/polls/' . $pollId . '/close'), '/t/' . $thread['thread_id']);
        self::assertSame('closed', (string) $this->db->fetchValue('SELECT status FROM polls WHERE id = ?', [$pollId]));
    }

    public function test_guest_reads_poll_choices_without_the_tally(): void
    {
        $this->makeAdmin();
        $this->setFlags(['polls' => true]);
        $author = $this->makeUser(['username' => 'poll_guest_author']);
        $board = $this->makeBoard($this->makeCategory('Poll Guest'));
        $thread = $this->makeThread($board, $author, 'Guest poll', 'body');
        $this->actingAs($author);
        $this->assertRedirectContains($this->post('/t/' . $thread['thread_id'] . '/poll', [
            'question' => 'Where should the record live?',
            'mode' => 'single',
            'options' => "In the hall\nIn the archive",
        ]), '/t/' . $thread['thread_id']);

        $this->logoutClient();
        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $this->assertStatus(200, $page);
        $html = $page->body();

        self::assertStringContainsString('class="poll-read"', $html);
        self::assertStringContainsString('In the hall', $html);
        self::assertStringContainsString('In the archive', $html);
        self::assertStringContainsString('Log in to vote', $html);
        $next = rawurlencode('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        self::assertStringContainsString('href="/login?next=' . $next . '">Log in to vote</a>', $html);
        self::assertStringNotContainsString('poll-result', $html);
        self::assertStringNotContainsString('name="option_ids[]"', $html);
    }

    public function test_closing_a_poll_asks_before_it_submits(): void
    {
        $this->makeAdmin();
        $this->setFlags(['polls' => true]);
        $author = $this->makeUser(['username' => 'poll_confirm_author']);
        $board = $this->makeBoard($this->makeCategory('Poll Confirm'));
        $thread = $this->makeThread($board, $author, 'Confirm the close', 'body');
        $this->actingAs($author);
        $this->assertRedirectContains($this->post('/t/' . $thread['thread_id'] . '/poll', [
            'question' => 'Close this?',
            'mode' => 'single',
            'options' => "Yes\nNo",
        ]), '/t/' . $thread['thread_id']);
        $pollId = (int) $this->db->fetchValue('SELECT id FROM polls WHERE thread_id = ?', [$thread['thread_id']]);

        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $html = $page->body();
        self::assertMatchesRegularExpression('~<summary class="linkbtn">Close poll<svg[^>]*topic-tools-chevron.*?</svg>\s*</summary>~s', $html);
        self::assertStringContainsString('The poll stays closed.', $html);
        self::assertStringContainsString('>Close the poll</button>', $html);
        self::assertDoesNotMatchRegularExpression(
            '/<form method="post" action="\/polls\/' . $pollId . '\/close">.*<button class="linkbtn" type="submit">Close poll<\/button>/s',
            $html,
        );

        $this->assertRedirectContains($this->post('/polls/' . $pollId . '/close'), '/t/' . $thread['thread_id']);
        self::assertSame('closed', (string) $this->db->fetchValue('SELECT status FROM polls WHERE id = ?', [$pollId]));
    }

    public function test_poll_errors_keep_the_complete_ballot_and_corrected_poll_is_created_once(): void
    {
        $owner = $this->makeAdmin();
        $thread = $this->makeThread($this->makeBoard($this->makeCategory()), $owner);
        $this->actingAs($owner);
        $id = (int) $thread['thread_id'];
        $path = "/t/$id/poll";
        $limit = str_repeat('é', 255);
        $question = 'Which <idea> & why?';
        $input = ['closes_in' => '3d', 'mode' => 'multiple', 'question' => $question];
        foreach ([
            ["Only one", 'Enter 2 to 10'],
            [implode("\n", range(1, 11)), 'Enter 2 to 10'],
            ["One\n Two  \nOne", 'more than once'],
            ["One\n   \nTwo", 'blank'],
            ["One\n\u{00A0}\u{3000}\nTwo", 'blank'],
            ["One\n\u{00A0}One\u{00A0}", 'more than once'],
            ["One\n" . $limit . 'x', '255 characters'],
        ] as [$raw, $message]) {
            $response = $this->post($path, $input + ['options' => $raw]);
            $this->assertStatus(422, $response);
            foreach (['data-topic-tools-error="management"', 'data-topic-tools-section="management" open',
                'class="poll-builder" open', 'Which &lt;idea&gt; &amp; why?', 'value="multiple" selected',
                'value="3d" selected', $message, $raw . '</textarea>', 'aria-invalid="true"', 'autofocus'] as $text) {
                $this->assertSeeText($response, $text);
            }
            self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM polls WHERE thread_id = ?', [$id]));
        }
        foreach (['question' => $limit . 'x', 'mode' => 'unknown', 'closes_in' => '8d'] as $key => $invalid) {
            $response = $this->post($path, [$key => $invalid, 'options' => "Yes\nNo"] + $input);
            $this->assertStatus(422, $response);
            $this->assertSeeText($response, 'id="poll-error-' . $key . '"');
        }
        $options = [$limit, ...range(1, 9)];
        $valid = ['question' => $limit, 'options' => implode("\n", $options)] + $input;
        $this->assertRedirect($this->post($path, $valid));
        $again = $this->post($path, ['question' => 'Preserve my draft'] + $valid);
        $this->assertStatus(422, $again);
        $this->assertSeeText($again, 'already has a poll');
        $this->assertSeeText($again, 'Preserve my draft');
        self::assertSame(1, (int) $this->db->fetchValue('SELECT COUNT(*) FROM polls WHERE thread_id = ?', [$id]));
        $rows = $this->db->fetchAll(
            'SELECT o.body FROM poll_options o JOIN polls p ON p.id = o.poll_id WHERE p.thread_id = ? ORDER BY o.position',
            [$id],
        );
        self::assertSame(array_map('strval', $options), array_column($rows, 'body'));
    }
}
