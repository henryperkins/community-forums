<?php

declare(strict_types=1);
namespace App\Service;

use App\Core\Database;
use App\Core\NotFoundException;
use App\Core\ValidationException;
use App\Domain\User;
use App\Repository\BoardRepository;
use App\Repository\BoardMemberRepository;
use App\Repository\SubscriptionRepository;
use App\Security\WriteGate;
use App\Security\BoardPolicy;

/** Owner-only delivery reductions are available independently of content access. */
final class SubscriptionService
{
    private const FREQUENCIES = ['instant', 'daily', 'off'];

    public function __construct(
        private Database $db,
        private SubscriptionRepository $subscriptions,
        private NotificationVisibilityService $visibility,
        private ThreadReadService $threads,
        private BoardRepository $boards,
        private WriteGate $writeGate,
        private BoardPolicy $boardPolicy,
        private BoardMemberRepository $boardMembers,
    ) {}

    public function listForUser(User $viewer): array
    {
        return $this->subscriptions->listForUserWithContext($viewer->id(), $this->visibility->scope($viewer));
    }

    public function updateOwned(User $viewer, int $subscriptionId, array $input): void
    {
        $this->db->transaction(function () use ($viewer, $subscriptionId, $input): void {
            $row = $this->subscriptions->findOwned($viewer->id(), $subscriptionId, true);
            if ($row === null) { throw new NotFoundException('Subscription not found.'); }
            $this->apply($viewer, (string) $row['target_type'], (int) $row['target_id'], $input, $row);
        });
    }

    /**
     * Save a target's frequency and channels together.
     *
     * @return array{frequency: string, previous: ?string, requested: string} the
     *         frequency that was saved, the one this target's own row held before
     *         (null when it had none), and the one the form asked for. They differ
     *         when both channels are off: nothing can be delivered, so the watch
     *         is saved as off whatever was asked.
     */
    public function updateTarget(User $viewer, string $targetType, int $targetId, array $input): array
    {
        return $this->db->transaction(function () use ($viewer, $targetType, $targetId, $input): array {
            $row = $this->subscriptions->get($viewer->id(), $targetType, $targetId, true);
            return $this->apply($viewer, $targetType, $targetId, $input, $row);
        });
    }

    public function updateThreadFrequency(User $viewer, int $threadId, mixed $frequency): void
    {
        if (!in_array($frequency, self::FREQUENCIES, true)) {
            throw new ValidationException(['frequency' => 'Choose Instant, Daily, or Off.']);
        }

        $this->db->transaction(function () use ($viewer, $threadId, $frequency): void {
            $channels = $this->subscriptions->get($viewer->id(), 'thread', $threadId, true);
            // Pausing an owned watch is always allowed, even if the topic is now inaccessible.
            if ($channels === null || $frequency !== 'off') {
                $thread = $this->readThread($viewer, $threadId);
                $this->writeGate->assertCanWrite($viewer);
                $channels ??= $this->subscriptions->get($viewer->id(), 'board', (int) $thread['board_id'], true);
            }

            $inApp = (bool) ($channels['in_app_enabled'] ?? true);
            $email = (bool) ($channels['email_enabled'] ?? false);
            if ($frequency !== 'off' && !$inApp && !$email) {
                throw new ValidationException(
                    ['channels' => 'Choose at least one delivery channel to turn on this watch.'],
                    ['frequency' => $frequency, 'in_app' => '0', 'email' => '0'],
                );
            }

            $this->subscriptions->setThreadFrequency($viewer->id(), $threadId, $frequency, $inApp, $email);
        });
    }

    /** @return array{frequency: string, previous: ?string, requested: string} */
    private function apply(User $viewer, string $type, int $id, array $input, ?array $old): array
    {
        $errors = [];
        $draft = [];
        foreach (['frequency', 'in_app', 'email'] as $key) {
            $draft[$key] = is_scalar($input[$key] ?? null) ? (string) $input[$key] : '';
        }
        $frequency = $draft['frequency'];
        if (!in_array($frequency, self::FREQUENCIES, true)) {
            $errors['frequency'] = 'Choose Instant, Daily, or Off.';
        }
        foreach (['in_app', 'email'] as $key) {
            if (isset($input[$key]) && !in_array($input[$key], ['0', '1', 0, 1, false, true, ''], true)) {
                $errors[$key] = 'Choose whether this channel is enabled.';
            }
        }
        if ($errors !== []) { throw new ValidationException($errors, $draft); }
        $inApp = $draft['in_app'] === '1';
        $email = $draft['email'] === '1';
        if (!$inApp && !$email) { $frequency = 'off'; }
        $reduction = $old !== null && ($frequency === 'off' || (
            $frequency === $old['frequency']
            && (!$inApp || (bool) $old['in_app_enabled'])
            && (!$email || (bool) $old['email_enabled'])
        ));
        if (!$reduction) {
            $this->writeGate->assertCanWrite($viewer);
            $this->targetUrl($viewer, $type, $id);
        }
        $this->subscriptions->set($viewer->id(), $type, $id, $inApp, $email, $frequency);

        return [
            'frequency' => $frequency,
            'previous' => $old === null ? null : (string) $old['frequency'],
            'requested' => $draft['frequency'],
        ];
    }

    /** Canonical read check; callers may use the safe URL after a successful reduction. */
    public function targetUrl(User $viewer, string $type, int $id): string
    {
        if ($type === 'thread') {
            $thread = $this->readThread($viewer, $id);
            return '/t/' . $id . '-' . $thread['slug'];
        }
        if ($type !== 'board') { throw new NotFoundException('Subscription not found.'); }
        $board = $this->boards->find($id);
        // Board pages require membership; the assigned-moderator exception above is thread-only.
        if ($board === null || !$this->boardPolicy->canRead($board, $viewer, $this->boardMembers->isMember($id, $viewer->id()))) {
            throw new NotFoundException('Subscription not found.');
        }
        return '/c/' . $board['slug'];
    }

    private function readThread(User $viewer, int $id): array
    {
        $thread = $this->threads->loadForUser($viewer, $id);
        if ((int) $thread['is_pending'] === 1) { throw new NotFoundException('Subscription not found.'); }
        return $thread;
    }
}
