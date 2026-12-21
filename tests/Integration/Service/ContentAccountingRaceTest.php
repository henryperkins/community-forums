<?php

declare(strict_types=1);

namespace Tests\Integration\Service;

use App\Core\App;
use App\Core\Database;
use App\Core\ForbiddenException;
use App\Core\ValidationException;
use App\Repository\BoardMemberRepository;
use App\Repository\BoardModeratorRepository;
use App\Repository\BoardRepository;
use App\Repository\ModerationLogRepository;
use App\Repository\PostRepository;
use App\Repository\ThreadRepository;
use App\Repository\ThreadUserRepository;
use App\Repository\UserRepository;
use App\Security\BoardAuthority;
use App\Security\BoardPolicy;
use App\Security\WriteGate;
use App\Service\ModerationService;
use App\Service\PostingService;
use App\Service\ThreadReadService;
use App\Support\HtmlSanitizer;
use App\Support\Markdown;
use PDO;
use PDOStatement;
use Tests\Support\TestCase;

/** Passes each statement's SQL to a callback just before it executes. */
final class ContentAccountingRaceStatement extends PDOStatement
{
    protected function __construct(private \Closure $beforeExecute) {}

    public function execute(?array $params = null): bool
    {
        ($this->beforeExecute)($this->queryString);
        return parent::execute($params);
    }
}

/**
 * Deletes, topic removals and approvals of the same content can overlap. One
 * side runs on a second connection, and the other commits on the harness
 * connection just before a chosen statement. Each side decides from the row it
 * has locked, so the public tallies count content only while it is live and
 * approved.
 */
final class ContentAccountingRaceTest extends TestCase
{
    private bool $interleaved = false;

    private function postingOn(Database $db): PostingService
    {
        return new PostingService(
            $db,
            new ThreadRepository($db),
            new PostRepository($db),
            new BoardRepository($db),
            new UserRepository($db),
            new Markdown(new HtmlSanitizer()),
            new WriteGate(),
            new BoardPolicy(),
            $this->config,
        );
    }

    private function moderationOn(Database $db): ModerationService
    {
        $threads = new ThreadRepository($db);
        $boards = new BoardRepository($db);
        $moderators = new BoardModeratorRepository($db);
        $authority = new BoardAuthority(new WriteGate(), $moderators, $boards);
        return new ModerationService(
            db: $db,
            threads: $threads,
            posts: new PostRepository($db),
            log: new ModerationLogRepository($db),
            posting: $this->postingOn($db),
            writeGate: new WriteGate(),
            boardMods: $moderators,
            boards: $boards,
            users: new UserRepository($db),
            boardAuthority: $authority,
            readService: new ThreadReadService($threads, new BoardPolicy(), new BoardMemberRepository($db), $authority),
        );
    }

    /**
     * A second connection that commits $interleave on the harness connection
     * once, just before the first of its statements that $at accepts.
     *
     * @param callable(string):bool $at
     */
    private function connection(callable $at, callable $interleave): Database
    {
        $db = new Database($GLOBALS['__RB_TEST_DBCONFIG']);
        $db->pdo()->setAttribute(PDO::ATTR_STATEMENT_CLASS, [ContentAccountingRaceStatement::class, [function (string $sql) use ($at, $interleave): void {
            if (!$this->interleaved && $at($sql)) {
                $this->interleaved = true;
                $interleave();
            }
        }]]);
        return $db;
    }

    private static function deletesAPost(string $sql): bool
    {
        // Pause just before the delete/removal transaction takes its canonical
        // thread lock, after its unlocked pre-checks have already read the row.
        return str_starts_with($sql, 'SELECT * FROM threads WHERE id = ? FOR UPDATE');
    }

