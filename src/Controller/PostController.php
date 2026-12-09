<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\FeatureFlags;
use App\Core\ForbiddenException;
use App\Core\NotFoundException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Domain\User;
use App\Repository\BoardMemberRepository;
use App\Repository\BoardRepository;
use App\Repository\PostRepository;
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
            foreach (['board', 'tag', 'tags', 'return'] as $key) {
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

        return $this->view('compose', $this->composeViewModel($user, $request, [], $this->resumedDraftValues($request, '/threads')));
    }

    /** @param array<string,string> $params */
    public function createThread(Request $request, array $params): Response
    {
        $user = $this->requireUser();
        $this->container->get(\App\Service\RateLimitService::class)->enforce('post', $request, $user);
        $posting = $this->container->get(PostingService::class);

        try {
            $result = $posting->createThread($user, $request->allInput() + ['ip' => $request->ip()]);
        } catch (ValidationException $e) {
            return $this->view('compose', $this->composeViewModel($user, $request, $e->errors, $e->old), 422);
        }

        $this->discardServerDraftFor($user, $request->path());
        $this->awardBadges($user->id());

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
            $postId = $posting->reply($user, $threadId, $input);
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

        $this->discardServerDraftFor($user, $request->path());
        $this->awardBadges($user->id());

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
        } catch (ValidationException $e) {
            $post = $this->container->get(PostRepository::class)->findWithContext($postId);
            if ($post === null) {
                throw new NotFoundException('Post not found.');
            }
            // Re-render the thread (on the page containing the post) with this
            // post's edit form re-opened and the rejected text + error preserved,
            // instead of redirecting to the thread and dropping the typed edit —
            // symmetric with the reply re-render (renderThread + reply_old).
            // Loaded through the shared read gate (spec §1).
            $thread = $this->container->get(ThreadReadService::class)->loadForUser($user, (int) $post['thread_id']);
            return (new ThreadController($this->container))->renderThread($request, $thread, [
                'edit_post_id' => $postId,
                'edit_old' => (string) $request->post('body', ''),
                'edit_error' => $e->first(),
            ])->withStatus(422);
        }

        return $this->redirect($this->postLocation((int) $post['thread_id'], (string) $post['thread_slug'], $postId));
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
    ): array {
        $boards = $this->composeBoards($user);
        // Header/picker links name a slug with ?board=; a submitted board_id
        // and its 422 replay always name an ID. Keep numeric slugs distinct.
        $preferSlug = !array_key_exists('board_id', $old) && $request->input('board') !== null;
        $requested = array_key_exists('board_id', $old)
            ? $old['board_id']
            : $request->input('board', $request->input('board_id'));
        $resuming = $request->method() === 'GET'
            && ($request->query('draft') !== null || $request->query('resume') === 'local');
        $missingDestination = $resuming && ($requested === null || $requested === '');
        $selected = $this->resolveComposeBoard($boards, $requested, $preferSlug);
        if ($resuming && !$missingDestination
            && ($selected === null || empty($selected['can_post']) || !is_scalar($requested)
                || ($preferSlug ? (string) $requested !== (string) $selected['slug'] : (string) $requested !== (string) $selected['id']))) {
            throw new NotFoundException('Draft destination is unavailable.');
        }
        if ($selected === null) {
            throw new ForbiddenException('There are no boards you can post in.');
        }
        if ($missingDestination || empty($selected['allow_anonymous'])) { unset($old['is_anonymous']); }

        $composeReturn = $request->isPost()
            ? $this->localReturn($request, '')
            : self::localPath($request->query('return'), '');

        $tags = $this->composerTags($request, $old);
        $viewModel = [
            'errors' => $errors,
            'old' => $old,
            'composer_tags' => $tags,
            'compose_tag_query' => $tags['query'] ?? [],
            'boards' => $boards,
            'compose_boards' => $boards,
            'compose_return' => $composeReturn,
            'selected_board' => $missingDestination ? 0 : (int) $selected['id'],
            'selected_board_row' => $selected,
            'draft_board_missing' => $missingDestination,
            'show_avatars' => (bool) $this->container->get(PreferenceService::class)
                ->reading($user->id())['show_avatars'],
        ];
        if ($request->isPost()) {
            $query = ['board' => (string) $selected['slug']];
            if ($composeReturn !== '') { $query['return'] = $composeReturn; }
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
        }
        if ($slugMatch !== null && !empty($slugMatch['can_post'])) {
            return $slugMatch;
        }
        // A listed but unpostable slug falls back; it must not be reinterpreted
        // as another board's ID. Legacy ?board=ID still works without a slug match.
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
