<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\FeatureFlags;
use App\Core\Request;
use App\Core\Response;
use App\Repository\BoardRepository;
use App\Repository\CategoryRepository;
use App\Repository\PackageRepository;
use App\Repository\SessionRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use App\Repository\UserBoardPrefRepository;
use App\Repository\UserPreferenceRepository;
use App\Repository\UserRepository;
use App\Security\BoardPolicy;
use App\Service\AccountService;
use App\Service\EmailPreferenceService;
use App\Service\Packages\ThemeStateService;
use App\Service\PersonalOrganizationService;
use App\Service\PreferenceService;
use App\Support\PreferenceSchema;
use App\Support\TagFilter;

/**
 * Member self-service controls (USER §3–§4, P2-10): privacy, reading/appearance
 * preferences, notification digest + subscriptions, active sessions/devices, and
 * board organization. All are owner-only (requireUser) and CSRF-protected.
 */
final class SettingsController extends Controller
{
    // ---- Privacy ----------------------------------------------------------

    public function privacyForm(Request $request): Response
    {
        $user = $this->requireUser();
        $row = $this->container->get(UserRepository::class)->find($user->id()) ?? [];
        $prefs = $this->container->get(UserPreferenceRepository::class)->get($user->id());
        return $this->view('account/privacy', [
            'errors' => [],
            'row' => $row,
            'prefs' => $prefs,
        ]);
    }

    public function updatePrivacy(Request $request): Response
    {
        $user = $this->requireUser();
        $this->container->get(AccountService::class)->updatePrivacy($user, $request->allInput());
        return $this->redirectWithFlash('/settings/privacy', 'Your privacy settings were saved.');
    }

    // ---- Appearance / reading / composing preferences (P3-01) -------------

    public function appearanceForm(Request $request): Response
    {
        $user = $this->requireUser();
        return $this->view('account/appearance', [
            'prefs' => $this->container->get(PreferenceService::class)->resolved($user->id()),
            'theme_context' => $this->themeContext(),
        ]);
    }

    /**
     * Names the base theme behind the Light/Dark choices (ADR 0054): the package
     * theme this viewer is shown (an admin's private preview first, as /brand.css
     * does), else the operator's preset. Reads fail to the built-in Classic.
     */
    private function themeContext(): string
    {
        try {
            $flags = $this->container->get(FeatureFlags::class);
            if ($flags->enabled('package_themes')) {
                $themes = $this->container->get(ThemeStateService::class);
                $build = null;
                if ($this->currentUser()?->isAdmin()) {
                    $previewId = $this->session()->get('theme_preview_build');
                    $build = $themes->previewBuildFor(is_int($previewId) ? $previewId : null);
                }
                $build ??= $themes->activeBuild();
                if ($build !== null) {
                    $package = $this->container->get(PackageRepository::class)->find((int) $build['package_id']);
                    $name = trim((string) ($package['name'] ?? ''));
                    return $name !== '' ? mb_strimwidth($name, 0, 40, '…') : 'Package theme';
                }
            }
            if ($flags->enabled('branding')) {
                // The style preset's name (ADR 0054): Classic, Retro, Ledger, Vellum.
                $preset = \App\Support\BrandStyle::preset($this->container->get(SettingRepository::class)->getString('brand_theme_preset', 'classic'));
                return \App\Support\BrandStyle::PRESETS[$preset]['label'];
            }
        } catch (\Throwable) {
            // Fall through to the built-in base.
        }
        return 'Classic';
    }

    public function updateAppearance(Request $request): Response
    {
        $user = $this->requireUser();
        $this->container->get(PreferenceService::class)->updateSection($user->id(), 'appearance', $request->allInput());
        return $this->redirectWithFlash('/settings/appearance', 'Your appearance settings were saved.');
    }

    public function preferencesForm(Request $request): Response
    {
        $user = $this->requireUser();
        return $this->view('account/preferences', [
            'prefs' => $this->container->get(PreferenceService::class)->resolved($user->id()),
        ]);
    }

    public function updatePreferences(Request $request): Response
    {
        $user = $this->requireUser();
        $this->container->get(PreferenceService::class)->updateSection($user->id(), 'reading', $request->allInput());
        return $this->redirectWithFlash('/settings/preferences', 'Your reading preferences were saved.');
    }

    public function composingForm(Request $request): Response
    {
        $user = $this->requireUser();
        return $this->view('account/composing', [
            'prefs' => $this->container->get(PreferenceService::class)->resolved($user->id()),
        ]);
    }

