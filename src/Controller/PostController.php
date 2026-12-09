<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\EditConflictException;
use App\Core\FeatureFlags;
use App\Core\ForbiddenException;
use App\Core\NotFoundException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Domain\User;
use App\Repository\BoardMemberRepository;
use App\Repository\BoardRepository;
use App\Repository\IdempotencyRepository;
use App\Repository\PostRepository;
use App\Repository\ServerDraftRepository;
use App\Repository\ThreadRepository;
use App\Repository\UserRepository;
use App\Security\AuthorityGate;
use App\Security\BoardPolicy;
use App\Security\Cap;
use App\Security\WriteGate;
use App\Service\BadgeService;
use App\Service\ModerationService;
use App\Service\PostingService;
use App\Service\PreferenceService;
use App\Service\ThreadReadService;
use App\Support\ComposerDraft;
use App\Support\SubmissionFingerprint;
use App\Support\TagFilter;

/**
 * Thread/post writes: create thread, reply, edit own, soft-delete (owner self
 * or admin-any). All go through PostingService/ModerationService which enforce
 * the write gate, sanitisation, and transactional counters. PRG on success.
 */
final class PostController extends Controller
{
    public function compose(Request $request): Response
    {
        if ($this->currentUser() === null) {
            $query = [];
            foreach (['board', 'origin', 'tag', 'tags', 'return'] as $key) {
                $value = $request->query($key);
                if (is_string($value) && $value !== '') {
                    $query[$key] = $key === 'return' ? self::localPath($value, '/') : $value;
                }
            }
            if ($query !== []) {
                return $this->redirect('/login?next=' . rawurlencode(TagFilter::url('/compose', $query)));
            }
        }
        $user = $this->requireUser();
        $this->container->get(WriteGate::class)->assertCanWrite($user);

        // A device may remember a directly visited hidden board. Resolve only
        // that ID, without expanding the directory or disclosing an unreadable board.
        if ($request->query('draft_destination') !== null) {
            $board = $this->draftDestination([], $request->query('draft_destination'));
            return Response::json([
                'user_id' => $user->id(),
                'board' => $board === null ? null : ['id' => (int) $board['id'], 'name' => (string) $board['name']],
            ], $board === null ? 404 : 200);
        }

        return $this->view('compose', $this->composeViewModel($user, $request, [], $this->resumedDraftValues($request, '/threads')));
    }

    /**
     * Native no-JS board switch on /compose: preserves typed title, body, tags,
     * anonymity intent and return path while re-evaluating board capabilities.
     * When the form has no typed content yet, redirects cleanly to the canonical
     * GET /compose?board=<slug> URL.
     */
    public function switchComposeBoard(Request $request): Response
    {
        $user = $this->requireUser();
        $this->container->get(WriteGate::class)->assertCanWrite($user);

        $input = $request->allInput();
        if ($request->post('origin') === 'board') {
            return $this->view('compose', $this->composeViewModel($user, $request, ['board_id' => 'This topic has a fixed board.'], $input), 422);
        }
        $switchSlug = trim($request->str('switch_board'));
        if ($switchSlug !== '') {
            unset($input['board_id']);
        }
        $viewModel = $this->composeViewModel($user, $request, [], $input, switchingBoard: true);
        $hasTypedDraft = trim((string) ($input['title'] ?? '')) !== ''
            || trim((string) ($input['body'] ?? '')) !== ''
            || !empty($input['is_anonymous'])
            || ComposerDraft::tagIds($input['tag_ids'] ?? []) !== [];
        if (!$hasTypedDraft && !empty($viewModel['selected_board_row']['slug'])) {
            $query = ['board' => (string) $viewModel['selected_board_row']['slug']];
            if (!empty($viewModel['compose_return'])) {
                $query['return'] = (string) $viewModel['compose_return'];
            }
            foreach (($viewModel['compose_tag_query'] ?? []) as $tagParam => $tagVal) {
                $query[$tagParam] = $tagVal;
            }
            return $this->redirect('/compose?' . http_build_query($query, '', '&', PHP_QUERY_RFC3986));
        }

        return $this->view('compose', $viewModel);
    }

