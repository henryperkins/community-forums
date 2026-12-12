<?php

declare(strict_types=1);

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;
use App\Repository\BoardModeratorRepository;
use App\Repository\BoardRepository;
use App\Repository\PostRepository;
use App\Repository\SubscriptionRepository;
use App\Repository\ThreadRepository;
use App\Repository\UserRepository;
use App\Security\PasswordHasher;
use App\Support\Str;

require dirname(__DIR__, 2) . '/vendor/autoload.php';
Env::load(getcwd() . '/.env');
$db = new Database(Config::fromFile(getcwd() . '/config/config.php')->get('db'));
if (!str_ends_with((string) $db->fetchValue('SELECT DATABASE()'), '_e2e')) {
    throw new RuntimeException('Topic tools fixtures require a dedicated browser database ending in _e2e.');
}
$boards = new BoardRepository($db);
$users = new UserRepository($db);
$moderators = new BoardModeratorRepository($db);
$threads = new ThreadRepository($db);
$posts = new PostRepository($db);
$owner = (int) $users->findByUsername('bob')['id'];
$admin = (int) $users->findByUsername('admin')['id'];
$category = (int) $boards->findBySlug('general')['category_id'];
$board = static function (string $slug, string $name) use ($boards, $moderators, $users, $category): int {
    // Other seed accounts have their own board permissions and lifecycle tests.
    $mod = $users->findByUsername('toolsmod')['id'] ?? null;
    if ($mod === null) {
        $mod = $users->create([
            'username' => 'toolsmod', 'display_name' => 'Workshop Moderator', 'email' => 'toolsmod@retro.test',
            'password_hash' => (new PasswordHasher())->hash('password123'), 'role' => 'user', 'status' => 'active',
        ]);
        $users->markEmailVerified($mod);
    }
    $id = (int) ($boards->findBySlug($slug)['id'] ?? $boards->create([
        'name' => $name, 'slug' => $slug, 'category_id' => $category,
    ]));
    $moderators->assign($id, (int) $mod);
    return $id;
};
$topic = static function (int $boardId, int $author, string $title, int $replies = 0) use ($threads, $posts, $boards, $users): array {
    $slug = Str::slug($title);
    $id = $threads->create($boardId, $author, $title, $slug);
    for ($i = 0; $i <= $replies; ++$i) {
        $body = $i === 0 ? 'Which part of the workshop should we cover next?' : "Workshop suggestion $i";
        $posts->create([
            'thread_id' => $id, 'user_id' => $author, 'is_op' => $i === 0,
            'body' => $body, 'body_html' => '<p>' . $body . '</p>',
        ]);
    }
    $threads->incrementReplyCount($id, $replies);
    $threads->recomputeLastPost($id);
    $users->incrementPostCount($author, 1 + $replies);
    $boards->onThreadCreated($boardId, $id, gmdate('Y-m-d H:i:s'));
    if ($replies > 0) {
        $boards->incrementPostCount($boardId, $replies);
    }
    return ['id' => $id, 'url' => "/t/$id-$slug"];
};

switch ($argv[1]) {
    case 'topics':
        $workshop = $board('tools-workshop', 'Workshop');
        $source = $topic($workshop, $owner, 'Planning the autumn workshop', 22);
        $target = $topic((int) $boards->findBySlug('staff-room')['id'], $admin, 'Workshop dates and volunteers');
        (new SubscriptionRepository($db))->set($owner, 'thread', $source['id'], false, false, 'off');
        $result = ['board' => $workshop, 'source' => $source, 'target' => $target];
        break;
    case 'destination':
        $result = $board('tools-temporary-destination', 'Temporary destination');
        break;
    case 'remove-destination':
        $id = $boards->findBySlug('tools-temporary-destination')['id'] ?? null;
        if ($id !== null && !$db->fetchValue('SELECT 1 FROM threads WHERE board_id = ?', [$id])) {
            $boards->delete((int) $id);
        }
        $result = true;
        break;
    case 'archive':
    case 'unarchive':
        $boards->setArchived((int) $boards->findBySlug('tools-workshop')['id'], $argv[1] === 'archive');
        $result = true;
        break;
    case 'actions':
        $result = $db->fetchAll(
            "SELECT action FROM moderation_log WHERE target_id = ? AND target_type = 'thread' ORDER BY id",
            [(int) $argv[2]],
        );
        break;
    default:
        throw new InvalidArgumentException('Unknown topic tools fixture.');
}
echo json_encode($result, JSON_THROW_ON_ERROR);
