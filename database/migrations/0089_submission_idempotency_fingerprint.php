<?php

declare(strict_types=1);

/**
 * 0089 · Durable request fingerprint on submission_idempotency.
 *
 * Adds nullable request_fingerprint CHAR(64) so new-topic, reply and ordinary
 * post-edit retries can verify that a reused submission key matches the same
 * authorized destination and semantic payload before replaying or issuing a
 * completion receipt. Legacy rows keep NULL and remain readable.
 *
 * Guarded against information_schema.COLUMNS scoped to DATABASE() so an
 * interrupted Vitess/MySQL run converges cleanly on replay.
 */
return new class {
    public function up(\PDO $pdo): void
    {
        if (!$this->columnExists($pdo, 'request_fingerprint')) {
            $pdo->exec(<<<'SQL'
                ALTER TABLE submission_idempotency
                  ADD COLUMN request_fingerprint CHAR(64) NULL DEFAULT NULL AFTER result_id
            SQL);
        }
    }

    public function down(\PDO $pdo): void
    {
        if ($this->columnExists($pdo, 'request_fingerprint')) {
            $pdo->exec(<<<'SQL'
                ALTER TABLE submission_idempotency DROP COLUMN request_fingerprint
            SQL);
        }
    }

    private function columnExists(\PDO $pdo, string $column): bool
    {
        $stmt = $pdo->prepare(<<<'SQL'
            SELECT COUNT(*) FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = 'submission_idempotency'
              AND COLUMN_NAME = :column_name
        SQL);
        $stmt->execute([':column_name' => $column]);
        return (int) $stmt->fetchColumn() > 0;
    }
};