    /** @param array<string,string> $params */
    public function createThread(Request $request, array $params): Response
    {
        $user = $this->requireUser();
        $this->container->get(\App\Service\RateLimitService::class)->enforce('post', $request, $user);
        $posting = $this->container->get(PostingService::class);

        $input = $request->allInput();
        if ($request->post('origin') === 'board') {
            $this->container->get(WriteGate::class)->assertCanWrite($user);
            $fixed = $this->composeViewModel($user, $request, [], $input);
            if ((string) $fixed['selected_board'] !== (string) ($input['board_id'] ?? '')) {
                $fixed['errors']['board_id'] = 'Review the board for this topic before submitting.';
                return $this->view('compose', $fixed, 422);
            }
            if ($fixed['cross_board_draft'] !== null && $fixed['compose_submission_key_claimed'] === false) {
                return $this->view('compose', $fixed, 409);
            }
        }
        try {
            $result = $posting->createThread($user, $input + ['ip' => $request->ip()]);
        } catch (ValidationException $e) {
            return $this->view('compose', $this->composeViewModel($user, $request, $e->errors, $e->old), 422);
        }

        $duplicate = !empty($result['duplicate']);
        $this->discardServerDraftFor($user, $request->path(), $result['request_fingerprint'], $duplicate);
        if (!$duplicate) {
            $this->awardBadges($user->id());
        }

        // A held thread is not yet visible; send the author back to the board with
        // a clear status rather than to an empty (pending) thread page (P3-05).
        if (!empty($result['pending'])) {
            $board = $this->container->get(BoardRepository::class)->find((int) $request->int('board_id', 0));
            $dest = $board !== null ? '/c/' . $board['slug'] : '/';
            return $this->redirectWithFlash($dest, 'Your topic was submitted and is awaiting moderator approval.');
        }
        $return = $this->localReturn($request, '');
        $topic = '/t/' . $result['thread_id'] . '-' . $result['slug'];
        return $this->redirect($topic . ($return !== '' ? '?return=' . rawurlencode($return) : ''));
    }

    /** @param array<string,string> $params */
    public function permalink(Request $request, array $params): Response
    {
        $postId = (int) ($params['id'] ?? 0);
        $post = $this->container->get(PostRepository::class)->find($postId);
        if ($post === null || !empty($post['is_deleted']) || !empty($post['is_pending'])) {
            throw new NotFoundException('Post not found.');
        }

        $viewer = $this->currentUser();
        $threadId = (int) $post['thread_id'];
        $thread = $this->container->get(ThreadReadService::class)->loadForUser($viewer, $threadId);
        $includeDeleted = in_array(true, $this->postModerationPermissions($viewer, (int) $thread['board_id']), true);
        return $this->redirect($this->postLocation($threadId, (string) $thread['slug'], $postId, [], $includeDeleted));
    }

