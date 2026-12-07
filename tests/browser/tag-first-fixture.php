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
$db->transaction(function () use ($db, $config): void {
    $users = new \App\Repository\UserRepository($db);
    $member = $users->findByUsername('tagreader');
    $memberId = $member['id'] ?? $users->create([
        'username' => 'tagreader', 'display_name' => 'Tag reader', 'email' => 'tagreader@retro.test',
        'password_hash' => (new \App\Security\PasswordHasher())->hash('password123'),
    ]);
    $db->run('UPDATE users SET onboarded_at=UTC_TIMESTAMP() WHERE id=?', [$memberId]);
    // Scope repeat-run cleanup to the account and topics created by this suite.
    $removed = $db->run("UPDATE threads SET is_deleted=1 WHERE is_deleted=0 AND user_id = ? AND (title REGEXP '^Keyboard workshop [0-9]+$' OR title = 'Keyboard navigation in the topic composer')", [$memberId])->rowCount();
    if ($removed > 0) {
        $db->run("UPDATE posts p JOIN threads t ON t.id=p.thread_id SET p.is_deleted=1 WHERE t.is_deleted=1 AND t.user_id=? AND p.user_id=? AND (t.title REGEXP '^Keyboard workshop [0-9]+$' OR t.title='Keyboard navigation in the topic composer')", [$memberId, $memberId]);
        $repair = new \App\Service\RepairService($db);
        $repair->repairBoardCounters();
        $repair->repairUserPostCounts();
    }
    $db->run("DELETE f FROM follows f JOIN tags t ON t.id=f.target_id WHERE f.user_id=? AND f.target_type='tag' AND t.slug='keyboards'", [$memberId]);
    $tags = new TagRepository($db);
    $boards = new BoardRepository($db);
    $actor = (int) $db->fetch("SELECT id FROM users WHERE username='admin'")['id'];
    $topic = (int) $db->fetch("SELECT id FROM threads WHERE title='Mobile layout looks great' ORDER BY id LIMIT 1")['id'];
    foreach (['Accessibility', 'Switches', 'Keycaps', 'Layouts', 'Shortcuts', 'Ergonomics'] as $name) {
        $slug = strtolower($name);
        $id = $tags->findBySlug($slug)['id'] ?? $tags->create($slug, $name, null, $actor);
        if ($slug === 'accessibility') {
            $db->run('INSERT IGNORE INTO thread_tags (thread_id, tag_id, added_by, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$topic, $id, $actor]);
            $announcement = 'Accessibility review: try the forum with a keyboard';
            $second = $db->fetch('SELECT id FROM threads WHERE title=? AND user_id=?', [$announcement, $actor])['id'] ?? null;
            if ($second === null) {
                $posting = new \App\Service\PostingService(
                    $db, new \App\Repository\ThreadRepository($db), new \App\Repository\PostRepository($db),
                    $boards, $users, new \App\Support\Markdown(new \App\Support\HtmlSanitizer()),
                    new \App\Security\WriteGate(), new \App\Security\BoardPolicy(), $config,
                );
                $second = $posting->createThread($users->findEntity($actor), [
                    'board_id' => $boards->findBySlug('announcements')['id'], 'title' => $announcement,
                    'body' => 'Try browsing Discussions with just your keyboard. Which controls could be easier to reach?',
                ])['thread_id'];
            }
            $db->run('INSERT IGNORE INTO thread_tags (thread_id, tag_id, added_by, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$second, $id, $actor]);
            $old = $db->fetch("SELECT id FROM tags WHERE slug='old-accessibility'")['id'] ?? $tags->create('old-accessibility', 'Former accessibility', null, $actor);
            $tags->mergeInto((int) $old, (int) $id);
            // Recreate a historical alias pointing to the now-disabled source.
            $db->run("INSERT INTO tag_aliases (alias_slug, tag_id, created_at) VALUES ('historical-accessibility', ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE tag_id=?", [$old, $old]);
        }
    }
    if ($boards->findBySlug('untagged-browser') === null) {
        $boards->create(['category_id' => (int) $boards->findBySlug('general')['category_id'], 'slug' => 'untagged-browser', 'name' => 'Untagged board', 'tags_enabled' => 0]);
    }
});
