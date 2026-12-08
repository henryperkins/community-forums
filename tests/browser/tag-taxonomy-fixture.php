<?php

declare(strict_types=1);

use App\Core\Config;
use App\Core\Database;
use App\Core\Env;
use App\Repository\InstalledPackageRepository;
use App\Repository\PackageThemeRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use App\Repository\UserPreferenceRepository;
use App\Repository\UserRepository;
use App\Security\Packages\ManifestValidator;
use App\Service\Packages\ThemeAssetScanner;
use App\Service\Packages\ThemeBuildService;
use App\Support\TagTaxonomy;

const TAXONOMY_RESTORE_KEY = 'e2e_tag_taxonomy_restore';
const TAXONOMY_TONES_KEY = 'e2e_tag_taxonomy_tones';
const DISCOVERY_BRAND_KEY = 'e2e_discovery_brand_restore';

$action = $argv[1] ?? 'setup';
// Reuse the guarded browser database, member and public discussion fixtures on setup.
if ($action === 'setup') {
    require __DIR__ . '/tag-discovery-fixture.php';
} else {
    $root = dirname(__DIR__, 2);
    require $root . '/vendor/autoload.php';
    Env::load($root . '/.env');
    $config = Config::fromFile($root . '/config/config.php');
    if (!preg_match('/^retroboards_(?:tag_r1_e2e|e2e(?:_[a-z0-9_]+)?)$/', (string) $config->get('db.database'))) {
        throw new RuntimeException('Browser fixture requires an isolated evidence database.');
    }
    $db = new Database($config->get('db'));
}

$tags = new TagRepository($db);
$users = new UserRepository($db);
$admin = $users->findByUsername('admin');
if ($admin === null) {
    throw new RuntimeException('Missing admin user in browser database.');
}
$adminId = (int) $admin['id'];

function clearToneSamples(Database $db): void
{
    $samples = (new SettingRepository($db))->get(TAXONOMY_TONES_KEY);
    if ($samples === null) {
        return;
    }
    foreach ($samples as $sample) {
        if (isset($sample['kind'])) {
            $db->run(
                'UPDATE tags SET kind = ?, tone = ?, position = ?, is_enabled = ?, visibility = ? WHERE id = ?',
                [$sample['kind'], $sample['tone'], $sample['position'], $sample['is_enabled'], $sample['visibility'], $sample['id']],
            );
        } else {
            $db->run('DELETE FROM tags WHERE id = ?', [$sample['id']]);
        }
    }
    $db->run('DELETE FROM settings WHERE `key` = ?', [TAXONOMY_TONES_KEY]);
}

