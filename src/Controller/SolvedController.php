<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\FeatureFlags;
use App\Core\NotFoundException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Repository\PostRepository;
use App\Repository\ThreadRepository;
use App\Service\SolvedAnswerService;

/**
 * Accept / un-accept a thread's answer (COMMUNITY §11). Authorized to the topic
 * author and board moderators (enforced in SolvedAnswerService). PRG back to the
 * thread for the no-JavaScript path.
 *
 * The outcome is reported beside the reply acted on (`post-accept-feedback-{id}`),
 * where ThreadController offers Undo to the member who made the change. An Undo
 * form names that reply as `return_post`, so undoing lands the reader back at it,
 * and the change it undoes as `undo_of`, which SolvedAnswerService checks again
 * under the topic lock.
 */
final class SolvedController extends Controller
{
    /** Accept the post {id} as its thread's answer. @param array<string,string> $params */
    public function accept(Request $request, array $params): Response
    {
        $this->requireCommunity();
        $user = $this->requireUser();

        $postId = (int) ($params['id'] ?? 0);
        $post = $this->container->get(PostRepository::class)->findWithContext($postId);
        if ($post === null || (int) $post['is_deleted'] === 1) {
            throw new NotFoundException('That answer could not be found.');
        }
        $threadId = (int) $post['thread_id'];
        if ($request->post('thread_id') !== null && $request->int('thread_id') !== $threadId) {
            throw new NotFoundException('That answer could not be found.');
        }
        $slug = (string) $post['thread_slug'];
        $boardId = (int) $post['board_id'];

        // Undo of a change re-accepts the previous answer from beside the reply
        // the member had just accepted; that reply is where they still are, so
        // its outcome, or its refusal, is reported there.
        $returnPost = $this->returnPost($request, $threadId);
        try {
            $outcome = $this->container->get(SolvedAnswerService::class)
                ->mark($user, $threadId, $postId, $request->post('replace') === '1', $this->undoOf($request));
        } catch (ValidationException $e) {
            return $this->acceptFeedback($threadId, $slug, $boardId, $returnPost ?? $postId, $e->first(), true);
        }
        if ($returnPost !== null && $returnPost !== $postId && $outcome === SolvedAnswerService::CHANGED) {
            return $this->acceptFeedback($threadId, $slug, $boardId, $returnPost, 'Previous answer restored.');
        }
        return $this->acceptFeedback($threadId, $slug, $boardId, $postId, match ($outcome) {
            SolvedAnswerService::CHANGED => 'Accepted answer changed.',
            default => 'Marked as the answer.',
        });
    }

    /** Clear the accepted answer of thread {id}. @param array<string,string> $params */
    public function unaccept(Request $request, array $params): Response
    {
        $this->requireCommunity();
        $user = $this->requireUser();

        $threadId = (int) ($params['id'] ?? 0);
        $thread = $this->container->get(ThreadRepository::class)->find($threadId);
        if ($thread === null) {
            throw new NotFoundException('Thread not found.');
        }
        $url = '/t/' . $threadId . '-' . (string) $thread['slug'];

        $returnPost = $this->returnPost($request, $threadId);
        try {
            $this->container->get(SolvedAnswerService::class)->unmark($user, $threadId, $this->undoOf($request));
        } catch (ValidationException $e) {
            if ($returnPost !== null) {
                return $this->acceptFeedback($threadId, (string) $thread['slug'], (int) $thread['board_id'], $returnPost, $e->first(), true);
            }
            return $this->redirectWithFlash($this->threadPageReturn($request, $url), $e->first(), null, true);
        }
        if ($returnPost !== null) {
            return $this->acceptFeedback($threadId, (string) $thread['slug'], (int) $thread['board_id'], $returnPost, 'Cleared the accepted answer.');
        }
        return $this->redirectWithFlash($this->threadPageReturn($request, $url), 'Cleared the accepted answer.');
    }

    /** The audit row an Undo form names (`undo_of`), when the request is an Undo. */
    private function undoOf(Request $request): ?int
    {
        $id = $request->int('undo_of');
        return $id > 0 ? $id : null;
    }

    /**
     * Report an accept outcome beside one reply, on the page that holds it for
     * this reader (staff page through the retained stubs of removed replies).
     */
    private function acceptFeedback(int $threadId, string $slug, int $boardId, int $postId, string $message, bool $error = false): Response
    {
        $target = 'post-accept-feedback-' . $postId;
        $includeDeleted = in_array(true, $this->postModerationPermissions($this->currentUser(), $boardId), true);
        return $this->redirectWithFlash(
            $this->postLocation($threadId, $slug, $postId, [], $includeDeleted, $target),
            $message,
            $target,
            $error,
        );
    }

    /** The posted `return_post`, when it is a live post of this topic. */
    private function returnPost(Request $request, int $threadId): ?int
    {
        $postId = $request->int('return_post');
        if ($postId <= 0) {
            return null;
        }
        $post = $this->container->get(PostRepository::class)->find($postId);
        return $post !== null && (int) $post['thread_id'] === $threadId
            && (int) $post['is_deleted'] === 0 && (int) $post['is_pending'] === 0
            ? $postId
            : null;
    }

    private function requireCommunity(): void
    {
        if (!$this->container->get(FeatureFlags::class)->enabled('community')) {
            throw new NotFoundException('Not found.');
        }
    }
}
