<?php

declare(strict_types=1);

namespace Tests\Integration\Worker;

use App\Mail\ArrayMailer;
use App\Repository\BlockRepository;
use App\Repository\BoardMemberRepository;
use App\Repository\BoardModeratorRepository;
use App\Repository\EmailDeliveryRepository;
use App\Repository\EmailSuppressionRepository;
use App\Repository\PostRepository;
use App\Repository\SavedFeedRepository;
use App\Repository\SettingRepository;
use App\Repository\SubscriptionRepository;
use App\Repository\TagRepository;
use App\Support\SavedFeedFilter;
use App\Worker\DailyDigestWorker;
use App\Worker\NotificationEmailWorker;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\TestCase;

final class TaggedSavedDigestTest extends TestCase
{
    private const QUEUE_AT = '2026-09-20 09:15:00';
    private const POST_AT = '2026-09-20 08:00:00';
    private array $author;
    private array $recipient;
    private int $uid;
    private int $jobId;
    private int $feedNumber = 0;
    private TagRepository $tags;
    private SavedFeedRepository $feeds;
    private SubscriptionRepository $subscriptions;
    private EmailDeliveryRepository $outbox;
    private ArrayMailer $mail;

    protected function setUp(): void
    {
        parent::setUp();
        $this->author = $this->makeUser();
        $this->recipient = $this->makeUser();
        $this->uid = (int) $this->recipient['id'];
        $this->db->run("UPDATE users SET timezone = 'UTC', digest_hour = 9 WHERE id = ?", [$this->uid]);
        $this->tags = new TagRepository($this->db);
        $this->feeds = new SavedFeedRepository($this->db);
        $this->subscriptions = new SubscriptionRepository($this->db);
        $this->outbox = new EmailDeliveryRepository($this->db);
        $this->mail = new ArrayMailer();
    }

    private function board(): array
    {
        $board = $this->makeBoard($this->makeCategory());
        $this->db->run('UPDATE boards SET tags_enabled = 1 WHERE id = ?', [$board['id']]);
        return $board;
    }

    private function tag(string $slug): int
    {
        return $this->tags->create('digest-' . $slug, $slug, null, (int) $this->author['id']);
    }

    private function topic(array $board, string $title, array $tags = [], ?array $author = null): array
    {
        $topic = $this->makeThread($board, $author ?? $this->author, $title);
        $this->tags->setForThread($topic['thread_id'], $tags, (int) $this->author['id']);
        $this->db->run('UPDATE posts SET created_at = ? WHERE id = ?', [self::POST_AT, $topic['post_id']]);
        return $topic;
    }

    private function reply(int $threadId, ?array $author = null, string $at = self::POST_AT): int
    {
        $id = $this->posting()->reply($this->userEntity($author ?? $this->author), $threadId, ['body' => 'A digest reply.']);
        $this->db->run('UPDATE posts SET created_at = ? WHERE id = ?', [$at, $id]);
        return $id;
    }

    private function feed(array $tagIds, array $boardIds = []): int
    {
        $name = 'My subjects ' . ++$this->feedNumber;
        return $this->feeds->create($this->uid, $name, SavedFeedFilter::encode($boardIds, $tagIds), true);
    }

    private function queue(): array
    {
        $this->mail->failNext = true;
        $worker = new DailyDigestWorker($this->db, $this->outbox, new EmailSuppressionRepository($this->db), $this->mail, $this->config);
        $stats = $worker->run(self::QUEUE_AT);
        self::assertSame(1, $stats['queued']);
        self::assertSame(1, $stats['retrying']);
        $job = $this->db->fetch("SELECT * FROM email_deliveries WHERE user_id = ? AND kind = 'digest'", [$this->uid]);
        self::assertSame('queued', $job['status']);
        $this->jobId = (int) $job['id'];
        return json_decode($job['payload'], true, 512, JSON_THROW_ON_ERROR);
    }

    private function emailWorker(): NotificationEmailWorker
    {
        return new NotificationEmailWorker($this->outbox, new EmailSuppressionRepository($this->db),
            new PostRepository($this->db), $this->users(), $this->mail, $this->config);
    }

