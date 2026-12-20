<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\FeatureFlags;
use App\Core\Request;
use App\Core\Response;
use App\Domain\User;
use App\Repository\BoardMemberRepository;
use App\Repository\PostRepository;
use App\Repository\ReactionRepository;
use App\Repository\ReportRepository;
use App\Repository\SettingRepository;
use App\Repository\SubscriptionRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadRepository;
use App\Repository\ThreadUserRepository;
use App\Security\AuthorityGate;
use App\Security\BoardPolicy;
use App\Security\Cap;
use App\Security\WriteGate;
use App\Service\PreferenceService;
use App\Service\TagService;
use App\Service\CommunityMemoryService;
use App\Service\ContentReferenceService;
use App\Service\CustomEmojiService;
use App\Service\LinkPreviewService;
use App\Service\ModerationService;
use App\Service\PollService;
use App\Service\PostingService;
use App\Service\ReactionService;
use App\Service\SinceLastReadContextService;
use App\Service\SolvedAnswerService;
use App\Service\ThreadReadService;
use App\Service\TitleService;
use App\Service\ThreadWorkflowService;
use App\Service\ThreadIntelligence\ThreadIntelligenceViewService;
use App\Support\Markdown;

/**
 * A thread (conversation): the paginated post stream plus the reply composer or
 * the guest join-bar. Canonical-URL 301s keep /t/{id} and stale slugs tidy.
 */
final class ThreadController extends Controller
{
    /** @param array<string,string> $params */
    public function show(Request $request, array $params): Response
    {
        $id = (int) ($params['id'] ?? 0);
        $redirectTarget = $this->container->get(ThreadRepository::class)->redirectTarget($id);
        if ($redirectTarget !== null) {
            if ($request->query('draft') !== null || $request->query('resume') === 'local') {
                throw new \App\Core\NotFoundException('Draft destination is unavailable.');
            }
            // A public topic can be merged into a private board. Check the
            // current audience before sending even the destination slug.
            $target = $this->loadReadableThread((int) $redirectTarget['id']);
            return $this->redirect('/t/' . (int) $target['id'] . '-' . $target['slug'], 301)
                ->header('Cache-Control', 'private, no-store');
        }
        $thread = $this->loadReadableThread($id);

        // Canonicalise the URL (id+slug) for SEO and consistency.
        $expectedSlug = (string) $thread['slug'];
        $givenSlug = $params['slug'] ?? null;
        if ($givenSlug !== $expectedSlug) {
            $query = '';
            if ($request->query('page') !== null) {
                $query = '?page=' . max(1, $request->int('page', 1));
            } elseif ((string) $request->query('unread', '') === '1') {
                $query = '?unread=1';
            }
            if ($request->query('draft') !== null) { $query .= ($query === '' ? '?' : '&') . 'draft=' . $request->int('draft', 0); }
            if ($request->query('resume') === 'local') { $query .= ($query === '' ? '?' : '&') . 'resume=local'; }
            $origin = $this->readingOrigin($request, (int) $thread['board_id']);
            if ($origin) { $query .= ($query === '' ? '?' : '&') . http_build_query($origin); }
            return $this->redirect('/t/' . $id . '-' . $expectedSlug . $query, 301);
        }

        return $this->renderThread($request, $thread);
    }

