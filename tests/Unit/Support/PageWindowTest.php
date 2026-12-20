<?php

declare(strict_types=1);

namespace Tests\Unit\Support;

use App\Support\PageWindow;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * The topic pager's window (thread-view audit U5). Wide screens show the first
 * and last pages and the reader's page with its neighbours; a phone shows the
 * first, the last and the reader's page. Neither ever shows "…" for one page.
 */
final class PageWindowTest extends TestCase
{
    /**
     * Encoded items: a page's number ("*" when current), "…" for a gap; a "w"
     * suffix marks an item only wide screens show, a "p" one only phones show.
     *
     * @return iterable<string, array{int, int, string, string, string}>
     */
    public static function windows(): iterable
    {
        yield '1 page' => [1, 1, '1*', '1*', '1*'];
        yield '2 pages at 1' => [2, 1, '1* 2', '1* 2', '1* 2'];
        yield '2 pages at 2' => [2, 2, '1 2*', '1 2*', '1 2*'];
        yield '3 pages at 1' => [3, 1, '1* 2 3', '1* 2 3', '1* 2 3'];
        yield '3 pages at 2' => [3, 2, '1 2* 3', '1 2* 3', '1 2* 3'];
        yield '3 pages at 3' => [3, 3, '1 2 3*', '1 2 3*', '1 2 3*'];

        yield '7 pages at 1' => [7, 1, '1* 2w … 7', '1* 2 … 7', '1* … 7'];
        yield '7 pages at 2' => [7, 2, '1 2* 3w … 7', '1 2* 3 … 7', '1 2* … 7'];
        yield '7 pages at 3' => [7, 3, '1 2 3* 4w … 7', '1 2 3* 4 … 7', '1 2 3* … 7'];
        yield '7 pages at 4' => [7, 4, '1 …p 2w 3w 4* …p 5w 6w 7', '1 2 3 4* 5 6 7', '1 … 4* … 7'];
        yield '7 pages at 5' => [7, 5, '1 … 4w 5* 6 7', '1 … 4 5* 6 7', '1 … 5* 6 7'];
        yield '7 pages at 6' => [7, 6, '1 … 5w 6* 7', '1 … 5 6* 7', '1 … 6* 7'];
        yield '7 pages at 7' => [7, 7, '1 … 6w 7*', '1 … 6 7*', '1 … 7*'];

        yield '22 pages at 1' => [22, 1, '1* 2w … 22', '1* 2 … 22', '1* … 22'];
        yield '22 pages at 2' => [22, 2, '1 2* 3w … 22', '1 2* 3 … 22', '1 2* … 22'];
        yield '22 pages at 3' => [22, 3, '1 2 3* 4w … 22', '1 2 3* 4 … 22', '1 2 3* … 22'];
        yield '22 pages at 4' => [22, 4, '1 …p 2w 3w 4* 5w … 22', '1 2 3 4* 5 … 22', '1 … 4* … 22'];
        yield '22 pages at 12' => [22, 12, '1 … 11w 12* 13w … 22', '1 … 11 12* 13 … 22', '1 … 12* … 22'];
        yield '22 pages at 19' => [22, 19, '1 … 18w 19* …p 20w 21w 22', '1 … 18 19* 20 21 22', '1 … 19* … 22'];
        yield '22 pages at 20' => [22, 20, '1 … 19w 20* 21 22', '1 … 19 20* 21 22', '1 … 20* 21 22'];
        yield '22 pages at 21' => [22, 21, '1 … 20w 21* 22', '1 … 20 21* 22', '1 … 21* 22'];
        yield '22 pages at 22' => [22, 22, '1 … 21w 22*', '1 … 21 22*', '1 … 22*'];
    }

    #[DataProvider('windows')]
    public function test_window_items_and_what_each_width_shows(int $pages, int $page, string $items, string $wide, string $phone): void
    {
        $window = PageWindow::items($page, $pages);

        self::assertSame($items, self::encode($window));
        self::assertSame($wide, self::view($window, 'wide'));
        self::assertSame($phone, self::view($window, 'phone'));
    }

    public function test_a_page_outside_the_topic_is_clamped_to_it(): void
    {
        self::assertSame(self::encode(PageWindow::items(22, 22)), self::encode(PageWindow::items(40, 22)));
        self::assertSame(self::encode(PageWindow::items(1, 22)), self::encode(PageWindow::items(0, 22)));
        self::assertSame('1*', self::encode(PageWindow::items(3, 0)));
    }

    /**
     * Every width shows the first page, the last and the reader's, and a gap
     * wherever pages are missing; a gap always hides at least two pages, and
     * two gaps never stand together.
     */
    public function test_each_width_reads_as_a_complete_strip_for_every_topic_up_to_forty_pages(): void
    {
        for ($pages = 1; $pages <= 40; $pages++) {
            for ($page = 1; $page <= $pages; $page++) {
                foreach (['wide', 'phone'] as $set) {
                    $shown = array_values(array_filter(PageWindow::items($page, $pages), static fn (array $item): bool => $item[$set]));
                    $where = "{$set}, page {$page} of {$pages}";

                    self::assertSame('page', $shown[0]['kind'], $where);
                    self::assertSame(1, $shown[0]['number'], $where);
                    self::assertSame($pages, $shown[array_key_last($shown)]['number'] ?? null, $where);
                    $current = array_values(array_filter($shown, static fn (array $item): bool => !empty($item['current'])));
                    self::assertCount(1, $current, $where);
                    self::assertSame($page, $current[0]['number'], $where);

                    $previous = null;
                    $gapBefore = false;
                    foreach ($shown as $item) {
                        if ($item['kind'] === 'gap') {
                            self::assertFalse($gapBefore, "two gaps together ({$where})");
                            $gapBefore = true;
                            continue;
                        }
                        if ($previous !== null) {
                            $missing = $item['number'] - $previous - 1;
                            self::assertGreaterThanOrEqual(0, $missing, $where);
                            self::assertSame($missing > 0, $gapBefore, "pages {$previous} to {$item['number']} ({$where})");
                            self::assertNotSame(1, $missing, "a gap for one page ({$where})");
                        }
                        $previous = $item['number'];
                        $gapBefore = false;
                    }
                }
            }
        }
    }

    /** @param list<array<string,mixed>> $items */
    private static function encode(array $items): string
    {
        return implode(' ', array_map(static function (array $item): string {
            $text = $item['kind'] === 'gap' ? '…' : $item['number'] . (!empty($item['current']) ? '*' : '');
            if ($item['wide'] && !$item['phone']) {
                $text .= 'w';
            }
            if ($item['phone'] && !$item['wide']) {
                $text .= 'p';
            }
            return $text;
        }, $items));
    }

    /** @param list<array<string,mixed>> $items */
    private static function view(array $items, string $set): string
    {
        $shown = array_filter($items, static fn (array $item): bool => $item[$set]);
        return implode(' ', array_map(
            static fn (array $item): string => $item['kind'] === 'gap' ? '…' : $item['number'] . (!empty($item['current']) ? '*' : ''),
            $shown,
        ));
    }
}
