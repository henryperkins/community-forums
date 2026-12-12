<?php

declare(strict_types=1);

/**
 * Release B browser fixture: composer taxonomy and tag governance.
 *
 *   php tests/browser/composer-taxonomy-release-b-fixture.php setup    prints the JSON contract below
 *   php tests/browser/composer-taxonomy-release-b-fixture.php cleanup  retires the suite's rows
 *
 * Contract (setup output):
 *   {"boards":{"open":B,"quiet":B,"staff":B,"private":B},                    B = {"slug","name"}
 *    "primary":[{"slug","name","tone"} x3], "facets":[{"slug","name"} x6],
 *    "alias":{"slug","tag"}, "members":{"default":"composer","large":"composer_large","deputy":"bench_deputy"},
 *    "topics":{"tools":{"id","slug","title"}}}
 *
 * Members sign in as <name>@retro.test / password123 and are onboarded.
 * composer_large reads with Large text and the dark theme. Setup runs once per
 * Playwright project, after the previous project's cleanup, so every write is
 * repeatable: tags are found by slug directly (findBySlug() skips disabled
 * ones), the alias, moderator and memberships are added only when missing.
 *
 * Cleanup restores the default-board setting, disables the suite's tags,
 * demotes its Primary tags and hides its boards in one transaction. Topic
 * retirement is scoped to the suite's own boards. The admin catalogue's Primary
 * order lists disabled tags too, so a disabled Primary tag at position 0 would
 * still lead tag-taxonomy.spec.ts's order check.
 */

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;
use App\Repository\BoardMemberRepository;
use App\Repository\BoardModeratorRepository;
use App\Repository\BoardRepository;
use App\Repository\CategoryRepository;
use App\Repository\PostRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadRepository;
use App\Repository\UserPreferenceRepository;
use App\Repository\UserRepository;
use App\Security\BoardPolicy;
use App\Security\FileRateLimiter;
use App\Security\PasswordHasher;
use App\Security\WriteGate;
use App\Service\PostingService;
use App\Service\RepairService;
use App\Support\HtmlSanitizer;
use App\Support\Markdown;

$root = dirname(__DIR__, 2);
require $root . '/vendor/autoload.php';
Env::load($root . '/.env');
$config = Config::fromFile($root . '/config/config.php');
if (!preg_match('/^retroboards_e2e(_[a-z0-9_]+)?$/D', (string) $config->get('db.database'))) {
    fwrite(STDERR, "The Release B fixture needs a private retroboards_e2e_* database.\n");
    exit(1);
}
$command = $argv[1] ?? '';
if (!in_array($command, ['setup', 'cleanup'], true)) {
    fwrite(STDERR, "Usage: php tests/browser/composer-taxonomy-release-b-fixture.php setup|cleanup\n");
    exit(2);
}

const BOARDS = [
    'open' => ['slug' => 'release-b-open', 'name' => 'Bench Open', 'attrs' => []],
    'quiet' => ['slug' => 'release-b-quiet', 'name' => 'Bench Quiet', 'attrs' => ['tags_enabled' => 0]],
    'staff' => ['slug' => 'release-b-staff', 'name' => 'Bench Staff', 'attrs' => ['post_min_role' => 'moderator']],
    'private' => ['slug' => 'release-b-private', 'name' => 'Bench Private', 'attrs' => ['visibility' => 'private']],
];
const PRIMARY = [
    ['slug' => 'release-b-hardware', 'name' => 'Bench Hardware', 'tone' => 'teal'],
    ['slug' => 'release-b-software', 'name' => 'Bench Software', 'tone' => 'indigo'],
    ['slug' => 'release-b-community', 'name' => 'Bench Community', 'tone' => 'amber'],
];
const FACETS = [
    ['slug' => 'release-b-pedals', 'name' => 'Pedal boards'],
    ['slug' => 'release-b-cables', 'name' => 'Cable looms'],
    ['slug' => 'release-b-mounts', 'name' => 'Desk mounts'],
    ['slug' => 'release-b-cases', 'name' => 'Case foam'],
    ['slug' => 'release-b-firmware', 'name' => 'Firmware forks'],
    ['slug' => 'release-b-glow', 'name' => 'Underglow'],
];
const ALIAS = ['slug' => 'release-b-cable-loom-old', 'tag' => 'release-b-cables'];
const MEMBERS = ['default' => 'composer', 'large' => 'composer_large', 'deputy' => 'bench_deputy'];
const TOOLS_TITLE = 'Bench tools topic';

