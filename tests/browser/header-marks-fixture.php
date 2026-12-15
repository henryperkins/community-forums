<?php

declare(strict_types=1);

/**
 * Header marks browser fixture (ADR 0072, release 3).
 *
 *   php tests/browser/header-marks-fixture.php setup
 *       prints the JSON contract below
 *   php tests/browser/header-marks-fixture.php cleanup [<appearance JSON>]
 *       takes away everything setup added, and merges setup's appearance back
 *
 * Run after tests/browser/forum-inbox-fixture.php, against the same
 * DB_DATABASE. Setup adds, in a category of its own, "The Reading Room":
 *   - a private board, "Warden's study", with erestor@retro.test a member;
 *   - a hidden board, "Back stair";
 *   - an archived public board, "Old records";
 *   - a public board, "Counting house", holding one open topic erestor wrote,
 *     with one reply from glorfindel, which erestor watches at Instant and has
 *     hidden from his Inbox until a date nine days ahead.
 * The topic's stored reply count is set to 1234, not the one reply it holds,
 * so its byline carries a four-digit count: a repair would set it back to 1.
 * Its status history holds one change, from Needs answer to Open by erestor,
 * so a guest's header shows Status history while the topic stays open
 * (release 4); the row goes with its topic.
 * Setup also reports, as "topics", the ids of three of the design's topics,
 * found as forum-inbox-fixture.php finds them: by title, the lowest id. A
 * fixture that creates topics before the dataset exists moves those ids.
 * As "appearance" it reports erestor's stored theme, density and icon size,
 * null where unset, before the spec changes them.
 * Cleanup takes the category away whole and leaves the design's dataset as it
 * found it. Given setup's "appearance" as JSON, it merges it back into
 * erestor's preferences, where null takes the key away. Every write is
 * repeatable.
 *
 * Contract (setup output):
 *   {"member": "erestor", "private": {"slug", "name"}, "hidden": {"slug", "name"},
 *    "archived": {"slug", "name"}, "tally": {"slug", "topic", "path"},
 *    "topics": {"decision", "conduct", "retention"},
 *    "appearance": {"theme", "density", "icon_size"}}
 */

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;
use App\Repository\BoardMemberRepository;
use App\Repository\SubscriptionRepository;
use App\Repository\ThreadUserRepository;
use App\Repository\UserPreferenceRepository;
use App\Support\PreferenceSchema;

const HEADER_MARKS_CATEGORY = 'The Reading Room';
const HEADER_MARKS_TOPIC = 'A tally of the storehouse ledgers';
const HEADER_MARKS_TOPIC_SLUG = 'a-tally-of-the-storehouse-ledgers';
const HEADER_MARKS_REPLY_COUNT = 1234;
/** slug => [name, visibility, archived] */
const HEADER_MARKS_BOARDS = [
    'wardens-study' => ["Warden's study", 'private', false],
    'back-stair' => ['Back stair', 'hidden', false],
    'old-records' => ['Old records', 'public', true],
    'counting-house' => ['Counting house', 'public', false],
];
/** role => [board slug, title]: the design's topics, from tests/browser/forum-inbox-fixture.php's list */
const HEADER_MARKS_DATASET_TOPICS = [
    'decision' => ['the-archive', 'Where should ratified decisions live once the council has spoken?'],
    'conduct' => ['announcements', 'Council conduct — read before posting'],
    'retention' => ['audit-trails', 'Retention windows for anonymised IPs'],
];

$command = $argv[1] ?? '';
if (!in_array($command, ['setup', 'cleanup'], true)) {
    fwrite(STDERR, "Usage: php tests/browser/header-marks-fixture.php setup\n"
        . "       php tests/browser/header-marks-fixture.php cleanup [<appearance JSON>]\n");
    exit(2);
}

$root = dirname(__DIR__, 2);
require $root . '/vendor/autoload.php';
Env::load($root . '/.env');
$config = Config::fromFile($root . '/config/config.php');
if (!preg_match('/^retroboards_e2e(?:_[a-z0-9_]+)?$/D', (string) $config->get('db.database'))) {
    fwrite(STDERR, "The header marks fixture needs an isolated retroboards_e2e database.\n");
    exit(1);
}
$db = new Database($config->get('db'));

$me = $db->fetchValue("SELECT id FROM users WHERE username = 'erestor'");
$other = $db->fetchValue("SELECT id FROM users WHERE username = 'glorfindel'");
if ($me === false || $me === null || $other === false || $other === null) {
    fwrite(STDERR, "Run tests/browser/forum-inbox-fixture.php first: it creates erestor and glorfindel.\n");
    exit(1);
}
$me = (int) $me;
$other = (int) $other;

