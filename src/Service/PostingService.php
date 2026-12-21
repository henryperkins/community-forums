<?php

declare(strict_types=1);

namespace App\Service;

use App\Core\Config;
use App\Core\Database;
use App\Core\DuplicateSubmissionException;
use App\Core\EditConflictException;
use App\Core\ForbiddenException;
use App\Core\NotFoundException;
use App\Core\ValidationException;
use App\Domain\User;
use App\Hook\FirstPartyHookRegistry;
use App\Repository\AttachmentRepository;
use App\Repository\BoardMemberRepository;
use App\Repository\BoardModeratorRepository;
use App\Repository\BoardRepository;
use App\Repository\IdempotencyRepository;
use App\Repository\PostRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadRepository;
use App\Repository\UserRepository;
use App\Security\AuthorityGate;
use App\Security\BoardAuthority;
use App\Security\BoardPolicy;
use App\Security\Cap;
use App\Security\WebhookEvents;
use App\Security\WriteGate;
use App\Service\ThreadIntelligence\ThreadIntelligenceQueue;
use App\Support\ComposerDraft;
use App\Support\Markdown;
use App\Support\MentionParser;
use App\Support\Str;
use App\Support\SubmissionFingerprint;

/**
 * Create/edit/delete posts and threads. Every write runs through the account
 * write gate, sanitises Markdown to body_html, and maintains the denormalised
 * counters (board.thread_count/post_count, thread.reply_count/last_post_*,
 * users.post_count) inside one transaction so they can never drift.
 */
final class PostingService
{
    public function __construct(
        private Database $db,
        private ThreadRepository $threads,
        private PostRepository $posts,
        private BoardRepository $boards,
        private UserRepository $users,
        private Markdown $markdown,
        private WriteGate $writeGate,
        private BoardPolicy $policy,
        private Config $config,
        private ?NotificationService $notifications = null,
        private ?AntiAbuseService $antiAbuse = null,
        private ?IdempotencyRepository $idempotency = null,
        private ?AttachmentRepository $attachments = null,
        private ?ReputationLedgerService $reputation = null,
        private ?FirstPartyHookRegistry $hooks = null,
        private ?ContentReferenceService $contentReferences = null,
        private ?LinkPreviewService $linkPreviews = null,
        private ?AuthorityGate $authority = null,
        private ?ThreadIntelligenceQueue $threadIntelligence = null,
        private ?BoardAuthority $boardAuthority = null,
        private ?TagRepository $tags = null,
        private ?ThreadReadService $threadRead = null,
    ) {
    }

    private function gate(): AuthorityGate
    {
        return $this->authority ?? AuthorityGate::legacy();
    }

    /**
     * A native board selector can hide a checked box but cannot clear it. The
     * form records where it offered anonymity so the chosen board determines
     * the intended identity. Current board policy still decides permission.
     * Older callers only supplied is_anonymous and retain their existing gate.
     */
    private function postAnonymously(array $input, int $boardId, bool $allowed): bool
    {
        if (empty($input['is_anonymous'])) {
            return false;
        }
        $offered = $input['anonymous_boards'] ?? null;
        if ($offered === null) {
            return $allowed;
        }
        if (!is_string($offered) || ($offered !== 'fixed' && !in_array((string) $boardId, explode(',', $offered), true))) {
            return false;
        }
        if (!$allowed) {
            throw new ValidationException(['body' => 'Anonymous posting is no longer available here. Review your posting identity before submitting.'], $input);
        }
        return true;
    }

    /**
     * Bind any /media/{id} images the body references to this post + visibility
     * (P3-04). Only the author's own temp uploads are finalized; media in a
     * private/hidden board is marked private so delivery stays access-gated.
     */
    private function finalizeAttachments(int $ownerId, int $postId, string $body, string $boardVisibility): void
    {
        if ($this->attachments === null) {
            return;
        }
        $ids = \App\Service\AttachmentService::referencedIds($body);
        if ($ids === []) {
            return;
        }
        $visibility = $boardVisibility === 'public' ? 'public' : 'private';
        $this->attachments->finalizeForPost($ownerId, $postId, $ids, $visibility);
    }

    /**
     * @param array<string,mixed> $input board_id, title, body
     * @return array{thread_id:int, slug:string}
     */
    public function createThread(User $user, array $input): array
    {
        $this->writeGate->assertCanWrite($user);
        $boardId = (int) ($input['board_id'] ?? 0);
        $board = $this->boards->find($boardId);
        if ($board === null) {
            throw new ValidationException(['board_id' => 'Choose a board to post in.'], $input);
        }
        $this->assertBoardPostable($user, $board, Cap::THREAD_CREATE, 'PostingService::createThread');
        $title = trim((string) ($input['title'] ?? ''));
        $body = (string) ($input['body'] ?? '');
        $this->validate($title, $body, $input, requireTitle: true);
        $idemKey = $this->idempotency?->hash($input['idempotency_key'] ?? null);
        $known = $idemKey !== null && $this->idempotency->findClaim($user->id(), $idemKey) !== null;
        // A replaceable spam scorer can call out. Run it before locking any rows.
        $decision = $known ? null : $this->antiAbuse?->evaluate($user, 'thread', $body, $title);
        $result = $this->commitDiscussion(function (bool $lostRace) use ($user, $boardId, $input, $title, $body, $idemKey, $known, $decision): array {
            $board = $this->boards->findForUpdate($boardId);
            if ($board === null) {
                throw new ValidationException(['board_id' => 'Choose a board to post in.'], $input);
            }
            $previousRole = $user->role();
            $user = $this->lockedWriter($user);
            $this->assertBoardPostable($user, $board, Cap::THREAD_CREATE, 'PostingService::createThread', true);
            $tagIds = $this->topicTagIds($user, $board, $input);
            $anon = $this->postAnonymously($input, $boardId, !empty($board['allow_anonymous']));
            $fingerprint = SubmissionFingerprint::forThread($boardId, $title, $body, $tagIds, $anon);
            $claim = $idemKey === null ? null : $this->idempotency->findClaim($user->id(), $idemKey);
            if ($claim !== null || $known || $lostRace) {
                $replay = $claim === null ? null : $this->replayThreadClaim($user, $boardId, $fingerprint, $claim);
                return $replay ?? throw new ValidationException(['body' => 'This submission could not be confirmed for this topic. Review it before submitting again.'], $input);
            }
            if ($previousRole !== $user->role()) {
                throw new ValidationException(['body' => 'Your posting permissions changed. Please review your post again.'], $input);
            }
            if ($decision !== null && $decision->blocks()) {
                // Commit the rejection audit without committing a post.
                $this->antiAbuse->audit($decision, 'thread', 0, (string) $board['visibility']);
                return ['blocked' => true];
            }
            $pending = ($decision !== null && $decision->holds()) || !empty($board['require_approval']);
            $now = gmdate('Y-m-d H:i:s');
            $slug = Str::slug($title, 180);
            $threadId = $this->threads->create($boardId, $user->id(), $title, $slug, $pending);

            $postId = $this->posts->create([
                'thread_id' => $threadId,
                'user_id' => $user->id(),
                'body' => $body,
                'body_html' => $this->markdown->render($body, ['link_mentions' => true]),
                'is_op' => true,
                'is_anonymous' => $anon,
                'is_pending' => $pending,
                'ip' => $input['ip'] ?? null,
            ]);

            // Claim the idempotency key BEFORE any further side effects. Under a
            // concurrent double-submit the unique-key INSERT blocks until the
            // winner commits, then collides here — we throw to roll the whole
            // transaction back (undoing this thread) and replay the original.
            if ($idemKey !== null && !$this->idempotency->record($user->id(), $idemKey, 'thread', 'thread', $threadId, $fingerprint, rethrowLockContention: true)) {
                throw new DuplicateSubmissionException();
            }

            if ($tagIds !== []) { $this->tags->setForThread($threadId, $tagIds, $user->id()); }
            $this->finalizeAttachments($user->id(), $postId, $body, (string) ($board['visibility'] ?? 'public'));
            $this->contentReferences?->capture('post', $postId, $body);
            $this->linkPreviews?->queueFromBody('post', $postId, $body);

            // A held thread does not yet touch board counters, last-post, the
            // author's post_count, or notification fan-out — those run only when a
            // moderator releases it (PHASE_3_PLAN §8.5: media/holds become visible
            // only after approval). The author still auto-subscribes.
            if (!$pending) {
                $this->threads->updateLastPost($threadId, $postId, $user->id(), $now);
                $this->boards->onThreadCreated($boardId, $threadId, $now);
                $this->users->incrementPostCount($user->id(), 1);
                if ($this->notifications !== null) {
                    $threadCtx = ['id' => $threadId, 'board_id' => $boardId, 'board_visibility' => $board['visibility'] ?? 'public'];
                    $this->notifications->autoSubscribeAuthor($user->id(), $threadId);
                    $this->notifications->fanOutNewPost($user->id(), $threadCtx, $postId, true, $body);
                }
            } elseif ($this->notifications !== null) {
                $this->notifications->autoSubscribeAuthor($user->id(), $threadId);
            }

            // Audit + hold commit together (immutable system-actor record).
            if ($decision !== null) {
                $this->antiAbuse->audit($decision, 'thread', $threadId, (string) ($board['visibility'] ?? 'public'));
            }

            if (!$pending) {
                $this->threadIntelligence?->markStale($threadId, ThreadIntelligenceQueue::TRIGGER_POST_CREATED);
            }

            return [
                'thread_id' => $threadId,
                'slug' => $slug,
                'pending' => $pending,
                'post_id' => $postId,
                'request_fingerprint' => $fingerprint,
                'event_public' => !$pending && $board['visibility'] === 'public', 'anonymous' => $anon,
            ];
        });
        if (!empty($result['blocked'])) {
            throw new ValidationException(['body' => 'Your post couldn’t be published by the automated content filters. Please revise it and try again.'], $input);
        }
        if (!empty($result['event_public'])) {
            $this->emitTopicCreated((int) $result['thread_id'], (int) $result['post_id'], $boardId, $user->id(), $result['anonymous']);
        }
        return $result;
    }

