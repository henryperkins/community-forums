<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\Config;
use App\Core\Container;
use App\Core\FeatureFlags;
use App\Core\Flash;
use App\Core\ForbiddenException;
use App\Core\HttpException;
use App\Core\NotFoundException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Core\View;
use App\Domain\User;
use App\Repository\PostRepository;
use App\Repository\ServerDraftRepository;
use App\Repository\TagRepository;
use App\Security\Cap;
use App\Security\Session;
use App\Service\ModerationService;
use App\Service\PreferenceService;
use App\Service\ThreadReadService;
use App\Support\ComposerDraft;
use App\Support\TagFilter;

/**
 * Base controller: thin helpers for resolving services, rendering views,
 * redirecting, and enforcing auth. Controllers stay free of wiring.
 */
abstract class Controller
{
    public function __construct(protected Container $container)
    {
    }

    protected function request(): Request
    {
        return $this->container->get('request');
    }

    protected function session(): Session
    {
        return $this->container->get(Session::class);
    }

    protected function flash(): Flash
    {
        return $this->container->get(Flash::class);
    }

    protected function config(): Config
    {
        return $this->container->get(Config::class);
    }

    protected function currentUser(): ?User
    {
        return $this->session()->user();
    }

    /** Default destination after a successful authentication journey. */
    protected function authenticatedHome(): string
    {
        return '/inbox';
    }

    /** @param array<string,mixed> $data */
    protected function view(string $template, array $data = [], int $status = 200): Response
    {
        $html = $this->container->get(View::class)->render($template, $data);
        return Response::html($html, $status);
    }

    protected function redirect(string $to, int $status = 303): Response
    {
        return Response::redirect($to, $status);
    }

    /**
     * Exclude a response from indexing — admin consoles and credential/
     * invitation-bearing surfaces (PHASE_5_PLAN §103). Hoisted here from nine
     * per-console copies (Inc 8 deferred follow-up, resolved Inc 9).
     */
    protected function noindex(Response $response): Response
    {
        return $response->header('X-Robots-Tag', 'noindex');
    }

    protected function redirectWithFlash(string $to, string $message, ?string $target = null, bool $error = false): Response
    {
        $this->flash()->add($message, $target, $error);
        return $this->redirect($to);
    }

    /** A posted `return` path, if it is local; $default otherwise. */
    protected function localReturn(Request $request, string $default): string
    {
        return self::localPath($request->post('return'), $default);
    }

    /**
     * Recover a topic tool on the originating page. A review or a 422 must
     * pass the same read gate as a fresh GET before showing any content.
     * @param array<string,mixed> $extra
     */
    protected function renderThreadTool(Request $request, int $threadId, array $extra, int $status = 422): Response
    {
        $thread = $this->container->get(ThreadReadService::class)->loadForUser($this->currentUser(), $threadId);
        $extra['render_page'] = max(1, $request->int('page', 1));
        return (new ThreadController($this->container))->renderThread($request, $thread, $extra)->withStatus($status);
    }

    /** Only accept page and reading context on this same canonical topic. */
    protected function threadPageReturn(Request $request, string $topicUrl): string
    {
        $path = explode('#', $this->localReturn($request, $topicUrl), 2)[0];
        return explode('?', $path, 2)[0] === $topicUrl ? $path : $topicUrl;
    }

    /** Allow the originating page/query for this topic and supply the action's own anchor. */
    protected function threadActionReturn(Request $request, string $topicUrl, string $anchor): string
    {
        return $this->threadPageReturn($request, $topicUrl) . '#' . $anchor;
    }

    /**
     * The topic head's feedback slot, when the posted return asks for it: Star,
     * Watch and Inbox visibility live in the head and report beside it. The
     * Topic tools anchor is accepted as well, because a page loaded while those
     * controls were in the drawer still posts it. Any other return (a list, the
     * Inbox) has no slot and gets the page's own message.
     */
    protected function topicHeadFeedback(Request $request, int $threadId): ?string
    {
        $fragment = explode('#', $this->localReturn($request, ''), 2)[1] ?? '';
        $slot = 'topic-head-feedback-' . $threadId;

        return in_array($fragment, [$slot, 'topic-tools-' . $threadId], true) ? $slot : null;
    }

