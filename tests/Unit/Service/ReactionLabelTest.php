<?php

declare(strict_types=1);

namespace Tests\Unit\Service;

use App\Service\ReactionService;
use PHPUnit\Framework\TestCase;

final class ReactionLabelTest extends TestCase
{
    public function test_shipped_glyphs_use_plain_names(): void
    {
        self::assertSame('Commend', ReactionService::label('👍'));
        // Owner decision 6: the three council words became plain ones; the stored glyphs did not change.
        self::assertSame('Fire', ReactionService::label('🔥'));
        self::assertSame('Agree', ReactionService::label('💯'));
        self::assertSame('Insightful', ReactionService::label('👀'));
        self::assertSame('Laugh', ReactionService::label('😂'));
    }

    public function test_custom_shortcodes_become_words_and_unknown_glyphs_stay(): void
    {
        self::assertSame('Mallorn leaf', ReactionService::label(':mallorn_leaf:'));
        self::assertSame('✦', ReactionService::label('✦'));
    }
}
