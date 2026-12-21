<?php

declare(strict_types=1);

/**
 * Control-hierarchy fixture for the thread view (Stage 2 of the 9 December 2026
 * thread-view audit). Stage 2's controls change a member's own state on a
 * topic, so this fixture puts that state back to a known start and adds the one
 * topic the shared fixtures lack:
 *
 *   · Elladan watches nothing: his subscriptions are removed, so the long topic
 *     ("The keeping of the ledger", from thread-member-safety-fixture.php)
 *     reads "Not watching" with the default channels (In-app on, Email off).
 *     That fixture already clears his star and his snooze on its topics.
 *   · His open reports are dismissed, so the report form is offered again.
 *   · "Which hand should keep the index?" — Elladan's own question with three
 *     replies from other members and no accepted answer, so he is offered
 *     Accept answer, then a confirmed change, then Undo. Its solved history
 *     (status ledger, moderation log, the answer's reputation event) is
 *     removed with its posts. Arwen has commended Glorfindel's reply, so the
 *     topic shows a reaction chip the member has not added.
 *
 * Idempotent. Run after tests/browser/prepare.sh, tests/browser/thread-view-fixture.php
 * and tests/browser/thread-member-safety-fixture.php, against the same database:
 *
 *   DB_DATABASE=retroboards_e2e php tests/browser/thread-control-hierarchy-fixture.php
 *
 * Refuses any database that is not a retroboards_e2e one: it deletes rows.
 *
 * Prints JSON: {"ledger": "/t/{id}-…", "ledger_id": n, "question": "/t/{id}-…",
 * "question_id": n, "answers": [arwen's, glorfindel's, lindir's reply ids]}.
 * Sign in as elladan@retro.test with password123.
 */

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;
use App\Support\HtmlSanitizer;
use App\Support\Markdown;

$root = dirname(__DIR__, 2);
require $root . '/vendor/autoload.php';

Env::load($root . '/.env');
$config = Config::fromFile($root . '/config/config.php');
$database = (string) $config->get('db')['database'];
if (preg_match('/^retroboards_e2e(?:_[a-z0-9_]+)?$/', $database) !== 1) {
    fwrite(STDERR, "thread-control-hierarchy-fixture.php needs an isolated retroboards_e2e database, not \"$database\".\n");
    exit(1);
}
$db = new Database($config->get('db'));
$markdown = new Markdown(new HtmlSanitizer());

$now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
$at = static fn (string $modifier): string => $now->modify($modifier)->format('Y-m-d H:i:s');

$userIds = [];
foreach (['elladan', 'arwen', 'glorfindel', 'lindir'] as $username) {
    $id = $db->fetchValue('SELECT id FROM users WHERE username = ? LIMIT 1', [$username]);
    if ($id === false || $id === null) {
        fwrite(STDERR, "No member \"$username\": run tests/browser/thread-member-safety-fixture.php first.\n");
        exit(1);
    }
    $userIds[$username] = (int) $id;
}
$ledger = $db->fetch("SELECT id, board_id FROM threads WHERE slug = 'keeping-the-ledger' LIMIT 1");
if ($ledger === null) {
    fwrite(STDERR, "No ledger topic: run tests/browser/thread-member-safety-fixture.php first.\n");
    exit(1);
}
$ledgerId = (int) $ledger['id'];
$boardId = (int) $ledger['board_id'];
$elladan = $userIds['elladan'];

// ── the member's own state ─────────────────────────────────────────────────
$db->run('DELETE FROM subscriptions WHERE user_id = ?', [$elladan]);
$db->run(
    "UPDATE reports SET status = 'dismissed', resolved_at = UTC_TIMESTAMP()
     WHERE reporter_id = ? AND status IN ('open', 'triaged')",
    [$elladan],
);

