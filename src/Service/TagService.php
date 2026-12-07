<?php

declare(strict_types=1);

namespace App\Service;

use App\Core\Database;
use App\Core\NotFoundException;
use App\Core\ValidationException;
use App\Domain\User;
use App\Security\WriteGate;
use App\Repository\TagRepository;
use App\Repository\ModerationLogRepository;

/**
 * Admin tag-merge orchestration (PR #44 spec §4): the impact preview counts
 * the exact association set mergeInto() moves — every thread_tags row,
 * including hidden, held, and deleted threads — so the admin is never told
 * "1 thread" while 4 move.
 */
final class TagService
{
    public function __construct(
        private Database $db,
        private TagRepository $tags,
        private ModerationLogRepository $log,
        private WriteGate $writeGate,
    ) {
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
