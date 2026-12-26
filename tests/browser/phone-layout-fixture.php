<?php

declare(strict_types=1);

/**
 * One board whose topics hold every fact a topic row can print, and one that is
 * private and archived, for the phone layout spec (ADR 0077).
 *
 *   DB_DATABASE=retroboards_e2e php tests/browser/phone-layout-fixture.php setup
 *   DB_DATABASE=retroboards_e2e php tests/browser/phone-layout-fixture.php setup writing
 *   DB_DATABASE=retroboards_e2e php tests/browser/phone-layout-fixture.php cleanup
 *   DB_DATABASE=retroboards_e2e php tests/browser/phone-layout-fixture.php announce ["words"]
 *   DB_DATABASE=retroboards_e2e php tests/browser/phone-layout-fixture.php quiet
 *
 * Run after tests/browser/prepare.sh. Setup is safe to repeat: it puts every
 * topic back in the state below. The board is /c/phone-rows, "Field notes", and
 * its reader is perry@retro.test / password123, a member with no other role who
 * follows the board, so its topics are in their Inbox. They are also a member of
 * /c/phone-attic, "The attic", which is private, archived and empty.
 * Cleanup removes the boards, their topics, the tags, everything that is the
 * reader's, and what the profiles say. It leaves the members.
 *
 * The first six topics are the ones the spec names:
 *   - pinned, locked, a decision, unread, with two subjects;
 *   - a mention that needs an answer, unread and never opened;
 *   - solved and starred, with three tags. Its page holds what a post can print:
 *     an edit, reactions, a long-named member, a reply that goes on from the one
 *     above it, and the accepted answer;
 *   - assigned and snoozed, with only a secondary tag;
 *   - one unbroken 90-letter word from a long-named member, with 12,345
 *     replies and a long subject;
 *   - archived, with no tag and no reply.
 * They were active last, so they lead Discussions and the Inbox whatever else is
 * seeded. The rest are plain topics, enough to fill a phone's screen. One of them,
 * "What we pack for two nights", opens with a wiki post of two versions that ends
 * with a quote and has a link preview.
 *
 * Messages holds five conversations: one with Wren that is longer than a phone's
 * screen and ends with two unread messages; a group with an unread one; one with
 * the long-named member that ends with the reader's own words; and two older ones.
 *
 * The reader has a notification of every shape: two unread ones about topics, one
 * from the long-named member, two that name no topic, and an old one whose topic
 * is the 90-letter word. They follow the first subject and the board, and have
 * one saved feed: that board's topics with that subject. Four members have
 * reputation, all of it from this week except Oona's.
 *
 * Wren's profile says everything one can: pronouns, a place, a website, a few
 * words, two details and three badges. Three members follow the reader, Wren
 * and the long-named one among them, and the reader follows Tam.
 *
 * Their settings have something in every list: four subscriptions, one of them to
 * a topic that is gone; two other devices, one without a name; a passkey; a
 * blocked member; a folder of boards and one of bookmarks; and a warning they can
 * still appeal, beside an appeal that was answered.
 *
 * "announce" shows the forum's announcement on every page, and "quiet" ends it.
 */

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;
use App\Repository\SettingRepository;
use App\Security\PasswordHasher;
use App\Support\SavedFeedFilter;

$command = $argv[1] ?? '';
if (!in_array($command, ['setup', 'cleanup', 'announce', 'quiet'], true)) {
    fwrite(STDERR, "Usage: php tests/browser/phone-layout-fixture.php setup|cleanup|announce|quiet\n");
    exit(2);
}

$root = dirname(__DIR__, 2);
require $root . '/vendor/autoload.php';
Env::load($root . '/.env');
$config = Config::fromFile($root . '/config/config.php');
if (!preg_match('/^retroboards_e2e(?:_[a-z0-9_]+)?$/D', (string) $config->get('db.database'))) {
    fwrite(STDERR, "The phone layout fixture needs an isolated retroboards_e2e database.\n");
    exit(1);
}
$db = new Database($config->get('db'));

if ($command === 'announce' || $command === 'quiet') {
    (new SettingRepository($db))->set('site_announcement', [
        'active' => $command === 'announce', 'dismissible' => true, 'version' => time(),
        'message' => $argv[2] ?? 'The forum moves to a new address on Friday evening. Everything you wrote comes along.',
    ]);
    exit(0);
}

