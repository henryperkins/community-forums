<?php

declare(strict_types=1);
namespace App\Controller;

use App\Core\FeatureFlags;
use App\Core\NotFoundException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Domain\User;
use App\Repository\SubscriptionRepository;
use App\Service\SubscriptionService;

final class SubscriptionController extends Controller
{
    /** The Watch panel's caveat (partials/thread_watch), said again with a digest watch that has Email off. */
    private const DIGEST_WITHOUT_EMAIL = 'The daily digest is sent by email, and Email is off for this topic.';

    public function updateOwned(Request $request, array $params): Response
    {
        $user = $this->requireNotifications();
        $id = (int) ($params['id'] ?? 0);
        try {
            $this->container->get(SubscriptionService::class)->updateOwned($user, $id, $request->allInput());
        } catch (ValidationException $e) {
            return $this->settingsError($user, $e, $id);
        }
        return $this->redirectWithFlash('/settings/notifications', 'Subscription updated.');
    }

    public function subscribeThread(Request $request, array $params): Response
    {
        return $this->updateTarget($request, 'thread', (int) ($params['id'] ?? 0));
    }

    public function subscribeBoard(Request $request, array $params): Response
    {
        return $this->updateTarget($request, 'board', (int) ($params['id'] ?? 0));
    }

    private function updateTarget(Request $request, string $type, int $id): Response
    {
        $user = $this->requireNotifications();
        $service = $this->container->get(SubscriptionService::class);
        try {
            if ($type === 'thread' && $request->post('intent') === 'frequency') {
                $service->updateThreadFrequency($user, $id, $request->post('frequency'));
                $message = self::watchMessage((string) $request->post('frequency'));
            } else {
                $saved = $service->updateTarget($user, $type, $id, $request->allInput());
                $message = self::channelsMessage($saved);
            }
        } catch (ValidationException $e) {
            if ($type === 'thread') {
                try {
                    return $this->renderThreadTool($request, $id, [
                        'subscription_errors' => $e->errors, 'subscription_old' => $e->old,
                    ]);
                } catch (NotFoundException) { /* Retain the draft without leaking target details. */ }
            }
            $row = $this->container->get(SubscriptionRepository::class)->get($user->id(), $type, $id);
            return $this->settingsError($user, $e, (int) ($row['id'] ?? 0), ['type' => $type, 'id' => $id]);
        }
        try { $url = $service->targetUrl($user, $type, $id); }
        catch (NotFoundException) { $url = '/settings/notifications'; }
        // The topic page's Watch reports beside itself and says what was set.
        // Everywhere else (a board, a topic reached without a return, the
        // settings page) keeps the page's own message.
        if ($type === 'thread' && $url !== '/settings/notifications' && $request->post('return') !== null) {
            // The panel's caveat goes with the message too: the panel is closed
            // after the redirect, and a digest with Email off sends nothing.
            $row = $this->container->get(SubscriptionRepository::class)->get($user->id(), 'thread', $id);
            if ($row !== null && $row['frequency'] === 'daily' && (int) $row['email_enabled'] === 0) {
                $message .= ' ' . self::DIGEST_WITHOUT_EMAIL;
            }
            $target = 'topic-head-feedback-' . $id;
            return $this->redirectWithFlash($this->threadActionReturn($request, $url, $target), $message, $target);
        }
        return $this->redirectWithFlash($url, 'Subscription updated.');
    }

    /**
     * What a topic watch was set to. It names the setting and promises no
     * delivery: which notices arrive also depends on the channels, and Daily
     * digest only batches email.
     */
    private static function watchMessage(string $frequency): string
    {
        return match ($frequency) {
            'instant' => 'Watching this topic: every reply.',
            'daily' => 'Watching this topic: daily digest.',
            default => 'Not watching this topic.',
        };
    }

    /** @param array{frequency: string, previous: ?string, requested: string} $saved */
    private static function channelsMessage(array $saved): string
    {
        if ($saved['frequency'] === 'off' && $saved['requested'] !== 'off') {
            return 'Both channels are off, so you’re not watching this topic.';
        }
        if ($saved['frequency'] !== 'off' && $saved['frequency'] !== $saved['previous']) {
            return self::watchMessage($saved['frequency']);
        }

        return 'Delivery channels saved.';
    }

    private function settingsError(User $user, ValidationException $e, int $id, ?array $target = null): Response
    {
        return (new SettingsController($this->container))->notificationsView($user, [
            'subscription_errors' => $e->errors, 'subscription_old' => $e->old,
            'subscription_error_id' => $id, 'subscription_target' => $target,
        ], 422);
    }

    private function requireNotifications(): User
    {
        if (!$this->container->get(FeatureFlags::class)->enabled('notifications')) { throw new NotFoundException('Not found.'); }
        return $this->requireUser();
    }
}
