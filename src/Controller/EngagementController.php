<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\Database;
use App\Core\FeatureFlags;
use App\Core\NotFoundException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Domain\User;
use App\Repository\BoardRepository;
use App\Repository\PostRepository;
use App\Repository\ReactionRepository;
use App\Repository\ThreadUserRepository;
use App\Repository\UserRepository;
use App\Security\BoardPolicy;
use App\Security\WriteGate;
use App\Service\BadgeService;
use App\Service\ReactionService;
use App\Service\ThreadReadService;
use App\Support\Markdown;
use App\Support\Str;

/**
 * Personal engagement actions: react to a post, star a thread (P2-01/P2-02),
 * and set read state by hand — one topic, or a whole board.
 *
 * Every action is a CSRF-protected POST with two response paths — a JSON
 * fragment for the enhanced UI and a Post/Redirect/Get back to the thread for
 * the no-JavaScript path (PHASE_2_PLAN §8 "No-JS operation").
 */
final class EngagementController extends Controller
{
    /** @param array<string,string> $params */
    public function react(Request $request, array $params): Response
    {
        $this->requireEngagement();
        $user = $this->requireUser();
        $postId = (int) ($params['id'] ?? 0);
        $emoji = (string) $request->post('emoji', '');

        try {
            $result = $this->container->get(ReactionService::class)->toggle($user, $postId, $emoji);
        } catch (ValidationException $e) {
            if ($request->wantsJson()) {
                return Response::json(['ok' => false, 'error' => $e->first()], 422);
            }
            throw new NotFoundException('That reaction is not available.');
        }

        $post = $result['post'];

        // A received reaction may cross a reputation badge milestone for the
        // post author (Appreciated / Well-Liked). Idempotent + cheap when not due.
        if ($result['state'] === 'added' && (int) $post['user_id'] !== $user->id()
            && $this->container->get(FeatureFlags::class)->enabled('community')) {
            $this->container->get(BadgeService::class)->evaluateForUser((int) $post['user_id']);
        }

        if ($request->wantsJson()) {
            $summary = $this->container->get(ReactionService::class)->summary($user, $postId, $emoji);
            return Response::json([
                'ok' => true,
                'state' => $result['state'],
                'emoji' => $emoji,
                'counts' => $summary['counts'],
                'reactors' => $summary['reactors'],
            ]);
        }

        // Without JavaScript the page reloads at the post, so the result is
        // said there (thread-view audit U7); the enhanced tray announces it.
        return $this->redirectWithFlash(
            $this->reactionLocation($post, $user),
            $result['state'] === 'added' ? 'Reaction added.' : 'Reaction removed.',
            'post-feedback-' . $postId,
        );
    }

    /**
     * The reaction control without JavaScript (thread-view audit U17). A topic
     * page prints its reaction palette once, for app.js to copy into a post's
     * picker when it opens, so without script each picker is a link here. The
     * page offers every reaction the picker does, with the reader's own
     * pressed, and refuses whatever the toggle refuses: both go through
     * ReactionService::assertCanReact.
     *
     * @param array<string,string> $params
     */
    public function reactPage(Request $request, array $params): Response
    {
        $this->requireEngagement();
        $user = $this->requireUser();
        $postId = (int) ($params['id'] ?? 0);
        $reactions = $this->container->get(ReactionService::class);
        $post = $reactions->assertCanReact($user, $postId);
        $palette = $reactions->palette();

        // Anonymity is applied here, as the post itself applies it at render
        // time: an anonymous author is never named, not even in the heading.
        $author = $this->container->get(UserRepository::class)->find((int) $post['user_id']);
        $masked = mask_author(
            isset($author['display_name']) ? (string) $author['display_name'] : null,
            isset($author['username']) ? (string) $author['username'] : null,
            (string) ($author['role'] ?? 'user'),
            (int) ($post['is_anonymous'] ?? 0) === 1,
        );
        $kind = (int) $post['is_op'] === 1 ? 'opening post' : 'reply';
        $heading = match (true) {
            (int) $post['user_id'] === $user->id() => 'React to your ' . $kind,
            $masked['profile_url'] !== null => 'React to ' . $masked['label'] . '’s ' . $kind,
            default => 'React to this ' . $kind,
        };

        // Match the thread's in-memory fallback before stripping markup and spoilers.
        $html = (string) ($post['body_html'] ?? '');
        if (trim($html) === '') {
            $html = $this->container->get(Markdown::class)->render((string) $post['body'], ['link_mentions' => true]);
        }

        return $this->view('post_react', [
            'heading' => $heading,
            'post' => $post,
            'excerpt' => Str::discussionExcerpt($html),
            'allowed' => $palette['allowed'],
            'reaction_images' => $palette['images'],
            'mine' => $this->container->get(ReactionRepository::class)
                ->userReactionsForPosts($user->id(), [$postId])[$postId] ?? [],
            'back_url' => $this->reactionLocation($post, $user),
        ]);
    }

