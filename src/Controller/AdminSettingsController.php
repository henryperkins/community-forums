<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\FeatureFlags;
use App\Core\NotFoundException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Service\AdminSettingsService;

final class AdminSettingsController extends Controller
{
    /** @param array<string,string> $params */
    public function general(Request $request, array $params): Response
    {
        $this->requireAdmin();
        return $this->generalView();
    }

    /** @param array<string,string> $params */
    public function updateSite(Request $request, array $params): Response
    {
        $admin = $this->requireAdmin();
        try {
            $this->container->get(AdminSettingsService::class)
                ->updateSiteName($admin, $request->str('site_name'));
        } catch (ValidationException $e) {
            return $this->generalView([
                'settings_errors' => $e->errors,
                'settings_old' => array_intersect_key($e->old, ['site_name' => true]),
            ], 422);
        }

        return $this->redirectWithFlash('/admin/settings', 'Site name updated.');
    }

    /** @param array<string,string> $params */
    public function updatePublicHome(Request $request, array $params): Response
    {
        $admin = $this->requireAdmin();
        try {
            $this->container->get(AdminSettingsService::class)->updatePublicHome($admin, $request->post('public_home'));
        } catch (ValidationException $e) {
            return $this->generalView(['settings_errors' => $e->errors, 'settings_old' => $e->old], 422);
        }

        return $this->redirectWithFlash('/admin/settings', 'Public home updated.');
    }

    /** @param array<string,string> $params */
    public function updateDefaultComposeBoard(Request $request, array $params): Response
    {
        $admin = $this->requireAdmin();
        try {
            // The raw value, not str(): an array must be rejected, not read as Automatic.
            $this->container->get(AdminSettingsService::class)
                ->updateDefaultComposeBoard($admin, $request->post('default_compose_board_id'));
        } catch (ValidationException $e) {
            return $this->generalView([
                'settings_errors' => $e->errors,
                'settings_old' => array_intersect_key($e->old, ['default_compose_board_id' => true]),
            ], 422);
        }

        return $this->redirectWithFlash('/admin/settings', 'Default topic board updated.');
    }

    /** @param array<string,string> $params */
    public function updateRegistration(Request $request, array $params): Response
    {
        $admin = $this->requireAdmin();
        if ($request->post('review_action') === 'edit') {
            return $this->generalView(['settings_old' => ['registration_mode' => $request->str('registration_mode')]]);
        }
        try {
            $saved = $this->container->get(AdminSettingsService::class)
                ->updateRegistration($admin, $request->str('registration_mode'), $request->post('review_action') === 'confirm');
            if (!$saved) {
                return $this->generalView([
                    'settings_review' => true,
                    'settings_old' => ['registration_mode' => $request->str('registration_mode')],
                ]);
            }
        } catch (ValidationException $e) {
            return $this->generalView([
                'settings_errors' => $e->errors,
                'settings_old' => array_intersect_key($e->old, ['registration_mode' => true]),
            ], 422);
        }

        return $this->redirectWithFlash('/admin/settings', 'Registration settings updated.');
    }

    /**
     * Method-specific tombstone: Router reports a path-only method miss as
     * 405, while stale combined settings forms must fail as a non-endpoint.
     * No submitted setting is read or written here.
     *
     * @param array<string,string> $params
     */
    public function obsoleteCombinedUpdate(Request $request, array $params): Response
    {
        throw new NotFoundException('Not found.');
    }

    /** @param array<string,string> $params */
    public function moderation(Request $request, array $params): Response
    {
        $this->requireAntiAbuseAdmin();
        return $this->moderationView();
    }

    /** @param array<string,string> $params */
    public function updateAntiAbuse(Request $request, array $params): Response
    {
        $admin = $this->requireAntiAbuseAdmin();
        if ($request->post('review_action') === 'edit') {
            return $this->moderationView(['settings_old' => $request->allInput()]);
        }
        try {
            $saved = $this->container->get(AdminSettingsService::class)
                ->updateAntiAbuse($admin, $request->allInput(), $request->post('review_action') === 'confirm');
            if (!$saved) {
                return $this->moderationView(['settings_review' => true, 'settings_old' => $request->allInput()]);
            }
        } catch (ValidationException $e) {
            return $this->moderationView([
                'settings_errors' => $e->errors,
                'settings_old' => array_replace($request->allInput(), $e->old),
            ], 422);
        }

        return $this->redirectWithFlash('/admin/moderation', 'Anti-abuse settings updated.');
    }

    /** @param array<string,mixed> $overlay */
    private function generalView(array $overlay = [], int $status = 200): Response
    {
        return $this->view(
            'admin/settings',
            $this->container->get(AdminSettingsService::class)->generalModel($overlay),
            $status,
        );
    }

    /** @param array<string,mixed> $overlay */
    private function moderationView(array $overlay = [], int $status = 200): Response
    {
        return $this->view(
            'admin/moderation',
            $this->container->get(AdminSettingsService::class)->moderationModel($overlay),
            $status,
        );
    }

    private function requireAntiAbuseAdmin(): \App\Domain\User
    {
        $admin = $this->requireAdmin();
        if (!$this->container->get(FeatureFlags::class)->enabled('anti_abuse')) {
            throw new NotFoundException('Not found.');
        }
        return $admin;
    }
}
