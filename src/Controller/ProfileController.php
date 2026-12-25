<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\FeatureFlags;
use App\Core\NotFoundException;
use App\Core\Request;
use App\Core\Response;
use App\Repository\BadgeRepository;
use App\Repository\BlockRepository;
use App\Repository\FollowRepository;
use App\Repository\PostRepository;
use App\Repository\ThreadRepository;
use App\Repository\UserProfileFieldRepository;
use App\Repository\UserRepository;
use App\Repository\UsernameHistoryRepository;
use App\Service\PresenceService;
use App\Service\TitleService;
use App\Service\UserModerationService;
use App\Support\Markdown;

/**
 * Public profile (/u/{username}): identity, cosmetic title/rank, badges, reputation,
 * follower/following counts, activity, and the Follow / Message / Block
 * actions (COMMUNITY §8). Enforces profile visibility and blocks; email is never
 * shown to anyone. A renamed member's old handle 301-redirects to the new one.
 */
final class ProfileController extends Controller
{
    /** @param array<string,string> $params */
    public function show(Request $request, array $params): Response
    {
        $username = $params['username'] ?? '';
        $profile = $this->resolveProfileOrRedirect($username);
        if ($profile instanceof Response) {
            return $profile;
        }

        $viewer = $this->currentUser();
        $profileId = (int) $profile['id'];
        $isSelf = $viewer !== null && $viewer->id() === $profileId;

        // Members-only profiles are hidden from guests (USER §4.7).
        if (!$isSelf && (string) ($profile['profile_visibility'] ?? 'public') === 'members' && $viewer === null) {
            return $this->view('profile/gated', [
                'username' => (string) $profile['username'],
            ], 200);
        }

        $community = $this->container->get(FeatureFlags::class)->enabled('community');
        $blocks = $this->container->get(BlockRepository::class);
        $blockedEither = $viewer !== null && !$isSelf && $blocks->blockedEitherWay($viewer->id(), $profileId);
        $viewerBlocksProfile = $viewer !== null && !$isSelf && $blocks->blocks($viewer->id(), $profileId);

        $follows = $this->container->get(FollowRepository::class);
        $titles = $this->container->get(TitleService::class);

        $bioHtml = '';
        if (is_string($profile['bio'] ?? null) && $profile['bio'] !== '') {
            $bioHtml = $this->container->get(Markdown::class)->render((string) $profile['bio']);
        }

        $threadRepo = $this->container->get(ThreadRepository::class);
        $postRepo = $this->container->get(PostRepository::class);

        // DM button: shown when DMs are on, the viewer isn't self/blocked, and the
        // target accepts DMs (final eligibility is still enforced on send).
        $allowDms = (string) ($profile['allow_dms'] ?? 'members');
        $dmsEnabled = $this->container->get(FeatureFlags::class)->enabled('dms');
        $canMessage = $viewer !== null && !$isSelf && !$blockedEither
            && $dmsEnabled
            && $allowDms !== 'none';

        // Five real GET-backed tabs. Commends and Connections belong to the
        // community layer and fall back to Overview when that layer is disabled.
        $tabValue = $request->query('tab');
        $tab = is_string($tabValue) ? $tabValue : 'overview';
        if (!in_array($tab, ['overview', 'threads', 'posts', 'commends', 'connections'], true)) {
            $tab = 'overview';
        }
        if (!$community && ($tab === 'commends' || $tab === 'connections')) {
            $tab = 'overview';
        }
        // Match the existing /followers and /following privacy contract: a
        // blocked pair cannot use the combined Connections surface as a bypass.
        if ($tab === 'connections' && $blockedEither) {
            throw new NotFoundException('That member could not be found.');
        }

        $rawQuery = $request->query('q');
        $searchQuery = is_string($rawQuery) ? trim($rawQuery) : '';
        $sort = $request->query('sort') === 'commends' ? 'commends' : 'newest';
        $rawPage = $request->query('page');
        $page = max(1, is_scalar($rawPage) ? (int) $rawPage : 1);
        $perPage = 20;
        $listRows = [];
        $listTotal = 0;
        if ($tab === 'threads' || $tab === 'posts') {
            $listRepo = $tab === 'threads' ? $threadRepo : $postRepo;
            $listTotal = $listRepo->countByUser($profileId, $searchQuery);
            $page = min($page, max(1, (int) ceil($listTotal / $perPage)));
            $listRows = $listRepo->listByUser(
                $profileId,
                $sort,
                $searchQuery,
                $perPage,
                ($page - 1) * $perPage,
            );
            $listRows = $tab === 'threads'
                ? $this->renderBlankExcerpts($listRows, 'excerpt_html', 'excerpt_body')
                : $this->renderBlankExcerpts($listRows, 'body_html', 'body');
        }

        // A guest's counts and lists leave out members-only accounts (ADR 0031
        // §2), so the numbers a guest reads agree with the people listed.
        $publicOnly = $viewer === null;
        $followerCount = $publicOnly ? $follows->countFollowers($profileId, '', true) : $follows->followerCount($profileId);
        $followingCount = $publicOnly ? $follows->countFollowing($profileId, '', true) : $follows->followingCount($profileId);
        $connMode = $request->query('c') === 'following' ? 'following' : 'followers';
        $rawConnQuery = $request->query('cq');
        $connQuery = is_string($rawConnQuery) ? trim($rawConnQuery) : '';
        $connList = [];
        $connTotal = 0;
        $connPage = 1;
        if ($tab === 'connections') {
            if ($connQuery === '') {
                $connTotal = $connMode === 'following' ? $followingCount : $followerCount;
            } else {
                $connTotal = $connMode === 'following'
                    ? $follows->countFollowing($profileId, $connQuery, $publicOnly)
                    : $follows->countFollowers($profileId, $connQuery, $publicOnly);
            }
            $connPage = min($page, max(1, (int) ceil($connTotal / $perPage)));
            $connList = $connMode === 'following'
                ? $follows->listFollowing($profileId, $perPage, ($connPage - 1) * $perPage, $connQuery, $publicOnly)
                : $follows->listFollowers($profileId, $perPage, ($connPage - 1) * $perPage, $connQuery, $publicOnly);
        }

        $canViewMemberRecord = $viewer !== null
            && !$isSelf
            && $this->container->get(UserModerationService::class)->canViewPanelFor($viewer, $profileId);

        $activityFilter = $request->query('activity');
        $activityFilter = in_array($activityFilter, ['threads', 'posts'], true) ? $activityFilter : 'all';
        $recentActivity = [];
        if ($tab === 'overview') {
            // Each query applies the public/attributable guard before its limit.
            // Opening posts already appear as topics, never again as replies.
            if ($activityFilter !== 'posts') {
                foreach ($this->renderBlankExcerpts($threadRepo->recentByUser($profileId, 6), 'excerpt_html', 'excerpt_body') as $thread) {
                    $recentActivity[] = [
                        'kind' => 'threads', 'id' => (int) $thread['id'],
                        'title' => $thread['title'],
                        'url' => '/t/' . (int) $thread['id'] . '-' . $thread['slug'],
                        'created_at' => $thread['created_at'],
                        'excerpt_html' => $thread['excerpt_html'],
                        'board_slug' => $thread['board_slug'],
                        'board_name' => $thread['board_name'],
                        'count' => (int) $thread['reply_count'],
                    ];
                }
            }
            if ($activityFilter !== 'threads') {
                foreach ($this->renderBlankExcerpts($postRepo->recentRepliesByUser($profileId, 6), 'body_html', 'body') as $post) {
                    $recentActivity[] = [
                        'kind' => 'posts', 'id' => (int) $post['id'],
                        // Titles are stored without an added "Re: " prefix.
                        'title' => $post['thread_title'],
                        'url' => '/t/' . (int) $post['thread_id'] . '-' . $post['thread_slug'] . '#p' . (int) $post['id'],
                        'created_at' => $post['created_at'],
                        'excerpt_html' => $post['body_html'],
                        'board_slug' => $post['board_slug'],
                        'board_name' => $post['board_name'],
                        'count' => (int) $post['commend_count'],
                    ];
                }
            }
            usort($recentActivity, static fn (array $a, array $b): int =>
                strcmp($b['created_at'], $a['created_at'])
                ?: strcmp($a['kind'], $b['kind'])
                ?: $b['id'] <=> $a['id']);
            $recentActivity = array_slice($recentActivity, 0, 6);
        }

        return $this->view('profile/show', [
            'profile' => $profile,
            'tab' => $tab,
            'bio_html' => $bioHtml,
            'title' => $titles->resolve($profile['title'] ?? null, (int) $profile['reputation']),
            'badges' => $community ? $this->container->get(BadgeRepository::class)->forUser($profileId) : [],
            'follower_count' => $followerCount,
            'following_count' => $followingCount,
            'solved_count' => $this->container->get(UserRepository::class)->solvedAnswerCount($profileId),
            'recent_activity' => $recentActivity,
            'activity_filter' => $activityFilter,
            'board_activity' => $tab === 'overview' ? $postRepo->boardActivityForUser($profileId, 4) : [],
            'top_commended' => $tab === 'commends' ? $postRepo->topCommendedByUser($profileId, 5) : [],
            'list_rows' => $listRows,
            'list_total' => $listTotal,
            'search_query' => $searchQuery,
            'sort' => $sort,
            'page' => $page,
            'page_count' => max(1, (int) ceil($listTotal / $perPage)),
            'conn_mode' => $connMode,
            'conn_query' => $connQuery,
            'conn_list' => $connList,
            'conn_page' => $connPage,
            'conn_page_count' => max(1, (int) ceil($connTotal / $perPage)),
            'can_remove_followers' => $isSelf && $connMode === 'followers',
            'custom_fields' => $this->container->get(FeatureFlags::class)->enabled('custom_profile_fields')
                ? $this->container->get(UserProfileFieldRepository::class)->forUser($profileId)
                : [],
            'is_self' => $isSelf,
            'community' => $community,
            'can_follow' => $community && $viewer !== null && !$isSelf && !$blockedEither,
            'is_following' => $viewer !== null && !$isSelf && $follows->isFollowing($viewer->id(), $profileId),
            'can_message' => $canMessage,
            'guest_can_message' => $viewer === null && $dmsEnabled && $allowDms !== 'none'
                && ($profile['status'] ?? 'active') === 'active'
                && (empty($profile['suspended_until']) || strtotime($profile['suspended_until'] . ' UTC') <= time()),
            'can_block' => $viewer !== null && !$isSelf,
            'viewer_blocks_profile' => $viewerBlocksProfile,
            'blocked_either' => $blockedEither,
            // One rule set, shared with the rail and the JSON. $blockedEither is
            // already resolved above for the messaging/follow affordances, so
            // honouring blocks here costs no extra query.
            'presence_state' => $this->container->get(PresenceService::class)
                ->state($viewer, $profile, $isSelf ? false : $blockedEither),
            'can_view_member_record' => $canViewMemberRecord,
            'profile_status' => (string) ($profile['status'] ?? 'active'),
            'profile_suspended_until' => $profile['suspended_until'] ?? null,
        ]);
    }