    /** @param array<string,string> $params */
    public function reply(Request $request, array $params): Response
    {
        $user = $this->requireUser();
        $threadId = (int) ($params['id'] ?? 0);
        $this->container->get(\App\Service\RateLimitService::class)->enforce('post', $request, $user);
        $posting = $this->container->get(PostingService::class);

        $input = $request->allInput() + ['ip' => $request->ip()];
        try {
            $replyResult = $posting->replyWithResult($user, $threadId, $input);
            $postId = $replyResult['post_id'];
        } catch (ValidationException $e) {
            // Re-render through the shared read gate: a validation failure must
            // not show (or confirm) a thread this user's GET would 404 — e.g. a
            // held thread's title to a non-author (spec §1).
            $thread = $this->container->get(ThreadReadService::class)->loadForUser($user, $threadId);
            return (new ThreadController($this->container))->renderThread($request, $thread, [
                'reply_errors' => $e->errors,
                'reply_old' => $e->old,
                'render_page' => max(1, $request->int('page', 1)),
            ])->withStatus(422);
        }

        $duplicate = !empty($replyResult['duplicate']);
        $this->discardServerDraftFor($user, $request->path(), $replyResult['request_fingerprint'], $duplicate);
        if (!$duplicate) {
            $this->awardBadges($user->id());
        }

        $thread = $this->container->get(ThreadRepository::class)->find($threadId);
        $slug = $thread !== null ? $thread['slug'] : '';
        $origin = $thread !== null ? $this->boardOrigin($request, (int) $thread['board_id']) : [];
        // A held reply isn't shown yet; tell the author it awaits approval (P3-05).
        $post = $this->container->get(PostRepository::class)->find($postId);
        if ($post !== null && (int) $post['is_pending'] === 1) {
            return $this->redirectWithFlash('/t/' . $threadId . '-' . $slug . ($origin ? '?' . http_build_query($origin) : ''), 'Your reply was submitted and is awaiting moderator approval.');
        }
        $includeDeleted = $thread !== null && in_array(true, $this->postModerationPermissions($user, (int) $thread['board_id']), true);
        return $this->redirect($this->postLocation($threadId, $slug, $postId, $origin, $includeDeleted));
    }

    /** Evaluate auto badges for a user after they post (community flag aware). */
    private function awardBadges(int $userId): void
    {
        if ($this->container->get(FeatureFlags::class)->enabled('community')) {
            $this->container->get(BadgeService::class)->evaluateForUser($userId);
        }
    }

    /** @param array<string,string> $params */
    public function edit(Request $request, array $params): Response
    {
        $user = $this->requireUser();
        $postId = (int) ($params['id'] ?? 0);
        $posting = $this->container->get(PostingService::class);

        try {
            $post = $posting->editOwnPost($user, $postId, $request->allInput());
        } catch (EditConflictException $e) {
            [$current, $thread] = $this->readableEditTarget($user, $postId);
            $proposed = (string) $request->post('body', '');
            $base = SubmissionFingerprint::editBase($postId, (string) $current['body']);
            return (new ThreadController($this->container))->renderThread($request, $thread, [
                'edit_post_id' => $postId,
                'edit_old' => $proposed,
                'edit_base' => $base,
                'edit_conflict' => [
                    'post_id' => $postId,
                    'reason' => $e->reason,
                    'message' => $e->getMessage(),
                    'proposed_body' => $proposed,
                    'current_body' => $current['body'],
                    'current_body_html' => $current['body_html'],
                    'current_edit_base' => $base,
                    'current_edited_at' => $current['edited_at'],
                ],
            ])->withStatus(409);
        } catch (ValidationException $e) {
            [, $thread] = $this->readableEditTarget($user, $postId);
            return (new ThreadController($this->container))->renderThread($request, $thread, [
                'edit_post_id' => $postId,
                'edit_old' => (string) $request->post('body', ''),
                'edit_error' => $e->first(),
                'edit_base' => $e->old['edit_base'] ?? '',
            ])->withStatus(422);
        }

        [, $thread] = $this->readableEditTarget($user, $postId);
        $key = IdempotencyRepository::normalizeRawKey($request->post('idempotency_key'));
        if ($key !== null) {
            $this->session()->completeComposerSubmission($request->path(), $key, $post['request_fingerprint']);
        }
        $location = $this->postLocation((int) $thread['id'], (string) $thread['slug'], $postId);
        if (!empty($post['edit_replayed'])) {
            return $this->redirectWithFlash($location, 'This correction was accepted earlier.', 'post-feedback-' . $postId);
        }
        return $this->redirect($location);
    }

