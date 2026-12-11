<?php

declare(strict_types=1);

namespace App\Support;

/**
 * One line under the composer's board picker: who can see the board and who
 * can post in it, from the same two facts BoardPolicy::canPost() reads.
 * Unknown values read the way BoardPolicy reads them: an unknown visibility
 * as public, an unknown posting floor as members.
 */
final class BoardAccessHint
{
    private const SENTENCES = [
        'public' => [
            'user' => 'Public · Any signed-in member can post',
            'moderator' => 'Public · Moderators and administrators can post',
            'admin' => 'Public · Only administrators can post',
        ],
        'private' => [
            'user' => 'Private · Space members can post',
            'moderator' => 'Private · Moderators and administrators can post',
            'admin' => 'Private · Only administrators can post',
        ],
        'hidden' => [
            'user' => 'Hidden · Members with the link can post',
            'moderator' => 'Hidden · Moderators and administrators can post',
            'admin' => 'Hidden · Only administrators can post',
        ],
    ];

    /** @param array<string,mixed> $board */
    public static function for(array $board): string
    {
        $visibility = (string) ($board['visibility'] ?? 'public');
        if ($visibility !== 'private' && $visibility !== 'hidden') {
            $visibility = 'public';
        }
        $floor = (string) ($board['post_min_role'] ?? 'user');
        if ($floor !== 'moderator' && $floor !== 'admin') {
            $floor = 'user';
        }
        return self::SENTENCES[$visibility][$floor];
    }
}
