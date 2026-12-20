<?php

declare(strict_types=1);

/*
 * Thread-view audit Stage 3 fixture. Creates, once, a 22-page topic and a
 * member who reads it, and on every call puts that member's read position
 * back at reply 225, so the first unread reply is on page 12 whichever
 * project ran first. Prints the paths the spec needs as JSON.
 */

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;
use App\Repository\BoardRepository;
use App\Repository\PostRepository;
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

// Live posts in reading order: index 0 is the opening post, index n is reply n.
$postIds = array_map('intval', array_column($db->fetchAll(
    'SELECT id FROM posts WHERE thread_id = ? AND is_deleted = 0 AND is_pending = 0 ORDER BY created_at, id',
    [$long['id']],
), 'id'));
$db->run('INSERT INTO thread_user (user_id, thread_id, last_read_post_id, is_starred) VALUES (?, ?, ?, 0)
    ON DUPLICATE KEY UPDATE last_read_post_id = VALUES(last_read_post_id)', [$readerId, $long['id'], $postIds[225]]);

echo json_encode([
    'reader' => $readerEmail,
    'long_topic' => '/t/' . $long['id'] . '-' . $long['slug'],
    'first_unread_post' => $postIds[226],
]), "\n";
