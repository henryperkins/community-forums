<?php

declare(strict_types=1);

namespace Tests\Integration\Service;

use App\Core\Database;
use App\Repository\BoardRepository;
use App\Repository\PostRepository;
use App\Repository\ThreadRepository;
use App\Repository\UserRepository;
use App\Security\BoardPolicy;
use App\Security\WriteGate;
use App\Service\PostingService;
use App\Support\HtmlSanitizer;
use App\Support\Markdown;
use PDO;
use PDOStatement;
use Tests\Support\TestCase;

/** Runs a callback when a post soft-delete is about to execute. */
final class TopicRetractionWriteStatement extends PDOStatement
{
    protected function __construct(private \Closure $beforeWrite) {}

    public function execute(?array $params = null): bool
    {
        if (str_starts_with($this->queryString, 'UPDATE posts SET is_deleted = 1')) {
            ($this->beforeWrite)();
        }
        return parent::execute($params);
    }
}

/**
 * The opener's retraction and a moderator's removal of the same topic can
 * overlap. The removal reads inside a transaction whose snapshot predates the
 * retraction's commit, so its topic tally decision needs a locked read.
 */
final class TopicRetractionRaceTest extends TestCase
{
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

    public function test_a_removal_overlapping_a_committed_retraction_drops_the_topic_tally_once(): void
    {
        // Commit no harness writes; this test removes every fixture it commits.
        $this->pdo->rollBack();
        $this->pdo->beginTransaction();
        $this->withoutHarnessTransaction(function (): void {
            $categoryId = $this->makeCategory('Retraction race');
            $board = $this->makeBoard($categoryId);
            $boardId = (int) $board['id'];
            $author = $this->makeUser();
            $authorId = (int) $author['id'];
            try {
                // A second topic keeps the clamped tallies above zero, so a
                // double decrement cannot hide behind the floor.
                $this->makeThread($board, $author, 'A topic that stays');
                $threadId = (int) $this->makeThread($board, $author, 'Retracted twice at once')['thread_id'];
                $before = $this->boards()->find($boardId);
                self::assertSame(2, (int) $before['thread_count']);

                $retracted = false;
                $removal = new Database($GLOBALS['__RB_TEST_DBCONFIG']);
                $removal->pdo()->setAttribute(PDO::ATTR_STATEMENT_CLASS, [TopicRetractionWriteStatement::class, [function () use ($threadId, $boardId, $authorId, &$retracted): void {
                    if (!$retracted) {
                        $retracted = true;
                        $this->posting()->purgeThread($threadId, $boardId, $authorId);
                    }
                }]]);
                // As in ModerationService::deletePost, the removal runs in an outer
                // transaction. Its first read fixes the snapshot, then the opener's
                // retraction commits before the removal writes.
                $removal->transaction(fn () => $this->postingOn($removal)->purgeThread($threadId, $boardId, $authorId));

                self::assertTrue($retracted, 'The retraction must commit between the removal\'s reads and its writes.');
                $after = $this->boards()->find($boardId);
                self::assertSame((int) $before['thread_count'] - 1, (int) $after['thread_count']);
                self::assertSame((int) $before['post_count'] - 1, (int) $after['post_count']);
                self::assertSame(1, (int) $this->users()->find($authorId)['post_count']);
                self::assertSame(1, (int) $this->threads()->find($threadId)['is_deleted']);
            } finally {
                if ($this->pdo->inTransaction()) {
                    $this->pdo->rollBack();
                }
                $this->db->run('DELETE FROM posts WHERE thread_id IN (SELECT id FROM threads WHERE board_id = ?)', [$boardId]);
                $this->db->run('DELETE FROM threads WHERE board_id = ?', [$boardId]);
                $this->db->run('DELETE FROM boards WHERE id = ?', [$boardId]);
                $this->db->run('DELETE FROM categories WHERE id = ?', [$categoryId]);
                $this->db->run('DELETE FROM users WHERE id = ?', [$authorId]);
            }
        });
    }
}
