<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\BoardMemberRepository;
use App\Repository\TagRepository;
use App\Repository\ThreadUserRepository;
use Tests\Support\TestCase;

/** The repository contract behind the Discussions unread lens and row cues (Release A). */
final class AppDiscussionUnreadTest extends TestCase
{
    private const CUTOVER = '2026-01-01 00:00:00';

    public function test_unread_state_matches_unread_flags_and_only_unopened_topics_are_new(): void
    {
        $author = $this->makeUser();
        $readerId = (int) $this->makeUser()['id'];
        $board = $this->makeBoard($this->makeCategory());
        $tu = new ThreadUserRepository($this->db);
        $ids = [];
        foreach (['new', 'replied', 'read', 'marked', 'starred', 'snoozed', 'old_replied', 'old_quiet'] as $state) {
            $topic = $this->makeThread($board, $author, 'State ' . $state);
            $id = $ids[$state] = (int) $topic['thread_id'];
            if (in_array($state, ['replied', 'read', 'marked'], true)) { $tu->markRead($readerId, $id, (int) $topic['post_id']); }
            if (str_starts_with($state, 'old_')) {
                $this->db->run("UPDATE threads SET created_at = '2025-06-01 00:00:00', last_post_at = '2025-06-01 00:00:00' WHERE id = ?", [$id]);
            }
            if ($state === 'replied' || $state === 'old_replied') {
                $this->posting()->reply($this->userEntity($author), $id, ['body' => 'A newer reply.']);
            }
            match ($state) {
                'marked' => $tu->markUnread($readerId, $id),
                'starred' => $tu->setStar($readerId, $id, true),
                'snoozed' => $tu->setSnooze($readerId, $id, '2999-01-01 00:00:00'),
                default => null,
            };
        }
        $rows = array_column($this->threads()->discussions($readerId, false, [], 'active', 1, 50, true, self::CUTOVER)['threads'], null, 'id');
        $flags = $tu->unreadFlags($readerId, array_values($ids), self::CUTOVER);
        foreach ($ids as $state => $id) {
            self::assertSame($flags[$id] ? 1 : 0, (int) $rows[$id]['is_unread'], $state);
        }
        $where = fn (string $column): array => array_keys(array_filter($ids, fn (int $id): bool => (int) $rows[$id][$column] === 1));
        self::assertSame(['new', 'replied', 'marked', 'starred', 'snoozed', 'old_replied'], $where('is_unread'));
        self::assertSame(['new'], $where('is_unopened_new'));
    }

    public function test_unread_only_narrows_rows_totals_pages_and_related_counts(): void
    {
        $owner = $this->makeAdmin();
        $readerId = (int) $this->makeUser()['id'];
        $board = $this->makeBoard($this->makeCategory());
        $tags = new TagRepository($this->db);
        [$alpha, $beta, $gamma] = array_map(fn (string $slug): int => $tags->create($slug, ucfirst($slug), null, (int) $owner['id']), ['alpha', 'beta', 'gamma']);
        $tu = new ThreadUserRepository($this->db);
        $unread = [];
        foreach ([[[$alpha, $beta], false], [[$alpha, $beta], false], [[$alpha, $gamma], false], [[$alpha, $beta], true], [[$alpha], true]] as [$tagIds, $read]) {
            $topic = $this->makeThread($board, $owner);
            $tags->setForThread((int) $topic['thread_id'], $tagIds, (int) $owner['id']);
            if ($read) { $tu->markRead($readerId, (int) $topic['thread_id'], (int) $topic['post_id']); }
            else { $unread[] = (int) $topic['thread_id']; }
        }
        $related = static fn (array $listing): array => array_map('intval', array_column($listing['related_tags'], 'thread_count', 'slug'));
        $all = $this->threads()->discussions($readerId, false, [$alpha], 'active', 1, 2, true, self::CUTOVER);
        self::assertSame([3, ['beta' => 3, 'gamma' => 1]], [$all['pages'], $related($all)]);
        $first = $this->threads()->discussions($readerId, false, [$alpha], 'active', 1, 2, true, self::CUTOVER, true);
        $second = $this->threads()->discussions($readerId, false, [$alpha], 'active', 2, 2, true, self::CUTOVER, true);
        self::assertSame([2, ['beta' => 2, 'gamma' => 1]], [$first['pages'], $related($first)]);
        $listed = array_map('intval', array_column([...$first['threads'], ...$second['threads']], 'id'));
        sort($listed);
        self::assertSame($unread, $listed);
        $guest = $this->threads()->discussions(0, false, [$alpha], 'active', 1, 2, true, null, true);
        self::assertSame(3, $guest['pages']);
        self::assertArrayNotHasKey('is_unread', $guest['threads'][0]);
    }

