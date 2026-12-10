<?php

declare(strict_types=1);

namespace Tests\Unit\Search;

use App\Search\SearchTerms;
use PHPUnit\Framework\TestCase;

final class SearchTermsTest extends TestCase
{
    public function test_keeps_words_full_text_search_indexes(): void
    {
        self::assertSame('accessibility keyboards', SearchTerms::fromNames(['Accessibility', 'Keyboards']));
        self::assertSame('screen readers', SearchTerms::fromNames(['Screen readers', 'screen-readers']));
        self::assertSame('café design', SearchTerms::fromNames(['Café design']));
        self::assertSame('2026 roadmap', SearchTerms::fromNames(['2026 roadmap']));
        self::assertSame('php api', SearchTerms::fromNames(['PHP', 'API']));   // InnoDB indexes 3-character tokens
    }

    public function test_returns_nothing_when_every_word_is_short_or_a_stopword(): void
    {
        // 'Çé' is four bytes but two characters: strlen() would keep it, mb_strlen() drops it.
        foreach ([[], ['AI', 'UI'], ['How', 'About'], ['What is this', 'with'], ['C#', 'Go'], ['Çé']] as $names) {
            self::assertSame('', SearchTerms::fromNames($names), implode(', ', $names));
        }
    }
}
