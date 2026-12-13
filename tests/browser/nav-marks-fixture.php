<?php

declare(strict_types=1);

/**
 * Navigation marks browser fixture (ADR 0072, release 2).
 *
 *   php tests/browser/nav-marks-fixture.php setup    prints the JSON contract below
 *   php tests/browser/nav-marks-fixture.php cleanup  takes away everything setup added
 *
 * Run after tests/browser/forum-inbox-fixture.php, against the same
 * DB_DATABASE. Setup gives erestor@retro.test / password123 every kind of row
 * the board rail can draw:
 *   - membership of a private board, "Council chamber";
 *   - a personal folder, "Places I keep", holding a public board
 *     (introductions), the private board and a hidden board, "Quiet room";
 *   - a saved feed, "Valley watch";
 *   - a public board with a long name, "Annals of the Second Age and the
 *     Forging of the Rings", holding one topic erestor has not read.
 * The three boards sit in a category of their own, "The Library", so cleanup
 * can take them away whole and leave the design's dataset as it found it.
 * Every write is repeatable.
 *
 * Contract (setup output):
 *   {"member": "erestor", "folder": "Places I keep", "feed": "Valley watch",
 *    "private": {"slug", "name"}, "hidden": {"slug", "name"},
 *    "long": {"slug", "name", "topic"}}
 */

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;
use App\Repository\BoardFolderRepository;
use App\Repository\BoardMemberRepository;
use App\Repository\SavedFeedRepository;

const NAV_MARKS_CATEGORY = 'The Library';
const NAV_MARKS_FOLDER = 'Places I keep';
const NAV_MARKS_FEED = 'Valley watch';
const NAV_MARKS_TOPIC = 'What the annals say of the Three';
/** slug => [name, visibility] */
const NAV_MARKS_BOARDS = [
    'council-chamber' => ['Council chamber', 'private'],
    'quiet-room' => ['Quiet room', 'hidden'],
    'annals-of-the-second-age' => ['Annals of the Second Age and the Forging of the Rings', 'public'],
];

$command = $argv[1] ?? '';
if (!in_array($command, ['setup', 'cleanup'], true)) {
    fwrite(STDERR, "Usage: php tests/browser/nav-marks-fixture.php setup|cleanup\n");
    exit(2);
}

$root = dirname(__DIR__, 2);
require $root . '/vendor/autoload.php';
Env::load($root . '/.env');
$config = Config::fromFile($root . '/config/config.php');
if (!preg_match('/^retroboards_e2e(?:_[a-z0-9_]+)?$/D', (string) $config->get('db.database'))) {
    fwrite(STDERR, "The navigation marks fixture needs an isolated retroboards_e2e database.\n");
    exit(1);
}
$db = new Database($config->get('db'));

$me = $db->fetchValue("SELECT id FROM users WHERE username = 'erestor'");
if ($me === false || $me === null) {
    fwrite(STDERR, "Run tests/browser/forum-inbox-fixture.php first: it creates erestor.\n");
    exit(1);
}
$me = (int) $me;

if ($command === 'cleanup') {
    $db->transaction(function () use ($db, $me): void {
        $slugs = array_keys(NAV_MARKS_BOARDS);
        $marks = implode(', ', array_fill(0, count($slugs), '?'));
        $boards = array_map('intval', array_column($db->fetchAll("SELECT id FROM boards WHERE slug IN ($marks)", $slugs), 'id'));
        if ($boards !== []) {
            $in = implode(', ', $boards);
            $threads = array_map('intval', array_column($db->fetchAll("SELECT id FROM threads WHERE board_id IN ($in)"), 'id'));
            if ($threads !== []) {
                $topics = implode(', ', $threads);
                // Posts restrict their topic's removal; their own rows cascade.
                $db->run("DELETE FROM notifications WHERE thread_id IN ($topics)");
                $db->run("DELETE FROM posts WHERE thread_id IN ($topics)");
                $db->run("DELETE FROM threads WHERE id IN ($topics)");
            }
            // Memberships, folder entries and board preferences cascade.
            $db->run("DELETE FROM boards WHERE id IN ($in)");
        }
        $db->run('DELETE FROM board_folders WHERE user_id = ? AND name = ?', [$me, NAV_MARKS_FOLDER]);
        $db->run('DELETE FROM saved_feed_filters WHERE user_id = ? AND name = ?', [$me, NAV_MARKS_FEED]);
        $db->run('DELETE FROM categories WHERE name = ? AND NOT EXISTS (SELECT 1 FROM boards WHERE boards.category_id = categories.id)', [NAV_MARKS_CATEGORY]);
    });
    exit(0);
}

$now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
$at = static fn (int $hoursAgo): string => $now->modify("-{$hoursAgo} hours")->format('Y-m-d H:i:s');

