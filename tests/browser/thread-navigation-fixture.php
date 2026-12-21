<?php

declare(strict_types=1);

/*
 * Thread-view audit Stage 3 fixture, idempotent. Run after tests/browser/prepare.sh
 * against the same database:
 *
 *   DB_DATABASE=retroboards_e2e php tests/browser/thread-navigation-fixture.php
 *
 *   · "Paging Reader" (stage3-reader@retro.test, password123), onboarded.
 *   · "Paging through a long topic": 431 posts, 22 pages of 20, created once.
 *     Every call puts the reader's read position back at reply 225, so the
 *     first unread reply is on page 12 whichever project ran first.
 *   · "A short topic to answer": rebuilt on every call with an opening post by
 *     Alice, a reply by Carol, one by Alice and one by the reader, and no
 *     reactions, so a reaction, an edit and a new reply start from the same
 *     place every time.
 *   · "Which keyboard layout…": a tagged topic whose title takes two lines on a
 *     phone, with a three-line opening post, rebuilt on every call.
 *   · "A reply in two parts" (Feedback, a day old): Carol's second reply follows
 *     her first within ten minutes, so it is grouped; rebuilt on every call.
 *
 * Refuses any database that is not a retroboards_e2e one: it deletes rows.
 * Prints JSON with the paths and ids the spec needs.
 */

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;
use App\Repository\BoardRepository;
use App\Repository\PostRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadRepository;
use App\Repository\UserRepository;
use App\Security\BoardPolicy;
use App\Security\PasswordHasher;
use App\Security\WriteGate;
use App\Service\PostingService;
use App\Support\HtmlSanitizer;
use App\Support\Markdown;

$root = dirname(__DIR__, 2);
require $root . '/vendor/autoload.php';
Env::load($root . '/.env');
$config = Config::fromFile($root . '/config/config.php');
if (!preg_match('/^retroboards_e2e(?:_[a-z0-9_]+)?$/D', (string) $config->get('db.database'))) {
    throw new RuntimeException('Use the browser evidence database.');
}
$db = new Database($config->get('db'));
$users = new UserRepository($db);
$posting = new PostingService(
    $db, new ThreadRepository($db), new PostRepository($db), new BoardRepository($db),
    $users, new Markdown(new HtmlSanitizer()), new WriteGate(), new BoardPolicy(), $config,
);

