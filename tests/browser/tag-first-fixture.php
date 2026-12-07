<?php

declare(strict_types=1);

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;
use App\Repository\BoardRepository;
use App\Repository\TagRepository;

$root = dirname(__DIR__, 2);
require $root . '/vendor/autoload.php';
Env::load($root . '/.env');
$config = Config::fromFile($root . '/config/config.php');
if (!preg_match('/^retroboards_(?:tag_r1_e2e|e2e(?:_[a-z0-9_]+)?)$/', (string) $config->get('db.database'))) {
    throw new RuntimeException('Browser fixture requires an isolated evidence database.');
}
$db = new Database($config->get('db'));
$db->transaction(function () use ($db): void {
    $users = new \App\Repository\UserRepository($db);
    $member = $users->findByUsername('tagreader');
    $memberId = $member['id'] ?? $users->create([
        'username' => 'tagreader', 'display_name' => 'Tag reader', 'email' => 'tagreader@retro.test',
        'password_hash' => (new \App\Security\PasswordHasher())->hash('password123'),
    ]);
    $db->run('UPDATE users SET onboarded_at=UTC_TIMESTAMP() WHERE id=?', [$memberId]);
    $tags = new TagRepository($db);
    $actor = (int) $db->fetch("SELECT id FROM users WHERE username='admin'")['id'];
    $topic = (int) $db->fetch("SELECT id FROM threads WHERE title='Share your favourite keyboard shortcuts' ORDER BY id LIMIT 1")['id'];
    foreach (['Keyboards', 'Switches', 'Keycaps', 'Layouts', 'Shortcuts', 'Ergonomics'] as $name) {
        $slug = strtolower($name);
        $id = $tags->findBySlug($slug)['id'] ?? $tags->create($slug, $name, null, $actor);
        if ($slug === 'keyboards') {
            $db->run('INSERT IGNORE INTO thread_tags (thread_id, tag_id, added_by, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$topic, $id, $actor]);
            $db->run("INSERT IGNORE INTO tag_aliases (alias_slug, tag_id, created_at) VALUES ('old-keyboards', ?, UTC_TIMESTAMP())", [$id]);
        }
    }
    $boards = new BoardRepository($db);
    if ($boards->findBySlug('untagged-browser') === null) {
        $boards->create(['category_id' => (int) $boards->findBySlug('general')['category_id'], 'slug' => 'untagged-browser', 'name' => 'Untagged board', 'tags_enabled' => 0]);
    }
});
