<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\BoardModeratorRepository;
use App\Service\RepairService;
use App\Service\ReputationLedgerService;
use Tests\Support\TestCase;

final class AppTopicToolsIntegrityTest extends TestCase
{
    private array $admin;
    private array $owner;
    private array $board;
    private int $id;
    private string $url;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = $this->makeAdmin();
        $this->owner = $this->makeUser();
        $this->board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($this->board, $this->owner, 'Moderation controls');
        $this->id = (int) $thread['thread_id'];
        $this->url = '/t/' . $this->id . '-' . $thread['slug'];
        $this->actingAs($this->admin);
    }

    private function reply(array $member): int
    {
        return $this->posting()->reply($this->userEntity($member), $this->id, ['body' => 'A useful answer.']);
    }

    public function test_two_moderators_request_the_same_state_with_only_one_audit_entry(): void
    {
        $mod = $this->makeUser();
        (new BoardModeratorRepository($this->db))->assign((int) $this->board['id'], (int) $mod['id']);
        foreach (['pin' => 'pinned', 'lock' => 'locked'] as $action => $field) {
            $url = "/mod/t/{$this->id}/$action";
            foreach (['1', '0'] as $desired) {
                $this->assertSeeText($this->get($this->url), "name=\"$field\" value=\"$desired\"");
                foreach ([$this->admin, $mod] as $user) {
                    $this->actingAs($user);
                    $this->assertRedirect($this->post($url, [$field => $desired]));
                    self::assertSame((int) $desired, (int) $this->threads()->find($this->id)['is_' . $field]);
                }
                self::assertSame(1, (int) $this->db->fetchValue(
                    'SELECT COUNT(*) FROM moderation_log WHERE action = ? AND target_id = ?',
                    [$desired === '1' ? $action : 'un' . $action, $this->id],
                ));
            }
        }
    }

    public function test_old_or_malformed_switch_forms_do_not_flip_state(): void
    {
        foreach (['pin' => 'pinned', 'lock' => 'locked'] as $action => $field) {
            foreach ([[], [$field => '2'], [$field => ['1']]] as $input) {
                $response = $this->post("/mod/t/{$this->id}/$action", $input);
                $this->assertStatus(422, $response);
                $this->assertSeeText($response, 'Refresh the topic');
                self::assertSame(0, (int) $this->threads()->find($this->id)['is_' . $field]);
            }
        }
        $this->actingAs($this->owner);
        $this->assertStatus(403, $this->post("/mod/t/{$this->id}/pin"));
    }

    public function test_archive_preserves_personal_tools_but_blocks_shared_changes_and_poll_actions(): void
    {
        $another = $this->makeThread($this->board, $this->owner, 'Another topic');
        $input = ['question' => 'When?', 'options' => "Today\nTomorrow"];
        $this->actingAs($this->owner);
        $this->assertRedirect($this->post("/t/{$this->id}/poll", $input));
        $poll = (int) $this->db->fetchValue('SELECT id FROM polls WHERE thread_id = ?', [$this->id]);
        $option = (int) $this->db->fetchValue('SELECT id FROM poll_options WHERE poll_id = ? LIMIT 1', [$poll]);
        $voter = $this->makeUser();
        $this->actingAs($voter);
        $this->assertRedirect($this->post("/polls/$poll/vote", ['option_ids' => [$option]]));
        $this->boards()->setArchived((int) $this->board['id'], true);
        $this->assertSeeText($this->get($this->url), '1 vote');
        foreach ([$this->owner, $this->admin] as $actor) {
            $this->actingAs($actor);
            $this->assertStatus(403, $this->post('/t/' . $another['thread_id'] . '/poll', $input));
            $this->assertStatus(403, $this->post("/polls/$poll/vote", ['option_ids' => [$option]]));
            $this->assertStatus(403, $this->post("/polls/$poll/close"));
            $page = $this->get($this->url);
            $this->assertSeeText($page, 'This board is archived. You can still read this topic.');
            foreach (['/subscribe"', '/snooze"', '/star"'] as $personal) {
                $this->assertSeeText($page, $personal);
            }
            foreach (['/vote"', '/close"', '/pin"', '/lock"', '/status"', '/assign"', '/move"', '/split"', '/merge"',
                'Log in to vote', 'poll-results', 'data-thread-restructure-open', 'Accept answer', 'Change accepted answer'] as $hidden) {
                $this->assertDontSeeText($page, $hidden);
            }
        }
        self::assertSame('open', $this->db->fetchValue('SELECT status FROM polls WHERE id = ?', [$poll]));
        self::assertSame(1, (int) $this->db->fetchValue('SELECT COUNT(*) FROM poll_votes WHERE poll_id = ?', [$poll]));
        $this->boards()->setArchived((int) $this->board['id'], false);
        $this->assertSeeText($this->get($this->url), "/polls/$poll/vote");
        $this->assertRedirect($this->post("/polls/$poll/close"));
    }

    public function test_archiving_either_board_rejects_restructuring_without_moving_posts(): void
    {
        $dest = $this->makeBoard($this->makeCategory('Other'));
        $target = $this->makeThread($dest, $this->owner);
        $reply = $this->reply($this->owner);
        $this->boards()->setArchived((int) $this->board['id'], true);
        $this->assertStatus(403, $this->post("/mod/t/{$this->id}/split", ['title' => 'New', 'post_ids' => [$reply]]));
        $this->assertStatus(403, $this->post("/mod/t/{$this->id}/merge", ['target_thread_id' => $target['thread_id']]));
        $this->boards()->setArchived((int) $this->board['id'], false);
        $this->boards()->setArchived((int) $dest['id'], true);
        $this->assertStatus(403, $this->post("/mod/t/{$this->id}/merge", ['target_thread_id' => $target['thread_id']]));
        self::assertSame($this->id, (int) $this->posts()->find($reply)['thread_id']);
        self::assertNull($this->threads()->redirectTarget($this->id));
        self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM thread_operations WHERE source_thread_id = ?', [$this->id]));
    }

    public function test_archived_poll_keeps_results_hidden_until_expiry_even_for_guests(): void
    {
        $this->assertRedirect($this->post("/t/{$this->id}/poll", [
            'question' => 'Where?', 'options' => "Here\nThere", 'closes_in' => '1d',
        ]));
        $this->logoutClient();
        $this->assertSeeText($this->get($this->url), 'Log in to vote');
        $this->boards()->setArchived((int) $this->board['id'], true);
        $page = $this->get($this->url);
        $this->assertSeeText($page, 'Results stay hidden');
        $this->assertDontSeeText($page, 'Log in to vote');
        $this->assertDontSeeText($page, 'poll-results');
        $this->db->run('UPDATE polls SET closes_at = UTC_TIMESTAMP() - INTERVAL 1 MINUTE WHERE thread_id = ?', [$this->id]);
        $page = $this->get($this->url);
        $this->assertSeeText($page, '· Closed');
        $this->assertSeeText($page, 'poll-results');
        $this->assertDontSeeText($page, 'Log in to vote');
    }

    public function test_suspended_moderator_cannot_use_a_saved_form_even_for_an_already_pinned_topic(): void
    {
        $reply = $this->reply($this->owner);
        $other = $this->makeThread($this->board, $this->owner, 'Another topic');
        $mod = $this->makeUser();
        (new BoardModeratorRepository($this->db))->assign((int) $this->board['id'], (int) $mod['id']);
        $this->assertRedirect($this->post("/mod/t/{$this->id}/pin", ['pinned' => '1']));
        $this->users()->setStatus((int) $mod['id'], 'suspended', gmdate('Y-m-d H:i:s', time() + 3600));
        $this->actingAs($mod);
        $page = $this->get($this->url);
        $this->assertStatus(200, $page);
        foreach (['/pin"', '/lock"', '/split"', '/merge"', '/poll"', 'Accept answer', 'Change accepted answer'] as $hidden) {
            $this->assertDontSeeText($page, $hidden);
        }
        $this->assertStatus(403, $this->post("/mod/t/{$this->id}/pin", ['pinned' => '1']));
        $this->assertStatus(403, $this->post("/t/{$this->id}/poll", ['question' => 'When?', 'options' => "A\nB"]));
        $this->assertStatus(403, $this->post("/mod/t/{$this->id}/split", ['title' => 'New', 'post_ids' => [$reply]]));
        $this->assertStatus(403, $this->post("/mod/t/{$this->id}/merge", ['target_thread_id' => $other['thread_id']]));
    }

    public function test_split_rechecks_every_selection_and_rejects_an_old_answer_form_after_the_move(): void
    {
        $first = $this->reply($this->owner);
        $second = $this->reply($this->makeUser());
        $this->db->run('UPDATE posts SET is_pending = 1 WHERE id = ?', [$first]);
        $this->db->run('UPDATE posts SET is_deleted = 1 WHERE id = ?', [$second]);
        $page = $this->get($this->url);
        $this->assertSeeText($page, 'There are no eligible replies on this page.');
        $this->assertDontSeeText($page, 'name="post_ids[]"');
        $this->assertSeeText($page, 'disabled>Split replies out');
        $this->assertSeeText($page, 'Review merge');
        $this->assertStatus(404, $this->post("/posts/$first/accept"));
        $valid = $this->reply($this->owner);
        $url = "/mod/t/{$this->id}/split";
        foreach ([$first, $second, '0', "$valid-invalid", [$valid]] as $unavailable) {
            $failed = $this->post($url, ['title' => 'Keep me', 'post_ids' => [$valid, $unavailable]]);
            $this->assertStatus(422, $failed);
            $this->assertSeeText($failed, 'A selected reply is no longer available. Review your selection.');
            $this->assertSeeText($failed, 'value="Keep me"');
            $this->assertSeeText($failed, 'name="post_ids[]" value="' . $valid . '" checked');
        }
        $malformed = $this->post($url, ['title' => 'Keep me', 'post_ids' => "$valid, invalid"]);
        $this->assertStatus(422, $malformed);
        $this->assertSeeText($malformed, 'A selected reply is no longer available. Review your selection.');
        $failed = $this->post($url, ['title' => str_repeat('界', 161), 'post_ids' => [$valid]]);
        $this->assertStatus(422, $failed);
        $this->assertSeeText($failed, 'Use at most 160 characters');
        $other = $this->reply($this->makeUser());
        $this->assertRedirect($this->post($url, ['title' => str_repeat('界', 160), 'post_ids' => "$valid, $other"]));
        $post = $this->posts()->find($other);
        self::assertSame(0, (int) $post['is_op']);
        self::assertNotSame($this->id, (int) $post['thread_id']);
        $this->assertStatus(404, $this->post("/posts/$other/accept", ['thread_id' => $this->id]));
        self::assertNull($this->threads()->find((int) $post['thread_id'])['accepted_answer_post_id']);
    }

    public function test_assignment_and_status_validation_reopen_the_right_section_with_context(): void
    {
        $this->db->run("UPDATE boards SET assignment_mode = 'staff' WHERE id = ?", [$this->board['id']]);
        $input = ['discussion_return' => '/discussions?order=active'];
        $status = $this->post("/t/{$this->id}/status", $input + ['status' => 'unknown', 'reason' => 'Keep this reason']);
        $this->assertStatus(422, $status);
        $this->assertSeeText($status, 'data-topic-tools-section="standing" open');
        $this->assertSeeText($status, 'value="Keep this reason"');
        $this->assertSeeText($status, 'aria-describedby="topic-status-error"');
        $this->assertSeeText($status, '<span class="sr-only">Back to </span>Discussions</span></a>');
        $assign = $this->post("/t/{$this->id}/assign", $input + ['assignee' => '@unknownmember']);
        $this->assertStatus(422, $assign);
        $this->assertSeeText($assign, 'data-topic-tools-section="management" open');
        $this->assertSeeText($assign, 'value="@unknownmember"');
        $this->assertSeeText($assign, 'aria-describedby="assignment-error"');
        $this->assertSeeText($assign, '<span class="sr-only">Back to </span>Discussions</span></a>');
        $this->assertDontSeeText($assign, ' data-thread-watch open');
    }

    public function test_self_answers_never_earn_points_or_replace_staff_status_and_archive_keeps_history(): void
    {
        $reply = $this->reply($this->owner);
        foreach (['decision_made', 'archived'] as $status) {
            $this->actingAs($this->admin);
            $this->assertRedirect($this->post("/t/{$this->id}/status", ['status' => $status, 'reason' => 'Staff decision']));
            $this->actingAs($this->owner);
            $this->assertRedirect($this->post("/posts/$reply/accept", ['thread_id' => $this->id]));
            self::assertSame($status, $this->threads()->find($this->id)['status']);
            $this->assertRedirect($this->post("/t/{$this->id}/unaccept"));
            self::assertSame($status, $this->threads()->find($this->id)['status']);
        }
        self::assertSame(0, (int) $this->db->fetchValue(
            "SELECT COUNT(*) FROM reputation_events WHERE logical_key = ?", ['accepted_answer:' . $this->id],
        ));
        $this->boards()->setArchived((int) $this->board['id'], true);
        $page = $this->get($this->url);
        $this->assertSeeText($page, 'Staff decision');
        $this->assertDontSeeText($page, '/status"');
        $this->assertStatus(403, $this->post("/posts/$reply/accept"));
    }

    public function test_split_and_merge_require_explicitly_clearing_a_protected_answer_first(): void
    {
        $author = $this->makeUser();
        $reply = $this->reply($author);
        $target = $this->makeThread($this->board, $this->owner, 'Target');
        $this->assertRedirect($this->post("/posts/$reply/accept"));
        $split = ['title' => 'Follow up', 'post_ids' => [$reply]];
        $page = $this->get($this->url);
        $this->assertSeeText($page, 'data-thread-answer-tools');
        $this->assertDontSeeText($page, 'name="post_ids[]" value="' . $reply . '"');
        $this->assertDontSeeText($page, 'name="target_thread_id"');
        foreach (['split' => $split, 'merge' => ['target_thread_id' => $target['thread_id']]] as $action => $input) {
            $result = $this->post("/mod/t/{$this->id}/$action", $input);
            $this->assertStatus(422, $result);
            $this->assertSeeText($result, 'Clear the accepted answer');
            $this->assertSeeText($result, 'View answer');
            self::assertSame('solved', $this->threads()->find($this->id)['status']);
            self::assertSame(5, (int) $this->users()->find((int) $author['id'])['reputation']);
        }
        $this->assertRedirect($this->post("/t/{$this->id}/unaccept"));
        $this->assertRedirect($this->post("/t/{$this->id}/unaccept"));
        $this->assertRedirect($this->post("/mod/t/{$this->id}/split", $split));
        self::assertSame('open', $this->threads()->find($this->id)['status']);
        self::assertSame(0, (int) $this->users()->find((int) $author['id'])['reputation']);
        (new ReputationLedgerService($this->db, $this->users()))->rebuildFromCanonical();
        self::assertSame(0, (int) $this->users()->find((int) $author['id'])['reputation']);
    }

    public function test_clearing_an_old_cross_topic_answer_only_reverses_its_original_bonus(): void
    {
        $author = $this->makeUser();
        $reply = $this->reply($author);
        $this->assertRedirect($this->post("/posts/$reply/accept"));
        $target = $this->makeThread($this->board, $this->owner, 'Target');
        $other = $this->posting()->reply($this->userEntity($author), $target['thread_id'], ['body' => 'Second answer.']);
        $this->assertRedirect($this->post("/posts/$other/accept"));
        $this->assertRedirect($this->post("/t/{$this->id}/status", ['status' => 'decision_made']));
        $this->db->run('UPDATE posts SET thread_id = ? WHERE id = ?', [$target['thread_id'], $reply]);
        $this->assertRedirect($this->post("/t/{$this->id}/unaccept"));
        $this->assertRedirect($this->post("/t/{$this->id}/unaccept"));
        self::assertSame('decision_made', $this->threads()->find($this->id)['status']);
        self::assertSame(5, (int) $this->users()->find((int) $author['id'])['reputation']);
        self::assertSame($other, (int) $this->db->fetchValue(
            "SELECT source_id FROM reputation_events WHERE source_type = 'accepted_answer' AND user_id = ? AND reversed_at IS NULL",
            [$author['id']],
        ));
    }

    public function test_clearing_an_answer_leaves_mismatched_ledger_rows_for_operator_review(): void
    {
        $author = $this->makeUser();
        $other = $this->makeUser();
        $answer = $this->reply($author);
        $different = $this->reply($author);
        $ledger = new ReputationLedgerService($this->db, $this->users());
        $key = 'accepted_answer:' . $this->id;
        foreach ([[$author, $different], [$other, $answer]] as [$recipient, $source]) {
            $userId = (int) $recipient['id'];
            $this->threads()->setAcceptedAnswer($this->id, $answer);
            $ledger->apply($userId, (int) $this->board['id'], 'accepted_answer', $source, $key, 5);
            $this->assertRedirect($this->post("/t/{$this->id}/unaccept"));
            self::assertSame(5, (int) $this->users()->find($userId)['reputation']);
            self::assertSame([$key], array_column($ledger->auditAcceptedAnswers()['unmatched_awards'], 'logical_key'));
            self::assertSame(1, $ledger->rebuildFromCanonical()['reversed_accepted_answers']);
            self::assertSame(0, (int) $this->users()->find($userId)['reputation']);
            self::assertSame(0, $ledger->rebuildFromCanonical()['reversed_accepted_answers']);
        }
    }

    public function test_audit_detects_cross_topic_answers_and_the_rebuild_does_not_restore_their_bonus(): void
    {
        $author = $this->makeUser();
        $reply = $this->reply($author);
        $this->assertRedirect($this->post("/posts/$reply/accept"));
        $target = $this->makeThread($this->board, $this->owner, 'Target');
        $this->db->run('UPDATE posts SET thread_id = ? WHERE id = ?', [$target['thread_id'], $reply]);
        $ledger = new ReputationLedgerService($this->db, $this->users());
        $this->db->run("UPDATE threads SET status = 'open' WHERE id = ?", [$this->id]);
        (new RepairService($this->db))->repairThreadStatuses();
        self::assertSame('open', $this->threads()->find($this->id)['status']);
        self::assertSame(0, $this->users()->solvedAnswerCount((int) $author['id']));
        $report = $ledger->auditAcceptedAnswers();
        self::assertSame($this->id, (int) $report['invalid_answers'][0]['thread_id']);
        self::assertSame($reply, (int) $report['unmatched_awards'][0]['source_id']);
        self::assertSame(5, (int) $this->users()->find((int) $author['id'])['reputation']);
        $ledger->rebuildFromCanonical();
        $ledger->rebuildFromCanonical();
        self::assertSame(0, (int) $this->users()->find((int) $author['id'])['reputation']);
        self::assertSame([], $ledger->auditAcceptedAnswers()['unmatched_awards']);
        self::assertSame($reply, (int) $this->threads()->find($this->id)['accepted_answer_post_id']);
    }
}
