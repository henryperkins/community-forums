<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use Tests\Support\TestCase;

/**
 * Thread view Stage 2 (member audit of 9 December 2026, U1–U3 and U11–U14):
 * each control has one home, a changed answer is asked for by name, and the
 * feedback for an action stands beside the control that caused it.
 */
final class AppThreadControlHierarchyTest extends TestCase
{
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
            '~<form method="post" action="/t/' . $this->threadId . '/unaccept" class="inline flash-action">.*?name="return_post" value="' . $this->answerA . '".*?<button class="linkbtn" type="submit">Undo</button></form>~s',
            $feedback,
            'Undo for a first accept clears it and comes back to this reply',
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
            '~<form method="post" action="/posts/' . $this->answerA . '/accept" class="inline flash-action">.*?name="replace" value="1".*?name="return_post" value="' . $this->answerB . '".*?>Undo</button></form>~s',
            $feedback,
            'Undo for a change restores the previous answer and comes back to this reply',
        );
    }

    public function test_undoing_a_first_accept_clears_it_beside_the_same_reply(): void
    {
        $this->actingAs($this->op);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/accept');
        $this->get($this->topic);

        $response = $this->post('/t/' . $this->threadId . '/unaccept', ['return_post' => (string) $this->answerA]);

        $this->assertRedirect($response, $this->topic . '#post-accept-feedback-' . $this->answerA);
        self::assertNull($this->acceptedAnswer());
        self::assertSame(0, $this->reputation($this->first));
        $feedback = $this->acceptFeedback($this->get($this->topic)->body(), $this->answerA);
        self::assertStringContainsString('Accepted answer cleared.', $feedback);
        self::assertStringNotContainsString('flash-action', $feedback, 'one step of Undo, not a chain');
    }

    public function test_undoing_a_change_restores_the_previous_answer_beside_the_reply_acted_on(): void
    {
        $this->actingAs($this->op);
        $this->get($this->topic);
        $this->post('/posts/' . $this->answerA . '/accept');
        $this->post('/posts/' . $this->answerB . '/accept', ['replace' => '1']);
        $this->get($this->topic);

        $response = $this->post('/posts/' . $this->answerA . '/accept', ['replace' => '1', 'return_post' => (string) $this->answerB]);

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

    public function test_accept_answer_is_labelled_and_offered_only_while_the_topic_has_no_answer(): void
    {
        $this->actingAs($this->op);
        $html = $this->get($this->topic)->body();

        foreach ([$this->answerA, $this->answerB] as $reply) {
            self::assertMatchesRegularExpression(
                '~<form method="post" action="/posts/' . $reply . '/accept" class="post-toolbar-accept">.*?<button class="post-toolbar-button post-toolbar-labelled" type="submit"><svg.*?</svg>\s*<span>Accept answer</span></button>~s',
                $html,
                'the pill names the action instead of showing a bare check',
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

        self::assertStringNotContainsString('post-toolbar-accept', $html, 'no one-click accept remains in any pill');
        self::assertStringNotContainsString('action="/posts/' . $this->answerA . '/accept"', $html, 'the accepted answer offers no accept control');
        self::assertSame(1, substr_count($html, 'action="/posts/' . $this->answerB . '/accept"'), 'the other reply has exactly one form, in its menu');
        self::assertMatchesRegularExpression(
            '~<details class="post-menu-confirm post-accept-change" data-post-confirm>\s*<summary><svg.*?</svg>\s*<span>Change accepted answer</span></summary>\s*'
            . '<div class="post-confirm-panel">\s*<p class="post-confirm-question"><strong>Make this the accepted answer\?</strong> It replaces the current one\.</p>\s*'
            . '<form method="post" action="/posts/' . $this->answerB . '/accept" class="post-confirm-actions">.*?'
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
}
