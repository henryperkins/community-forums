#!/usr/bin/env php
<?php

declare(strict_types=1);

/**
 * Build docs/design-system/icon-catalogue.html: one self-contained page that
 * lists every icon the forum draws (ADR 0060), generated from
 * resources/icons/icons.json, the generated src/Support/IconSet.php and
 * resources/icons/catalogue.json, which groups the icons and gives each a
 * one-line job.
 *
 * The page is documentation, not an application page: nothing serves it, so
 * its inline style and script are outside the application's CSP rule. It is
 * also published as the forum's icon-set page, which is why its head carries
 * a search description. It embeds no date or commit, so --check stays true
 * until the set, an icon's job or the files that draw an icon change.
 *
 * The build refuses a catalogue that could mislead: every icon in the set is
 * listed exactly once with a job, nothing unknown is listed, and every icon
 * has at least one place that draws it.
 */
$arguments = array_slice($argv, 1);
$check = $arguments === ['--check'];
if ($arguments !== [] && !$check) {
    fwrite(STDERR, "Usage: php bin/build-icon-catalogue.php [--check]\n");
    exit(2);
}

$root = dirname(__DIR__);
$target = $root . '/docs/design-system/icon-catalogue.html';

$fail = static function (string $message): never {
    fwrite(STDERR, $message . "\n");
    exit(1);
};
$read = static function (string $relative) use ($root, $fail): string {
    $content = @file_get_contents($root . '/' . $relative);
    if ($content === false) {
        $fail('Cannot read ' . $relative);
    }
    return str_replace("\r\n", "\n", $content);
};
$h = static fn (string $text): string => htmlspecialchars($text, ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8');

require $root . '/src/Support/IconSet.php';
require $root . '/src/Support/Icons.php';

use App\Support\Icons;
use App\Support\IconSet;

$manifest = json_decode($read('resources/icons/icons.json'), true, 512, JSON_THROW_ON_ERROR);
$catalogue = json_decode($read('resources/icons/catalogue.json'), true, 512, JSON_THROW_ON_ERROR);
$icons = $manifest['icons'];
if (array_keys($icons) !== Icons::names()) {
    $fail('src/Support/IconSet.php is stale; run composer build:icons first.');
}

// ── The catalogue lists the set, exactly ────────────────────────────────────
$groups = $catalogue['groups'] ?? null;
if (!is_array($groups) || $groups === []) {
    $fail('catalogue.json needs "groups": a list of {"title", "icons"}.');
}
$jobs = [];
foreach ($groups as $group) {
    $title = $group['title'] ?? null;
    if (!is_string($title) || trim($title) === '' || !is_array($group['icons'] ?? null) || $group['icons'] === []) {
        $fail('Each catalogue group needs a title and at least one icon.');
    }
    foreach ($group['icons'] as $name => $job) {
        if (!isset($icons[$name])) {
            $fail('catalogue.json lists ' . var_export($name, true) . ', which icons.json does not map.');
        }
        if (isset($jobs[$name])) {
            $fail('catalogue.json lists ' . $name . ' twice.');
        }
        if (!is_string($job) || trim($job) === '') {
            $fail('catalogue.json needs a one-line job for ' . $name . '.');
        }
        $jobs[$name] = trim($job);
    }
}
$unlisted = array_values(array_diff(array_keys($icons), array_keys($jobs)));
if ($unlisted !== []) {
    $fail('catalogue.json does not list: ' . implode(', ', $unlisted) . '. Give each a group and a job.');
}

// ── Where each icon is drawn ────────────────────────────────────────────────
// The same sources tests/Unit/Support/IconsTest.php reads to hold the set to
// exactly the icons drawn.
/** @var array<string, array<string, true>> $drawn name => file => true */
$drawn = [];
$note = static function (string $name, string $file) use (&$drawn): void {
    $drawn[$name][$file] = true;
};
$templates = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root . '/templates', FilesystemIterator::SKIP_DOTS));
foreach ($templates as $file) {
    if (!$file instanceof SplFileInfo || $file->getExtension() !== 'php') {
        continue;
    }
    $relative = str_replace('\\', '/', substr($file->getPathname(), strlen($root) + 1));
    $php = (string) file_get_contents($file->getPathname());
    preg_match_all("~partials/icon',\s*\['name'\s*=>\s*'([a-z0-9-]+)'~", $php, $literal);
    preg_match_all("~'icon'\s*=>\s*'([a-z0-9-]+)'~", $php, $keyed);
    foreach ([...$literal[1], ...$keyed[1]] as $name) {
        $note($name, $relative);
    }
}
preg_match_all("~^\s*'[^']+'\s*=>\s*'([a-z0-9-]+)',~m", $read('templates/partials/reaction_face.php'), $reactions);
foreach ($reactions[1] as $name) {
    $note($name, 'templates/partials/reaction_face.php');
}
if (preg_match("~\\\$railIcon = [^?]+\? '([a-z0-9-]+)' : '([a-z0-9-]+)';~", $read('templates/dm/show.php'), $rail) === 1) {
    $note($rail[1], 'templates/dm/show.php');
    $note($rail[2], 'templates/dm/show.php');
}
if (preg_match('~foreach \(\[([^\]]+)\] as \$previewIcon\)~', $read('templates/account/appearance.php'), $preview) === 1) {
    preg_match_all("~'([a-z0-9-]+)'~", $preview[1], $previews);
    foreach ($previews[1] as $name) {
        $note($name, 'templates/account/appearance.php');
    }
}
if (preg_match('~public const ICONS = \[(.*?)\];~s', $read('src/Support/NotificationPresenter.php'), $notifications) === 1) {
    preg_match_all("~'[a-z_]+'\s*=>\s*'([a-z0-9-]+)'~", $notifications[1], $types);
    foreach ($types[1] as $name) {
        $note($name, 'src/Support/NotificationPresenter.php');
    }
}
// The Inbox's views (ADR 0072): each view's mark beside its label.
if (preg_match('~public const ICONS = \[(.*?)\];~s', $read('src/Support/InboxView.php'), $views) === 1) {
    preg_match_all("~'[a-z_]+'\s*=>\s*'([a-z0-9-]+)'~", $views[1], $viewIcons);
    foreach ($viewIcons[1] as $name) {
        $note($name, 'src/Support/InboxView.php');
    }
}
foreach ($manifest['scripts'] ?? [] as $script => $names) {
    foreach ($names as $name) {
        $note($name, $script);
    }
}
foreach ($catalogue['stylesheets'] ?? [] as $stylesheet => $names) {
    $css = $read($stylesheet);
    foreach ($names as $name) {
        if (!isset($icons[$name])) {
            $fail('catalogue.json lists ' . var_export($name, true) . ' under ' . $stylesheet . ', which icons.json does not map.');
        }
        $glyph = Icons::glyph($name);
        foreach ($glyph['paths'] ?? [] as $path) {
            if (!str_contains($css, "d='" . $path['d'] . "'")) {
                $fail($stylesheet . ' does not draw ' . $name . "'s artwork; correct catalogue.json's \"stylesheets\".");
            }
        }
        $note($name, $stylesheet);
    }
}
$undrawn = array_values(array_diff(array_keys($icons), array_keys($drawn)));
if ($undrawn !== []) {
    $fail('Nothing draws: ' . implode(', ', $undrawn) . '.');
}

