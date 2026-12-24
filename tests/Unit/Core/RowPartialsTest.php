<?php

declare(strict_types=1);

namespace Tests\Unit\Core;

use App\Core\View;
use App\Service\ThreadWorkflowService;
use DOMDocument;
use DOMXPath;
use PHPUnit\Framework\TestCase;

/**
 * The marks a topic row draws in place of repeated words: a count is a mark
 * and a number, a time is a short stamp, and the words they replace stay in
 * the accessibility tree once (ADR 0072).
 */
final class RowPartialsTest extends TestCase
{
    private const TEMPLATES = __DIR__ . '/../../../templates';

    private static function render(string $partial, array $data): string
    {
        return (new View(self::TEMPLATES))->partial($partial, $data);
    }

    private static function dom(string $html): DOMXPath
    {
        $doc = new DOMDocument();
        $doc->loadHTML('<!DOCTYPE html><html><body>' . $html . '</body></html>', LIBXML_NOERROR);
        return new DOMXPath($doc);
    }

    public function test_a_count_is_one_number_one_hidden_noun_and_one_mark(): void
    {
        $dom = self::dom(self::render('partials/row_count', ['icon' => 'comment', 'count' => 2, 'noun' => 'replies']));

        $count = $dom->query('//span[@class="row-count"]');
        self::assertSame(1, $count->length);
        self::assertSame('2 replies', $count->item(0)->getAttribute('title'));
        $marks = $dom->query('//span[@class="row-count"]/*[local-name()="svg"]');
        self::assertSame(1, $marks->length);
        self::assertSame('icon icon-comment', $marks->item(0)->getAttribute('class'));
        self::assertSame('true', $marks->item(0)->getAttribute('aria-hidden'));
        self::assertSame('2', $dom->evaluate('string(//span[@class="row-count-n"])'));
        self::assertSame(' replies', $dom->evaluate('string(//span[@class="row-count-noun"])'));
        self::assertSame('2 replies', $dom->evaluate('normalize-space(//span[@class="row-count"])'));
    }

    public function test_one_reply_is_singular_for_a_screen_reader(): void
    {
        $dom = self::dom(self::render('partials/row_count', ['icon' => 'comment', 'count' => 1, 'noun' => 'reply']));

        self::assertSame('1 reply', $dom->evaluate('normalize-space(//span[@class="row-count"])'));
        self::assertSame('1 reply', $dom->evaluate('string(//span[@class="row-count"]/@title)'));
    }

    public function test_a_time_is_short_for_the_eye_and_long_for_a_screen_reader(): void
    {
        $recent = self::dom(self::render('partials/row_time', ['at' => gmdate('Y-m-d H:i:s', time() - 150)]));
        self::assertSame(1, $recent->query('//time[@class="row-time"]')->length);
        self::assertSame('2m', $recent->evaluate('string(//time/span[@aria-hidden="true"])'));
        self::assertSame('2 minutes ago', $recent->evaluate('string(//time/span[@class="sr-only"])'));
        self::assertSame(2, $recent->query('//time/*')->length);

        $fixed = self::dom(self::render('partials/row_time', ['at' => '2026-03-01 10:00:00']));
        self::assertSame('2026-03-01T10:00:00+00:00', $fixed->evaluate('string(//time/@datetime)'));
        self::assertSame('Mar 1, 2026 at 10:00 UTC', $fixed->evaluate('string(//time/@title)'));

        self::assertSame('', trim(self::render('partials/row_time', ['at' => ''])));
    }

    public function test_a_conversation_time_uses_the_given_instant_for_both_forms(): void
    {
        $now = strtotime('2026-12-23 12:00:00 UTC');
        $at = gmdate('Y-m-d H:i:s', $now - 3599);
        $long = self::dom(self::render('partials/dm_time', ['at' => $at, 'class' => 'dm-time', 'now' => $now]));
        $short = self::dom(self::render('partials/dm_time', ['at' => $at, 'class' => 'dm-time phone-label', 'mode' => 'short', 'read_out' => false, 'now' => $now]));
        self::assertSame('59 minutes ago', $long->evaluate('normalize-space(//time)'));
        self::assertSame('59m', $short->evaluate('normalize-space(//time)'));
        self::assertSame('true', $short->evaluate('string(//time/@aria-hidden)'));
    }

