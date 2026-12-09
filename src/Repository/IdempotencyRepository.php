<?php

declare(strict_types=1);

namespace App\Repository;

use App\Core\Database;
use PDOException;

/**
 * At-most-once submission keys (P3-03). A composer submit carries a client
 * idempotency token; the first commit records (user, hashed key) → result here
 * in the same transaction. A duplicate (double-click, retry, browser resend)
 * collides on the unique key and replays the original matching-context result
 * instead of applying the logical write twice (PHASE_3_PLAN §8.5).
 */
final class IdempotencyRepository
{
    public const MAX_KEY_BYTES = 200;

    public function __construct(private Database $db)
    {
    }

    /** Normalize a raw client token; null/blank/oversize tokens disable idempotency. */
    public static function normalizeRawKey(mixed $token): ?string
    {
        if (!is_string($token)) {
            return null;
        }
        $token = trim($token);
        if ($token === '' || strlen($token) > self::MAX_KEY_BYTES) {
            return null;
        }
        return $token;
    }

    /** Hash a raw client token; null/blank/oversize tokens disable idempotency. */
    public function hash(mixed $token): ?string
    {
        $normalized = self::normalizeRawKey($token);
        return $normalized === null ? null : hash('sha256', $normalized);
    }

    /** @return array{result_type:string,result_id:int}|null */
    public function find(int $userId, string $hashedKey): ?array
    {
        $row = $this->findClaim($userId, $hashedKey);
        if ($row === null) {
            return null;
        }
        return ['result_type' => $row['result_type'], 'result_id' => $row['result_id']];
    }

    /** @return array{context:string,result_type:string,result_id:int}|null */
    public function findWithContext(int $userId, string $hashedKey): ?array
    {
        $row = $this->findClaim($userId, $hashedKey);
        if ($row === null) {
            return null;
        }
        return [
            'context' => $row['context'],
            'result_type' => $row['result_type'],
            'result_id' => $row['result_id'],
        ];
    }

    /** @return array{context:string,result_type:string,result_id:int,request_fingerprint:?string}|null */
    public function findClaim(int $userId, string $hashedKey, bool $forUpdate = false): ?array
    {
        $row = $this->db->fetch(
            'SELECT context, result_type, result_id, request_fingerprint
             FROM submission_idempotency
             WHERE user_id = ? AND idem_key = ?' . ($forUpdate ? ' FOR UPDATE' : ''),
            [$userId, $hashedKey],
        );
        if ($row === null) {
            return null;
        }
        return [
            'context' => (string) $row['context'],
            'result_type' => (string) $row['result_type'],
            'result_id' => (int) $row['result_id'],
            'request_fingerprint' => is_string($row['request_fingerprint'] ?? null) && $row['request_fingerprint'] !== ''
                ? $row['request_fingerprint']
                : null,
        ];
    }

    /**
     * Record the result. Returns false if the key already existed (a concurrent
     * duplicate won the race), letting the caller replay instead.
     */
    public function record(
        int $userId,
        string $hashedKey,
        string $context,
        string $resultType,
        int $resultId,
        ?string $requestFingerprint = null,
        bool $rethrowLockContention = false,
    ): bool {
        try {
            $this->db->run(
                'INSERT INTO submission_idempotency (user_id, idem_key, context, result_type, result_id, request_fingerprint, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())',
                [$userId, $hashedKey, $context, $resultType, $resultId, $requestFingerprint],
            );
            return true;
        } catch (PDOException $e) {
            if ($this->isDuplicateKey($e)) {
                return false;
            }
            // The dedup design relies on a blocking INSERT against the winner's
            // still-uncommitted unique-key row. Under contention that can surface
            // as a lock-wait timeout / deadlock instead of a clean 1062. Callers
            // with their own deadlock retry loop ask to rethrow so an unrelated
            // deadlock retries as a fresh write instead of a lost duplicate race.
            if (!$rethrowLockContention && $this->isLockContention($e)) {
                return false;
            }
            throw $e;
        }
    }

    /** Delete keys older than $days (housekeeping). */
    public function purgeOlderThan(int $days): int
    {
        $cutoff = gmdate('Y-m-d H:i:s', time() - $days * 86400);
        return $this->db->run('DELETE FROM submission_idempotency WHERE created_at < ?', [$cutoff])->rowCount();
    }

    private function isDuplicateKey(PDOException $e): bool
    {
        return ($e->errorInfo[1] ?? null) === 1062;
    }

    /** MySQL lock-wait timeout (1205) or deadlock (1213). */
    private function isLockContention(PDOException $e): bool
    {
        return in_array($e->errorInfo[1] ?? null, [1205, 1213], true);
    }
}
