<?php

declare(strict_types=1);

namespace App\Service;

use App\Core\Database;
use App\Core\ForbiddenException;
use App\Core\NotFoundException;
use App\Core\ValidationException;
use App\Domain\User;
use App\Repository\BoardMemberRepository;
use App\Repository\BoardRepository;
use App\Repository\ModerationLogRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadRepository;
use App\Security\AuthorityGate;
use App\Security\BoardAuthority;
use App\Security\BoardPolicy;
use App\Security\Cap;
use App\Security\WriteGate;

/**
 * Admin tag-merge orchestration (PR #44 spec §4): the impact preview counts
 * the exact association set mergeInto() moves — every thread_tags row,
 * including hidden, held, and deleted threads — so the admin is never told
 * "1 thread" while 4 move.
 *
 * Also decides who may change a topic's tags (Release B, spec B3): one method
 * for the Edit tags control and for the save, with two arms.
 */
final class TagService
{
    public function __construct(
        private Database $db,
        private TagRepository $tags,
        private ModerationLogRepository $log,
        private WriteGate $writeGate,
        private ThreadRepository $threads,
        private BoardRepository $boards,
        private BoardMemberRepository $members,
        private BoardPolicy $policy,
        private ThreadReadService $reads,
        private BoardAuthority $authority,
        private AuthorityGate $gate,
    ) {
    }

    /**
     * Whether $actor may change this topic's tags. $thread is a findWithBoard()
     * row. Nobody may on a board that takes no tags or is archived, or without
     * write rights; then the topic's author may through Cap::THREAD_TAG (posting
     * rights on the board), and the board's moderators and administrators
     * through Cap::THREAD_MANAGE_WORKFLOW. Both arms go through the gate, so the
     * legacy and resolver decisions agree for every actor.
     *
     * @param array<string,mixed> $thread
     */
    public function canEditThreadTags(User $actor, array $thread, bool $isMember): bool
    {
        if ((int) ($thread['board_tags_enabled'] ?? 1) !== 1
            || (int) ($thread['board_is_archived'] ?? 0) === 1
            || !$this->writeGate->canWrite($actor)) {
            return false;
        }
        $boardId = (int) $thread['board_id'];
        if ($actor->owns((int) $thread['user_id'])
            && $this->gate->allows(
                fn (): bool => $this->policy->canPost(
                    [
                        'visibility' => $thread['board_visibility'] ?? 'public',
                        'post_min_role' => $thread['board_post_min_role'] ?? 'user',
                        'is_archived' => $thread['board_is_archived'] ?? 0,
                    ],
                    $actor,
                    $isMember,
                ),
                $actor,
                Cap::THREAD_TAG,
                ['board_id' => $boardId],
                'TagService::canEditThreadTags',
            )) {
            return true;
        }
        return $this->authority->canModerate($actor, $boardId, Cap::THREAD_MANAGE_WORKFLOW);
    }

    /**
     * Replace a topic's tags. One transaction locks the thread, the board, the
     * membership row, the tags and then the topic's tag rows, in that order, so
     * concurrent saves, moves, archives and merges serialize and the audit's
     * before and after stay true. A 404 always comes before any 403.
     *
     * @param list<string> $requestedIds ComposerDraft::tagIds() output
     */
    public function updateThreadTags(User $user, int $threadId, array $requestedIds): void
    {
        $this->db->transaction(function () use ($user, $threadId, $requestedIds): void {
            $thread = $this->threads->findForUpdate($threadId);
            if ($thread === null) {
                throw new NotFoundException('Thread not found.');
            }
            $board = $this->boards->findForUpdate((int) $thread['board_id']);
            if ($board === null) {
                throw new NotFoundException('Thread not found.');
            }
            $boardId = (int) $board['id'];
            // Decide from the locked rows, as PostingService does for locked writes.
            $this->gate->invalidate();
            $isMember = $this->members->isMember($boardId, $user->id(), true);
            $this->gate->primeBoard($user, $board, $isMember);
            $this->reads->assertReadableRows($user, $thread, $board, lockAccess: true);

            if ((int) ($board['tags_enabled'] ?? 1) !== 1) {
                throw new ForbiddenException('Tags are disabled for this board.');
            }
            $this->writeGate->assertCanWrite($user);
            if ((int) ($board['is_archived'] ?? 0) === 1) {
                throw new ForbiddenException('This board is archived and is read-only.');
            }
            $row = array_replace($thread, [
                'board_tags_enabled' => $board['tags_enabled'] ?? 1,
                'board_is_archived' => $board['is_archived'] ?? 0,
                'board_visibility' => $board['visibility'] ?? 'public',
                'board_post_min_role' => $board['post_min_role'] ?? 'user',
            ]);
            if (!$this->canEditThreadTags($user, $row, $isMember)) {
                throw new ForbiddenException('Only the topic author or a moderator can edit tags on this topic.');
            }

            $resolved = $this->tags->enabledPublicIds($requestedIds, forUpdate: true);
            if (count($resolved) > 5) {
                $excess = count($resolved) - 5;
                $remove = $excess === 1 ? 'one tag' : "{$excess} tags";
                throw new ValidationException(['tag_ids' => "Remove $remove to save tags."], ['tag_ids' => $requestedIds]);
            }
            // Emulated prepares return strings; compare integer lists.
            $before = array_map('intval', array_column($this->db->fetchAll(
                'SELECT tag_id FROM thread_tags WHERE thread_id = ? ORDER BY tag_id FOR UPDATE',
                [$threadId],
            ), 'tag_id'));
            $this->tags->setForThread($threadId, $resolved, $user->id());
            if (!$user->owns((int) $thread['user_id']) && $before !== $resolved) {
                $this->log->log([
                    'actor_id' => $user->id(),
                    'action' => 'update_thread_tags',
                    'target_type' => 'thread',
                    'target_id' => $threadId,
                    'before' => ['tag_ids' => $before],
                    'after' => ['tag_ids' => $resolved],
                ]);
            }
        });
    }