    public function updateComposing(Request $request): Response
    {
        $user = $this->requireUser();
        $this->container->get(PreferenceService::class)->updateSection($user->id(), 'composing', $request->allInput());
        return $this->redirectWithFlash('/settings/composing', 'Your composing preferences were saved.');
    }

    /** Persist one or more contextual shell/directory choices and return locally. */
    public function updateMemberSurfaces(Request $request): Response
    {
        $user = $this->requireUser();
        $this->container->get(PreferenceService::class)
            ->updateMemberSurfaces($user->id(), $request->allInput());

        return $this->redirect($this->localReturn($request, '/'));
    }

    public function resetPreferences(Request $request): Response
    {
        $user = $this->requireUser();
        $this->container->get(PreferenceService::class)->reset($user->id());
        return $this->redirectWithFlash('/settings/appearance', 'Your appearance, reading, and composing preferences were reset to defaults.');
    }

    /**
     * Download the user's appearance/reading/composing preferences as a
     * self-describing JSON file (P3-01 Gate A "export of preferences"). Read-only
     * and owner-scoped, so no CSRF token is required for the GET.
     */
    public function exportPreferences(Request $request): Response
    {
        $user = $this->requireUser();
        $payload = [
            'app' => 'RetroBoards',
            'schema_version' => PreferenceSchema::VERSION,
            'exported_at' => gmdate('c'),
            'username' => $user->username(),
            'preferences' => $this->container->get(PreferenceService::class)->export($user->id()),
        ];
        $json = json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?: '{}';
        return new Response($json, 200, [
            'Content-Type' => 'application/json; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="retroboards-preferences.json"',
        ]);
    }

    // ---- Notifications: digest + subscriptions ----------------------------

    public function notificationsForm(Request $request): Response
    {
        return $this->notificationsView($this->requireUser());
    }

    public function notificationsView(\App\Domain\User $viewer, array $data = [], int $status = 200): Response
    {
        return $this->view('account/notifications', array_replace([
            'row' => $this->container->get(UserRepository::class)->find($viewer->id()) ?? [],
            'subscriptions' => $this->container->get(\App\Service\SubscriptionService::class)->listForUser($viewer),
            'timezones' => \DateTimeZone::listIdentifiers(),
            'pause_all_email' => $this->container->get(EmailPreferenceService::class)->pauseAllEmail($viewer->id()),
            // Only a member's own unsubscribe is theirs to undo; bounces and
            // complaints stay with the operator.
            'unsubscribed' => $this->container->get(\App\Repository\EmailSuppressionRepository::class)->reasonFor($viewer->email()) === 'unsubscribe',
            'errors' => [], 'old' => [],
        ], $data), $status);
    }

    /**
     * Signed-in resubscription (ADR 0059): the member undoes their own unsubscribe
     * without needing a link signed with the active key.
     */
    public function resubscribeEmail(Request $request): Response
    {
        $user = $this->requireUser();
        $removed = $this->container->get(\App\Service\NotificationSettingsService::class)->resubscribeEmail($user);
        return $this->redirectWithFlash('/settings/notifications', $removed
            ? 'Your email unsubscribe was removed. Your other notification settings still apply.'
            : 'No unsubscribe was removed. Your email delivery settings are unchanged.');
    }

    public function updateNotifications(Request $request): Response
    {
        $user = $this->requireUser();
        try {
            $this->container->get(\App\Service\NotificationSettingsService::class)->update($user, $request->allInput());
        } catch (\App\Core\ValidationException $e) {
            return $this->notificationsView($user, ['errors' => $e->errors, 'old' => $e->old], 422);
        }
        return $this->redirectWithFlash('/settings/notifications', 'Notification settings saved.');
    }

    // ---- Active sessions & devices ----------------------------------------

    public function sessions(Request $request): Response
    {
        $user = $this->requireUser();
        $sessions = $this->container->get(SessionRepository::class)->listActiveForUser($user->id());
        foreach ($sessions as &$session) {
            $session['device_label'] = \App\Support\UserAgentLabel::for($session['user_agent']);
        }
        unset($session);
        return $this->view('account/sessions', [
            'sessions' => $sessions,
            'current_id' => $this->session()->currentSessionId(),
            // The design's closing note quotes a fixed "30 days of inactivity"
            // (AccountSettings.dc.html:424). Both halves are wrong here:
            // Session::login() stamps expires_at once and nothing ever extends
            // it, so the window runs from sign-in, and its length is the
            // operator's SESSION_LIFETIME_DAYS. Pass the real number.
            'session_lifetime_days' => max(1, (int) $this->config()->get('session.lifetime_days', 30)),
        ]);
    }