    private function deliver(): string
    {
        $this->db->run('UPDATE email_deliveries SET next_attempt_at = NULL WHERE id = ?', [$this->jobId]);
        $stats = $this->emailWorker()->run(100, 'digest');
        self::assertSame(1, $stats['sent']);
        self::assertSame('sent', $this->outbox->find($this->jobId)['status']);
        $messages = $this->mail->to($this->recipient['email']);
        self::assertCount(1, $messages);
        self::assertStringNotContainsString('EXCLUDED', $messages[0]['html']);
        self::assertStringNotContainsString('EXCLUDED', $messages[0]['text']);
        return $messages[0]['text'];
    }

    public function test_retry_cannot_import_an_existing_post_from_another_source_a_later_tag_or_a_new_membership(): void
    {
        $alpha = $this->tag('alpha');
        $beta = $this->tag('beta');
        $board = $this->board();
        $private = $this->board();
        $alphaFeed = $this->feed([$alpha]);
        $betaFeed = $this->feed([$beta]);
        $this->makeAdmin();
        $this->actingAs($this->recipient);
        $this->assertRedirect($this->post('/settings/saved-feeds', [
            'name' => 'Both subjects daily', 'board_id' => '', 'tag_filter_present' => '1',
            'tag_ids' => [(string) $beta, (string) $alpha], 'digest_enabled' => '1',
        ]), '/settings/boards');
        $bothFeed = (int) $this->db->fetchValue('SELECT id FROM saved_feed_filters WHERE user_id = ? AND name = ?',
            [$this->uid, 'Both subjects daily']);

        $kept = $this->topic($board, 'Alpha topic', [$alpha]);
        $atEnd = $this->reply($kept['thread_id'], at: self::QUEUE_AT);
        $pending = $this->reply($kept['thread_id']);
        $this->posts()->setPending($pending, true);
        $anonymous = $this->reply($kept['thread_id']);
        $this->db->run('UPDATE posts SET is_anonymous = 1 WHERE id = ?', [$anonymous]);
        $deleted = $this->reply($kept['thread_id']);
        $this->db->run('UPDATE posts SET is_deleted = 1 WHERE id = ?', [$deleted]);
        $blocked = $this->makeUser();
        $this->reply($kept['thread_id'], $blocked);
        (new BlockRepository($this->db))->block($this->uid, (int) $blocked['id']);
        $this->reply($kept['thread_id'], $this->recipient);
        $this->reply($kept['thread_id'], at: '2026-09-19 09:15:00'); // Exclusive start.
        $this->reply($kept['thread_id'], at: '2026-09-20 09:15:01');

        $moves = $this->topic($board, 'EXCLUDED transferred between sources', [$beta]);
        $overlap = $this->topic($board, 'Two subjects', [$alpha, $beta]);
        $laterTag = $this->topic($board, 'EXCLUDED newly tagged');
        $this->topic($private, 'EXCLUDED newly accessible', [$alpha, $beta]);
        $this->db->run("UPDATE boards SET visibility = 'private' WHERE id = ?", [$private['id']]);
        $disabledBoard = $this->board();
        $this->topic($disabledBoard, 'EXCLUDED board just enabled tags', [$alpha, $beta]);
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [$disabledBoard['id']]);
        $muted = $this->topic($board, 'EXCLUDED previously muted', [$alpha, $beta]);
        $this->subscriptions->set($this->uid, 'thread', $muted['thread_id'], false, false, 'off');

        $payload = $this->queue();
        self::assertSame(1, $payload['version']);
        $sources = array_column($payload['sources']['saved_feeds'], null, 'id');
        self::assertSame([$kept['post_id'], $atEnd, $overlap['post_id']], $sources[$alphaFeed]['post_ids']);
        self::assertSame([$moves['post_id'], $overlap['post_id']], $sources[$betaFeed]['post_ids']);
        self::assertSame([$overlap['post_id']], $sources[$bothFeed]['post_ids']);
        self::assertSame([$alpha, $beta], $sources[$bothFeed]['filter']['tag_ids']);
        self::assertGreaterThanOrEqual($muted['post_id'], $payload['max_post_id']);