    /** Resolve the post's current location before returning comparison text or a permalink. */
    private function readableEditTarget(User $user, int $postId): array
    {
        $post = $this->container->get(PostRepository::class)->find($postId);
        if ($post === null || !empty($post['is_deleted'])) {
            throw new NotFoundException('Post not found.');
        }
        $actor = $this->container->get(UserRepository::class)->findEntity($user->id());
        $thread = $this->container->get(ThreadRepository::class)->findWithBoard((int) $post['thread_id']);
        if ($actor === null || $thread === null) {
            throw new NotFoundException('Post not found.');
        }
        $this->container->get(ThreadReadService::class)->assertReadableRows($actor, $thread, [
            'id' => (int) $thread['board_id'], 'visibility' => $thread['board_visibility'],
        ], lockAccess: true);
        return [$post, $thread];
    }

    /** @param array<string,string> $params */
    public function delete(Request $request, array $params): Response
    {
        $user = $this->requireUser();
        $postId = (int) ($params['id'] ?? 0);

        $post = $this->container->get(PostRepository::class)->findWithContext($postId);
        if ($post === null) {
            throw new NotFoundException('Post not found.');
        }
        if ((int) $post['is_deleted'] === 1) {
            // A deleted topic no longer has a read-gated thread to authorize
            // against. For replies, retain the old 404 for unauthorized actors;
            // owners and delete-capable staff may receive the neutral retry result.
            if ((int) $post['is_op'] === 1) {
                throw new NotFoundException('Post not found.');
            }
            if (!$user->owns((int) $post['user_id'])
                && !$this->container->get(ModerationService::class)->canModerate($user, (int) $post['board_id'])) {
                throw new NotFoundException('Post not found.');
            }
        }
        $threadUrl = $this->threadUrl($post);

        if ($user->owns((int) $post['user_id'])) {
            $threadId = (int) $post['thread_id'];
            $permissions = $this->postModerationPermissions($user, (int) $post['board_id']);
            $includeDeleted = $permissions['delete'] || $permissions['restore'];
            $posts = $this->container->get(PostRepository::class);
            $perPage = $this->container->get(PreferenceService::class)->postsPerPage($user->id());
            // Where the reply stands before it goes: its page, and the post that
            // will take its place once it is gone.
            $page = $posts->pageOfPost($threadId, $postId, $perPage, $includeDeleted);
            $next = $posts->nextInStream($threadId, $postId, $includeDeleted);
            try {
                $result = $this->container->get(PostingService::class)
                    ->deleteOwnPost($user, $postId, $request->post('confirm') === '1');
            } catch (ValidationException $e) {
                // Unconfirmed, or the opening post of a topic others have joined:
                // nothing changed, so say so beside the post itself.
                $url = $this->postLocation($threadId, (string) $post['thread_slug'], $postId, [], $includeDeleted);
                return $this->redirectWithFlash($url, $e->first(), 'post-feedback-' . $postId, true);
            }
            // Deleting the opening post retracts the whole topic — send the author
            // back to the board rather than to a now-removed thread.
            if (!empty($result['topic_retracted'])) {
                return $this->redirectWithFlash('/c/' . $post['board_slug'], 'Your topic was deleted.');
            }
            $action = $result['did_delete_reply'] ? 'Reply deleted.' : 'This reply is already hidden.';
            $notice = $action . ' ' . ModerationService::replyRestoreNotice($permissions['restore']);
            if ($includeDeleted && (int) $post['is_pending'] === 0) {
                return $this->redirectToStaffPost($post, $notice);
            }
            if ((int) $post['is_deleted'] === 1) {
                // A repeat from an ordinary author has no public stub or original
                // page to rank. Keep the neutral notice rather than inventing one.
                return $this->redirectWithFlash($threadUrl, $notice);
            }
            // Back to the page that held the reply — or the last page, when it
            // was the only post on a page that no longer exists — with the
            // feedback standing where the reply was (D8).
            $pages = max(1, (int) ceil($posts->countByThread($threadId, $includeDeleted) / $perPage));
            $page = min($page, $pages);
            return $this->redirectWithFlash(
                $threadUrl . ($page > 1 ? '?page=' . $page : '') . '#post-delete-feedback',
                $notice,
                $next !== null ? 'post-gap-' . $next : 'post-gap-end',
            );
        }

        $moderation = $this->container->get(ModerationService::class);
        if ($moderation->canModerate($user, (int) $post['board_id'])) {
            try {
                $post = $moderation->deletePost($user, $postId, $request->str('reason'));
            } catch (ValidationException $e) {
                return $this->redirectToStaffPost($post, $e->first(), error: true);
            }
            // Removing the opening post removes the whole topic — the thread is
            // gone, so send the moderator back to the board, not to a dead URL.
            if ((int) $post['is_op'] === 1) {
                return $this->redirectWithFlash('/c/' . $post['board_slug'], 'Topic removed.');
            }
            $notice = $post['did_delete_reply'] ? 'Reply removed.' : 'This reply is already hidden.';
            if ((int) $post['is_pending'] === 0) {
                $canRestore = $moderation->canModerate($user, (int) $post['board_id'], Cap::POST_RESTORE);
                $notice .= ' ' . ModerationService::replyRestoreNotice($canRestore);
            }
            return $this->redirectToStaffPost($post, $notice);
        }

        throw new ForbiddenException('You can only delete your own posts.');
    }