    /**
     * $path if it is local, $default otherwise. Browsers strip tab and newline
     * from a Location before resolving it, so "/<TAB>/evil" is "//evil":
     * control characters, spaces and backslashes are refused anywhere, not just
     * after the first slash. Public so MfaService, which carries a sign-in's
     * next path across the second step, holds it to the same rule.
     */
    public static function localPath(mixed $path, string $default): string
    {
        if (is_string($path)
            && preg_match('#^/(?!/)#', $path) === 1
            && preg_match('/[\x00-\x20\x7F\\\\]/', $path) !== 1) {
            return $path;
        }

        return $default;
    }

    /** @return array{delete:bool,restore:bool} Controls the deleted stubs in a reader's paginated stream. */
    protected function postModerationPermissions(?User $user, int $boardId): array
    {
        if ($user === null) {
            return ['delete' => false, 'restore' => false];
        }
        $moderation = $this->container->get(ModerationService::class);
        return [
            'delete' => $moderation->canModerate($user, $boardId, Cap::POST_DELETE_ANY),
            'restore' => $moderation->canModerate($user, $boardId, Cap::POST_RESTORE),
        ];
    }

    /**
     * Canonical location of a post within its thread, including the page it
     * falls on, so a no-JS redirect after a write lands on the right page and
     * its #anchor resolves (a paginated thread otherwise dropped the viewer on
     * page 1 where the anchor doesn't exist). Uses the viewer's own
     * posts-per-page preference — the same pagination the thread render uses —
     * falling back to the site default for guests.
     *
     * @param bool|\Closure():bool $includeDeleted For live targets a caller can defer
     *     resolving moderation rights until deleted stubs could affect the page.
     */
    protected function postLocation(
        int $threadId,
        string $slug,
        int $postId,
        array $query = [],
        bool|\Closure $includeDeleted = false,
        ?string $anchor = null,
    ): string {
        $user = $this->currentUser();
        $perPage = $user !== null
            ? $this->container->get(PreferenceService::class)->postsPerPage($user->id())
            : (int) $this->config()->get('pagination.posts_per_page', 20);
        $posts = $this->container->get(PostRepository::class);
        // For a live post the staff stream gives an upper bound. If even that
        // fits on page one, the public stream resolves to the same anchor.
        $deferred = $includeDeleted instanceof \Closure;
        $page = $posts->pageOfPost($threadId, $postId, $perPage, $deferred || $includeDeleted);
        if ($deferred && $page > 1 && !$includeDeleted()) {
            $page = $posts->pageOfPost($threadId, $postId, $perPage);
        }
        if ($page > 1) {
            $query = ['page' => $page] + $query;
        }
        return '/t/' . $threadId . '-' . $slug . ($query ? '?' . http_build_query($query) : '') . '#' . ($anchor ?? 'p' . $postId);
    }

