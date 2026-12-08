<?php

declare(strict_types=1);

namespace App\Support;

/**
 * Shared contract for tag taxonomy metadata (ADR 0065):
 * kind (primary|secondary), allowlisted palette tones, numeric display order,
 * and deterministic subject ordering (Primary by position/name/id, then
 * Secondary alphabetically by name/id).
 */
final class TagTaxonomy
{
    public const DEFAULT_KIND = 'secondary';
    public const DEFAULT_TONE = 'neutral';
    public const MIN_POSITION = 0;
    public const MAX_POSITION = 2147483647;

    /** @var list<string> */
    public const KINDS = ['secondary', 'primary'];

    /** @var array<string,string> */
    public const KIND_LABELS = [
        'secondary' => 'Secondary',
        'primary' => 'Primary',
    ];

    /** @var list<string> */
    public const TONES = ['neutral', 'blue', 'indigo', 'violet', 'teal', 'emerald', 'amber', 'rose'];

    /** @var array<string,string> */
    public const TONE_LABELS = [
        'neutral' => 'Neutral',
        'blue' => 'Blue',
        'indigo' => 'Indigo',
        'violet' => 'Violet',
        'teal' => 'Teal',
        'emerald' => 'Emerald',
        'amber' => 'Amber',
        'rose' => 'Rose',
    ];

    public static function isValidKind(string $value): bool
    {
        return in_array($value, self::KINDS, true);
    }

    public static function isValidTone(string $value): bool
    {
        return in_array($value, self::TONES, true);
    }

    public static function normalizeKind(mixed $value): string
    {
        return is_string($value) && self::isValidKind($value) ? $value : self::DEFAULT_KIND;
    }

    public static function normalizeTone(mixed $value): string
    {
        return is_string($value) && self::isValidTone($value) ? $value : self::DEFAULT_TONE;
    }

    /**
     * Parse an explicit Display order submission: whole numbers 0..2,147,483,647.
     * "0" is valid; blank strings, signs, decimals, non-digits and overflow return null.
     */
    public static function parsePosition(mixed $raw): ?int
    {
        if (is_int($raw)) {
            return $raw >= self::MIN_POSITION && $raw <= self::MAX_POSITION ? $raw : null;
        }
        if (!is_string($raw)) {
            return null;
        }
        $trimmed = trim($raw);
        if ($trimmed === '' || preg_match('/\A[0-9]+\z/', $trimmed) !== 1) {
            return null;
        }
        $normalized = ltrim($trimmed, '0');
        $normalized = $normalized === '' ? '0' : $normalized;
        if (strlen($normalized) > 10) {
            return null;
        }
        $value = (int) $normalized;
        if ((string) $value !== $normalized || $value < self::MIN_POSITION || $value > self::MAX_POSITION) {
            return null;
        }
        return $value;
    }

    /**
     * SQL ORDER BY clause for subject presentation: Primary tags first ordered
     * by position, name, ID; Secondary tags alphabetically by name, ID
     * (ignoring any retained position from prior promotion).
     */
    public static function subjectOrderSql(string $alias = 'tg'): string
    {
        return "CASE WHEN {$alias}.kind = 'primary' THEN 0 ELSE 1 END, "
            . "CASE WHEN {$alias}.kind = 'primary' THEN {$alias}.position ELSE 0 END, "
            . "{$alias}.name ASC, {$alias}.id ASC";
    }
}
