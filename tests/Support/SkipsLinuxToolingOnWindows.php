<?php

declare(strict_types=1);

namespace Tests\Support;

/**
 * For contract tests that execute the Cloud Run deployment tooling itself
 * rather than read its configuration. That tooling is written for Linux: POSIX
 * shell scripts, executable stubs on a colon-separated PATH, symlinks, and
 * Python that uses POSIX paths and file flags.
 *
 * On native Windows such a test is reported as skipped, with the reason,
 * instead of as a failure. It still runs on Linux, macOS and under WSL. Call
 * the guard as the first statement of the test, before it touches the
 * filesystem or starts a process.
 */
trait SkipsLinuxToolingOnWindows
{
    private function skipLinuxToolingOnWindows(): void
    {
        if (PHP_OS_FAMILY === 'Windows') {
            self::markTestSkipped(
                'Skipped on Windows: this test runs deployment tooling written for Linux '
                . '(POSIX shell, paths and file flags). Run it on Linux, macOS or under WSL.',
            );
        }
    }
}
