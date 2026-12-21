<?php

declare(strict_types=1);

// Existing answer codes and member-entered text can be identical. Leave
// earlier rows and inserts from an older application version unattributed.
return new class {
    public function up(\PDO $pdo): void
    {
        if (!$this->hasSource($pdo)) {
            $pdo->exec(<<<'SQL'
                ALTER TABLE thread_status_history
                  ADD COLUMN reason_source ENUM('member','system') NULL DEFAULT NULL AFTER reason
            SQL);
        }
    }

    public function down(\PDO $pdo): void
    {
        if ($this->hasSource($pdo)) {
            $pdo->exec(<<<'SQL'
                ALTER TABLE thread_status_history DROP COLUMN reason_source
            SQL);
        }
    }

    private function hasSource(\PDO $pdo): bool
    {
        return (int) $pdo->query(<<<'SQL'
            SELECT COUNT(*) FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = 'thread_status_history'
              AND COLUMN_NAME = 'reason_source'
        SQL)->fetchColumn() > 0;
    }
};
