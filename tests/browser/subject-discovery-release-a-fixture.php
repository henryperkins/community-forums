<?php

declare(strict_types=1);

/**
 * Release A browser fixture: subject discovery and catch-up.
 *
 *   php tests/browser/subject-discovery-release-a-fixture.php setup    prints the JSON contract below
 *   php tests/browser/subject-discovery-release-a-fixture.php cleanup  restores the cutover, retires the topics
 *
 * Contract (setup output):
 *   {"subject":"release-a-primary","facet":"release-a-secondary","other":"release-a-other",
 *    "members":{"default":"catchup","large":"catchup_large"},
 *    "topics":{"new":T,"replied":T,"marked":T,"read":T,"private":T,"anonymous":T}}   T = {"id","slug","title"}
 *
 * Members sign in as <name>@retro.test / password123 and are onboarded; both
 * have the same reading state. Running setup again gives the same state.
 *
 * Cleanup also disables the suite's tags, demotes its Primary tag and hides its
 * boards, so specs that run later on the same database never list them: the
 * Primary tag has position 0 and would otherwise lead every Primary tag list,
 * including the admin catalogue's, which shows disabled tags. Setup restores all
 * three, finding the tags by slug because findBySlug() skips disabled ones.
 */

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;
use App\Repository\BoardMemberRepository;
use App\Repository\BoardRepository;
use App\Repository\PostRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadRepository;
use App\Repository\ThreadUserRepository;
use App\Repository\UserPreferenceRepository;
use App\Repository\UserRepository;
use App\Security\BoardPolicy;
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
    fwrite(STDERR, "The Release A fixture needs a private retroboards_e2e_* database.\n");
    exit(1);
}
$command = $argv[1] ?? '';
if (!in_array($command, ['setup', 'cleanup'], true)) {
    fwrite(STDERR, "Usage: php tests/browser/subject-discovery-release-a-fixture.php setup|cleanup\n");
    exit(2);
}

$db = new Database($config->get('db'));
$stateFile = $root . '/storage/cache/release-a-fixture.json';
$settings = new SettingRepository($db);
$users = new UserRepository($db);
$boards = new BoardRepository($db);
$tags = new TagRepository($db);
$readers = new ThreadUserRepository($db);
$members = new BoardMemberRepository($db);
$posting = new PostingService(
    $db, new ThreadRepository($db), new PostRepository($db), $boards, $users,
    new Markdown(new HtmlSanitizer()), new WriteGate(), new BoardPolicy(), $config,
);

// Every topic this suite creates starts with "Release A ", so retiring them is
// scoped to the suite's own rows; counters are then recomputed.
$retire = static function () use ($db): void {
    $db->run("UPDATE posts p JOIN threads t ON t.id = p.thread_id SET p.is_deleted = 1 WHERE t.is_deleted = 0 AND t.title LIKE 'Release A %'");
    $db->run("UPDATE threads SET is_deleted = 1 WHERE is_deleted = 0 AND title LIKE 'Release A %'");
    $repair = new RepairService($db);
    $repair->repairBoardCounters();
    $repair->repairUserPostCounts();
};

if ($command === 'cleanup') {
    $retire();
    // The admin catalogue's Primary order lists disabled tags too, so demote as well as disable.
    $db->run("UPDATE tags SET is_enabled = 0, kind = 'secondary' WHERE slug IN ('release-a-primary', 'release-a-secondary', 'release-a-other')");
    $db->run("UPDATE boards SET visibility = 'hidden' WHERE slug IN ('release-a-private', 'release-a-anon')");
    if (is_file($stateFile)) {
        $saved = json_decode((string) file_get_contents($stateFile), true);
        $settings->set('engagement_cutover_at', is_array($saved) && is_string($saved['engagement_cutover_at'] ?? null)
            ? $saved['engagement_cutover_at'] : ThreadUserRepository::NO_CUTOVER);
        unlink($stateFile);
    }
    exit(0);
}

// Keep the original cutover from the first setup, so a repeated setup cannot
// overwrite it with this fixture's own value.
if (!is_file($stateFile)) {
    file_put_contents($stateFile, json_encode([
        'engagement_cutover_at' => $settings->getString('engagement_cutover_at', ThreadUserRepository::NO_CUTOVER),
    ]));
}

