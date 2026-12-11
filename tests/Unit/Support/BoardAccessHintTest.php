<?php

declare(strict_types=1);

namespace Tests\Unit\Support;

use App\Support\BoardAccessHint;
use PHPUnit\Framework\TestCase;

final class BoardAccessHintTest extends TestCase
{
    public function test_every_visibility_and_posting_floor_has_one_sentence(): void
    {
        $expected = [
            'public' => ['user' => 'Public · Any signed-in member can post', 'moderator' => 'Public · Moderators and administrators can post', 'admin' => 'Public · Only administrators can post'],
            'private' => ['user' => 'Private · Space members can post', 'moderator' => 'Private · Moderators and administrators can post', 'admin' => 'Private · Only administrators can post'],
            'hidden' => ['user' => 'Hidden · Members with the link can post', 'moderator' => 'Hidden · Moderators and administrators can post', 'admin' => 'Hidden · Only administrators can post'],
        ];
        foreach ($expected as $visibility => $floors) {
            foreach ($floors as $floor => $sentence) {
                self::assertSame($sentence, BoardAccessHint::for(['visibility' => $visibility, 'post_min_role' => $floor]));
            }
        }
    }

    public function test_unknown_values_read_the_way_board_policy_reads_them(): void
    {
        self::assertSame('Public · Any signed-in member can post', BoardAccessHint::for([]));
        self::assertSame('Public · Any signed-in member can post', BoardAccessHint::for(['visibility' => 'secret', 'post_min_role' => 'owner']));
    }
}