// ── The forum's own palette ─────────────────────────────────────────────────
$tokens = $read('resources/forum/tokens.css');
if (preg_match('~^:root \{(.*?)^\}~ms', $tokens, $lightBlock) !== 1
    || preg_match('~^\[data-theme="dark"\] \{(.*?)^\}~ms', $tokens, $darkBlock) !== 1) {
    $fail('Cannot find the light and dark token blocks in resources/forum/tokens.css.');
}
$token = static function (string $block, string $name) use ($fail): string {
    if (preg_match('~(?<![a-z0-9-])--' . preg_quote($name, '~') . ':\s*([^;]+);~', $block, $match) !== 1) {
        $fail('resources/forum/tokens.css has no --' . $name . '.');
    }
    return trim($match[1]);
};
// Page role => forum token.
$palette = [
    'page' => 'surface-2', 'surface' => 'surface', 'surface-muted' => 'surface-3',
    'text' => 'text', 'text-muted' => 'text-muted', 'text-faint' => 'text-faint',
    'border' => 'border', 'border-soft' => 'border-soft',
    'accent' => 'accent', 'accent-soft' => 'brand-subtle', 'on-accent-soft' => 'on-brand-subtle',
    'focus' => 'focus-ring',
];
$declare = static function (string $block) use ($palette, $token): string {
    $out = [];
    foreach ($palette as $role => $name) {
        $out[] = '--' . $role . ': ' . $token($block, $name) . ';';
    }
    return implode(' ', $out);
};
$light = $declare($lightBlock[1]);
$dark = $declare($darkBlock[1]);
$fontUi = $token($lightBlock[1], 'font-ui');
$fontMono = $token($lightBlock[1], 'font-mono');