    /**
     * Render a thread page. Reused by PostController when a reply fails
     * validation so the typed text is preserved.
     *
     * @param array<string,mixed> $thread thread joined with board (findWithBoard)
     * @param array<string,mixed> $extra reply_errors / reply_old to repopulate
     */
    public function renderThread(Request $request, array $thread, array $extra = []): Response
    {
        $user = $this->currentUser();
        $prefSvc = $this->container->get(PreferenceService::class);
        $perPage = $user !== null
            ? $prefSvc->postsPerPage($user->id())
            : (int) $this->config()->get('pagination.posts_per_page', 20);
        // Reading display prefs (P3-01): avatar / signature / reaction visibility.
        $reading = $user !== null ? $prefSvc->reading($user->id()) : $prefSvc->readingDefaults();
        $postRepo = $this->container->get(PostRepository::class);
        $markdown = $this->container->get(Markdown::class);

        // Deleted-reply stubs (ADMIN §3.3): viewers who can delete or restore on
        // this board read the staff variant that keeps soft-deleted rows in the
        // stream as restorable stubs. Computed before the page query because the
        // count (and so pagination) differs between the two views.
        ['delete' => $canDeletePosts, 'restore' => $canRestorePosts] = $this->postModerationPermissions($user, (int) $thread['board_id']);
        $includeDeleted = $canDeletePosts || $canRestorePosts;

        $total = $postRepo->countByThread((int) $thread['id'], $includeDeleted);
        $pages = max(1, (int) ceil($total / $perPage));
        // Which page opens, in precedence order. Page-less topic permalinks always
        // mean page 1; resuming at the first unread reply requires explicit
        // ?unread=1 intent. Fragments never reach PHP, so a legacy /t/...#pID must
        // remain a reliable page-one permalink.
        //
        //  1. render_page         a failed POST re-renders its originating page
        //  2. ?page=N            the reader asked for it
        //  3. edit_post_id       a failed inline edit re-renders the page that holds
        //                        the edited post, so its re-opened form (with the
        //                        rejected text) is on screen
        //  4. page 1
        //
        // Resolve the unread location before markRead() even for an explicit page:
        // it supplies the visible boundary marker as well as the redirect target.
        $editPostId = (int) ($extra['edit_post_id'] ?? $extra['wiki_edit_post_id'] ?? 0);
        $renderPage = (int) ($extra['render_page'] ?? 0);
        $origin = $this->boardOrigin($request, (int) $thread['board_id']);
        $firstUnread = $this->firstUnreadLocation($thread, $user, $postRepo, $perPage, $includeDeleted);
        if (
            $request->method() === 'GET'
            && (string) $request->query('unread', '') === '1'
            && $request->query('page') === null
            && $firstUnread !== null
        ) {
            // The divider above the first unread reply is the target, not the
            // reply: html's scroll padding then sets the divider (and Catch me up
            // after it) clear of the sticky bar instead of under it.
            return $this->redirect(
                '/t/' . (int) $thread['id'] . '-' . (string) $thread['slug']
                . '?' . http_build_query(['page' => $firstUnread['page']] + $this->readingOrigin($request, (int) $thread['board_id'])) . '#first-unread',
            );
        }

        if ($renderPage > 0) {
            $page = min($pages, max(1, $renderPage));
        } elseif ($request->query('page') !== null) {
            $page = min($pages, max(1, $request->int('page', 1)));
        } elseif ($editPostId > 0) {
            $page = min($pages, max(1, $postRepo->pageOfPost((int) $thread['id'], $editPostId, $perPage, $includeDeleted)));
        } else {
            $page = 1;
        }
        // The head's way to the first unread reply (thread-view audit U5): the
        // divider when it is on this page, ?unread=1 (which lands on it) when it
        // is on a later one. An earlier page is not offered, because rendering
        // this page moves the read position past it.
        $jumpToUnread = null;
        if ($firstUnread !== null && (int) $firstUnread['page'] === $page) {
            $jumpToUnread = '#first-unread';
        } elseif ($firstUnread !== null && (int) $firstUnread['page'] > $page) {
            $jumpToUnread = '/t/' . (int) $thread['id'] . '-' . rawurlencode((string) $thread['slug'])
                . '?' . http_build_query(['unread' => 1] + $this->readingOrigin($request, (int) $thread['board_id']));
        }

        $posts = $postRepo->listByThread((int) $thread['id'], $perPage, ($page - 1) * $perPage, $includeDeleted);
        $titleService = $this->container->get(TitleService::class);
        foreach ($posts as &$post) {
            if (trim((string) ($post['body_html'] ?? '')) === '') {
                $post['body_html'] = $markdown->render((string) $post['body'], ['link_mentions' => true]);
            }
            $post['author_title_label'] = (int) ($post['is_anonymous'] ?? 0) === 1
                ? null
                : $titleService->resolve(
                    isset($post['author_title']) ? (string) $post['author_title'] : null,
                    (int) ($post['author_reputation'] ?? 0),
                );
            $post['is_first_unread'] = $firstUnread !== null
                && (int) $post['id'] === $firstUnread['post_id'];
        }
        unset($post);

        // Topic-header participant stack (§5.1): the distinct visible authors, capped
        // to a handful of monograms with a "+N" overflow. Anonymous posters are
        // excluded by the repository so the stack can never deanonymise a masked author.
        $participants = $postRepo->participantsForThread((int) $thread['id'], 5);
        $participantCount = $postRepo->participantCountForThread((int) $thread['id']);

        $isMember = $user !== null
            && $this->container->get(BoardMemberRepository::class)->isMember((int) $thread['board_id'], $user->id());
        $locked = (int) $thread['is_locked'] === 1;
        // Shared for both posting-floor sites below (reply gate + tag member arm)
        // so a custom role's core.post.create/core.thread.tag grant is honored
        // under enforce (Phase 5 Inc 6 Task 5) without re-fetching from the container.
        $policy = $this->container->get(BoardPolicy::class);
        $gate = $this->container->get(AuthorityGate::class);
        $canReply = $user !== null
            && empty($thread['board_is_archived'])
            && $this->container->get(WriteGate::class)->canWrite($user)
            && $gate->allows(
                fn (): bool => $policy->canPost(
                    ['visibility' => $thread['board_visibility'], 'post_min_role' => $thread['board_post_min_role'] ?? 'user', 'is_archived' => $thread['board_is_archived'] ?? 0],
                    $user,
                    $isMember,
                ),
                $user,
                Cap::POST_CREATE,
                ['board_id' => (int) $thread['board_id']],
                'ThreadController::renderThread',
            )
            && !$locked;
        if (!$canReply && $request->method() === 'GET'
            && ($request->query('draft') !== null || $request->query('resume') === 'local')) {
            throw new \App\Core\NotFoundException('Draft destination is unavailable.');
        }

        // Engagement: grouped reaction counts for the visible posts, the
        // viewer's own reactions, the star state, and advancing the read
        // position to the newest post shown on this page (P2-01/P2-02).
        $featureFlags = $this->container->get(FeatureFlags::class);
        $engagement = (bool) $featureFlags->enabled('engagement');
        $automatedContext = (bool) $featureFlags->enabled('automated_context');
        $postIds = array_map(static fn (array $p): int => (int) $p['id'], $posts);
        $reactionRepo = $this->container->get(ReactionRepository::class);
        $reactionCounts = $engagement ? $reactionRepo->countsForPosts($postIds) : [];
        $myReactions = [];
        $reactionReactors = [];
        $isStarred = false;
        $referenceCards = [];
        $linkPreviewCards = [];
        $sinceLastReadContext = null;
        $reactionImages = $featureFlags->enabled('custom_emoji')
            ? $this->container->get(CustomEmojiService::class)->reactionImages()
            : [];
        $allowedEmoji = array_merge(ReactionService::ALLOWED, array_keys($reactionImages));

        if ($featureFlags->enabled('content_references')) {
            $referenceCards = $this->container->get(ContentReferenceService::class)->cardsForSources('post', $postIds, $user);
        }
        if ($featureFlags->enabled('link_previews')) {
            // Posts whose previews this viewer may take down or restore: their
            // own, plus every post on the board for someone who can moderate it.
            // Removed rows are only returned for these, so nobody else can tell
            // a card was ever there.
            $manageablePostIds = [];
            if ($user !== null && $this->container->get(WriteGate::class)->canWrite($user)) {
                $manageablePostIds = $canDeletePosts
                    ? $postIds
                    : array_values(array_map(
                        static fn (array $p): int => (int) $p['id'],
                        array_filter($posts, static fn (array $p): bool => (int) ($p['user_id'] ?? 0) === $user->id()),
                    ));
            }
            $linkPreviewCards = $this->container->get(LinkPreviewService::class)
                ->cardsForSources('post', $postIds, $manageablePostIds);
        }
        if ($user !== null && $automatedContext) {
            $sinceLastReadContext = $this->container->get(SinceLastReadContextService::class)
                ->forThread($user->id(), (int) $thread['id']);
        }

        if ($user !== null) {
            $tuRepo = $this->container->get(ThreadUserRepository::class);
            if ($engagement) {
                $myReactions = $reactionRepo->userReactionsForPosts($user->id(), $postIds);
                // Names appear only in a writer's tips; others skip the read.
                $reactionReactors = $this->container->get(WriteGate::class)->canWrite($user)
                    ? $reactionRepo->reactorsForPosts($user->id(), array_keys($reactionCounts))
                    : [];
                $isStarred = $tuRepo->isStarred($user->id(), (int) $thread['id']);
            }
            if (($engagement || $automatedContext) && $request->method() === 'GET' && $posts !== []) {
                $livePosts = array_values(array_filter(
                    $posts,
                    static fn (array $post): bool => (int) ($post['is_deleted'] ?? 0) === 0
                        && (int) ($post['is_pending'] ?? 0) === 0,
                ));
                if ($livePosts !== []) {
                    $lastVisiblePost = $livePosts[array_key_last($livePosts)];
                    $tuRepo->markRead($user->id(), (int) $thread['id'], (int) $lastVisiblePost['id']);
                }
            }
        }

        if ($sinceLastReadContext !== null) {
            $threadUrl = '/t/' . (int) $thread['id'] . '-' . (string) $thread['slug'];
            $contextPages = $postRepo->pagesOfPosts(
                (int) $thread['id'],
                array_column($sinceLastReadContext['items'], 'post_id'),
                $perPage,
                $includeDeleted,
            );
            foreach ($sinceLastReadContext['items'] as &$item) {
                $targetPage = $contextPages[(int) $item['post_id']];
                if ($targetPage === $page) {
                    $item['url'] = '#p' . (int) $item['post_id'];
                    continue;
                }
                $item['url'] = $threadUrl . ($targetPage > 1 ? '?page=' . $targetPage : '') . '#p' . (int) $item['post_id'];
            }
            unset($item);
        }

        $canWriteUser = $user !== null
            && $this->container->get(WriteGate::class)->canWrite($user);
        $boardArchived = !empty($thread['board_is_archived']);
        $canChangeTopic = $canWriteUser && !$boardArchived;
        $canRestoreAfterUnarchive = $canRestorePosts && $canWriteUser;
        $canRestoreReplies = $canRestoreAfterUnarchive && !$boardArchived;
        // What a locked topic still lets this reader do (thread-view audit U10,
        // owner decision 2): a member who cannot moderate the board may react,
        // and the notice says so; a moderator or a guest reads the plain sentence.
        $lockNotice = null;
        if ($canWriteUser) {
            $boardId = (int) $thread['board_id'];
            $posting = $this->container->get(PostingService::class);
            $archiveMessage = $boardArchived ? 'This board is archived and is read-only.' : null;
            $lockMessage = $archiveMessage === null ? $posting->lockedTopicError($user, $boardId, $locked) : null;
            $closedMessage = $archiveMessage ?? $lockMessage;
            if ($lockMessage !== null) {
                $lockNotice = $engagement && $reading['show_reactions']
                    ? 'This topic is locked. You can still react, but replies, edits and deletions are closed.'
                    : 'This topic is locked. Replies, edits and deletions are closed.';
            }
            $editWindow = (int) ($thread['board_edit_window_seconds'] ?? 0);
            foreach ($posts as &$post) {
                if (!$user->owns((int) $post['user_id']) || !empty($post['is_deleted'])) {
                    continue;
                }
                $post['owner_edit_block'] = $closedMessage;
                if ($closedMessage === null && $editWindow > 0) {
                    $post['owner_edit_block'] = $posting->editWindowError($user, $boardId, $editWindow, (string) $post['created_at']);
                }
                $post['owner_delete_block'] = $closedMessage;
                if ($closedMessage === null && !empty($post['is_op']) && $postRepo->hasOtherParticipants((int) $thread['id'], $user->id())) {
                    $post['owner_delete_block'] = 'Ask a moderator to remove this topic.';
                }
            }
            unset($post);
        }
        // A post the reader has already reported says so in its menu and offers no
        // second form (thread-view audit U13). Only a writer is offered Report, so
        // only a writer is looked up.
        $reportedPostIds = [];
        if ($canWriteUser && $featureFlags->enabled('moderation_queue')) {
            $reportedPostIds = array_fill_keys(
                $this->container->get(ReportRepository::class)->openPostIdsFor($user->id(), $postIds),
                true,
            );
        }
        // The moderation TOOLBAR must never gate an individual button on a coarse
        // "is a moderator" flag (Phase 5 Inc 6 Task 4b): a custom role holding only
        // one capability key must still see only its own control. Each button below
        // gets its own canModerate() check against its specific key; under
        // legacy/shadow mode AuthorityGate ignores the key entirely, so every
        // per-action flag collapses back to the same coarse boolean and an existing
        // board moderator/admin keeps seeing every control exactly as before (see
        // AuthorityGate::allows()).
        $canPin = $canChangeTopic
            && $this->container->get(ModerationService::class)->canModerate($user, (int) $thread['board_id'], Cap::THREAD_PIN);
        $canLock = $canChangeTopic
            && $this->container->get(ModerationService::class)->canModerate($user, (int) $thread['board_id'], Cap::THREAD_LOCK);
        // Destinations for the Topic-tools "Move to board" control (ADMIN §3.3):
        // an admin may target any unarchived board; a scoped moderator only the
        // boards they moderate for core.thread.move. The service still enforces
        // authority over BOTH ends of the move regardless of this list.
        $canMove = $canChangeTopic
            && $this->container->get(ModerationService::class)->canModerate($user, (int) $thread['board_id'], Cap::THREAD_MOVE);
        $moveBoards = [];
        if ($canMove) {
            $moveBoards = $this->container->get(ModerationService::class)
                ->moveDestinations($user, (int) $thread['board_id']);
        }
        $canSplitMerge = $canChangeTopic && $this->container->get(FeatureFlags::class)->enabled('split_merge')
            && $this->container->get(ModerationService::class)->canModerate($user, (int) $thread['board_id'], Cap::THREAD_SPLIT_MERGE);
        // $canDeletePosts / $canRestorePosts are computed above the page query —
        // they also select the staff (with-deleted) post list variant.

        // Accepted-answer ("solved") state (P2-09). The OP or a board moderator
        // may accept/clear an answer; everyone sees the accepted marker. The
        // moderator arm keys on core.thread.mark_solved — the exact capability
        // SolvedAnswerService::authorize enforces on the write path — not the
        // coarse delete_any flag, so a per-action deputy never sees an Accept
        // control their key cannot exercise (review V3). The OP arm below covers
        // the owner half of this dual-path capability.
        $community = (bool) $this->container->get(FeatureFlags::class)->enabled('community');
        $acceptedPostId = $thread['accepted_answer_post_id'] !== null ? (int) $thread['accepted_answer_post_id'] : null;
        $acceptedAnswerUrl = null;
        if ($acceptedPostId !== null) {
            $answer = $postRepo->find($acceptedPostId);
            if ($answer !== null && (int) $answer['thread_id'] === (int) $thread['id']
                && !(int) $answer['is_pending'] && ($includeDeleted || !(int) $answer['is_deleted'])) {
                $answerPage = $postRepo->pageOfPost((int) $thread['id'], $acceptedPostId, $perPage, $includeDeleted);
                $acceptedAnswerUrl = '/t/' . $thread['id'] . '-' . $thread['slug']
                    . ($answerPage > 1 ? '?page=' . $answerPage : '') . '#p' . $acceptedPostId;
            }
        }
        $canMarkSolved = $community && $canChangeTopic
            && (
                (int) $thread['user_id'] === $user->id()
                || $this->container->get(ModerationService::class)->canModerate($user, (int) $thread['board_id'], Cap::THREAD_MARK_SOLVED)
            );
        // Undo stands with the confirmation of the viewer's own accept, beside
        // the answer (thread-view audit U3). What it restores is read from the
        // audit row the accept wrote; the flash target only says where to show it.
        $acceptUndo = null;
        if ($canMarkSolved && $acceptedPostId !== null && !$this->flash()->isError()
            && $this->flash()->target() === 'post-accept-feedback-' . $acceptedPostId) {
            $undo = $this->container->get(SolvedAnswerService::class)->undoFor($user, (int) $thread['id'], $acceptedPostId);
            if ($undo !== null) {
                $acceptUndo = ['post_id' => $acceptedPostId, 'restore' => $undo['restore'], 'change' => $undo['change']];
            }
        }

        // Anonymous-author reveal (P2-08): an admin or this board's moderator may
        // unmask an anonymous post; the byline stays masked for everyone — the
        // reveal is a separate audited action.
        $canRevealAnon = $user !== null
            && $this->container->get(ModerationService::class)->canModerate($user, (int) $thread['board_id'], Cap::POST_REVEAL_AUTHOR);

        // Subscription state for the subscribe control (P2-03).
        $notificationsOn = (bool) $this->container->get(FeatureFlags::class)->enabled('notifications');
        $subscription = null;
        if ($notificationsOn && $user !== null) {
            $subscription = $this->container->get(SubscriptionRepository::class)
                ->effectiveForThread($user->id(), (int) $thread['id'], (int) $thread['board_id']);
        }

        // Phase 4 topic workflow: canonical status, personal snooze, and
        // optional board assignment are separate from pin/lock/solved chips.
        $workflowOn = (bool) $this->container->get(FeatureFlags::class)->enabled('topic_workflow');
        $statusLabels = ThreadWorkflowService::STATUSES;
        $statusHistory = [];
        $assignment = null;
        $canSelfAssign = false;
        $canStaffAssign = false;
        $canUnassign = false;
        $canChangeStatuses = [];
        $mySnooze = null;
        $mySnoozeIndefinitely = false;
        if ($workflowOn) {
            $workflow = $this->container->get(ThreadWorkflowService::class);
            $statusHistory = $this->container->get(ThreadRepository::class)->statusHistory((int) $thread['id'], 5);
            foreach ($statusHistory as &$statusEvent) {
                if ($statusEvent['actor_id'] === null) {
                    $statusEvent['actor_label'] = 'System';
                    continue;
                }
                $actor = \mask_author(
                    isset($statusEvent['actor_display_name']) ? (string) $statusEvent['actor_display_name'] : null,
                    isset($statusEvent['actor_username']) ? (string) $statusEvent['actor_username'] : null,
                    isset($statusEvent['actor_role']) ? (string) $statusEvent['actor_role'] : 'user',
                    (int) ($statusEvent['actor_is_anonymous'] ?? 0) === 1,
                );
                $statusEvent['actor_label'] = $actor['label'];
            }
            unset($statusEvent);
            $assignment = $workflow->currentAssignment((int) $thread['id']);
            if ($canChangeTopic) {
                $canSelfAssign = $workflow->canSelfAssign($user, $thread);
                $canStaffAssign = $workflow->canStaffAssignThread($user, $thread);
                $canUnassign = $assignment !== null && $workflow->canUnassign($user, $thread, $assignment);
                foreach (array_keys($statusLabels) as $status) {
                    $canChangeStatuses[$status] = $workflow->canChangeStatus($user, $thread, $status);
                }
            }
            if ($user !== null) {
                $myState = $this->container->get(ThreadUserRepository::class)->find($user->id(), (int) $thread['id']);
                $mySnooze = $myState['snoozed_until'] ?? null;
                $mySnoozeIndefinitely = !empty($myState['snoozed_indefinitely']);
            }
        }

        $tagsOn = (bool) $this->container->get(FeatureFlags::class)->enabled('tags');
        $threadTags = [];
        $allTags = [];
        $canEditTags = false;
        if ($tagsOn && (int) ($thread['board_tags_enabled'] ?? 1) === 1) {
            $tagRepo = $this->container->get(TagRepository::class);
            $threadTags = $tagRepo->forThread((int) $thread['id']);
            if ($canChangeTopic) {
                // Display and write share one method, so the control is never
                // shown for a save that would be refused. It has two arms: the
                // topic's author through Cap::THREAD_TAG (posting rights on the
                // board), and the board's moderators and administrators through
                // Cap::THREAD_MANAGE_WORKFLOW. Neither runs on an archived board
                // or for an account that cannot write. Both go through the gate,
                // so legacy and resolver decisions agree (Release B, spec B3.1).
                $canEditTags = $this->container->get(TagService::class)->canEditThreadTags($user, $thread, $isMember);
            }
            if ($canEditTags) {
                $allTags = $tagRepo->allEnabledOrdered();
                $canEditTags = $allTags !== [];
            }
        }

        $memoryOn = (bool) $featureFlags->enabled('community_memory');
        $livingBrief = null;
        $livingBriefSources = [];
        $livingBriefRelated = [];
        $relatedFallback = [];
        $memoryHistory = [];
        $memoryRefresh = [];
        $memoryAutomationPaused = false;
        $canCurateMemory = false;
        $canCurateWiki = false;
        $wikiRevisions = [];
        if ($memoryOn) {
            $memory = $this->container->get(CommunityMemoryService::class);
            $memoryModel = $this->container->get(ThreadIntelligenceViewService::class)
                ->forThread((int) $thread['id'], $user);
            $livingBrief = $memoryModel['living_brief'];
            $livingBriefSources = $memoryModel['sources'];
            foreach ($livingBriefSources as &$source) {
                $source['url'] = $this->postLocation(
                    (int) $source['thread_id'],
                    (string) $source['thread_slug'],
                    (int) $source['id'],
                );
            }
            unset($source);
            if ($livingBrief !== null && ($livingBrief['kind'] ?? '') === 'ai') {
                // An ordinal with no listed source is removed so it cannot
                // point at a different post. Curator text is left unchanged.
                $livingBrief['body_html'] = (string) preg_replace_callback(
                    '/\[\^(\d+)\]/',
                    static function (array $m) use ($livingBriefSources): string {
                        $source = $livingBriefSources[(int) $m[1] - 1] ?? null;
                        if (!is_array($source) || !isset($source['url'], $source['id'])) {
                            return '';
                        }
                        return '<sup class="living-brief-cite"><a href="'
                            . htmlspecialchars((string) $source['url'], ENT_QUOTES)
                            . '" aria-label="Source post #' . (int) $source['id'] . '">'
                            . (int) $m[1] . '</a></sup>';
                    },
                    (string) $livingBrief['body_html'],
                );
            }
            $livingBriefRelated = $memoryModel['related'];
            foreach ($livingBriefRelated as &$related) {
                $related['url'] = '/t/' . (int) $related['thread_id'] . '-' . (string) $related['slug'];
            }
            unset($related);
            $relatedFallback = $memoryModel['fallback_related'];
            foreach ($relatedFallback as &$related) {
                $related['url'] = '/t/' . (int) $related['thread_id'] . '-' . (string) $related['slug'];
            }
            unset($related);
            $memoryHistory = $memoryModel['history'];
            $memoryRefresh = $memoryModel['refresh'];
            $memoryAutomationPaused = $memoryModel['automation_paused'];
            if ($livingBrief !== null && $featureFlags->enabled('content_references')) {
                $livingBrief['reference_cards'] = $this->container->get(ContentReferenceService::class)
                    ->cardsForSources('summary', [(int) $livingBrief['id']], $user)[(int) $livingBrief['id']] ?? [];
            }
            $canCurateMemory = $canChangeTopic
                && $this->container->get(ModerationService::class)->canModerate($user, (int) $thread['board_id'], Cap::MEMORY_CURATE);
            $canCurateWiki = $canCurateMemory && (int) ($thread['board_wiki_enabled'] ?? 0) === 1;
            if ($canCurateWiki) {
                foreach ($posts as $post) {
                    if ((int) ($post['is_wiki'] ?? 0) === 1) {
                        $wikiRevisions[(int) $post['id']] = $memory->revisions((int) $post['id']);
                    }
                }
            }
        }

        $pollsOn = (bool) $this->container->get(FeatureFlags::class)->enabled('polls');
        $poll = null;
        $canCreatePoll = false;
        if ($pollsOn) {
            $pollService = $this->container->get(PollService::class);
            $poll = $pollService->forThread($thread, $user);
            $canCreatePoll = $poll === null
                && $canChangeTopic
                && $pollService->canManageThread($user, $thread);
        }

        // The byline names the opener on every page (thread-view audit U18): the
        // opening post's own row says whether it was anonymous where it is on
        // this page, and one read answers elsewhere.
        $opIsAnonymous = null;
        foreach ($posts as $listed) {
            if ((int) ($listed['is_op'] ?? 0) === 1) {
                $opIsAnonymous = (int) ($listed['is_anonymous'] ?? 0) === 1;
                break;
            }
        }
        if ($opIsAnonymous === null) {
            $opIsAnonymous = $postRepo->openingPostAnonymity((int) $thread['id']);
        }

        // Where to go after the topic (thread-view audit O3): on its last page,
        // the topic at the top of the reader's Unread view in the Inbox, other
        // than this one, and the way back to the Inbox. The Inbox's own query
        // supplies its read gate, mutes, snoozes and order, so this never offers
        // a topic the Inbox would not list. It runs after the read position has
        // moved; two rows, because this topic can still be unread (a POST
        // re-render does not move the position).
        $nextStep = null;
        if ($user !== null && $engagement && $page === $pages) {
            $nextUnread = null;
            $candidates = $this->container->get(ThreadUserRepository::class)->inbox(
                $user->id(),
                'unread',
                'active',
                $user->isAdmin(),
                $this->container->get(SettingRepository::class)
                    ->getString('engagement_cutover_at', ThreadUserRepository::NO_CUTOVER),
                2,
                0,
                $featureFlags->enabled('topic_workflow'),
                $featureFlags->enabled('mentions'),
            );
            foreach ($candidates as $candidate) {
                if ((int) $candidate['id'] === (int) $thread['id']) {
                    continue;
                }
                $nextUnread = [
                    'title' => (string) $candidate['title'],
                    'url' => '/t/' . (int) $candidate['id'] . '-' . rawurlencode((string) $candidate['slug']) . '?unread=1',
                    'new' => $postRepo->unreadCountForUser($user->id(), (int) $candidate['id']),
                ];
                break;
            }
            $nextStep = ['unread' => $nextUnread];
        }

        return $this->view('thread', array_merge([
            'thread' => $thread,
            'posts' => $posts,
            'op_is_anonymous' => $opIsAnonymous,
            'participants' => $participants,
            'participant_count' => $participantCount,
            'markdown' => $markdown,
            'page' => $page,
            'board_origin' => $origin,
            'discussion_return' => $this->discussionReturn($request),
            'pages' => $pages,
            'total' => $total,
            'per_page' => $perPage,
            'jump_to_unread' => $jumpToUnread,
            'next_step' => $nextStep,
            'can_reply' => $canReply,
            'can_write' => $canWriteUser,
            // An archived board refuses every reaction (ReactionService::
            // assertCanReact), so it offers none: no picker, no palette and no
            // link to the reaction page (thread-view audit U17).
            'can_react' => $canWriteUser && !$boardArchived,
            'locked' => $locked,
            'lock_notice' => $lockNotice,
            'is_admin' => $user?->isAdmin() ?? false,
            'can_pin' => $canPin,
            'can_lock' => $canLock,
            'can_move' => $canMove,
            'can_split_merge' => $canSplitMerge,
            'can_delete_posts' => $canDeletePosts,
            'can_restore_posts' => $canRestoreReplies,
            'reply_restore_notice' => ModerationService::replyRestoreNotice($canRestoreAfterUnarchive, $boardArchived),
            'engagement' => $engagement,
            'show_signatures' => $reading['show_signatures'],
            'show_avatars' => $reading['show_avatars'],
            'show_reactions' => $reading['show_reactions'],
            'reaction_counts' => $reactionCounts,
            'my_reactions' => $myReactions,
            'reaction_reactors' => $reactionReactors,
            'allowed_emoji' => $allowedEmoji,
            'reaction_images' => $reactionImages,
            'reference_cards' => $referenceCards,
            'link_preview_cards' => $linkPreviewCards,
            'since_last_read_context' => $sinceLastReadContext,
            'is_starred' => $isStarred,
            'community' => $community,
            'accepted_post_id' => $acceptedPostId,
            'accepted_answer_url' => $acceptedAnswerUrl,
            'can_mark_solved' => $canMarkSolved,
            'accept_undo' => $acceptUndo,
            'reported_post_ids' => $reportedPostIds,
            'can_reveal_anon' => $canRevealAnon,
            'notifications_on' => $notificationsOn,
            'subscription' => $subscription,
            'workflow_on' => $workflowOn,
            'status_labels' => $statusLabels,
            'status_history' => $statusHistory,
            'assignment' => $assignment,
            'can_self_assign' => $canSelfAssign,
            'can_staff_assign' => $canStaffAssign,
            'can_unassign' => $canUnassign,
            'can_change_statuses' => $canChangeStatuses,
            'my_snooze' => $mySnooze,
            'my_snooze_indefinitely' => $mySnoozeIndefinitely,
            'tags_on' => $tagsOn,
            'thread_tags' => $threadTags,
            'all_tags' => $allTags,
            'can_edit_tags' => $canEditTags,
            'memory_on' => $memoryOn,
            'living_brief' => $livingBrief,
            'living_brief_sources' => $livingBriefSources,
            'living_brief_related' => $livingBriefRelated,
            'related_fallback' => $relatedFallback,
            'memory_history' => $memoryHistory,
            'memory_refresh' => $memoryRefresh,
            'memory_automation_paused' => $memoryAutomationPaused,
            'can_curate_memory' => $canCurateMemory,
            'can_curate_wiki' => $canCurateWiki,
            'wiki_revisions_by_post' => $wikiRevisions,
            'polls_on' => $pollsOn,
            'poll' => $poll,
            'can_create_poll' => $canCreatePoll,
            'move_boards' => $moveBoards,
            'move_error' => '',
            'tags_error' => '',
            'tags_old' => null,
            'move_selected' => 0,
            'restructure_error' => '',
            'restructure_context' => '',
            'restructure_old' => [],
            'reply_errors' => [],
            'reply_old' => $this->resumedDraftValues($request, '/t/' . (int) $thread['id'] . '/reply'),
            'edit_post_id' => 0,
            'edit_old' => '',
            'edit_error' => '',
            'edit_base' => '',
            'edit_conflict' => null,
            'wiki_edit_post_id' => 0,
            'wiki_edit_old' => '',
            'wiki_edit_reason' => '',
            'wiki_edit_error' => '',
        ], $extra));
    }

