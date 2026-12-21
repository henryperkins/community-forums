<?php

declare(strict_types=1);

namespace App\Support;

/**
 * Which page links a topic's pager shows (thread-view audit U5).
 *
 * Wide screens show the first and last pages and the reader's page with its
 * neighbours; a phone shows the first, the last and the reader's page. In
 * either set a gap of exactly one page shows that page, so "…" always stands
 * for two pages or more. The phone set is always inside the wide one, so the
 * items are the wide set in order: a page only wide screens show says
 * `phone: false`, and where the wide set has no gap but the phone set does, a
 * phone-only gap follows the phone set's left page.
 */
final class PageWindow
{
    /**
     * @return list<array{kind:'page'|'gap', number?:int, current?:bool, wide:bool, phone:bool}>
     */
    public static function items(int $page, int $pages): array
    {
        $pages = max(1, $pages);
        $page = min($pages, max(1, $page));
        $wide = self::fill([1, $page - 1, $page, $page + 1, $pages], $pages);
        $phone = self::fill([1, $page, $pages], $pages);
        $onPhone = array_fill_keys($phone, true);

        $items = [];
        foreach ($wide as $i => $number) {
            $items[] = ['kind' => 'page', 'number' => $number, 'current' => $number === $page, 'wide' => true, 'phone' => isset($onPhone[$number])];
            $next = $wide[$i + 1] ?? null;
            if ($next === null) {
                continue;
            }
            if ($next - $number > 1) {
                $items[] = ['kind' => 'gap', 'wide' => true, 'phone' => true];
                continue;
            }
            // The wide set runs on without a gap. If the phone set skips
            // pages from here, the phone still needs its "…".
            if (isset($onPhone[$number])) {
                $nextOnPhone = self::nextAfter($phone, $number);
                if ($nextOnPhone !== null && $nextOnPhone - $number > 1 && !self::hasGap($wide, $number, $nextOnPhone)) {
                    $items[] = ['kind' => 'gap', 'wide' => false, 'phone' => true];
                }
            }
        }

        return $items;
    }

    /**
     * The pages in range, sorted, with every one-page gap filled.
     *
     * @param list<int> $numbers
     * @return list<int>
     */
    private static function fill(array $numbers, int $pages): array
    {
        $set = array_values(array_unique(array_filter($numbers, static fn (int $n): bool => $n >= 1 && $n <= $pages)));
        sort($set);
        $filled = [];
        foreach ($set as $i => $number) {
            $filled[] = $number;
            if (isset($set[$i + 1]) && $set[$i + 1] - $number === 2) {
                $filled[] = $number + 1;
            }
        }
        return $filled;
    }

    /** @param list<int> $set */
    private static function nextAfter(array $set, int $number): ?int
    {
        foreach ($set as $candidate) {
            if ($candidate > $number) {
                return $candidate;
            }
        }
        return null;
    }

    /** Whether the wide set leaves pages out somewhere between two of its pages. @param list<int> $set */
    private static function hasGap(array $set, int $from, int $to): bool
    {
        $previous = null;
        foreach ($set as $number) {
            if ($number < $from || $number > $to) {
                continue;
            }
            if ($previous !== null && $number - $previous > 1) {
                return true;
            }
            $previous = $number;
        }
        return false;
    }
}