    /** @param array<string,mixed> $post post row from findWithContext */
    private function redirectToStaffPost(array $post, string $notice, bool $error = false): Response
    {
        // Approval-held replies have no place in the thread's staff stream.
        if ((int) $post['is_pending'] === 1) {
            return $this->redirectWithFlash($this->threadUrl($post), $notice, error: $error);
        }
        $postId = (int) $post['id'];
        $feedback = 'post-feedback-' . $postId;
        $location = $this->postLocation(
            (int) $post['thread_id'],
            (string) $post['thread_slug'],
            $postId,
            includeDeleted: true,
            anchor: $feedback,
        );
        return $this->redirectWithFlash($location, $notice, $feedback, $error);
    }

    /** @param array<string,mixed> $post post row from findWithContext */
    private function threadUrl(array $post): string
    {
        return '/t/' . (int) $post['thread_id'] . '-' . $post['thread_slug'];
    }

    /**
     * One view model for the first GET and every rejected POST. Policy-listed
     * boards remain visible while can_post decides which destinations are live.
     *
     * @param array<string,string> $errors
     * @param array<string,mixed> $old
     * @return array<string,mixed>
     */
    private function composeViewModel(
        User $user,
        Request $request,
        array $errors = [],
        array $old = [],
        bool $switchingBoard = false,
    ): array {
        $boards = $this->composeBoards($user);
        $switchSlug = $switchingBoard ? trim($request->str('switch_board')) : '';
        // Header/picker links name a slug with ?board=; a submitted board_id
        // and its 422 replay always name an ID. Keep numeric slugs distinct.
        $preferSlug = $switchSlug !== '' || (!array_key_exists('board_id', $old) && $request->input('board') !== null);
        $requested = $switchSlug !== ''
            ? $switchSlug
            : (array_key_exists('board_id', $old)
                ? $old['board_id']
                : $request->input('board', $request->input('board_id')));
        $resuming = $request->method() === 'GET'
            && ($request->query('draft') !== null || $request->query('resume') === 'local');
        $missingDestination = $resuming && ($requested === null || $requested === '');
        $originMarker = $request->isPost()
            ? trim((string) $request->post('origin', ''))
            : trim((string) $request->query('origin', ''));
        $fixedBoard = !$switchingBoard && !$resuming && $originMarker === 'board';

        if ($fixedBoard) {
            $fixedId = $request->post('origin_board_id');
            $selected = $this->resolveFixedComposeBoard($boards, $fixedId ?? $requested, $fixedId === null && $preferSlug);
        } elseif ($resuming && !$missingDestination) {
            $selected = $this->draftDestination($boards, $requested, $preferSlug);
            if ($selected !== null && !in_array((int) $selected['id'], array_map('intval', array_column($boards, 'id')), true)) {
                // This member already knew the hidden destination. Keep it on
                // their resumed form and out of every global board picker.
                $fixedBoard = true;
            }
        } else {
            $selected = $this->resolveComposeBoard($boards, $requested, $preferSlug);
        }

        if ($resuming && !$missingDestination
            && ($selected === null || empty($selected['can_post']) || !is_scalar($requested)
                || ($preferSlug ? (string) $requested !== (string) $selected['slug'] : (string) $requested !== (string) $selected['id']))) {
            throw new NotFoundException('Draft destination is unavailable.');
        }
        if ($selected === null) {
            throw new ForbiddenException('There are no boards you can post in.');
        }
        if ($missingDestination || empty($selected['allow_anonymous'])) {
            unset($old['is_anonymous']);
        }
        if ($switchingBoard && empty($selected['can_tag'])) {
            $old['tag_ids'] = [];
        }

        $composeReturn = $request->isPost()
            ? $this->localReturn($request, '')
            : self::localPath($request->query('return'), '');
        if ($fixedBoard && $composeReturn === '') {
            $composeReturn = '/c/' . (string) $selected['slug'];
        }

        // Fixed-board entry checks whether an account draft already belongs to
        // a different board (C03). Never prefill A's draft into B, and never
        // claim to have inspected device-only local storage.
        $crossBoardDraft = null;
        if ($fixedBoard
            && $this->container->get(FeatureFlags::class)->enabled('server_drafts')) {
            $crossBoardDraft = $this->findCrossBoardServerDraft($user, $boards, (int) $selected['id']);
        }

        // Carry the native form identity through field correction and board switches.
        // An already claimed identity can only acknowledge the original request.
        $keyRepo = $this->container->get(IdempotencyRepository::class);
        $key = IdempotencyRepository::normalizeRawKey($request->post('idempotency_key'));
        $claimed = $key !== null && $keyRepo->findClaim($user->id(), $keyRepo->hash($key)) !== null;
        $tags = $this->composerTags($request, $old);
        $viewModel = [
            'errors' => $errors,
            'old' => $old,
            'composer_tags' => $tags,
            'compose_tag_query' => $tags['query'] ?? [],
            'compose_submission_key' => $claimed ? null : $key,
            'compose_submission_key_claimed' => $claimed,
            'boards' => $boards,
            'compose_boards' => $fixedBoard ? null : $boards,
            'compose_return' => $composeReturn,
            'fixed_board' => $fixedBoard,
            'cross_board_draft' => $crossBoardDraft,
            'selected_board' => $missingDestination ? 0 : (int) $selected['id'],
            'selected_board_row' => $selected,
            'draft_board_missing' => $missingDestination,
            'show_avatars' => (bool) $this->container->get(PreferenceService::class)
                ->reading($user->id())['show_avatars'],
        ];
        if ($request->isPost()) {
            $query = ['board' => (string) $selected['slug']];
            if ($fixedBoard) {
                $query['origin'] = 'board';
            }
            if ($composeReturn !== '') {
                $query['return'] = $composeReturn;
            }
            $viewModel['request_return_url'] = '/compose?' . http_build_query($query, '', '&', PHP_QUERY_RFC3986);
        }
        return $viewModel;
    }

