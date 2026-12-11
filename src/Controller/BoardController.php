<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\FeatureFlags;
use App\Core\NotFoundException;
use App\Core\Request;
use App\Core\Response;
use App\Repository\BoardMemberRepository;
use App\Repository\BoardRepository;
use App\Repository\FollowRepository;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadRepository;
use App\Repository\ThreadUserRepository;
use App\Security\AuthorityGate;
use App\Security\BoardPolicy;
use App\Security\Cap;
use App\Security\WriteGate;

/**
 * A board's paginated thread inbox. Resolves renamed slugs via
 * board_slug_history (301), enforcing the read gate before redirecting so a
 * private board's existence is never revealed.
 */
final class BoardController extends Controller
{
    /** @param array<string,string> $params */
    public function show(Request $request, array $params): Response
    {
        $slug = $params['slug'] ?? '';
        $boards = $this->container->get(BoardRepository::class);
        $policy = $this->container->get(BoardPolicy::class);
        $user = $this->currentUser();

        $members = $this->container->get(BoardMemberRepository::class);
        $isMemberOf = fn (array $b): bool => $user !== null && $members->isMember((int) $b['id'], $user->id());

        $board = $boards->findBySlug($slug);
        if ($board === null) {
            // Maybe a renamed slug → 301 to current (only if readable).
            $current = $boards->currentSlugForOld($slug);
            if ($current !== null && $policy->canRead($current, $user, $isMemberOf($current))) {
                return $this->redirect('/c/' . $current['slug'], 301);
            }
            throw new NotFoundException('Board not found.');
        }

        $isMember = $isMemberOf($board);
        if (!$policy->canRead($board, $user, $isMember)) {
            throw new NotFoundException('Board not found.');
        }

        $prefSvc = $this->container->get(\App\Service\PreferenceService::class);
        $perPage = $user !== null
            ? $prefSvc->threadsPerPage($user->id())
            : (int) $this->config()->get('pagination.threads_per_page', 20);
        // Reading prefs (P3-01): avatar visibility in the list.
        $reading = $user !== null ? $prefSvc->reading($user->id()) : $prefSvc->readingDefaults();
        $threadRepo = $this->container->get(ThreadRepository::class);
        $features = $this->container->get(FeatureFlags::class);
        $engagement = $user !== null && $features->enabled('engagement');
        $total = $threadRepo->countByBoard((int) $board['id']);
        $page = $this->pageNumber($request, $total, $perPage);
        // The viewer's own state — starred / assigned / snoozed — rides along
        // with the rows, so a topic you starred reads as starred on its own
        // board and not only in your inbox. Each flag gates the columns it
        // owns, so a rollback takes its state off the page with its controls.
        $threads = $threadRepo->listByBoard(
            (int) $board['id'],
            $perPage,
            ($page - 1) * $perPage,
            $user?->id(),
            $features->enabled('topic_workflow'),
            $engagement,
        );

        // Annotate unread state for the signed-in reader (P2-01).
        $unreadCount = 0;
        if ($engagement) {
            $cutover = $this->container->get(SettingRepository::class)
                ->getString('engagement_cutover_at', ThreadUserRepository::NO_CUTOVER);
            $threadUsers = $this->container->get(ThreadUserRepository::class);
            if ($threads !== []) {
                $ids = array_map(static fn (array $t): int => (int) $t['id'], $threads);
                $unread = $threadUsers->unreadFlags($user->id(), $ids, $cutover);
                foreach ($threads as &$t) {
                    $t['is_unread'] = $unread[(int) $t['id']] ?? false;
                }
                unset($t);
            }
            // Board-wide, not page-wide: "3 unread" must not shrink on page 2.
            $unreadCount = $threadUsers->unreadCountForBoard($user->id(), (int) $board['id'], $cutover);
        }

        $gate = $this->container->get(AuthorityGate::class);
        $canPost = $user !== null
            && $this->container->get(WriteGate::class)->canWrite($user)
            && $gate->allows(
                fn (): bool => $policy->canPost($board, $user, $isMember),
                $user,
                Cap::THREAD_CREATE,
                ['board_id' => (int) $board['id']],
                'BoardController::show',
            );
        // FT-08: state beats role — a suspended member keeps reading but is not
        // offered a Follow control whose POST the write gate would refuse.
        $community = $features->enabled('community');
        $expandedFeeds = $features->enabled('expanded_feeds');
        $canFollowBoard = $user !== null && $community && $expandedFeeds
            && $this->container->get(WriteGate::class)->canWrite($user);
        $isFollowingBoard = $canFollowBoard
            && $this->container->get(FollowRepository::class)->isFollowingTarget($user->id(), 'board', (int) $board['id']);

        return $this->view('board', [
            'board' => $board,
            'threads' => $threads,
            'row_tags' => $features->enabled('tags') && !empty($board['tags_enabled'])
                ? $this->container->get(TagRepository::class)->forDiscussionRows(array_column($threads, 'id'))
                : [],
            'page' => $page,
            'total' => $total,
            'per_page' => $perPage,
            'can_post' => $canPost,
            'composer_tags' => $canPost ? $this->composerTags($request, withOptions: false) : [],
            'can_tag' => $canPost && !empty($board['tags_enabled']) && $gate->allows(
                fn (): bool => $policy->canPost($board, $user, $isMember),
                $user, Cap::THREAD_TAG, ['board_id' => (int) $board['id']], 'BoardController::show',
            ),
            'can_follow_board' => $canFollowBoard,
            'is_following_board' => $isFollowingBoard,
            'show_avatars' => $reading['show_avatars'],
            'unread_count' => $unreadCount,
            'can_mark_read' => $engagement,
        ]);
    }

    private function pageNumber(Request $request, int $total, int $perPage): int
    {
        $pages = max(1, (int) ceil($total / $perPage));
        return min($pages, max(1, $request->int('page', 1)));
    }
}