// ── Markup ──────────────────────────────────────────────────────────────────
$fluentName = static fn (string $slug): string => implode(' ', array_map(
    static fn (string $word): string => $word === 'ltr' ? 'LTR' : ucfirst($word),
    explode('_', $slug),
));
$symbolId = static fn (string $name, string $style, int $size): string => 'i-' . $name . '-' . $style . '-' . $size;
$use = static fn (string $id, int $px, string $class = 'g'): string
    => '<svg class="' . $class . '" width="' . $px . '" height="' . $px . '" aria-hidden="true" focusable="false"><use href="#' . $id . '"/></svg>';

$symbols = '';
$counts = ['follow' => 0, 'filled' => 0, 'solid' => 0];
$bySize = [];
foreach (IconSet::GLYPHS as $name => $styles) {
    foreach ($styles as $style => $sizes) {
        foreach ($sizes as $size => $paths) {
            $symbols .= '<symbol id="' . $symbolId($name, $style, $size) . '" viewBox="0 0 ' . $size . ' ' . $size . '">';
            foreach ($paths as $path) {
                $symbols .= '<path d="' . $path['d'] . '"' . (isset($path['rule']) ? ' fill-rule="' . $path['rule'] . '"' : '') . '/>';
            }
            $symbols .= '</symbol>';
        }
    }
    $styleNames = array_keys($styles);
    $sizeList = array_keys(reset($styles));
    if ($sizeList === [16, 20]) {
        $counts['follow']++;
    } else {
        $bySize[implode(' and ', $sizeList)] = ($bySize[implode(' and ', $sizeList)] ?? 0) + 1;
    }
    if (count($styleNames) > 1) {
        $counts['filled']++;
    } elseif ($styleNames === ['filled']) {
        $counts['solid']++;
    }
}
ksort($bySize, SORT_NATURAL);

$slug = static fn (string $title): string => trim((string) preg_replace('~[^a-z0-9]+~', '-', strtolower($title)), '-');
$nav = '';
$sections = '';
foreach ($groups as $group) {
    $id = 'g-' . $slug($group['title']);
    $nav .= '<a href="#' . $id . '">' . $h($group['title']) . '</a>';
    $rows = '';
    foreach ($group['icons'] as $name => $job) {
        $styles = IconSet::GLYPHS[$name];
        $default = array_key_first($styles);
        $sizes = array_keys($styles[$default]);
        $largest = max($sizes);
        $fluent = $icons[$name]['fluent'];

        $samples = '';
        foreach ($styles as $style => $styleSizes) {
            $figures = '';
            foreach (array_keys($styleSizes) as $size) {
                $figures .= '<span class="sample">' . $use($symbolId($name, $style, $size), $size) . '<span class="px">' . $size . '</span></span>';
            }
            $samples .= '<div class="style"><span class="style-name">' . ucfirst($style) . '</span>' . $figures . '</div>';
        }

        // One line: the style rule, then the artwork the forum picks.
        $standard = Icons::glyph($name, 'standard')['size'];
        $large = Icons::glyph($name, 'large')['size'];
        $artwork = $standard === $large ? $standard . 'px artwork' : $standard . 'px, or ' . $large . 'px at Larger';
        $styleNote = match (true) {
            count($styles) === 1 => ucfirst($default),
            $default === 'filled' => 'Filled, Regular while unset',
            default => 'Regular, Filled when selected',
        };

        $files = array_keys($drawn[$name]);
        sort($files, SORT_STRING);
        $shown = array_slice($files, 0, count($files) > 3 ? 2 : 3);
        $rest = array_slice($files, count($shown));
        $list = '<ul class="files">' . implode('', array_map(static fn (string $f): string => '<li><code>' . $h($f) . '</code></li>', $shown)) . '</ul>';
        if ($rest !== []) {
            $list .= '<details class="more"><summary>' . count($rest) . ' more</summary><ul class="files">'
                . implode('', array_map(static fn (string $f): string => '<li><code>' . $h($f) . '</code></li>', $rest)) . '</ul></details>';
        }

        $rows .= "\n" . '<article class="row" data-icon="' . $h($name) . '" data-filter="' . $h(strtolower($name . ' ' . $fluentName($fluent) . ' ' . $fluent . ' ' . $job)) . '">'
            . '<div class="cell glyphs">' . $use($symbolId($name, $default, $largest), 48, 'g zoom') . '<div class="styles">' . $samples . '</div></div>'
            . '<div class="cell what"><h3><code>' . $h($name) . '</code></h3><p>' . $h($job) . '</p></div>'
            . '<div class="cell fluent"><p class="fluent-name">' . $h($fluentName($fluent)) . '</p><p class="meta"><code>' . $h($fluent) . '</code></p>'
            . '<p class="meta">' . $h($styleNote . ' · ' . $artwork) . '</p></div>'
            . '<div class="cell where"><p class="meta">Drawn in ' . count($files) . (count($files) === 1 ? ' file' : ' files') . '</p>' . $list . '</div>'
            . '</article>';
    }
    $sections .= "\n" . '<section class="group" id="' . $id . '" aria-labelledby="' . $id . '-h">'
        . '<header class="group-head"><h2 id="' . $id . '-h">' . $h($group['title']) . '</h2><span class="count">' . count($group['icons']) . '</span></header>'
        . $rows . "\n" . '</section>';
}

