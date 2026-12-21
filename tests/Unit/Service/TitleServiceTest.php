<?php

declare(strict_types=1);

namespace Tests\Unit\Service;

use App\Service\TitleService;
use PHPUnit\Framework\TestCase;

/**
 * The first rank is "Newcomer" (thread-view audit, owner decision 7): "New"
 * sat beside the "New since you last read" divider and read as a new post.
 */
final class TitleServiceTest extends TestCase
{
    public function test_a_ladder_without_a_floor_starts_at_newcomer(): void
    {
        $titles = new TitleService([10 => 'Member', 50 => 'Regular']);
        self::assertSame('Newcomer', $titles->derive(0));
        self::assertSame('Member', $titles->derive(10));
    }

    public function test_the_configured_ladder_starts_at_newcomer_and_an_override_still_wins(): void
    {
        $config = require __DIR__ . '/../../../config/config.php';
        $titles = new TitleService($config['community']['title_thresholds']);
        self::assertSame('Newcomer', $titles->derive(0));
        self::assertSame('Newcomer', $titles->derive(9));
        self::assertSame('Member', $titles->derive(10));
        self::assertSame('New', $titles->resolve('New', 0), 'A title set by hand is the member\'s own.');
    }
}
