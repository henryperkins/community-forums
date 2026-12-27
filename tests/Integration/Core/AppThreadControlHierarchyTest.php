<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\SubscriptionRepository;
use DOMDocument;
use DOMElement;
use DOMNode;
use DOMXPath;
use Tests\Support\TestCase;

/**
 * Thread view Stage 2 (member audit of 9 December 2026, U1–U3 and U11–U14):
 * each control has one home, a changed answer is asked for by name, and the
 * feedback for an action stands beside the control that caused it.
 */
final class AppThreadControlHierarchyTest extends TestCase
{
    /** The refusal an Undo gets once it no longer means what it said. */
    private const UNDO_GONE = 'Nothing changed. Undo works for ten minutes, and only until the answer changes again.';
    /** What a post shows beside its ⋯ menu when it is pointed at (ADR 0078). */
    private const QUICK = './div[@class="post-toolbar-quick"]';

    /** @var array<string,mixed> */
    private array $op;
    /** @var array<string,mixed> */
    private array $first;
    /** @var array<string,mixed> */
    private array $second;
    /** @var array<string,mixed> */
    private array $board;
    private int $threadId;
    private string $topic;
    private int $opPost;
    private int $answerA;
    private int $answerB;

    protected function setUp(): void
    {
        parent::setUp();
        $this->makeAdmin(['username' => 'hierarchy_admin']);
        $this->op = $this->makeUser(['username' => 'hierarchy_op']);
        $this->first = $this->makeUser(['username' => 'hierarchy_first', 'display_name' => 'Glorfindel']);
        $this->second = $this->makeUser(['username' => 'hierarchy_second', 'display_name' => 'Arwen']);
        $this->board = $this->makeBoard($this->makeCategory('Hierarchy'), ['slug' => 'hierarchy']);
        $thread = $this->makeThread($this->board, $this->op, 'Where should ratified decisions live?', 'The opening question.');
        $this->threadId = (int) $thread['thread_id'];
        $this->topic = '/t/' . $this->threadId . '-' . $thread['slug'];
        $this->opPost = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$this->threadId]);
        $this->answerA = $this->posting()->reply($this->userEntity($this->first), $this->threadId, ['body' => 'Keep them in the ledger.']);
        $this->answerB = $this->posting()->reply($this->userEntity($this->second), $this->threadId, ['body' => 'Keep them in the archive.']);
    }

    private function acceptedAnswer(): ?int
    {
        $id = $this->threads()->find($this->threadId)['accepted_answer_post_id'];
        return $id === null ? null : (int) $id;
    }

    private function reputation(array $user): int
    {
        return (int) $this->users()->find((int) $user['id'])['reputation'];
    }

    /** The id of the topic's newest solved or unsolved audit row: what an Undo names. */
    private function latestSolvedChange(): int
    {
        return (int) $this->db->fetchValue(
            "SELECT MAX(id) FROM moderation_log WHERE target_type = 'thread' AND target_id = ?
               AND action IN ('thread.solved', 'thread.unsolved')",
            [$this->threadId],
        );
    }

    /** The scoped accept feedback beside one post, or '' when it is not rendered there. */
    private function acceptFeedback(string $html, int $postId): string
    {
        $pattern = '~<div class="flash[^"]*" role="(?:status|alert)" id="post-accept-feedback-' . $postId . '"[^>]*>.*?</div>~s';
        return preg_match($pattern, $html, $match) === 1 ? $match[0] : '';
    }

    // ---- U3: accept once, change on purpose, undo ---------------------------

    public function test_first_accept_lands_beside_the_answer_and_offers_undo(): void
    {
        $this->actingAs($this->op);
        $this->get($this->topic);

        $response = $this->post('/posts/' . $this->answerA . '/accept', ['thread_id' => (string) $this->threadId]);

        $this->assertRedirect($response, $this->topic . '#post-accept-feedback-' . $this->answerA);
        self::assertSame($this->answerA, $this->acceptedAnswer());
        $feedback = $this->acceptFeedback($this->get($this->topic)->body(), $this->answerA);
        self::assertStringContainsString('role="status"', $feedback);
        self::assertStringContainsString('Marked as the answer.', $feedback);
        self::assertMatchesRegularExpression(
            '~<form method="post" action="/t/' . $this->threadId . '/unaccept" class="inline flash-action" data-submit-once>.*?name="return_post" value="' . $this->answerA . '".*?name="undo_of" value="' . $this->latestSolvedChange() . '".*?<button class="linkbtn" type="submit">Undo</button></form>~s',
            $feedback,
            'Undo for a first accept clears it, names the change it undoes and comes back to this reply',
        );
    }

    public function test_accepting_another_reply_without_replace_changes_nothing(): void
    {
        $this->actingAs($this->op);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/accept');
        $this->get($this->topic);

        // A page loaded before the first accept still carries the one-click form.
        $response = $this->post('/posts/' . $this->answerB . '/accept', ['thread_id' => (string) $this->threadId]);

        $this->assertRedirect($response, $this->topic . '#post-accept-feedback-' . $this->answerB);
        self::assertSame($this->answerA, $this->acceptedAnswer(), 'the accepted answer is untouched');
        self::assertSame(5, $this->reputation($this->first), 'the first answerer keeps the bonus');
        self::assertSame(0, $this->reputation($this->second));
        $feedback = $this->acceptFeedback($this->get($this->topic)->body(), $this->answerB);
        self::assertStringContainsString('role="alert"', $feedback);
        self::assertStringContainsString('Nothing changed. This topic already has an accepted answer.', $feedback);
        self::assertStringNotContainsString('flash-action', $feedback, 'a refusal has nothing to undo');
    }

    public function test_replace_changes_the_answer_and_offers_to_restore_the_previous_one(): void
    {
        $this->actingAs($this->op);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/accept');
        $this->get($this->topic);

        $response = $this->post('/posts/' . $this->answerB . '/accept', ['thread_id' => (string) $this->threadId, 'replace' => '1']);

        $this->assertRedirect($response, $this->topic . '#post-accept-feedback-' . $this->answerB);
        self::assertSame($this->answerB, $this->acceptedAnswer());
        self::assertSame(0, $this->reputation($this->first));
        self::assertSame(5, $this->reputation($this->second));
        $feedback = $this->acceptFeedback($this->get($this->topic)->body(), $this->answerB);
        self::assertStringContainsString('Accepted answer changed.', $feedback);
        self::assertMatchesRegularExpression(
            '~<form method="post" action="/posts/' . $this->answerA . '/accept" class="inline flash-action" data-submit-once>.*?name="replace" value="1".*?name="return_post" value="' . $this->answerB . '".*?name="undo_of" value="' . $this->latestSolvedChange() . '".*?>Undo</button></form>~s',
            $feedback,
            'Undo for a change restores the previous answer, names the change it undoes and comes back to this reply',
        );
    }

    public function test_undoing_a_first_accept_clears_it_beside_the_same_reply(): void
    {
        $this->actingAs($this->op);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/accept');
        $this->get($this->topic);

        $response = $this->post('/t/' . $this->threadId . '/unaccept', [
            'return_post' => (string) $this->answerA, 'undo_of' => (string) $this->latestSolvedChange(),
        ]);

        $this->assertRedirect($response, $this->topic . '#post-accept-feedback-' . $this->answerA);
        self::assertNull($this->acceptedAnswer());
        self::assertSame(0, $this->reputation($this->first));
        $feedback = $this->acceptFeedback($this->get($this->topic)->body(), $this->answerA);
        self::assertStringContainsString('Cleared the accepted answer.', $feedback);
        self::assertStringNotContainsString('flash-action', $feedback, 'one step of Undo, not a chain');
    }

    public function test_undoing_a_change_restores_the_previous_answer_beside_the_reply_acted_on(): void
    {
        $this->actingAs($this->op);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/accept');
        $this->post('/posts/' . $this->answerB . '/accept', ['replace' => '1']);
        $this->get($this->topic);

        $response = $this->post('/posts/' . $this->answerA . '/accept', [
            'replace' => '1', 'return_post' => (string) $this->answerB, 'undo_of' => (string) $this->latestSolvedChange(),
        ]);

        $this->assertRedirect($response, $this->topic . '#post-accept-feedback-' . $this->answerB);
        self::assertSame($this->answerA, $this->acceptedAnswer());
        self::assertSame(5, $this->reputation($this->first));
        self::assertSame(0, $this->reputation($this->second));
        $html = $this->get($this->topic)->body();
        $feedback = $this->acceptFeedback($html, $this->answerB);
        self::assertStringContainsString('Previous answer restored.', $feedback);
        self::assertStringNotContainsString('flash-action', $html, 'one step of Undo, not a chain');
    }

    public function test_a_return_post_from_another_topic_is_ignored(): void
    {
        $other = $this->makeThread($this->board, $this->first, 'Another topic', 'Elsewhere.');
        $foreign = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$other['thread_id']]);
        $this->actingAs($this->op);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/accept');

        $response = $this->post('/t/' . $this->threadId . '/unaccept', ['return_post' => (string) $foreign]);

        $this->assertRedirect($response, $this->topic);
        self::assertNull($this->acceptedAnswer());
    }

    public function test_undo_is_not_offered_for_another_members_accept(): void
    {
        $admin = $this->users()->findByUsername('hierarchy_admin');
        $this->actingAs($admin);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/accept');

        // The topic author opens the page with a flash cookie that names the slot.
        $this->actingAs($this->op);
        $this->cookies['rb_flash'] = json_encode([
            'message' => 'Marked as the answer.',
            'target' => 'post-accept-feedback-' . $this->answerA,
            'error' => false,
        ], JSON_THROW_ON_ERROR);
        $feedback = $this->acceptFeedback($this->get($this->topic)->body(), $this->answerA);

        self::assertStringContainsString('Marked as the answer.', $feedback);
        self::assertStringNotContainsString('flash-action', $feedback);
    }

    public function test_undo_is_not_offered_once_the_accept_is_older_than_ten_minutes(): void
    {
        $this->actingAs($this->op);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/accept');
        $this->db->run(
            "UPDATE moderation_log SET created_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 11 MINUTE)
             WHERE target_type = 'thread' AND target_id = ? AND action = 'thread.solved'",
            [$this->threadId],
        );

        $feedback = $this->acceptFeedback($this->get($this->topic)->body(), $this->answerA);

        self::assertStringContainsString('Marked as the answer.', $feedback);
        self::assertStringNotContainsString('flash-action', $feedback);
    }

    public function test_an_undo_after_someone_else_changed_the_answer_changes_nothing(): void
    {
        $this->actingAs($this->op);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/accept');
        $undoOf = $this->latestSolvedChange();
        $admin = $this->users()->findByUsername('hierarchy_admin');
        $this->actingAs($admin);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerB . '/accept', ['replace' => '1']);

        // The author's tab still shows the Undo rendered after their accept.
        $this->actingAs($this->op);
        $this->get($this->topic);
        $response = $this->post('/t/' . $this->threadId . '/unaccept', [
            'return_post' => (string) $this->answerA, 'undo_of' => (string) $undoOf,
        ]);

        $this->assertRedirect($response, $this->topic . '#post-accept-feedback-' . $this->answerA);
        self::assertSame($this->answerB, $this->acceptedAnswer(), "the moderator's choice stands");
        self::assertSame(5, $this->reputation($this->second));
        $feedback = $this->acceptFeedback($this->get($this->topic)->body(), $this->answerA);
        self::assertStringContainsString('role="alert"', $feedback);
        self::assertStringContainsString(self::UNDO_GONE, $feedback);
    }

    public function test_an_undo_of_a_change_after_someone_else_cleared_the_answer_changes_nothing(): void
    {
        $this->actingAs($this->op);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/accept');
        $this->post('/posts/' . $this->answerB . '/accept', ['replace' => '1']);
        $undoOf = $this->latestSolvedChange();
        $admin = $this->users()->findByUsername('hierarchy_admin');
        $this->actingAs($admin);
        $this->get($this->topic);
        $this->post('/t/' . $this->threadId . '/unaccept');

        $this->actingAs($this->op);
        $this->get($this->topic);
        $response = $this->post('/posts/' . $this->answerA . '/accept', [
            'thread_id' => (string) $this->threadId, 'replace' => '1',
            'return_post' => (string) $this->answerB, 'undo_of' => (string) $undoOf,
        ]);

        $this->assertRedirect($response, $this->topic . '#post-accept-feedback-' . $this->answerB);
        self::assertNull($this->acceptedAnswer(), 'the cleared answer stays cleared');
        self::assertSame(0, $this->reputation($this->first));
        $feedback = $this->acceptFeedback($this->get($this->topic)->body(), $this->answerB);
        self::assertStringContainsString(self::UNDO_GONE, $feedback);
    }

    public function test_an_undo_older_than_ten_minutes_changes_nothing(): void
    {
        $this->actingAs($this->op);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/accept');
        $undoOf = $this->latestSolvedChange();
        $this->db->run(
            'UPDATE moderation_log SET created_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 11 MINUTE) WHERE id = ?',
            [$undoOf],
        );

        $this->post('/t/' . $this->threadId . '/unaccept', [
            'return_post' => (string) $this->answerA, 'undo_of' => (string) $undoOf,
        ]);

        self::assertSame($this->answerA, $this->acceptedAnswer());
        self::assertSame(5, $this->reputation($this->first));
        self::assertStringContainsString(self::UNDO_GONE, $this->acceptFeedback($this->get($this->topic)->body(), $this->answerA));
    }

    public function test_a_second_undo_changes_nothing(): void
    {
        $this->actingAs($this->op);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/accept');
        $this->post('/posts/' . $this->answerB . '/accept', ['replace' => '1']);
        $undo = [
            'thread_id' => (string) $this->threadId, 'replace' => '1',
            'return_post' => (string) $this->answerB, 'undo_of' => (string) $this->latestSolvedChange(),
        ];
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/accept', $undo);
        self::assertSame($this->answerA, $this->acceptedAnswer());

        // A double click sends the same Undo again.
        $this->post('/posts/' . $this->answerA . '/accept', $undo);

        self::assertSame($this->answerA, $this->acceptedAnswer());
        self::assertSame(5, $this->reputation($this->first));
        self::assertSame(0, $this->reputation($this->second));
        self::assertStringContainsString(self::UNDO_GONE, $this->acceptFeedback($this->get($this->topic)->body(), $this->answerB));
    }

    public function test_an_undo_that_names_another_reply_changes_nothing(): void
    {
        $third = $this->posting()->reply($this->userEntity($this->first), $this->threadId, ['body' => 'Or in the minutes.']);
        $this->actingAs($this->op);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/accept');
        $this->post('/posts/' . $this->answerB . '/accept', ['replace' => '1']);
        $this->get($this->topic);

        // The change replaced reply A; an Undo cannot be pointed at a third reply.
        $this->post('/posts/' . $third . '/accept', [
            'thread_id' => (string) $this->threadId, 'replace' => '1',
            'return_post' => (string) $this->answerB, 'undo_of' => (string) $this->latestSolvedChange(),
        ]);

        self::assertSame($this->answerB, $this->acceptedAnswer());
        self::assertStringContainsString(self::UNDO_GONE, $this->acceptFeedback($this->get($this->topic)->body(), $this->answerB));
    }

    public function test_accept_answer_is_labelled_and_offered_only_while_the_topic_has_no_answer(): void
    {
        $this->actingAs($this->op);
        $html = $this->get($this->topic)->body();

        foreach ([$this->answerA, $this->answerB] as $reply) {
            self::assertMatchesRegularExpression(
                '~<form method="post" action="/posts/' . $reply . '/accept" class="post-toolbar-accept" id="post-accept-' . $reply . '">.*?<button class="post-toolbar-button post-toolbar-labelled" type="submit"><svg.*?</svg>\s*<span>Accept answer</span></button>~s',
                $html,
                'the button names the action instead of showing a bare check',
            );
        }
        self::assertStringNotContainsString('action="/posts/' . $this->opPost . '/accept"', $html, 'the opening post is never a candidate');
        self::assertStringNotContainsString('Change accepted answer', $html);
        self::assertStringNotContainsString('aria-label="Accept as answer"', $html);
    }

    public function test_once_answered_other_replies_offer_a_confirmed_change_and_nothing_one_click(): void
    {
        $this->actingAs($this->op);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/accept');
        $html = $this->get($this->topic)->body();

        self::assertStringNotContainsString('post-toolbar-accept', $html, 'no one-click accept remains beside any post');
        self::assertStringNotContainsString('action="/posts/' . $this->answerA . '/accept"', $html, 'the accepted answer offers no accept control');
        self::assertSame(1, substr_count($html, 'action="/posts/' . $this->answerB . '/accept"'), 'the other reply has exactly one form, in its menu');
        self::assertMatchesRegularExpression(
            '~<details class="post-menu-confirm post-accept-change" data-post-confirm>\s*<summary><svg.*?</svg>\s*<span>Change accepted answer</span></summary>\s*'
            . '<div class="post-confirm-panel">\s*<p class="post-confirm-question"><strong>Make this the accepted answer\?</strong> It replaces the current one\.</p>\s*'
            . '<form method="post" action="/posts/' . $this->answerB . '/accept" class="post-confirm-actions" data-submit-once>.*?'
            . '<button class="btn btn-small" type="submit" name="replace" value="1">Change answer</button>\s*'
            . '<button class="btn btn-small btn-secondary" type="button" data-post-confirm-keep hidden>Keep current answer</button>~s',
            $html,
        );
    }

    public function test_a_member_who_cannot_accept_sees_neither_control(): void
    {
        $this->actingAs($this->second);
        $html = $this->get($this->topic)->body();

        self::assertStringNotContainsString('/accept"', $html);
        self::assertStringNotContainsString('Accept answer', $html);
    }

    // ---- U13: the report form names its post -------------------------------

    /** The report form for one post, or '' when that post offers none. */
    private function reportForm(string $html, int $postId): string
    {
        $pattern = '~<details class="post-native-disclosure" id="post-report-' . $postId . '">.*?</details>~s';
        return preg_match($pattern, $html, $match) === 1 ? $match[0] : '';
    }

    private function openReports(array $reporter, int $postId): int
    {
        return (int) $this->db->fetchValue(
            'SELECT COUNT(*) FROM reports WHERE reporter_id = ? AND post_id = ?',
            [(int) $reporter['id'], $postId],
        );
    }

    public function test_the_report_form_names_the_post_quotes_it_and_says_who_receives_it(): void
    {
        $this->actingAs($this->second);
        $html = $this->get($this->topic)->body();

        $reply = $this->reportForm($html, $this->answerA);
        self::assertStringContainsString(
            '<strong class="post-report-title" id="post-report-title-' . $this->answerA . '">Report Glorfindel’s reply</strong>',
            $reply,
        );
        self::assertStringContainsString('<blockquote class="post-report-excerpt">Keep them in the ledger.</blockquote>', $reply);
        self::assertStringContainsString(
            '<p class="post-report-audience" id="post-report-audience-' . $this->answerA . '">Your report goes to the people who moderate this board. It is never shown on the topic.</p>',
            $reply,
        );
        self::assertStringContainsString(
            '<form method="post" action="/posts/' . $this->answerA . '/report" class="composer" aria-labelledby="post-report-title-' . $this->answerA . '">',
            $reply,
            'the form is named by its title',
        );
        self::assertStringContainsString(
            '<button class="btn btn-small" type="submit" aria-describedby="post-report-audience-' . $this->answerA . '">Submit report</button>',
            $reply,
            'who receives it is heard at the moment of sending',
        );

        $opening = $this->reportForm($html, $this->opPost);
        self::assertStringContainsString('>Report hierarchy_op’s opening post</strong>', $opening);
        self::assertStringContainsString('<blockquote class="post-report-excerpt">The opening question.</blockquote>', $opening);
    }

    public function test_the_report_excerpt_is_the_posts_own_words_not_the_words_it_quotes(): void
    {
        $quoting = $this->posting()->reply($this->userEntity($this->first), $this->threadId, [
            'body' => "> Keep them in the archive.\n\nThe archive floods every spring.",
        ]);
        $this->actingAs($this->second);

        $form = $this->reportForm($this->get($this->topic)->body(), $quoting);

        self::assertStringContainsString('<blockquote class="post-report-excerpt">The archive floods every spring.</blockquote>', $form);
    }

    public function test_an_anonymous_post_is_reported_without_a_name(): void
    {
        $board = $this->makeBoard($this->makeCategory('Hierarchy masked'), ['slug' => 'hierarchy-masked', 'allow_anonymous' => 1]);
        $thread = $this->makeThread($board, $this->op, 'A masked exchange', 'Who keeps the keys?');
        $masked = $this->posting()->reply($this->userEntity($this->first), (int) $thread['thread_id'], [
            'body' => 'Nobody you know.',
            'is_anonymous' => 1,
        ]);
        $this->actingAs($this->second);

        $html = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug'])->body();
        $form = $this->reportForm($html, $masked);

        self::assertStringContainsString('>Report this reply</strong>', $form);
        self::assertStringContainsString('<blockquote class="post-report-excerpt">Nobody you know.</blockquote>', $form);
        self::assertStringNotContainsString('Glorfindel', $html, 'the masked author is named nowhere on the page');
    }

    public function test_after_reporting_the_menu_says_reported_and_the_form_is_gone(): void
    {
        $this->actingAs($this->second);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/report', ['reason_code' => 'spam']);

        $html = $this->get($this->topic)->body();

        self::assertSame('', $this->reportForm($html, $this->answerA));
        self::assertStringNotContainsString('action="/posts/' . $this->answerA . '/report"', $html);
        self::assertStringNotContainsString('data-post-disclosure-open="post-report-' . $this->answerA . '"', $html);
        self::assertSame(1, preg_match_all('~<p class="post-menu-note post-menu-reported"><svg.*?</svg>\s*<span>Reported</span></p>~s', $html), 'only the reported post says so');
        self::assertMatchesRegularExpression(
            '~id="p' . $this->answerA . '".*?<p class="post-menu-note post-menu-reported">.*?id="p' . $this->answerB . '"~s',
            $html,
            'the note stands in the reported post’s own menu',
        );
        self::assertNotSame('', $this->reportForm($html, $this->opPost), 'other posts can still be reported');

        // A page loaded before the report still carries the form: sending it again adds nothing.
        $this->post('/posts/' . $this->answerA . '/report', ['reason_code' => 'harassment']);
        self::assertSame(1, $this->openReports($this->second, $this->answerA));

        // The state is the reporter's alone.
        $this->actingAs($this->op);
        $asAuthor = $this->get($this->topic)->body();
        self::assertStringNotContainsString('post-menu-reported', $asAuthor);
        self::assertNotSame('', $this->reportForm($asAuthor, $this->answerA));
    }

    public function test_a_report_a_moderator_has_claimed_still_reads_as_reported(): void
    {
        $this->actingAs($this->second);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/report', ['reason_code' => 'spam']);
        $this->db->run("UPDATE reports SET status = 'triaged' WHERE post_id = ?", [$this->answerA]);

        $html = $this->get($this->topic)->body();

        self::assertStringContainsString('post-menu-reported', $html);
        self::assertSame('', $this->reportForm($html, $this->answerA));
    }

    public function test_a_handled_report_brings_the_form_back(): void
    {
        $this->actingAs($this->second);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/report', ['reason_code' => 'spam']);
        $this->db->run("UPDATE reports SET status = 'dismissed', resolved_at = UTC_TIMESTAMP() WHERE post_id = ?", [$this->answerA]);

        $html = $this->get($this->topic)->body();

        self::assertStringNotContainsString('post-menu-reported', $html);
        self::assertStringContainsString('>Report Glorfindel’s reply</strong>', $this->reportForm($html, $this->answerA));
    }

    // ---- U1: Star and Watch in the topic head --------------------------------

    private function dom(string $html): DOMXPath
    {
        $document = new DOMDocument();
        $previous = libxml_use_internal_errors(true);
        $document->loadHTML('<?xml encoding="UTF-8">' . $html);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);

        return new DOMXPath($document);
    }

    private static function text(?DOMNode $node): string
    {
        return $node === null ? '' : trim(preg_replace('/\s+/u', ' ', $node->textContent) ?? '');
    }

    private function one(DOMXPath $dom, string $query, ?DOMNode $context = null): DOMElement
    {
        $nodes = $dom->query($query, $context);
        self::assertNotFalse($nodes, $query);
        self::assertSame(1, $nodes->length, $query);
        $node = $nodes->item(0);
        self::assertInstanceOf(DOMElement::class, $node);

        return $node;
    }

    private function subscriptions(): SubscriptionRepository
    {
        return new SubscriptionRepository($this->db);
    }

    private function headReturn(): string
    {
        return $this->topic . '?page=1#topic-head-feedback-' . $this->threadId;
    }

    /** The message in the topic head's feedback slot, or '' when the slot is empty. */
    private function headFeedback(string $html): string
    {
        $slot = $this->dom($html)->query('//header[contains(@class, "thread-study-head")]/div[@id="topic-head-feedback-' . $this->threadId . '"]');

        return $slot !== false && $slot->length === 1 ? self::text($slot->item(0)) : '';
    }

    private function watchSummary(string $html): DOMElement
    {
        $dom = $this->dom($html);

        return $this->one($dom, '//details[@data-thread-watch]/summary');
    }

    public function test_the_topic_head_holds_star_watch_and_topic_tools_in_that_order(): void
    {
        $this->actingAs($this->second);

        $dom = $this->dom($this->get($this->topic)->body());

        $order = [];
        foreach ($dom->query('//div[contains(@class, "thread-facts-actions")]/*') ?: [] as $control) {
            self::assertInstanceOf(DOMElement::class, $control);
            $order[] = match (true) {
                str_contains($control->getAttribute('class'), 'star-form') => 'star',
                $control->hasAttribute('data-thread-watch') => 'watch',
                $control->hasAttribute('data-topic-tools-fallback') => 'tools link',
                $control->hasAttribute('data-topic-tools-open') => 'tools button',
                default => $control->nodeName,
            };
        }
        self::assertSame(['star', 'watch', 'tools link', 'tools button'], $order);
        foreach ($dom->query('//*[contains(@class, "topic-tools-open")]') ?: [] as $tools) {
            // One name at every width: a phone draws the mark (ADR 0077) and a
            // computer the mark and one short word (ADR 0078).
            self::assertSame('Topic tools', self::text($this->one($dom, './span[@class="topic-tools-label"]', $tools)));
            self::assertSame('Tools', self::text($this->one($dom, './span[@aria-hidden="true"]', $tools)));
            self::assertSame('Topic tools Tools', self::text($tools));
            self::assertSame(0, $dom->query('.//*[contains(@class, "topic-tools-watch")]', $tools)->length, 'the watch has its own control');
        }
    }

    public function test_watch_states_the_readers_setting_in_words_with_its_bell(): void
    {
        $this->actingAs($this->second);
        $cases = [
            'off' => ['icon-bell-off', 'Not watching', ''],
            'instant' => ['icon-bell', 'Watching', 'every reply'],
            'daily' => ['icon-bell', 'Watching', 'daily digest'],
        ];
        foreach ($cases as $frequency => [$icon, $state, $detail]) {
            $this->subscriptions()->set((int) $this->second['id'], 'thread', $this->threadId, true, false, $frequency);

            $html = $this->get($this->topic)->body();
            $dom = $this->dom($html);
            $summary = $this->one($dom, '//details[@data-thread-watch]/summary');

            self::assertStringContainsString($icon, $this->one($dom, './*[local-name()="svg"][1]', $summary)->getAttribute('class'), $frequency);
            self::assertSame($state, self::text($this->one($dom, './span[@class="thread-watch-state"]', $summary)), $frequency);
            $details = $dom->query('./span[@class="thread-watch-detail"]', $summary);
            self::assertSame($detail, $details->length === 1 ? self::text($details->item(0)) : '', $frequency);
            $pressed = $dom->query('//details[@data-thread-watch]//button[contains(@class, "watch-choice")][@aria-pressed="true"]');
            self::assertSame(1, $pressed->length, $frequency);
            self::assertSame(['off' => 'Off', 'instant' => 'Every reply', 'daily' => 'Daily digest'][$frequency], self::text($pressed->item(0)));
        }
    }

    public function test_the_drawer_no_longer_holds_star_or_watch(): void
    {
        $this->actingAs($this->second);

        $html = $this->get($this->topic)->body();
        $dom = $this->dom($html);

        self::assertSame(0, $dom->query('//*[contains(@class, "topic-tools-star")]')->length);
        self::assertSame(0, $dom->query('//aside[@data-topic-tools]//*[@data-topic-tools-section="watch"]')->length);
        self::assertSame(0, $dom->query('//aside[@data-topic-tools]//form[contains(@action, "/subscribe") or contains(@action, "/snooze") or contains(@action, "/star")]')->length);
        self::assertSame(3, $dom->query('//details[@data-thread-watch]//form[input[@name="intent"][@value="frequency"]]')->length);
        self::assertSame(0, $dom->query('//select[@name="frequency"]')->length, 'the frequency is chosen in one place');
        self::assertSame(1, $dom->query('//form[@id="topic-star-' . $this->threadId . '"]')->length);
    }

    public function test_each_frequency_choice_lands_beside_the_head_and_says_what_was_set(): void
    {
        $this->actingAs($this->second);
        // A first watch starts in-app only, so the digest message carries the
        // panel's caveat that the digest is sent by email.
        $messages = [
            'instant' => 'Watching this topic: every reply.',
            'daily' => 'Watching this topic: daily digest. The daily digest is sent by email, and Email is off for this topic.',
            'off' => 'Not watching this topic.',
        ];
        foreach ($messages as $frequency => $message) {
            $page = $this->get($this->topic)->body();
            self::assertSame(
                $this->headReturn(),
                $this->one($this->dom($page), '//details[@data-thread-watch]//form[input[@name="frequency"][@value="' . $frequency . '"]][input[@name="intent"]]/input[@name="return"]')->getAttribute('value'),
            );

            $response = $this->post('/t/' . $this->threadId . '/subscribe', [
                'intent' => 'frequency', 'frequency' => $frequency, 'return' => $this->headReturn(), 'page' => '1',
            ]);

            $this->assertRedirect($response, $this->headReturn());
            self::assertSame($message, $this->headFeedback($this->get($this->topic)->body()), $frequency);
        }
    }

    public function test_a_return_to_the_drawer_from_a_page_loaded_earlier_still_lands_on_the_head(): void
    {
        $this->actingAs($this->second);
        $this->get($this->topic);
        $legacy = $this->topic . '?page=1#topic-tools-' . $this->threadId;

        $watch = $this->post('/t/' . $this->threadId . '/subscribe', ['intent' => 'frequency', 'frequency' => 'instant', 'return' => $legacy]);
        $this->assertRedirect($watch, $this->headReturn());
        self::assertSame('Watching this topic: every reply.', $this->headFeedback($this->get($this->topic)->body()));

        $snooze = $this->post('/t/' . $this->threadId . '/snooze', ['until' => 'tomorrow', 'return' => $legacy]);
        $this->assertRedirect($snooze, $this->headReturn());
        self::assertSame('Topic snoozed until tomorrow.', $this->headFeedback($this->get($this->topic)->body()));
    }

    public function test_a_rejected_watch_reopens_the_panel_with_the_channel_editor_and_the_attempted_choice(): void
    {
        $this->subscriptions()->set((int) $this->second['id'], 'thread', $this->threadId, false, false, 'off');
        $this->actingAs($this->second);
        $this->get($this->topic);

        $rejected = $this->post('/t/' . $this->threadId . '/subscribe', [
            'intent' => 'frequency', 'frequency' => 'daily', 'return' => $this->headReturn(), 'page' => '1',
        ]);

        $this->assertStatus(422, $rejected);
        $dom = $this->dom($rejected->body());
        $watch = $this->one($dom, '//details[@data-thread-watch][@open]');
        $error = $this->one($dom, './/p[@id="watch-error-channels"][@role="alert"][@data-thread-feedback][@autofocus]', $watch);
        self::assertSame('Choose at least one delivery channel to turn on this watch.', self::text($error));
        $editor = $this->one($dom, './/details[contains(@class, "thread-watch-channels")][@open]', $watch);
        self::assertSame('daily', $this->one($dom, './/input[@type="hidden"][@name="frequency"]', $editor)->getAttribute('value'), 'the editor carries the choice that was refused');
        self::assertSame(0, $dom->query('.//input[@type="checkbox"][@checked]', $editor)->length);
        self::assertSame('watch-error-channels', $this->one($dom, './/input[@name="in_app"]', $editor)->getAttribute('aria-describedby'));
        self::assertSame(0, $dom->query('//aside[@data-topic-tools][@data-topic-tools-error]')->length, 'the drawer is not the place the error lives');
        self::assertSame('off', $this->subscriptions()->get((int) $this->second['id'], 'thread', $this->threadId)['frequency']);

        $saved = $this->post('/t/' . $this->threadId . '/subscribe', [
            'frequency' => 'daily', 'in_app' => '1', 'return' => $this->headReturn(), 'page' => '1',
        ]);

        $this->assertRedirect($saved, $this->headReturn());
        self::assertSame(
            'Watching this topic: daily digest. The daily digest is sent by email, and Email is off for this topic.',
            $this->headFeedback($this->get($this->topic)->body()),
            'in-app only, so the digest caveat comes with the message',
        );
        self::assertSame('daily', $this->subscriptions()->get((int) $this->second['id'], 'thread', $this->threadId)['frequency']);
    }

    public function test_saving_channels_says_what_the_watch_now_is(): void
    {
        $memberId = (int) $this->second['id'];
        $this->subscriptions()->set($memberId, 'thread', $this->threadId, true, false, 'instant');
        $this->actingAs($this->second);
        $this->get($this->topic);
        $path = '/t/' . $this->threadId . '/subscribe';

        $this->assertRedirect($this->post($path, ['frequency' => 'instant', 'in_app' => '1', 'email' => '1', 'return' => $this->headReturn()]), $this->headReturn());
        self::assertSame('Delivery channels saved.', $this->headFeedback($this->get($this->topic)->body()));
        self::assertSame(1, (int) $this->subscriptions()->get($memberId, 'thread', $this->threadId)['email_enabled']);

        $this->assertRedirect($this->post($path, ['frequency' => 'instant', 'return' => $this->headReturn()]), $this->headReturn());
        self::assertSame('Both channels are off, so you’re not watching this topic.', $this->headFeedback($this->get($this->topic)->body()));
        self::assertSame('off', $this->subscriptions()->get($memberId, 'thread', $this->threadId)['frequency']);

        $this->assertRedirect($this->post($path, ['frequency' => 'off', 'in_app' => '1', 'return' => $this->headReturn()]), $this->headReturn());
        self::assertSame('Delivery channels saved.', $this->headFeedback($this->get($this->topic)->body()), 'channels can be set without turning the watch on');
        self::assertSame('off', $this->subscriptions()->get($memberId, 'thread', $this->threadId)['frequency']);
    }

    public function test_daily_digest_without_email_says_the_digest_is_sent_by_email(): void
    {
        $memberId = (int) $this->second['id'];
        $this->actingAs($this->second);
        $caveat = 'The daily digest is sent by email, and Email is off for this topic.';

        $this->subscriptions()->set($memberId, 'thread', $this->threadId, true, false, 'daily');
        $notes = self::text($this->one($this->dom($this->get($this->topic)->body()), '//details[@data-thread-watch]//p[contains(@class, "thread-watch-note")]'));
        self::assertStringContainsString('In-app on · Email off', $notes);
        self::assertStringContainsString($caveat, $notes);

        foreach ([['daily', true], ['instant', false]] as [$frequency, $email]) {
            $this->subscriptions()->set($memberId, 'thread', $this->threadId, true, $email, $frequency);
            self::assertStringNotContainsString('The daily digest is sent by email', $this->get($this->topic)->body(), $frequency);
        }
    }

    public function test_choosing_daily_digest_with_email_off_says_so_in_the_confirmation(): void
    {
        $memberId = (int) $this->second['id'];
        $this->actingAs($this->second);
        $caveat = 'The daily digest is sent by email, and Email is off for this topic.';
        $this->subscriptions()->set($memberId, 'thread', $this->threadId, true, false, 'instant');
        $this->get($this->topic);

        $this->post('/t/' . $this->threadId . '/subscribe', [
            'intent' => 'frequency', 'frequency' => 'daily', 'return' => $this->headReturn(), 'page' => '1',
        ]);

        self::assertSame('Watching this topic: daily digest. ' . $caveat, $this->headFeedback($this->get($this->topic)->body()));

        // With Email on the digest is what was asked for, and the message stays short.
        $this->subscriptions()->set($memberId, 'thread', $this->threadId, true, true, 'instant');
        $this->post('/t/' . $this->threadId . '/subscribe', [
            'intent' => 'frequency', 'frequency' => 'daily', 'return' => $this->headReturn(), 'page' => '1',
        ]);
        self::assertSame('Watching this topic: daily digest.', $this->headFeedback($this->get($this->topic)->body()));
    }

    public function test_a_read_only_account_sees_its_watch_and_can_only_turn_a_topic_watch_off(): void
    {
        $member = $this->makeUser(['username' => 'hierarchy_readonly', 'status' => 'suspended', 'suspended_until' => '2099-01-01 00:00:00']);
        $memberId = (int) $member['id'];
        $this->subscriptions()->set($memberId, 'thread', $this->threadId, true, false, 'daily');
        $this->actingAs($member);

        $dom = $this->dom($this->get($this->topic)->body());

        $summary = $this->one($dom, '//details[@data-thread-watch]/summary');
        self::assertSame('Watching', self::text($this->one($dom, './span[@class="thread-watch-state"]', $summary)));
        $enabled = [];
        foreach ($dom->query('//details[@data-thread-watch]//button[contains(@class, "watch-choice")]') ?: [] as $choice) {
            self::assertInstanceOf(DOMElement::class, $choice);
            $enabled[self::text($choice)] = !$choice->hasAttribute('disabled');
        }
        self::assertSame(['Every reply' => false, 'Daily digest' => false, 'Off' => true], $enabled);
        self::assertSame(0, $dom->query('//div[contains(@class, "thread-facts-actions")]//form[contains(@class, "star-form")]')->length, 'starring is a write');
        self::assertSame(0, $dom->query('//details[@data-thread-watch]//form[contains(@action, "/snooze")]')->length);
        self::assertSame(0, $dom->query('//details[@data-thread-watch]//details[contains(@class, "thread-watch-channels")]')->length);

        // A watch inherited from the board is not this topic's to turn off.
        $this->db->run("DELETE FROM subscriptions WHERE user_id = ? AND target_type = 'thread'", [$memberId]);
        $this->subscriptions()->set($memberId, 'board', (int) $this->board['id'], true, false, 'instant');
        $inherited = $this->dom($this->get($this->topic)->body());
        self::assertSame(3, $inherited->query('//details[@data-thread-watch]//button[contains(@class, "watch-choice")][@disabled]')->length);
    }

    public function test_star_and_snooze_from_the_head_report_beside_it(): void
    {
        $this->actingAs($this->second);
        $page = $this->dom($this->get($this->topic)->body());
        $star = $this->one($page, '//form[@id="topic-star-' . $this->threadId . '"][@data-star-in-place]');
        self::assertSame($this->headReturn(), $this->one($page, './input[@name="return"]', $star)->getAttribute('value'));
        self::assertSame(1, $page->query('//header[contains(@class, "thread-study-head")]//*[@data-thread-head-status][@role="status"]')->length);
        // The other state's artwork rides along, so the control can flip where it stands.
        self::assertStringContainsString('is-outline', $this->one($page, './button/*[local-name()="svg"]', $star)->getAttribute('class'));
        self::assertSame('icon icon-commend-star', $this->one($page, './template[@data-star-alt]/*[local-name()="svg"]', $star)->getAttribute('class'));

        $this->assertRedirect($this->post('/t/' . $this->threadId . '/star', ['starred' => '1', 'return' => $this->headReturn()]), $this->headReturn());
        $starred = $this->get($this->topic)->body();
        self::assertSame('Topic starred.', $this->headFeedback($starred));
        self::assertSame('Starred', self::text($this->one($this->dom($starred), '//form[@id="topic-star-' . $this->threadId . '"]/button[@aria-pressed="true"]')));

        $this->assertRedirect($this->post('/t/' . $this->threadId . '/star', ['starred' => '0', 'return' => $this->headReturn()]), $this->headReturn());
        self::assertSame('Star removed.', $this->headFeedback($this->get($this->topic)->body()));

        $snooze = $this->one($page, '//details[@data-thread-watch]//form[@action="/t/' . $this->threadId . '/snooze"][input[@name="until"][@value="tomorrow"]]');
        self::assertSame($this->headReturn(), $this->one($page, './input[@name="return"]', $snooze)->getAttribute('value'));
        $this->assertRedirect($this->post('/t/' . $this->threadId . '/snooze', ['until' => 'tomorrow', 'return' => $this->headReturn()]), $this->headReturn());
        self::assertSame('Topic snoozed until tomorrow.', $this->headFeedback($this->get($this->topic)->body()));
    }

    public function test_a_star_from_a_list_still_returns_to_the_list(): void
    {
        $this->actingAs($this->second);
        $this->get($this->topic);

        $response = $this->post('/t/' . $this->threadId . '/star', ['starred' => '1', 'return' => '/c/hierarchy']);

        $this->assertRedirect($response, '/c/hierarchy');
        self::assertStringContainsString('Topic starred.', $this->get('/c/hierarchy')->body());
    }

    // ---- U2: one ordered post menu ------------------------------------------

    /**
     * One post's ⋯ menu, row by row, each row named by what it does. A row that
     * shows only where the toolbar folds into the menu (touch, or a narrow
     * window) ends in ":touch".
     *
     * @return list<string>
     */
    private function menuRows(string $html, int $postId): array
    {
        $dom = $this->dom($html);
        $pop = $this->one($dom, '//article[@id="p' . $postId . '"]//details[@data-post-menu]/div[contains(concat(" ", normalize-space(@class), " "), " post-menu-pop ")]');
        $rows = [];
        foreach ($pop->childNodes as $child) {
            if (!$child instanceof DOMElement) {
                continue;
            }
            $classes = ' ' . $child->getAttribute('class') . ' ';
            if (!str_contains($classes, ' post-menu-touch ')) {
                $rows[] = self::rowName($child);
                continue;
            }
            if (str_contains($classes, ' post-menu-react ')) {
                $rows[] = 'react:touch';
                continue;
            }
            $controls = $dom->query('./*', $child);
            self::assertSame(1, $controls->length, 'a touch row holds one control');
            $control = $controls->item(0);
            self::assertInstanceOf(DOMElement::class, $control);
            $rows[] = self::rowName($control) . ':touch';
        }

        return $rows;
    }

    private static function rowName(DOMElement $row): string
    {
        $classes = ' ' . $row->getAttribute('class') . ' ';
        $opens = $row->getAttribute('data-post-disclosure-open');
        $action = $row->tagName === 'form' ? $row->getAttribute('action') : '';

        return match (true) {
            $row->hasAttribute('data-quote-post') => 'quote',
            $row->hasAttribute('data-copy-post') => 'link',
            str_starts_with($opens, 'post-edit-') => 'edit',
            str_starts_with($opens, 'post-report-') => 'report',
            str_starts_with($opens, 'post-remove-') => 'remove',
            $row->tagName === 'hr' => 'separator',
            str_contains($classes, ' post-menu-reported ') => 'reported',
            str_contains($classes, ' post-menu-note ') => 'note',
            str_contains($classes, ' post-accept-change ') => 'change answer',
            str_contains($classes, ' post-delete-confirm ') => 'delete',
            str_starts_with($row->getAttribute('form'), 'post-accept-') => 'accept',
            str_ends_with($action, '/accept') => 'accept',
            str_ends_with($action, '/unread') => 'unread',
            str_ends_with($action, '/reveal') => 'reveal',
            str_ends_with($action, '/wiki') => 'wiki',
            default => 'unknown ' . $row->tagName,
        };
    }

    private function toolbar(DOMXPath $dom, int $postId): DOMElement
    {
        return $this->one($dom, '//article[@id="p' . $postId . '"]//div[@data-post-toolbar]');
    }

    public function test_a_members_menu_leads_with_reactions_and_ends_with_report_after_a_separator(): void
    {
        $this->actingAs($this->second);

        self::assertSame(
            ['react:touch', 'quote:touch', 'link', 'unread', 'separator', 'report'],
            $this->menuRows($this->get($this->topic)->body(), $this->answerA),
        );

        $this->post('/posts/' . $this->answerA . '/report', ['reason_code' => 'spam']);
        self::assertSame(
            ['react:touch', 'quote:touch', 'link', 'unread', 'separator', 'reported'],
            $this->menuRows($this->get($this->topic)->body(), $this->answerA),
            '"Reported" stands where Report stood',
        );
    }

    public function test_the_menus_reactions_are_one_named_group_with_no_second_disclosure(): void
    {
        $this->actingAs($this->second);
        $dom = $this->dom($this->get($this->topic)->body());
        $menu = $this->one($dom, '//article[@id="p' . $this->answerA . '"]//details[@data-post-menu]');
        $react = $this->one($dom, './div[contains(@class, "post-menu-pop")]/div[contains(concat(" ", normalize-space(@class), " "), " post-menu-react ")]', $menu);

        $eyebrow = $this->one($dom, './p[@class="post-menu-eyebrow"]', $react);
        self::assertSame('React', self::text($eyebrow));
        self::assertSame('post-menu-react-label-' . $this->answerA, $eyebrow->getAttribute('id'));
        $group = $this->one($dom, './div[@class="post-menu-reactions"][@role="group"]', $react);
        self::assertSame($eyebrow->getAttribute('id'), $group->getAttribute('aria-labelledby'), 'the eyebrow names the group');

        // The group is filled from the page's one palette when the menu opens
        // (thread-view audit U17); until then, and without script, it links to
        // the post's reaction page.
        self::assertSame((string) $this->answerA, $group->getAttribute('data-reaction-post'));
        $fallback = $this->one($dom, './a[@class="reaction-menu-fallback"]', $group);
        self::assertSame('/posts/' . $this->answerA . '/react', $fallback->getAttribute('href'));
        $buttons = $dom->query('//template[@data-reaction-palette]/button[@form="thread-reactions"][contains(concat(" ", @class, " "), " reaction ")]');
        self::assertSame(9, $buttons->length, 'every reaction is one tap away once the menu is open');
        foreach ($buttons as $button) {
            self::assertInstanceOf(DOMElement::class, $button);
            $name = $this->one($dom, './span[@class="reaction-name"]', $button);
            self::assertNotSame('', self::text($name));
            self::assertSame($button->getAttribute('data-label'), self::text($name), 'each option carries its own name');
        }
        self::assertSame(0, $dom->query('.//details', $react)->length);
        self::assertSame(0, $dom->query('//*[contains(@class, "post-menu-reaction-picker")]')->length, 'no nested reaction disclosure anywhere');
    }

    public function test_your_own_post_offers_edit_in_sight_and_quote_in_its_menu(): void
    {
        $this->actingAs($this->second);
        $html = $this->get($this->topic)->body();
        $dom = $this->dom($html);

        $own = $this->toolbar($dom, $this->answerB);
        $edit = $this->one($dom, self::QUICK . '/button[@data-post-disclosure-open="post-edit-' . $this->answerB . '"]', $own);
        self::assertSame('Edit', $edit->getAttribute('aria-label'));
        self::assertSame('post-toolbar-button', $edit->getAttribute('class'));
        self::assertSame('button', $edit->getAttribute('type'));
        self::assertTrue($edit->hasAttribute('hidden'), 'shown once the edit disclosure is enhanced, as the menu rows are');
        self::assertSame(1, $dom->query('./*[local-name()="svg"][contains(@class, "icon-edit-3")]', $edit)->length);
        self::assertSame(0, $dom->query(self::QUICK . '/*[@data-quote-post]', $own)->length, 'Quote is in the menu on your own post');
        self::assertSame(
            ['react:touch', 'quote', 'link', 'unread', 'edit:touch', 'separator', 'delete'],
            $this->menuRows($html, $this->answerB),
        );

        // Someone else's post keeps Quote in sight and offers no Edit.
        $other = $this->toolbar($dom, $this->answerA);
        self::assertSame(1, $dom->query(self::QUICK . '/button[@data-quote-post]', $other)->length);
        self::assertSame(0, $dom->query(self::QUICK . '/*[@data-post-disclosure-open]', $other)->length);
    }

    public function test_once_the_edit_window_closes_quote_stays_in_sight_and_the_menu_says_why(): void
    {
        $this->db->run('UPDATE boards SET edit_window_seconds = 60 WHERE id = ?', [(int) $this->board['id']]);
        $this->db->run('UPDATE posts SET created_at = UTC_TIMESTAMP() - INTERVAL 2 HOUR WHERE id = ?', [$this->answerB]);
        $this->actingAs($this->second);
        $html = $this->get($this->topic)->body();
        $dom = $this->dom($html);

        $own = $this->toolbar($dom, $this->answerB);
        self::assertSame(1, $dom->query(self::QUICK . '/button[@data-quote-post]', $own)->length);
        self::assertSame(0, $dom->query(self::QUICK . '/*[@data-post-disclosure-open]', $own)->length);
        self::assertSame(
            ['react:touch', 'quote:touch', 'link', 'unread', 'note', 'separator', 'delete'],
            $this->menuRows($html, $this->answerB),
        );
    }

    public function test_the_topic_authors_menus_hold_accept_and_change_where_the_audit_puts_them(): void
    {
        $this->actingAs($this->op);
        $html = $this->get($this->topic)->body();

        self::assertSame(['react:touch', 'quote:touch', 'link', 'unread', 'accept:touch', 'separator', 'report'], $this->menuRows($html, $this->answerA));
        // The opening post has other people's replies under it, so it cannot be
        // deleted by its author: the note stands where Delete would.
        self::assertSame(['react:touch', 'quote', 'link', 'unread', 'edit:touch', 'separator', 'note'], $this->menuRows($html, $this->opPost));

        $this->post('/posts/' . $this->answerA . '/accept');
        $answered = $this->get($this->topic)->body();
        self::assertSame(['react:touch', 'quote:touch', 'link', 'unread', 'separator', 'report'], $this->menuRows($answered, $this->answerA));
        self::assertSame(['react:touch', 'quote:touch', 'link', 'unread', 'change answer', 'separator', 'report'], $this->menuRows($answered, $this->answerB));
    }

    public function test_a_moderators_menu_keeps_report_then_remove_after_the_separator(): void
    {
        $this->actingAs($this->makeAdmin(['username' => 'hierarchy_moderator']));

        self::assertSame(
            ['react:touch', 'quote:touch', 'link', 'unread', 'accept:touch', 'separator', 'report', 'remove'],
            $this->menuRows($this->get($this->topic)->body(), $this->answerA),
        );
    }
}