$total = count($icons);
$fixed = [];
foreach ($bySize as $sizes => $count) {
    $fixed[] = $count . ' at ' . $sizes . 'px';
}
$facts = [
    [(string) $total, 'icons in the set'],
    [(string) $counts['follow'], "follow the member's icon size: 16px artwork at Standard, 20px at Larger"],
    [(string) array_sum($bySize), 'draw one fixed size: ' . implode(', ', $fixed)],
    [(string) $counts['filled'], 'have a second style for a selected or unset state; ' . $counts['solid'] . ' more are solid at every size'],
];
$factList = implode('', array_map(static fn (array $fact): string => '<div><dt>' . $h($fact[0]) . '</dt><dd>' . $h($fact[1]) . '</dd></div>', $facts));

$source = $h($manifest['source'] . ' ' . $manifest['version']);
$licence = $h((string) $manifest['license']);

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>RetroBoards Fluent Icon Set</title>
<meta name="claude:search" content="A catalogue of the icons the RetroBoards forum draws. Each row shows one icon at the sizes and styles it is drawn from, its Fluent System Icons name, its job in the forum and the files that draw it. Type in the filter to narrow the list by name or job. Also called an icon set, icon reference or icon inventory.">
<style>
/* One reading column of group cards. Each row: the artwork as drawn, the
   forum's name and job, the Fluent artwork behind it, and where it is drawn.
   The palette is the forum's own (resources/forum/tokens.css). */
:root { color-scheme: light; {$light}
  --font-ui: {$fontUi}; --font-mono: {$fontMono}; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { color-scheme: dark; {$dark} } }
:root[data-theme="dark"] { color-scheme: dark; {$dark} }
*, *::before, *::after { box-sizing: border-box; }
body { margin: 0; padding: 32px 16px 56px; background: var(--page); color: var(--text); font: 15px/1.55 var(--font-ui); }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
.sprite { position: absolute; width: 0; height: 0; overflow: hidden; }
.page { max-width: 1120px; margin: 0 auto; display: grid; gap: 32px; }
a { color: var(--accent); text-underline-offset: 2px; }
:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; border-radius: 2px; }
code { font-family: var(--font-mono); font-size: .86em; overflow-wrap: anywhere; }
h1, h2, h3, p, ul, ol, dl, dd { margin: 0; }
h1 { font-size: 1.875rem; line-height: 1.25; text-wrap: balance; }
h2 { font-size: 1.125rem; line-height: 1.35; }
.g { display: block; flex: none; fill: currentColor; }

