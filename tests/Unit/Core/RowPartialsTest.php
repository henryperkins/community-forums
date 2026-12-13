<?php

declare(strict_types=1);

namespace Tests\Unit\Core;

use App\Core\View;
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
}