$tags = [
    'phone-questions' => ['Questions', 'primary', 'blue'],
    'phone-ideas' => ['Ideas', 'primary', 'amber'],
    'phone-access' => ['Accessibility and assistive technology', 'primary', 'emerald'],
    'phone-keyboard' => ['Keyboard', 'secondary', 'neutral'],
    'phone-exports' => ['Exports', 'secondary', 'neutral'],
];

// Devices the reader signed in from besides the browser under test: [what it says it is, minutes ago].
$devices = [
    hash('sha256', 'phone-layout-device-1') => ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', 300],
    hash('sha256', 'phone-layout-device-2') => [null, 9000],
];

// Every conversation, notification, saved feed and setting the fixture's reader has was made here.
$clearReader = static function () use ($db, $devices): void {
    $reader = $db->fetchValue("SELECT id FROM users WHERE username = 'perry'");
    if ($reader !== false && $reader !== null) {
        $db->run('DELETE FROM conversations WHERE id IN (SELECT conversation_id FROM conversation_participants WHERE user_id = ?)', [(int) $reader]);
        foreach (['notifications', 'saved_feed_filters', 'subscriptions', 'blocks', 'board_folders', 'thread_bookmark_folders', 'user_board_prefs', 'webauthn_credentials', 'server_drafts'] as $table) {
            $db->run("DELETE FROM $table WHERE user_id = ?", [(int) $reader]);
        }
        $db->run('DELETE FROM moderation_appeals WHERE appellant_id = ?', [(int) $reader]);
        $db->run("DELETE FROM moderation_log WHERE target_type = 'user' AND target_id = ?", [(int) $reader]);
        $db->run('DELETE FROM sessions WHERE id IN (?, ?)', array_keys($devices));
        $db->run('UPDATE users SET avatar_path = NULL WHERE id = ?', [(int) $reader]);
    }
};
$people = ['perry' => 'Perry', 'wren' => 'Wren', 'bartholomew' => 'Bartholomew Featherstonehaugh-Cholmondeley', 'oona' => 'Oona Hale', 'tam' => 'Tam Abara', 'edda' => 'Edda Marsh'];
$clearReputation = static function () use ($db, $people): void {
    $marks = implode(', ', array_fill(0, count($people), '?'));
    $db->run("DELETE FROM reputation_events WHERE user_id IN (SELECT id FROM users WHERE username IN ($marks))", array_keys($people));
    $db->run("UPDATE users SET reputation = 0 WHERE username IN ($marks)", array_keys($people));
};

// What their profiles say, and who follows whom among them.
$clearProfiles = static function () use ($db, $people): void {
    $marks = implode(', ', array_fill(0, count($people), '?'));
    $theirs = "IN (SELECT id FROM users WHERE username IN ($marks))";
    $db->run("DELETE FROM follows WHERE target_type = 'user' AND (user_id $theirs OR target_id $theirs)", [...array_keys($people), ...array_keys($people)]);
    $db->run("DELETE FROM user_badges WHERE user_id $theirs", array_keys($people));
    $db->run("DELETE FROM user_profile_fields WHERE user_id $theirs", array_keys($people));
    $db->run("UPDATE users SET bio = NULL, location = NULL, website = NULL, pronouns = NULL WHERE username IN ($marks)", array_keys($people));
};

// Who is here, who stepped away and who keeps it to themselves: [minutes ago, shown].
$presence = ['wren' => [0, 1], 'oona' => [0, 1], 'bartholomew' => [8, 1], 'tam' => [0, 0]];