.intro { display: grid; gap: 14px; }
.intro > p, .intro > h1 { max-width: 72ch; }
.src { font-family: var(--font-mono); font-size: .8125rem; color: var(--text-muted); overflow-wrap: anywhere; }
.facts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.facts div { background: var(--surface); border: 1px solid var(--border-soft); border-radius: 8px; padding: 10px 12px; }
.facts dt { font-size: 1.375rem; font-weight: 700; line-height: 1.2; font-variant-numeric: tabular-nums; }
.facts dd { font-size: .8125rem; color: var(--text-muted); }
.rules { display: grid; gap: 6px; max-width: 76ch; padding-left: 1.2em; color: var(--text-muted); }
.rules strong { color: var(--text); }
.tools { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: center; }
.tools label { font-weight: 600; }
.tools input { flex: 1 1 260px; max-width: 420px; min-height: 44px; padding: 8px 12px; font: inherit; color: var(--text); background: var(--surface); border: 1px solid var(--border); border-radius: 6px; }
.tools output { color: var(--text-muted); font-size: .875rem; font-variant-numeric: tabular-nums; }
.toc { display: flex; flex-wrap: wrap; gap: 4px 18px; font-size: .9375rem; }
.toc a { display: inline-block; padding-block: 6px; }

.group { background: var(--surface); border: 1px solid var(--border-soft); border-radius: 10px; overflow: hidden; }
.group-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 14px 16px; background: var(--surface-muted); border-bottom: 1px solid var(--border-soft); }
.count { font-family: var(--font-mono); font-size: .75rem; color: var(--text-muted); }
.row { display: grid; grid-template-columns: 168px minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, 1.1fr); gap: 10px 24px; padding: 14px 16px; }
.row + .row { border-top: 1px solid var(--border-soft); }
.cell { min-width: 0; display: grid; gap: 4px; align-content: start; }
.glyphs { grid-template-columns: auto minmax(0, 1fr); gap: 12px; align-items: start; }
.zoom { box-sizing: content-box; padding: 6px; background: var(--surface-muted); border: 1px solid var(--border-soft); border-radius: 6px; }
.styles { display: grid; gap: 6px; }
.style { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 4px 10px; }
.style-name { flex: 0 0 100%; font-size: .6875rem; color: var(--text-faint); }
.sample { display: grid; justify-items: center; gap: 2px; }
.px { font-family: var(--font-mono); font-size: .6875rem; color: var(--text-faint); }
.what h3 { font-size: .9375rem; line-height: 1.4; }
.what p { font-size: .875rem; color: var(--text-muted); }
.fluent-name { font-weight: 600; }
.meta { font-size: .8125rem; color: var(--text-muted); }
.files { list-style: none; padding: 0; display: grid; gap: 2px; font-size: .8125rem; color: var(--text-muted); }
.more summary { cursor: pointer; font-size: .8125rem; color: var(--accent); padding-block: 4px; }
.adding { display: grid; gap: 12px; }
.steps { display: grid; gap: 6px; max-width: 76ch; padding-left: 1.4em; }
.foot { font-size: .8125rem; color: var(--text-muted); max-width: 76ch; }
[hidden] { display: none !important; }

