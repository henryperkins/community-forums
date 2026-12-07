<?php

declare(strict_types=1);

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;
use App\Repository\BoardMemberRepository;
use App\Repository\BoardRepository;
use App\Repository\PostRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadRepository;
use App\Repository\UserPreferenceRepository;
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
if (getenv('APP_ENV') !== 'test' || !preg_match('/^retroboards_e2e(?:_[a-z0-9]+)*$/D', (string) $config->get('db.database'))) {
    throw new RuntimeException('Saved-feed fixtures require a disposable browser database and APP_ENV=test.');
}
$db = new Database($config->get('db'));
$command = $argv[1] ?? 'reset';
$settings = new SettingRepository($db);
if (in_array($command, ['restore', 'tags-off', 'saved-feeds-off'], true)) {
    $db->transaction(function () use ($db, $settings, $command): void {
        $features = $settings->lockForUpdate('features', []);
        if ($command === 'restore') {
            // The standard browser seed inherits both flags from the application defaults.
            unset($features['tags'], $features['saved_feeds']);
            $db->run("UPDATE tags SET visibility='public', is_enabled=1 WHERE slug='keyboards'");
        } else {
            $features[$command === 'tags-off' ? 'tags' : 'saved_feeds'] = false;
        }
        $settings->set('features', $features);
    });
    return;
}

$db->transaction(function () use ($config, $db, $command): void {
    $users = new UserRepository($db);
    $user = $users->findByUsername('feedreader');
    if ($user === null && $command !== 'reset') {
        throw new RuntimeException('Reset the saved-feed fixture first.');
    }
    $viewer = (int) ($user['id'] ?? $users->create([
        'username' => 'feedreader', 'display_name' => 'Feed reader', 'email' => 'feedreader@retro.test',
        'password_hash' => (new PasswordHasher())->hash('password123'),
    ]));
    $actor = (int) $users->findByUsername('admin')['id'];
    $boards = new BoardRepository($db);
    $privateBoard = (int) $boards->findBySlug('staff-room')['id'];
    $members = new BoardMemberRepository($db);
    $prefs = new UserPreferenceRepository($db);
    switch ($command) {
        case 'grant-private':
            $members->add($privateBoard, $viewer, $actor);
            return;
        case 'revoke-private':
            $members->remove($privateBoard, $viewer);
            return;
        case 'hide-tag':
            $db->run("UPDATE tags SET visibility='hidden' WHERE slug='keyboards'");
            return;
        case 'disable-tag':
            $db->run("UPDATE tags SET is_enabled=0 WHERE slug='keyboards'");
            return;
        case 'dark-large':
            $prefs->merge($viewer, ['theme' => 'dark', 'font_size' => 'large']);
            return;
        case 'reset':
            break;
        default:
            throw new InvalidArgumentException('Unknown saved-feed fixture command.');
    }

    // Only this cast member's saved feeds and membership are reset between cases.
    $db->run('UPDATE users SET email_verified_at=UTC_TIMESTAMP(), onboarded_at=UTC_TIMESTAMP() WHERE id=?', [$viewer]);
    $db->run('DELETE FROM saved_feed_filters WHERE user_id=?', [$viewer]);
    $prefs->merge($viewer, ['theme' => 'light', 'font_size' => 'medium']);
    $members->remove($privateBoard, $viewer);

    $tags = new TagRepository($db);
    $accessibility = (int) $tags->visiblePublicBySlug('accessibility')['id'];
    $keyboards = (int) $tags->visiblePublicBySlug('keyboards')['id'];
    // The discovery fixture supplies a two-tag topic and an Accessibility-only topic.
    // The standard welcome topic supplies the opposite, Keyboards-only control.
    $welcome = (int) $db->fetchValue("SELECT id FROM threads WHERE title='Welcome to RetroBoards' ORDER BY id LIMIT 1");
    $db->run('INSERT IGNORE INTO thread_tags (thread_id, tag_id, added_by, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$welcome, $keyboards, $actor]);
    $title = 'Staff workshop minutes';
    $privateTopic = $db->fetchValue('SELECT id FROM threads WHERE board_id=? AND user_id=? AND title=?', [$privateBoard, $actor, $title]);
    if ($privateTopic === false) {
        $posting = new PostingService(
            $db, new ThreadRepository($db), new PostRepository($db), $boards, $users,
            new Markdown(new HtmlSanitizer()), new WriteGate(), new BoardPolicy(), $config,
        );
        $privateTopic = $posting->createThread($users->findEntity($actor), [
            'board_id' => $privateBoard, 'title' => $title, 'body' => 'Notes from the staff workshop.',
        ])['thread_id'];
    }
    $tags->setForThread((int) $privateTopic, [$accessibility, $keyboards], $actor);
});
