<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\FeatureFlags;
use App\Core\NotFoundException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Repository\PostRepository;
use App\Service\ModerationService;
use App\Service\PreferenceService;
use App\Service\ThreadSplitMergeService;

/**
 * Inline content moderation invoked from the thread view: pin/unpin,
 * lock/unlock, move, split/merge, and post restore. Authorization is
 * board-scoped and enforced in ModerationService (admin anywhere, or assigned
 * board moderator); the controller only requires a logged-in user. A failed
 * move/split/merge re-renders the thread view at 422 with the typed input
 * preserved (anti-draft-loss — same renderThread mechanism the reply and edit
 * forms use) instead of a flash redirect that drops it. Soft-deleting a post
 * lives in PostController::delete.
 */
final class ModerationController extends Controller
{
    /** @param array<string,string> $params */
    public function pin(Request $request, array $params): Response
    {
        return $this->setFlag($request, (int) $params['id'], 'pinned');
    }

    /** @param array<string,string> $params */
    public function lock(Request $request, array $params): Response
    {
        return $this->setFlag($request, (int) $params['id'], 'locked');
    }

    /** @param 'pinned'|'locked' $field */
    private function setFlag(Request $request, int $threadId, string $field): Response
    {
        try {
            $thread = $this->container->get(ModerationService::class)->setThreadFlag(
                $this->requireUser(), $threadId, $field, $request->post($field),
            );
        } catch (ValidationException $e) {
            return $this->renderThreadTool($request, $threadId, [
                'management_error' => $e->first(),
            ]);
        }
        $state = $thread['is_' . $field] ? $field : 'un' . $field;
        return $this->redirectWithFlash($this->threadPageReturn($request, $this->threadUrl($thread)), "Thread $state.");
    }

    /** @param array<string,string> $params */
    public function move(Request $request, array $params): Response
    {
        $user = $this->requireUser();
        $threadId = (int) ($params['id'] ?? 0);
        $destBoardId = (int) $request->int('board_id', 0);

        try {
            $result = $this->container->get(ModerationService::class)->moveThread($user, $threadId, $destBoardId);
        } catch (ValidationException $e) {
            return $this->renderThreadTool($request, $threadId, [
                'move_error' => $e->first(),
                'move_selected' => $destBoardId,
            ]);
        }

        $message = $result['moved'] ? 'Thread moved.' : 'Thread already in that board.';
        if ($result['moved'] && $result['tags_hidden'] && $this->container->get(FeatureFlags::class)->enabled('tags')) {
            $message = 'Thread moved. Tags are hidden on #' . $result['dest_board_name'] . ' because tagging is disabled there.';
        }
        return $this->redirectWithFlash($this->threadPageReturn($request, $this->threadUrl($result['thread'])), $message);
    }

    /** @param array<string,string> $params */
    public function split(Request $request, array $params): Response
    {
        $this->requireSplitMerge();
        $user = $this->requireUser();
        $threadId = (int) ($params['id'] ?? 0);
        $postIds = $this->postIds($request->post('post_ids', ''));
        try {
            $thread = $this->container->get(ThreadSplitMergeService::class)->split(
                $user,
                $threadId,
                $postIds,
                $request->str('title'),
            );
        } catch (ValidationException $e) {
            return $this->renderThreadTool($request, $threadId, [
                'restructure_error' => $e->first(),
                'restructure_field' => array_key_first($e->errors),
                'restructure_context' => 'split',
                'restructure_old' => [
                    'title' => $request->str('title'),
                    'post_ids' => $postIds,
                ],
            ]);
        }

        return $this->redirectWithFlash($this->threadUrl($thread), 'Thread split.');
    }

    /** @param array<string,string> $params */
    public function merge(Request $request, array $params): Response
    {
        $this->requireSplitMerge();
        $user = $this->requireUser();
        $threadId = (int) ($params['id'] ?? 0);
        $target = $request->post('target_thread_id');
        $targetId = (is_string($target) || is_int($target)) && ctype_digit((string) $target) ? (int) $target : 0;
        $service = $this->container->get(ThreadSplitMergeService::class);
        try {
            // Legacy single-submit forms can only reach the read-only review.
            if ($request->post('intent') !== 'confirm') {
                $plan = $service->reviewMerge($user, $threadId, $targetId);
                return $this->renderThreadTool($request, $threadId, [
                    'merge_review' => $plan,
                ], 200);
            }
            $token = $request->post('merge_token');
            $thread = $service->merge($user, $threadId, $targetId, is_string($token) ? $token : '');
        } catch (ValidationException $e) {
            return $this->renderThreadTool($request, $threadId, [
                'restructure_error' => $e->first(),
                'restructure_field' => array_key_first($e->errors),
                'restructure_context' => 'merge',
                'restructure_old' => [
                    'target_thread_id' => $request->str('target_thread_id'),
                ],
            ]);
        }

        return $this->redirectWithFlash($this->threadUrl($thread), 'Thread merged.');
    }

    /** @param array<string,string> $params post id */
    public function restorePost(Request $request, array $params): Response
    {
        $user = $this->requireUser();
        $postId = (int) ($params['id'] ?? 0);
        $post = $this->container->get(ModerationService::class)->restorePost($user, $postId, $request->str('reason'));
        $page = $this->container->get(PostRepository::class)->pageOfPost(
            (int) $post['thread_id'],
            $postId,
            $this->container->get(PreferenceService::class)->postsPerPage($user->id()),
            includeDeleted: true,
        );
        $location = '/t/' . (int) $post['thread_id'] . '-' . $post['thread_slug']
            . ($page > 1 ? '?page=' . $page : '') . '#p' . $postId;

        return $this->redirectWithFlash($location, 'Post restored.');
    }

    /** Reveal the author of an anonymous post (scoped + audited). @param array<string,string> $params post id */
    public function reveal(Request $request, array $params): Response
    {
        $user = $this->requireUser();
        $postId = (int) ($params['id'] ?? 0);
        $r = $this->container->get(ModerationService::class)->revealAuthor($user, $postId);
        return $this->redirectWithFlash(
            '/t/' . $r['thread_id'] . '-' . $r['thread_slug'] . '#p' . $r['post_id'],
            'Author of this anonymous post: ' . $r['username'] . ' (this reveal has been logged).',
        );
    }

    /** @param array<string,mixed> $thread */
    private function threadUrl(array $thread): string
    {
        return '/t/' . (int) $thread['id'] . '-' . $thread['slug'];
    }

    private function requireSplitMerge(): void
    {
        if (!$this->container->get(FeatureFlags::class)->enabled('split_merge')) {
            throw new NotFoundException('Not found.');
        }
    }

    /** @return list<int> */
    private function postIds(mixed $raw): array
    {
        $ids = is_array($raw) ? $raw : (preg_split('/[,\s]+/', (string) $raw, -1, PREG_SPLIT_NO_EMPTY) ?: []);
        // Preserve invalid selections as non-matching IDs. The service checks
        // the complete set after authorization, before moving any replies.
        return array_values(array_map(
            static fn (mixed $id): int => (is_string($id) || is_int($id)) && ctype_digit((string) $id) ? (int) $id : 0,
            $ids,
        ));
    }
}
