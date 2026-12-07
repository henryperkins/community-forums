<?php

declare(strict_types=1);

namespace App\Support;

use App\Core\HttpException;
use App\Core\NotFoundException;
use App\Repository\TagRepository;

/** A public subject intersection, ordered by canonical slug for stable links. */
final readonly class TagFilter
{
    public const MAX_TAGS = 5;

    /** @param list<array<string,mixed>> $tags */
    private function __construct(public array $tags)
    {
    }

    public static function resolve(TagRepository $repository, string $tag = '', string $tags = '', bool $ignoreMissing = false): self
    {
        // The native add form submits its new choice alongside the existing CSV.
        $slugs = array_unique(array_map('trim', explode(',', strtolower($tags . ',' . $tag))));
        $resolved = [];
        foreach ($slugs as $slug) {
            if ($slug === '') {
                continue;
            }
            $row = $repository->findBySlug($slug);
            if ($row === null) {
                if ($ignoreMissing) {
                    continue;
                }
                throw new NotFoundException('Tag not found.');
            }
            $resolved[$row['slug']] = $row;
            if (count($resolved) > self::MAX_TAGS) {
                throw new HttpException(400, 'Choose up to five tags to filter by.');
            }
        }
        ksort($resolved, SORT_STRING);
        return new self(array_values($resolved));
    }

    /** @return list<int> */
    public function ids(): array
    {
        return array_map('intval', array_column($this->tags, 'id'));
    }

    /** @return array<string,string> */
    public function query(): array
    {
        return self::queryForSlugs(array_column($this->tags, 'slug'));
    }

    /** @param list<string> $slugs Already resolved public slugs. @return array<string,string> */
    public static function queryForSlugs(array $slugs): array
    {
        $slugs = array_values(array_unique($slugs));
        sort($slugs, SORT_STRING);
        return match (count($slugs)) {
            0 => [],
            1 => ['tag' => $slugs[0]],
            default => ['tags' => implode(',', $slugs)],
        };
    }

    /** Keep the tag list readable while fully encoding search text and nested return URLs. */
    public static function url(string $path, array $query): string
    {
        $pairs = [];
        foreach ($query as $key => $value) {
            $pair = http_build_query([$key => $value], '', '&', PHP_QUERY_RFC3986);
            if ($pair !== '') {
                $pairs[] = $key === 'tags' ? str_replace('%2C', ',', $pair) : $pair;
            }
        }
        return $pairs === [] ? $path : $path . '?' . implode('&', $pairs);
    }
}