$topics = $db->transaction(function () use ($db, $settings, $users, $boards, $tags, $readers, $members, $posting, $retire): array {
    $retire();
    $settings->set('engagement_cutover_at', '2000-01-01 00:00:00');
    $adminId = (int) $users->findByUsername('admin')['id'];
    $aliceId = (int) $users->findByUsername('alice')['id'];

    $member = static function (string $username, string $fontSize) use ($db, $users): int {
        $row = $users->findByUsername($username);
        $id = $row !== null ? (int) $row['id'] : $users->create([
            'username' => $username, 'display_name' => ucfirst(str_replace('_', ' ', $username)), 'email' => $username . '@retro.test',
            'password_hash' => (new PasswordHasher())->hash('password123'),
        ]);
        $db->run('UPDATE users SET onboarded_at = UTC_TIMESTAMP() WHERE id = ?', [$id]);
        (new UserPreferenceRepository($db))->merge($id, ['font_size' => $fontSize]);
        return $id;
    };
    $readerIds = [$member('catchup', 'medium'), $member('catchup_large', 'large')];

    // Look the slug up directly: findBySlug() skips the disabled tags a previous cleanup left.
    $tag = static function (string $slug, string $name, string $kind, string $tone) use ($db, $tags, $adminId): int {
        $id = $db->fetchValue('SELECT id FROM tags WHERE slug = ?', [$slug]);
        if ($id === false) {
            return $tags->create($slug, $name, null, $adminId, $kind, $tone, 0);
        }
        $tags->update((int) $id, $slug, $name, null, true, 'public', $kind, $tone, 0);
        return (int) $id;
    };
    $subject = $tag('release-a-primary', 'Release A subject', 'primary', 'teal');
    $facet = $tag('release-a-secondary', 'Release A facet', 'secondary', 'neutral');
    $other = $tag('release-a-other', 'Release A other', 'secondary', 'neutral');

    $general = $boards->findBySlug('general');
    $board = static function (string $slug, string $name, array $attrs) use ($db, $boards, $general): array {
        if ($boards->findBySlug($slug) === null) {
            $boards->create(['category_id' => (int) $general['category_id'], 'slug' => $slug, 'name' => $name] + $attrs);
        }
        // Cleanup hides the board, so every setup sets its visibility again.
        $db->run('UPDATE boards SET visibility = ? WHERE slug = ?', [$attrs['visibility'] ?? 'public', $slug]);
        return $boards->findBySlug($slug);
    };
    $private = $board('release-a-private', 'Release A private', ['visibility' => 'private']);
    $anonymous = $board('release-a-anon', 'Release A anonymous', ['allow_anonymous' => 1]);
    foreach ([...$readerIds, $adminId] as $userId) {
        if (!$members->isMember((int) $private['id'], $userId)) {
            $members->add((int) $private['id'], $userId, $adminId);
        }
    }

    $admin = $users->findEntity($adminId);
    $start = static function (array $boardRow, string $title, array $tagIds, bool $anonymousPost = false) use ($posting, $tags, $admin, $adminId): array {
        $result = $posting->createThread($admin, [
            'board_id' => (int) $boardRow['id'], 'title' => $title,
            'body' => 'Opening post for the Release A browser evidence.',
        ] + ($anonymousPost ? ['is_anonymous' => '1'] : []));
        $tags->setForThread((int) $result['thread_id'], $tagIds, $adminId);
        return ['id' => (int) $result['thread_id'], 'slug' => (string) $result['slug'], 'title' => $title, 'post_id' => (int) $result['post_id']];
    };
    $created = [
        'new' => $start($general, 'Release A never opened', [$subject]),
        'replied' => $start($general, 'Release A with a new reply', [$subject, $facet]),
        'marked' => $start($general, 'Release A marked unread', [$subject]),
        'read' => $start($general, 'Release A already read', [$subject, $facet]),
        'private' => $start($private, 'Release A members only', [$subject]),
        'anonymous' => $start($anonymous, 'Release A anonymous opener', [$subject, $other], true),
    ];
    foreach ($readerIds as $readerId) {
        foreach (['replied', 'marked', 'read'] as $state) {
            $readers->markRead($readerId, $created[$state]['id'], $created[$state]['post_id']);
        }
        $readers->markUnread($readerId, $created['marked']['id']);
    }
    $posting->reply($users->findEntity($aliceId), $created['replied']['id'], ['body' => 'A newer reply for the Release A catch-up.']);
    return $created;
});

echo json_encode([
    'subject' => 'release-a-primary', 'facet' => 'release-a-secondary', 'other' => 'release-a-other',
    'members' => ['default' => 'catchup', 'large' => 'catchup_large'],
    'topics' => array_map(static fn (array $topic): array => ['id' => $topic['id'], 'slug' => $topic['slug'], 'title' => $topic['title']], $topics),
], JSON_UNESCAPED_SLASHES) . "\n";