        $this->tags->setForThread($moves['thread_id'], [$alpha], (int) $this->author['id']);
        $this->tags->setForThread($laterTag['thread_id'], [$alpha, $beta], (int) $this->author['id']);
        (new BoardMemberRepository($this->db))->add((int) $private['id'], $this->uid, null);
        $this->db->run('UPDATE boards SET tags_enabled = 1 WHERE id = ?', [$disabledBoard['id']]);
        $this->subscriptions->delete($this->uid, 'thread', $muted['thread_id']);
        $this->posts()->setPending($pending, false);
        $this->db->run('UPDATE posts SET is_anonymous = 0 WHERE id = ?', [$anonymous]);
        $this->db->run('UPDATE posts SET is_deleted = 0 WHERE id = ?', [$deleted]);
        (new BlockRepository($this->db))->unblock($this->uid, (int) $blocked['id']);
        $this->reply($kept['thread_id']); // New id, backdated into the window.

        $text = $this->deliver();
        self::assertStringContainsString('Alpha topic (2 new)', $text);
        self::assertSame(1, substr_count($text, 'Two subjects (1 new)'));
    }

    public static function filterEdits(): array
    {
        return [
            'narrow tags' => [[0], [0, 1], ['Both']],
            'broaden tags' => [[0, 1], [0], ['Both']],
            'remove all tags' => [[0], [], ['First only', 'Both']],
            'replace tags' => [[0], [1], ['Both']],
            'add a tag to a legacy board-only job' => [[], [1], ['Both', 'Second only']],
        ];
    }

    #[DataProvider('filterEdits')]
    public function test_edits_intersect_with_the_original_filter(array $before, array $after, array $expected): void
    {
        $ids = [$this->tag('first'), $this->tag('second')];
        $resolve = static fn (array $indexes): array => array_map(static fn (int $i): int => $ids[$i], $indexes);
        $board = $this->board();
        $boards = [(int) $board['id']];
        $id = $this->feed($resolve($before), $boards);
        foreach (['First only' => [0], 'Both' => [0, 1], 'Second only' => [1]] as $title => $tags) {
            $this->topic($board, $title, $resolve($tags));
        }
        $this->topic($this->board(), 'EXCLUDED unrelated board', $ids);
        $payload = $this->queue();
        if ($before === []) {
            self::assertArrayNotHasKey('post_ids', $payload['sources']['saved_feeds'][0]);
            self::assertArrayNotHasKey('tag_ids', $payload['sources']['saved_feeds'][0]['filter']);
        }
        $this->feeds->update($this->uid, $id, 'Edited', SavedFeedFilter::encode([], $resolve($after)), true);
        $text = $this->deliver();
        foreach (['First only', 'Both', 'Second only'] as $title) {
            self::assertSame(in_array($title, $expected, true) ? 1 : 0, substr_count($text, "$title (1 new)"));
        }
    }

    public static function lostEligibility(): array
    {
        $changes = ['tag_disabled', 'tag_hidden', 'tag_deleted', 'tag_merged', 'tag_removed', 'board_tags_off', 'private_revoked',
            'tags_off', 'saved_feeds_off', 'feed_disabled', 'feed_deleted', 'corrupt_current', 'post_anonymous',
            'post_pending', 'post_deleted', 'thread_pending', 'thread_deleted', 'viewer_block', 'author_block',
            'thread_off', 'board_instant', 'board_email_off'];
        return array_combine($changes, array_map(static fn (string $change): array => [$change], $changes));
    }

    #[DataProvider('lostEligibility')]
    public function test_retry_drops_newly_ineligible_posts_and_retains_independent_sources(string $change): void
    {
        $tag = $this->tag('target');
        $board = $this->board();
        $bid = (int) $board['id'];
        $source = $this->feed([$tag], [$bid]);
        $topic = $this->topic($board, 'EXCLUDED after change', [$tag]);
        $this->db->run("UPDATE boards SET visibility = 'private' WHERE id = ?", [$bid]);
        $members = new BoardMemberRepository($this->db);
        $members->add($bid, $this->uid, null);
        $otherAuthor = $this->makeUser();
        $otherBoard = $this->board();
        $this->feed([], [(int) $otherBoard['id']]);
        $this->topic($otherBoard, 'Ordinary saved source', author: $otherAuthor);
        $subscribed = $this->topic($this->board(), 'Independent subscription', author: $otherAuthor);
        $this->subscriptions->set($this->uid, 'thread', $subscribed['thread_id'], true, true, 'daily');
        $payload = $this->queue();
        self::assertSame([$topic['post_id']], array_column($payload['sources']['saved_feeds'], null, 'id')[$source]['post_ids']);

        $flags = new SettingRepository($this->db);
        $blocks = new BlockRepository($this->db);
        if (in_array($change, ['tag_disabled', 'tag_hidden', 'tag_deleted', 'tag_merged', 'tags_off'], true)) {
            // The original tags must remain live even after the owner removes the constraint.
            $this->feeds->update($this->uid, $source, 'Broader', SavedFeedFilter::encode([$bid]), true);
        }
        match ($change) {
            'tag_disabled' => $this->db->run('UPDATE tags SET is_enabled = 0 WHERE id = ?', [$tag]),
            'tag_hidden' => $this->db->run("UPDATE tags SET visibility = 'hidden' WHERE id = ?", [$tag]),
            'tag_deleted' => $this->db->run('DELETE FROM tags WHERE id = ?', [$tag]),
            'tag_merged' => $this->tags->mergeInto($tag, $this->tag('replacement')),
            'tag_removed' => $this->tags->setForThread($topic['thread_id'], [], (int) $this->author['id']),
            'board_tags_off' => $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [$bid]),
            'private_revoked' => $members->remove($bid, $this->uid),
            'tags_off' => $flags->set('features', ['tags' => false]),
            'saved_feeds_off' => $flags->set('features', ['saved_feeds' => false]),
            'feed_disabled' => $this->feeds->disableDigest($this->uid, $source),
            'feed_deleted' => $this->feeds->delete($this->uid, $source),
            'corrupt_current' => $this->db->run('UPDATE saved_feed_filters SET filter_json = ? WHERE id = ?',
                ['{"sort":"latest","board_ids":[],"tag_ids":{}}', $source]),
            'post_anonymous' => $this->db->run('UPDATE posts SET is_anonymous = 1 WHERE id = ?', [$topic['post_id']]),
            'post_pending' => $this->posts()->setPending($topic['post_id'], true),
            'post_deleted' => $this->db->run('UPDATE posts SET is_deleted = 1 WHERE id = ?', [$topic['post_id']]),
            'thread_pending' => $this->db->run('UPDATE threads SET is_pending = 1 WHERE id = ?', [$topic['thread_id']]),
            'thread_deleted' => $this->db->run('UPDATE threads SET is_deleted = 1 WHERE id = ?', [$topic['thread_id']]),
            'viewer_block' => $blocks->block($this->uid, (int) $this->author['id']),
            'author_block' => $blocks->block((int) $this->author['id'], $this->uid),
            'thread_off' => $this->subscriptions->set($this->uid, 'thread', $topic['thread_id'], true, false, 'off'),
            'board_instant' => $this->subscriptions->set($this->uid, 'board', $bid, true, true, 'instant'),
            'board_email_off' => $this->subscriptions->set($this->uid, 'board', $bid, true, false, 'daily'),
        };
        $text = $this->deliver();
        self::assertStringContainsString('Independent subscription (1 new)', $text);
        self::assertSame($change === 'saved_feeds_off' ? 0 : 1, substr_count($text, 'Ordinary saved source (1 new)'));
    }

    public function test_queue_omits_unavailable_sources_and_retains_a_live_empty_source(): void
    {
        $board = $this->board();
        $live = $this->tag('live');
        $empty = $this->tag('no-activity');
        $disabled = $this->tag('disabled');
        $hidden = $this->tag('hidden');
        $this->db->run('UPDATE tags SET is_enabled = 0 WHERE id = ?', [$disabled]);
        $this->db->run("UPDATE tags SET visibility = 'hidden' WHERE id = ?", [$hidden]);
        $missing = max($live, $empty, $disabled, $hidden) + 100000;
        $good = $this->feed([$live]);
        $quiet = $this->feed([$empty]);
        foreach ([$disabled, $hidden, $missing] as $unavailable) { $this->feed([$live, $unavailable]); }
        $topic = $this->topic($board, 'Available topic', [$live]);
        $late = $this->topic($board, 'EXCLUDED new match for formerly empty source');
        $sources = array_column($this->queue()['sources']['saved_feeds'], null, 'id');
        self::assertSame([$good, $quiet], array_keys($sources));
        self::assertSame([$topic['post_id']], $sources[$good]['post_ids']);
        self::assertSame([], $sources[$quiet]['post_ids']);
        $this->tags->setForThread($late['thread_id'], [$empty], (int) $this->author['id']);
        self::assertStringContainsString('Available topic (1 new)', $this->deliver());
    }

    public function test_tags_disabled_at_queue_cannot_appear_on_retry_and_ordinary_sources_continue(): void
    {
        $tag = $this->tag('switched');
        $board = $this->board();
        $this->feed([$tag]);
        $this->topic($board, 'EXCLUDED flag off when queued', [$tag]);
        $other = $this->board();
        $ordinary = $this->feeds->create($this->uid, 'Explicitly empty tags',
            json_encode(['board_ids' => [(int) $other['id']], 'sort' => 'latest', 'tag_ids' => []], JSON_THROW_ON_ERROR), true);
        $this->topic($other, 'Board-only feed');
        $flags = new SettingRepository($this->db);
        $flags->set('features', ['tags' => false]);
        $sources = $this->queue()['sources']['saved_feeds'];
        self::assertSame([$ordinary], array_column($sources, 'id'));
        self::assertArrayNotHasKey('post_ids', $sources[0]);
        self::assertArrayNotHasKey('tag_ids', $sources[0]['filter']);
        $flags->set('features', ['tags' => true]);
        self::assertStringContainsString('Board-only feed (1 new)', $this->deliver());
    }

    public function test_explicit_tagged_board_keeps_direct_read_and_all_boards_keeps_discovery(): void
    {
        $tag = $this->tag('scope');
        $hidden = $this->board();
        $private = $this->board();
        $h = $this->topic($hidden, 'Explicit hidden board', [$tag]);
        $p = $this->topic($private, 'EXCLUDED revoked assigned access', [$tag]);
        $this->db->run("UPDATE boards SET visibility = 'hidden' WHERE id = ?", [$hidden['id']]);
        $this->db->run("UPDATE boards SET visibility = 'private' WHERE id = ?", [$private['id']]);
        $mods = new BoardModeratorRepository($this->db);
        $mods->assign((int) $private['id'], $this->uid);
        $direct = $this->feed([$tag], [(int) $hidden['id'], (int) $private['id']]);
        $discovery = $this->feed([$tag]);
        $sources = array_column($this->queue()['sources']['saved_feeds'], null, 'id');
        self::assertSame([$h['post_id'], $p['post_id']], $sources[$direct]['post_ids']);
        self::assertSame([], $sources[$discovery]['post_ids']);
        $mods->unassign((int) $private['id'], $this->uid);
        self::assertStringContainsString('Explicit hidden board (1 new)', $this->deliver());
    }

    public function test_anonymous_posts_are_excluded_for_board_thread_saved_and_overlapping_subscriptions(): void
    {
        $tag = $this->tag('anonymous');
        $subBoard = $this->board();
        $this->subscriptions->set($this->uid, 'board', (int) $subBoard['id'], true, true, 'daily');
        $overlap = $this->topic($subBoard, 'Overlap', [$tag]);
        $anonymous = $this->reply($overlap['thread_id']);
        $this->db->run('UPDATE posts SET is_anonymous = 1 WHERE id = ?', [$anonymous]);
        $this->feed([$tag]);
        $onlyBoard = $this->topic($subBoard, 'EXCLUDED anonymous board subscription');
        $thread = $this->topic($this->board(), 'EXCLUDED anonymous thread subscription');
        $this->subscriptions->set($this->uid, 'thread', $thread['thread_id'], true, true, 'daily');
        $savedBoard = $this->board();
        $this->feed([], [(int) $savedBoard['id']]);
        $onlySaved = $this->topic($savedBoard, 'EXCLUDED anonymous ordinary saved source');
        foreach ([$onlyBoard, $thread, $onlySaved] as $topic) {
            $this->db->run('UPDATE posts SET is_anonymous = 1 WHERE id = ?', [$topic['post_id']]);
        }
        $this->queue();
        self::assertSame(1, substr_count($this->deliver(), 'Overlap (1 new)'));
    }

    public function test_large_overlapping_tagged_sources_count_each_queued_post_once(): void
    {
        $a = $this->tag('many-a');
        $b = $this->tag('many-b');
        $topic = $this->topic($this->board(), 'Busy thread', [$a, $b]);
        for ($i = 0; $i < 9; $i++) {
            $this->db->run(
                "INSERT INTO posts (thread_id, user_id, body, body_html, created_at)
                 SELECT thread_id, user_id, 'Reply', 'Reply', created_at FROM posts WHERE thread_id = ?", [$topic['thread_id']],
            );
        }
        $this->feed([$a]);
        $this->feed([$b]);
        $sources = $this->queue()['sources']['saved_feeds'];
        self::assertCount(512, $sources[0]['post_ids']);
        self::assertSame($sources[0]['post_ids'], $sources[1]['post_ids']);
        self::assertStringContainsString('Busy thread (512 new)', $this->deliver());
    }

    public function test_invalid_typed_tagged_sources_fail_permanently_and_a_later_v1_job_drains(): void
    {
        $tag = $this->tag('batch');
        $topic = $this->topic($this->board(), 'Valid tagged digest', [$tag]);
        $post = $topic['post_id'];
        $source = ['id' => $this->feed([$tag]), 'filter' => ['sort' => 'latest', 'board_ids' => [], 'tag_ids' => [$tag]], 'post_ids' => [$post]];
        $payload = ['version' => 1, 'window_start_utc' => '2026-09-19 09:15:00', 'window_end_utc' => self::QUEUE_AT,
            'max_post_id' => $post, 'sources' => ['subscriptions' => [], 'saved_feeds' => [$source]]];
        $invalid = [];
        $missing = $source;
        unset($missing['post_ids']);
        $invalid[] = $missing;
        foreach ([null, false, '1', 1, (object) [], (object) ['0' => $post], ['1'], [true], [1.5], [-1], [0], [$post, $post], [$post + 1]] as $bad) {
            $invalid[] = ['post_ids' => $bad] + $source;
        }
        foreach ([(object) [], (object) ['0' => $tag], ['1'], [$tag, $tag], [1, 2, 3, 4, 5, 6], [0], null] as $bad) {
            $invalid[] = ['filter' => ['tag_ids' => $bad] + $source['filter']] + $source;
        }
        $invalid[] = ['filter' => ['sort' => 'latest', 'board_ids' => []]] + $source;
        $jobs = [];
        foreach ($invalid as $bad) {
            $job = $payload;
            $job['sources']['saved_feeds'] = [$bad];
            $jobs[] = $this->outbox->enqueue($this->uid, $this->recipient['email'], 'digest', null, null, $job);
        }
        $valid = $this->outbox->enqueue($this->uid, $this->recipient['email'], 'digest', null, null, $payload);
        $stats = $this->emailWorker()->run(100, 'digest');
        self::assertSame(count($invalid), $stats['failed']);
        self::assertSame(0, $stats['retrying']);
        self::assertSame(1, $stats['sent']);
        foreach ($jobs as $id) {
            $row = $this->outbox->find($id);
            self::assertSame('failed', $row['status']);
            self::assertSame('invalid_digest_payload', $row['error']);
            self::assertNull($row['next_attempt_at']);
        }
        self::assertSame('sent', $this->outbox->find($valid)['status']);
        self::assertStringContainsString('Valid tagged digest (1 new)', $this->mail->to($this->recipient['email'])[0]['text']);
    }
}