$db = new Database($config->get('db'));
$stateFile = $root . '/storage/cache/release-b-fixture.json';
$users = new UserRepository($db);
$boards = new BoardRepository($db);
$tags = new TagRepository($db);
$posting = new PostingService(
    $db, new ThreadRepository($db), new PostRepository($db), $boards, $users,
    new Markdown(new HtmlSanitizer()), new WriteGate(), new BoardPolicy(), $config,
);
$tagSlugs = [...array_column(PRIMARY, 'slug'), ...array_column(FACETS, 'slug')];
$boardSlugs = array_column(BOARDS, 'slug');
$inList = static fn (array $values): string => implode(', ', array_fill(0, count($values), '?'));

// Retire only topics on this suite's boards, then recompute the denormalised
// counters. A "Bench " topic on an unrelated board is not this fixture's row.
$retire = static function () use ($db, $boardSlugs, $inList): void {
    $boardFilter = 'b.slug IN (' . $inList($boardSlugs) . ')';
    $db->run("UPDATE posts p JOIN threads t ON t.id = p.thread_id JOIN boards b ON b.id = t.board_id SET p.is_deleted = 1 WHERE t.is_deleted = 0 AND t.title LIKE 'Bench %' AND $boardFilter", $boardSlugs);
    $db->run("UPDATE threads t JOIN boards b ON b.id = t.board_id SET t.is_deleted = 1 WHERE t.is_deleted = 0 AND t.title LIKE 'Bench %' AND $boardFilter", $boardSlugs);
    $repair = new RepairService($db);
    $repair->repairBoardCounters();
    $repair->repairUserPostCounts();
};

if ($command === 'cleanup') {
    $db->transaction(function () use ($db, $stateFile, $retire, $tagSlugs, $boardSlugs, $inList): void {
        $retire();
        if (is_file($stateFile)) {
            $saved = json_decode((string) file_get_contents($stateFile), true);
            if (is_array($saved) && ($saved['present'] ?? false)) {
                $db->run('INSERT INTO settings (`key`, `value`, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), updated_at = VALUES(updated_at)', [
                    'default_compose_board_id', $saved['value'], $saved['updated_at'],
                ]);
            } else {
                $db->run("DELETE FROM settings WHERE `key` = 'default_compose_board_id'");
            }
        }
        // Demote as well as disable: the admin catalogue's Primary order lists disabled tags.
        $db->run("UPDATE tags SET is_enabled = 0, kind = 'secondary' WHERE slug IN (" . $inList($tagSlugs) . ')', $tagSlugs);
        $db->run("UPDATE boards SET visibility = 'hidden' WHERE slug IN (" . $inList($boardSlugs) . ')', $boardSlugs);
    });
    if (is_file($stateFile)) {
        unlink($stateFile);
    }
    exit(0);
}

// Keep the original operator setting from the first setup, so a repeated setup
// cannot overwrite it with the fixture's own Automatic value.
if (!is_file($stateFile)) {
    $original = $db->fetch("SELECT `value`, updated_at FROM settings WHERE `key` = 'default_compose_board_id'");
    file_put_contents($stateFile, json_encode($original === null ? ['present' => false] : [
        'present' => true, 'value' => $original['value'], 'updated_at' => $original['updated_at'],
    ], JSON_THROW_ON_ERROR));
}