    /**
     * @param array<string,mixed> $input body
     * @return int new post id
     */
    public function reply(User $user, int $threadId, array $input): int
    {
        return $this->replyWithResult($user, $threadId, $input)['post_id'];
    }

    /**
     * @param array<string,mixed> $input body
     * @return array{post_id:int,request_fingerprint:string,duplicate:bool}
     */
    public function replyWithResult(User $user, int $threadId, array $input): array
    {
        $this->writeGate->assertCanWrite($user);
        $thread = $this->threads->findWithBoard($threadId);
        if ($thread === null) {
            throw new NotFoundException('Thread not found.');
        }
        $this->assertReplyDestination($user, $thread, [
            'id' => $thread['board_id'], 'visibility' => $thread['board_visibility'],
            'post_min_role' => $thread['board_post_min_role'], 'is_archived' => $thread['board_is_archived'],
        ]);
        $body = (string) ($input['body'] ?? '');
        $this->validate(null, $body, $input, requireTitle: false);
        $idemKey = $this->idempotency?->hash($input['idempotency_key'] ?? null);
        $known = $idemKey !== null && $this->idempotency->findClaim($user->id(), $idemKey) !== null;
        $decision = $known ? null : $this->antiAbuse?->evaluate($user, 'reply', $body);
        $result = $this->commitDiscussion(function (bool $lostRace) use ($user, $threadId, $input, $body, $idemKey, $known, $decision): array {
            $thread = $this->threads->findForUpdate($threadId);
            $board = $thread === null ? null : $this->boards->findForUpdate((int) $thread['board_id']);
            if ($thread === null || $board === null) {
                throw new NotFoundException('Thread not found.');
            }
            $previousRole = $user->role();
            $user = $this->lockedWriter($user);
            $this->assertReplyDestination($user, $thread, $board, true);
            $anon = $this->postAnonymously($input, (int) $board['id'], !empty($board['allow_anonymous']));
            $fingerprint = SubmissionFingerprint::forReply($threadId, $body, $anon);
            $claim = $idemKey === null ? null : $this->idempotency->findClaim($user->id(), $idemKey);
            if ($claim !== null || $known || $lostRace) {
                $replay = $claim === null ? null : $this->replayReplyClaim($threadId, $fingerprint, $claim);
                return $replay ?? throw new ValidationException(['body' => 'This submission could not be confirmed for this reply. Review it before submitting again.'], $input);
            }
            if ($previousRole !== $user->role()) {
                throw new ValidationException(['body' => 'Your posting permissions changed. Please review your post again.'], $input);
            }
            if ($decision !== null && $decision->blocks()) {
                $this->antiAbuse->audit($decision, 'post', 0, (string) $board['visibility']);
                return ['blocked' => true];
            }
            $pending = !empty($thread['is_pending']) || !empty($board['require_approval']) || ($decision !== null && $decision->holds());
            $now = gmdate('Y-m-d H:i:s');
            $bodyHtml = $this->markdown->render($body, ['link_mentions' => true]);
            $postId = $this->posts->create([
                'thread_id' => $threadId,
                'user_id' => $user->id(),
                'body' => $body,
                'body_html' => $bodyHtml,
                'parent_post_id' => $this->posts->firstLiveIdInThread($threadId, Markdown::quoteSourceIds($bodyHtml)),
                'is_op' => false,
                'is_anonymous' => $anon,
                'is_pending' => $pending,
                'ip' => $input['ip'] ?? null,
            ]);

            // Claim the idempotency key before side effects (see createThread).
            if ($idemKey !== null && !$this->idempotency->record($user->id(), $idemKey, 'reply', 'post', $postId, $fingerprint, rethrowLockContention: true)) {
                throw new DuplicateSubmissionException();
            }

            $this->finalizeAttachments($user->id(), $postId, $body, (string) ($board['visibility']));
            $this->contentReferences?->capture('post', $postId, $body);
            $this->linkPreviews?->queueFromBody('post', $postId, $body);

            // A held reply defers reply-count, last-post, board activity, the
            // author's post_count, and fan-out until a moderator releases it.
            if (!$pending) {
                $this->threads->incrementReplyCount($threadId, 1);
                $this->threads->updateLastPost($threadId, $postId, $user->id(), $now);
                $this->boards->onReplyCreated((int) $board['id'], $now);
                $this->users->incrementPostCount($user->id(), 1);
                if ($this->notifications !== null) {
                    $threadCtx = [
                        'id' => $threadId,
                        'board_id' => (int) $board['id'],
                        'board_visibility' => $board['visibility'],
                    ];
                    $this->notifications->fanOutNewPost($user->id(), $threadCtx, $postId, false, $body);
                }
            }

            if ($decision !== null) {
                $this->antiAbuse->audit($decision, 'post', $postId, (string) ($board['visibility']));
            }

            if (!$pending) {
                $this->threadIntelligence?->markStale($threadId, ThreadIntelligenceQueue::TRIGGER_POST_CREATED);
            }
            return [
                'post_id' => $postId, 'request_fingerprint' => $fingerprint, 'duplicate' => false,
                'event_public' => !$pending && $board['visibility'] === 'public', 'board_id' => (int) $board['id'], 'anonymous' => $anon,
            ];
        });
        if (!empty($result['blocked'])) {
            throw new ValidationException(['body' => 'Your reply couldn’t be published by the automated content filters. Please revise it and try again.'], $input);
        }
        if (!empty($result['event_public'])) {
            $this->emitReplyCreated($result['post_id'], $threadId, $result['board_id'], $user->id(), $result['anonymous']);
        }
        return $result;
    }

