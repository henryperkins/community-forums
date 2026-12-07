<?php

declare(strict_types=1);

namespace Tests\Unit\Support;

use App\Support\SavedFeedFilter;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class SavedFeedFilterTest extends TestCase
{
    public function test_empty_tags_preserve_legacy_bytes_and_numeric_tags_are_canonical(): void
    {
        self::assertSame('{"board_ids":[8,2],"sort":"latest"}', SavedFeedFilter::encode([8, 2], []));
        self::assertSame([], SavedFeedFilter::tagIds(SavedFeedFilter::parse('{"board_ids":[],"sort":"latest"}')));
        self::assertSame([], SavedFeedFilter::tagIds(SavedFeedFilter::parse('{"board_ids":[],"sort":"latest","tag_ids":[]}')));
        foreach ([[8], [9, 8], [10, 1, 9, 8, 2, 8]] as $selection) {
            $expected = array_values(array_unique($selection));
            sort($expected, SORT_NUMERIC);
            $parsed = SavedFeedFilter::parse(SavedFeedFilter::encode([7], $selection));
            self::assertSame($expected, SavedFeedFilter::tagIds($parsed));
            self::assertSame([7], $parsed['board_ids']);
        }
    }

    #[DataProvider('badTags')]
    public function test_malformed_stored_tags_fail_closed(string $tags): void
    {
        self::assertNull(SavedFeedFilter::parse('{"board_ids":[],"sort":"latest","tag_ids":' . $tags . '}'));
    }

    public static function badTags(): iterable
    {
        foreach (['{}', '{"0":5}', 'null', '3', '"3"', '[true]', '["3"]', '[3.0]', '[0]', '[-1]', '[1,1]', '[[1]]', '[1,2,3,4,5,6]'] as $value) {
            yield $value => [$value];
        }
    }

    public function test_unknown_keys_and_invalid_board_filters_stay_unavailable(): void
    {
        foreach (['{"board_ids":[],"sort":"latest","other":1}', '{"sort":"latest","tag_ids":[1]}',
                  '{"board_ids":{},"sort":"latest"}', '{"board_ids":[0],"sort":"latest"}', '{"board_ids":[],"sort":"new"}'] as $value) {
            self::assertNull(SavedFeedFilter::parse($value));
        }
        $this->expectException(\InvalidArgumentException::class);
        SavedFeedFilter::encode([], [1, 2, 3, 4, 5, 6]);
    }
}
