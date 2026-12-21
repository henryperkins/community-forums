<?php

declare(strict_types=1);

namespace App\Service;

use App\Core\Database;
use App\Core\ForbiddenException;
use App\Core\NotFoundException;
use App\Core\ValidationException;
use App\Domain\User;
use App\Repository\BoardMemberRepository;
use App\Repository\PostRepository;
use App\Repository\ReactionRepository;
use App\Repository\UserRepository;
use App\Security\BoardPolicy;
use App\Security\WriteGate;

/**
 * Reaction toggling with transactional reputation accounting (P2-02).
 *
 * Invariants (PHASE_2_PLAN §2, §7.3):
 *  - one reaction per (user, post, emoji); toggling removes it (idempotent).
 *  - a received reaction is +1 reputation to the post author; self-reactions
 *    contribute zero.
 *  - the reaction row and the reputation counter commit or roll back together.
 */
final class ReactionService
{
    /** Fixed, expressive reaction set (COMMUNITY §3). Stored values stay these glyphs. */
    public const ALLOWED = ['👍', '❤️', '😂', '🎉', '🔥', '💯', '😮', '😢', '👀'];

    /**
     * Visible names for the shipped set: plain words, so the tray is not a row
     * of unlabeled emoji. Fire, Agree and Insightful replaced the retired
     * Imladris words Kindled, Seconded and Illuminating (owner decision 6,
     * ADR 0074); names are only rendered, so stored reactions are unchanged.
     * Custom shortcodes label themselves.
     *
     * @var array<string,string>
     */
    public const LABELS = [
        '👍' => 'Commend',
        '❤️' => 'Heart',
        '😂' => 'Laugh',
        '🎉' => 'Celebrate',
        '🔥' => 'Fire',
        '💯' => 'Agree',
        '😮' => 'Surprise',
        '😢' => 'Sorrow',
        '👀' => 'Insightful',
    ];

    public static function label(string $emoji): string
    {
        if (isset(self::LABELS[$emoji])) {
            return self::LABELS[$emoji];
        }
        if (preg_match('/^:([a-z0-9_+-]{2,40}):$/i', $emoji, $match) === 1) {
            return ucfirst(str_replace(['_', '+', '-'], ' ', $match[1]));
        }

        return $emoji;
    }

    public function __construct(
        private Database $db,
        private ReactionRepository $reactions,
        private PostRepository $posts,
        private UserRepository $users,
        private BoardPolicy $policy,
        private WriteGate $writeGate,
        private ThreadReadService $threadRead,
        private BoardMemberRepository $members,
        private ?NotificationService $notifications = null,
        private ?ReputationLedgerService $reputation = null,
        private ?CustomEmojiService $customEmoji = null,
    ) {
    }

    public function isAllowed(string $emoji): bool
    {
        if (in_array($emoji, self::ALLOWED, true)) {
            return true;
        }
        return $this->customEmoji !== null
            && preg_match('/^:[a-z0-9_+-]{2,40}:$/', $emoji) === 1
            && $this->customEmoji->isReactionAllowed($emoji);
    }

    /**
     * The reactions a reader may add: the fixed set, then the operator's custom
     * emoji that allow reactions, when custom emoji are on.
     *
     * @param array<int,array<string,int>> $counts Existing counts by post for the thread's chips.
     * @return array{allowed:list<string>, images:array<string,string>}
     */
    public function palette(array $counts = []): array
    {
        $existing = [];
        foreach ($counts as $postCounts) {
            foreach ($postCounts as $emoji => $_) {
                if (str_starts_with($emoji, ':')) {
                    $existing[$emoji] = trim($emoji, ':');
                }
            }
        }
        $images = $this->customEmoji?->reactionImages(array_values($existing)) ?? [];
        $picker = array_slice(array_keys($images), 0, CustomEmojiService::REACTION_PICKER_LIMIT);
        return ['allowed' => array_merge(self::ALLOWED, $picker), 'images' => $images];
    }