    /** @return array{from_board: int, board_page: int}|array{} */
    protected function boardOrigin(Request $request, int $boardId): array
    {
        $source = $request->isPost() ? $request->post(...) : $request->query(...);
        $from = $source('from_board');
        $page = $source('board_page');
        if (!(is_int($from) || is_string($from)) || (string) $from !== (string) $boardId
            || !(is_int($page) || is_string($page)) || !ctype_digit((string) $page)) {
            return [];
        }
        $page = filter_var($page, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        return $page === false ? [] : ['from_board' => $boardId, 'board_page' => $page];
    }

    /**
     * The Discussions list a topic was opened from, when it is safe to send the
     * reader back there: a local URL whose path is /discussions or one tag page.
     * Read from the form on a POST and from the query on a GET, as
     * boardOrigin() is, so every covered write keeps it. The fragment is dropped.
     */
    protected function discussionReturn(Request $request): string
    {
        // Topic tools use return for the topic URL itself. Keep the list
        // origin separate on those forms and validate either form identically.
        $return = $request->isPost()
            ? ($request->post('discussion_return') ?? $request->post('return'))
            : $request->query('return');
        $url = explode('#', self::localPath($return, ''), 2)[0];
        $path = explode('?', $url, 2)[0];
        return $path === '/discussions' || preg_match('~^/tags/[a-z0-9-]+$~D', $path) === 1 ? $url : '';
    }

    /**
     * boardOrigin() plus the Discussions return: everything a topic's links,
     * forms and redirects carry so Back leads where the reader came from.
     *
     * @return array<string,int|string>
     */
    protected function readingOrigin(Request $request, int $boardId): array
    {
        $return = $this->discussionReturn($request);
        return $this->boardOrigin($request, $boardId) + ($return !== '' ? ['return' => $return] : []);
    }

    protected function discardServerDraftFor(User $user, string $contextKey, ?string $requestFingerprint = null, bool $replay = false): void
    {
        $rawKey = \App\Repository\IdempotencyRepository::normalizeRawKey($this->request()->input('idempotency_key'));
        if ($rawKey !== null) {
            $this->container->get(Session::class)->completeComposerSubmission(
                $contextKey,
                $rawKey,
                $requestFingerprint,
            );
        }
        // A replay without a known draft revision cannot retire a later
        // copy. A discussion submitted without a key cannot claim a draft.
        if ($requestFingerprint !== null && ($rawKey === null || ($replay && $this->request()->str('draft_source') === ''))) {
            return;
        }
        if (!$this->container->get(FeatureFlags::class)->enabled('server_drafts')) {
            return;
        }
        try {
            $body = $this->request()->input('body');
            $title = $this->request()->input('title');
            if (is_string($body)) {
                $this->container->get(ServerDraftRepository::class)->discardSubmitted(
                    $user->id(), str_replace('%', '~', rawurlencode($contextKey)), $body, is_string($title) ? $title : null,
                    $this->request()->allInput(), $requestFingerprint,
                );
            }
        } catch (ValidationException) {
            // Best-effort cleanup only. Successful writes should not fail if the
            // draft surface cannot be trimmed.
        }
    }

    /** Read-only prefill; the destination's ordinary board/conversation gates still run. */
    protected function resumedDraftValues(Request $request, string $context): array
    {
        if ($request->query('draft') === null || $request->method() !== 'GET') { return []; }
        if (!$this->container->get(FeatureFlags::class)->enabled('server_drafts')) { throw new NotFoundException('Draft not found.'); }
        $user = $this->requireUser();
        $draft = $this->container->get(ServerDraftRepository::class)->findForUser($request->int('draft', 0), $user->id());
        if ($draft === null || \App\Support\ComposerDraft::context($draft) !== $context) { throw new NotFoundException('Draft not found.'); }
        return \App\Support\ComposerDraft::values($draft);
    }

    /**
     * Draft selections, including an explicit empty set, take precedence over URL suggestions.
     * Options come Primary first, each with its alias slugs for the picker's search. A caller
     * that needs only the canonical prefill query passes $withOptions = false, which reads
     * no tag or alias list.
     */
    protected function composerTags(Request $request, array $old = [], bool $withOptions = true): array
    {
        if (!$this->container->get(FeatureFlags::class)->enabled('tags')) { return []; }
        $tags = $this->container->get(TagRepository::class);
        $selected = ComposerDraft::tagIds($old['tag_ids'] ?? []);
        $prefill = [];
        if (!$request->isPost() && !array_key_exists('tag_ids', $old)) {
            $filter = TagFilter::resolve($tags, $request->str('tag'), $request->str('tags'), ignoreMissing: true);
            $selected = array_map('strval', $filter->ids());
            $prefill = $filter->query();
        }
        $options = [];
        if ($withOptions) {
            $options = $tags->allEnabledOrdered();
            $aliases = $tags->aliasesForTags(array_map('intval', array_column($options, 'id')));
            foreach ($options as &$option) {
                $option['aliases'] = array_column($aliases[(int) $option['id']] ?? [], 'slug');
            }
            unset($option);
        }
        return ['options' => $options, 'selected' => $selected, 'query' => $prefill];
    }

    /** Require an authenticated user, otherwise bounce to the login page. */
    protected function requireUser(): User
    {
        $user = $this->currentUser();
        if ($user === null) {
            $next = $this->request()->path();
            throw new HttpException(302, 'Please log in to continue.', '/login?next=' . rawurlencode($next));
        }
        return $user;
    }

    protected function requireAdmin(): User
    {
        $user = $this->requireUser();
        if (!$user->isAdmin()) {
            throw new ForbiddenException('Administrator access required.');
        }
        return $user;
    }

    /**
     * Existence-hiding gate for the moderation-queue family (reports AND
     * approvals — the P2-08 rollback lever must kill both together, round-2
     * audit finding 7 / ADR 0023): flag off ⇒ the routes read as absent.
     */
    protected function requireModerationQueue(): void
    {
        if (!$this->container->get(FeatureFlags::class)->enabled('moderation_queue')) {
            throw new NotFoundException('Not found.');
        }
    }

    /**
     * Revoke every other session for the user, keeping the current one. Called
     * after a credential change so a parallel or hijacked session cannot survive
     * (USER §3.3).
     */
    protected function revokeOtherSessionsFor(User $user): void
    {
        $current = $this->session()->currentSessionId();
        if ($current !== null) {
            $this->container->get(\App\Repository\SessionRepository::class)
                ->revokeOthersForUser($user->id(), $current);
        }
    }
}