    /**
     * Commits a board with an opener, a replier and a moderator, runs $race,
     * then removes every row it committed.
     *
     * @param callable(array<string,mixed>,array<string,mixed>,array<string,mixed>,array<string,mixed>):void $race
     */
    private function committedBoard(callable $race): void
    {
        // Commit no harness writes; only this test's fixtures are committed.
        $this->pdo->rollBack();
        $this->pdo->beginTransaction();
        $this->withoutHarnessTransaction(function () use ($race): void {
            $categoryId = $this->makeCategory('Content accounting race');
            $board = $this->makeBoard($categoryId);
            $boardId = (int) $board['id'];
            $people = [$this->makeUser(), $this->makeUser(), $this->makeAdmin()];
            $ids = implode(',', array_map(static fn (array $person): int => (int) $person['id'], $people));
            try {
                $race($board, ...$people);
            } finally {
                if ($this->pdo->inTransaction()) {
                    $this->pdo->rollBack();
                }
                $this->db->run("DELETE FROM moderation_log WHERE actor_id IN ($ids)");
                $this->db->run('DELETE FROM posts WHERE thread_id IN (SELECT id FROM threads WHERE board_id = ?)', [$boardId]);
                $this->db->run('DELETE FROM threads WHERE board_id = ?', [$boardId]);
                $this->db->run('DELETE FROM boards WHERE id = ?', [$boardId]);
                $this->db->run('DELETE FROM categories WHERE id = ?', [$categoryId]);
                $this->db->run("DELETE FROM users WHERE id IN ($ids)");
            }
        });
    }

    /** @return array{thread:int,reply:int} a live topic whose only reply waits for approval */
    private function heldReply(array $board, array $opener, array $replier): array
    {
        $threadId = (int) $this->makeThread($board, $opener, 'A topic with a held reply')['thread_id'];
        $this->db->run('UPDATE boards SET require_approval = 1 WHERE id = ?', [(int) $board['id']]);
        $replyId = $this->posting()->reply($this->userEntity($replier), $threadId, ['body' => 'A reply waiting for approval.']);
        self::assertSame(['is_deleted' => 0, 'is_pending' => 1], $this->flags('posts', $replyId));
        return ['thread' => $threadId, 'reply' => $replyId];
    }

    /**
     * @param array<string,array<string,mixed>> $people keyed by role
     * @return array<string,int>
     */
    private function tallies(array $board, int $threadId, array $people): array
    {
        $boardRow = $this->boards()->find((int) $board['id']);
        $tallies = [
            'topic replies' => (int) $this->threads()->find($threadId)['reply_count'],
            'board topics' => (int) $boardRow['thread_count'],
            'board posts' => (int) $boardRow['post_count'],
        ];
        foreach ($people as $role => $person) {
            $tallies[$role . ' posts'] = (int) $this->users()->find((int) $person['id'])['post_count'];
        }
        return $tallies;
    }

    /** @return array{is_deleted:int,is_pending:int} */
    private function flags(string $table, int $id): array
    {
        $row = $this->db->fetch("SELECT is_deleted, is_pending FROM $table WHERE id = ?", [$id]);
        return ['is_deleted' => (int) $row['is_deleted'], 'is_pending' => (int) $row['is_pending']];
    }

    public function test_a_removal_overlapping_a_committed_retraction_drops_the_topic_tally_once(): void
    {
        $this->committedBoard(function (array $board, array $opener, array $replier, array $moderator): void {
            // A second topic keeps the clamped tallies above zero, so a double
            // decrement cannot hide behind the floor.
            $this->makeThread($board, $opener, 'A topic that stays');
            $topic = $this->makeThread($board, $opener, 'Retracted twice at once');
            $threadId = (int) $topic['thread_id'];
            $people = ['opener' => $opener];
            self::assertSame(['topic replies' => 0, 'board topics' => 2, 'board posts' => 2, 'opener posts' => 2], $this->tallies($board, $threadId, $people));

            $removal = $this->connection(
                self::deletesAPost(...),
                fn () => $this->posting()->deleteOwnPost($this->userEntity($opener), (int) $topic['post_id'], true),
            );
            // The removal's transaction reads the topic, then the opener's
            // retraction commits before the removal writes.
            $this->moderationOn($removal)->deletePost($this->userEntity($moderator), (int) $topic['post_id'], 'Duplicate topic');

            self::assertTrue($this->interleaved, 'The retraction must commit between the removal\'s reads and its writes.');
            self::assertSame(['topic replies' => 0, 'board topics' => 1, 'board posts' => 1, 'opener posts' => 1], $this->tallies($board, $threadId, $people));
            self::assertSame(['is_deleted' => 1, 'is_pending' => 0], $this->flags('threads', $threadId));
        });
    }