if ($command === 'cleanup') {
    $db->transaction(static function () use ($db, $clearReader, $clearReputation, $clearProfiles, $presence): void {
        $clearReader();
        $clearReputation();
        $clearProfiles();
        foreach (array_keys($presence) as $username) {
            $db->run('UPDATE users SET last_seen_at = NULL, show_presence = 1 WHERE username = ?', [$username]);
        }
        foreach (array_column($db->fetchAll("SELECT id FROM boards WHERE slug IN ('phone-rows', 'phone-attic', 'phone-unlisted')"), 'id') as $boardId) {
            $threads = array_map('intval', array_column($db->fetchAll('SELECT id FROM threads WHERE board_id = ?', [(int) $boardId]), 'id'));
            if ($threads !== []) {
                $marks = implode(', ', array_fill(0, count($threads), '?'));
                $db->run("DELETE FROM notifications WHERE thread_id IN ($marks)", $threads);
                $db->run("DELETE FROM posts WHERE thread_id IN ($marks)", $threads);
                $db->run("DELETE FROM threads WHERE id IN ($marks)", $threads);
            }
            $db->run("DELETE FROM follows WHERE target_type = 'board' AND target_id = ?", [(int) $boardId]);
            $db->run('DELETE FROM board_members WHERE board_id = ?', [(int) $boardId]);
            $db->run('DELETE FROM boards WHERE id = ?', [(int) $boardId]);
        }
        $db->run("DELETE FROM categories WHERE name = 'Phone layout'");
    });
    $marks = implode(', ', array_fill(0, count($tags), '?'));
    $db->run("DELETE FROM follows WHERE target_type = 'tag' AND target_id IN (SELECT id FROM tags WHERE slug IN ($marks))", array_keys($tags));
    $db->run("DELETE FROM tags WHERE slug IN ($marks)", array_keys($tags));
    exit(0);
}

$now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
$ago = static fn (int $minutes): string => $now->modify("-{$minutes} minutes")->format('Y-m-d H:i:s');
$hash = (new PasswordHasher())->hash('password123');

/** @return int the id of the row these columns name, inserted when it is missing */
$row = static function (string $table, array $key, array $values) use ($db): int {
    $where = implode(' AND ', array_map(static fn (string $column): string => "$column = ?", array_keys($key)));
    $found = $db->fetchValue("SELECT id FROM $table WHERE $where LIMIT 1", array_values($key));
    if ($found !== false && $found !== null) {
        return (int) $found;
    }
    $all = $key + $values;

    return $db->insert(
        "INSERT INTO $table (" . implode(', ', array_keys($all)) . ') VALUES (' . implode(', ', array_fill(0, count($all), '?')) . ')',
        array_values($all),
    );
};

foreach ($people as $username => $name) {
    $people[$username] = $row('users', ['username' => $username], [
        'email' => $username . '@retro.test', 'password_hash' => $hash, 'display_name' => $name, 'role' => 'user',
        'status' => 'active', 'email_verified_at' => $ago(60000), 'onboarded_at' => $ago(60000), 'created_at' => $ago(60000),
    ]);
}
$reader = $people['perry'];
// Tam has an address still to confirm.
$db->run('UPDATE users SET email_verified_at = NULL WHERE id = ?', [$people['tam']]);

$tagIds = [];
foreach ($tags as $slug => [$name, $kind, $tone]) {
    $tagIds[$slug] = $row('tags', ['slug' => $slug], [
        'name' => $name, 'kind' => $kind, 'tone' => $tone, 'position' => 50 + count($tagIds), 'is_enabled' => 1, 'created_at' => $ago(60000),
    ]);
}
$db->run('UPDATE tags SET description = ? WHERE id = ?', ['Screen readers, magnifiers, switches, and whatever else gets a person to the words.', $tagIds['phone-access']]);
$db->run("INSERT IGNORE INTO follows (user_id, target_type, target_id) VALUES (?, 'tag', ?)", [$reader, $tagIds['phone-questions']]);

$categoryId = $row('categories', ['name' => 'Phone layout'], ['position' => 90]);
$boardId = $row('boards', ['slug' => 'phone-rows'], [
    'category_id' => $categoryId, 'name' => 'Field notes', 'visibility' => 'public', 'position' => 1, 'created_at' => $ago(60000),
    'description' => 'What we noticed out on the road, and what we would do differently next time.',
]);
$atticId = $row('boards', ['slug' => 'phone-attic'], [
    'category_id' => $categoryId, 'name' => 'The attic', 'visibility' => 'private', 'is_archived' => 1, 'position' => 2, 'created_at' => $ago(60000),
]);
$db->run('INSERT IGNORE INTO board_members (board_id, user_id) VALUES (?, ?)', [$atticId, $reader]);
// A member can write here by following a link, but won't see it in the ordinary board picker.
if (($argv[2] ?? '') === 'writing') {
    $row('boards', ['slug' => 'phone-unlisted'], [
        'category_id' => $categoryId, 'name' => 'Camp plans', 'visibility' => 'hidden', 'position' => 3, 'created_at' => $ago(60000),
    ]);
}
// Unread and never-opened topics are only counted after the launch cutover.
(new SettingRepository($db))->set('engagement_cutover_at', '2000-01-01 00:00:00');

