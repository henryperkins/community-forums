<?php

declare(strict_types=1);

/**
 * Console marks browser fixture (ADR 0072, release 4).
 *
 *   php tests/browser/console-marks-fixture.php setup    prints the JSON contract below
 *   php tests/browser/console-marks-fixture.php cleanup  puts the features setting back
 *
 * Setup switches package_registry and server_extensions off, so every tab of
 * the console's Packages area is dark and the area itself is drawn disabled.
 * It first records the `features` setting as it found it, row or no row, under
 * a key of its own; a second setup keeps that first record. Cleanup writes the
 * recorded value back, or takes the row away if there was none, and drops the
 * record. Every write is repeatable.
 *
 * Contract (setup output):
 *   {"admin": "admin@retro.test", "disabled": "Packages"}
 */

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;

const CONSOLE_MARKS_RECORD = 'console_marks_fixture_features';

$command = $argv[1] ?? '';
if (!in_array($command, ['setup', 'cleanup'], true)) {
    fwrite(STDERR, "Usage: php tests/browser/console-marks-fixture.php setup|cleanup\n");
    exit(2);
}

$root = dirname(__DIR__, 2);
require $root . '/vendor/autoload.php';
Env::load($root . '/.env');
$config = Config::fromFile($root . '/config/config.php');
if (!preg_match('/^retroboards_e2e(?:_[a-z0-9_]+)?$/D', (string) $config->get('db.database'))) {
    fwrite(STDERR, "The console marks fixture needs an isolated retroboards_e2e database.\n");
    exit(1);
}
$db = new Database($config->get('db'));

/** A settings row as stored: null when there is no row, else its raw JSON text (which may be null). */
$row = static function (string $key) use ($db): ?array {
    $found = $db->fetch('SELECT `value` FROM settings WHERE `key` = ?', [$key]);

    return $found === null ? null : ['value' => $found['value'] === null ? null : (string) $found['value']];
};
$write = static function (string $key, ?string $value) use ($db): void {
    $db->run(
        'INSERT INTO settings (`key`, `value`, updated_at) VALUES (?, ?, UTC_TIMESTAMP())
         ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), updated_at = UTC_TIMESTAMP()',
        [$key, $value],
    );
};

if ($command === 'cleanup') {
    $db->transaction(function () use ($db, $row, $write): void {
        $record = $row(CONSOLE_MARKS_RECORD);
        if ($record === null) {
            return;
        }
        $found = json_decode((string) $record['value'], true, 512, JSON_THROW_ON_ERROR);
        if (!empty($found['present'])) {
            $write('features', $found['value']);
        } else {
            $db->run("DELETE FROM settings WHERE `key` = 'features'");
        }
        $db->run('DELETE FROM settings WHERE `key` = ?', [CONSOLE_MARKS_RECORD]);
    });
    exit(0);
}

$db->transaction(function () use ($row, $write): void {
    $current = $row('features');
    if ($row(CONSOLE_MARKS_RECORD) === null) {
        $write(CONSOLE_MARKS_RECORD, json_encode(['present' => $current !== null, 'value' => $current['value'] ?? null], JSON_THROW_ON_ERROR));
    }
    $overrides = $current === null || $current['value'] === null ? [] : json_decode($current['value'], true);
    if (!is_array($overrides) || array_is_list($overrides)) {
        $overrides = [];
    }
    $overrides['package_registry'] = false;
    $overrides['server_extensions'] = false;
    $write('features', json_encode($overrides, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));
});

fwrite(STDOUT, json_encode(['admin' => 'admin@retro.test', 'disabled' => 'Packages'], JSON_THROW_ON_ERROR) . "\n");