    /** @return list<array<string,mixed>> policy-listed boards annotated with can_post */
    private function composeBoards(User $user): array
    {
        $policy = $this->container->get(BoardPolicy::class);
        $gate = $this->container->get(AuthorityGate::class);
        $boards = $this->container->get(BoardRepository::class)->allOrdered();
        $memberBoardIds = array_flip(
            $this->container->get(BoardMemberRepository::class)->boardIdsFor($user->id()),
        );
        if ($gate->mode() !== AuthorityGate::MODE_LEGACY) {
            // Everything the per-board decisions need is already in hand —
            // prime the resolver memos so shadow/enforce does not re-fetch
            // each board row and membership per board (the 422 re-render N+1).
            $resolver = $this->container->get(\App\Security\CapabilityResolver::class);
            $resolver->primeBoards($boards);
            $resolver->primeMembership(
                $user->id(),
                array_keys($memberBoardIds),
                array_map(static fn (array $b): int => (int) $b['id'], $boards),
            );
        }

        $listed = [];
        foreach ($boards as $board) {
            $isMember = isset($memberBoardIds[(int) $board['id']]);
            if (!$policy->isListed($board, $user, $isMember)) {
                continue;
            }
            $board['can_post'] = $gate->allows(
                fn (): bool => $policy->canPost($board, $user, $isMember),
                $user,
                Cap::THREAD_CREATE,
                ['board_id' => (int) $board['id']],
                'PostController::composeBoards',
            );
            $board['can_tag'] = $board['can_post'] && !empty($board['tags_enabled']) && $gate->allows(
                fn (): bool => $policy->canPost($board, $user, $isMember),
                $user, Cap::THREAD_TAG, ['board_id' => (int) $board['id']], 'PostController::composeBoards',
            );
            $board['post_block_reason'] = (int) ($board['is_archived'] ?? 0) === 1
                ? 'This board is archived; new topics are closed.'
                : ((string) ($board['post_min_role'] ?? 'user') === 'admin'
                    ? 'Only wardens may open a topic here'
                    : 'You do not have permission to open a topic here.');
            $listed[] = $board;
        }
        return $listed;
    }