    public function revokeSession(Request $request): Response
    {
        $user = $this->requireUser();
        $sid = (string) $request->post('sid', '');
        if ($sid !== '') {
            $this->container->get(SessionRepository::class)->revokeForUser($sid, $user->id());
        }
        return $this->redirectWithFlash('/settings/sessions', 'That device was signed out.');
    }

    public function revokeOtherSessions(Request $request): Response
    {
        $user = $this->requireUser();
        $current = $this->session()->currentSessionId() ?? '';
        $this->container->get(SessionRepository::class)->revokeOthersForUser($user->id(), $current);
        return $this->redirectWithFlash('/settings/sessions', 'Signed out of all other devices.');
    }

    // ---- Board organization (favorite / mute) -----------------------------

    public function boards(Request $request): Response
    {
        return $this->boardsView($this->requireUser());
    }

    public function boardsView(\App\Domain\User $user, array $data = [], int $status = 200): Response
    {
        $featureFlags = $this->container->get(FeatureFlags::class);
        $policy = $this->container->get(BoardPolicy::class);
        $categories = $this->container->get(CategoryRepository::class)->all();
        $allBoards = $this->container->get(BoardRepository::class)->allOrdered();
        $prefs = $this->container->get(UserBoardPrefRepository::class)->forUser($user->id());
        $memberIds = array_flip($this->container->get(\App\Repository\BoardMemberRepository::class)->boardIdsFor($user->id()));

        $groups = [];
        foreach ($categories as $cat) {
            $boards = array_values(array_filter(
                $allBoards,
                fn (array $b): bool => (int) $b['category_id'] === (int) $cat['id']
                    && $policy->isListed($b, $user, isset($memberIds[(int) $b['id']])),
            ));
            if ($boards !== []) {
                $groups[] = ['category' => $cat, 'boards' => $boards];
            }
        }

        $organizationFlags = [
            'board_folders' => $featureFlags->enabled('board_folders'),
            'saved_feeds' => $featureFlags->enabled('saved_feeds'),
            'bookmark_folders' => $featureFlags->enabled('bookmark_folders'),
        ];
        $organization = [
            'board_folders' => [],
            'saved_feeds' => [],
            'bookmark_folders' => [],
            'starred_threads' => [],
        ];
        if (in_array(true, $organizationFlags, true)) {
            $organization = $this->container->get(PersonalOrganizationService::class)->overview($user, $organizationFlags);
        }

        $tagNames = [];
        $suggestedIds = [];
        $suggestedName = '';
        if ($organizationFlags['saved_feeds'] && $featureFlags->enabled('tags')) {
            $tags = $this->container->get(TagRepository::class);
            $tagNames = array_column($tags->allEnabled(), 'name', 'id');
            $request = $this->request();
            if ($request->method() === 'GET' && ($request->str('tag') !== '' || $request->str('tags') !== '')) {
                $filter = TagFilter::resolve($tags, $request->str('tag'), $request->str('tags'), ignoreMissing: true);
                $suggestedIds = $filter->ids();
                $suggestedName = mb_substr(implode(' + ', array_column($filter->tags, 'name')), 0, 80);
            }
        }
        return $this->view('account/boards', $data + [
            'digest_active' => ($user->toArray()['digest_hour'] ?? null) !== null,
            'groups' => $groups,
            'prefs' => $prefs,
            'board_folders' => $organization['board_folders'],
            'saved_feeds' => $organization['saved_feeds'],
            'feed_tag_names' => $tagNames,
            'suggested_feed_tags' => $suggestedIds,
            'suggested_feed_name' => $suggestedName,
            'bookmark_folders' => $organization['bookmark_folders'],
            'starred_threads' => $organization['starred_threads'],
        ], $status);
    }

    public function toggleBoardPref(Request $request): Response
    {
        $user = $this->requireUser();
        $boardId = (int) $request->int('board_id', 0);
        $which = (string) $request->post('pref', '');
        $board = $this->container->get(BoardRepository::class)->find($boardId);
        if ($board === null || !in_array($which, ['favorite', 'mute'], true)) {
            return $this->redirectWithFlash('/settings/boards', 'Invalid board preference.');
        }

        $repo = $this->container->get(UserBoardPrefRepository::class);
        $current = $repo->forUser($user->id())[$boardId] ?? ['is_favorite' => 0, 'is_muted' => 0];
        if ($which === 'favorite') {
            $repo->setFavorite($user->id(), $boardId, ((int) $current['is_favorite']) === 0);
        } else {
            $repo->setMuted($user->id(), $boardId, ((int) $current['is_muted']) === 0);
        }
        return $this->redirectWithFlash('/settings/boards', 'Board preferences updated.');
    }
}
