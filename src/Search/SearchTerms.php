<?php

declare(strict_types=1);

namespace App\Search;

/**
 * Search words built from tag names, kept only when MySQL FULLTEXT can match
 * them. Every table is InnoDB, whose `innodb_ft_min_token_size` defaults to 3,
 * and SearchQuery accepts 3-character searches; InnoDB also ignores its
 * default stopwords. A name made only of short words or stopwords therefore
 * yields '', so the empty-intersection panel never links to a search that is
 * guaranteed to find nothing.
 */
final class SearchTerms
{
    public const MIN_LENGTH = 3;

    /** INFORMATION_SCHEMA.INNODB_FT_DEFAULT_STOPWORD */
    private const STOPWORDS = [
        'a', 'about', 'an', 'are', 'as', 'at', 'be', 'by', 'com', 'de', 'en', 'for', 'from', 'how', 'i', 'in', 'is',
        'it', 'la', 'of', 'on', 'or', 'that', 'the', 'this', 'to', 'was', 'what', 'when', 'where', 'who', 'will',
        'with', 'und', 'www',
    ];

    /** @param list<string> $names */
    public static function fromNames(array $names): string
    {
        $terms = [];
        foreach ($names as $name) {
            $tokens = preg_split('/[^\p{L}\p{N}]+/u', mb_strtolower((string) $name), -1, PREG_SPLIT_NO_EMPTY);
            foreach ($tokens === false ? [] : $tokens as $token) {
                if (mb_strlen($token) >= self::MIN_LENGTH && !in_array($token, self::STOPWORDS, true)) {
                    $terms[$token] = true;
                }
            }
        }
        return implode(' ', array_keys($terms));
    }
}
