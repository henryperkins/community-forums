<?php

declare(strict_types=1);

namespace App\Service;

use App\Core\Database;
use App\Core\FeatureFlags;
use App\Core\ForbiddenException;
use App\Core\ValidationException;
use App\Domain\User;
use App\Repository\BoardRepository;
use App\Repository\ModerationLogRepository;
use App\Repository\SettingRepository;
use App\Security\RegistrationPolicy;
use App\Security\WriteGate;

/**
 * Owns the admin-facing settings pages and their narrowly scoped writes.
 * Each mutation validates and audits only the keys owned by its page.
 */
final class AdminSettingsService
{
    public const REGISTRATION_MODES = RegistrationPolicy::MODES;
    private const PUBLIC_HOMES = ['boards', 'discussions'];
    public const ANTI_ABUSE_MODES = ['observe', 'flag', 'hold', 'block'];

    public function __construct(
        private Database $db,
        private SettingRepository $settings,
        private ModerationLogRepository $log,
        private WriteGate $writeGate,
        private FeatureFlags $features,
        private AntiAbuseService $antiAbuse,
        private BoardRepository $boards,
        private ?BrandingRevisionService $branding = null,
    ) {
    }

    /**
     * @param array<string,mixed> $overlay
     * @return array<string,mixed>
     */
    public function generalModel(array $overlay = []): array
    {
        // Only boards a new topic could start in: hidden boards are never
        // listed, even for administrators, and archived boards take no topics.
        $boards = array_values(array_filter(
            $this->boards->allOrdered(),
            static fn (array $b): bool => (int) ($b['is_archived'] ?? 0) === 0
                && (string) ($b['visibility'] ?? 'public') !== 'hidden',
        ));
        $saved = $this->settings->defaultComposeBoardId();

        return array_replace([
            'site_name' => $this->settings->getString('site_name', 'RetroBoards'),
            'public_home' => $this->settings->publicHome(),
            'public_homes' => self::PUBLIC_HOMES,
            'registration_mode' => $this->settings->getString('registration_mode', 'open'),
            'registration_modes' => self::REGISTRATION_MODES,
            'invitations_flag_on' => $this->features->enabled('invitations'),
            'default_compose_boards' => $boards,
            'default_compose_board_id' => in_array($saved, array_map('intval', array_column($boards, 'id')), true) ? $saved : null,
            'settings_errors' => [],
            'settings_old' => [],
        ], $overlay);
    }

    /**
     * @param array<string,mixed> $overlay
     * @return array<string,mixed>
     */
    public function moderationModel(array $overlay = []): array
    {
        return array_replace([
            'antiabuse_mode' => $this->antiAbuse->mode(),
            'antiabuse_blocked_words' => (array) $this->settings->get('antiabuse_blocked_words', []),
            'antiabuse_modes' => self::ANTI_ABUSE_MODES,
            'settings_errors' => [],
            'settings_old' => [],
        ], $overlay);
    }

    public function updateSiteName(User $admin, string $name): void
    {
        $this->assertAdmin($admin);
        $name = trim($name);
        if ($name === '' || mb_strlen($name) > 80) {
            throw new ValidationException(
                ['site_name' => 'Site name must be 1–80 characters.'],
                ['site_name' => $name],
            );
        }

        $before = $this->settings->getString('site_name', '');
        $write = function () use ($admin, $name, $before): void {
            $this->settings->set('site_name', $name);
            $this->audit($admin, 'site_name', ['site_name' => $before], ['site_name' => $name]);
        };
        // The community name is part of the versioned branding document
        // (ADR 0054): this second editor records a revision too, so branding
        // history, restore and stale-editor detection see the change.
        if ($this->branding !== null) {
            $this->branding->commit($admin, 'publish', $write);
            return;
        }
        $this->db->transaction($write);
    }

    public function updatePublicHome(User $admin, mixed $home): void
    {
        $this->assertAdmin($admin);
        if (!in_array($home, self::PUBLIC_HOMES, true)) {
            throw new ValidationException(
                ['public_home' => 'Choose Boards or Discussions.'],
                ['public_home' => is_string($home) ? $home : ''],
            );
        }

        $this->db->transaction(function () use ($admin, $home): void {
            $before = $this->settings->lockForUpdate('public_home', 'boards');
            $this->settings->set('public_home', $home);
            $this->audit($admin, 'public_home', ['public_home' => $before], ['public_home' => $home]);
        });
    }

