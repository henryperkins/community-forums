<?php

declare(strict_types=1);

namespace App\Support;

/** UTC fallback labels. The browser relabels these exact instants in its zone. */
final class DmTime
{
    public static function timestamp(?string $value): int
    {
        return $value === null || $value === '' ? 0 : (strtotime($value . ' UTC') ?: 0);
    }

    public static function iso(?string $value): string
    {
        return gmdate('Y-m-d\TH:i:s\Z', self::timestamp($value));
    }

    /**
     * 'clock' and 'day' are the parts of a conversation's own dates. 'relative'
     * is a row's time in words; 'short' is the same time in a phone's row
     * ("54m", "3d"), drawn beside the words that a screen reader is read.
     */
    public static function label(?string $value, string $mode = 'relative'): string
    {
        $at = self::timestamp($value);
        if ($at === 0) { return ''; }
        if ($mode === 'clock') { return gmdate('H:i', $at); }
        $days = (int) ((strtotime(gmdate('Y-m-d') . ' UTC') - strtotime(gmdate('Y-m-d', $at) . ' UTC')) / 86400);
        $date = gmdate(gmdate('Y', $at) === gmdate('Y') ? 'M j' : 'M j, Y', $at);
        if ($mode === 'day') { return $days === 0 ? 'Today' : ($days === 1 ? 'Yesterday' : $date); }
        $age = max(0, time() - $at);
        if ($mode === 'short') {
            if ($age < 60) { return 'now'; }
            if ($age < 3600) { return intdiv($age, 60) . 'm'; }
            if ($age < 86400) { return intdiv($age, 3600) . 'h'; }
            return $days < 7 ? $days . 'd' : $date;
        }
        if ($age < 60) { return 'just now'; }
        if ($age < 3600) { $n = (int) floor($age / 60); return $n . ' minute' . ($n === 1 ? '' : 's') . ' ago'; }
        if ($days === 0) { $n = (int) floor($age / 3600); return $n . ' hour' . ($n === 1 ? '' : 's') . ' ago'; }
        if ($days === 1) { return 'yesterday'; }
        if ($days < 7) { return $days . ' days ago'; }
        return $date;
    }
}