    /**
     * Strict resolver for fixed-board entry (?board=<slug>&origin=board or 422
     * replay with origin=board). Never silently reinterprets a numeric slug as
     * another board's ID and never falls back to a different board.
     *
     * @param list<array<string,mixed>> $boards
     * @return array<string,mixed>
     */
    private function resolveFixedComposeBoard(array $boards, mixed $requested, bool $preferSlug): array
    {
        $requestedString = is_string($requested) || is_int($requested) ? trim((string) $requested) : '';
        if ($requestedString === '') {
            throw new NotFoundException('Board not found.');
        }
        foreach ($boards as $board) {
            $matches = $preferSlug
                ? $requestedString === (string) $board['slug']
                : $requestedString === (string) $board['id'];
            if (!$matches) {
                continue;
            }
            if (empty($board['can_post'])) {
                throw new ForbiddenException((string) ($board['post_block_reason'] ?? 'You cannot post in this board.'));
            }
            return $board;
        }
        // Check hidden-but-readable boards (listed check omits hidden boards)
        // without revealing private boards the member cannot read.
        $repo = $this->container->get(BoardRepository::class);
        $raw = $preferSlug
            ? $repo->findBySlug($requestedString)
            : (ctype_digit($requestedString) ? $repo->find((int) $requestedString) : null);
        if ($raw === null) {
            throw new NotFoundException('Board not found.');
        }
        $user = $this->requireUser();
        $isMember = $this->container->get(BoardMemberRepository::class)->isMember((int) $raw['id'], $user->id());
        $policy = $this->container->get(BoardPolicy::class);
        if (!$policy->canRead($raw, $user, $isMember)) {
            throw new NotFoundException('Board not found.');
        }
        $gate = $this->container->get(AuthorityGate::class);
        $canPost = $gate->allows(
            fn (): bool => $policy->canPost($raw, $user, $isMember),
            $user,
            Cap::THREAD_CREATE,
            ['board_id' => (int) $raw['id']],
            'PostController::resolveFixedComposeBoard',
        );
        if (!$canPost) {
            throw new ForbiddenException('You cannot post in this board.');
        }
        $raw['can_post'] = true;
        $raw['can_tag'] = !empty($raw['tags_enabled']) && $gate->allows(
            fn (): bool => $policy->canPost($raw, $user, $isMember),
            $user,
            Cap::THREAD_TAG,
            ['board_id' => (int) $raw['id']],
            'PostController::resolveFixedComposeBoard',
        );
        return $raw;
    }