    /** A lost unique-key insert rolled back. Only a new authorized read may acknowledge the winner. */
    private function commitDiscussion(callable $attempt): array
    {
        $ownsTransaction = !$this->db->pdo()->inTransaction();
        $lostRace = false;
        $lockRetries = 0;
        for (;;) {
            try {
                return $this->db->transaction(fn (): array => $attempt($lostRace));
            } catch (DuplicateSubmissionException) {
                if ($lostRace) {
                    throw new \LogicException('Duplicate submission replay attempted a write.');
                }
                $lostRace = true;
            } catch (\PDOException $e) {
                if (!$ownsTransaction || $lockRetries >= 2 || $this->db->pdo()->inTransaction()
                    || !$this->isRetryableLockError($e)) {
                    throw $e;
                }
                $lockRetries++;
            }
        }
    }

    /** Retryable MariaDB/MySQL concurrency errors: record changed (1020), lock wait (1205), deadlock (1213). */
    private function isRetryableLockError(\PDOException $e): bool
    {
        return in_array((int) ($e->errorInfo[1] ?? 0), [1020, 1205, 1213], true);
    }

    private function lockedWriter(User $previous): User
    {
        $row = $this->users->findForUpdate($previous->id());
        if ($row === null) { throw new NotFoundException('Account not found.'); }
        $user = User::fromRow($row);
        $this->writeGate->assertCanWrite($user);
        $this->authority?->invalidate();
        return $user;
    }

    private function assertBoardPostable(User $user, array $board, string $capability, string $site, bool $locked = false): void
    {
        $boardId = (int) $board['id'];
        $isMember = $this->isBoardMember($boardId, $user->id(), $locked);
        if ($locked) { $this->authority?->primeBoard($user, $board, $isMember); }
        $this->gate()->assert(
            fn (): bool => $this->policy->canPost($board, $user, $isMember),
            $user, $capability, ['board_id' => $boardId], $site, 'You cannot post in this board.',
        );
    }

    private function assertReplyDestination(User $user, array $thread, array $board, bool $locked = false): void
    {
        if (!empty($thread['is_deleted'])) { throw new NotFoundException('Thread not found.'); }
        if ($locked) { $this->lockHeldThreadAssignment($user, $thread); }
        $this->assertBoardPostable($user, $board, Cap::POST_CREATE, 'PostingService::reply', $locked);
        $this->assertThreadReadable($user, $thread, $board, $locked);
        if (!empty($thread['is_locked'])) {
            throw new ForbiddenException('This topic is locked. It is not accepting replies.');
        }
    }

    /** Lock the held topic's moderator allowance before the resolver establishes its read view. */
    private function lockHeldThreadAssignment(User $user, array $thread): void
    {
        if (!empty($thread['is_pending']) && !$user->owns((int) $thread['user_id'])) {
            (new BoardModeratorRepository($this->db))->isModerator((int) $thread['board_id'], $user->id(), true);
        }
    }

    private function topicTagIds(User $user, array $board, array $input): array
    {
        $boardId = (int) $board['id'];
        $tagIds = [];
        $requestedTags = ComposerDraft::tagIds($input['tag_ids'] ?? []);
        // A native board change can leave hidden, checked inputs in the POST.
        // The destination independently controls whether those tags may be applied.
        if ($requestedTags !== [] && $this->tags !== null && !empty($board['tags_enabled'])
            && empty($board['is_archived']) && $this->gate()->allows(
                fn (): bool => $this->policy->canPost($board, $user, $this->isBoardMember($boardId, $user->id(), true)),
                $user, Cap::THREAD_TAG, ['board_id' => $boardId], 'PostingService::createThreadTags',
            )) {
            // The fingerprint and the saved associations must use the same tag
            // rows even if an administrator disables or merges a tag concurrently.
            $tagIds = $this->tags->enabledPublicIds($requestedTags, forUpdate: true);
            $excess = count($tagIds) - 5;
            if ($excess > 0) {
                $remove = $excess === 1 ? 'one tag' : $excess . ' tags';
                throw new ValidationException(['tag_ids' => "Remove $remove to create this topic."], $input);
            }
        }

        return $tagIds;
    }

