<?php

declare(strict_types=1);

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;
use App\Repository\SettingRepository;

$root = dirname(__DIR__, 2);
require $root . '/vendor/autoload.php';
$database = getenv('DB_DATABASE');
if (!is_string($database) || !preg_match('/^retroboards_e2e(?:_[a-z0-9_]+)?$/D', $database)) {
    throw new RuntimeException('Select a dedicated browser database.');
}
Env::load($root . '/.env');
$db = new Database(Config::fromFile($root . '/config/config.php')->get('db'));
$settings = new SettingRepository($db);
$action = $argv[1] ?? '';
$db->transaction(function () use ($db, $settings, $action): void {
    $key = 'e2e_public_home_restore';
    if ($action === 'setup') {
        // Preserve missing rows, raw JSON and timestamps, including across an interrupted run.
        $rows = $db->fetchAll("SELECT `key`, `value`, updated_at FROM settings WHERE `key` IN ('public_home', 'features')");
        $db->run('INSERT IGNORE INTO settings (`key`, `value`, updated_at) VALUES (?, ?, UTC_TIMESTAMP())', [
            $key, json_encode($rows, JSON_THROW_ON_ERROR),
        ]);
        $settings->set('public_home', 'boards');
        return;
    }
    $rows = $settings->get($key);
    if ($rows === null) {
        throw new RuntimeException('Missing Public home fixture snapshot.');
    }
    if ($action === 'tags-off') {
        $settings->set('features', array_replace($settings->get('features', []), ['tags' => false]));
        return;
    }
    if ($action !== 'restore') {
        throw new RuntimeException('Unknown Public home fixture action.');
    }
    $db->run("DELETE FROM settings WHERE `key` IN ('public_home', 'features', 'e2e_public_home_restore')");
    foreach ($rows as $row) {
        $db->run('INSERT INTO settings (`key`, `value`, updated_at) VALUES (?, ?, ?)', [
            $row['key'], $row['value'], $row['updated_at'],
        ]);
    }
});