    public function test_an_owner_cannot_retract_a_topic_locked_after_the_initial_check(): void
    {
        $this->committedBoard(function (array $board, array $opener): void {
            $topic = $this->makeThread($board, $opener, 'A topic locked during retraction');
            $threadId = (int) $topic['thread_id'];
            $postId = (int) $topic['post_id'];
            $before = $this->tallies($board, $threadId, ['opener' => $opener]);
            $owner = $this->connection(
                self::deletesAPost(...),
                fn () => $this->threads()->setLocked($threadId, true),
            );
            try {
                $this->postingOn($owner)->deleteOwnPost($this->userEntity($opener), $postId, true);
                self::fail('A topic locked before the deletion writes must stay intact.');
            } catch (ValidationException $e) {
                self::assertSame('This topic is locked. Ask a moderator to change or remove a post.', $e->first());
            }
            self::assertTrue($this->interleaved);
            self::assertSame($before, $this->tallies($board, $threadId, ['opener' => $opener]));
            self::assertSame(['is_deleted' => 0, 'is_pending' => 0], $this->flags('threads', $threadId));
            self::assertSame(['is_deleted' => 0, 'is_pending' => 0], $this->flags('posts', $postId));
        });
    }

    public function test_an_owner_cannot_retract_a_topic_another_member_replied_to_after_the_initial_check(): void
    {
        $this->committedBoard(function (array $board, array $opener, array $replier): void {
            $topic = $this->makeThread($board, $opener, 'A topic joined during retraction');
            $threadId = (int) $topic['thread_id'];
            $postId = (int) $topic['post_id'];
            $replyId = null;
            $owner = $this->connection(self::deletesAPost(...), function () use (&$replyId, $replier, $threadId): void {
                $replyId = $this->posting()->reply($this->userEntity($replier), $threadId, ['body' => 'A new contribution.']);
            });
            try {
                $this->postingOn($owner)->deleteOwnPost($this->userEntity($opener), $postId, true);
                self::fail('A newly joined member’s reply must not be removed.');
            } catch (ValidationException $e) {
                self::assertStringContainsString('once others have replied', $e->first());
            }
            self::assertTrue($this->interleaved);
            self::assertNotNull($replyId);
            self::assertSame(['topic replies' => 1, 'board topics' => 1, 'board posts' => 2, 'opener posts' => 1, 'replier posts' => 1], $this->tallies($board, $threadId, ['opener' => $opener, 'replier' => $replier]));
            self::assertSame(['is_deleted' => 0, 'is_pending' => 0], $this->flags('threads', $threadId));
            self::assertSame(['is_deleted' => 0, 'is_pending' => 0], $this->flags('posts', $postId));
            self::assertSame(['is_deleted' => 0, 'is_pending' => 0], $this->flags('posts', $replyId));
        });
    }

    public function test_an_owner_cannot_retract_a_topic_archived_after_the_initial_check(): void
    {
        $this->committedBoard(function (array $board, array $opener): void {
            $topic = $this->makeThread($board, $opener, 'A topic archived during retraction');
            $threadId = (int) $topic['thread_id'];
            $postId = (int) $topic['post_id'];
            $before = $this->tallies($board, $threadId, ['opener' => $opener]);
            $owner = $this->connection(
                self::deletesAPost(...),
                fn () => $this->boards()->setArchived((int) $board['id'], true),
            );
            try {
                $this->postingOn($owner)->deleteOwnPost($this->userEntity($opener), $postId, true);
                self::fail('A topic archived before the deletion writes must stay intact.');
            } catch (ForbiddenException $e) {
                self::assertSame('This board is archived and is read-only.', $e->getMessage());
            }
            self::assertTrue($this->interleaved);
            self::assertSame($before, $this->tallies($board, $threadId, ['opener' => $opener]));
            self::assertSame(['is_deleted' => 0, 'is_pending' => 0], $this->flags('threads', $threadId));
            self::assertSame(['is_deleted' => 0, 'is_pending' => 0], $this->flags('posts', $postId));
        });
    }