    /** @param array<string,mixed> $input body, edit_base, idempotency_key */
    public function editOwnPost(User $user, int $postId, array $input): array
    {
        $this->writeGate->assertCanWrite($user);

        $body = (string) ($input['body'] ?? '');
        $rawEditBase = is_string($input['edit_base'] ?? null) ? trim($input['edit_base']) : '';
        $idemKey = $this->idempotency?->hash($input['idempotency_key'] ?? null);
        $fingerprint = SubmissionFingerprint::isValidEditBase($rawEditBase)
            ? SubmissionFingerprint::forPostEdit($postId, $rawEditBase, $body)
            : null;

        $ownsTransaction = !$this->db->pdo()->inTransaction();
        $staleRechecked = false;
        $apply = function (array $thread, array $board, array $lockedPost, User $user, bool $afterCollision) use ($postId, $body, $rawEditBase, $idemKey, $fingerprint, $ownsTransaction, &$staleRechecked): array {
            if (!$user->owns((int) $lockedPost['user_id'])) {
                throw new ForbiddenException('You can only edit your own posts.');
            }
            if ($this->policy->isArchived($board)) {
                throw new ForbiddenException('This board is archived and is read-only.');
            }

            // Recognize an already-accepted edit before checking the edit window,
            // without gap-locking submission_idempotency on ordinary writes.
            $claim = $idemKey === null ? null : $this->idempotency->findClaim($user->id(), $idemKey);
            if ($claim !== null && $this->matchesPostEditClaim($claim, $postId, $fingerprint)) {
                return $lockedPost + ['edit_replayed' => true, 'edit_changed' => false, 'request_fingerprint' => $fingerprint];
            }
            // A locked topic, like a closed edit window, refuses the change but
            // still replays an edit accepted before it closed.
            $closed = $this->lockedTopicError($user, (int) $board['id'], !empty($thread['is_locked']))
                ?? $this->editWindowError($user, (int) $board['id'], (int) $board['edit_window_seconds'], (string) $lockedPost['created_at']);
            if ($closed !== null) {
                if ($idemKey !== null && !$staleRechecked && $ownsTransaction) {
                    $staleRechecked = true;
                    return ['edit_recheck_claim' => true];
                }
                throw new ValidationException(['body' => $closed], ['body' => $body, 'edit_base' => $rawEditBase]);
            }
            if ($claim !== null || $afterCollision) {
                throw new EditConflictException(EditConflictException::REASON_KEY_MISMATCH);
            }
            $currentBody = (string) $lockedPost['body'];
            if ($fingerprint === null) {
                throw new EditConflictException($rawEditBase === '' ? EditConflictException::REASON_MISSING_BASE : EditConflictException::REASON_INVALID_BASE);
            }

            // A recoverable field error carries the original base. Valid text
            // submitted later must still pass the predecessor comparison.
            $this->validate(null, $body, ['body' => $body, 'edit_base' => $rawEditBase], requireTitle: false);
            if (!hash_equals(SubmissionFingerprint::editBase($postId, $currentBody), $rawEditBase)) {
                // If an earlier read view hid a same-key winner that committed while
                // we waited for the thread lock, re-check once in a fresh transaction.
                if ($idemKey !== null && !$staleRechecked && $ownsTransaction) {
                    $staleRechecked = true;
                    return ['edit_recheck_claim' => true];
                }
                throw new EditConflictException(EditConflictException::REASON_STALE_BASE);
            }
            if ($idemKey !== null && !$this->idempotency->record($user->id(), $idemKey, 'post_edit', 'post', $postId, $fingerprint, rethrowLockContention: true)) {
                throw new DuplicateSubmissionException();
            }

            $changed = $body !== $currentBody;
            // Derive new @mentions, attachment binding and references from the
            // locked predecessor rather than an earlier unlocked read (C04).
            $before = MentionParser::parse($currentBody);
            $after = MentionParser::parse($body);
            $beforeLower = array_map('strtolower', $before);
            $added = array_values(array_filter(
                $after,
                static fn (string $h): bool => !in_array(strtolower($h), $beforeLower, true),
            ));

            $bodyHtml = $this->markdown->render($body, ['link_mentions' => true]);
            $parentId = $this->posts->firstLiveIdInThread((int) $thread['id'], Markdown::quoteSourceIds($bodyHtml, $postId));
            $this->posts->update($postId, $body, $bodyHtml, $user->id(), $parentId);
            $this->finalizeAttachments($user->id(), $postId, $body, (string) ($board['visibility'] ?? 'public'));
            $this->contentReferences?->capture('post', $postId, $body);
            $this->linkPreviews?->queueFromBody('post', $postId, $body);
            if ($this->notifications !== null && $added !== []) {
                $threadCtx = [
                    'id' => (int) $thread['id'],
                    'board_id' => (int) $board['id'],
                    'board_visibility' => (string) ($board['visibility'] ?? 'public'),
                ];
                $this->notifications->notifyMentions($user->id(), $threadCtx, $postId, $added);
            }
            if ($changed) {
                $this->threadIntelligence?->markStale(
                    (int) $thread['id'],
                    ThreadIntelligenceQueue::TRIGGER_POST_EDITED,
                );
            }

            return $lockedPost + [
                'edit_replayed' => false,
                'edit_changed' => $changed,
                'request_fingerprint' => $fingerprint,
            ];
        };
        $afterCollision = false;
        $lockRetries = 0;
        for (;;) {
            try {
                $result = $this->withEditablePost($user, $postId, $apply, $afterCollision);
                if (!empty($result['edit_recheck_claim'])) {
                    continue;
                }
                break;
            } catch (DuplicateSubmissionException) {
                // The losing insertion was rolled back. Recheck current access,
                // target, base and fingerprint before acknowledging a committed row.
                if ($afterCollision) {
                    throw new \LogicException('Duplicate edit replay attempted a write.');
                }
                $afterCollision = true;
            } catch (\PDOException $e) {
                if (!$ownsTransaction || $lockRetries >= 2 || $this->db->pdo()->inTransaction()
                    || !$this->isRetryableLockError($e)) {
                    throw $e;
                }
                $lockRetries++;
            }
        }

        if (!empty($result['edit_changed']) && empty($result['edit_replayed'])) {
            $updated = $this->posts->findWithContext($postId);
            if ($updated !== null) {
                $this->emitPostEdited($updated);
            }
        }

        return $result;
    }

    private function withEditablePost(User $actor, int $postId, callable $edit, bool $afterCollision): array
    {
        return $this->withReadablePost($actor, $postId, function (array $thread, array $board, array $post, User $user) use ($edit, $afterCollision): array {
            $this->writeGate->assertCanWrite($user);
            return $edit($thread, $board, $post, $user, $afterCollision) + [
                'thread_locked' => $thread['is_locked'], 'thread_deleted' => $thread['is_deleted'],
                'thread_slug' => $thread['slug'], 'board_id' => $board['id'], 'board_slug' => $board['slug'],
                'board_visibility' => $board['visibility'], 'board_is_archived' => $board['is_archived'],
                'board_link_previews_enabled' => $board['link_previews_enabled'],
            ];
        });
    }

    /** A split after the location hint requires new locks on the actual thread. */
    public function withReadablePost(User $actor, int $postId, callable $action): mixed
    {
        for ($attempt = 0; $attempt < 3; $attempt++) {
            $hint = $this->posts->find($postId);
            if ($hint === null) { break; }
            $result = $this->withReadableThread($actor, (int) $hint['thread_id'], $action, $postId);
            if ($result !== null) { return $result; }
        }
        throw new NotFoundException('Post not found.');
    }

    /** Keep current linkage, board, actor and access stable during the posting decision. */
    public function withReadableThread(User $actor, int $threadId, callable $action, ?int $postId = null): mixed
    {
        return $this->db->transaction(function () use ($actor, $postId, $threadId, $action): mixed {
            $thread = $this->threads->findForUpdate($threadId);
            $board = $thread === null ? null : $this->boards->findForUpdate((int) $thread['board_id']);
            $post = null;
            if ($postId !== null) {
                $post = $this->posts->findForUpdate($postId);
                if ($post === null || !empty($post['is_deleted'])) { throw new NotFoundException('Post not found.'); }
                if ((int) $post['thread_id'] !== $threadId) { return null; }
            }
            if ($thread === null || $board === null || !empty($thread['is_deleted'])) {
                throw new NotFoundException('Thread not found.');
            }
            $account = $this->users->findForUpdate($actor->id());
            if ($account === null) { throw new NotFoundException('Post not found.'); }
            $user = User::fromRow($account);
            $this->authority?->invalidate();
            $isMember = $this->isBoardMember((int) $board['id'], $user->id(), true);
            $this->authority?->primeBoard($user, $board, $isMember);
            $this->lockHeldThreadAssignment($user, $thread);
            $this->assertThreadReadable($user, $thread, $board, lockAccess: true);
            return $action($thread, $board, $post, $user);
        });
    }