    public function test_each_workflow_state_keeps_its_word_and_gains_its_mark(): void
    {
        foreach ([
            ['solved', 'chip chip-solved', 'Solved', 'icon icon-solved'],
            ['needs_answer', 'chip chip-needs', 'Needs answer', 'icon icon-needs-answer'],
            ['decision_made', 'chip chip-decision_made', 'Decision', 'icon icon-decision'],
            ['archived', 'chip chip-archived', 'Archived', 'icon icon-archived'],
        ] as [$status, $class, $label, $icon]) {
            $dom = self::dom(self::render('partials/topic_status_chip', ['status' => $status]));
            $chip = $dom->query('//span[@class="' . $class . '"]');
            self::assertSame(1, $chip->length, $status);
            self::assertSame($label, $dom->evaluate('normalize-space(//span[@class="' . $class . '"])'), $status);
            $marks = $dom->query('//span[@class="' . $class . '"]/*[local-name()="svg"]');
            self::assertSame(1, $marks->length, $status);
            self::assertSame($icon, $marks->item(0)->getAttribute('class'), $status);
        }

        self::assertSame('', trim(self::render('partials/topic_status_chip', ['status' => 'open'])));
        $other = self::render('partials/topic_status_chip', ['status' => 'under_review']);
        self::assertSame('<span class="chip chip-under_review">Under review</span>', trim($other));
    }

    public function test_every_workflow_status_draws_its_mark(): void
    {
        $map = [
            'open' => 'icon-open',
            'needs_answer' => 'icon-needs-answer',
            'solved' => 'icon-solved',
            'decision_made' => 'icon-decision',
            'archived' => 'icon-archived',
        ];
        self::assertSame(array_keys(ThreadWorkflowService::STATUSES), array_keys($map), 'every status has its mark here');

        foreach ($map as $status => $icon) {
            $dom = self::dom(self::render('partials/topic_status_mark', ['status' => $status]));
            $marks = $dom->query('//*[local-name()="svg"]');
            self::assertSame(1, $marks->length, $status);
            self::assertSame('icon ' . $icon, $marks->item(0)->getAttribute('class'), $status);
        }
    }

    public function test_a_reason_leads_with_its_mark_and_a_starred_reason_prints_nothing(): void
    {
        foreach ([
            ['reply', 'Replies to your topic', true, 'chip chip-reason is-direct', 'icon icon-reply'],
            ['mention', 'Mentioned you', true, 'chip chip-reason is-direct', 'icon icon-mention'],
            ['assigned', 'Assigned to you', true, 'chip chip-reason is-direct', 'icon icon-assigned'],
            ['watched_topic', 'Watched topic', false, 'chip chip-reason', 'icon icon-bell'],
            ['watched_board', 'Watched board', false, 'chip chip-reason', 'icon icon-bell'],
            ['followed_board', 'Followed board', false, 'chip chip-reason', 'icon icon-number-symbol'],
            ['followed_tag', 'Because you follow conduct', false, 'chip chip-reason', 'icon icon-tag'],
        ] as [$kind, $label, $direct, $class, $icon]) {
            $dom = self::dom(self::render('partials/inbox_reason', ['kind' => $kind, 'label' => $label, 'direct' => $direct]));
            self::assertSame(1, $dom->query('//span[@class="' . $class . '"]')->length, $kind);
            self::assertSame($label, $dom->evaluate('normalize-space(//span[@class="' . $class . '"])'), $kind);
            $marks = $dom->query('//span[@class="' . $class . '"]/*[local-name()="svg"]');
            self::assertSame(1, $marks->length, $kind);
            self::assertSame($icon, $marks->item(0)->getAttribute('class'), $kind);
        }

        // The filled star at the row's end already says it.
        self::assertSame('', trim(self::render('partials/inbox_reason', ['kind' => 'starred', 'label' => 'Starred by you', 'direct' => false])));
        self::assertSame('', trim(self::render('partials/inbox_reason', ['kind' => '', 'label' => '', 'direct' => false])));
        // A reason this partial does not know still states itself, without a mark.
        $unknown = self::dom(self::render('partials/inbox_reason', ['kind' => 'new_reason', 'label' => 'Some new reason', 'direct' => false]));
        self::assertSame('Some new reason', $unknown->evaluate('normalize-space(//span[@class="chip chip-reason"])'));
        self::assertSame(0, $unknown->query('//*[local-name()="svg"]')->length);
    }
}
