<?php

declare(strict_types=1);

/**
 * 0088 · Tag taxonomy metadata (ADR 0065): kind, tone and display order on tags.
 *
 * Additive-only columns with safe defaults so existing rows and Release 3
 * inserts keep Secondary / neutral / 0 presentation. Each ALTER TABLE is
 * guarded separately against information_schema.COLUMNS scoped to DATABASE()
 * so an interrupted Vitess/MySQL run converges cleanly on replay.
 */
return new class {
    public function up(\PDO $pdo): void
    {
        if (!$this->columnExists($pdo, 'kind')) {
            $pdo->exec(<<<'SQL'
                ALTER TABLE tags
                  ADD COLUMN kind ENUM('primary','secondary') NOT NULL DEFAULT 'secondary' AFTER visibility
            SQL);
        }

        if (!$this->columnExists($pdo, 'tone')) {
            $pdo->exec(<<<'SQL'
                ALTER TABLE tags
                  ADD COLUMN tone VARCHAR(24) NOT NULL DEFAULT 'neutral' AFTER kind
            SQL);
        }

        if (!$this->columnExists($pdo, 'position')) {
            $pdo->exec(<<<'SQL'
                ALTER TABLE tags
                  ADD COLUMN position INT NOT NULL DEFAULT 0 AFTER tone
            SQL);
        }
    }

    public function down(\PDO $pdo): void
    {
        if ($this->columnExists($pdo, 'position')) {
            $pdo->exec(<<<'SQL'
                ALTER TABLE tags DROP COLUMN position
            SQL);
        }

        if ($this->columnExists($pdo, 'tone')) {
            $pdo->exec(<<<'SQL'
                ALTER TABLE tags DROP COLUMN tone
            SQL);
        }

        if ($this->columnExists($pdo, 'kind')) {
            $pdo->exec(<<<'SQL'
                ALTER TABLE tags DROP COLUMN kind
            SQL);
        }
    }

    private function columnExists(\PDO $pdo, string $column): bool
    {
        $stmt = $pdo->prepare(<<<'SQL'
            SELECT COUNT(*) FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = 'tags'
              AND COLUMN_NAME = :column_name
        SQL);
        $stmt->execute([':column_name' => $column]);
        return (int) $stmt->fetchColumn() > 0;
    }
};
