<?php

declare(strict_types=1);

namespace Tests\Unit\Support;

use PHPUnit\Framework\TestCase;

final class RetiredCopyTest extends TestCase
{
    public function test_source_and_templates_never_mention_wardens(): void
    {
        $root = dirname(__DIR__, 3);
        $hits = [];
        foreach (['src', 'templates'] as $dir) {
            $files = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($root . '/' . $dir, \FilesystemIterator::SKIP_DOTS));
            foreach ($files as $file) {
                if ($file->getExtension() === 'php' && preg_match('/warden/i', (string) file_get_contents($file->getPathname())) === 1) {
                    $hits[] = substr($file->getPathname(), strlen($root) + 1);
                }
            }
        }
        self::assertSame([], $hits);
    }
}