    /**
     * @param array<string,mixed> $thread
     * @param array<string,mixed> $board
     */
    private function assertThreadReadable(User $user, array $thread, array $board, bool $lockAccess = false): void
    {
        $reader = $this->threadRead ?? new ThreadReadService(
            $this->threads, $this->policy, new BoardMemberRepository($this->db),
            $this->boardAuthority ?? new BoardAuthority($this->writeGate, new BoardModeratorRepository($this->db), $this->boards),
        );
        $reader->assertReadableRows($user, $thread, $board, $lockAccess);
    }

    /**
     * @param array{context:string,result_type:string,result_id:int,request_fingerprint:?string} $claim
     * @return array{thread_id:int,slug:string,pending:bool,duplicate:bool,request_fingerprint:string}|null
     */
    private function replayThreadClaim(User $user, int $boardId, string $fingerprint, array $claim): ?array
    {
        if ($claim['context'] !== 'thread' || $claim['result_type'] !== 'thread'
            || $claim['request_fingerprint'] === null || !hash_equals($claim['request_fingerprint'], $fingerprint)) {
            return null;
        }
        $prior = $this->threads->findWithBoard($claim['result_id']);
        if ($prior === null || (int) $prior['board_id'] !== $boardId || (int) $prior['is_deleted'] === 1) {
            return null;
        }
        try {
            $this->assertThreadReadable($user, $prior, [
                'id' => (int) $prior['board_id'],
                'visibility' => (string) ($prior['board_visibility'] ?? 'private'),
            ]);
        } catch (NotFoundException) {
            return null;
        }
        return [
            'thread_id' => (int) $prior['id'],
            'slug' => (string) $prior['slug'],
            'pending' => (int) $prior['is_pending'] === 1,
            'duplicate' => true,
            'request_fingerprint' => $fingerprint,
        ];
    }

    /**
     * @param array{context:string,result_type:string,result_id:int,request_fingerprint:?string} $claim
     * @return array{post_id:int,request_fingerprint:string,duplicate:bool}|null
     */
    private function replayReplyClaim(int $threadId, string $fingerprint, array $claim): ?array
    {
        if ($claim['context'] !== 'reply' || $claim['result_type'] !== 'post'
            || $claim['request_fingerprint'] === null || !hash_equals($claim['request_fingerprint'], $fingerprint)) {
            return null;
        }
        $prior = $this->posts->find($claim['result_id']);
        if ($prior === null || (int) $prior['thread_id'] !== $threadId || (int) $prior['is_deleted'] === 1) {
            return null;
        }
        return [
            'post_id' => (int) $prior['id'],
            'request_fingerprint' => $fingerprint,
            'duplicate' => true,
        ];
    }

    /** @param array{context:string,result_type:string,result_id:int,request_fingerprint:?string} $claim */
    private function matchesPostEditClaim(array $claim, int $postId, ?string $fingerprint): bool
    {
        return $claim['context'] === 'post_edit'
            && $claim['result_type'] === 'post'
            && $claim['result_id'] === $postId
            && $fingerprint !== null
            && $claim['request_fingerprint'] !== null
            && hash_equals($claim['request_fingerprint'], $fingerprint);
    }

    /**
     * A locked topic keeps its posts as the moderators left them (thread-view
     * audit, owner decision 2): a member who cannot moderate the board may
     * still react there, but not edit or delete. Exempts whom
     * {@see editWindowError()} exempts.
     */
    public function lockedTopicError(User $user, int $boardId, bool $topicLocked): ?string
    {
        if (!$topicLocked || $user->isModerator() || $this->boardAuthority?->canModerate($user, $boardId)) {
            return null;
        }
        return 'This topic is locked. Ask a moderator to change or remove a post.';
    }

    public function editWindowError(User $user, int $boardId, int $seconds, string $createdAt): ?string
    {
        if ($seconds <= 0 || $user->isModerator()) {
            return null;
        }
        $created = strtotime($createdAt . ' UTC');
        if ($created === false || time() - $created <= $seconds || $this->boardAuthority?->canModerate($user, $boardId)) {
            return null;
        }
        return 'The edit window for this board (' . intdiv($seconds, 60) . ' minutes) has closed.';
    }

    /**
     * Owner self-delete (no audit log — that is the moderation path). Returns
     * the post row with the result of the guarded reply delete or topic retraction.
     *
     * $confirmed is the member's explicit second step (WCAG 2.2 SC 3.3.4): the
     * post menu's Delete opens a confirmation whose submit carries it. Without
     * it nothing is deleted, so a stale one-click form or a crafted request
     * cannot remove a post. It is checked after every refusal that would stand
     * anyway, so an unconfirmed request never hides the real reason.
     *
     * @return array<string,mixed>
     */
    public function deleteOwnPost(User $user, int $postId, bool $confirmed): array
    {
        $this->writeGate->assertCanWrite($user);

        $post = $this->posts->findWithContext($postId);
        if ($post === null) {
            throw new NotFoundException('Post not found.');
        }
        if (!$user->owns((int) $post['user_id'])) {
            throw new ForbiddenException('You can only delete your own posts.');
        }
        $deleteBoard = $this->boards->find((int) $post['board_id']);
        if ($deleteBoard !== null && $this->policy->isArchived($deleteBoard)) {
            throw new ForbiddenException('This board is archived and is read-only.');
        }
        $lockError = $this->lockedTopicError($user, (int) $post['board_id'], !empty($post['thread_locked']));
        if ($lockError !== null) {
            throw new ValidationException(['post' => $lockError]);
        }
        if ((int) $post['is_deleted'] === 1) {
            if ((int) $post['is_op'] === 1) {
                throw new NotFoundException('Post not found.');
            }
            return $post + ['did_delete_reply' => false];
        }

        // Deleting the opening post retracts the whole topic instead of leaving a
        // headless, still-listed thread (the board list keys on the thread row,
        // not the OP). Allowed only while the opener is the sole participant, so
        // it can never erase another member's replies; once others have joined,
        // refuse and point them at a moderator who can remove the topic.
        if ((int) $post['is_op'] === 1
            && $this->posts->hasOtherParticipants((int) $post['thread_id'], (int) $post['user_id'])) {
            throw new ValidationException([
                'post' => 'You can’t delete the opening post once others have replied. Ask a moderator to remove the topic.',
            ]);
        }
        if (!$confirmed) {
            throw new ValidationException([
                'confirm' => 'Nothing was deleted. Choose Delete in the post’s menu, then confirm.',
            ]);
        }
        if ((int) $post['is_op'] === 1) {
            $this->purgeTopic((int) $post['thread_id'], $user->id(), ['user' => $user, 'post_id' => $postId]);
            return $post + ['topic_retracted' => true];
        }

        $deleted = false;
        for ($attempt = 0; $attempt < 3; $attempt++) {
            $hint = $attempt === 0 ? $post : $this->posts->find($postId);
            if ($hint === null || (int) $hint['is_deleted'] === 1) {
                $deleted = false;
                break;
            }
            $threadId = (int) $hint['thread_id'];
            $outcome = $this->db->transaction(function () use ($threadId, $postId, $user): ?bool {
                // Canonical mutation lock order (thread → board → post → user)
                // matches editOwnPost() and approvePendingPost() so concurrent
                // edit/delete/approval cannot invert locks and deadlock.
                $thread = $this->threads->findForUpdate($threadId);
                $board = $thread === null ? null : $this->boards->findForUpdate((int) $thread['board_id']);
                $locked = $this->posts->findForUpdate($postId);
                if ($locked === null || (int) $locked['is_deleted'] === 1) {
                    return false;
                }
                if ((int) $locked['thread_id'] !== $threadId) {
                    return null; // split/moved concurrently — retry against new thread
                }
                if ($thread === null || $board === null) {
                    return false;
                }
                if (!$user->owns((int) $locked['user_id'])) {
                    throw new ForbiddenException('You can only delete your own posts.');
                }
                if ($this->policy->isArchived($board)) {
                    throw new ForbiddenException('This board is archived and is read-only.');
                }
                // A lock that landed after the first check still holds.
                $lockError = $this->lockedTopicError($user, (int) $board['id'], !empty($thread['is_locked']));
                if ($lockError !== null) {
                    throw new ValidationException(['post' => $lockError]);
                }
                if ((int) $locked['is_op'] === 1) {
                    throw new ValidationException(['post' => 'This post now opens a topic. Reload the topic before deleting it.']);
                }
                // Only adjust counters if this call actually performed the delete
                // (guards against a concurrent/duplicate delete double-decrementing).
                if ($this->posts->softDelete($postId, $user->id()) > 0) {
                    // Held replies never entered the public counters or intelligence
                    // queue; deleting them must not reverse work that never ran. The
                    // locked row reflects any approval that committed before we locked it.
                    if ((int) $locked['is_pending'] === 0) {
                        $this->applyDeletionCounters([
                            'id' => $postId,
                            'user_id' => (int) $locked['user_id'],
                            'is_op' => (int) $locked['is_op'],
                            'thread_id' => $threadId,
                            'board_id' => (int) $board['id'],
                            'deleted_by' => $user->id(),
                        ]);
                        $this->threadIntelligence?->markStale(
                            $threadId,
                            ThreadIntelligenceQueue::TRIGGER_POST_DELETED,
                        );
                    }
                    return true;
                }
                return false;
            });
            if ($outcome !== null) {
                $deleted = $outcome;
                break;
            }
        }

        if ($deleted) {
            $deletedPost = $this->posts->findWithContext($postId);
            if ($deletedPost !== null) {
                $this->emitPostDeleted($deletedPost);
            }
        }

        return $post + ['did_delete_reply' => $deleted];
    }