$contract = $db->transaction(function () use ($db, $me, $at): array {
    $category = $db->fetchValue('SELECT id FROM categories WHERE name = ?', [NAV_MARKS_CATEGORY]);
    $category = $category === false || $category === null
        ? $db->insert('INSERT INTO categories (name, position) VALUES (?, 30)', [NAV_MARKS_CATEGORY])
        : (int) $category;

    $boardIds = [];
    $position = 0;
    foreach (NAV_MARKS_BOARDS as $slug => [$name, $visibility]) {
        $id = $db->fetchValue('SELECT id FROM boards WHERE slug = ?', [$slug]);
        if ($id === false || $id === null) {
            $id = $db->insert(
                'INSERT INTO boards (category_id, slug, name, description, position, visibility, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [$category, $slug, $name, '', $position, $visibility, $at(600)],
            );
        }
        $db->run(
            'UPDATE boards SET category_id = ?, name = ?, position = ?, visibility = ?, is_archived = 0 WHERE id = ?',
            [$category, $name, $position, $visibility, (int) $id],
        );
        $boardIds[$slug] = (int) $id;
        $position++;
    }

    (new BoardMemberRepository($db))->add($boardIds['council-chamber'], $me, null);

    // The folder lists a public, a private and a hidden board, in that order.
    $folders = new BoardFolderRepository($db);
    $folder = $db->fetchValue('SELECT id FROM board_folders WHERE user_id = ? AND name = ?', [$me, NAV_MARKS_FOLDER]);
    $folder = $folder === false || $folder === null ? $folders->create($me, NAV_MARKS_FOLDER) : (int) $folder;
    $db->run('DELETE FROM board_folder_boards WHERE folder_id = ?', [$folder]);
    $introductions = (int) $db->fetchValue("SELECT id FROM boards WHERE slug = 'introductions'");
    foreach ([$introductions, $boardIds['council-chamber'], $boardIds['quiet-room']] as $boardId) {
        $folders->addBoard($folder, $boardId);
    }

    $valley = (int) $db->fetchValue("SELECT id FROM boards WHERE slug = 'the-valley'");
    $feed = $db->fetchValue('SELECT id FROM saved_feed_filters WHERE user_id = ? AND name = ?', [$me, NAV_MARKS_FEED]);
    if ($feed === false || $feed === null) {
        (new SavedFeedRepository($db))->create(
            $me,
            NAV_MARKS_FEED,
            json_encode(['board_ids' => [$valley], 'sort' => 'latest'], JSON_THROW_ON_ERROR),
            false,
        );
    }

    // One topic on the long board, by someone else, that erestor has not read.
    $long = $boardIds['annals-of-the-second-age'];
    $author = (int) $db->fetchValue("SELECT id FROM users WHERE username = 'glorfindel'");
    $topic = $db->fetchValue('SELECT id FROM threads WHERE board_id = ? AND title = ?', [$long, NAV_MARKS_TOPIC]);
    if ($topic === false || $topic === null) {
        $topic = $db->insert(
            'INSERT INTO threads (board_id, user_id, title, slug, created_at, last_post_at) VALUES (?, ?, ?, ?, ?, ?)',
            [$long, $author, NAV_MARKS_TOPIC, 'what-the-annals-say-of-the-three', $at(30), $at(30)],
        );
        $body = 'The annals give the Three a chapter of their own, and the chapter is shorter than the legend.';
        $post = $db->insert(
            'INSERT INTO posts (thread_id, user_id, body, body_html, is_op, created_at) VALUES (?, ?, ?, ?, 1, ?)',
            [(int) $topic, $author, $body, '<p>' . $body . '</p>', $at(30)],
        );
        $db->run('UPDATE threads SET last_post_id = ?, last_post_user_id = ? WHERE id = ?', [$post, $author, (int) $topic]);
    }
    $topic = (int) $topic;
    $db->run('DELETE FROM thread_user WHERE user_id = ? AND thread_id = ?', [$me, $topic]);
    $db->run('UPDATE boards SET thread_count = 1, post_count = 1, last_thread_id = ?, last_post_at = ? WHERE id = ?', [$topic, $at(30), $long]);

    return [
        'member' => 'erestor',
        'folder' => NAV_MARKS_FOLDER,
        'feed' => NAV_MARKS_FEED,
        'private' => ['slug' => 'council-chamber', 'name' => NAV_MARKS_BOARDS['council-chamber'][0]],
        'hidden' => ['slug' => 'quiet-room', 'name' => NAV_MARKS_BOARDS['quiet-room'][0]],
        'long' => ['slug' => 'annals-of-the-second-age', 'name' => NAV_MARKS_BOARDS['annals-of-the-second-age'][0], 'topic' => $topic],
    ];
});

fwrite(STDOUT, json_encode($contract, JSON_THROW_ON_ERROR) . "\n");