$word = str_repeat('wrapping', 11) . 'on';
$elsewhere = $db->fetchValue('SELECT MAX(last_post_at) FROM threads WHERE board_id <> ?', [$boardId]);
$latest = max($now, new DateTimeImmutable((string) ($elsewhere ?: 'now'), new DateTimeZone('UTC')));
$lead = static fn (int $place): string => $latest->modify('+' . (7 - $place) . ' seconds')->format('Y-m-d H:i:s');
// [title, author, status, pinned, locked, replies, time of the last post, tags, reader's state]
$topics = [
    ['Read this first: how we write up a trip', 'wren', 'decision_made', 1, 1, 42, $lead(1), ['phone-questions', 'phone-ideas'], ['unread', 'opened']],
    ['Which night suits the most people for the winter walk?', 'wren', 'needs_answer', 0, 0, 3, $lead(2), ['phone-ideas'], ['unread']],
    ['Moving the weekly digest to Monday mornings', 'wren', 'solved', 0, 0, 17, $lead(3), ['phone-ideas', 'phone-keyboard', 'phone-exports'], ['starred']],
    ['Exporting a season of notes', 'wren', 'open', 0, 0, 1, $lead(4), ['phone-exports'], ['assigned', 'snoozed']],
    [$word, 'bartholomew', 'needs_answer', 0, 0, 12345, $lead(5), ['phone-access'], ['unread', 'starred']],
    ['The old shelter list', 'wren', 'archived', 0, 0, 0, $lead(6), [], []],
];
foreach (['A better way to name photos', 'Boots or shoes for wet ground', 'Quiet carriages worth knowing', 'Notes from the coast path', 'Lost: one blue flask', 'Reading maps without a signal', 'What we pack for two nights', 'Trains that take bicycles'] as $i => $title) {
    $topics[] = [$title, $i % 2 === 0 ? 'wren' : 'perry', 'open', 0, 0, $i, $ago(3000 + $i * 7000), $i % 3 === 0 ? ['phone-questions'] : [], $i === 1 ? ['unread', 'opened'] : []];
}