    public function test_mark_unread_refuses_a_reply_deleted_before_the_cursor_update(): void
    {
        $this->committedBoard(function (array $board, array $opener, array $replier, array $moderator): void {
            $topic = $this->makeThread($board, $opener, 'A topic with a disappearing reply');
            $threadId = (int) $topic['thread_id'];
            $target = $this->posting()->reply($this->userEntity($replier), $threadId, ['body' => 'A reply soon to be removed.']);
            $last = $this->posting()->reply($this->userEntity($opener), $threadId, ['body' => 'A later reply.']);
            $threadUsers = new ThreadUserRepository($this->db);
            $threadUsers->markRead((int) $opener['id'], $threadId, $last);
            $this->actingAs($opener);
            $reader = $this->connection(
                // Before the locked read gate, or (on the old implementation)
                // between its unlocked checks and the cursor repository's read.
                static fn (string $sql): bool => self::deletesAPost($sql)
                    || (str_starts_with($sql, 'SELECT id, created_at') && str_contains($sql, 'WHERE id = ? AND thread_id = ? AND is_deleted = 0 AND is_pending = 0')),
                fn () => $this->moderationOn($this->db)->deletePost($this->userEntity($moderator), $target, 'Removed before the cursor update.'),
            );
            $this->app = new App($this->config, $reader, $this->rateLimiter);
            $response = $this->post('/posts/' . $target . '/unread', ['thread_id' => $threadId]);
            self::assertTrue($this->interleaved);
            $this->assertStatus(404, $response);
            self::assertStringContainsString('Post not found.', $response->body());
            self::assertStringNotContainsString('Topic marked unread', $response->body());
            self::assertSame($last, (int) $threadUsers->find((int) $opener['id'], $threadId)['last_read_post_id']);
        });
    }

    public function test_an_owner_delete_after_a_committed_approval_reverses_the_reply(): void
    {
        $this->committedBoard(function (array $board, array $opener, array $replier): void {
            ['thread' => $threadId, 'reply' => $replyId] = $this->heldReply($board, $opener, $replier);
            $held = ['topic replies' => 0, 'board topics' => 1, 'board posts' => 1, 'replier posts' => 0];
            self::assertSame($held, $this->tallies($board, $threadId, ['replier' => $replier]));

            $owner = $this->connection(
                self::deletesAPost(...),
                fn () => self::assertTrue($this->posting()->approvePendingPost($replyId)),
            );
            $this->postingOn($owner)->deleteOwnPost($this->userEntity($replier), $replyId, true);

            self::assertTrue($this->interleaved, 'The approval must commit between the delete\'s read and its write.');
            self::assertSame($held, $this->tallies($board, $threadId, ['replier' => $replier]));
            self::assertSame(['is_deleted' => 1, 'is_pending' => 0], $this->flags('posts', $replyId));
        });
    }

    public function test_a_moderator_removal_after_a_committed_approval_reverses_the_reply(): void
    {
        $this->committedBoard(function (array $board, array $opener, array $replier, array $moderator): void {
            ['thread' => $threadId, 'reply' => $replyId] = $this->heldReply($board, $opener, $replier);
            $held = ['topic replies' => 0, 'board topics' => 1, 'board posts' => 1, 'replier posts' => 0];
            self::assertSame($held, $this->tallies($board, $threadId, ['replier' => $replier]));

            $removal = $this->connection(
                self::deletesAPost(...),
                fn () => self::assertTrue($this->posting()->approvePendingPost($replyId)),
            );
            $this->moderationOn($removal)->deletePost($this->userEntity($moderator), $replyId, 'Off topic');

            self::assertTrue($this->interleaved, 'The approval must commit between the removal\'s read and its write.');
            self::assertSame($held, $this->tallies($board, $threadId, ['replier' => $replier]));
            self::assertSame(['is_deleted' => 1, 'is_pending' => 0], $this->flags('posts', $replyId));
        });
    }