    public function addAlias(User $actor, int $tagId, string $slug): void
    {
        $this->writeGate->assertCanWrite($actor);
        if (!preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/D', $slug) || strlen($slug) > 64) {
            throw new ValidationException(['alias_slug' => 'Use 1–64 lowercase letters, numbers and single hyphens.']);
        }
        $this->db->transaction(function () use ($tagId, $slug): void {
            $tag = $this->lockAliasDestination($tagId);
            if (!(int) $tag['is_enabled']) {
                throw new ValidationException(['alias_slug' => 'Choose an enabled destination tag.']);
            }
            $this->tags->insertAlias($tagId, $slug);
        });
    }

    public function removeAlias(User $actor, int $tagId, string $slug): void
    {
        $this->writeGate->assertCanWrite($actor);
        $this->db->transaction(function () use ($tagId, $slug): void {
            $this->lockAliasDestination($tagId);
            if ($this->tags->deleteAlias($tagId, $slug)) {
                // Older merges may route independent aliases through this retired spelling.
                $this->tags->retargetAliasesOfRetiredSlug($tagId, $slug);
            }
        });
    }

    private function lockAliasDestination(int $tagId): array
    {
        $this->tags->lockSlugNamespace();
        return $this->tags->findForUpdate($tagId) ?? throw new NotFoundException('Tag not found.');
    }

    /**
     * @return array{source:array<string,mixed>, target:array<string,mixed>, associations:int}
     */
    public function mergeImpact(int $sourceId, int $targetId): array
    {
        $source = $this->tags->find($sourceId);
        if ($source === null) {
            throw new NotFoundException('Tag not found.');
        }
        $target = $targetId > 0 && $targetId !== $sourceId ? $this->tags->find($targetId) : null;
        if ($target === null || (int) ($target['is_enabled'] ?? 0) !== 1) {
            throw new ValidationException(['target_id' => 'Choose a different target tag to merge into.']);
        }

        return [
            'source' => $source,
            'target' => $target,
            'associations' => $this->tags->countAssociationsForTag($sourceId),
        ];
    }

    /** @return array{source:array<string,mixed>,target:array<string,mixed>,association_count:int} */
    public function mergeConfirmation(int $sourceId, int $targetId): array
    {
        $impact = $this->mergeImpact($sourceId, $targetId);
        return [
            'source' => $impact['source'],
            'target' => $impact['target'],
            'association_count' => $impact['associations'],
        ];
    }

    /** Validate and mutate against the same locked tag rows. */
    public function merge(int $sourceId, int $targetId, int $actorId): void
    {
        $this->db->transaction(function () use ($sourceId, $targetId, $actorId): void {
            $this->tags->lockSlugNamespace();
            $tagIds = array_values(array_unique([$sourceId, $targetId]));
            sort($tagIds, SORT_NUMERIC);
            $locked = [];
            foreach ($tagIds as $tagId) {
                $locked[$tagId] = $this->tags->findForUpdate($tagId);
            }

            $source = $locked[$sourceId] ?? null;
            if ($source === null) {
                throw new NotFoundException('Tag not found.');
            }
            $target = $targetId > 0 && $targetId !== $sourceId ? ($locked[$targetId] ?? null) : null;
            if ($target === null || (int) ($target['is_enabled'] ?? 0) !== 1) {
                throw new ValidationException(['target_id' => 'Choose a different target tag to merge into.']);
            }

            if (!(int) $source['is_enabled']) {
                throw new ValidationException(['target_id' => 'The source tag is no longer enabled.']);
            }
            $count = $this->tags->countAssociationsForTag($sourceId);
            $this->tags->mergeLocked($sourceId, $targetId, (string) $source['slug']);
            $this->log->log([
                'actor_id' => $actorId, 'action' => 'tag.merge', 'target_type' => 'setting', 'target_id' => 0,
                'reason' => 'Merged ' . $source['slug'] . ' into ' . $target['slug'] . '.',
                'before' => ['source_id' => $sourceId, 'source_slug' => $source['slug'], 'associations' => $count],
                'after' => ['target_id' => $targetId, 'target_slug' => $target['slug']],
            ]);
        });
    }
}