$readerEmail = 'stage3-reader@retro.test';
$reader = $users->findByEmail($readerEmail);
if ($reader === null) {
    PasswordHasher::setDefaultOptions(['memory_cost' => 8, 'time_cost' => 1, 'threads' => 1]);
    $readerId = $users->create([
        'username' => 'stage3-reader', 'email' => $readerEmail,
        'password_hash' => (new PasswordHasher())->hash('password123'),
        'display_name' => 'Paging Reader', 'role' => 'user', 'status' => 'active',
    ]);
} else {
    $readerId = (int) $reader['id'];
}
$db->run("UPDATE users SET status = 'active', suspended_until = NULL,
    email_verified_at = COALESCE(email_verified_at, UTC_TIMESTAMP()), onboarded_at = COALESCE(onboarded_at, UTC_TIMESTAMP())
    WHERE id = ?", [$readerId]);

$title = 'Paging through a long topic';
$long = $db->transaction(static function () use ($db, $users, $posting, $title): array {
    $boardId = (int) $db->fetchValue("SELECT id FROM boards WHERE slug = 'general'");
    $thread = $db->fetch('SELECT id, slug FROM threads WHERE board_id = ? AND title = ?', [$boardId, $title]);
    if ($thread === null) {
        $alice = $users->findEntity((int) $db->fetchValue("SELECT id FROM users WHERE username = 'alice'"));
        $carol = $users->findEntity((int) $db->fetchValue("SELECT id FROM users WHERE username = 'carol'"));
        if ($boardId === 0 || $alice === null || $carol === null) {
            throw new RuntimeException('Seed the browser fixture before creating the long topic.');
        }
        $created = $posting->createThread($alice, ['board_id' => $boardId, 'title' => $title, 'body' => 'Opening post of a topic long enough to need a pager.']);
        // 430 replies: 431 posts are 22 pages of 20.
        for ($i = 1; $i <= 430; $i++) {
            $posting->reply($i % 2 === 0 ? $alice : $carol, $created['thread_id'], ['body' => 'Reply ' . $i . ' of a long topic.']);
        }
        $thread = ['id' => $created['thread_id'], 'slug' => $created['slug']];
    }
    return ['id' => (int) $thread['id'], 'slug' => (string) $thread['slug']];
});

// ── "A short topic to answer", rebuilt every time ─────────────────────────
$markdown = new Markdown(new HtmlSanitizer());
$now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
$at = static fn (string $modifier): string => $now->modify($modifier)->format('Y-m-d H:i:s');
$member = static function (string $username) use ($db): int {
    $id = $db->fetchValue('SELECT id FROM users WHERE username = ? LIMIT 1', [$username]);
    if ($id === false || $id === null) {
        throw new RuntimeException("No member \"$username\": run tests/browser/prepare.sh first.");
    }
    return (int) $id;
};
/**
 * Recreates a topic's posts (and nothing the members did to them) in place.
 *
 * @param list<array{0:string, 1:string, 2:string}> $posts [username, when, body]
 * @return array{id:int, slug:string, posts:list<int>}
 */
$rebuild = static function (string $slug, string $title, string $boardSlug, array $posts) use ($db, $markdown, $at, $member): array {
    $boardId = (int) $db->fetchValue('SELECT id FROM boards WHERE slug = ?', [$boardSlug]);
    $opener = $member($posts[0][0]);
    $threadId = $db->fetchValue('SELECT id FROM threads WHERE slug = ? LIMIT 1', [$slug]);
    if ($threadId === false || $threadId === null) {
        $threadId = $db->insert(
            'INSERT INTO threads (slug, board_id, user_id, title, created_at) VALUES (?, ?, ?, ?, ?)',
            [$slug, $boardId, $opener, $title, $at($posts[0][1])],
        );
    }
    $threadId = (int) $threadId;
    $db->run(
        "UPDATE threads SET board_id = ?, user_id = ?, title = ?, status = 'open', is_pinned = 0, is_locked = 0, is_deleted = 0, accepted_answer_post_id = NULL WHERE id = ?",
        [$boardId, $opener, $title, $threadId],
    );
    foreach ($db->fetchAll('SELECT id FROM posts WHERE thread_id = ?', [$threadId]) as $row) {
        $db->run('DELETE FROM notifications WHERE post_id = ?', [(int) $row['id']]);
    }
    $db->run('DELETE FROM thread_user WHERE thread_id = ?', [$threadId]);
    $db->run('DELETE FROM posts WHERE thread_id = ?', [$threadId]);
    $ids = [];
    foreach ($posts as $index => [$username, $when, $body]) {
        $ids[] = (int) $db->insert(
            'INSERT INTO posts (thread_id, user_id, body, body_html, is_op, is_anonymous, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
            [$threadId, $member($username), $body, $markdown->render($body, ['link_mentions' => true]), $index === 0 ? 1 : 0, $at($when)],
        );
    }
    $last = $posts[count($posts) - 1];
    $db->run(
        'UPDATE threads SET reply_count = ?, last_post_id = ?, last_post_user_id = ?, last_post_at = ?, created_at = ? WHERE id = ?',
        [count($posts) - 1, $ids[count($ids) - 1], $member($last[0]), $at($last[1]), $at($posts[0][1]), $threadId],
    );
    return ['id' => $threadId, 'slug' => $slug, 'posts' => $ids];
};
$short = $rebuild('a-short-topic-to-answer', 'A short topic to answer', 'general', [
    ['alice', '-5 hours', 'Which keyboard do you write on, and would you buy it again?'],
    ['carol', '-4 hours', 'A small mechanical one with quiet switches. Yes, without a second thought.'],
    ['alice', '-3 hours', ($argv[1] ?? '') === 'long-excerpt'
        ? 'Here is the revision ' . str_repeat('a1b2c3d4', 8)
        : 'Mine is a laptop keyboard, and I would not.'],
    ['stage3-reader', '-2 hours', 'The one that came with my desk. It has a sticky space bar.'],
]);

// ── A tagged topic with a two-line title on a phone, rebuilt every time ──
$firstLines = $rebuild('which-keyboard-layout-do-you-write-on', 'Which keyboard layout do you write on?', 'general', [
    ['alice', '-90 minutes', "I have typed on QWERTY for twenty years and keep wondering whether a switch would pay off. Colemak friends swear by it; my wrists are not sure. What do you write on, and what made you stay or move?"],
    ['carol', '-80 minutes', 'Colemak, after a long winter of practice. I would do it again.'],
]);
$tags = new TagRepository($db);
$curator = $member('alice');
$tagIds = [];
foreach ([['keyboards', 'Keyboards', 'primary', 'blue', 1], ['ergonomics', 'Ergonomics', 'secondary', 'teal', 0]] as [$slug, $name, $kind, $tone, $position]) {
    $tag = $tags->findBySlug($slug);
    $tagIds[] = $tag !== null ? (int) $tag['id'] : $tags->create($slug, $name, null, $curator, $kind, $tone, $position);
}
$db->run("UPDATE tags SET is_enabled = 1 WHERE id IN (" . implode(',', array_map('intval', $tagIds)) . ")");
$tags->setForThread($firstLines['id'], $tagIds, $curator);

// ── A locked topic the reader has replied in, rebuilt every time ─────────
$lockedTopic = $rebuild('a-locked-topic-about-desk-lamps', 'A locked topic about desk lamps', 'general', [
    ['alice', '-75 minutes', 'Which desk lamp keeps your eyes rested through a long evening of writing?'],
    ['stage3-reader', '-70 minutes', 'A plain one with a warm bulb, angled away from the screen.'],
    ['carol', '-65 minutes', 'The same, and a second one behind the monitor.'],
]);
$db->run('UPDATE threads SET is_locked = 1 WHERE id = ?', [$lockedTopic['id']]);

// ── A same-author run, rebuilt every time (thread-view audit O5) ─────────
// Carol answers twice within ten minutes, so her second reply is grouped with
// her first. A day old, on Feedback, so it moves nothing on General's lists.
$groupedTopic = $rebuild('a-reply-in-two-parts', 'A reply in two parts', 'feedback', [
    ['alice', '-26 hours', 'How do you keep notes for a long project?'],
    ['carol', '-25 hours', 'In one plain text file per month, with the date at the top of each entry.'],
    ['carol', '-25 hours +3 minutes', 'And a second file for the things I will want to find again.'],
    ['alice', '-24 hours', 'That sounds easy to keep up.'],
]);

// Live posts in reading order: index 0 is the opening post, index n is reply n.
$postIds = array_map('intval', array_column($db->fetchAll(
    'SELECT id FROM posts WHERE thread_id = ? AND is_deleted = 0 AND is_pending = 0 ORDER BY created_at, id',
    [$long['id']],
), 'id'));
$db->run('INSERT INTO thread_user (user_id, thread_id, last_read_post_id, is_starred) VALUES (?, ?, ?, 0)
    ON DUPLICATE KEY UPDATE last_read_post_id = VALUES(last_read_post_id)', [$readerId, $long['id'], $postIds[225]]);

// A test's unsent reply must not come back as the next test's draft.
$db->run('DELETE FROM server_drafts WHERE user_id = ?', [$readerId]);

echo json_encode([
    'reader' => $readerEmail,
    'long_topic' => '/t/' . $long['id'] . '-' . $long['slug'],
    'first_unread_post' => $postIds[226],
    'short_topic' => '/t/' . $short['id'] . '-' . $short['slug'],
    'short_topic_id' => $short['id'],
    'short_posts' => $short['posts'],
    'tagged_topic' => '/t/' . $firstLines['id'] . '-' . $firstLines['slug'],
    'tagged_posts' => $firstLines['posts'],
    'locked_topic' => '/t/' . $lockedTopic['id'] . '-' . $lockedTopic['slug'],
    'locked_posts' => $lockedTopic['posts'],
    'grouped_topic' => '/t/' . $groupedTopic['id'] . '-' . $groupedTopic['slug'],
    'grouped_posts' => $groupedTopic['posts'],
], JSON_THROW_ON_ERROR), "\n";