$db->transaction(static function () use ($db, $topics, $people, $reader, $boardId, $tagIds, $now, $row): void {
    foreach ($topics as [$title, $author, $status, $pinned, $locked, $replies, $lastAt, $slugs, $state]) {
        $authorId = $people[$author];
        $created = $replies === 0 ? $lastAt : (new DateTimeImmutable($lastAt))->modify('-10 hours')->format('Y-m-d H:i:s');
        $threadId = $row('threads', ['board_id' => $boardId, 'title' => $title], [
            'user_id' => $authorId, 'slug' => trim((string) preg_replace('/[^a-z0-9]+/', '-', strtolower($title)), '-'), 'created_at' => $created,
        ]);
        $opening = 'We wrote this down so the next person does not have to find it out again.';
        $openingId = $row('posts', ['thread_id' => $threadId, 'is_op' => 1], [
            'user_id' => $authorId, 'body' => $opening, 'body_html' => '<p>' . $opening . '</p>', 'created_at' => $created,
        ]);
        $lastId = $openingId;
        if ($status === 'solved') {
            foreach ([
                ['bartholomew', 60, 'Monday suits everyone who reads it on the way to work, and it leaves the weekend for the people who write it.'],
                ['bartholomew', 64, 'It also gives us a day to fix a late link.'],
            ] as [$who, $minutes, $body]) {
                $replyId = $row('posts', ['thread_id' => $threadId, 'is_op' => 0, 'body' => $body], ['user_id' => $people[$who], 'body_html' => '<p>' . $body . '</p>', 'created_at' => $created]);
                $db->run('UPDATE posts SET created_at = ? WHERE id = ?', [(new DateTimeImmutable($created))->modify("+$minutes minutes")->format('Y-m-d H:i:s'), $replyId]);
            }
            $db->run('UPDATE posts SET edited_at = ? WHERE id = ?', [(new DateTimeImmutable($created))->modify('+5 minutes')->format('Y-m-d H:i:s'), $openingId]);
            $db->run('DELETE FROM reactions WHERE post_id = ?', [$openingId]);
            foreach ([['bartholomew', '👍'], ['perry', '👍'], ['bartholomew', '🔥']] as [$who, $reaction]) {
                $db->run('INSERT INTO reactions (post_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)', [$openingId, $people[$who], $reaction, $created]);
            }
            $db->run('DELETE FROM thread_status_history WHERE thread_id = ?', [$threadId]);
            $db->run("INSERT INTO thread_status_history (thread_id, actor_id, previous_status, new_status, created_at) VALUES (?, ?, 'open', 'solved', ?)", [$threadId, $authorId, $lastAt]);
        }
        if ($replies > 0) {
            $answer = 'Thank you, that is exactly what I was missing.';
            $lastId = $row('posts', ['thread_id' => $threadId, 'is_op' => 0, 'body' => $answer], [
                'user_id' => $people['wren'], 'body_html' => '<p>' . $answer . '</p>', 'created_at' => $lastAt,
            ]);
        }
        $db->run('UPDATE posts SET created_at = ? WHERE id = ?', [$created, $openingId]);
        $db->run('UPDATE posts SET created_at = ? WHERE id = ?', [$lastAt, $lastId]);
        $db->run(
            'UPDATE threads SET status = ?, is_pinned = ?, is_locked = ?, reply_count = ?, created_at = ?, last_post_at = ?, last_post_id = ?, last_post_user_id = ?, accepted_answer_post_id = ? WHERE id = ?',
            [$status, $pinned, $locked, $replies, $created, $lastAt, $lastId, $lastId === $openingId ? $authorId : $people['wren'], $status === 'solved' ? $lastId : null, $threadId],
        );
        $db->run('DELETE FROM thread_tags WHERE thread_id = ?', [$threadId]);
        foreach ($slugs as $slug) {
            $db->run('INSERT INTO thread_tags (thread_id, tag_id, created_at) VALUES (?, ?, UTC_TIMESTAMP())', [$threadId, $tagIds[$slug]]);
        }

        // The reader's state: a missing cursor on a topic that was opened is unread; no row at all is never opened.
        $db->run('DELETE FROM thread_user WHERE user_id = ? AND thread_id = ?', [$reader, $threadId]);
        $db->run('DELETE FROM notifications WHERE user_id = ? AND thread_id = ?', [$reader, $threadId]);
        $db->run('DELETE FROM thread_assignments WHERE thread_id = ?', [$threadId]);
        $unread = in_array('unread', $state, true);
        if (!$unread || array_diff($state, ['unread']) !== []) {
            $db->run('INSERT INTO thread_user (user_id, thread_id, last_read_post_id, is_starred, snoozed_until) VALUES (?, ?, ?, ?, ?)', [
                $reader, $threadId, $unread ? null : $lastId, in_array('starred', $state, true) ? 1 : 0,
                in_array('snoozed', $state, true) ? $now->modify('+3 days')->format('Y-m-d H:i:s') : null,
            ]);
        }
        if (in_array('assigned', $state, true)) {
            $db->run('INSERT INTO thread_assignments (thread_id, assigned_user_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?)', [$threadId, $reader, $people['wren'], $created]);
        }
    }
    $db->run('UPDATE boards SET thread_count = ?, post_count = ?, last_post_at = ?, last_thread_id = (SELECT MAX(id) FROM threads WHERE board_id = ?) WHERE id = ?',
        [count($topics), count($topics) + array_sum(array_column($topics, 5)), $topics[0][6], $boardId, $boardId]);
    $db->run("INSERT IGNORE INTO follows (user_id, target_type, target_id) VALUES (?, 'board', ?)", [$reader, $boardId]);

    $wikiId = (int) $db->fetchValue('SELECT p.id FROM posts p JOIN threads t ON t.id = p.thread_id WHERE t.board_id = ? AND t.title = ? AND p.is_op = 1', [$boardId, 'What we pack for two nights']);
    $body = "Two of everything small, one of everything large.\n\n> Dry socks matter more than a second coat.";
    $html = "<p>Two of everything small, one of everything large.</p>\n<blockquote>\n<p>Dry socks matter more than a second coat.</p>\n</blockquote>";
    $db->run('UPDATE posts SET is_wiki = 1, body = ?, body_html = ? WHERE id = ?', [$body, $html, $wikiId]);
    $db->run('DELETE FROM post_revisions WHERE post_id = ?', [$wikiId]);
    foreach (['Two of everything.', $body] as $version) {
        $db->run('INSERT INTO post_revisions (post_id, editor_id, body, body_html, reason, created_at) VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP())', [$wikiId, $people['bartholomew'], $version, $html, 'wiki_enabled']);
    }
    $link = 'https://previews.example.test/phone-layout/packing';
    $db->run("DELETE FROM link_previews WHERE source_type = 'post' AND source_id = ?", [$wikiId]);
    $db->run(
        "INSERT INTO link_previews (source_type, source_id, url, url_hash, final_url, status, title, description, site_name, http_status, fetched_at, created_at)
         VALUES ('post', ?, ?, ?, ?, 'fetched', 'A packing list for the coast', 'What to carry when the next shop is a day away.', 'previews.example.test', 200, UTC_TIMESTAMP(), UTC_TIMESTAMP())",
        [$wikiId, $link, hash('sha256', $link), $link],
    );
    $db->run('UPDATE boards SET wiki_enabled = 1 WHERE id = ?', [$boardId]);
    // The product tour would cover the pages being measured.
    $db->run('UPDATE users SET onboarded_at = UTC_TIMESTAMP() WHERE onboarded_at IS NULL');
});

