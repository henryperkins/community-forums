<?php

declare(strict_types=1);

namespace Tests\Unit\Support;

use App\Support\InboxView;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Beside the reading pane the Inbox's line is as wide as its list (ADR 0078).
 * When the view's name and its count need the room, the order gives up its full
 * words: "Newest" for "Newest first".
 */
final class InboxViewShortOrderTest extends TestCase
{
    /**
     * For each order, the last count that leaves its full words room beside a
     * view's name. Null when the name alone takes too much, whatever the count.
     *
     * @return iterable<string, array{string, string, ?int}>
     */
    public static function lastCountsWithFullWords(): iterable
    {
        yield 'Mine, latest activity' => ['mine', 'active', 99999];
        yield 'Unread, latest activity' => ['unread', 'active', 999];
        yield 'For You, latest activity' => ['for_you', 'active', 99];
        yield 'Assigned, latest activity' => ['assigned', 'active', 9];
        yield 'Decisions, latest activity' => ['decisions', 'active', null];
        yield 'Needs Answer, latest activity' => ['needs_answer', 'active', null];

        yield 'Mine, newest first' => ['mine', 'newest', 999999];
        yield 'Unread, newest first' => ['unread', 'newest', 9999];
        yield 'For You, newest first' => ['for_you', 'newest', 999];
        yield 'Decisions, newest first' => ['decisions', 'newest', 9];
        yield 'Needs Answer, newest first' => ['needs_answer', 'newest', null];

        yield 'Mine, most commended' => ['mine', 'commended', 99];
        yield 'Unread, most commended' => ['unread', 'commended', null];
        yield 'For You, most commended' => ['for_you', 'commended', null];
    }

    #[DataProvider('lastCountsWithFullWords')]
    public function test_the_order_keeps_its_full_words_up_to_this_count(string $scope, string $order, ?int $last): void
    {
        if ($last === null) {
            self::assertTrue(InboxView::needsShortOrder($scope, $order, 0));
            return;
        }

        self::assertFalse(InboxView::needsShortOrder($scope, $order, 0));
        self::assertFalse(InboxView::needsShortOrder($scope, $order, $last));
        self::assertTrue(InboxView::needsShortOrder($scope, $order, $last + 1));
    }

    public function test_every_order_has_shorter_words_to_fall_back_on(): void
    {
        self::assertSame(InboxView::ORDERS, array_keys(InboxView::ORDER_LABELS));
        foreach (InboxView::ORDER_LABELS as $order => $label) {
            self::assertLessThan(mb_strlen($label['full']), mb_strlen($label['short']), $order);
        }
    }
}