    /**
     * Delegates to the shared ThreadReadService (spec §1) — the same gate the
     * moderation and reply/edit failure re-renders use. Public behavior is
     * identical except that board-moderator assignment now counts as readable.
     *
     * @return array<string,mixed>
     */
    private function loadReadableThread(int $id): array
    {
        return $this->container->get(ThreadReadService::class)->loadForUser($this->currentUser(), $id);
    }

    /**
     * Resolve the first unread post and its rendered page without mutating state.
     *
     * Gated on engagement/automated_context because those are the flags under which
     * ThreadUserRepository::markRead() maintains the position at all; with both
     * dark the stored value is whatever it was when they were last on, and steering
     * from it would drop a reader mid-topic for no reason they could see.
     *
     * @param array<string,mixed> $thread
     */
    private function firstUnreadLocation(
        array $thread,
        ?User $user,
        PostRepository $postRepo,
        int $perPage,
        bool $includeDeleted,
    ): ?array {
        if ($user === null) {
            return null;
        }
        $featureFlags = $this->container->get(FeatureFlags::class);
        if (!$featureFlags->enabled('engagement') && !$featureFlags->enabled('automated_context')) {
            return null;
        }
        return $postRepo->firstUnreadLocationForUser(
            $user->id(),
            (int) $thread['id'],
            $perPage,
            $includeDeleted,
        );
    }
}
