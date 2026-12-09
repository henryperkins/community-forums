<?php

declare(strict_types=1);

/**
 * Member-safety fixture for the thread view (Stage 1 of the 9 December 2026
 * thread-view audit): the long topic and the reader's own topics that the
 * audit's scratch database held and the shared fixtures do not.
 *
 *   · "The keeping of the ledger" — an opening post and 59 replies, three pages
 *     at the default 20 posts a page. Elladan wrote replies 44, 46 and 59, so
 *     page 3 holds his post with a reply after it and the topic's last post is
 *     his too. His read position is reply 24, so `?unread=1` lands on page 2
 *     with 35 unread replies and a Catch me up strip.
 *   · "A question nobody has answered yet" — Elladan's own topic with no
 *     replies, so its opening post offers Delete topic.
 *   · "A clean copy outside the archive" — one page, long enough to scroll,
 *     ending in Elladan's one-line reply. That reply stands directly above the
 *     sticky reply box, so its menu runs down into the box.
 *
 * Idempotent: every run deletes and recreates every topic's posts, Elladan's
 * read state and his server drafts. Run after tests/browser/prepare.sh against the same database:
 *
 *   DB_DATABASE=retroboards_e2e php tests/browser/thread-member-safety-fixture.php
 *
 * Prints JSON: {"ledger": "/t/{id}-…", "ledger_id": n, "elladan_posts": [...],
 * "own_topic": "/t/{id}-…", "unread_post": n, "last_word": "/t/{id}-…",
 * "last_word_post": n}. Sign in as elladan@retro.test
 * with password123.
 */

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;
use App\Security\PasswordHasher;
use App\Support\HtmlSanitizer;
use App\Support\Markdown;

$root = dirname(__DIR__, 2);
require $root . '/vendor/autoload.php';

Env::load($root . '/.env');
$config = Config::fromFile($root . '/config/config.php');
$db = new Database($config->get('db'));
$markdown = new Markdown(new HtmlSanitizer());

$hash = (new PasswordHasher())->hash('password123');
$now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
$at = static fn (string $modifier): string => $now->modify($modifier)->format('Y-m-d H:i:s');

/** @return int the id of an existing-or-inserted row */
$upsert = static function (Database $db, string $table, array $unique, array $values): int {
    $where = implode(' AND ', array_map(static fn (string $k): string => "$k = ?", array_keys($unique)));
    $found = $db->fetchValue("SELECT id FROM $table WHERE $where LIMIT 1", array_values($unique));
    if ($found !== false && $found !== null) {
        return (int) $found;
    }
    $row = $unique + $values;
    $cols = implode(', ', array_keys($row));
    $marks = implode(', ', array_fill(0, count($row), '?'));
    return $db->insert("INSERT INTO $table ($cols) VALUES ($marks)", array_values($row));
};

$people = [
    'erestor' => 'Erestor',
    'glorfindel' => 'Glorfindel',
    'arwen' => 'Arwen',
    'lindir' => 'Lindir',
    'elladan' => 'Elladan',
];
$userIds = [];
foreach ($people as $username => $display) {
    $userIds[$username] = $upsert($db, 'users', ['username' => $username], [
        'email' => $username . '@retro.test',
        'password_hash' => $hash,
        'display_name' => $display,
        'role' => 'user',
        'status' => 'active',
        'email_verified_at' => $at('-600 hours'),
        'onboarded_at' => $at('-600 hours'),
        'created_at' => $at('-600 hours'),
    ]);
}
// The member's page size is a stored preference; the audit's pages assume 20.
$db->run('DELETE FROM user_preferences WHERE user_id = ?', [$userIds['elladan']]);
// Server drafts survive a new browser context: a quote or a discard left by one
// test would otherwise reappear in the next test's reply box.
$db->run('DELETE FROM server_drafts WHERE user_id = ?', [$userIds['elladan']]);

$catId = $upsert($db, 'categories', ['name' => 'The Commons'], ['position' => 10]);
$boardId = $upsert($db, 'boards', ['slug' => 'the-archive'], [
    'category_id' => $catId,
    'name' => 'The Archive',
    'description' => 'Where the council keeps what it has decided.',
    'position' => 0,
    'visibility' => 'public',
    'created_at' => $at('-600 hours'),
]);

/**
 * Recreate a topic's posts from scratch and return their ids in order.
 *
 * @param list<array{author:string,body:string,when:string}> $posts
 * @return list<int>
 */