    /**
     * Blank cached HTML is rendered from the Markdown on read (PRODUCT_DESIGN
     * §9.5), so an excerpt never shows Markdown source.
     *
     * @param array<int,array<string,mixed>> $rows
     * @return array<int,array<string,mixed>>
     */
    private function renderBlankExcerpts(array $rows, string $htmlKey, string $bodyKey): array
    {
        foreach ($rows as $i => $row) {
            if (trim((string) ($row[$htmlKey] ?? '')) === '' && trim((string) ($row[$bodyKey] ?? '')) !== '') {
                $rows[$i][$htmlKey] = $this->container->get(Markdown::class)->render((string) $row[$bodyKey]);
            }
        }

        return $rows;
    }

    /** Followers / following lists (COMMUNITY §8), subject to visibility + blocks. */
    public function followers(Request $request, array $params): Response
    {
        return $this->connections($request, $params, 'followers');
    }

    public function following(Request $request, array $params): Response
    {
        return $this->connections($request, $params, 'following');
    }

    /** @param array<string,string> $params */
    private function connections(Request $request, array $params, string $mode): Response
    {
        $profile = $this->resolveProfileOrRedirect($params['username'] ?? '');
        if ($profile instanceof Response) {
            return $profile;
        }
        $viewer = $this->currentUser();
        $profileId = (int) $profile['id'];
        $isSelf = $viewer !== null && $viewer->id() === $profileId;

        if (!$isSelf && (string) ($profile['profile_visibility'] ?? 'public') === 'members' && $viewer === null) {
            return $this->view('profile/gated', ['username' => (string) $profile['username']], 200);
        }
        if ($viewer !== null && !$isSelf && $this->container->get(BlockRepository::class)->blockedEitherWay($viewer->id(), $profileId)) {
            throw new NotFoundException('That member could not be found.');
        }

        $follows = $this->container->get(FollowRepository::class);
        $perPage = 20;
        $rawPage = $request->query('page');
        $page = max(1, is_scalar($rawPage) ? (int) $rawPage : 1);
        $publicOnly = $viewer === null;
        $total = $mode === 'followers'
            ? $follows->countFollowers($profileId, '', $publicOnly)
            : $follows->countFollowing($profileId, '', $publicOnly);
        $pageCount = max(1, (int) ceil($total / $perPage));
        $page = min($page, $pageCount);
        $list = $mode === 'followers'
            ? $follows->listFollowers($profileId, $perPage, ($page - 1) * $perPage, '', $publicOnly)
            : $follows->listFollowing($profileId, $perPage, ($page - 1) * $perPage, '', $publicOnly);

        return $this->view('profile/connections', [
            'profile' => $profile,
            'mode' => $mode,
            'people' => $list,
            'page' => $page,
            'page_count' => $pageCount,
            'can_remove_followers' => $isSelf && $mode === 'followers',
        ]);
    }

    /**
     * Resolve a username to a profile row, or a 301 Response to the member's
     * current handle if the requested one was a former username. Throws 404 when
     * neither matches.
     *
     * @return array<string,mixed>|Response
     */
    private function resolveProfileOrRedirect(string $username): array|Response
    {
        $users = $this->container->get(UserRepository::class);
        $profile = $users->findByUsername($username);
        if ($profile !== null) {
            return $profile;
        }

        $formerOwner = $this->container->get(UsernameHistoryRepository::class)->currentUserIdForOldUsername($username);
        if ($formerOwner !== null) {
            $current = $users->find($formerOwner);
            if ($current !== null && (string) $current['username'] !== $username) {
                return $this->redirect('/u/' . (string) $current['username'], 301);
            }
        }
        throw new NotFoundException('That member could not be found.');
    }

}