    /** @param array<string,mixed> $post */
    private function reactionLocation(array $post, User $viewer): string
    {
        // Staff see deleted rows in the same sequence as the post permalink.
        return $this->postLocation(
            (int) $post['thread_id'], (string) $post['thread_slug'], (int) $post['id'],
            includeDeleted: fn (): bool => in_array(true, $this->postModerationPermissions($viewer, (int) $post['board_id']), true),
        );
    }

    /** @param array<string,string> $params */
    public function star(Request $request, array $params): Response
    {
        $this->requireEngagement();
        $user = $this->requireUser();
        // Stars are persistent state, so suspended/banned accounts are blocked
        // here too, matching the reaction path and the central write gate.
        $this->container->get(WriteGate::class)->assertCanWrite($user);
        $threadId = (int) ($params['id'] ?? 0);

        $thread = $this->container->get(ThreadReadService::class)->loadForUser($user, $threadId);

        $threadUsers = $this->container->get(ThreadUserRepository::class);
        if (array_key_exists('starred', $request->allInput())) {
            $intent = $request->post('starred');
            if (!in_array($intent, ['0', '1', 0, 1], true)) {
                $message = 'Choose whether to star this topic.';
                if ($request->wantsJson()) {
                    return Response::json(['ok' => false, 'error' => $message], 422);
                }
                return $this->redirectWithFlash(
                    $this->localReturn($request, '/t/' . $threadId . '-' . $thread['slug']),
                    $message,
                );
            }
            $starred = $intent === '1' || $intent === 1;
            $threadUsers->setStar($user->id(), $threadId, $starred);
        } else {
            // Retained clients omit the desired state and keep the legacy toggle.
            $starred = $threadUsers->toggleStar($user->id(), $threadId);
        }

        if ($request->wantsJson()) {
            return Response::json(['ok' => true, 'starred' => $starred]);
        }

        $topicUrl = '/t/' . $threadId . '-' . $thread['slug'];
        $return = $this->localReturn($request, $topicUrl);
        // The topic head's star reports beside itself; a row's star returns to
        // its list with the page's own message.
        $target = $this->topicHeadFeedback($request, $threadId);
        if ($target !== null) {
            $return = $this->threadActionReturn($request, $topicUrl, $target);
        }
        return $this->redirectWithFlash($return, $starred ? 'Topic starred.' : 'Star removed.', $target);
    }

    /**
     * Set the viewer's read state on one topic by hand — the board row's
     * gutter marker. `state` is explicit rather than a toggle so a no-JS
     * double-submit, or a back-then-resubmit, lands on the state the member
     * actually clicked instead of flipping past it.
     *
     * Deliberately NOT behind WriteGate, unlike star(): opening a topic already
     * advances this same watermark for a suspended member, and suspension means
     * "read but not write" — refusing the manual marker while the automatic one
     * still fires would contradict itself.
     *
     * @param array<string,string> $params
     */
    public function readState(Request $request, array $params): Response
    {
        $this->requireEngagement();
        $user = $this->requireUser();
        $threadId = (int) ($params['id'] ?? 0);
        $thread = $this->container->get(ThreadReadService::class)->loadForUser($user, $threadId);
        $state = $request->post('state');
        if (!is_string($state) || !in_array($state, ['read', 'unread'], true)) {
            $message = 'Choose Mark read or Mark unread.';
            if ($request->wantsJson()) {
                return Response::json(['ok' => false, 'error' => $message], 422);
            }
            return $this->redirectWithFlash(
                $this->localReturn($request, '/t/' . $threadId . '-' . $thread['slug']),
                $message,
            );
        }
        $unread = $state === 'unread';

        $threadUsers = $this->container->get(ThreadUserRepository::class);
        if ($unread) {
            $threadUsers->markUnread($user->id(), $threadId);
        } else {
            // A null last_post_id means the topic has no posts to be read past.
            $lastPostId = (int) ($thread['last_post_id'] ?? 0);
            if ($lastPostId > 0) {
                $threadUsers->markRead($user->id(), $threadId, $lastPostId);
            }
        }

        if ($request->wantsJson()) {
            return Response::json(['ok' => true, 'unread' => $unread]);
        }

        $return = $this->localReturn($request, '/t/' . $threadId . '-' . $thread['slug']);
        return $this->redirectWithFlash($return, $unread ? 'Marked unread.' : 'Marked read.');
    }