// The appearance the spec sets on erestor, key => the values cleanup takes back.
$appearanceValues = [
    'theme' => ['system', 'light', 'dark'],
    'density' => ['comfortable', 'compact'],
    'icon_size' => PreferenceSchema::ICON_SIZES,
];

if ($command === 'cleanup') {
    // Setup's appearance, when given: some of those keys, each null or an allowed value.
    $appearance = isset($argv[2]) ? json_decode($argv[2], true) : [];
    $valid = is_array($appearance) && array_diff_key($appearance, $appearanceValues) === [];
    foreach ($valid ? $appearance : [] as $key => $value) {
        if ($value !== null && !in_array($value, $appearanceValues[$key], true)) {
            $valid = false;
        }
    }
    if (!$valid) {
        fwrite(STDERR, "Unexpected appearance snapshot.\n");
        exit(2);
    }
    $db->transaction(function () use ($db, $me, $appearance): void {
        $slugs = array_keys(HEADER_MARKS_BOARDS);
        $marks = implode(', ', array_fill(0, count($slugs), '?'));
        $boards = array_map('intval', array_column($db->fetchAll("SELECT id FROM boards WHERE slug IN ($marks)", $slugs), 'id'));
        if ($boards !== []) {
            $in = implode(', ', $boards);
            $threads = array_map('intval', array_column($db->fetchAll("SELECT id FROM threads WHERE board_id IN ($in)"), 'id'));
            if ($threads !== []) {
                $topics = implode(', ', $threads);
                // Posts restrict their topic's removal; the topic's own rows cascade.
                $db->run("DELETE FROM subscriptions WHERE target_type = 'thread' AND target_id IN ($topics)");
                $db->run("DELETE FROM notifications WHERE thread_id IN ($topics)");
                $db->run("DELETE FROM posts WHERE thread_id IN ($topics)");
                $db->run("DELETE FROM threads WHERE id IN ($topics)");
            }
            $db->run("DELETE FROM subscriptions WHERE target_type = 'board' AND target_id IN ($in)");
            // Memberships and board preferences cascade.
            $db->run("DELETE FROM boards WHERE id IN ($in)");
        }
        $db->run('DELETE FROM categories WHERE name = ? AND NOT EXISTS (SELECT 1 FROM boards WHERE boards.category_id = categories.id)', [HEADER_MARKS_CATEGORY]);
        // erestor's appearance as setup found it: null takes the key away.
        if ($appearance !== []) {
            (new UserPreferenceRepository($db))->merge($me, $appearance);
        }
    });
    exit(0);
}

$now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
$at = static fn (int $hoursAgo): string => $now->modify("-{$hoursAgo} hours")->format('Y-m-d H:i:s');
$until = $now->modify('+9 days')->setTime(9, 0)->format('Y-m-d H:i:s');

// The topics forum-inbox-fixture.php has just updated, found as it finds them:
// by title alone, the lowest id. thread-view-fixture.php gives a second topic
// the decision's title on the same board, so the board cannot tell them apart.
$topics = [];
foreach (HEADER_MARKS_DATASET_TOPICS as $role => [$expected, $title]) {
    $found = $db->fetch(
        'SELECT t.id, b.slug FROM threads t JOIN boards b ON b.id = t.board_id WHERE t.title = ? ORDER BY t.id LIMIT 1',
        [$title],
    );
    if ($found === null) {
        fwrite(STDERR, "Run tests/browser/forum-inbox-fixture.php first: it creates the design's topics.\n");
        exit(1);
    }
    if ($found['slug'] !== $expected) {
        fwrite(STDERR, "The design's {$role} topic is on {$found['slug']}, not {$expected}.\n");
        exit(1);
    }
    $topics[$role] = (int) $found['id'];
}

// erestor's appearance before the spec changes it, for cleanup to merge back.
$stored = (new UserPreferenceRepository($db))->get($me);
$appearance = [];
foreach (array_keys($appearanceValues) as $key) {
    $appearance[$key] = $stored[$key] ?? null;
}

