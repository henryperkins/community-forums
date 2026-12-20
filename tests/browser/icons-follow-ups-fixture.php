<?php

declare(strict_types=1);

/**
 * Status history browser fixture for the icons follow-ups.
 *
 *   php tests/browser/icons-follow-ups-fixture.php setup
 *       prints the JSON contract below
 *   php tests/browser/icons-follow-ups-fixture.php cleanup '<ids JSON>'
 *       takes away the rows setup added
 *
 * Setup adds four rows to the status history of the seed's welcome topic, so
 * its Status history shows each of the forum's own reasons and one a member
 * typed, oldest first:
 *   - Open, recorded with no actor when status history began (phase4_backfill);
 *   - Open to Needs answer by alice, typed "Still checking the venue";
 *   - Needs answer to Solved by the admin (accepted_answer);
 *   - Solved to Open by the admin (accepted_answer_cleared).
 * The topic stays open, as the last row leaves it. The rows feed its Status
 * history only; no counter or notification reads them.
 *
 * Contract (setup output): {"path": "/t/<id>", "ids": [<row id>, ...]}
 */

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;

$command = $argv[1] ?? '';
if (!in_array($command, ['setup', 'cleanup'], true)) {
    fwrite(STDERR, "Usage: php tests/browser/icons-follow-ups-fixture.php setup\n"
        . "       php tests/browser/icons-follow-ups-fixture.php cleanup '<ids JSON>'\n");
    exit(2);
}

$root = dirname(__DIR__, 2);
require $root . '/vendor/autoload.php';
Env::load($root . '/.env');
$config = Config::fromFile($root . '/config/config.php');
if (!preg_match('/^retroboards_e2e(?:_[a-z0-9_]+)?$/D', (string) $config->get('db.database'))) {
    fwrite(STDERR, "The icons follow-ups fixture needs an isolated retroboards_e2e database.\n");
    exit(1);
}
$db = new Database($config->get('db'));

if ($command === 'cleanup') {
    $ids = json_decode($argv[2] ?? '[]', true);
    if (!is_array($ids) || array_filter($ids, static fn ($id): bool => !is_int($id)) !== []) {
        fwrite(STDERR, "Unexpected row ids.\n");
        exit(2);
    }
    if ($ids !== []) {
        $db->run('DELETE FROM thread_status_history WHERE id IN (' . implode(', ', $ids) . ')');
    }
    exit(0);
}

$topic = $db->fetchValue("SELECT id FROM threads WHERE title = 'Welcome to RetroBoards' AND status = 'open' ORDER BY id LIMIT 1");
$admin = $db->fetchValue("SELECT id FROM users WHERE username = 'admin'");
$member = $db->fetchValue("SELECT id FROM users WHERE username = 'alice'");
if (in_array(false, [$topic, $admin, $member], true) || in_array(null, [$topic, $admin, $member], true)) {
    fwrite(STDERR, "Run tests/browser/prepare.sh first: the seed's welcome topic, admin and alice are missing.\n");
    exit(1);
}

$now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
$at = static fn (int $hoursAgo): string => $now->modify("-{$hoursAgo} hours")->format('Y-m-d H:i:s');
$rows = [
    [null, null, 'open', 'phase4_backfill', $at(4)],
    [(int) $member, 'open', 'needs_answer', 'Still checking the venue', $at(3)],
    [(int) $admin, 'needs_answer', 'solved', 'accepted_answer', $at(2)],
    [(int) $admin, 'solved', 'open', 'accepted_answer_cleared', $at(1)],
];
$ids = $db->transaction(static function () use ($db, $topic, $rows): array {
    $ids = [];
    foreach ($rows as [$actor, $previous, $next, $reason, $when]) {
        $ids[] = $db->insert(
            'INSERT INTO thread_status_history (thread_id, actor_id, previous_status, new_status, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)',
            [(int) $topic, $actor, $previous, $next, $reason, $when],
        );
    }
    return $ids;
});

echo json_encode(['path' => '/t/' . (int) $topic, 'ids' => array_map('intval', $ids)], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES), "\n";
