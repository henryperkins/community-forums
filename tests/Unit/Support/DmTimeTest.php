<?php

declare(strict_types=1);

namespace Tests\Unit\Support;

use App\Support\DmTime;
use PHPUnit\Framework\TestCase;

/**
 * DmTime's short form: when a conversation last moved, in the few characters a
 * phone's row has room for ("54m"). The long form beside it is what a screen
 * reader hears, so past the first day both count the same calendar days.
 */
final class DmTimeTest extends TestCase
{
    private static function ago(int $seconds): string
    {
        return gmdate('Y-m-d H:i:s', time() - $seconds);
    }

    /** Midday, $days calendar days ago. */
    private static function middayOf(int $days): string
    {
        return gmdate('Y-m-d 12:00:00', time() - $days * 86400);
    }

    public function test_the_first_day_is_counted_by_the_clock(): void
    {
        self::assertSame('now', DmTime::label(self::ago(5), 'short'));
        self::assertSame('now', DmTime::label(self::ago(-30), 'short'));
        self::assertSame('1m', DmTime::label(self::ago(65), 'short'));
        self::assertSame('59m', DmTime::label(self::ago(3590), 'short'));
        self::assertSame('1h', DmTime::label(self::ago(3610), 'short'));
        self::assertSame('23h', DmTime::label(self::ago(86390), 'short'));
    }

    public function test_the_first_week_counts_the_days_the_long_form_names(): void
    {
        foreach (range(2, 6) as $days) {
            self::assertSame($days . 'd', DmTime::label(self::middayOf($days), 'short'));
            self::assertSame($days . ' days ago', DmTime::label(self::middayOf($days)));
        }
        // Just over a day ago is one or two calendar days back, never none.
        $long = DmTime::label(self::ago(86400 + 60));
        self::assertSame($long === 'yesterday' ? '1d' : '2d', DmTime::label(self::ago(86400 + 60), 'short'));
    }

    public function test_older_ones_say_the_day(): void
    {
        $week = self::middayOf(7);
        self::assertSame(DmTime::label($week), DmTime::label($week, 'short'));
        self::assertSame('Mar 7, 2019', DmTime::label('2019-03-07 05:09:00', 'short'));
        self::assertSame('', DmTime::label(null, 'short'));
        self::assertSame('', DmTime::label('', 'short'));
    }
}