$writeTopic = static function (string $slug, string $title, string $opener, array $posts) use ($db, $boardId, $userIds, $markdown, $at, $upsert): array {
    $threadId = $upsert($db, 'threads', ['slug' => $slug], [
        'board_id' => $boardId,
        'user_id' => $userIds[$opener],
        'title' => $title,
        'created_at' => $at($posts[0]['when']),
    ]);
    $db->run(
        'UPDATE threads SET board_id = ?, user_id = ?, title = ?, status = ?, is_pinned = 0, is_locked = 0, is_deleted = 0, accepted_answer_post_id = NULL WHERE id = ?',
        [$boardId, $userIds[$opener], $title, 'open', $threadId],
    );
    $old = $db->fetchAll('SELECT id FROM posts WHERE thread_id = ?', [$threadId]);
    foreach ($old as $row) {
        $db->run('DELETE FROM reactions WHERE post_id = ?', [(int) $row['id']]);
        $db->run('DELETE FROM notifications WHERE post_id = ?', [(int) $row['id']]);
    }
    $db->run('DELETE FROM thread_user WHERE thread_id = ?', [$threadId]);
    $db->run('DELETE FROM posts WHERE thread_id = ?', [$threadId]);
    $ids = [];
    foreach ($posts as $index => $post) {
        $ids[] = $db->insert(
            'INSERT INTO posts (thread_id, user_id, body, body_html, is_op, is_anonymous, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
            [
                $threadId,
                $userIds[$post['author']],
                $post['body'],
                $markdown->render($post['body'], ['link_mentions' => true]),
                $index === 0 ? 1 : 0,
                $at($post['when']),
            ],
        );
    }
    $last = $posts[count($posts) - 1];
    $db->run(
        'UPDATE threads SET reply_count = ?, last_post_id = ?, last_post_user_id = ?, last_post_at = ?, created_at = ? WHERE id = ?',
        [count($posts) - 1, $ids[count($ids) - 1], $userIds[$last['author']], $at($last['when']), $at($posts[0]['when']), $threadId],
    );
    return [$threadId, $ids];
};

// ── the long topic ─────────────────────────────────────────────────────────
$rotation = ['glorfindel', 'arwen', 'lindir', 'erestor'];
$ledger = [[
    'author' => 'erestor',
    'body' => "The ledger of standing orders has outgrown its shelf. Before we move it, I would like every keeper to say what they look for first when they open it.",
    'when' => '-200 hours',
]];
$elladanReplies = [44 => true, 46 => true, 59 => true];
for ($n = 1; $n <= 59; $n++) {
    $author = isset($elladanReplies[$n]) ? 'elladan' : $rotation[$n % count($rotation)];
    $body = isset($elladanReplies[$n])
        ? "Ledger note {$n} from Elladan: the index should name the keeper who last touched each order, so a question has somewhere to go."
        : "Ledger note {$n}: a short line of keeping, long enough that a page has some height to read through before the next keeper speaks.";
    // Minutes apart, and never inside another author's ten-minute grouping run.
    $ledger[] = ['author' => $author, 'body' => $body, 'when' => '-' . (200 - $n) . ' hours'];
}
[$ledgerId, $ledgerPosts] = $writeTopic('keeping-the-ledger', 'The keeping of the ledger', 'erestor', $ledger);

// Elladan last read reply 24, so reply 25 (page 2) is the first unread post.
$db->run(
    'INSERT INTO thread_user (user_id, thread_id, last_read_post_id, is_starred) VALUES (?, ?, ?, 0)',
    [$userIds['elladan'], $ledgerId, $ledgerPosts[24]],
);

// ── the member's own unanswered topic ──────────────────────────────────────
[$ownId] = $writeTopic('elladans-open-question', 'A question nobody has answered yet', 'elladan', [[
    'author' => 'elladan',
    'body' => 'Does anyone keep a copy of the old watch-orders outside the archive?',
    'when' => '-2 hours',
]]);

// ── a one-page topic that ends in the member's one-line reply ──────────────
[$lastWordId, $lastWordPosts] = $writeTopic('a-clean-copy-outside-the-archive', 'A clean copy outside the archive', 'erestor', [
    ['author' => 'erestor', 'when' => '-5 hours', 'body' => 'The watch-orders for the eastern fords were last copied before the flood. Before the next council I would like one clean copy in the archive and one kept outside it, so that a single fire or a single flood cannot take both. Who has a hand free this week?'],
    ['author' => 'glorfindel', 'when' => '-4 hours', 'body' => 'I can copy the first half. The orders from the second watch are in a worse state: some of the ink has run, and I would rather someone with better eyes than mine read them before anyone copies them.'],
    ['author' => 'arwen', 'when' => '-210 minutes', 'body' => 'I will read the orders from the second watch tomorrow morning and mark anything I cannot make out, so whoever copies them knows where to leave a gap rather than guess.'],
    ['author' => 'lindir', 'when' => '-3 hours', 'body' => 'If the copies are to be kept apart, we should agree now where the outside copy lives. The music room has a dry cupboard that nobody opens except me.'],
    ['author' => 'erestor', 'when' => '-2 hours', 'body' => 'The music room it is, then. Lindir keeps the key, and the cupboard gets a note inside the door saying what is in it and when it was last checked.'],
    ['author' => 'elladan', 'when' => '-1 hour', 'body' => 'Agreed. I will bring the second copy on Thursday.'],
]);

echo json_encode([
    'ledger' => '/t/' . $ledgerId . '-keeping-the-ledger',
    'ledger_id' => $ledgerId,
    'elladan_posts' => [$ledgerPosts[44], $ledgerPosts[46], $ledgerPosts[59]],
    'unread_post' => $ledgerPosts[25],
    'own_topic' => '/t/' . $ownId . '-elladans-open-question',
    'last_word' => '/t/' . $lastWordId . '-a-clean-copy-outside-the-archive',
    'last_word_post' => $lastWordPosts[5],
], JSON_THROW_ON_ERROR) . "\n";
