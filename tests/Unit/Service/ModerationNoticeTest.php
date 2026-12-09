<?php

declare(strict_types=1);

namespace Tests\Unit\Service;

use App\Service\ModerationService;
use PHPUnit\Framework\TestCase;

final class ModerationNoticeTest extends TestCase
{
    public function test_archived_restore_notice_names_who_can_restore(): void
    {
        self::assertSame(
            'You can restore it after the board is unarchived.',
            ModerationService::replyRestoreNotice(true, true),
        );
        self::assertSame(
            'A moderator with permission can restore it after the board is unarchived.',
            ModerationService::replyRestoreNotice(false, true),
        );
    }
}