    /**
     * Make one post the first unread post of its topic for this reader — the
     * post menu's "Mark unread from here" (thread-view audit U9). Like
     * readState() it is not behind WriteGate: it moves the reader's own read
     * position, which reading a page moves anyway.
     *
     * The form names the topic it was rendered in, so a post that has since
     * moved, a pending or deleted post and a topic the reader cannot read all
     * answer 404 and change nothing. It returns to the list the reader came
     * from, never to the topic: rendering the topic would read it again.
     * The message is scoped to the topic's row there.
     *
     * @param array<string,string> $params
     */
    public function markUnreadFrom(Request $request, array $params): Response
    {
        $this->requireEngagement();
        $user = $this->requireUser();
        $postId = (int) ($params['id'] ?? 0);
        $threadId = (int) $request->post('thread_id', '0');
        [$thread, $message] = $this->container->get(Database::class)->transaction(function () use ($user, $threadId, $postId): array {
            // Lock the submitted topic and its current board before checking
            // the post. Moves, deletions and approval changes cannot invalidate
            // the decision between the read gate and the cursor update.
            try {
                $thread = $this->container->get(ThreadReadService::class)->loadForUser($user, $threadId, true);
            } catch (NotFoundException) {
                // Do not tell the reader which topic an unreadable post is in.
                throw new NotFoundException('Post not found.');
            }
            $post = $this->container->get(PostRepository::class)->findForUpdate($postId);
            if (
                $post === null || (int) $post['is_deleted'] === 1 || (int) $post['is_pending'] === 1
                || (int) $post['thread_id'] !== $threadId
            ) {
                throw new NotFoundException('Post not found.');
            }
            if (!$this->container->get(ThreadUserRepository::class)->markUnreadFrom($user->id(), $threadId, $postId)) {
                throw new NotFoundException('Post not found.');
            }

            if ((int) $post['is_op'] === 1) {
                $message = 'Topic marked unread.';
            } elseif ((int) $post['is_anonymous'] === 1) {
                $message = 'Topic marked unread from that reply.';
            } else {
                $author = $this->container->get(UserRepository::class)->find((int) $post['user_id']);
                $label = mask_author($author['display_name'] ?? null, $author['username'] ?? null)['label'];
                $message = 'Topic marked unread from ' . $label . '’s reply.';
            }
            return [$thread, $message];
        }, ['thread_user']);
        // The return lands on the topic's row, so the message stands in that row
        // (a board's or a Discussions list's), and at the top of any other page.
        $board = '/c/' . rawurlencode((string) $thread['board_slug']) . '#board-topic-' . $threadId;
        return $this->redirectWithFlash($this->localReturn($request, $board), $message, 'topic-row-' . $threadId);
    }

    /**
     * Clear every unread topic on one board — the topics header's "Mark all
     * read". Read-gated like the board page itself, so it can never confirm the
     * existence of a board the member cannot see.
     *
     * @param array<string,string> $params
     */
    public function markBoardRead(Request $request, array $params): Response
    {
        $this->requireEngagement();
        $user = $this->requireUser();

        $board = $this->container->get(BoardRepository::class)
            ->findBySlug((string) ($params['slug'] ?? ''));
        if ($board === null) {
            throw new NotFoundException('Board not found.');
        }
        $isMember = $this->container->get(\App\Repository\BoardMemberRepository::class)
            ->isMember((int) $board['id'], $user->id());
        if (!$this->container->get(BoardPolicy::class)->canRead($board, $user, $isMember)) {
            throw new NotFoundException('Board not found.');
        }

        // One statement, but it touches every topic on the board — the project's
        // rule is that a multi-row mutation runs inside a transaction.
        $this->container->get(Database::class)->transaction(
            fn () => $this->container->get(ThreadUserRepository::class)
                ->markBoardRead($user->id(), (int) $board['id']),
        );

        if ($request->wantsJson()) {
            return Response::json(['ok' => true]);
        }

        $return = $this->localReturn($request, '/c/' . $board['slug']);
        return $this->redirectWithFlash($return, 'Board marked read.');
    }

    private function requireEngagement(): void
    {
        if (!$this->container->get(FeatureFlags::class)->enabled('engagement')) {
            throw new NotFoundException('Not found.');
        }
    }
}