// ── the member's own question ──────────────────────────────────────────────
$slug = 'which-hand-keeps-the-index';
$title = 'Which hand should keep the index?';
$posts = [
    ['author' => 'elladan', 'when' => '-9 hours', 'body' => 'The new ledger needs one index, and one hand to keep it. Whose should it be, and how do the rest of us ask for a correction?'],
    ['author' => 'arwen', 'when' => '-8 hours', 'body' => 'Give it to whoever copies the orders that week, and leave a slip in the front for corrections. The index then stays as fresh as the copying.'],
    ['author' => 'glorfindel', 'when' => '-7 hours', 'body' => 'One keeper for a whole season is steadier. A weekly change of hand means nobody remembers why an entry was moved.'],
    ['author' => 'lindir', 'when' => '-6 hours', 'body' => 'Whichever you choose, write the keeper’s name on the first leaf, so a question has somewhere to go.'],
];

$questionId = $db->fetchValue('SELECT id FROM threads WHERE slug = ? LIMIT 1', [$slug]);
if ($questionId === false || $questionId === null) {
    $questionId = $db->insert(
        'INSERT INTO threads (slug, board_id, user_id, title, created_at) VALUES (?, ?, ?, ?, ?)',
        [$slug, $boardId, $elladan, $title, $at($posts[0]['when'])],
    );
}
$questionId = (int) $questionId;
$db->run(
    'UPDATE threads SET board_id = ?, user_id = ?, title = ?, status = ?, is_pinned = 0, is_locked = 0, is_deleted = 0, accepted_answer_post_id = NULL WHERE id = ?',
    [$boardId, $elladan, $title, 'open', $questionId],
);
foreach ($db->fetchAll('SELECT id FROM posts WHERE thread_id = ?', [$questionId]) as $row) {
    $db->run('DELETE FROM reactions WHERE post_id = ?', [(int) $row['id']]);
    $db->run('DELETE FROM notifications WHERE post_id = ?', [(int) $row['id']]);
}
// What an accepted answer leaves behind: the status ledger, the audit rows that
// decide whether Undo is offered, and the answer's one reputation event.
$db->run('DELETE FROM thread_status_history WHERE thread_id = ?', [$questionId]);
$db->run("DELETE FROM moderation_log WHERE target_type = 'thread' AND target_id = ?", [$questionId]);
$db->run('DELETE FROM reputation_events WHERE logical_key = ?', ['accepted_answer:' . $questionId]);
$db->run('DELETE FROM thread_user WHERE thread_id = ?', [$questionId]);
$db->run('DELETE FROM posts WHERE thread_id = ?', [$questionId]);
$postIds = [];
foreach ($posts as $index => $post) {
    $postIds[] = $db->insert(
        'INSERT INTO posts (thread_id, user_id, body, body_html, is_op, is_anonymous, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
        [
            $questionId,
            $userIds[$post['author']],
            $post['body'],
            $markdown->render($post['body'], ['link_mentions' => true]),
            $index === 0 ? 1 : 0,
            $at($post['when']),
        ],
    );
}
// One reaction the member did not add: Arwen commends Glorfindel's reply (U14
// measures a resting chip's edge, then the member's own).
$db->run(
    'INSERT INTO reactions (post_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)',
    [$postIds[2], $userIds['arwen'], '👍', $at('-6 hours')],
);
$last = $posts[count($posts) - 1];
$db->run(
    'UPDATE threads SET reply_count = ?, last_post_id = ?, last_post_user_id = ?, last_post_at = ?, created_at = ? WHERE id = ?',
    [count($posts) - 1, $postIds[count($postIds) - 1], $userIds[$last['author']], $at($last['when']), $at($posts[0]['when']), $questionId],
);

echo json_encode([
    'ledger' => '/t/' . $ledgerId . '-keeping-the-ledger',
    'ledger_id' => $ledgerId,
    'question' => '/t/' . $questionId . '-' . $slug,
    'question_id' => $questionId,
    'answers' => array_slice($postIds, 1),
], JSON_THROW_ON_ERROR) . "\n";