    /**
     * @param list<array<string,mixed>> $boards
     * @return array<string,mixed>|null
     */
    private function findCrossBoardServerDraft(User $user, array $boards, int $currentBoardId): ?array
    {
        $draft = $this->container->get(ServerDraftRepository::class)->findByContext($user->id(), '~2Fthreads');
        if ($draft === null) {
            return null;
        }
        $values = ComposerDraft::values($draft);
        $savedBoardId = isset($values['board_id']) && is_string($values['board_id']) ? trim($values['board_id']) : '';
        if ($savedBoardId !== '' && (int) $savedBoardId === $currentBoardId) {
            return null;
        }
        $hasContent = trim((string) ($values['body'] ?? '')) !== ''
            || trim((string) ($values['title'] ?? '')) !== ''
            || !empty($values['is_anonymous'])
            || !empty($values['tag_ids']);
        if (!$hasContent) {
            return null;
        }
        $savedBoard = $savedBoardId !== '' ? $this->draftDestination($boards, $savedBoardId) : null;
        $eligible = $savedBoardId === '' || $savedBoard !== null;
        return [
            'id' => (int) $draft['id'],
            'revision' => (int) $draft['revision'],
            'board_id' => (int) $savedBoardId,
            'board_name' => $savedBoard !== null ? (string) $savedBoard['name'] : null,
            'board_slug' => $savedBoard !== null ? (string) $savedBoard['slug'] : null,
            'eligible' => $eligible,
            'resume_url' => $eligible ? '/compose?draft=' . (int) $draft['id'] : null,
            'title' => $eligible ? trim((string) ($values['title'] ?? '')) : '',
            'snippet' => $eligible ? mb_strimwidth(trim((string) ($values['body'] ?? '')), 0, 140, '…') : '',
        ];
    }

    /** @param list<array<string,mixed>> $boards @return array<string,mixed>|null */
    private function draftDestination(array $boards, mixed $requested, bool $preferSlug = false): ?array
    {
        try {
            return $this->resolveFixedComposeBoard($boards, $requested, $preferSlug);
        } catch (NotFoundException|ForbiddenException) {
            return null;
        }
    }

    /** @param list<array<string,mixed>> $boards @return array<string,mixed>|null */
    private function resolveComposeBoard(array $boards, mixed $requested, bool $preferSlug): ?array
    {
        $requestedString = is_string($requested) || is_int($requested) ? trim((string) $requested) : '';
        $slugMatch = null;
        if ($preferSlug && $requestedString !== '') {
            foreach ($boards as $board) {
                if ($requestedString === (string) $board['slug']) {
                    $slugMatch = $board;
                    break;
                }
            }
            // Also check unlisted/private slugs so a numeric slug belonging to
            // an inaccessible board is never silently reinterpreted as another
            // board's ID (C03).
            if ($slugMatch === null
                && $this->container->get(BoardRepository::class)->findBySlug($requestedString) !== null) {
                $slugMatch = ['can_post' => false];
            }
        }
        if ($slugMatch !== null && !empty($slugMatch['can_post'])) {
            return $slugMatch;
        }
        // A listed or existing unpostable slug falls back; it must not be
        // reinterpreted as another board's ID. Legacy ?board=ID still works
        // only when no board has that slug.
        if ($slugMatch === null && $requestedString !== '') {
            foreach ($boards as $board) {
                if (!empty($board['can_post'])
                    && $requestedString === (string) $board['id']) {
                    return $board;
                }
            }
        }
        foreach ($boards as $board) {
            if (!empty($board['can_post'])) {
                return $board;
            }
        }
        return null;
    }
}
