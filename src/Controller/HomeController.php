<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\FeatureFlags;
use App\Core\Request;
use App\Core\Response;
use App\Repository\BlockRepository;
use App\Repository\FollowRepository;
use App\Repository\SettingRepository;
use App\Service\NotificationReadService;
use App\Repository\TagRepository;
use App\Service\NavigationService;
use App\Service\PreferenceService;

/**
 * Home: the category/board index (pane 1 + 2 of the three-pane shell). Hidden
 * boards are not listed; private boards appear only for an admin.
 */
final class HomeController extends Controller
{
    private const PANES = ['boards', 'tags', 'notices', 'connections'];
    private const SORTS = ['category', 'active', 'newest', 'unanswered', 'top', 'solved'];
    private const PEEKS = [0, 3, 5];

    /** @param array<string,string> $params */
    public function privacy(Request $request, array $params): Response
    {
        return $this->view('privacy');
    }

    /** @param array<string,string> $params */
    public function index(Request $request, array $params): Response
    {
        $user = $this->currentUser();
        if ($user === null && $request->pathWithQuery() === '/'
            && $this->container->get(SettingRepository::class)->publicHome() === 'discussions') {
            return Response::redirect('/discussions', 302)->header('Cache-Control', 'private, no-store');
        }

        $flags = $this->container->get(FeatureFlags::class);
        $availablePanes = [
            'boards' => true,
            'tags' => $flags->enabled('tags'),
            'notices' => $flags->enabled('notifications'),
            'connections' => $flags->enabled('community'),
        ];

        $rawPane = $request->query('pane');
        $pane = is_string($rawPane) && in_array($rawPane, self::PANES, true) ? $rawPane : 'boards';
        if (empty($availablePanes[$pane])) {
            $pane = 'boards';
        }

        $preferences = $this->container->get(PreferenceService::class);
        $schemaDefaults = $preferences->memberSurfaceDefaults();
        $remembered = $user !== null
            ? $preferences->memberSurfaces($user->id())
            : $schemaDefaults;

        $rawSort = $request->query('sort');
        $sort = $rawSort === null
            ? (string) $remembered['directory_sort']
            : (is_string($rawSort) && in_array($rawSort, self::SORTS, true)
                ? $rawSort
                : (string) $schemaDefaults['directory_sort']);

        $rawPeek = $request->query('peek');
        if ($rawPeek === null) {
            $peek = (int) $remembered['directory_peek'];
        } else {
            $peekValue = is_scalar($rawPeek) && preg_match('/^(0|3|5)$/', (string) $rawPeek) === 1
                ? (int) $rawPeek
                : (int) $schemaDefaults['directory_peek'];
            $peek = in_array($peekValue, self::PEEKS, true) ? $peekValue : (int) $schemaDefaults['directory_peek'];
        }

        $directoryGroups = [];
        $totals = ['boards' => 0, 'topics' => 0, 'posts' => 0];
        if ($pane === 'boards') {
            $directoryGroups = $this->container->get(NavigationService::class)->directory($user, $sort, $peek);
            $seen = [];
            foreach ($directoryGroups as $group) {
                foreach ($group['boards'] as $board) {
                    $boardId = (int) $board['id'];
                    if (isset($seen[$boardId])) {
                        continue;
                    }
                    $seen[$boardId] = true;
                    $totals['boards']++;
                    $totals['topics'] += (int) ($board['thread_count'] ?? 0);
                    $totals['posts'] += (int) ($board['post_count'] ?? 0);
                }
            }
        }

        $tags = [];
        if ($pane === 'tags') {
            $tags = $this->container->get(TagRepository::class)->catalogForViewer(
                $user?->id() ?? 0,
                $user?->isAdmin() ?? false,
                $request->str('q'),
            );
        }

        // The legacy embedded Notifications route stays addressable. The shared
        // bell owns normal navigation; the list is loaded only on demand.
        $notifications = [];
        $notificationPage = [];
        $notificationQuery = NotificationReadService::query(['filter' => $request->query('filter'), 'before' => $request->query('before')]);
        if ($user !== null && !empty($availablePanes['notices'])) {
            $notificationRepo = $this->container->get(NotificationReadService::class);
            if ($pane === 'notices') {
                $notificationPage = $notificationRepo->page($user, $notificationQuery['filter'] === 'unread', $notificationQuery['before']);
                $notificationPage['items'] = array_map(static fn (array $row): array => \App\Support\NotificationPresenter::item($row, $user), $notificationPage['items']);
                $notifications = $notificationPage['items'];
            }
        }

        $connectionMode = $request->query('connection') === 'following' ? 'following' : 'followers';
        $connections = [];
        $followerCount = 0;
        $followingCount = 0;
        if ($pane === 'connections' && $user !== null) {
            $followRepo = $this->container->get(FollowRepository::class);
            $followerCount = $followRepo->followerCount($user->id());
            $followingCount = $followRepo->followingCount($user->id());
            $connections = $connectionMode === 'following'
                ? $followRepo->listFollowing($user->id(), 100)
                : $followRepo->listFollowers($user->id(), 100);

            $candidateIds = array_values(array_map(static fn (array $person): int => (int) $person['id'], $connections));
            $blocked = $this->container->get(BlockRepository::class)->blockedMap($user->id(), $candidateIds);
            $connections = array_values(array_filter(
                $connections,
                static fn (array $person): bool => !isset($blocked[(int) $person['id']]),
            ));
        }

        return $this->view('home', [
            'pane' => $pane,
            'available_panes' => $availablePanes,
            'directory_sort' => $sort,
            'directory_peek' => $peek,
            'directory_groups' => $directoryGroups,
            'directory_totals' => $totals,
            'tags' => $tags,
            'tag_query' => $request->str('q'),
            'notification_page' => $notificationPage,
            'notification_return' => NotificationReadService::historyUrl('/', $notificationQuery),
            'notifications' => $notifications,
            'connection_mode' => $connectionMode,
            'connections' => $connections,
            'follower_count' => $followerCount,
            'following_count' => $followingCount,
        ]);
    }
}
