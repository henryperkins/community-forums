<?php

declare(strict_types=1);

/**
 * Fluent icon gaps browser fixture (ADR 0060 follow-up, 2026-12-12).
 *
 *   php tests/browser/fluent-icon-gaps-fixture.php setup    prints the JSON contract below
 *   php tests/browser/fluent-icon-gaps-fixture.php cleanup  retires the suite's tag
 *
 * Setup reuses the tag discovery dataset (tag-discovery-fixture.php): the
 * member tagreader@retro.test / password123, the Accessibility and Keyboards
 * tags on "Mobile layout looks great", and an 80-character tag on "Share your
 * favourite keyboard shortcuts". It adds one tag of its own to that second
 * topic, so the long tag is offered as a related tag. Every write is
 * repeatable: the tag is looked up by slug directly, because findBySlug()
 * skips the disabled tag a previous cleanup left.
 *
 * Contract (setup output):
 *   {"member": "tagreader", "topic": "/t/<id>-<slug>",
 *    "related": {"slug", "name"}, "long": {"slug", "name"}}
 */

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;
use App\Repository\TagRepository;

const ICON_GAPS_TAG = 'icon-gaps-evidence';
const ICON_GAPS_LONG_TAG = 'long-navigation-subject';
const ICON_GAPS_TOPIC = 'Share your favourite keyboard shortcuts';

$command = $argv[1] ?? '';
if (!in_array($command, ['setup', 'cleanup'], true)) {
    fwrite(STDERR, "Usage: php tests/browser/fluent-icon-gaps-fixture.php setup|cleanup\n");
    exit(2);
}

$root = dirname(__DIR__, 2);
require $root . '/vendor/autoload.php';
Env::load($root . '/.env');
$config = Config::fromFile($root . '/config/config.php');
if (!preg_match('/^retroboards_e2e(?:_[a-z0-9_]+)?$/D', (string) $config->get('db.database'))) {
    fwrite(STDERR, "The Fluent icon gaps fixture needs an isolated retroboards_e2e database.\n");
    exit(1);
}
$db = new Database($config->get('db'));

if ($command === 'cleanup') {
    $db->transaction(function () use ($db): void {
        $tag = $db->fetchValue('SELECT id FROM tags WHERE slug = ?', [ICON_GAPS_TAG]);
        if ($tag === null || $tag === false) {
            return;
        }
        $db->run('DELETE FROM thread_tags WHERE tag_id = ?', [(int) $tag]);
        $db->run('UPDATE tags SET is_enabled = 0 WHERE id = ?', [(int) $tag]);
    });
    exit(0);
}

// The guarded member, tags and topics this suite reads.
require __DIR__ . '/tag-discovery-fixture.php';

$contract = $db->transaction(function () use ($db): array {
    $admin = (int) $db->fetchValue("SELECT id FROM users WHERE username = 'admin'");
    $tag = $db->fetchValue('SELECT id FROM tags WHERE slug = ?', [ICON_GAPS_TAG]);
    if ($tag === null || $tag === false) {
        $tag = (new TagRepository($db))->create(ICON_GAPS_TAG, 'Icon gaps', null, $admin);
    }
    $db->run('UPDATE tags SET is_enabled = 1 WHERE id = ?', [(int) $tag]);
    $shortcuts = $db->fetchValue('SELECT id FROM threads WHERE title = ? ORDER BY id LIMIT 1', [ICON_GAPS_TOPIC]);
    $db->run(
        'INSERT IGNORE INTO thread_tags (thread_id, tag_id, added_by, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())',
        [(int) $shortcuts, (int) $tag, $admin],
    );
    $topic = $db->fetch("SELECT id, slug FROM threads WHERE title = 'Mobile layout looks great' ORDER BY id LIMIT 1");
    $long = $db->fetch('SELECT slug, name FROM tags WHERE slug = ?', [ICON_GAPS_LONG_TAG]);

    return [
        'member' => 'tagreader',
        'topic' => '/t/' . (int) $topic['id'] . '-' . $topic['slug'],
        'related' => ['slug' => ICON_GAPS_TAG, 'name' => 'Icon gaps'],
        'long' => ['slug' => (string) $long['slug'], 'name' => (string) $long['name']],
    ];
});

echo json_encode($contract, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES), "\n";
