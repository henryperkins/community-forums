<?php

declare(strict_types=1);

namespace App\Core;

/**
 * One-shot flash messages carried in a short-lived cookie so they survive a
 * PRG redirect for both guests and authenticated users (no DB session needed).
 */
final class Flash
{
    private const COOKIE = 'rb_flash';

    private ?string $pending = null;
    private ?string $current = null;
    private ?string $pendingTarget = null;
    private ?string $currentTarget = null;
    private bool $pendingError = false;
    private bool $currentError = false;

    public function __construct(private bool $secure)
    {
    }

    public function load(Request $request): void
    {
        $value = $request->cookie(self::COOKIE);
        $this->current = $value !== null && $value !== '' ? $value : null;
        $this->currentTarget = null;
        $this->currentError = false;
        if ($this->current !== null && str_starts_with($this->current, '{')) {
            $payload = json_decode($this->current, true);
            if (is_string($payload['message'] ?? null) && is_string($payload['target'] ?? null)) {
                $this->current = $payload['message'];
                $this->currentTarget = $payload['target'];
                $this->currentError = ($payload['error'] ?? false) === true;
            }
        }
    }

    public function current(): ?string
    {
        return $this->current;
    }

    public function target(): ?string
    {
        return $this->currentTarget;
    }

    public function isError(): bool
    {
        return $this->currentError;
    }

    public function add(string $message, ?string $target = null, bool $error = false): void
    {
        $this->pending = $message;
        $this->pendingTarget = $target;
        $this->pendingError = $error;
    }

    public function commit(Response $response): void
    {
        if ($this->pending !== null) {
            $value = $this->pendingTarget === null ? $this->pending : json_encode([
                'message' => $this->pending,
                'target' => $this->pendingTarget,
                'error' => $this->pendingError,
            ], JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE);
            $response->setCookie(self::COOKIE, $value, time() + 60, '/', $this->secure, true, 'Lax');
        } elseif ($this->current !== null) {
            // Shown this request; clear it so it doesn't repeat.
            $response->forgetCookie(self::COOKIE, $this->secure);
        }
    }
}