$contract = $db->transaction(function () use ($db, $me, $other, $at, $until, $topics, $appearance): array {
    $category = $db->fetchValue('SELECT id FROM categories WHERE name = ?', [HEADER_MARKS_CATEGORY]);
    $category = $category === false || $category === null
        ? $db->insert('INSERT INTO categories (name, position) VALUES (?, 31)', [HEADER_MARKS_CATEGORY])
        : (int) $category;

    $boardIds = [];
    $position = 0;
    foreach (HEADER_MARKS_BOARDS as $slug => [$name, $visibility, $archived]) {
        $id = $db->fetchValue('SELECT id FROM boards WHERE slug = ?', [$slug]);
        if ($id === false || $id === null) {
            $id = $db->insert(
                'INSERT INTO boards (category_id, slug, name, description, position, visibility, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [$category, $slug, $name, '', $position, $visibility, $at(600)],
            );
        }
        $db->run(
            'UPDATE boards SET category_id = ?, name = ?, position = ?, visibility = ?, is_archived = ? WHERE id = ?',
            [$category, $name, $position, $visibility, $archived ? 1 : 0, (int) $id],
        );
        $boardIds[$slug] = (int) $id;
        $position++;
    }

    (new BoardMemberRepository($db))->add($boardIds['wardens-study'], $me, null);

    // The tally: erestor's open topic, one reply from glorfindel, a four-digit stored count.
    $house = $boardIds['counting-house'];
    $topic = $db->fetchValue('SELECT id FROM threads WHERE board_id = ? AND title = ?', [$house, HEADER_MARKS_TOPIC]);
    if ($topic === false || $topic === null) {
        $topic = $db->insert(
            'INSERT INTO threads (board_id, user_id, title, slug, created_at, last_post_at) VALUES (?, ?, ?, ?, ?, ?)',
            [$house, $me, HEADER_MARKS_TOPIC, HEADER_MARKS_TOPIC_SLUG, $at(50), $at(50)],
        );
        $opening = 'Every ledger in the storehouse, counted twice and set down once.';
        $db->insert(
            'INSERT INTO posts (thread_id, user_id, body, body_html, is_op, created_at) VALUES (?, ?, ?, ?, 1, ?)',
            [(int) $topic, $me, $opening, '<p>' . $opening . '</p>', $at(50)],
        );
        $answer = 'The second count agrees with the first, which is more than the last tally managed.';
        $reply = $db->insert(
            'INSERT INTO posts (thread_id, user_id, body, body_html, is_op, created_at) VALUES (?, ?, ?, ?, 0, ?)',
            [(int) $topic, $other, $answer, '<p>' . $answer . '</p>', $at(20)],
        );
        $db->run('UPDATE threads SET last_post_id = ?, last_post_user_id = ?, last_post_at = ? WHERE id = ?', [$reply, $other, $at(20), (int) $topic]);
    }
    $topic = (int) $topic;
    $db->run("UPDATE threads SET status = 'open', is_pinned = 0, is_locked = 0, reply_count = ? WHERE id = ?", [HEADER_MARKS_REPLY_COUNT, $topic]);
    $changed = $db->fetchValue(
        "SELECT id FROM thread_status_history WHERE thread_id = ? AND previous_status = 'needs_answer' AND new_status = 'open'",
        [$topic],
    );
    if ($changed === false || $changed === null) {
        $db->insert(
            "INSERT INTO thread_status_history (thread_id, actor_id, previous_status, new_status, reason, created_at) VALUES (?, ?, 'needs_answer', 'open', NULL, ?)",
            [$topic, $me, $at(30)],
        );
    }
    $db->run('UPDATE boards SET thread_count = 1, post_count = 2, last_thread_id = ?, last_post_at = ? WHERE id = ?', [$topic, $at(20), $house]);

    (new SubscriptionRepository($db))->set($me, 'thread', $topic, true, true, 'instant');
    (new ThreadUserRepository($db))->setSnooze($me, $topic, $until);

    return [
        'member' => 'erestor',
        'private' => ['slug' => 'wardens-study', 'name' => HEADER_MARKS_BOARDS['wardens-study'][0]],
        'hidden' => ['slug' => 'back-stair', 'name' => HEADER_MARKS_BOARDS['back-stair'][0]],
        'archived' => ['slug' => 'old-records', 'name' => HEADER_MARKS_BOARDS['old-records'][0]],
        'tally' => ['slug' => 'counting-house', 'topic' => $topic, 'path' => '/t/' . $topic . '-' . HEADER_MARKS_TOPIC_SLUG],
        'topics' => $topics,
        'appearance' => $appearance,
    ];
});

fwrite(STDOUT, json_encode($contract, JSON_THROW_ON_ERROR) . "\n");