// [title of a group, who else is in it, how many of its last messages are unread, [author, minutes ago, words]]
$conversations = [
    'talk' => [null, ['wren'], 2, [
        ['wren', 1560, 'Do you still have the notes from the coast path?'],
        ['perry', 1551, 'I do. Would they help anyone else, or are they only useful to us?'],
        ['wren', 1540, 'They would help anyone who walks it in winter, I think.'],
        ['wren', 1539, 'The part about the tides most of all, because the signs there are wrong.'],
        ['perry', 1500, 'Then I will write it up properly this week and post it in Field notes.'],
        ['wren', 1490, 'Thank you. Say which car park you used, since the big one closes at dusk.'],
        ['wren', 1489, 'Yes'],
        ['wren', 1488, 'And the bus.'],
        ['perry', 1480, 'Good point, I will.'],
        ['wren', 58, 'I saw it go up this morning. The map makes all the difference.'],
        ['wren', 54, 'Could you add the bus times before Saturday?'],
    ]],
    'group' => ['Winter walk planning', ['wren', 'bartholomew'], 1, [
        ['perry', 400, 'Shall we settle the day here?'],
        ['wren', 300, 'Any evening but Wednesday.'],
        ['bartholomew', 185, 'Thursday works for me too. Shall we say half past six at the gate?'],
    ]],
    'long' => [null, ['bartholomew'], 0, [['bartholomew', 7400, 'Did the parcel come?'], ['perry', 7300, 'Yes, it came this morning. Thank you for the maps.']]],
    'older' => [null, ['oona'], 0, [['oona', 17300, 'The shelter is open again.']]],
    'oldest' => [null, ['tam'], 0, [['tam', 604900, 'See you next year!']]],
];
$rooms = [];
$db->transaction(static function () use ($db, $clearReader, $conversations, $people, $reader, $ago, &$rooms): void {
    $clearReader();
    foreach ($conversations as $name => [$title, $others, $unread, $messages]) {
        $lastAt = $ago($messages[count($messages) - 1][1]);
        $id = $db->insert(
            'INSERT INTO conversations (kind, title, owner_user_id, created_by, created_at, last_message_at) VALUES (?, ?, ?, ?, ?, ?)',
            [$title === null ? 'direct' : 'group', $title, $title === null ? null : $reader, $reader, $ago($messages[0][1]), $lastAt],
        );
        $sent = [];
        foreach ($messages as [$author, $minutes, $words]) {
            $sent[] = $db->insert('INSERT INTO dm_messages (conversation_id, user_id, body, body_html, created_at) VALUES (?, ?, ?, ?, ?)',
                [$id, $people[$author], $words, '<p>' . $words . '</p>', $ago($minutes)]);
        }
        $read = $sent[count($sent) - 1 - $unread];
        foreach ([...$others, 'perry'] as $who) {
            $db->run('INSERT INTO conversation_participants (conversation_id, user_id, role, joined_at, last_read_message_id) VALUES (?, ?, ?, ?, ?)',
                [$id, $people[$who], $title !== null && $who === 'perry' ? 'owner' : 'member', $ago($messages[0][1]), $read]);
        }
        $rooms[$name] = '/messages/' . $id;
    }
});

