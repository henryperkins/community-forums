<?php

declare(strict_types=1);

namespace App\Support;

/**
 * Versioned canonical request fingerprints and content-bound edit bases for
 * discussion writes (new topic, reply, ordinary post edit).
 *
 * The comparison encoding normalizes CRLF/CR to LF, trims topic titles, orders
 * tag IDs via ComposerDraft::tagIds(), and uses JSON_UNESCAPED_SLASHES |
 * JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_LINE_TERMINATORS so the browser's
 * JSON.stringify and PHP produce identical UTF-8 bytes and SHA-256 hex
 * digests without storing raw post text in receipts.
 *
 * Edit bases intentionally hash the EXACT stored Markdown bytes without line-
 * ending normalization so any stored content change invalidates a stale base.
 */
final class SubmissionFingerprint
{
    public const VERSION = 'v1';

    public static function normalizeText(string $text): string
    {
        return str_replace(["\r\n", "\r"], "\n", $text);
    }

    /** Opaque content-bound edit base tied to a post ID and its exact stored Markdown. */
    public static function editBase(int $postId, string $storedBody): string
    {
        return self::VERSION . ':' . hash('sha256', $postId . "\0" . $storedBody);
    }

    public static function isValidEditBase(mixed $value): bool
    {
        return is_string($value) && preg_match('/^v1:[a-f0-9]{64}$/', $value) === 1;
    }

    /** @param array<int,mixed> $tagIds */
    public static function forThread(
        int $boardId,
        string $title,
        string $body,
        array $tagIds,
        bool $isAnonymous,
    ): string {
        return self::hashTuple([
            self::VERSION,
            'thread',
            $boardId,
            trim(self::normalizeText($title)),
            self::normalizeText($body),
            ComposerDraft::tagIds($tagIds),
            $isAnonymous,
        ]);
    }

    public static function forReply(int $threadId, string $body, bool $isAnonymous): string
    {
        return self::hashTuple([
            self::VERSION,
            'reply',
            $threadId,
            self::normalizeText($body),
            $isAnonymous,
        ]);
    }

    public static function forPostEdit(int $postId, string $editBase, string $body): string
    {
        return self::hashTuple([
            self::VERSION,
            'post_edit',
            $postId,
            $editBase,
            self::normalizeText($body),
        ]);
    }

    /** @param list<mixed> $tuple */
    private static function hashTuple(array $tuple): string
    {
        return hash(
            'sha256',
            json_encode($tuple, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_LINE_TERMINATORS | JSON_THROW_ON_ERROR),
        );
    }
}