    /**
     * Soft-delete an entire topic: every live post (reversing the counters and
     * reputation each one contributed) plus the thread row, then drop it from
     * the board's thread tally. Reuses the per-post deletion accounting so
     * counters stay in lockstep with {@see RepairService}. Shared by the
     * opener's topic retraction ({@see deleteOwnPost}) and the moderator
     * remove-topic path ({@see \App\Service\ModerationService::deletePost});
     * each caller owns its own audit logging.
     */
    public function purgeThread(int $threadId, int $boardId, int $actorId): void
    {
        $this->purgeTopic($threadId, $actorId);
    }

    /** @param array{user:User,post_id:int}|null $retraction The opener's request, when this is a self-delete. */
    private function purgeTopic(int $threadId, int $actorId, ?array $retraction = null): void
    {
        $this->db->transaction(function () use ($threadId, $actorId, $retraction): void {
            // Canonical mutation lock order: thread → board → posts → users.
            $thread = $this->threads->findForUpdate($threadId);
            if ($thread === null) {
                if ($retraction !== null) {
                    throw new NotFoundException('Post not found.');
                }
                return;
            }
            $currentBoardId = (int) $thread['board_id'];
            $board = $this->boards->findForUpdate($currentBoardId);

            $rows = $this->db->fetchAll(
                'SELECT id, user_id, is_op, is_pending FROM posts WHERE thread_id = ? AND is_deleted = 0 ORDER BY id ASC FOR UPDATE',
                [$threadId],
            );
            if ($retraction !== null) {
                // All of these decisions must use the current rows. A lock, move
                // or new reply committed after the form's pre-check still holds.
                $owner = $retraction['user'];
                $openingPost = null;
                foreach ($rows as $row) {
                    if ((int) $row['id'] === $retraction['post_id'] && (int) $row['is_op'] === 1) {
                        $openingPost = $row;
                        break;
                    }
                }
                if ($board === null || (int) $thread['is_deleted'] === 1 || $openingPost === null) {
                    throw new NotFoundException('Post not found.');
                }
                if (!$owner->owns((int) $openingPost['user_id']) || !$owner->owns((int) $thread['user_id'])) {
                    throw new ForbiddenException('You can only delete your own posts.');
                }
                if ($this->policy->isArchived($board)) {
                    throw new ForbiddenException('This board is archived and is read-only.');
                }
                $lockError = $this->lockedTopicError($owner, $currentBoardId, !empty($thread['is_locked']));
                if ($lockError !== null) {
                    throw new ValidationException(['post' => $lockError]);
                }
                foreach ($rows as $row) {
                    if (!$owner->owns((int) $row['user_id'])) {
                        throw new ValidationException([
                            'post' => 'You can’t delete the opening post once others have replied. Ask a moderator to remove the topic.',
                        ]);
                    }
                }
            }
            foreach ($rows as $row) {
                if ($this->posts->softDelete((int) $row['id'], $actorId) === 0) {
                    continue; // deleted concurrently — don't double-count
                }
                // Held (is_pending=1) posts never reached the denormalized counters,
                // so only reverse accounting for the posts that actually did.
                if ((int) $row['is_pending'] === 0) {
                    $this->applyDeletionCounters([
                        'id' => (int) $row['id'],
                        'user_id' => (int) $row['user_id'],
                        'is_op' => (int) $row['is_op'],
                        'thread_id' => $threadId,
                        'board_id' => $currentBoardId,
                        'deleted_by' => $actorId,
                    ]);
                }
            }
            // Decide from the locked row, not an earlier read: when another
            // retraction commits first, this one sees the topic deleted and
            // the board tally drops once. Held topics never entered it.
            $threadWasCounted = (int) $thread['is_deleted'] === 0
                && (int) $thread['is_pending'] === 0;
            $this->threads->softDelete($threadId, $actorId);
            if ($threadWasCounted) {
                $this->boards->decrementThreadCount($currentBoardId, 1);
            }
        });
    }