    /**
     * Save the board a new topic starts in. '' or '0' means Automatic, stored
     * as null. The value's shape is checked before any write, and the board
     * under its lock before the setting row is seeded, so a rejected save
     * leaves nothing behind.
     */
    public function updateDefaultComposeBoard(User $admin, mixed $boardId): void
    {
        $this->assertAdmin($admin);
        $invalid = static fn (): ValidationException => new ValidationException(
            ['default_compose_board_id' => 'Choose Automatic or a board that is not archived or hidden.'],
            ['default_compose_board_id' => is_string($boardId) ? $boardId : ''],
        );
        if ($boardId === '' || $boardId === '0') {
            $id = null;
        } elseif (is_string($boardId) && preg_match('/^[1-9][0-9]{0,18}$/D', $boardId) === 1) {
            $id = (int) $boardId;
        } else {
            throw $invalid();
        }

        $this->db->transaction(function () use ($admin, $id, $invalid): void {
            if ($id !== null) {
                $board = $this->boards->findForUpdate($id);
                if ($board === null
                    || (int) ($board['is_archived'] ?? 0) === 1
                    || (string) ($board['visibility'] ?? 'public') === 'hidden') {
                    throw $invalid();
                }
            }
            $before = $this->settings->lockForUpdate('default_compose_board_id', null);
            $this->settings->set('default_compose_board_id', $id);
            $this->audit(
                $admin,
                'default_compose_board_id',
                ['default_compose_board_id' => $before],
                ['default_compose_board_id' => $id],
            );
        });
    }

    /** Returns false when the restrictive save needs its explicit review step. */
    public function updateRegistration(User $admin, string $mode, bool $confirmed = false): bool
    {
        $this->assertAdmin($admin);
        if (!in_array($mode, self::REGISTRATION_MODES, true)) {
            throw new ValidationException(
                ['registration_mode' => 'Unknown registration mode.'],
                ['registration_mode' => $mode],
            );
        }

        if ($mode === 'closed' && !$confirmed) {
            return false;
        }

        $before = $this->settings->getString('registration_mode', 'open');
        $this->db->transaction(function () use ($admin, $mode, $before): void {
            $this->settings->set('registration_mode', $mode);
            $this->audit(
                $admin,
                'registration_mode',
                ['registration_mode' => $before],
                ['registration_mode' => $mode],
            );
        });
        return true;
    }

    /**
     * Returns false when block mode needs review.
     * @param array<string,mixed> $input
     */
    public function updateAntiAbuse(User $admin, array $input, bool $confirmed = false): bool
    {
        $this->assertAdmin($admin);

        $mode = is_string($input['antiabuse_mode'] ?? null) ? $input['antiabuse_mode'] : '';
        if (!in_array($mode, self::ANTI_ABUSE_MODES, true)) {
            throw new ValidationException(
                ['antiabuse_mode' => 'Unknown anti-abuse mode.'],
                $input,
            );
        }

        // Review every block-mode save: new phrases can reject content even
        // when the mode was already block. Nothing (including the audit) writes.
        if ($mode === 'block' && !$confirmed) {
            return false;
        }

        $raw = is_string($input['antiabuse_blocked_words'] ?? null)
            ? $input['antiabuse_blocked_words']
            : '';
        $words = [];
        foreach (preg_split('/[\r\n,]+/', $raw) ?: [] as $word) {
            $word = trim((string) $word);
            $length = mb_strlen($word);
            if ($length >= AntiAbuseService::MIN_BLOCKED_WORD_LENGTH && $length <= 100) {
                $words[mb_strtolower($word)] = $word;
            }
        }
        $words = array_values($words);

        $before = [
            'antiabuse_mode' => $this->antiAbuse->mode(),
            'antiabuse_blocked_words' => (array) $this->settings->get('antiabuse_blocked_words', []),
        ];
        $after = [
            'antiabuse_mode' => $mode,
            'antiabuse_blocked_words' => $words,
        ];

        $this->db->transaction(function () use ($admin, $mode, $words, $before, $after): void {
            $this->settings->set('antiabuse_mode', $mode);
            $this->settings->set('antiabuse_blocked_words', $words);
            $this->audit($admin, 'anti_abuse_settings', $before, $after);
        });
        return true;
    }

    /** @param array<string,mixed> $before @param array<string,mixed> $after */
    private function audit(User $admin, string $reason, array $before, array $after): void
    {
        $this->log->log([
            'actor_id' => $admin->id(),
            'action' => 'update_setting',
            'target_type' => 'setting',
            'target_id' => 0,
            'reason' => $reason,
            'before' => $before,
            'after' => $after,
        ]);
    }

    private function assertAdmin(User $admin): void
    {
        if (!$admin->isAdmin()) {
            throw new ForbiddenException('Administrator access required.');
        }
        $this->writeGate->assertCanWrite($admin);
    }
}