// The newest is the first on the page: [kind, who did it, minutes ago, which topic, read].
$notices = [
    ['new_thread', 'bartholomew', 17300, $word, 1],
    ['badge', null, 8700, null, 1],
    ['solved', 'wren', 1500, 'Moving the weekly digest to Monday mornings', 1],
    ['follow', 'tam', 900, null, 1],
    ['mention', 'wren', 600, 'Which night suits the most people for the winter walk?', 0],
    ['reaction', 'bartholomew', 300, 'Boots or shoes for wet ground', 1],
    ['reply', 'wren', 43, 'Boots or shoes for wet ground', 0],
];
$db->transaction(static function () use ($db, $notices, $people, $reader, $boardId, $ago, $clearReputation): void {
    foreach ($notices as [$kind, $who, $minutes, $title, $read]) {
        $about = $title === null ? null : $db->fetch('SELECT t.id, MIN(p.id) AS post_id FROM threads t JOIN posts p ON p.thread_id = t.id WHERE t.board_id = ? AND t.title = ? GROUP BY t.id', [$boardId, $title]);
        $db->run('INSERT INTO notifications (user_id, type, actor_id, thread_id, post_id, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [$reader, $kind, $who === null ? null : $people[$who], $about['id'] ?? null, $about['post_id'] ?? null, $read, $ago($minutes)]);
    }
    $clearReputation();
    foreach (['wren' => [12345, 1500], 'bartholomew' => [64, 1500], 'perry' => [38, 1500], 'oona' => [5, 90000]] as $who => [$points, $minutes]) {
        $db->run("INSERT INTO reputation_events (user_id, board_id, source_type, logical_key, delta, applied_delta, event_at) VALUES (?, ?, 'phone-layout', ?, ?, ?, ?)",
            [$people[$who], $boardId, 'phone-layout:' . $who, $points, $points, $ago($minutes)]);
        $db->run('UPDATE users SET reputation = ? WHERE id = ?', [$points, $people[$who]]);
    }
});

$db->transaction(static function () use ($db, $people, $clearProfiles): void {
    $clearProfiles();
    $db->run('UPDATE users SET pronouns = ?, location = ?, website = ?, bio = ? WHERE id = ?', [
        'they/them', 'Robin Hood\'s Bay', 'https://wren.example/coast',
        'Walks the coast in every season and writes down what the maps leave out.', $people['wren'],
    ]);
    foreach ([['Ask me about', 'Tides, buses and wet boots'], ['Time zone', 'UTC']] as $place => [$label, $value]) {
        $db->run('INSERT INTO user_profile_fields (user_id, label, value, position) VALUES (?, ?, ?, ?)', [$people['wren'], $label, $value, $place]);
    }
    $db->run("INSERT INTO user_badges (user_id, badge_id, awarded_at) SELECT ?, id, UTC_TIMESTAMP() FROM badges WHERE slug IN ('first-post', 'problem-solver', 'conversation-starter')", [$people['wren']]);
    foreach ([['bartholomew', 'perry'], ['wren', 'perry'], ['oona', 'perry'], ['perry', 'tam'], ['oona', 'wren'], ['bartholomew', 'wren']] as [$who, $whom]) {
        $db->run("INSERT INTO follows (user_id, target_type, target_id) VALUES (?, 'user', ?)", [$people[$who], $people[$whom]]);
    }
});

foreach ($presence as $username => [$minutes, $shown]) {
    $db->run('UPDATE users SET last_seen_at = ?, show_presence = ? WHERE id = ?', [$ago($minutes), $shown, $people[$username]]);
}

$topicId = static fn (string $title): int => (int) $db->fetchValue('SELECT id FROM threads WHERE board_id = ? AND title = ?', [$boardId, $title]);
$db->transaction(static function () use ($db, $people, $reader, $boardId, $topicId, $devices, $ago): void {
    // [what, which, on the forum, by email, how often]. The last topic is gone.
    foreach ([
        ['board', $boardId, 1, 0, 'instant'],
        ['thread', $topicId('Quiet carriages worth knowing'), 1, 1, 'instant'],
        ['thread', $topicId('Trains that take bicycles'), 0, 1, 'daily'],
        ['thread', 4294967295, 1, 1, 'instant'],
    ] as [$what, $which, $inApp, $email, $often]) {
        $db->run('INSERT INTO subscriptions (user_id, target_type, target_id, in_app_enabled, email_enabled, frequency) VALUES (?, ?, ?, ?, ?, ?)', [$reader, $what, $which, $inApp, $email, $often]);
    }
    foreach ($devices as $id => [$agent, $minutes]) {
        $db->run('INSERT INTO sessions (id, user_id, csrf_secret, ip, user_agent, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP() + INTERVAL 20 DAY)',
            [$id, $reader, hash('sha256', $id), inet_pton('203.0.113.7'), $agent, $ago($minutes), $ago($minutes)]);
    }
    $db->run('INSERT INTO webauthn_credentials (user_id, credential_id, public_key, nickname, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?)',
        [$reader, 'phone-layout-passkey', 'not a real key', 'My phone', $ago(90000), $ago(1500)]);
    $db->run('INSERT INTO blocks (user_id, blocked_user_id, created_at) VALUES (?, ?, ?)', [$reader, $people['edda'], $ago(30000)]);
    // Two drafts, one with a name of its own: [where it goes, revision, name, words, minutes ago].
    foreach ([
        ['/threads', 3, 'Walking the old railway in two days', 'The path is flat, the viaducts are open again, and there is a hostel halfway. I have the maps from last year, but the diversion near the tunnel is new, so please check the dates before you book a bed.', 47],
        ['/t/' . $topicId('What we pack for two nights') . '/reply', 1, null, 'A second pair of socks, always.', 4400],
    ] as [$context, $revision, $name, $words, $minutes]) {
        $db->run('INSERT INTO server_drafts (user_id, context_key, revision, title, body, updated_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP() + INTERVAL 20 DAY)',
            [$reader, str_replace('%', '~', rawurlencode($context)), $revision, $name, $words, $ago($minutes)]);
    }
    $boards = $db->insert('INSERT INTO board_folders (user_id, name, position) VALUES (?, ?, 1)', [$reader, 'On the road']);
    $db->run('INSERT INTO board_folder_boards (folder_id, board_id, position) VALUES (?, ?, 1)', [$boards, $boardId]);
    $bookmarks = $db->insert('INSERT INTO thread_bookmark_folders (user_id, name, position) VALUES (?, ?, 1)', [$reader, 'For the winter walk']);
    $db->run('INSERT INTO thread_bookmark_folder_threads (folder_id, thread_id, position) VALUES (?, ?, 1)', [$bookmarks, $topicId('Moving the weekly digest to Monday mornings')]);
    $db->run("INSERT INTO moderation_log (actor_id, action, target_type, target_id, reason, created_at) VALUES (?, 'warn', 'user', ?, ?, ?)",
        [$people['wren'], $reader, 'Please keep the planning for the walk in one topic, so that nobody misses a change.', $ago(4000)]);
    $db->run(
        "INSERT INTO moderation_appeals (appellant_id, target_type, target_id, original_action, target_summary, reason, status, resolution_note, resolved_by, resolved_at, created_at)
         VALUES (?, 'post', ?, 'delete_post', 'delete_post', ?, 'reversed', ?, ?, ?, ?)",
        [$reader, 1, 'It answered the question above it, and the link was the point of it.', 'You are right. The post is back.', $people['wren'], $ago(20000), $ago(21000)],
    );
});

$saved = $db->insert('INSERT INTO saved_feed_filters (user_id, name, filter_json) VALUES (?, ?, ?)',
    [$reader, 'Questions from the road', SavedFeedFilter::encode([$boardId], [$tagIds['phone-questions']])]);

$path = static fn (string $title): string => '/t/' . (string) $db->fetchValue("SELECT CONCAT(id, '-', slug) FROM threads WHERE board_id = ? AND title = ?", [$boardId, $title]);
echo json_encode(['board' => '/c/phone-rows', 'topics' => count($topics), 'locked' => $path($topics[0][0]), 'solved' => $path($topics[2][0]), 'mine' => $path('Boots or shoes for wet ground'), 'wiki' => $path('What we pack for two nights'), 'saved' => '/feeds/saved/' . $saved] + $rooms, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES), "\n";
