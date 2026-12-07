<?php

declare(strict_types=1);

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;
use App\Repository\BoardRepository;
use App\Repository\PostRepository;
use App\Repository\ThreadRepository;
use App\Repository\UserRepository;
use App\Security\BoardPolicy;
use App\Security\WriteGate;
use App\Service\PostingService;
use App\Support\HtmlSanitizer;
use App\Support\Markdown;

$root = dirname(__DIR__, 2);
require $root . '/vendor/autoload.php';
Env::load($root . '/.env');
$config = Config::fromFile($root . '/config/config.php');
if (!preg_match('/^retroboards_e2e(?:_[a-z0-9_]+)?$/D', $config->get('db.database'))) {
    throw new RuntimeException('Use the browser evidence database.');
}
$db = new Database($config->get('db'));
$title = 'Registration on a later topic page';
$path = $db->transaction(static function () use ($config, $db, $title): string {
    $boardId = $db->fetchValue("SELECT id FROM boards WHERE slug = 'feedback'");
    $thread = $db->fetch('SELECT id, slug FROM threads WHERE board_id = ? AND title = ?', [$boardId, $title]);
    if ($thread !== null) {
        return '/t/' . $thread['id'] . '-' . $thread['slug'];
    }
    $users = new UserRepository($db);
    $author = $users->findEntity((int) $db->fetchValue("SELECT id FROM users WHERE username = 'admin'"));
    if ($boardId === false || $author === null) {
        throw new RuntimeException('Seed the browser fixture before creating the paginated topic.');
    }
    $posting = new PostingService(
        $db, new ThreadRepository($db), new PostRepository($db), new BoardRepository($db),
        $users, new Markdown(new HtmlSanitizer()), new WriteGate(), new BoardPolicy(), $config,
    );
    $thread = $posting->createThread($author, ['board_id' => (int) $boardId, 'title' => $title, 'body' => 'Opening post.']);
    $pageSize = (int) $config->get('pagination.posts_per_page');
    for ($i = 1; $i <= $pageSize; $i++) {
        $posting->reply($author, $thread['thread_id'], ['body' => $i === $pageSize ? 'Reply on the second page.' : 'Reply ' . $i]);
    }
    return '/t/' . $thread['thread_id'] . '-' . $thread['slug'];
});
echo $path, PHP_EOL;
