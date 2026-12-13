<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Database;
use App\Core\ValidationException;
use App\Domain\User;
use App\Repository\InstalledPackageRepository;
use App\Repository\LocalPackageBlockRepository;
use App\Repository\ModerationLogRepository;
use App\Repository\PackageAdvisoryRepository;
use App\Repository\PackageHistoryRepository;
use App\Repository\PackageReleaseRepository;
use App\Repository\PackageRepository;
use App\Repository\PackageThemeRepository;
use App\Repository\SettingRepository;
use App\Repository\UserRepository;
use App\Security\Packages\ManifestValidator;
use App\Security\Packages\PackageSecurityGate;
use App\Security\PasswordHasher;
use App\Security\ReauthGate;
use App\Security\WriteGate;
use App\Service\Packages\PackageArtifactStore;
use App\Service\Packages\ThemeAssetScanner;
use App\Service\Packages\ThemeBuildService;
use App\Service\Packages\ThemeStateService;
use Tests\Support\Phase5\RegistryFixtures;
use Tests\Support\Phase5\SigningHarness;
use Tests\Support\TestCase;

final class AppThemePackageTest extends TestCase
{
    private string $artifactDir;
    private int $fixtureCounter = 0;
    /** @var list<string> */
    private array $appArtifactFiles = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->artifactDir = sys_get_temp_dir() . '/rb-theme-package-' . bin2hex(random_bytes(4));
        $this->makeAdmin();
    }

    protected function tearDown(): void
    {
        if (is_dir($this->artifactDir)) {
            foreach (glob($this->artifactDir . '/*.json') ?: [] as $path) {
                @unlink($path);
            }
            @rmdir($this->artifactDir);
        }
        foreach ($this->appArtifactFiles as $path) {
            if (is_file($path)) {
                @unlink($path);
            }
        }
        parent::tearDown();
    }

    public function test_no_served_theme_until_explicit_activation(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $this->installedTheme();

        $response = $this->get('/');

        $this->assertStatus(200, $response);
        self::assertStringNotContainsString('/theme/', $response->body());
    }

    public function test_incomplete_package_receives_writer_fallback_without_operator_colours(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true, 'branding' => false]);
        $installedId = $this->installedTheme(['theme' => [
            'tokens' => ['--surface' => '#f0f0f0', '--surface-raised' => '#e8e8e8'],
            'dark_tokens' => ['--surface' => '#17202a', '--surface-raised' => '#22303a', '--text-faint' => '#c0c8d0'],
        ]]);
        $this->themeState()->activate($this->adminEntity(), 'password123', $installedId);

        $home = $this->get('/');
        $this->assertStatus(200, $home);
        $this->assertSeeText($home, '/brand.css?v=');
        $css = $this->get('/brand.css')->body();
        $this->assertStringContainsString('--surface-soft:var(--surface-2)', $css);
        $this->assertStringContainsString('--text-faint:var(--text-muted)', $css);
        // The package supplied this semantic surface explicitly.
        $this->assertStringNotContainsString('--surface-raised:var(--surface)', $css);
        // Its dark-only --text-faint keeps the package's dark value in the writer.
        $this->assertStringContainsString('[data-theme="dark"] .writing-form{--surface-soft:var(--surface-2);--surface-sunken:var(--surface-3);--text-strong:var(--text);--text-body:var(--text);--text-faint:inherit;}', $css);

        $sample = $this->get('/brand.css', ['scope' => 'sample'])->body();
        $this->assertStringNotContainsString('--surface-soft:var(--surface-2)', $sample);
        $this->assertStringNotContainsString('--text-faint:var(--text-muted)', $sample);
    }

    public function test_activation_serves_immutable_digest_addressed_css(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $installedId = $this->installedTheme();
        $admin = $this->adminEntity();

        $build = $this->themeState()->activate($admin, 'password123', $installedId);

        $home = $this->get('/');
        $this->assertStatus(200, $home);
        $digest = $this->themeDigestFrom($home->body());
        self::assertSame((string) $build['css_digest'], $digest);

        $css = $this->get('/theme/' . $digest . '.css');
        $this->assertStatus(200, $css);
        self::assertSame('text/css; charset=UTF-8', $css->getHeader('content-type'));
        self::assertStringContainsString('immutable', (string) $css->getHeader('cache-control'));
        self::assertSame('"' . $digest . '"', $css->getHeader('etag'));
        self::assertSame($digest, hash('sha256', $css->body()));
        self::assertStringContainsString(':root{', $css->body());
    }

    public function test_safe_mode_serves_system_theme_while_theme_active(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $installedId = $this->installedTheme();
        $adminRow = $this->makeAdmin(['password' => 'password123']);
        $admin = $this->userEntity($adminRow);
        $service = $this->themeState();
        $build = $service->activate($admin, 'password123', $installedId);
        $digest = (string) $build['css_digest'];

        $this->actingAs($adminRow);
        $this->assertRedirect($this->post('/admin/themes/' . $installedId . '/preview'), '/admin/themes');
        self::assertStringContainsString('/theme/preview.css', $this->get('/')->body());
        $this->assertStatus(200, $this->get('/theme/preview.css'));

        $service->setSafeMode($admin, true);

        $home = $this->get('/');
        $this->assertStatus(200, $home);
        self::assertStringNotContainsString('/theme/', $home->body());
        $this->assertStatus(404, $this->get('/theme/' . $digest . '.css'));
        $this->assertStatus(404, $this->get('/theme/preview.css'));
        $this->assertStatus(404, $this->get('/theme/asset/' . str_repeat('a', 64)));

        try {
            $service->setSafeMode($admin, false);
            self::fail('expected reauth to exit safe mode');
        } catch (ValidationException $e) {
            self::assertArrayHasKey('current_password', $e->errors);
        }

        $service->setSafeMode($admin, false, 'password123');
        self::assertStringContainsString('/theme/' . $digest . '.css', $this->get('/')->body());
    }

    public function test_safe_mode_audit_failure_preserves_the_previous_setting(): void
    {
        // This connection has no harness transaction: only the service can roll
        // back its setting write when the real audit insert fails.
        $database = new Database($GLOBALS['__RB_TEST_DBCONFIG']);
        $settings = new SettingRepository($database);
        $previous = $database->fetch('SELECT `value`, updated_at FROM settings WHERE `key` = ?', ['theme_safe_mode']);
        $missingActorId = 2147483647;
        self::assertFalse($database->fetchValue('SELECT 1 FROM users WHERE id = ?', [$missingActorId]));
        $missingActor = new User(['id' => $missingActorId, 'role' => 'admin', 'status' => 'active']);

        try {
            foreach ([null, ''] as $initial) {
                if ($initial === null) {
                    $database->run('DELETE FROM settings WHERE `key` = ?', ['theme_safe_mode']);
                } else {
                    $settings->set('theme_safe_mode', $initial);
                }

                try {
                    $this->themeState($database)->setSafeMode($missingActor, true);
                    self::fail('The audit foreign key must reject the missing actor.');
                } catch (\PDOException $e) {
                    self::assertSame('23000', (string) $e->getCode());
                    self::assertSame(1452, $e->errorInfo[1]);
                    self::assertStringContainsString('fk_modlog_actor', $e->getMessage());
                }

                self::assertFalse($database->pdo()->inTransaction());
                self::assertSame($initial, $settings->get('theme_safe_mode'));
                self::assertSame($initial !== null, $settings->has('theme_safe_mode'));
            }
        } finally {
            if ($previous === null) {
                $database->run('DELETE FROM settings WHERE `key` = ?', ['theme_safe_mode']);
            } else {
                $database->run('UPDATE settings SET `value` = ?, updated_at = ? WHERE `key` = ?', [
                    $previous['value'], $previous['updated_at'], 'theme_safe_mode',
                ]);
            }
        }
    }

    public function test_safe_mode_records_one_audit_for_each_successful_transition(): void
    {
        $admin = $this->adminEntity();
        $service = $this->themeState();

        $service->setSafeMode($admin, true);
        $service->setSafeMode($admin, false, 'password123');

        $actions = $this->db->fetchAll("SELECT action FROM moderation_log WHERE actor_id = ? AND action LIKE 'theme_safe_mode_%' ORDER BY id", [$admin->id()]);
        self::assertSame(['theme_safe_mode_enter', 'theme_safe_mode_exit'], array_column($actions, 'action'));
    }

    public function test_environment_override_keeps_safe_mode_active_after_database_exit(): void
    {
        $admin = $this->adminEntity();
        $service = $this->themeState(forcedSafeMode: true);

        $service->setSafeMode($admin, true);
        $service->setSafeMode($admin, false, 'password123');

        self::assertSame('', (new SettingRepository($this->db))->getString('theme_safe_mode'));
        self::assertTrue($service->safeMode());
    }

    public function test_brand_css_suppresses_retro_preset_while_package_theme_active(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true, 'branding' => true]);
        $settings = new SettingRepository($this->db);
        $settings->set('brand_theme_preset', 'retro');

        $retro = $this->get('/brand.css');
        $this->assertStatus(200, $retro);
        self::assertStringContainsString('--surface:#fff7dc', $retro->body());

        $this->themeState()->activate($this->adminEntity(), 'password123', $this->installedTheme());

        $suppressed = $this->get('/brand.css');
        $this->assertStatus(200, $suppressed);
        // A package may legitimately use the same colour in the scoped admin
        // sample. Retro must not override its globally served palette.
        self::assertSame(1, preg_match('/\A:root\{([^}]*)\}/', $suppressed->body(), $global));
        self::assertStringNotContainsString('--surface:#fff7dc', $global[1]);

        $settings->set('brand_color_primary', '#2f6fed');
        $withPrimary = $this->get('/brand.css');
        $this->assertStatus(200, $withPrimary);
        self::assertStringContainsString('--accent:#2f6fed', $withPrimary->body());
    }

    public function test_member_appearance_choices_picture_the_active_package(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true, 'branding' => true]);
        (new SettingRepository($this->db))->set('brand_theme_preset', 'retro');
        $this->themeState()->activate($this->adminEntity(), 'password123', $this->installedTheme(['with_asset' => true]));
        $this->actingAs($this->makeUser());

        $page = $this->get('/settings/appearance');
        $this->assertStatus(200, $page);
        // The package owns the base; the stored Retro preset is suspended.
        $this->assertSeeText($page, 'Midnight Theme · light backgrounds');
        $this->assertSeeText($page, 'Midnight Theme · dark backgrounds');
        $this->assertDontSeeText($page, 'Retro ·');

        // Each mode pictures the package's own tokens: its base accent by day
        // and the dark_tokens accent the package declares for twilight.
        $css = $this->get('/brand.css')->body();
        self::assertMatchesRegularExpression('/\.theme-thumb \[data-thumb-mode="light"\]\{[^}]*--thumb-action:#8f3d12;/', $css);
        self::assertMatchesRegularExpression('/\.theme-thumb \[data-thumb-mode="dark"\]\{[^}]*--thumb-action:#d2b062;/', $css);
    }

    public function test_packages_set_the_semantic_surfaces_and_every_path_agrees(): void
    {
        // ADR 0054: one shared role definition. A package's semantic surfaces
        // reach its stylesheet, the branding sample, the member thumbnails and
        // the contrast review alike, and /brand.css never republishes them.
        $this->setFlags(['package_registry' => true, 'package_themes' => true, 'branding' => true]);
        $installed = $this->installedTheme(['theme' => [
            'tokens' => ['--accent' => '#8f3d12', '--surface-page' => '#f7f0de', '--surface-raised' => '#fffaf0'],
            // Base tokens also apply in dark mode, so a package lightening its
            // page must darken it again there: the gate checks both variants.
            'dark_tokens' => ['--accent' => '#d2b062', '--surface-page' => '#161d24', '--surface-raised' => '#22303a'],
        ]]);
        $build = $this->themeState()->activate($this->adminEntity(), 'password123', $installed);
        self::assertMatchesRegularExpression('/\A:root\{[^}]*--surface-page:#f7f0de;[^}]*--surface-raised:#fffaf0;/', (string) $build['css']);
        self::assertMatchesRegularExpression('/\[data-theme="dark"\]\{[^}]*--surface-raised:#22303a;/', (string) $build['css']);

        $css = $this->get('/brand.css')->body();
        self::assertMatchesRegularExpression('/\.brand-preview\[data-brand-preset="classic"\]\[data-brand-theme="light"\]\{[^}]*--surface-raised:#fffaf0;/', $css);
        self::assertMatchesRegularExpression('/\.brand-preview\[data-brand-preset="classic"\]\[data-brand-theme="dark"\]\{[^}]*--surface-raised:#22303a;/', $css);
        self::assertMatchesRegularExpression('/\.theme-thumb \[data-thumb-mode="light"\]\{--thumb-page:#f7f0de;--thumb-panel:#fffaf0;/', $css);
        self::assertMatchesRegularExpression('/\.theme-thumb \[data-thumb-mode="dark"\]\{[^}]*--thumb-panel:#22303a;/', $css);
        self::assertSame(1, preg_match('/\A:root\{([^}]*)\}/', $css, $global));
        self::assertStringNotContainsString('--surface-raised', $global[1]);

        // The contrast review measures links against the package's surfaces.
        $this->actingAs($this->makeAdmin());
        $review = $this->post('/admin/branding', [
            'site_name' => 'Package surfaces', 'theme_default' => 'system', 'base_revision' => '0', 'color_primary' => '#f2e9d0',
        ]);
        $this->assertStatus(422, $review);
        $this->assertSeeText($review, 'Primary colour gives links only');
    }

    public function test_colour_suggestions_follow_the_active_theme_not_a_private_preview(): void
    {
        // Publishing reviews colours against the globally active package, so
        // a suggestion must too — even while the admin previews another one.
        $this->setFlags(['package_registry' => true, 'package_themes' => true, 'branding' => true]);
        $active = $this->installedTheme(['theme' => ['tokens' => ['--radius' => '7px'], 'dark_tokens' => ['--surface-page' => '#4a5a66']]]);
        $previewed = $this->installedTheme(['theme' => ['tokens' => ['--radius' => '7px'], 'dark_tokens' => ['--surface-page' => '#0b0f12']]]);
        $this->themeState()->activate($this->adminEntity(), 'password123', $active);

        $this->actingAs($this->makeAdmin());
        $this->assertRedirect($this->post('/admin/themes/' . $previewed . '/preview'), '/admin/themes');
        $form = ['site_name' => 'Package suggestions', 'theme_default' => 'system', 'base_revision' => '0', 'color_primary' => '#2e4a3a'];
        $warned = $this->post('/admin/branding', $form);
        $this->assertStatus(422, $warned);
        self::assertSame(1, preg_match('/data-brand-suggest="color_primary_dark" data-brand-suggest-value="(#[0-9a-f]{6})"/', $warned->body(), $suggestion));
        // The active package's lighter dark page needs a lighter tone than the
        // previewed package's would; the offered one publishes cleanly.
        $this->assertRedirect($this->post('/admin/branding', $form + ['color_primary_dark' => $suggestion[1]]), '/admin/branding');
        self::assertSame($suggestion[1], (new SettingRepository($this->db))->getString('brand_color_primary_dark'));
    }

    public function test_a_served_package_owns_the_style_until_an_operator_overrides_a_part(): void
    {
        // ADR 0054 increment 4: precedence per part is override → package →
        // preset. A stored Ledger preset is suspended while a package serves.
        $this->setFlags(['package_registry' => true, 'package_themes' => true, 'branding' => true]);
        $settings = new SettingRepository($this->db);
        $settings->set('brand_theme_preset', 'ledger');
        $installed = $this->installedTheme(['theme' => ['tokens' => ['--radius-md' => '5px']]]);
        $this->themeState()->activate($this->adminEntity(), 'password123', $installed);
        $html = $this->htmlTag($this->get('/')->body());
        self::assertStringNotContainsString('data-rail', $html);
        self::assertStringNotContainsString('data-type-pairing', $html);
        self::assertStringNotContainsString('data-corners', $html);
        // The package's palette, not Ledger's, is the published base.
        self::assertStringNotContainsString('--surface-page:#eef1ed', $this->get('/brand.css', ['v' => 'pkg'])->body());

        // An override applies over the package, even one naming the standard scale.
        $settings->set('brand_corners', 'imladris');
        $settings->set('brand_version', 'pkg-override');
        $html = $this->htmlTag($this->get('/')->body());
        self::assertStringContainsString('data-corners="imladris"', $html);
        self::assertStringNotContainsString('data-rail', $html);

        // Safe mode suppresses the package: the preset resumes in full.
        $this->themeState()->setSafeMode($this->adminEntity(), true);
        $html = $this->htmlTag($this->get('/')->body());
        self::assertStringContainsString('data-rail="flush"', $html);
        self::assertStringContainsString('data-type-pairing="book"', $html);
        self::assertStringNotContainsString('data-corners="crisp"', $html);
    }

    private function htmlTag(string $body): string
    {
        self::assertSame(1, preg_match('/<html\b[^>]*>/', $body, $match));
        return $match[0];
    }

    public function test_the_build_gate_checks_body_text_on_the_semantic_surfaces(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true, 'branding' => true]);
        $installed = $this->installedTheme(['theme' => [
            'tokens' => ['--surface-raised' => '#3a4a40'],
            'dark_tokens' => [],
        ]]);
        try {
            $this->themeState()->activate($this->adminEntity(), 'password123', $installed);
            self::fail('A package that makes body text unreadable on its raised surface must not build.');
        } catch (\App\Security\Packages\PackagePolicyException $e) {
            self::assertSame('theme_contrast', $e->code);
            self::assertStringContainsString('--text-body on --surface-raised', $e->getMessage());
        }
    }

    public function test_session_package_preview_uses_private_brand_css_without_changing_public_branding(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true, 'branding' => true]);
        (new SettingRepository($this->db))->set('brand_theme_preset', 'retro');
        $installedId = $this->installedTheme(['with_asset' => true]);
        $publicBefore = $this->get('/brand.css');
        $this->assertStatus(200, $publicBefore);
        self::assertStringContainsString('--surface:#fff7dc', $publicBefore->body());
        self::assertSame('public, max-age=300', $publicBefore->getHeader('cache-control'));

        $this->actingAs($this->makeAdmin());
        $this->assertRedirect($this->post('/admin/themes/' . $installedId . '/preview'), '/admin/themes');
        $preview = $this->get('/brand.css', ['preview' => '1']);
        $this->assertStatus(200, $preview);
        self::assertSame('private, no-store', $preview->getHeader('cache-control'));
        self::assertStringNotContainsString('--surface:#fff7dc', $preview->body());
        self::assertStringContainsString('.brand-preview[data-brand-preset="retro"]', $preview->body());

        $publicDuringPreview = $this->get('/brand.css');
        self::assertSame($publicBefore->body(), $publicDuringPreview->body());
        self::assertSame('public, max-age=300', $publicDuringPreview->getHeader('cache-control'));
        $this->logoutClient();
        $guest = $this->get('/brand.css', ['preview' => '1']);
        $this->assertStatus(200, $guest);
        self::assertSame($publicBefore->body(), $guest->body());
    }

    public function test_theme_asset_route_serves_neutralized_bytes(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $this->themeState()->activate($this->adminEntity(), 'password123', $this->installedTheme(['with_asset' => true]));

        $cssDigest = $this->themeDigestFrom($this->get('/')->body());
        $css = $this->get('/theme/' . $cssDigest . '.css');
        $this->assertStatus(200, $css);
        self::assertSame(1, preg_match('#/theme/asset/([a-f0-9]{64})#', $css->body(), $matches));

        $asset = $this->get('/theme/asset/' . $matches[1]);
        $this->assertStatus(200, $asset);
        self::assertSame('image/png', $asset->getHeader('content-type'));
        self::assertStringContainsString('immutable', (string) $asset->getHeader('cache-control'));
        self::assertSame('"' . $matches[1] . '"', $asset->getHeader('etag'));
        self::assertSame($matches[1], hash('sha256', $asset->body()));
    }

    public function test_preview_assets_are_private_to_the_admin_session_without_an_active_theme(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $installedId = $this->installedTheme(['with_asset' => true]);
        $this->actingAs($this->makeAdmin());
        $this->assertRedirect($this->post('/admin/themes/' . $installedId . '/preview'), '/admin/themes');
        $css = $this->get('/theme/preview.css');
        $this->assertStatus(200, $css);
        self::assertSame(1, preg_match('#/theme/asset/([a-f0-9]{64})#', $css->body(), $matches));
        $path = '/theme/asset/' . $matches[1];

        $asset = $this->get($path);
        $this->assertStatus(200, $asset);
        self::assertSame('image/png', $asset->getHeader('content-type'));
        self::assertSame('private, no-store', $asset->getHeader('cache-control'));
        self::assertSame($matches[1], hash('sha256', $asset->body()));

        // A separate browser has neither the authentication nor preview cookie.
        $this->logoutClient();
        $this->actingAs($this->makeAdmin());
        $this->assertStatus(404, $this->get($path));
        $this->actingAs($this->makeUser());
        $this->assertStatus(404, $this->get($path));
        $this->logoutClient();
        $this->assertStatus(404, $this->get($path));
    }

    public function test_previewing_a_shared_asset_does_not_break_the_active_theme_asset(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $activeInstallId = $this->installedTheme(['with_asset' => true]);
        $previewInstallId = $this->installedTheme(['with_asset' => true]);
        $this->actingAs($this->makeAdmin(['password' => 'password123']));
        $this->assertRedirect($this->post('/admin/themes/' . $activeInstallId . '/activate', [
            'current_password' => 'password123',
        ]), '/admin/themes');
        $digest = $this->themeDigestFrom($this->get('/')->body());
        $css = $this->get('/theme/' . $digest . '.css');
        self::assertSame(1, preg_match('#/theme/asset/([a-f0-9]{64})#', $css->body(), $matches));
        $path = '/theme/asset/' . $matches[1];
        $before = $this->get($path);
        $this->assertStatus(200, $before);

        $this->assertRedirect($this->post('/admin/themes/' . $previewInstallId . '/preview'), '/admin/themes');
        $this->assertStatus(200, $this->get($path));
        $this->logoutClient();
        $after = $this->get($path);
        $this->assertStatus(200, $after);
        self::assertSame($before->body(), $after->body());
        self::assertSame('public, max-age=31536000, immutable', $after->getHeader('cache-control'));
        self::assertSame($digest, $this->themeDigestFrom($this->get('/')->body()));
    }

    public function test_preview_assets_fail_dark_when_the_preview_becomes_ineligible(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $installedId = $this->installedTheme(['with_asset' => true]);
        $admin = $this->makeAdmin();
        $this->actingAs($admin);
        $this->assertRedirect($this->post('/admin/themes/' . $installedId . '/preview'), '/admin/themes');
        $css = $this->get('/theme/preview.css');
        self::assertSame(1, preg_match('#/theme/asset/([a-f0-9]{64})#', $css->body(), $matches));
        $path = '/theme/asset/' . $matches[1];
        $this->assertStatus(200, $this->get($path));

        $installs = new InstalledPackageRepository($this->db);
        foreach (['disabled', 'quarantined'] as $state) {
            $installs->setState($installedId, $state);
            $this->assertStatus(404, $this->get($path));
            $installs->setState($installedId, 'enabled');
            // A failed render clears stale preview state; resume deliberately.
            $this->assertRedirect($this->post('/admin/themes/' . $installedId . '/preview'), '/admin/themes');
            $this->assertStatus(200, $this->get($path));
        }
        $settings = new SettingRepository($this->db);
        $settings->set('theme_safe_mode', '1');
        $this->assertStatus(404, $this->get($path));
        $settings->set('theme_safe_mode', '');
        $this->assertRedirect($this->post('/admin/themes/' . $installedId . '/preview'), '/admin/themes');
        $this->setFlags(['package_registry' => true, 'package_themes' => false]);
        $this->assertStatus(404, $this->get($path));
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $this->assertStatus(200, $this->get($path));

        $this->db->run('UPDATE users SET role = ? WHERE id = ?', ['user', (int) $admin['id']]);
        $this->assertStatus(404, $this->get($path));
    }

    public function test_admin_theme_routes_require_admin_and_are_noindexed(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $fixture = $this->installedThemeFixture();
        $installedId = $fixture['installed_id'];

        $this->actingAs($this->makeUser());
        $this->assertStatus(403, $this->get('/admin/themes'));
        $this->assertStatus(403, $this->post('/admin/themes/' . $installedId . '/preview'));

        $this->actingAs($this->makeAdmin());
        $index = $this->get('/admin/themes');
        $this->assertStatus(200, $index);
        self::assertSame('noindex', $index->getHeader('x-robots-tag'));
        self::assertStringContainsString('Midnight Theme', $index->body());
        self::assertStringContainsString('class="state state-active">Enabled</span>', $index->body());
        self::assertStringContainsString('<h2 class="theme-activate-title">Activate Midnight Theme?</h2>', $index->body());

        $installs = new InstalledPackageRepository($this->db);
        $installs->setState($installedId, 'installed');
        $installed = $this->get('/admin/themes');
        self::assertStringContainsString('class="state state-installed">Installed</span>', $installed->body());
        self::assertStringContainsString('href="/admin/packages/' . $fixture['package_id'] . '">Enable it from Packages first</a>', $installed->body());

        $installs->setState($installedId, 'disabled');
        $disabled = $this->get('/admin/themes');
        self::assertStringContainsString('class="state state-disabled">Disabled</span>', $disabled->body());

        // Themes moved into the Appearance area under ADR 0024, so the packages
        // catalogue reaches it through the tier rather than through a rail that
        // listed every destination on every page.
        $packages = $this->get('/admin/packages');
        $this->assertStatus(200, $packages);
        // Each area leads with its mark (ADR 0072, release 4), so the label follows it.
        self::assertMatchesRegularExpression('~<svg class="icon icon-sun label-mark"[^>]*>.*?</svg>\s*Appearance</a>~', $packages->body());

        $appearance = $this->get('/admin/branding');
        $this->assertStatus(200, $appearance);
        self::assertStringContainsString('href="/admin/themes"', $appearance->body());
    }

    public function test_preview_is_isolated_per_admin_session(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $installedId = $this->installedTheme();
        $admin = $this->makeAdmin();

        $this->actingAs($admin);
        $this->assertRedirect($this->post('/admin/themes/' . $installedId . '/preview'), '/admin/themes');
        self::assertStringContainsString('/theme/preview.css', $this->get('/')->body());
        self::assertStringContainsString('class="theme-preview-digest"', $this->get('/admin/themes')->body());

        $this->actingAs($this->makeUser());
        $memberShell = $this->get('/');
        self::assertStringNotContainsString('/theme/preview.css', $memberShell->body());
        self::assertStringNotContainsString('/theme/', $memberShell->body());
        $this->assertStatus(404, $this->get('/theme/preview.css'));

        $this->logoutClient();
        $this->assertStatus(404, $this->get('/theme/preview.css'));
    }

    public function test_admin_activation_route_serves_immutable_digest_addressed_css(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $installedId = $this->installedTheme();
        $this->actingAs($this->makeAdmin(['password' => 'password123']));

        $this->assertRedirect($this->post('/admin/themes/' . $installedId . '/activate', [
            'current_password' => 'password123',
        ]), '/admin/themes');

        $this->logoutClient();
        $home = $this->get('/');
        $this->assertStatus(200, $home);
        $digest = $this->themeDigestFrom($home->body());
        $css = $this->get('/theme/' . $digest . '.css');
        $this->assertStatus(200, $css);
        self::assertSame($digest, hash('sha256', $css->body()));
        self::assertStringContainsString('immutable', (string) $css->getHeader('cache-control'));
    }

    public function test_admin_safe_mode_route_serves_system_theme_while_theme_active(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $installedId = $this->installedTheme();
        $admin = $this->makeAdmin(['password' => 'password123']);
        $this->actingAs($admin);
        $this->post('/admin/themes/' . $installedId . '/activate', ['current_password' => 'password123']);
        $digest = $this->themeDigestFrom($this->get('/')->body());

        $safeForm = $this->get('/admin/themes/safe-mode');
        $this->assertStatus(200, $safeForm);
        self::assertSame('noindex', $safeForm->getHeader('x-robots-tag'));
        self::assertStringNotContainsString('/theme/', $safeForm->body());

        $this->assertRedirect($this->post('/admin/themes/safe-mode'), '/admin/themes/safe-mode');
        self::assertStringNotContainsString('/theme/', $this->get('/')->body());
        $this->assertStatus(404, $this->get('/theme/' . $digest . '.css'));

        $missingPassword = $this->post('/admin/themes/safe-mode', ['exit' => '1']);
        $this->assertStatus(422, $missingPassword);
        self::assertStringContainsString('current password', strtolower($missingPassword->body()));

        $this->assertRedirect($this->post('/admin/themes/safe-mode', [
            'exit' => '1',
            'current_password' => 'password123',
        ]), '/admin/themes/safe-mode');
        self::assertStringContainsString('/theme/' . $digest . '.css', $this->get('/')->body());
    }

    public function test_admin_theme_index_blanks_active_and_preview_cards_in_safe_mode(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $installedId = $this->installedTheme();
        $this->actingAs($this->makeAdmin(['password' => 'password123']));

        $this->assertRedirect($this->post('/admin/themes/' . $installedId . '/activate', [
            'current_password' => 'password123',
        ]), '/admin/themes');
        $this->assertRedirect($this->post('/admin/themes/' . $installedId . '/preview'), '/admin/themes');

        $before = $this->get('/admin/themes');
        $this->assertStatus(200, $before);
        $this->assertDontSeeText($before, 'No package theme is active.');
        $this->assertSeeText($before, 'Previewing');

        $this->assertRedirect($this->post('/admin/themes/safe-mode'), '/admin/themes/safe-mode');
        $safe = $this->get('/admin/themes');
        $this->assertStatus(200, $safe);
        $this->assertSeeText($safe, 'Package themes are paused by safe mode.');
        $this->assertSeeText($safe, 'No session preview is active.');
    }

    public function test_admin_rollback_serves_exactly_the_lkg_bytes(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $fixture = $this->installedThemeFixture();
        $admin = $this->makeAdmin(['password' => 'password123']);
        $this->actingAs($admin);

        $this->post('/admin/themes/' . $fixture['installed_id'] . '/activate', ['current_password' => 'password123']);
        $first = $this->themeDigestFrom($this->get('/')->body());

        $this->activateSecondThemeVersion($fixture);
        $this->assertRedirect($this->post('/admin/themes/' . $fixture['installed_id'] . '/activate', [
            'current_password' => 'password123',
        ]), '/admin/themes');
        $second = $this->themeDigestFrom($this->get('/')->body());
        self::assertNotSame($first, $second);

        $this->assertRedirect($this->post('/admin/themes/rollback', [
            'current_password' => 'password123',
        ]), '/admin/themes');
        $after = $this->themeDigestFrom($this->get('/')->body());
        self::assertSame($first, $after);
        self::assertSame($after, hash('sha256', $this->get('/theme/' . $after . '.css')->body()));
    }

    public function test_safe_mode_keeps_password_guarded_rollback_available(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $fixture = $this->installedThemeFixture();
        $this->actingAs($this->makeAdmin(['password' => 'password123']));
        $this->post('/admin/themes/' . $fixture['installed_id'] . '/activate', ['current_password' => 'password123']);
        $first = $this->themeDigestFrom($this->get('/')->body());
        $this->activateSecondThemeVersion($fixture);
        $this->post('/admin/themes/' . $fixture['installed_id'] . '/activate', ['current_password' => 'password123']);
        $this->assertRedirect($this->post('/admin/themes/safe-mode'), '/admin/themes/safe-mode');

        $safe = $this->get('/admin/themes');
        $this->assertStatus(200, $safe);
        self::assertStringContainsString('action="/admin/themes/rollback"', $safe->body());
        self::assertStringNotContainsString('class="theme-serving"', $safe->body());
        $wrong = $this->post('/admin/themes/rollback', ['current_password' => 'wrong']);
        $this->assertStatus(422, $wrong);
        self::assertSame(1, substr_count($wrong->body(), 'id="err-theme-rollback-password"'));
        self::assertStringContainsString('aria-describedby="err-theme-rollback-password"', $wrong->body());
        self::assertStringContainsString('action="/admin/themes/rollback"', $wrong->body());

        $this->assertRedirect($this->post('/admin/themes/rollback', ['current_password' => 'password123']), '/admin/themes');
        self::assertStringNotContainsString('/theme/', $this->get('/')->body());
        $this->assertStatus(404, $this->get('/theme/' . $first . '.css'));
        $this->assertRedirect($this->post('/admin/themes/safe-mode', [
            'exit' => '1', 'current_password' => 'password123',
        ]), '/admin/themes/safe-mode');
        self::assertSame($first, $this->themeDigestFrom($this->get('/')->body()));
    }

    public function test_successful_rollback_clears_the_admin_session_preview(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $fixture = $this->installedThemeFixture();
        $this->actingAs($this->makeAdmin(['password' => 'password123']));
        $this->post('/admin/themes/' . $fixture['installed_id'] . '/activate', ['current_password' => 'password123']);
        $first = $this->themeDigestFrom($this->get('/')->body());
        $this->activateSecondThemeVersion($fixture);
        $this->post('/admin/themes/' . $fixture['installed_id'] . '/activate', ['current_password' => 'password123']);
        $this->assertRedirect($this->post('/admin/themes/' . $fixture['installed_id'] . '/preview'), '/admin/themes');
        self::assertStringContainsString('/theme/preview.css', $this->get('/')->body());

        $wrong = $this->post('/admin/themes/rollback', ['current_password' => 'wrong']);
        $this->assertStatus(422, $wrong);
        self::assertStringContainsString('/theme/preview.css', $this->get('/')->body());
        $this->assertRedirect($this->post('/admin/themes/rollback', ['current_password' => 'password123']), '/admin/themes');
        $after = $this->get('/');
        self::assertStringNotContainsString('/theme/preview.css', $after->body());
        self::assertSame($first, $this->themeDigestFrom($after->body()));
        $this->assertStatus(404, $this->get('/theme/preview.css'));
    }

    public function test_admin_activation_requires_password_and_enabled_install(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $installedId = $this->installedTheme();
        $this->actingAs($this->makeAdmin(['password' => 'password123']));

        $wrong = $this->post('/admin/themes/' . $installedId . '/activate', ['current_password' => 'wrong']);
        $this->assertStatus(422, $wrong);
        self::assertStringContainsString('current password', strtolower($wrong->body()));

        (new InstalledPackageRepository($this->db))->setState($installedId, 'disabled');
        $disabled = $this->post('/admin/themes/' . $installedId . '/activate', ['current_password' => 'password123']);
        $this->assertStatus(422, $disabled);
        self::assertStringNotContainsString('invalid_state', $disabled->body());
        self::assertStringContainsString('Theme packages must be enabled before activation.', $disabled->body());
        self::assertSame(1, substr_count($disabled->body(), 'Theme packages must be enabled before activation.'));

        $disabledWrongPassword = $this->post('/admin/themes/' . $installedId . '/activate', [
            'current_password' => 'wrong',
        ]);
        $this->assertStatus(422, $disabledWrongPassword);
        self::assertStringContainsString(
            'id="err-theme-activate-password-' . $installedId . '"',
            $disabledWrongPassword->body(),
        );
    }

    public function test_admin_theme_password_errors_are_scoped_to_the_originating_form(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $fixture = $this->installedThemeFixture();
        $installedId = $fixture['installed_id'];
        $this->actingAs($this->makeAdmin(['password' => 'password123']));

        $activation = $this->post('/admin/themes/' . $installedId . '/activate', [
            'current_password' => 'wrong',
        ]);
        $this->assertStatus(422, $activation);
        self::assertStringContainsString('id="err-theme-activate-password-' . $installedId . '"', $activation->body());
        self::assertStringContainsString('aria-describedby="err-theme-activate-password-' . $installedId . '"', $activation->body());
        self::assertStringNotContainsString('id="err-theme-rollback-password"', $activation->body());

        $this->assertRedirect($this->post('/admin/themes/' . $installedId . '/activate', [
            'current_password' => 'password123',
        ]), '/admin/themes');
        $this->activateSecondThemeVersion($fixture);
        $this->assertRedirect($this->post('/admin/themes/' . $installedId . '/activate', [
            'current_password' => 'password123',
        ]), '/admin/themes');

        $rollback = $this->post('/admin/themes/rollback', ['current_password' => 'wrong']);
        $this->assertStatus(422, $rollback);
        self::assertStringContainsString('id="err-theme-rollback-password"', $rollback->body());
        self::assertStringContainsString('aria-describedby="err-theme-rollback-password"', $rollback->body());
        self::assertStringNotContainsString('id="err-theme-activate-password-' . $installedId . '"', $rollback->body());
    }

    public function test_theme_policy_errors_have_a_visible_fallback_when_the_originating_form_is_absent(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => true]);
        $this->actingAs($this->makeAdmin(['password' => 'password123']));

        $staleInstall = $this->post('/admin/themes/999999/preview');
        $this->assertStatus(422, $staleInstall);
        self::assertStringContainsString(
            'class="callout callout-danger theme-action-error" role="alert"',
            $staleInstall->body(),
        );
        self::assertStringContainsString('Theme packages must be enabled before activation.', $staleInstall->body());

        $missingLkg = $this->post('/admin/themes/rollback', [
            'current_password' => 'password123',
        ]);
        $this->assertStatus(422, $missingLkg);
        self::assertStringContainsString(
            'class="callout callout-danger theme-action-error" role="alert"',
            $missingLkg->body(),
        );
        self::assertStringContainsString('No last-known-good theme build is available.', $missingLkg->body());
    }

    public function test_package_themes_flag_gates_public_theme_routes(): void
    {
        $this->setFlags(['package_registry' => true, 'package_themes' => false]);

        $this->assertStatus(404, $this->get('/theme/' . str_repeat('a', 64) . '.css'));
        $this->assertStatus(404, $this->get('/theme/preview.css'));
        $this->assertStatus(404, $this->get('/theme/asset/' . str_repeat('a', 64)));
    }

    /** @param array{with_asset?:bool} $options */
    private function installedTheme(array $options = []): int
    {
        return $this->installedThemeFixture($options)['installed_id'];
    }

    /**
     * @param array{with_asset?:bool} $options
     * @return array{installed_id:int,package_id:int,uid:string,root:SigningHarness,seeded:array<string,mixed>}
     */
    private function installedThemeFixture(array $options = []): array
    {
        $this->fixtureCounter++;
        $uid = 'acme/theme-' . $this->fixtureCounter;
        $theme = [];
        if (($options['with_asset'] ?? false) === true) {
            $bytes = $this->pngBytes();
            $theme = [
                'tokens' => ['--accent' => '#8f3d12', '--surface-texture' => 'parchment'],
                'assets' => [[
                    'name' => 'parchment',
                    'kind' => 'png',
                    'sha256' => hash('sha256', $bytes),
                    'data_base64' => base64_encode($bytes),
                ]],
            ];
        }

        if (isset($options['theme']) && is_array($options['theme'])) {
            $theme = $options['theme'];
        }
        $root = SigningHarness::generate();
        $seeded = RegistryFixtures::seed($this->db, $root, $this->artifactDir, [
            'source_id' => 'rb-test-theme-' . $this->fixtureCounter,
            'publisher_uid' => 'acme-theme-' . $this->fixtureCounter,
            'package_uid' => $uid,
            'release' => ['manifest' => ['theme' => $theme]],
        ]);
        $this->writeAppArtifact((string) $seeded['release_digest'], (string) $seeded['release_document']);
        $installedId = (new InstalledPackageRepository($this->db))->create([
            'package_id' => $seeded['package_id'],
            'release_id' => $seeded['release_id'],
            'digest' => $seeded['release_digest'],
            'source_registry_id' => $seeded['registry_id'],
            'publisher_id' => $seeded['publisher_id'],
            'trust_class' => 'reviewed_declarative',
            'review_status' => 'approved',
            'compat_min' => '0.1.0',
            'compat_max' => null,
            'installed_by' => null,
        ]);
        (new InstalledPackageRepository($this->db))->setState($installedId, 'enabled');

        return [
            'installed_id' => $installedId,
            'package_id' => (int) $seeded['package_id'],
            'uid' => $uid,
            'root' => $root,
            'seeded' => $seeded,
        ];
    }

    /** @param array{installed_id:int,uid:string,root:SigningHarness,seeded:array<string,mixed>} $fixture */
    private function activateSecondThemeVersion(array $fixture): void
    {
        $second = RegistryFixtures::seedRelease($this->db, $fixture['root'], $fixture['seeded'], [
            'uid' => $fixture['uid'],
            'version' => '1.1.0',
            'manifest' => ['theme' => ['tokens' => ['--accent' => '#1f4fbf']]],
        ], $this->artifactDir);
        $this->writeAppArtifact((string) $second['digest'], (string) $second['document']);
        $release = (new PackageReleaseRepository($this->db))->find((int) $second['release_id']);
        self::assertNotNull($release);
        (new InstalledPackageRepository($this->db))->activateRelease(
            $fixture['installed_id'],
            (int) $second['release_id'],
            (string) $second['digest'],
            $release['core_min'] !== null ? (string) $release['core_min'] : null,
            $release['core_max'] !== null ? (string) $release['core_max'] : null,
            (string) $release['review_status'],
        );
    }

    private function adminEntity(): User
    {
        $admin = $this->makeAdmin(['password' => 'password123']);
        $entity = (new UserRepository($this->db))->findEntity((int) $admin['id']);
        self::assertNotNull($entity);

        return $entity;
    }

    private function writeAppArtifact(string $digest, string $document): void
    {
        $dir = (string) $this->config->get('packages.storage_path');
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
        $path = rtrim($dir, '/') . '/' . $digest . '.json';
        file_put_contents($path, $document);
        $this->appArtifactFiles[] = $path;
    }

    private function themeState(?Database $database = null, bool $forcedSafeMode = false): ThemeStateService
    {
        $database ??= $this->db;
        return new ThemeStateService(
            $database,
            new PackageThemeRepository($database),
            new InstalledPackageRepository($database),
            new PackageRepository($database),
            new PackageReleaseRepository($database),
            new PackageArtifactStore($this->artifactDir),
            new PackageSecurityGate(new LocalPackageBlockRepository($database), new PackageAdvisoryRepository($database)),
            new ThemeBuildService($database, new PackageThemeRepository($database), new ManifestValidator(), new ThemeAssetScanner()),
            new WriteGate(),
            new ReauthGate(new PasswordHasher()),
            new SettingRepository($database),
            new ModerationLogRepository($database),
            new PackageHistoryRepository($database),
            forcedSafeMode: $forcedSafeMode,
        );
    }

    /** @param array<string,bool> $flags */
    private function setFlags(array $flags): void
    {
        (new SettingRepository($this->db))->set('features', $flags);
    }

    private function themeDigestFrom(string $html): string
    {
        self::assertSame(1, preg_match('#/theme/([a-f0-9]{64})\.css#', $html, $matches));

        return $matches[1];
    }
}
