<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\EditConflictException;
use App\Core\FeatureFlags;
use App\Core\ForbiddenException;
use App\Core\HttpException;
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
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadRepository;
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
    private const MAX_PLACEMENT_RETURN_BYTES = 2048;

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
        return $this->composerResponse(fn () => $this->submitTopic($request));
    }

    private function submitTopic(Request $request): Response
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
            $this->refreshComposerActor();
            return $this->view('compose', $this->composeViewModel($this->requireUser(), $request, $e->errors, $e->old), 422);
        }

        $response = $posting->withReadableThread($user, (int) $result['thread_id'], function (array $thread, array $board) use ($user, $request, $result, $input): Response {
            if ((int) $board['id'] !== (int) $input['board_id']) {
                throw new NotFoundException('Thread not found.');
            }
            $duplicate = !empty($result['duplicate']);
            $this->discardServerDraftFor($user, $request->path(), $result['request_fingerprint'], $duplicate);
            if (!empty($thread['is_pending'])) {
                return $this->redirectWithFlash('/c/' . $board['slug'], 'Your topic was submitted and is awaiting moderator approval.');
            }
            $return = $this->localReturn($request, '');
            $topic = '/t/' . $thread['id'] . '-' . $thread['slug'];
            // Read inside the readable-thread callback, so a fresh topic and an
            // idempotent replay get the same notice.
            $notice = $this->placementNotice($request, (int) $thread['id'], $board);
            if ($notice !== null) {
                $this->flash()->add($notice);
            }
            return $this->redirect($topic . ($return !== '' ? '?return=' . rawurlencode($return) : ''));
        });
        if (empty($result['duplicate'])) {
            $this->awardBadges($user->id());
        }
        return $response;
    }

    /**
     * When the author started from a tag filter (a Discussions or tag-page
     * return) and the new topic does not carry every filtered tag, say where
     * it went. An oversized filter skips only this optional notice.
     *
     * @param array<string,mixed> $board
     */
    private function placementNotice(Request $request, int $threadId, array $board): ?string
    {
        if (!$this->container->get(FeatureFlags::class)->enabled('tags')) {
            return null;
        }
        $return = $this->discussionReturn($request);
        if ($return === '' || strlen($return) > self::MAX_PLACEMENT_RETURN_BYTES) {
            return null;
        }
        $query = [];
        parse_str((string) parse_url($return, PHP_URL_QUERY), $query);
        $tag = is_string($query['tag'] ?? null) ? $query['tag'] : '';
        $tags = is_string($query['tags'] ?? null) ? $query['tags'] : '';
        if (preg_match('~^/tags/([a-z0-9-]+)$~D', (string) parse_url($return, PHP_URL_PATH), $path) === 1) {
            $tags = $tags === '' ? $path[1] : $path[1] . ',' . $tags;
        }
        // The board is locked here. Count inputs before looking up aliases
        // or missing slugs, which do not count towards the resolved tag limit.
        $candidates = array_filter(explode(',', $tags . ',' . $tag), 'strlen');
        if (count($candidates) > TagFilter::MAX_TAGS) {
            return null;
        }
        $repo = $this->container->get(TagRepository::class);
        try {
            $filter = TagFilter::resolve($repo, $tag, $tags, ignoreMissing: true)->ids();
        } catch (HttpException) {
            return null;
        }
        if ($filter === []) {
            return null;
        }
        // Compare as integers: emulated prepares return the saved IDs as strings.
        $saved = empty($board['tags_enabled'])
            ? []
            : array_map('intval', array_column($repo->forThread($threadId), 'id'));
        foreach ($filter as $id) {
            if (!in_array((int) $id, $saved, true)) {
                return 'Topic published in #' . (string) $board['name'] . '. It does not match your previous tag filter.';
            }
        }
        return null;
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
        return $this->composerResponse(fn () => $this->submitReply($request, (int) ($params['id'] ?? 0)));
    }

    private function submitReply(Request $request, int $threadId): Response
    {
        $user = $this->requireUser();
        $this->container->get(\App\Service\RateLimitService::class)->enforce('post', $request, $user);
        $posting = $this->container->get(PostingService::class);

        $input = $request->allInput() + ['ip' => $request->ip()];
        try {
            $replyResult = $posting->replyWithResult($user, $threadId, $input);
            $postId = $replyResult['post_id'];
        } catch (ValidationException $e) {
            $posting->withReadableThread($user, $threadId, static fn (): bool => true);
            $this->refreshComposerActor();
            $thread = $this->container->get(ThreadReadService::class)->loadForUser($this->requireUser(), $threadId);
            return (new ThreadController($this->container))->renderThread($request, $thread, [
                'reply_errors' => $e->errors, 'reply_old' => $e->old, 'render_page' => max(1, $request->int('page', 1)),
            ])->withStatus(422);
        }

        $response = $posting->withReadablePost($user, $postId, function (array $thread, array $board, array $post, User $actor) use ($request, $threadId, $postId, $replyResult): Response {
            if ((int) $thread['id'] !== $threadId) { throw new NotFoundException('Post not found.'); }
            $duplicate = !empty($replyResult['duplicate']);
            $this->discardServerDraftFor($actor, $request->path(), $replyResult['request_fingerprint'], $duplicate);
            $origin = $this->readingOrigin($request, (int) $board['id']);
            if (!empty($post['is_pending'])) {
                $location = '/t/' . $threadId . '-' . $thread['slug'] . ($origin ? '?' . http_build_query($origin) : '');
                return $this->redirectWithFlash($location, 'Your reply was submitted and is awaiting moderator approval.');
            }
            $includeDeleted = in_array(true, $this->postModerationPermissions($actor, (int) $board['id']), true);
            // Said inside the new reply, which the page opens at (thread-view audit U7).
            return $this->redirectWithFlash(
                $this->postLocation($threadId, (string) $thread['slug'], $postId, $origin, $includeDeleted),
                'Reply posted.',
                'post-feedback-' . $postId,
            );
        });
        if (empty($replyResult['duplicate'])) {
            $this->awardBadges($user->id());
        }
        return $response;
    }

    /** A denial may follow a demotion during the write. Render its shell with the current account. */
    private function composerResponse(callable $operation): Response
    {
        try {
            return $operation();
        } catch (HttpException $denial) {
            $this->refreshComposerActor();
            throw $denial;
        }
    }

    private function refreshComposerActor(): void
    {
        $this->session()->refreshUser();
        $this->container->get(AuthorityGate::class)->invalidate();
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
        return $this->composerResponse(fn () => $this->submitEdit($request, (int) ($params['id'] ?? 0)));
    }

    private function submitEdit(Request $request, int $postId): Response
    {
        $user = $this->requireUser();
        $posting = $this->container->get(PostingService::class);
        $input = $request->allInput();

        try {
            $post = $posting->editOwnPost($user, $postId, $input);
        } catch (EditConflictException | ValidationException $e) {
            // End the locked access check before loading the page. Re-read the
            // post's location so a move goes through the normal read gate.
            $posting->withReadablePost($user, $postId, static fn (): bool => true);
            $this->refreshComposerActor();
            $current = $this->container->get(PostRepository::class)->find($postId);
            if ($current === null || !empty($current['is_deleted'])) {
                throw new NotFoundException('Post not found.');
            }
            $threadView = $this->container->get(ThreadReadService::class)->loadForUser($this->requireUser(), (int) $current['thread_id']);
            $proposed = (string) ($input['body'] ?? '');
            $data = ['edit_post_id' => $postId, 'edit_old' => $proposed];
            if ($e instanceof EditConflictException) {
                $base = SubmissionFingerprint::editBase($postId, (string) $current['body']);
                $data['edit_base'] = $base;
                $data['edit_conflict'] = [
                    'post_id' => $postId, 'reason' => $e->reason, 'message' => $e->getMessage(),
                    'proposed_body' => $proposed, 'current_body' => $current['body'], 'current_body_html' => $current['body_html'],
                    'current_edit_base' => $base, 'current_edited_at' => $current['edited_at'],
                ];
                $status = 409;
            } else {
                $data['edit_base'] = $e->old['edit_base'] ?? '';
                $data['edit_error'] = $e->first();
                $status = 422;
            }
            return (new ThreadController($this->container))->renderThread($request, $threadView, $data)->withStatus($status);
        }

        return $posting->withReadablePost($user, $postId, function (array $thread, array $board) use ($request, $input, $postId, $post): Response {
            $key = IdempotencyRepository::normalizeRawKey($input['idempotency_key'] ?? null);
            if ($key !== null) {
                $this->session()->completeComposerSubmission($request->path(), $key, $post['request_fingerprint']);
            }
            // A replayed submission reuses this location, origin included.
            $location = $this->postLocation((int) $thread['id'], (string) $thread['slug'], $postId, $this->readingOrigin($request, (int) $board['id']));
            return $this->redirectWithFlash(
                $location,
                !empty($post['edit_replayed']) ? 'This correction was accepted earlier.' : 'Changes saved.',
                'post-feedback-' . $postId,
            );
        });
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
        // Every redirect below keeps where the reader came from; a removed topic
        // returns to the Discussions list it was opened from, when there is one.
        $origin = $this->readingOrigin($request, (int) $post['board_id']);
        $listReturn = $this->discussionReturn($request);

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
                $url = $this->postLocation($threadId, (string) $post['thread_slug'], $postId, $origin, $includeDeleted);
                return $this->redirectWithFlash($url, $e->first(), 'post-feedback-' . $postId, true);
            }
            // Deleting the opening post retracts the whole topic — send the author
            // back to the list they came from, or to the board, rather than to a
            // now-removed thread.
            if (!empty($result['topic_retracted'])) {
                return $this->redirectWithFlash($listReturn !== '' ? $listReturn : '/c/' . $post['board_slug'], 'Your topic was deleted.');
            }
            $action = $result['did_delete_reply'] ? 'Reply deleted.' : 'This reply is already hidden.';
            $notice = $action . ' ' . ModerationService::replyRestoreNotice($permissions['restore']);
            if ($includeDeleted && (int) $post['is_pending'] === 0) {
                return $this->redirectToStaffPost($post, $notice, origin: $origin);
            }
            if ((int) $post['is_deleted'] === 1) {
                // A repeat from an ordinary author has no public stub or original
                // page to rank. Keep the neutral notice rather than inventing one.
                return $this->redirectWithFlash($threadUrl . ($origin ? '?' . http_build_query($origin) : ''), $notice);
            }
            // Back to the page that held the reply — or the last page, when it
            // was the only post on a page that no longer exists — with the
            // feedback standing where the reply was (D8).
            $pages = max(1, (int) ceil($posts->countByThread($threadId, $includeDeleted) / $perPage));
            $page = min($page, $pages);
            $query = http_build_query(($page > 1 ? ['page' => $page] : []) + $origin);
            return $this->redirectWithFlash(
                $threadUrl . ($query !== '' ? '?' . $query : '') . '#post-delete-feedback',
                $notice,
                $next !== null ? 'post-gap-' . $next : 'post-gap-end',
            );
        }

        $moderation = $this->container->get(ModerationService::class);
        if ($moderation->canModerate($user, (int) $post['board_id'])) {
            try {
                $post = $moderation->deletePost($user, $postId, $request->str('reason'));
            } catch (ValidationException $e) {
                return $this->redirectToStaffPost($post, $e->first(), error: true, origin: $origin);
            }
            // Removing the opening post removes the whole topic — the thread is
            // gone, so send the moderator back to the list they came from, or to
            // the board, not to a dead URL.
            if ((int) $post['is_op'] === 1) {
                return $this->redirectWithFlash($listReturn !== '' ? $listReturn : '/c/' . $post['board_slug'], 'Topic removed.');
            }
            $notice = $post['did_delete_reply'] ? 'Reply removed.' : 'This reply is already hidden.';
            if ((int) $post['is_pending'] === 0) {
                $canRestore = $moderation->canModerate($user, (int) $post['board_id'], Cap::POST_RESTORE);
                $notice .= ' ' . ModerationService::replyRestoreNotice($canRestore);
            }
            return $this->redirectToStaffPost($post, $notice, origin: $origin);
        }

        throw new ForbiddenException('You can only delete your own posts.');
    }

    /**
     * @param array<string,mixed> $post post row from findWithContext
     * @param array<string,int|string> $origin readingOrigin(); every caller passes it
     */
    private function redirectToStaffPost(array $post, string $notice, bool $error = false, array $origin = []): Response
    {
        // Approval-held replies have no place in the thread's staff stream.
        if ((int) $post['is_pending'] === 1) {
            return $this->redirectWithFlash($this->threadUrl($post) . ($origin ? '?' . http_build_query($origin) : ''), $notice, error: $error);
        }
        $postId = (int) $post['id'];
        $feedback = 'post-feedback-' . $postId;
        $location = $this->postLocation(
            (int) $post['thread_id'],
            (string) $post['thread_slug'],
            $postId,
            $origin,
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
            $selected = $this->resolveComposeBoard(
                $boards,
                $requested,
                $preferSlug,
                $this->container->get(SettingRepository::class)->defaultComposeBoardId(),
                ($this->composerTags($request, $old, false)['selected'] ?? []) !== [],
            );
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

        // New in a board, or in one of its topics, opens the form for that board
        // and lets the member choose another. The page says which board it was
        // asked for, so that composer.js can ask before it opens an unfinished
        // topic for a different one.
        $namedBoard = $request->method() === 'GET' && !$resuming && !$fixedBoard
            && is_string($requested)
            && in_array(trim($requested), [(string) $selected['slug'], (string) $selected['id']], true);

        $composeReturn = $request->isPost()
            ? $this->localReturn($request, '')
            : self::localPath($request->query('return'), '');
        if ($fixedBoard && $composeReturn === '') {
            $composeReturn = '/c/' . (string) $selected['slug'];
        }

        // New is the only entry on a populated board. Its native form needs the
        // same revision-checked recovery as an explicit fixed-board link, even
        // when the editor never loads. Keep the picker for a draft that needs
        // a destination, and for a device copy that has already changed boards.
        $crossBoardDraft = null;
        if (($fixedBoard || $namedBoard)
            && $this->container->get(FeatureFlags::class)->enabled('server_drafts')) {
            $crossBoardDraft = $this->findCrossBoardServerDraft($user, $boards, (int) $selected['id']);
            if ($namedBoard && $crossBoardDraft !== null
                && (!$crossBoardDraft['eligible'] || $crossBoardDraft['board_id'] === 0)) {
                $crossBoardDraft = null;
            }
        }

        // Carry the native form identity through field correction and board switches.
        // An already claimed identity can only acknowledge the original request.
        $keyRepo = $this->container->get(IdempotencyRepository::class);
        $key = $request->isPost() ? IdempotencyRepository::normalizeRawKey($request->input('idempotency_key')) : null;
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
            'compose_boards' => $fixedBoard || $crossBoardDraft !== null ? null : $boards,
            'compose_return' => $composeReturn,
            'fixed_board' => $fixedBoard,
            'named_board' => $namedBoard,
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
                    ? 'Only administrators can open a topic here.'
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
            'updated_at' => $eligible ? $draft['updated_at'] : null,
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
    private function resolveComposeBoard(array $boards, mixed $requested, bool $preferSlug, ?int $defaultBoardId = null, bool $wantsTags = false): ?array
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
        return $this->defaultComposeBoard($boards, $defaultBoardId, $wantsTags);
    }

    /**
     * With no board requested, start on the configured board when this member
     * can post there; otherwise on the first open board that takes tags, the
     * first open board, the first private board with the members' posting
     * floor that takes tags, the first such private board, then any postable
     * board. An open board is public with the members' floor, so every member
     * can see it and post there, and no private board is chosen while an open
     * one is available. Staff-only rooms such as Announcements come last, so
     * an administrator who has not chosen a default is never dropped there.
     *
     * A tag prefill from Discussions or a tag page first tries the configured
     * board and then the first open board, each only where this member can use
     * tags. It never moves the topic to a private or staff-only board.
     *
     * @param list<array<string,mixed>> $boards
     * @return array<string,mixed>|null
     */
    private function defaultComposeBoard(array $boards, ?int $configured, bool $wantsTags = false): ?array
    {
        $isConfigured = static fn (array $b): bool => $configured !== null && (int) $b['id'] === $configured;
        $membersFloor = static fn (array $b): bool => (string) ($b['post_min_role'] ?? 'user') === 'user';
        $open = static fn (array $b): bool => $membersFloor($b) && (string) ($b['visibility'] ?? 'public') === 'public';
        $tiers = [
            $isConfigured,
            static fn (array $b): bool => $open($b) && !empty($b['tags_enabled']),
            $open,
            static fn (array $b): bool => $membersFloor($b) && !empty($b['tags_enabled']),
            $membersFloor,
            static fn (array $b): bool => true,
        ];
        if ($wantsTags) {
            array_unshift(
                $tiers,
                static fn (array $b): bool => !empty($b['can_tag']) && $isConfigured($b),
                static fn (array $b): bool => !empty($b['can_tag']) && $open($b),
            );
        }
        foreach ($tiers as $matches) {
            foreach ($boards as $board) {
                if (!empty($board['can_post']) && $matches($board)) {
                    return $board;
                }
            }
        }
        return null;
    }
}
