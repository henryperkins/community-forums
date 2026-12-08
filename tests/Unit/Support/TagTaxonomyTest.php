<?php

declare(strict_types=1);

namespace Tests\Unit\Support;

use App\Security\Packages\ThemeTokenPolicy;
use App\Support\BrandPalette;
use App\Support\TagTaxonomy;
use PHPUnit\Framework\TestCase;

final class TagTaxonomyTest extends TestCase
{
    private const ROOT = __DIR__ . '/../../..';

    public function test_kind_and_tone_normalization_fall_back_safely(): void
    {
        self::assertSame(['secondary', 'primary'], TagTaxonomy::KINDS);
        self::assertSame(
            ['neutral', 'blue', 'indigo', 'violet', 'teal', 'emerald', 'amber', 'rose'],
            TagTaxonomy::TONES,
        );

        foreach (TagTaxonomy::KINDS as $kind) {
            self::assertTrue(TagTaxonomy::isValidKind($kind));
            self::assertSame($kind, TagTaxonomy::normalizeKind($kind));
        }
        foreach (['', 'PRIMARY', 'featured', null, 1, []] as $badKind) {
            self::assertSame('secondary', TagTaxonomy::normalizeKind($badKind));
        }

        foreach (TagTaxonomy::TONES as $tone) {
            self::assertTrue(TagTaxonomy::isValidTone($tone));
            self::assertSame($tone, TagTaxonomy::normalizeTone($tone));
        }
        foreach (['', 'BLUE', 'magenta', null, 0, []] as $badTone) {
            self::assertSame('neutral', TagTaxonomy::normalizeTone($badTone));
        }
    }

    public function test_parse_position_accepts_whole_numbers_including_zero_and_rejects_invalid_values(): void
    {
        self::assertSame(0, TagTaxonomy::parsePosition('0'));
        self::assertSame(0, TagTaxonomy::parsePosition(0));
        self::assertSame(0, TagTaxonomy::parsePosition('000'));
        self::assertSame(7, TagTaxonomy::parsePosition(' 7 '));
        self::assertSame(42, TagTaxonomy::parsePosition('042'));
        self::assertSame(2147483647, TagTaxonomy::parsePosition('2147483647'));
        self::assertSame(2147483647, TagTaxonomy::parsePosition(2147483647));

        foreach (['', '   ', '-1', '+1', '1.5', '1e3', 'abc', '2147483648', '999999999999', -1, null, [], false] as $invalid) {
            self::assertNull(TagTaxonomy::parsePosition($invalid), 'Should reject: ' . var_export($invalid, true));
        }
    }

    public function test_palette_tokens_are_private_consistent_across_registers_and_meet_wcag_contrast(): void
    {
        $css = (string) file_get_contents(self::ROOT . '/public/assets/forum-theme.css');
        self::assertSame(1, preg_match('/^:root\s*\{(?<block>[^}]*)\}/m', $css, $light));
        self::assertSame(1, preg_match('/^\[data-theme="dark"\]\s*\{(?<block>[^}]*)\}/m', $css, $dark));
        self::assertSame(
            1,
            preg_match('/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root:where\(\[data-theme="system"\], :not\(\[data-theme\]\)\)\s*\{(?<block>[^}]*)\}/s', $css, $system),
        );

        $parseTokens = static function (string $block): array {
            preg_match_all('/(--tag-tone-[a-z-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/', $block, $matches, PREG_SET_ORDER);
            $out = [];
            foreach ($matches as [, $name, $hex]) {
                $out[$name] = strtolower($hex);
            }
            return $out;
        };

        $lightTokens = $parseTokens($light['block']);
        $darkTokens = $parseTokens($dark['block']);
        $systemTokens = $parseTokens($system['block']);

        self::assertSame($darkTokens, $systemTokens, 'System dark must match explicit dark tag tone tokens.');

        $presets = BrandPalette::presets();
        $surfaces = ['--surface-page', '--surface-raised', '--surface-soft', '--surface-sunken', '--brand-subtle'];

        foreach (TagTaxonomy::TONES as $tone) {
            foreach (['ink', 'fill', 'border'] as $part) {
                $token = "--tag-tone-{$tone}-{$part}";
                self::assertFalse(ThemeTokenPolicy::isKnown($token), "{$token} must stay outside the package allowlist.");
                self::assertArrayHasKey($token, $lightTokens, "Missing light {$token}");
                self::assertArrayHasKey($token, $darkTokens, "Missing dark {$token}");
            }

            foreach (['light' => $lightTokens, 'dark' => $darkTokens] as $mode => $tokens) {
                $ink = $tokens["--tag-tone-{$tone}-ink"];
                $fill = $tokens["--tag-tone-{$tone}-fill"];
                $border = $tokens["--tag-tone-{$tone}-border"];

                // Text contrast on pill fill: >= 4.5:1 (AA normal text).
                self::assertGreaterThanOrEqual(
                    4.5,
                    BrandPalette::contrastRatio($ink, $fill),
                    "{$mode} {$tone} ink/fill contrast",
                );

                // Non-text indicator (dot = ink, pill outline = border) against every preset surface + active rail row: >= 3.0:1.
                foreach ($presets as $presetName => $presetModes) {
                    foreach ($surfaces as $surfaceKey) {
                        $surface = $presetModes[$mode][$surfaceKey];
                        self::assertGreaterThanOrEqual(
                            3.0,
                            BrandPalette::contrastRatio($ink, $surface),
                            "{$presetName}/{$mode} {$tone} dot vs {$surfaceKey}",
                        );
                        self::assertGreaterThanOrEqual(
                            3.0,
                            BrandPalette::contrastRatio($border, $surface),
                            "{$presetName}/{$mode} {$tone} border vs {$surfaceKey}",
                        );
                    }
                }
            }
        }
    }
}
