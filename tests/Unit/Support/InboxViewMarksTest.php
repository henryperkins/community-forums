<?php

declare(strict_types=1);

namespace Tests\Unit\Support;

use App\Support\Icons;
use App\Support\InboxView;
use PHPUnit\Framework\TestCase;

/**
 * ADR 0072, release 2: every Inbox view has one mark, from the icon set, kept
 * beside its label in InboxView so the menu and its tests read one vocabulary.
 */
final class InboxViewMarksTest extends TestCase
{
    public function test_every_scope_has_one_mark_from_the_set(): void
    {
        self::assertSame(InboxView::SCOPES, array_keys(InboxView::ICONS));
        foreach (InboxView::ICONS as $scope => $icon) {
            self::assertTrue(Icons::has($icon), $scope . ' draws ' . $icon);
        }
    }
}