    public function test_rows_carry_starter_anonymity_and_board_visibility_for_listed_boards_only(): void
    {
        $starter = $this->makeUser(['username' => 'row_starter', 'display_name' => 'Row Starter']);
        $member = $this->makeUser();
        $category = $this->makeCategory();
        $open = $this->makeBoard($category, ['allow_anonymous' => 1]);
        $private = $this->makeBoard($category, ['visibility' => 'private']);
        foreach ([$starter, $member] as $user) {
            (new BoardMemberRepository($this->db))->add((int) $private['id'], (int) $user['id'], (int) $starter['id']);
        }
        $named = $this->makeThread($open, $starter, 'Named starter');
        $masked = $this->posting()->createThread($this->userEntity($starter), [
            'board_id' => (int) $open['id'], 'title' => 'Masked starter', 'body' => 'Posted anonymously.', 'is_anonymous' => '1',
        ]);
        $secret = $this->makeThread($private, $starter, 'Members only');
        $rows = array_column($this->threads()->discussions((int) $member['id'], false, [], 'active', 1, 20, true)['threads'], null, 'id');
        $row = $rows[$named['thread_id']];
        self::assertSame(['row_starter', 'Row Starter', 'user', 0, 'public'], [
            $row['author_username'], $row['author_display_name'], $row['author_role'], (int) $row['op_is_anonymous'], $row['board_visibility'],
        ]);
        self::assertSame(1, (int) $rows[$masked['thread_id']]['op_is_anonymous']);
        self::assertSame('private', $rows[$secret['thread_id']]['board_visibility']);
        $guest = array_map('strval', array_column($this->threads()->discussions(0, false, [], 'active', 1, 20, true)['threads'], 'id'));
        self::assertNotContains((string) $secret['thread_id'], $guest);
    }

    public function test_viewer_state_adds_no_query_per_row(): void
    {
        $owner = $this->makeAdmin();
        $readerId = (int) $this->makeUser()['id'];
        $board = $this->makeBoard($this->makeCategory());
        $tags = new TagRepository($this->db);
        $alpha = $tags->create('alpha', 'Alpha', null, (int) $owner['id']);
        $counts = [];
        foreach ([2, 10] as $more) {
            for ($i = 0; $i < $more; ++$i) {
                $tags->setForThread((int) $this->makeThread($board, $owner)['thread_id'], [$alpha], (int) $owner['id']);
            }
            $this->db->resetMetrics();
            $this->threads()->discussions($readerId, false, [$alpha], 'active', 1, 20, true, self::CUTOVER, true);
            $counts[] = $this->db->metrics()['queries'];
        }
        self::assertSame($counts[0], $counts[1]);
        self::assertLessThanOrEqual(4, $counts[1], 'Board labels, total, rows and related counts: one query each.');
    }

    public function test_enabled_public_tags_list_primary_subjects_first(): void
    {
        $actor = (int) $this->makeAdmin()['id'];
        $tags = new TagRepository($this->db);
        $tags->create('zeta', 'Zeta', null, $actor);
        $tags->create('alpha', 'Alpha', null, $actor);
        $tags->create('second', 'Second subject', null, $actor, 'primary', 'teal', 2);
        $tags->create('first', 'First subject', null, $actor, 'primary', 'blue', 1);
        $hidden = $tags->create('hidden', 'Hidden', null, $actor);
        $tags->update($hidden, 'hidden', 'Hidden', null, true, 'hidden');
        $off = $tags->create('off', 'Off', null, $actor, 'primary');
        $tags->update($off, 'off', 'Off', null, false);
        self::assertSame(['first', 'second', 'alpha', 'zeta'], array_column($tags->allEnabledOrdered(), 'slug'));
    }
}
