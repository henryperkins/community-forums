<?php

declare(strict_types=1);

namespace Tests\Unit\Support;

use PHPUnit\Framework\TestCase;

/**
 * short_datetime(): the topic rows' elapsed time as a mark-sized stamp ("15m"),
 * beside relative_datetime()'s long form ("15 minutes ago"), which stays for
 * screen readers. Both read the same units, so the two can never disagree.
 */
final class ShortDatetimeTest extends TestCase
{
    private static function ago(int $seconds): string
    {
        return gmdate('Y-m-d H:i:s', time() - $seconds);
    }

    public function test_each_unit_has_a_short_form(): void
    {
        self::assertSame('now', short_datetime(self::ago(5)));
        self::assertSame('2m', short_datetime(self::ago(150)));
        self::assertSame('3h', short_datetime(self::ago(3 * 3600 + 300)));
        self::assertSame('1d', short_datetime(self::ago(86400 + 3600)));
        self::assertSame('6d', short_datetime(self::ago(6 * 86400 + 3600)));
        self::assertSame('1w', short_datetime(self::ago(7 * 86400 + 3600)));
        self::assertSame('4w', short_datetime(self::ago(34 * 86400 + 3600)));
        self::assertSame('1mo', short_datetime(self::ago(35 * 86400 + 3600)));
        self::assertSame('12mo', short_datetime(self::ago(364 * 86400 + 3600)));
        self::assertSame('1y', short_datetime(self::ago(365 * 86400 + 3600)));
    }

    public function test_the_edges_and_bad_input(): void
    {
        // A clock a little ahead of the server's reads as now, as the long form does.
        self::assertSame('now', short_datetime(self::ago(-30)));
        self::assertSame('1m', short_datetime(self::ago(65)));
        self::assertSame('', short_datetime(null));
        self::assertSame('', short_datetime(''));
        self::assertSame('', short_datetime('not a date'));
    }

    public function test_the_long_form_is_unchanged(): void
    {
        self::assertSame('just now', relative_datetime(self::ago(5)));
        self::assertSame('2 minutes ago', relative_datetime(self::ago(150)));
        self::assertSame('yesterday', relative_datetime(self::ago(86400 + 3600)));
        self::assertSame('6 days ago', relative_datetime(self::ago(6 * 86400 + 3600)));
        self::assertSame('1 week ago', relative_datetime(self::ago(7 * 86400 + 3600)));
        self::assertSame('1 month ago', relative_datetime(self::ago(35 * 86400 + 3600)));
        self::assertSame('1 year ago', relative_datetime(self::ago(365 * 86400 + 3600)));
    }
}