    public function test_an_approval_after_a_committed_owner_delete_leaves_the_reply_uncounted(): void
    {
        $this->committedBoard(function (array $board, array $opener, array $replier): void {
            ['thread' => $threadId, 'reply' => $replyId] = $this->heldReply($board, $opener, $replier);
            $held = ['topic replies' => 0, 'board topics' => 1, 'board posts' => 1, 'replier posts' => 0];

            $armed = false;
            $approval = $this->connection(
                function () use (&$armed): bool {
                    return $armed;
                },
                fn () => $this->posting()->deleteOwnPost($this->userEntity($replier), $replyId, true),
            );
            // The outer transaction keeps the approval's snapshot from before the
            // delete commits, as when the delete lands between its check and write.
            $approved = $approval->transaction(function () use ($approval, $replyId, &$armed): bool {
                $approval->fetchValue('SELECT is_pending FROM posts WHERE id = ?', [$replyId]);
                $armed = true;
                return $this->postingOn($approval)->approvePendingPost($replyId);
            });

            self::assertTrue($this->interleaved, 'The delete must commit before the approval checks the reply.');
            self::assertFalse($approved);
            self::assertSame($held, $this->tallies($board, $threadId, ['replier' => $replier]));
            self::assertSame(['is_deleted' => 1, 'is_pending' => 1], $this->flags('posts', $replyId));
        });
    }

    public function test_a_topic_approval_after_a_committed_retraction_leaves_the_topic_uncounted(): void
    {
        $this->committedBoard(function (array $board, array $opener): void {
            $this->db->run('UPDATE boards SET require_approval = 1 WHERE id = ?', [(int) $board['id']]);
            $topic = $this->makeThread($board, $opener, 'A held topic');
            $threadId = (int) $topic['thread_id'];
            self::assertSame(['is_deleted' => 0, 'is_pending' => 1], $this->flags('threads', $threadId));
            $held = ['topic replies' => 0, 'board topics' => 0, 'board posts' => 0, 'opener posts' => 0];
            self::assertSame($held, $this->tallies($board, $threadId, ['opener' => $opener]));

            $armed = false;
            $approval = $this->connection(
                function () use (&$armed): bool {
                    return $armed;
                },
                fn () => $this->posting()->deleteOwnPost($this->userEntity($opener), (int) $topic['post_id'], true),
            );
            $approved = $approval->transaction(function () use ($approval, $threadId, &$armed): bool {
                $approval->fetchValue('SELECT is_pending FROM threads WHERE id = ?', [$threadId]);
                $armed = true;
                return $this->postingOn($approval)->approvePendingThread($threadId);
            });

            self::assertTrue($this->interleaved, 'The retraction must commit before the approval checks the topic.');
            self::assertFalse($approved);
            self::assertSame($held, $this->tallies($board, $threadId, ['opener' => $opener]));
            self::assertSame(['is_deleted' => 1, 'is_pending' => 1], $this->flags('threads', $threadId));
        });
    }

    public function test_a_topic_removal_after_a_committed_reply_approval_reverses_the_reply(): void
    {
        $this->committedBoard(function (array $board, array $opener, array $replier, array $moderator): void {
            ['thread' => $threadId, 'reply' => $replyId] = $this->heldReply($board, $opener, $replier);
            $people = ['opener' => $opener, 'replier' => $replier];
            self::assertSame(['topic replies' => 0, 'board topics' => 1, 'board posts' => 1, 'opener posts' => 1, 'replier posts' => 0], $this->tallies($board, $threadId, $people));
            $openingPost = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$threadId]);

            $removal = $this->connection(
                self::deletesAPost(...),
                fn () => self::assertTrue($this->posting()->approvePendingPost($replyId)),
            );
            $this->moderationOn($removal)->deletePost($this->userEntity($moderator), $openingPost, 'Spam topic');

            self::assertTrue($this->interleaved, 'The approval must commit between the removal\'s reads and its writes.');
            self::assertSame(['topic replies' => 0, 'board topics' => 0, 'board posts' => 0, 'opener posts' => 0, 'replier posts' => 0], $this->tallies($board, $threadId, $people));
            self::assertSame(['is_deleted' => 1, 'is_pending' => 0], $this->flags('posts', $replyId));
        });
    }
}
