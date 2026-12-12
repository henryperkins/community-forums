<?php

declare(strict_types=1);

/**
 * Prints the CSS a package and its writer fallbacks produce, as JSON.
 * Usage: php emit.php [path/to/BrandPalette.php]
 * With a path, that copy of BrandPalette is loaded first (for a before/after
 * comparison against another revision); otherwise the checkout's own is used.
 */
$root = dirname(__DIR__, 4);
if (isset($argv[1])) {
    require $argv[1];
}
require $root . '/vendor/autoload.php';

use App\Service\Packages\ThemeBuildService;
use App\Support\BrandPalette;

// An incomplete package: no --text-body in light mode, its own in dark mode.
$package = [
    'tokens' => ['--surface' => '#f0f0f0', '--text' => '#1a1a1a', '--text-muted' => '#4a4a4a'],
    'dark_tokens' => ['--surface' => '#17202a', '--text' => '#eeeeee', '--text-body' => '#fafafa'],
];

echo json_encode([
    'package' => ThemeBuildService::emitCss($package['tokens'], $package['dark_tokens'], []),
    'writer' => BrandPalette::writerFallbackCss($package),
], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES), "\n";