    /**
     * Counter maintenance after a post is soft-deleted. Public so the
     * moderation path (admin delete-any) reuses the exact same accounting.
     *
     * @param array<string,mixed> $post
     */
    public function applyDeletionCounters(array $post): void
    {
        $this->boards->decrementPostCount((int) $post['board_id'], 1);
        $this->users->incrementPostCount((int) $post['user_id'], -1);
        if ((int) $post['is_op'] === 0) {
            $this->threads->incrementReplyCount((int) $post['thread_id'], -1);
        }
        // Reputation derives from reactions received; remove this post's
        // contribution (non-self reactions) so rep recomputes downward
        // (COMMUNITY §2.1, PHASE_2_PLAN §7.3).
        $received = $this->receivedReactionEvents((int) $post['id'], (int) $post['user_id']);
        if ($received !== []) {
            if ($this->reputation !== null) {
                $reversed = 0;
                foreach ($received as $reaction) {
                    if ($this->reputation->reverse(
                        $this->reactionLogicalKey((int) $post['id'], (int) $reaction['user_id'], (string) $reaction['emoji']),
                        (int) ($post['deleted_by'] ?? 0) ?: null,
                        'post_deleted',
                    )) {
                        $reversed++;
                    }
                }
                $missing = count($received) - $reversed;
                if ($missing > 0) {
                    $this->users->incrementReputation((int) $post['user_id'], -$missing);
                }
            } else {
                $this->users->incrementReputation((int) $post['user_id'], -count($received));
            }
        }
        // If this post was the thread's accepted answer, clear it and reverse the
        // solved bonus (author != OP). RepairService::reputationSolvedBonus and
        // solvedAnswerCount both already exclude deleted accepted answers, so the
        // runtime path must match or reputation drifts on the next repair.
        $thread = $this->threads->find((int) $post['thread_id']);
        if ($thread !== null && (int) ($thread['accepted_answer_post_id'] ?? 0) === (int) $post['id']) {
            $this->threads->setAcceptedAnswer((int) $post['thread_id'], null);
            if ((int) $post['user_id'] !== (int) $thread['user_id']) {
                if ($this->reputation !== null) {
                    $this->reputation->reverseAcceptedAnswer(
                        (int) $post['thread_id'],
                        (int) $post['id'],
                        (int) ($post['deleted_by'] ?? 0) ?: null,
                        'accepted_answer_deleted',
                    );
                } else {
                    $this->users->incrementReputation((int) $post['user_id'], -(int) $this->config->get('community.solved_bonus', 5));
                }
            }
        }
        $this->threads->recomputeLastPost((int) $post['thread_id']);
        $this->boards->recomputeLastPost((int) $post['board_id']);
    }

    /**
     * Inverse of applyDeletionCounters for a restored post (moderation restore,
     * P2-08). Re-adds counters and the post's reputation contribution.
     *
     * @param array<string,mixed> $post
     */
    public function applyRestorationCounters(array $post): void
    {
        $this->boards->incrementPostCount((int) $post['board_id'], 1);
        $this->users->incrementPostCount((int) $post['user_id'], 1);
        if ((int) $post['is_op'] === 0) {
            $this->threads->incrementReplyCount((int) $post['thread_id'], 1);
        }
        $received = $this->receivedReactionEvents((int) $post['id'], (int) $post['user_id']);
        if ($received !== []) {
            if ($this->reputation !== null) {
                foreach ($received as $reaction) {
                    $this->reputation->apply(
                        (int) $post['user_id'],
                        (int) $post['board_id'],
                        'reaction',
                        (int) $post['id'],
                        $this->reactionLogicalKey((int) $post['id'], (int) $reaction['user_id'], (string) $reaction['emoji']),
                        1,
                        (string) $reaction['created_at'],
                    );
                }
            } else {
                $this->users->incrementReputation((int) $post['user_id'], count($received));
            }
        }
        $this->threads->recomputeLastPost((int) $post['thread_id']);
        $this->boards->recomputeLastPost((int) $post['board_id']);
    }

    /**
     * Release a held thread (P3-05): clear is_pending on the thread + its OP, then
     * run the counter/notification work that was deferred at submit time. Returns
     * false if it is not a live pending thread (idempotent against double-approve).
     */
    public function approvePendingThread(int $threadId): bool
    {
        $approved = $this->db->transaction(function () use ($threadId): bool {
            // Check the locked row: a retraction that commits after an unlocked
            // read must not be approved into the board's tallies.
            $thread = $this->threads->findForUpdate($threadId);
            if ($thread === null || (int) $thread['is_pending'] !== 1 || (int) $thread['is_deleted'] === 1) {
                return false;
            }
            $op = $this->db->fetch('SELECT * FROM posts WHERE thread_id = ? AND is_op = 1 LIMIT 1', [$threadId]);
            if ($op === null) {
                return false;
            }
            $board = $this->boards->find((int) $thread['board_id']);
            $now = gmdate('Y-m-d H:i:s');

            $this->threads->setPending($threadId, false);
            $this->posts->setPending((int) $op['id'], false);
            $this->linkPreviews?->queueFromBody('post', (int) $op['id'], (string) $op['body']);
            $this->threads->updateLastPost($threadId, (int) $op['id'], (int) $thread['user_id'], $now);
            $this->boards->onThreadCreated((int) $thread['board_id'], $threadId, $now);
            $this->users->incrementPostCount((int) $thread['user_id'], 1);

            if ($this->notifications !== null) {
                $threadCtx = ['id' => $threadId, 'board_id' => (int) $thread['board_id'], 'board_visibility' => $board['visibility'] ?? 'public'];
                $this->notifications->fanOutNewPost((int) $thread['user_id'], $threadCtx, (int) $op['id'], true, (string) $op['body']);
            }
            $this->threadIntelligence?->markStale($threadId, ThreadIntelligenceQueue::TRIGGER_POST_APPROVED);
            return true;
        });
        if ($approved) {
            $thread = $this->threads->findWithBoard($threadId);
            $op = $this->db->fetch('SELECT id, is_anonymous FROM posts WHERE thread_id = ? AND is_op = 1 LIMIT 1', [$threadId]);
            if ($thread !== null && $op !== null && (string) ($thread['board_visibility'] ?? 'public') === 'public') {
                $this->emitTopicCreated($threadId, (int) $op['id'], (int) $thread['board_id'], (int) $thread['user_id'], (int) ($op['is_anonymous'] ?? 0) === 1);
            }
        }
        return $approved;
    }

    /**
     * Release a held reply (P3-05): clear is_pending and run the deferred
     * reply-count, last-post, board activity, post_count, and fan-out work.
     */
    public function approvePendingPost(int $postId): bool
    {
        $approved = $this->db->transaction(function () use ($postId): bool {
            $hint = $this->posts->find($postId);
            $thread = $hint === null ? null : $this->threads->findForUpdate((int) $hint['thread_id']);
            // A held parent has no public replies, counters or notification fan-out.
            if ($thread === null || !empty($thread['is_deleted']) || !empty($thread['is_pending'])) { return false; }
            $threadId = (int) $thread['id'];
            $board = $this->boards->findForUpdate((int) $thread['board_id']);
            $post = $this->posts->findForUpdate($postId);
            if ($board === null || $post === null || (int) $post['thread_id'] !== $threadId
                || empty($post['is_pending']) || !empty($post['is_op']) || !empty($post['is_deleted'])) {
                return false;
            }
            $now = gmdate('Y-m-d H:i:s');

            $this->posts->setPending($postId, false);
            $this->linkPreviews?->queueFromBody('post', $postId, (string) $post['body']);
            $this->threads->incrementReplyCount($threadId, 1);
            $this->threads->updateLastPost($threadId, $postId, (int) $post['user_id'], $now);
            $this->boards->onReplyCreated((int) $board['id'], $now);
            $this->users->incrementPostCount((int) $post['user_id'], 1);

            if ($this->notifications !== null) {
                $threadCtx = ['id' => $threadId, 'board_id' => (int) $board['id'], 'board_visibility' => $board['visibility']];
                $this->notifications->fanOutNewPost((int) $post['user_id'], $threadCtx, $postId, false, (string) $post['body']);
            }
            $this->threadIntelligence?->markStale($threadId, ThreadIntelligenceQueue::TRIGGER_POST_APPROVED);
            return true;
        });
        if ($approved) {
            $post = $this->posts->findWithContext($postId);
            if ($post !== null && (string) ($post['board_visibility'] ?? 'public') === 'public') {
                $this->emitReplyCreated($postId, (int) $post['thread_id'], (int) $post['board_id'], (int) $post['user_id'], (int) ($post['is_anonymous'] ?? 0) === 1);
            }
        }
        return $approved;
    }