    /**
     * Whether $user may react to $postId, without reacting: the write gate, a
     * live post, the read gate and an open board. The toggle and the reaction
     * page (thread-view audit U17) share it. A post the reader cannot see is
     * refused as "Post not found." like a missing one: the read gate's own
     * "Thread not found." would say the post exists and in which topic (the
     * rule Mark unread follows, ADR 0075).
     *
     * @return array<string,mixed> the post, with its topic and board context
     */
    public function assertCanReact(User $user, int $postId): array
    {
        $this->writeGate->assertCanWrite($user);

        $post = $this->posts->findWithContext($postId);
        if ($post === null || (int) $post['is_deleted'] === 1 || (int) ($post['is_pending'] ?? 0) === 1) {
            throw new NotFoundException('Post not found.');
        }
        try {
            $this->threadRead->loadForUser($user, (int) $post['thread_id']);
        } catch (NotFoundException) {
            throw new NotFoundException('Post not found.');
        }
        // Reactions stay member-only on private boards (the read gate also
        // admits assigned moderators); the gate's memoized lookup answers it.
        $isMember = $this->members->isMember((int) $post['board_id'], $user->id());
        if (!$this->policy->canRead(['visibility' => $post['board_visibility']], $user, $isMember)) {
            throw new NotFoundException('Post not found.');
        }
        // Archived boards are frozen for everyone: reacting mutates reactions +
        // reputation, so it is closed until the board is unarchived.
        if ($this->policy->isArchived(['is_archived' => $post['board_is_archived'] ?? 0])) {
            throw new ForbiddenException('This board is archived and is read-only.');
        }
        return $post;
    }

    /**
     * Toggle the user's $emoji reaction on $postId.
     *
     * The enhanced response's counts and reactor names are a separate
     * summary() read, so a native POST that redirects never pays for them.
     *
     * @return array{state:string, post:array<string,mixed>, notify_author:bool}
     */
    public function toggle(User $user, int $postId, string $emoji): array
    {
        $this->writeGate->assertCanWrite($user);

        if (!$this->isAllowed($emoji)) {
            throw new ValidationException(['emoji' => 'That reaction is not available.']);
        }

        $post = $this->assertCanReact($user, $postId);

        $authorId = (int) $post['user_id'];
        $isSelf = $user->id() === $authorId;

        $state = $this->db->transaction(function () use ($user, $post, $postId, $emoji, $authorId, $isSelf): string {
            $state = $this->reactions->toggle($postId, $user->id(), $emoji);
            if (!$isSelf) {
                // Self-reactions never affect reputation (COMMUNITY §2.1).
                $key = 'reaction:' . $postId . ':' . $user->id() . ':' . sha1($emoji);
                if ($this->reputation !== null) {
                    if ($state === 'added') {
                        $this->reputation->apply($authorId, (int) $post['board_id'], 'reaction', $postId, $key, 1);
                    } else {
                        $this->reputation->reverse($key, $user->id(), 'reaction_removed');
                    }
                } else {
                    $this->users->incrementReputation($authorId, $state === 'added' ? 1 : -1);
                }
                // Notify the author once per (recipient, actor, post) on add.
                if ($state === 'added' && $this->notifications !== null) {
                    $this->notifications->notifyReaction($user->id(), $post);
                }
            }
            return $state;
        });

        return [
            'state' => $state,
            'post' => $post,
            // A new reaction from someone other than the author triggers a
            // 'reaction' notification (wired in M2 / P2-03).
            'notify_author' => $state === 'added' && !$isSelf,
        ];
    }

    /**
     * Counts and the viewer's reactor names for the enhanced response. Call
     * only after toggle() has authorized the viewer's read of $postId.
     *
     * @return array{counts:array<string,int>, reactors:list<string>}
     */
    public function summary(User $viewer, int $postId, string $emoji): array
    {
        return [
            'counts' => $this->reactions->countsForPost($postId),
            'reactors' => $this->reactions->reactorsForPosts($viewer->id(), [$postId])[$postId][$emoji] ?? [],
        ];
    }
}