@media (max-width: 980px) {
  .facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .row { grid-template-columns: 168px minmax(0, 1fr) minmax(0, 1fr); }
  .glyphs { grid-row: 1 / span 2; }
  .what { grid-column: 2 / -1; }
  .fluent { grid-column: 2; }
  .where { grid-column: 3; }
}
@media (max-width: 620px) {
  .facts { grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .facts div { display: grid; grid-template-columns: 3.25ch minmax(0, 1fr); gap: 10px; align-items: baseline; padding: 8px 12px; }
  .facts dt { font-size: 1.125rem; }
  .row { grid-template-columns: minmax(0, 1fr); }
  .glyphs { grid-row: auto; }
  .what, .fluent, .where { grid-column: 1; }
}
</style>
</head>
<body>
<svg class="sprite" aria-hidden="true" focusable="false"><defs>{$symbols}</defs></svg>
<main class="page">
<header class="intro">
<p class="src">resources/icons/icons.json · {$source} · {$licence}</p>
<h1>RetroBoards Fluent icon set</h1>
<p>Every icon the forum draws, by the job it does. <code>composer build:icon-catalogue</code> generates this page from the registry and the files that draw each icon, and the test suite fails when it is stale.</p>
<dl class="facts">{$factList}</dl>
<ul class="rules">
<li><strong>One family.</strong> Every icon is a Fluent System Icon, pinned in <code>resources/icons/fluent/</code>. Nothing is drawn by hand.</li>
<li><strong>Regular by default, Filled for a selected state.</strong> The set star is Filled and the unset star Regular.</li>
<li><strong>Artwork for the size shown.</strong> Menus and toolbars draw 16px artwork, or 20px for a member who chooses larger icons. The star and reactions draw 20px artwork at 18px, empty-state marks 28px artwork at 30px and verification emblems 48px artwork. Small marks beside text, from 9px row marks to 14px field marks, scale the 16px or 20px artwork down.</li>
<li><strong>Names keep their jobs.</strong> A template asks for <code>bell</code>, not for Alert. When a job borrowed another job's glyph, it got its own name.</li>
<li><strong>A control's glyph comes from this set.</strong> Arrows in link text, <code>#</code>, <code>·</code> and <code>/</code> are type and stay type.</li>
<li><strong>Icons are decoration.</strong> Each is <code>aria-hidden</code>; the control's label carries its name.</li>
</ul>
<div class="tools">
<label for="icon-filter">Filter</label>
<input id="icon-filter" type="search" placeholder="Name, Fluent icon or job" autocomplete="off" spellcheck="false">
<output id="icon-count" for="icon-filter" aria-live="polite">{$total} icons</output>
</div>
<nav class="toc" aria-label="Groups">{$nav}</nav>
</header>
{$sections}
<section class="adding" aria-labelledby="adding-h">
<h2 id="adding-h">Adding or changing an icon</h2>
<ol class="steps">
<li>Find the Fluent icon by meaning on <a href="https://fluenticons.co/">fluenticons.co</a> and note its slug, such as <code>comment_add</code>.</li>
<li>Map a forum name to it in <code>resources/icons/icons.json</code>. Use sizes 16 and 20 for an icon drawn at the member's icon size.</li>
<li>Add each source to <code>resources/icons/fluent/</code> from the pinned release, then run <code>composer build:icons</code>.</li>
<li>Draw it with <code>partials/icon</code>, or in the composer with <code>actionIcon()</code>.</li>
<li>Give it a group and a one-line job in <code>resources/icons/catalogue.json</code>, then run <code>composer build:icon-catalogue</code>.</li>
</ol>
</section>
<p class="foot">Generated by <code>bin/build-icon-catalogue.php</code> from <code>resources/icons/</code>. Decision record: ADR 0060. Fluent UI System Icons are © Microsoft Corporation, under the {$licence} licence.</p>
</main>
<script>
(function () {
  var input = document.getElementById('icon-filter');
  var count = document.getElementById('icon-count');
  if (!input || !count) { return; }
  var rows = Array.prototype.slice.call(document.querySelectorAll('.row'));
  var groups = Array.prototype.slice.call(document.querySelectorAll('.group'));
  function apply() {
    var words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    var shown = 0;
    rows.forEach(function (row) {
      var text = row.getAttribute('data-filter') || '';
      var match = words.every(function (word) { return text.indexOf(word) !== -1; });
      row.hidden = !match;
      if (match) { shown += 1; }
    });
    groups.forEach(function (group) { group.hidden = !group.querySelector('.row:not([hidden])'); });
    count.textContent = words.length ? shown + ' of ' + rows.length + ' icons' : rows.length + ' icons';
  }
  input.addEventListener('input', apply);
  apply();
})();
</script>
</body>
</html>

HTML;
$html = str_replace(["\r\n", "\r"], "\n", $html);

if ($check) {
    if (!is_file($target) || file_get_contents($target) !== $html) {
        fwrite(STDERR, "Icon catalogue is stale: run composer build:icon-catalogue (docs/design-system/icon-catalogue.html).\n");
        exit(1);
    }
    fwrite(STDOUT, "Icon catalogue is current.\n");
    exit(0);
}
if (file_put_contents($target, $html) !== strlen($html)) {
    throw new RuntimeException('Cannot write docs/design-system/icon-catalogue.html');
}
fwrite(STDOUT, 'Built icon catalogue: ' . $total . " icons.\n");