    /** Reject a held thread: soft-delete it + its OP and any held replies (no counters were applied). */
    public function rejectPendingThread(int $threadId, int $byUserId): bool
    {
        return $this->db->transaction(function () use ($threadId, $byUserId): bool {
            $thread = $this->threads->findForUpdate($threadId);
            if ($thread === null || (int) $thread['is_pending'] !== 1 || (int) $thread['is_deleted'] === 1) {
                return false;
            }
            $this->threads->softDelete($threadId, $byUserId);
            $posts = $this->db->fetchAll(
                'SELECT id FROM posts WHERE thread_id = ? AND is_deleted = 0 ORDER BY id ASC FOR UPDATE',
                [$threadId],
            );
            foreach ($posts as $row) {
                $this->posts->softDelete((int) $row['id'], $byUserId);
            }
            return true;
        });
    }

    /** Reject a held reply: soft-delete it (no counters were applied). */
    public function rejectPendingPost(int $postId, int $byUserId): bool
    {
        return $this->db->transaction(function () use ($postId, $byUserId): bool {
            $post = $this->posts->find($postId);
            if ($post === null || (int) $post['is_pending'] !== 1 || (int) $post['is_deleted'] === 1) {
                return false;
            }
            $this->posts->softDelete($postId, $byUserId);
            return true;
        });
    }

    /** Private-board membership (board_members) — gates posting in private boards. */
    private function isBoardMember(int $boardId, int $userId, bool $locked = false): bool
    {
        return $this->db->fetchValue(
            'SELECT 1 FROM board_members WHERE board_id = ? AND user_id = ? LIMIT 1' . ($locked ? ' FOR UPDATE' : ''),
            [$boardId, $userId],
        ) !== false;
    }

    private function emitTopicCreated(int $threadId, int $postId, int $boardId, int $authorId, bool $isAnonymous = false): void
    {
        $this->hooks?->emit('topic.created', WebhookEvents::maskAnonymousAuthor([
            'thread_id' => $threadId,
            'post_id' => $postId,
            'board_id' => $boardId,
            'author_id' => $authorId,
        ], $isAnonymous, ['author_id']), 'thread:' . $threadId . ':created');
    }

    private function emitReplyCreated(int $postId, int $threadId, int $boardId, int $authorId, bool $isAnonymous = false): void
    {
        $this->hooks?->emit('reply.created', WebhookEvents::maskAnonymousAuthor([
            'post_id' => $postId,
            'thread_id' => $threadId,
            'board_id' => $boardId,
            'author_id' => $authorId,
        ], $isAnonymous, ['author_id']), 'post:' . $postId . ':created');
    }

    /** @param array<string,mixed> $post */
    private function emitPostEdited(array $post): void
    {
        if (!$this->isPublicBoardPost($post) || (int) ($post['is_deleted'] ?? 0) === 1) {
            return;
        }
        $editedAt = (string) ($post['edited_at'] ?? '');
        if ($editedAt === '') {
            return;
        }
        $hash = substr(hash('sha256', (string) ($post['body'] ?? '')), 0, 12);
        $postId = (int) $post['id'];
        $this->hooks?->emit('post.edited', WebhookEvents::maskAnonymousAuthor([
            'post_id' => $postId,
            'thread_id' => (int) $post['thread_id'],
            'board_id' => (int) $post['board_id'],
            'author_id' => (int) $post['user_id'],
            'edited_by_id' => (int) ($post['edited_by'] ?? 0),
            'is_op' => (int) ($post['is_op'] ?? 0) === 1,
        ], (int) ($post['is_anonymous'] ?? 0) === 1, ['author_id'], ['edited_by_id']), 'post:' . $postId . ':edited:' . $editedAt . ':' . $hash);
    }

    /** @param array<string,mixed> $post */
    private function emitPostDeleted(array $post): void
    {
        if (!$this->isPublicBoardPost($post)) {
            return;
        }
        $deletedAt = (string) ($post['deleted_at'] ?? '');
        if ($deletedAt === '') {
            return;
        }
        $postId = (int) $post['id'];
        $this->hooks?->emit('post.deleted', WebhookEvents::maskAnonymousAuthor([
            'post_id' => $postId,
            'thread_id' => (int) $post['thread_id'],
            'board_id' => (int) $post['board_id'],
            'author_id' => (int) $post['user_id'],
            'deleted_by_id' => (int) ($post['deleted_by'] ?? 0),
            'is_op' => (int) ($post['is_op'] ?? 0) === 1,
        ], (int) ($post['is_anonymous'] ?? 0) === 1, ['author_id'], ['deleted_by_id']), 'post:' . $postId . ':deleted:' . $deletedAt);
    }

    /** @param array<string,mixed> $post */
    private function isPublicBoardPost(array $post): bool
    {
        return (string) ($post['board_visibility'] ?? 'public') === 'public'
            && (int) ($post['is_pending'] ?? 0) === 0;
    }

    /** @return array<int,array{user_id:int,emoji:string,created_at:string}> reactions contributing reputation */
    private function receivedReactionEvents(int $postId, int $authorId): array
    {
        return $this->db->fetchAll(
            'SELECT user_id, emoji, created_at FROM reactions WHERE post_id = ? AND user_id <> ?',
            [$postId, $authorId],
        );
    }

    private function reactionLogicalKey(int $postId, int $reactorId, string $emoji): string
    {
        return 'reaction:' . $postId . ':' . $reactorId . ':' . sha1($emoji);
    }

    /**
     * @param array<string,mixed> $input
     * @throws ValidationException
     */
    private function validate(?string $title, string $body, array $input, bool $requireTitle): void
    {
        $errors = [];

        if ($requireTitle) {
            $title ??= '';
            $titleMax = max(3, (int) $this->config->get('limits.thread_title_max', 160));
            if (mb_strlen($title) < 3) {
                $errors['title'] = 'Give the topic a title before you open it.';
            } elseif (mb_strlen($title) > $titleMax) {
                $errors['title'] = 'Title is too long (max ' . $titleMax . ').';
            }
        }

        $trimmed = trim($body);
        if ($trimmed === '') {
            $errors['body'] = 'Write something before posting.';
        } elseif (mb_strlen($body) > (int) $this->config->get('limits.post_body_max', 20000)) {
            $errors['body'] = 'Your post is too long.';
        } elseif (\App\Support\PendingUploadGuard::containsPendingImage($body)) {
            $errors['body'] = \App\Support\PendingUploadGuard::MESSAGE;
        }

        // Enforce the per-post image ceiling (uploads.per_post_max) before any
        // write, so an over-cap post is rejected and never partially created.
        $maxImages = (int) $this->config->get('uploads.per_post_max', 10);
        if ($maxImages > 0 && count(\App\Service\AttachmentService::referencedIds($body)) > $maxImages) {
            $errors['body'] = "You can attach at most {$maxImages} images to a post.";
        }

        if ($errors !== []) {
            throw new ValidationException($errors, $input);
        }
    }
}