if ($action === 'setup') {
    $db->transaction(function () use ($db, $users, $adminId): void {
        // Clear any leftover active package theme or user follows from prior runs.
        clearToneSamples($db);
        (new PackageThemeRepository($db))->setState(null, null, null);
        $settings = new SettingRepository($db);
        $settings->set('brand_theme_default', 'system');
        $settings->set('brand_theme_preset', 'classic');
        $settings->set('brand_version', bin2hex(random_bytes(8)));

        $reader = $users->findByUsername('tagreader');
        $readerPrefs = null;
        if ($reader !== null) {
            $readerPrefs = $db->fetch('SELECT prefs, updated_at FROM user_preferences WHERE user_id = ?', [(int) $reader['id']]);
            $db->run("DELETE FROM follows WHERE user_id = ? AND target_type = 'tag'", [(int) $reader['id']]);
            (new UserPreferenceRepository($db))->merge((int) $reader['id'], ['theme' => 'system', 'font_size' => 'medium']);
        }
        $alice = $users->findByUsername('alice');
        if ($alice !== null) {
            (new UserPreferenceRepository($db))->merge((int) $alice['id'], ['theme' => 'system', 'font_size' => 'medium']);
        }

        // Remove any temporary admin-curation test tags from previous runs.
        $db->run("DELETE FROM tags WHERE slug IN ('curation-zero-tag', 'curation-invalid-tag')");

        // The discovery fixture owns the names, descriptions and visibility of these tags.
        $hierarchy = [
            'accessibility' => ['primary', 'teal', 1],
            'keyboards' => ['primary', 'blue', 2],
            'long-navigation-subject' => ['primary', 'indigo', 3],
            'switches' => ['secondary', 'amber', 50],
            'keycaps' => ['secondary', 'amber', 0],
            'layouts' => ['secondary', 'amber', 10],
            'shortcuts' => ['secondary', 'amber', 0],
            'ergonomics' => ['secondary', 'amber', 99],
        ];
        $originalTags = [];
        foreach ($hierarchy as $slug => [$kind, $tone, $position]) {
            $row = $db->fetch('SELECT id, kind, tone, position FROM tags WHERE slug = ?', [$slug]);
            if ($row === null) {
                throw new RuntimeException('Missing shared tag: ' . $slug);
            }
            $originalTags[] = $row;
            $db->run('UPDATE tags SET kind = ?, tone = ?, position = ? WHERE id = ?', [$kind, $tone, $position, $row['id']]);
        }

        // Discovery already attaches both Primaries. Record only the Secondary links we add.
        $topicId = (int) $db->fetchValue("SELECT id FROM threads WHERE title = 'Mobile layout looks great' ORDER BY id LIMIT 1");
        $addedTagIds = [];
        foreach (['ergonomics', 'switches'] as $slug) {
            $tagId = (int) $db->fetchValue('SELECT id FROM tags WHERE slug = ?', [$slug]);
            $inserted = $db->run(
                'INSERT IGNORE INTO thread_tags (thread_id, tag_id, added_by, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())',
                [$topicId, $tagId, $adminId],
            );
            if ($inserted->rowCount() === 1) {
                $addedTagIds[] = $tagId;
            }
        }
        // Keep the original state across separate PHP processes and interrupted/repeated setup.
        if (!$settings->has(TAXONOMY_RESTORE_KEY)) {
            // The long-label topic also exercises the independent, underlined Secondary link.
            $longTopic = (int) $db->fetchValue("SELECT id FROM threads WHERE title = 'Share your favourite keyboard shortcuts' ORDER BY id LIMIT 1");
            $secondary = (int) $db->fetchValue("SELECT id FROM tags WHERE slug = 'switches'");
            $added = $db->run('INSERT IGNORE INTO thread_tags (thread_id, tag_id, added_by, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())',
                [$longTopic, $secondary, $adminId]);
            $settings->set(TAXONOMY_RESTORE_KEY, [
                'tags' => $originalTags, 'topic' => $topicId, 'added' => $addedTagIds,
                'readerId' => $reader['id'] ?? null, 'readerPrefs' => $readerPrefs,
                'longTopicTag' => $added->rowCount() === 1 ? [$longTopic, $secondary] : null,
            ]);
        }
    });
} elseif ($action === 'all-tones') {
    $db->transaction(function () use ($db, $tags, $adminId): void {
        $settings = new SettingRepository($db);
        if ($settings->has(TAXONOMY_TONES_KEY)) {
            return;
        }
        $samples = [];
        foreach (TagTaxonomy::TONES as $index => $tone) {
            $slug = 'tone-' . $tone;
            $row = $db->fetch('SELECT id, kind, tone, position, is_enabled, visibility FROM tags WHERE slug = ?', [$slug]);
            if ($row === null) {
                $id = $tags->create($slug, ucfirst($tone) . ' Subject', 'Contrast verification tone.', $adminId, 'primary', $tone, 10 + $index);
                $samples[] = ['id' => $id];
            } else {
                $samples[] = $row;
                $db->run(
                    "UPDATE tags SET kind = 'primary', tone = ?, position = ?, is_enabled = 1, visibility = 'public' WHERE id = ?",
                    [$tone, 10 + $index, $row['id']],
                );
            }
        }
        $settings->set(TAXONOMY_TONES_KEY, $samples);
    });
} elseif ($action === 'clear-tones') {
    $db->transaction(fn () => clearToneSamples($db));
} elseif ($action === 'discovery-brand') {
    $db->transaction(function () use ($db): void {
        $settings = new SettingRepository($db);
        if (!$settings->has(DISCOVERY_BRAND_KEY)) {
            $settings->set(DISCOVERY_BRAND_KEY, $db->fetchAll(
                "SELECT `key`, `value`, updated_at FROM settings WHERE `key` IN ('brand_color_primary_light', 'brand_color_primary_dark')",
            ));
        }
        $settings->set('brand_color_primary_light', '#154c79');
        $settings->set('brand_color_primary_dark', '#9ddcff');
        $settings->set('brand_version', bin2hex(random_bytes(8)));
    });
} elseif ($action === 'activate-package') {
    $uid = $argv[2] ?? '';
    $themes = new PackageThemeRepository($db);
    $installs = new InstalledPackageRepository($db);
    $package = $db->fetch('SELECT * FROM packages WHERE package_uid = ?', [$uid]);
    if ($package === null) {
        throw new RuntimeException('Unknown package UID: ' . $uid);
    }
    $installed = $installs->findByPackage((int) $package['id']);
    $release = $db->fetch('SELECT * FROM package_releases WHERE id = ?', [(int) $package['latest_release_id']]);
    if ($release === null) {
        throw new RuntimeException('Missing release for package: ' . $uid);
    }
    if ($installed === null) {
        $instId = $installs->create([
            'package_id' => (int) $package['id'],
            'release_id' => (int) $release['id'],
            'digest' => (string) $release['digest'],
            'source_registry_id' => (int) $package['registry_id'],
            'publisher_id' => (int) $package['publisher_id'],
            'trust_class' => (string) $package['trust_class'],
            'review_status' => (string) $release['review_status'],
            'compat_min' => $release['core_min'],
            'compat_max' => $release['core_max'],
            'installed_by' => $adminId,
        ]);
        $installs->setState($instId, 'enabled');
        $installed = $installs->find($instId);
    } else {
        $installs->setState((int) $installed['id'], 'enabled');
    }
    $manifest = json_decode((string) $release['manifest_json'], true, 512, JSON_THROW_ON_ERROR);
    $builder = new ThemeBuildService($db, $themes, new ManifestValidator(), new ThemeAssetScanner());
    $build = $builder->ensureBuild($installed, $uid, $manifest, $adminId);
    $themes->setState((int) $build['id'], (int) $build['id'], null);
    $settings = new SettingRepository($db);
    $flags = $settings->get('features', []);
    $flags['package_themes'] = true;
    $settings->set('features', $flags);
    $settings->set('brand_version', bin2hex(random_bytes(8)));
} elseif ($action === 'deactivate-package') {
    (new PackageThemeRepository($db))->setState(null, null, null);
    (new SettingRepository($db))->set('brand_version', bin2hex(random_bytes(8)));
} elseif ($action === 'cleanup') {
    $db->transaction(function () use ($db): void {
        (new PackageThemeRepository($db))->setState(null, null, null);
        (new SettingRepository($db))->set('brand_version', bin2hex(random_bytes(8)));
        $brand = (new SettingRepository($db))->get(DISCOVERY_BRAND_KEY);
        if ($brand !== null) {
            $db->run("DELETE FROM settings WHERE `key` IN ('brand_color_primary_light', 'brand_color_primary_dark', ?)", [DISCOVERY_BRAND_KEY]);
            foreach ($brand as $row) {
                $db->run('INSERT INTO settings (`key`, `value`, updated_at) VALUES (?, ?, ?)', [$row['key'], $row['value'], $row['updated_at']]);
            }
        }
        clearToneSamples($db);
        $db->run("DELETE FROM tags WHERE slug IN ('curation-zero-tag', 'curation-invalid-tag')");
        $original = (new SettingRepository($db))->get(TAXONOMY_RESTORE_KEY);
        if ($original !== null) {
            foreach ($original['tags'] as $tag) {
                $db->run('UPDATE tags SET kind = ?, tone = ?, position = ? WHERE id = ?', [$tag['kind'], $tag['tone'], $tag['position'], $tag['id']]);
            }
            foreach ($original['added'] as $tagId) {
                $db->run('DELETE FROM thread_tags WHERE thread_id = ? AND tag_id = ?', [$original['topic'], $tagId]);
            }
            if (isset($original['longTopicTag'])) {
                $db->run('DELETE FROM thread_tags WHERE thread_id = ? AND tag_id = ?', $original['longTopicTag']);
            }
            if (isset($original['readerId'])) {
                $db->run('DELETE FROM user_preferences WHERE user_id = ?', [$original['readerId']]);
                if ($original['readerPrefs'] !== null) {
                    $db->run('INSERT INTO user_preferences (user_id, prefs, updated_at) VALUES (?, ?, ?)', [
                        $original['readerId'], $original['readerPrefs']['prefs'], $original['readerPrefs']['updated_at'],
                    ]);
                }
            }
            $db->run('DELETE FROM settings WHERE `key` = ?', [TAXONOMY_RESTORE_KEY]);
        }
    });
}
