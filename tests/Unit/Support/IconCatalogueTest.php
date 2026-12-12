<?php

declare(strict_types=1);

namespace Tests\Unit\Support;

use App\Support\Icons;
use App\Support\IconSet;
use PHPUnit\Framework\TestCase;

/**
 * The icon catalogue (docs/design-system/icon-catalogue.html) is generated
 * from resources/icons/ by bin/build-icon-catalogue.php, so it cannot drift
 * from the set the forum draws (ADR 0060, follow-up of 2026-12-12).
 */
final class IconCatalogueTest extends TestCase
{
    private const ROOT = __DIR__ . '/../../..';

    public function test_the_catalogue_is_current(): void
    {
        $command = escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg(self::ROOT . '/bin/build-icon-catalogue.php') . ' --check 2>&1';
        exec($command, $output, $status);

        self::assertSame(0, $status, implode("\n", $output));
    }

    public function test_every_icon_is_listed_once_with_a_job(): void
    {
        $catalogue = json_decode((string) file_get_contents(self::ROOT . '/resources/icons/catalogue.json'), true, 512, JSON_THROW_ON_ERROR);
        $listed = [];
        foreach ($catalogue['groups'] as $group) {
            self::assertNotSame('', trim((string) ($group['title'] ?? '')));
            self::assertNotSame([], $group['icons']);
            foreach ($group['icons'] as $name => $job) {
                self::assertIsString($job, (string) $name);
                self::assertNotSame('', trim($job), (string) $name);
                $listed[] = (string) $name;
            }
        }
        sort($listed);
        $set = Icons::names();
        sort($set);

        self::assertSame($set, $listed, 'catalogue.json lists every icon in the set exactly once.');
    }

    public function test_the_page_shows_every_icon_and_carries_no_date(): void
    {
        $page = (string) file_get_contents(self::ROOT . '/docs/design-system/icon-catalogue.html');

        self::assertStringStartsWith('<!DOCTYPE html>', $page);
        foreach (Icons::names() as $name) {
            self::assertSame(1, substr_count($page, 'data-icon="' . $name . '"'), $name);
        }
        self::assertStringContainsString(IconSet::SOURCE, $page);
        // A date or a commit would make the build's --check fail a day later.
        // Path data is digits and hyphens, so the artwork is left out.
        $prose = (string) preg_replace('~<svg class="sprite".*?</svg>~s', '', $page);
        self::assertNotSame($page, $prose);
        self::assertDoesNotMatchRegularExpression('~\b\d{4}-\d{2}-\d{2}\b~', $prose);
    }
}