$tools = $db->transaction(function () use ($db, $config, $users, $boards, $tags, $posting, $retire): array {
    $retire();
    $db->run("DELETE FROM settings WHERE `key` = 'default_compose_board_id'");
    $adminId = (int) $users->findByUsername('admin')['id'];

    $member = static function (string $username, array $prefs) use ($db, $users): int {
        $row = $users->findByUsername($username);
        $id = $row !== null ? (int) $row['id'] : $users->create([
            'username' => $username, 'display_name' => ucfirst(str_replace('_', ' ', $username)), 'email' => $username . '@retro.test',
            'password_hash' => (new PasswordHasher())->hash('password123'),
        ]);
        $db->run('UPDATE users SET onboarded_at = UTC_TIMESTAMP() WHERE id = ?', [$id]);
        (new UserPreferenceRepository($db))->merge($id, $prefs);
        return $id;
    };
    $ids = [
        'default' => $member(MEMBERS['default'], ['font_size' => 'medium', 'theme' => null]),
        'large' => $member(MEMBERS['large'], ['font_size' => 'large', 'theme' => 'dark']),
        'deputy' => $member(MEMBERS['deputy'], ['font_size' => 'medium', 'theme' => null]),
    ];
    $limiter = new FileRateLimiter((string) $config->get('paths.ratelimit'));
    foreach ($ids as $id) {
        $limiter->clear('rl:post:u' . $id);
    }
    $db->run('DELETE FROM server_drafts WHERE user_id IN (?, ?, ?)', array_values($ids));

    // Look the slug up directly: findBySlug() skips the disabled tags a previous cleanup left.
    $tag = static function (string $slug, string $name, string $kind, string $tone, int $position) use ($db, $tags, $adminId): int {
        $id = $db->fetchValue('SELECT id FROM tags WHERE slug = ?', [$slug]);
        if ($id === false) {
            return $tags->create($slug, $name, null, $adminId, $kind, $tone, $position);
        }
        $tags->update((int) $id, $slug, $name, null, true, 'public', $kind, $tone, $position);
        return (int) $id;
    };
    foreach (PRIMARY as $i => $primary) {
        $tag($primary['slug'], $primary['name'], 'primary', $primary['tone'], $i);
    }
    $facetIds = [];
    foreach (FACETS as $i => $facet) {
        $facetIds[] = $tag($facet['slug'], $facet['name'], 'secondary', 'neutral', $i);
    }
    if ($db->fetchValue('SELECT 1 FROM tag_aliases WHERE alias_slug = ?', [ALIAS['slug']]) === false) {
        $tags->insertAlias((int) $db->fetchValue('SELECT id FROM tags WHERE slug = ?', [ALIAS['tag']]), ALIAS['slug']);
    }

    $categoryId = $db->fetchValue('SELECT id FROM categories WHERE name = ?', ['Release B bench']);
    $categoryId = $categoryId === false ? (new CategoryRepository($db))->create('Release B bench') : (int) $categoryId;
    $rows = [];
    foreach (BOARDS as $key => $board) {
        if ($boards->findBySlug($board['slug']) === null) {
            $boards->create(['category_id' => $categoryId, 'slug' => $board['slug'], 'name' => $board['name']] + $board['attrs']);
        }
        // Cleanup hides the boards, so every setup sets their visibility again.
        $db->run('UPDATE boards SET visibility = ? WHERE slug = ?', [$board['attrs']['visibility'] ?? 'public', $board['slug']]);
        $rows[$key] = $boards->findBySlug($board['slug']);
    }
    $moderators = new BoardModeratorRepository($db);
    if (!$moderators->isModerator((int) $rows['staff']['id'], $ids['deputy'])) {
        $moderators->assign((int) $rows['staff']['id'], $ids['deputy']);
    }
    $memberships = new BoardMemberRepository($db);
    foreach ([$ids['default'], $ids['large']] as $userId) {
        if (!$memberships->isMember((int) $rows['private']['id'], $userId)) {
            $memberships->add((int) $rows['private']['id'], $userId, $adminId);
        }
    }

    $result = $posting->createThread($users->findEntity($ids['default']), [
        'board_id' => (int) $rows['open']['id'], 'title' => TOOLS_TITLE,
        'body' => 'Opening post for the Release B browser evidence.',
    ]);
    $tags->setForThread((int) $result['thread_id'], array_slice($facetIds, 0, 2), $ids['default']);
    return ['id' => (int) $result['thread_id'], 'slug' => (string) $result['slug'], 'title' => TOOLS_TITLE];
});

echo json_encode([
    'boards' => array_map(static fn (array $board): array => ['slug' => $board['slug'], 'name' => $board['name']], BOARDS),
    'primary' => PRIMARY,
    'facets' => FACETS,
    'alias' => ALIAS,
    'members' => MEMBERS,
    'topics' => ['tools' => $tools],
], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
