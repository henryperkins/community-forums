<?php

declare(strict_types=1);

namespace App\Core;

use RuntimeException;

/**
 * Raised when an ordinary post edit cannot commit against the displayed version
 * (stale edit_base, missing/invalid edit_base from an older form, or reused
 * idempotency key with a mismatched/unprovable payload).
 *
 * Like ValidationException, the HTTP kernel does not catch this: the owning
 * controller rechecks read access through ThreadReadService and renders an
 * HTTP 409 comparison/review response preserving the member's correction.
 */
final class EditConflictException extends RuntimeException
{
    public const REASON_STALE_BASE = 'stale_base';
    public const REASON_MISSING_BASE = 'missing_base';
    public const REASON_INVALID_BASE = 'invalid_base';
    public const REASON_KEY_MISMATCH = 'key_mismatch';

    public function __construct(public readonly string $reason)
    {
        parent::__construct(match ($reason) {
            self::REASON_MISSING_BASE => 'Review the current published post before saving your correction.',
            self::REASON_INVALID_BASE => 'Could not verify which version of this post you edited. Review the current published post before saving.',
            self::REASON_KEY_MISMATCH => 'This edit could not be confirmed as a repeat of an earlier save. Review the current published post and your correction before saving.',
            default => 'This post changed while you were editing. Review the current published post before saving.',
        });
    }
}
