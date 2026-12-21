<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\BoardModeratorRepository;
use App\Repository\ReactionRepository;
use App\Repository\SettingRepository;
use App\Service\ReactionService;
use Tests\Support\TestCase;

final class AppThreadViewStudyTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->makeAdmin();
    }

    public function test_canonical_thread_keeps_a_semantic_forum_index_breadcrumb_without_board_identity(): void
    {
        $board = $this->makeBoard($this->makeCategory('Study breadcrumb'), ['slug' => 'study-breadcrumb']);
        $author = $this->makeUser(['username' => 'study_breadcrumb_author']);
        $thread = $this->makeThread($board, $author, 'A bounded reading surface', 'Opening record.');

        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $body = $page->body();

        $this->assertStatus(200, $page);
        self::assertStringContainsString('<nav class="breadcrumb" aria-label="Breadcrumb">', $body);
        self::assertStringContainsString('class="breadcrumb-back" href="/?pane=boards"', $body);
        self::assertStringContainsString('Forum index</a>', $body);
        self::assertStringContainsString('href="/c/' . $board['slug'] . '"', $body);
        self::assertStringContainsString('data-thread-study', $body);
        self::assertStringNotContainsString('data-board-identity', $body);
        self::assertStringNotContainsString('board-identity', $body);
    }

    public function test_board_origin_survives_navigation_and_reply_but_stays_out_of_permalinks(): void
    {
        $reader = $this->makeUser(['username' => 'board_reader']);
        $author = $this->makeUser(['username' => 'board_author']);
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'origin']);
        $topic = $this->makeThread($board, $author);
        $id = (int) $topic['thread_id'];
        $url = '/t/' . $id . '-' . $topic['slug'];
        $origin = ['from_board' => (string) $board['id'], 'board_page' => '2'];
        $query = http_build_query($origin);
        $back = '/c/origin?page=2#board-topic-' . $id;
        for ($i = 0; $i < 20; ++$i) {
            $this->posting()->reply($this->userEntity($author), $id, ['body' => 'Page filler ' . $i]);
        }

        $this->assertRedirect($this->get('/t/' . $id . '-old', ['page' => '2'] + $origin), $url . '?page=2&' . $query);
        $guest = $this->get($url, ['page' => '2'] + $origin)->body();
        self::assertStringContainsString('href="' . $back . '"', $guest);
        $next = $url . '?page=2&' . $query;
        self::assertStringContainsString('href="/login?next=' . rawurlencode($next) . '">Log in to reply</a>', $guest);
        self::assertDoesNotMatchRegularExpression('/<(?:link rel="canonical"|meta property="og:url")[^>]*from_board/', $guest);
        self::assertDoesNotMatchRegularExpression('/href="[^"]*from_board[^"]*#p\d+/', $guest);

        $login = $this->get('/login', ['next' => $next]);
        $this->assertSeeText($login, 'value="' . htmlspecialchars($next) . '"');
        $this->assertRedirect($this->post('/login', ['email' => $reader['email'], 'password' => 'password123', 'next' => $next]), $next);
        (new \App\Repository\ThreadUserRepository($this->db))->markRead((int) $reader['id'], $id, $topic['post_id']);
        $unread = $this->get($url, ['unread' => '1'] + $origin);
        // The unread jump lands on the divider (thread-view audit D5) and keeps the origin.
        $this->assertRedirectContains($unread, '?page=1&' . $query . '#first-unread');
        $page = $this->get($url, $origin)->body();
        self::assertStringContainsString('href="' . $url . '?' . htmlspecialchars($query) . '&amp;page=2"', $page);
        self::assertStringContainsString('action="/t/' . $id . '/reply"', $page);
        self::assertStringContainsString('name="board_page" value="2"', $page);
        $failed = $this->post('/t/' . $id . '/reply', ['page' => '2', 'body' => '   '] + $origin);
        $this->assertStatus(422, $failed);
        self::assertStringContainsString('href="' . $back . '"', $failed->body());
        self::assertStringContainsString('name="board_page" value="2"', $failed->body());
        $this->assertRedirectContains($this->post('/t/' . $id . '/reply', ['body' => 'A new reply'] + $origin), '?page=2&' . $query . '#p');
    }

    public function test_reply_returns_to_its_page_in_the_writers_moderation_view(): void
    {
        $board = $this->makeBoard($this->makeCategory());
        $author = $this->makeUser();
        $moderator = $this->makeUser(['role' => 'moderator']);
        (new BoardModeratorRepository($this->db))->assign((int) $board['id'], (int) $moderator['id']);
        $topic = $this->makeThread($board, $author);
        $id = (int) $topic['thread_id'];
        $posting = $this->posting();
        $writer = $this->userEntity($author);
        $deletedId = $posting->reply($writer, $id, ['body' => 'A reply later removed.']);
        $posting->deleteOwnPost($writer, $deletedId, true);
        for ($i = 0; $i < 18; ++$i) {
            $posting->reply($writer, $id, ['body' => 'Visible reply ' . $i]);
        }

        $this->actingAs($moderator);
        $origin = ['from_board' => (int) $board['id'], 'board_page' => 2];
        $reply = $this->post('/t/' . $id . '/reply', ['body' => 'The next page in the moderation view.'] + $origin);
        $this->assertRedirectContains($reply, '?page=2&' . http_build_query($origin) . '#p');
        $this->assertSeeText($this->get('/t/' . $id . '-' . $topic['slug'], ['page' => 2] + $origin), 'The next page in the moderation view.');
    }

    public function test_invalid_or_stale_origin_falls_back_to_the_current_board(): void
    {
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'destination']);
        $topic = $this->makeThread($board, $author);
        $url = '/t/' . $topic['thread_id'] . '-' . $topic['slug'];
        foreach ([[], ['board_page' => 1], ['from_board' => $board['id']], ['from_board' => 9999, 'board_page' => 1],
                  ['from_board' => [$board['id']], 'board_page' => 1], ['from_board' => $board['id'], 'board_page' => '1e2'],
                  ['from_board' => $board['id'], 'board_page' => '-1']] as $input) {
            self::assertStringContainsString('class="breadcrumb-board" href="/c/destination"', $this->get($url, $input)->body());
        }
    }

    public function test_moving_a_topic_invalidates_its_origin_and_a_missing_board_page_clamps(): void
    {
        $category = $this->makeCategory();
        $source = $this->makeBoard($category, ['slug' => 'old-board']);
        $dest = $this->makeBoard($category, ['slug' => 'new-board']);
        $topic = $this->makeThread($source, $this->makeUser());
        $id = (int) $topic['thread_id'];
        $url = '/t/' . $id . '-' . $topic['slug'];
        $this->threads()->setBoard($id, (int) $dest['id']);
        $this->assertSeeText($this->get($url, ['from_board' => $source['id'], 'board_page' => '2']), 'class="breadcrumb-board" href="/c/new-board"');
        $clamped = $this->get('/c/new-board', ['page' => '99']);
        $this->assertStatus(200, $clamped);
        $this->assertSeeText($clamped, 'id="board-topic-' . $id . '"');
        $this->assertDontSeeText($clamped, 'board_page=99');
    }

    public function test_star_remains_available_as_the_only_head_control(): void
    {
        (new \App\Repository\SettingRepository($this->db))->set('features', [
            'engagement' => true, 'notifications' => false, 'topic_workflow' => false,
            'tags' => false, 'polls' => false, 'community_memory' => false,
        ]);
        $board = $this->makeBoard($this->makeCategory());
        $topic = $this->makeThread($board, $this->makeUser());
        $this->actingAs($this->makeUser());
        $id = (int) $topic['thread_id'];
        $html = $this->get('/t/' . $id . '-' . $topic['slug'])->body();
        // The star is the head's own control (thread-view audit U1), so it
        // needs no drawer to live in: with every other subsystem off the head
        // shows it alone, with no Watch control and no Topic tools.
        self::assertSame(1, substr_count($html, 'id="topic-star-' . $id . '"'));
        self::assertStringContainsString('class="thread-facts-actions"', $html);
        self::assertStringNotContainsString('form="topic-star-' . $id . '"', $html);
        self::assertStringNotContainsString('data-thread-watch', $html);
        self::assertStringNotContainsString('data-topic-tools', $html);
    }

    public function test_participants_render_as_a_semantic_named_list(): void
    {
        $author = $this->makeUser(['username' => 'study_participant_author']);
        $replier = $this->makeUser(['username' => 'study_participant_replier']);
        $board = $this->makeBoard($this->makeCategory('Study participants'));
        $thread = $this->makeThread($board, $author, 'Participants form a list', 'Opening record.');
        $this->posting()->reply($this->userEntity($replier), (int) $thread['thread_id'], ['body' => 'A second voice.']);

        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $body = $page->body();

        $this->assertStatus(200, $page);
        // Preserve the named list without the old eyebrow, which wrapped
        // beside the identity group and truncated the byline (ADR 0030 #7).
        // The Forum theme gives that list a plain label (ADR 0056).
        self::assertStringContainsString('<ul class="thread-participants" aria-label="Participants">', $body);
        self::assertSame(2, substr_count($body, '<li class="participant"'));
        self::assertStringNotContainsString('<div class="thread-participants"', $body);
    }

    public function test_post_titles_use_the_real_title_service_and_stay_hidden_for_anonymous_posts(): void
    {
        $author = $this->makeUser([
            'username' => 'study_title_author',
        ]);
        $anonymous = $this->makeUser([
            'username' => 'study_hidden_title',
        ]);
        $this->db->run('UPDATE users SET title = ?, reputation = ? WHERE id = ?', ['Archivist', 5, $author['id']]);
        $this->db->run('UPDATE users SET title = ?, reputation = ? WHERE id = ?', ['Secret Warden', 1000, $anonymous['id']]);
        $board = $this->makeBoard($this->makeCategory('Study Titles'), ['allow_anonymous' => 1]);
        $thread = $this->makeThread($board, $author, 'Titles remain cosmetic', 'Opening record.');
        $this->posting()->reply($this->userEntity($anonymous), (int) $thread['thread_id'], [
            'body' => 'A masked contribution.',
            'is_anonymous' => 1,
        ]);

        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);

        $this->assertStatus(200, $page);
        self::assertStringContainsString('data-author-title="Archivist"', $page->body());
        self::assertStringNotContainsString('Secret Warden', $page->body());
        self::assertStringNotContainsString('data-author-title="Legend"', $page->body());
    }

    public function test_guest_keeps_the_public_ledger_without_write_tools(): void
    {
        $author = $this->makeUser(['username' => 'study_guest_author']);
        $board = $this->makeBoard($this->makeCategory('Study Guest'));
        $thread = $this->makeThread($board, $author, 'The public ledger remains', 'Opening record.');

        $this->actingAs($author);
        $this->assertRedirect($this->post('/t/' . $thread['thread_id'] . '/status', [
            'status' => 'needs_answer',
            'reason' => 'Awaiting counsel',
        ]));
        $this->logoutClient();

        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $this->assertStatus(200, $page);
        self::assertStringContainsString('data-thread-study', $page->body());
        self::assertStringContainsString('data-thread-status="needs_answer"', $page->body());
        self::assertStringContainsString('data-thread-status-history', $page->body());
        self::assertStringContainsString('Awaiting counsel', $page->body());
        self::assertStringContainsString('study_guest_author ·', $page->body());
        self::assertStringNotContainsString('data-topic-tools-open', $page->body());
        self::assertStringNotContainsString('action="/t/' . $thread['thread_id'] . '/status"', $page->body());
        self::assertStringNotContainsString('class="workflow-bar', $page->body());
    }

    public function test_guest_status_history_masks_anonymous_op_actor_identity(): void
    {
        $author = $this->makeUser([
            'username' => 'study_hidden_status_actor',
            'display_name' => 'Hidden Status Actor',
        ]);
        $board = $this->makeBoard($this->makeCategory('Study Private Ledger'), ['allow_anonymous' => 1]);
        $thread = $this->posting()->createThread($this->userEntity($author), [
            'board_id' => (int) $board['id'],
            'title' => 'Anonymous standing remains private',
            'body' => 'An anonymous opening record.',
            'is_anonymous' => 1,
        ]);

        $this->actingAs($author);
        $this->assertRedirect($this->post('/t/' . $thread['thread_id'] . '/status', [
            'status' => 'needs_answer',
            'reason' => 'Privacy-safe ledger actor',
        ]));
        $this->logoutClient();

        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $this->assertStatus(200, $page);
        self::assertSame(1, substr_count($page->body(), 'data-thread-status-history'));
        self::assertSame(1, preg_match(
            '/<details class="thread-status-history".*?<\/details>/s',
            $page->body(),
            $history,
        ));
        self::assertStringContainsString('Anonymous ·', $history[0]);
        self::assertStringNotContainsString('study_hidden_status_actor', $history[0]);
        self::assertStringNotContainsString('Hidden Status Actor', $history[0]);
    }

    public function test_member_gets_basic_topic_tools_but_no_moderation_forms(): void
    {
        $author = $this->makeUser(['username' => 'study_member_author']);
        $viewer = $this->makeUser(['username' => 'study_member_viewer']);
        $board = $this->makeBoard($this->makeCategory('Study Member'));
        $thread = $this->makeThread($board, $author, 'Member tools are scoped', 'Opening record.');

        $this->actingAs($viewer);
        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);

        $this->assertStatus(200, $page);
        self::assertStringContainsString('data-topic-tools-open', $page->body());
        self::assertStringContainsString('data-topic-tools', $page->body());
        // Topic tools wear the conventional settings mark; the retired
        // eight-point Imladris star is gone (ADR 0057).
        self::assertStringContainsString('icon-settings', $page->body());
        self::assertStringNotContainsString('icon-eight-point-star', $page->body());
        self::assertStringContainsString('icon-x', $page->body());
        // The reader's watch and snooze are in the head's Watch control
        // (thread-view audit U1); the drawer keeps the topic's own tools.
        self::assertStringContainsString(' data-thread-watch', $page->body());
        self::assertStringNotContainsString('data-topic-tools-section="watch"', $page->body());
        self::assertStringContainsString('data-topic-tools-section="standing"', $page->body());
        self::assertStringContainsString('action="/t/' . $thread['thread_id'] . '/snooze"', $page->body());
        self::assertStringNotContainsString('action="/mod/t/' . $thread['thread_id'] . '/pin"', $page->body());
    }

    public function test_workflow_open_and_solved_each_render_one_canonical_chip(): void
    {
        $op = $this->makeUser(['username' => 'study_status_op']);
        $answerer = $this->makeUser(['username' => 'study_status_answerer']);
        $board = $this->makeBoard($this->makeCategory('Study Status'));
        $thread = $this->makeThread($board, $op, 'One status at a time', 'Opening record.');

        $open = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        self::assertSame(1, substr_count($open->body(), 'data-thread-status="open"'));

        $answerId = $this->posting()->reply($this->userEntity($answerer), (int) $thread['thread_id'], ['body' => 'The answer.']);
        $this->actingAs($op);
        $this->assertRedirect($this->post('/posts/' . $answerId . '/accept'));
        $solved = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        self::assertSame(1, substr_count($solved->body(), 'data-thread-status="solved"'));
    }

    public function test_suspended_privileged_reader_gets_no_write_gated_thread_controls_in_default_gate_mode(): void
    {
        $suspended = $this->makeAdmin([
            'username' => 'study_suspended_admin',
            'status' => 'suspended',
            'suspended_until' => '2099-01-01 00:00:00',
        ]);
        $author = $this->makeUser(['username' => 'study_active_author']);
        $board = $this->makeBoard($this->makeCategory('Study Suspension'));
        $thread = $this->makeThread($board, $author, 'State beats role', 'Opening record.');
        $answer = $this->posting()->reply($this->userEntity($author), (int) $thread['thread_id'], ['body' => 'Candidate answer.']);

        $this->actingAs($suspended);
        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $html = $page->body();

        self::assertStringContainsString('Your account cannot post right now.', $html);
        self::assertStringNotContainsString('action="/mod/t/' . $thread['thread_id'] . '/pin"', $html);
        self::assertStringNotContainsString('action="/mod/t/' . $thread['thread_id'] . '/lock"', $html);
        self::assertStringNotContainsString('action="/posts/' . $answer . '/accept"', $html);
        self::assertStringNotContainsString('action="/t/' . $thread['thread_id'] . '/tags"', $html);
        self::assertStringNotContainsString('action="/t/' . $thread['thread_id'] . '/snooze"', $html);
        self::assertStringNotContainsString('data-topic-tools-section="memory"', $html);
        self::assertStringNotContainsString('data-topic-tools-section="management"', $html);
        self::assertStringNotContainsString('action="/t/' . $thread['thread_id'] . '/summary"', $html);
        self::assertStringNotContainsString('action="/t/' . $thread['thread_id'] . '/related"', $html);
        self::assertStringNotContainsString('action="/mod/t/' . $thread['thread_id'] . '/split"', $html);
        self::assertStringNotContainsString('action="/mod/t/' . $thread['thread_id'] . '/merge"', $html);
    }

    public function test_moderation_and_memory_forms_render_once_inside_scoped_tools(): void
    {
        $admin = $this->makeAdmin(['username' => 'study_tools_admin']);
        $author = $this->makeUser(['username' => 'study_tools_author']);
        $board = $this->makeBoard($this->makeCategory('Study Management'));
        $this->db->run('UPDATE boards SET assignment_mode = ?, wiki_enabled = 1 WHERE id = ?', ['staff', $board['id']]);
        $thread = $this->makeThread($board, $author, 'Management stays scoped', 'Opening record.');
        $this->posting()->reply($this->userEntity($author), (int) $thread['thread_id'], ['body' => 'Movable reply.']);

        $this->actingAs($admin);
        // The curator's memory forms now hang off the living brief itself rather than the
        // topic-tools drawer, so this topic needs a published brief for them to have a
        // home. Publishing through the real route keeps the "renders exactly once"
        // contract below intact instead of weakening it.
        $opPostId = (int) $this->db->fetchValue(
            'SELECT id FROM posts WHERE thread_id = ? AND is_op = 1',
            [(int) $thread['thread_id']],
        );
        $this->post('/t/' . $thread['thread_id'] . '/summary', [
            'body' => 'Curated brief so the curator footer has a home.',
            'source_post_ids' => (string) $opPostId,
        ]);

        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $html = $page->body();

        self::assertStringContainsString('data-topic-tools-section="memory"', $html);
        self::assertStringContainsString('data-topic-tools-section="management"', $html);
        self::assertSame(1, substr_count($html, 'action="/mod/t/' . $thread['thread_id'] . '/pin"'));
        self::assertSame(1, substr_count($html, 'action="/mod/t/' . $thread['thread_id'] . '/lock"'));
        self::assertSame(1, substr_count($html, 'action="/mod/t/' . $thread['thread_id'] . '/split"'));
        self::assertSame(1, substr_count($html, 'action="/mod/t/' . $thread['thread_id'] . '/merge"'));
        self::assertSame(1, substr_count($html, 'action="/t/' . $thread['thread_id'] . '/assign"'));
        self::assertSame(1, substr_count($html, 'action="/t/' . $thread['thread_id'] . '/poll"'));
        self::assertSame(1, substr_count($html, 'action="/t/' . $thread['thread_id'] . '/summary"'));
        self::assertSame(1, substr_count($html, 'action="/t/' . $thread['thread_id'] . '/summary/refresh"'));
        self::assertSame(1, substr_count($html, 'action="/t/' . $thread['thread_id'] . '/related"'));
        self::assertStringNotContainsString('class="workflow-actions', $html);
    }

    public function test_post_toolbar_is_signed_in_capability_scoped_and_no_js_reachable(): void
    {
        $author = $this->makeUser(['username' => 'study_toolbar_author']);
        $viewer = $this->makeUser(['username' => 'study_toolbar_viewer']);
        $board = $this->makeBoard($this->makeCategory('Study Toolbar'));
        $thread = $this->makeThread($board, $author, 'Actions remain real forms', 'Opening record.');

        $guest = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        self::assertStringNotContainsString('data-post-toolbar', $guest->body());

        $this->actingAs($viewer);
        $member = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        self::assertStringContainsString('data-post-toolbar', $member->body());
        self::assertStringContainsString('data-quote-post', $member->body());
        self::assertStringContainsString('data-copy-post', $member->body());
        self::assertStringContainsString('aria-label="Add a reaction"><svg class="icon icon-emoji-add"', $member->body());
        self::assertStringContainsString('icon-quote', $member->body());
        self::assertStringContainsString('icon-more-horizontal', $member->body());
        self::assertStringNotContainsString('Remove post', $member->body());
    }

    public function test_quote_is_hidden_when_an_active_viewer_cannot_reply(): void
    {
        $author = $this->makeAdmin(['username' => 'study_quote_author']);
        $viewer = $this->makeUser(['username' => 'study_quote_reader']);
        $board = $this->makeBoard($this->makeCategory('Study Quote'), ['post_min_role' => 'moderator']);
        $thread = $this->makeThread($board, $author, 'Quote follows reply authority', 'Opening record.');

        $this->actingAs($viewer);
        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);

        self::assertStringContainsString('data-post-toolbar', $page->body());
        self::assertStringContainsString('data-copy-post', $page->body());
        self::assertStringNotContainsString('data-quote-post', $page->body());
        self::assertStringContainsString("You don't have permission to reply in this board.", $page->body());
    }

    public function test_owner_edit_and_delete_forms_keep_one_native_no_js_copy(): void
    {
        $author = $this->makeUser(['username' => 'study_owner_actions']);
        $board = $this->makeBoard($this->makeCategory('Study Owner Actions'));
        $thread = $this->makeThread($board, $author, 'Owner actions remain native', 'Opening record.');
        $opId = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$thread['thread_id']]);

        $this->actingAs($author);
        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $html = $page->body();

        self::assertSame(1, substr_count($html, 'action="/posts/' . $opId . '/edit"'));
        self::assertSame(1, substr_count($html, 'action="/posts/' . $opId . '/delete"'));
        self::assertStringContainsString('id="post-edit-' . $opId . '"', $html);
        self::assertStringContainsString('data-post-disclosure-open="post-edit-' . $opId . '"', $html);
        self::assertStringContainsString('<summary class="linkbtn">Edit</summary>', $html);
    }

    public function test_moderator_post_forms_are_capability_scoped_single_copy_and_native_without_js(): void
    {
        $author = $this->makeUser(['username' => 'study_post_form_author']);
        $moderator = $this->makeUser(['username' => 'study_post_form_moderator']);
        $board = $this->makeBoard($this->makeCategory('Study Post Forms'), ['allow_anonymous' => 1]);
        $this->db->run('UPDATE boards SET wiki_enabled = 1 WHERE id = ?', [$board['id']]);
        (new BoardModeratorRepository($this->db))->assign((int) $board['id'], (int) $moderator['id']);
        $thread = $this->posting()->createThread($this->userEntity($author), [
            'board_id' => (int) $board['id'],
            'title' => 'Moderator forms remain native',
            'body' => 'Anonymous opening record.',
            'is_anonymous' => 1,
        ]);
        $opId = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$thread['thread_id']]);

        $this->actingAs($moderator);
        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $html = $page->body();

        self::assertSame(1, substr_count($html, 'action="/posts/' . $opId . '/delete"'));
        self::assertSame(1, substr_count($html, 'action="/mod/p/' . $opId . '/reveal"'));
        self::assertSame(1, substr_count($html, 'action="/posts/' . $opId . '/wiki"'));
        self::assertSame(1, substr_count($html, 'action="/posts/' . $opId . '/report"'));
        self::assertStringContainsString('id="post-remove-' . $opId . '"', $html);
        self::assertStringContainsString('id="post-report-' . $opId . '"', $html);
        self::assertStringContainsString('name="reason"', $html);
        self::assertStringContainsString('name="reason_code"', $html);
        // Every control in the remove/report forms carries an accessible name;
        // a placeholder alone is not one (audit follow-up).
        self::assertStringContainsString('aria-label="Reason for removal (required)"', $html);
        self::assertMatchesRegularExpression('~<label class="field"><span>Report reason</span>\s*<select[^>]+name="reason_code"[^>]+required~', $html);
        self::assertStringContainsString('aria-label="Report details (optional)"', $html);
    }

    public function test_suspended_admin_and_board_moderator_get_no_post_write_controls(): void
    {
        $author = $this->makeUser(['username' => 'study_suspended_post_author']);
        $reactor = $this->makeUser(['username' => 'study_reaction_seed']);
        $admin = $this->makeAdmin([
            'username' => 'study_suspended_post_admin',
            'status' => 'suspended',
            'suspended_until' => '2099-01-01 00:00:00',
        ]);
        $moderator = $this->makeUser(['username' => 'study_suspended_post_moderator']);
        $board = $this->makeBoard($this->makeCategory('Study Suspended Posts'), ['allow_anonymous' => 1]);
        $this->db->run('UPDATE boards SET wiki_enabled = 1 WHERE id = ?', [$board['id']]);
        (new BoardModeratorRepository($this->db))->assign((int) $board['id'], (int) $moderator['id']);
        $this->users()->setStatus((int) $moderator['id'], 'suspended', '2099-01-01 00:00:00');
        $thread = $this->posting()->createThread($this->userEntity($author), [
            'board_id' => (int) $board['id'],
            'title' => 'Account state closes post actions',
            'body' => 'Anonymous opening record.',
            'is_anonymous' => 1,
        ]);
        $opId = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$thread['thread_id']]);

        $this->actingAs($reactor);
        $this->assertRedirect($this->post('/posts/' . $opId . '/react', ['emoji' => '👍']));

        foreach ([$admin, $moderator] as $suspended) {
            $this->actingAs($suspended);
            $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
            $html = $page->body();

            self::assertStringContainsString('data-post-toolbar', $html);
            self::assertStringContainsString('data-copy-post', $html);
            self::assertStringContainsString('reaction reaction-static', $html);
            self::assertStringNotContainsString('data-quote-post', $html);
            self::assertStringNotContainsString('thread-reactions', $html);
            self::assertStringNotContainsString('/posts/' . $opId . '/react"', $html);
            self::assertStringNotContainsString('action="/posts/' . $opId . '/accept"', $html);
            self::assertStringNotContainsString('action="/posts/' . $opId . '/edit"', $html);
            self::assertStringNotContainsString('action="/posts/' . $opId . '/delete"', $html);
            self::assertStringNotContainsString('action="/mod/p/' . $opId . '/reveal"', $html);
            self::assertStringNotContainsString('action="/posts/' . $opId . '/wiki"', $html);
            self::assertStringNotContainsString('action="/posts/' . $opId . '/report"', $html);
            self::assertStringNotContainsString('data-post-disclosure-open', $html);
        }
    }

    public function test_stream_inserts_a_divider_when_the_utc_calendar_day_changes(): void
    {
        $author = $this->makeUser(['username' => 'study_day_author']);
        $board = $this->makeBoard($this->makeCategory('Study Days'));
        $thread = $this->makeThread($board, $author, 'Days divide the record', 'Opening record.');
        $reply = $this->posting()->reply($this->userEntity($author), (int) $thread['thread_id'], ['body' => 'A later record.']);
        $this->db->run("UPDATE posts SET created_at = '2026-07-13 09:00:00' WHERE id = ?", [$reply]);
        $this->db->run("UPDATE posts SET created_at = '2026-07-12 09:00:00' WHERE thread_id = ? AND is_op = 1", [$thread['thread_id']]);

        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        self::assertStringContainsString('data-post-day="2026-07-13"', $page->body());
    }

    /**
     * FT-01. The thread scrolls as one document, so server order IS the
     * reading order: topic head, then its tools, then the posts, then the composer.
     * Topic tools and the split/merge disclosure render inside .thread-scroll,
     * beneath the head and ahead of the stream and sticky dock. The wrapper now
     * flows naturally; it no longer takes height from a fixed-height reading pane.
     *
     * Anchored on 'thread-study-head', not '</header>': the first '</header>' in the
     * document belongs to the topbar, which makes an order assertion vacuous.
     */
    public function test_no_js_document_order_keeps_tools_beneath_head_and_each_form_once(): void
    {
        $admin = $this->makeAdmin(['username' => 'study_order_admin']);
        $author = $this->makeUser(['username' => 'study_order_author']);
        $board = $this->makeBoard($this->makeCategory('Study Order'));
        $this->db->run('UPDATE boards SET assignment_mode = ?, wiki_enabled = 1 WHERE id = ?', ['staff', $board['id']]);
        $thread = $this->makeThread($board, $author, 'Order stays readable', 'Opening record.');
        $this->posting()->reply($this->userEntity($author), (int) $thread['thread_id'], ['body' => 'A reply.']);

        $this->actingAs($admin);
        $html = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug'])->body();

        $scrollOpen = strpos($html, 'class="thread-scroll"');
        $head = strpos($html, 'thread-study-head');
        $tools = strpos($html, '<aside class="topic-tools"');
        $restructure = strpos($html, '<div class="thread-restructure-scrim"');
        $stream = strpos($html, 'class="post-stream"');
        $dock = strpos($html, 'class="thread-dock"');

        foreach ([
            'thread-scroll' => $scrollOpen,
            'thread-study-head' => $head,
            'topic-tools aside' => $tools,
            'thread-restructure' => $restructure,
            'post-stream' => $stream,
            'thread-dock' => $dock,
        ] as $label => $offset) {
            self::assertNotFalse($offset, $label . ' is missing from the thread document');
        }

        self::assertLessThan($head, $scrollOpen, '.thread-scroll must open before the topic head');
        self::assertLessThan($tools, $head, 'Topic tools must follow the topic head');
        self::assertLessThan($stream, $tools, 'Topic tools must precede the post stream');
        self::assertLessThan($stream, $restructure, 'Split/merge must precede the post stream');
        self::assertLessThan($dock, $stream, 'The composer dock must come last');

        // Tools and split/merge belong beneath the topic head, above the stream;
        // the sticky reply dock follows the reading content in document order.
        self::assertGreaterThan($tools, $dock, 'Topic tools must no longer follow the dock');
        self::assertGreaterThan($restructure, $dock, 'Split/merge must no longer follow the dock');

        // Every authorized action still renders exactly once (app.js uses
        // document-wide queries; a duplicate silently changes which node is trapped).
        foreach ([
            '/mod/t/' . $thread['thread_id'] . '/split',
            '/mod/t/' . $thread['thread_id'] . '/merge',
            '/mod/t/' . $thread['thread_id'] . '/pin',
            '/mod/t/' . $thread['thread_id'] . '/lock',
            '/t/' . $thread['thread_id'] . '/assign',
            '/t/' . $thread['thread_id'] . '/status',
            '/t/' . $thread['thread_id'] . '/reply',
        ] as $action) {
            self::assertSame(1, substr_count($html, 'action="' . $action . '"'), $action . ' must render exactly once');
        }
        self::assertSame(1, substr_count($html, '<aside class="topic-tools"'));
        self::assertSame(1, substr_count($html, '<details class="thread-restructure"'));

        // Split/merge must NOT become a descendant of the tools aside: app.js hides
        // [data-topic-tools] when opening the dialog, which would hide the dialog.
        $toolsClose = strpos($html, '</aside>', $tools);
        self::assertNotFalse($toolsClose);
        self::assertTrue(
            $restructure < $tools || $restructure > $toolsClose,
            'Split/merge must stay outside the Topic tools aside — app.js hides [data-topic-tools] '
                . 'when opening the dialog, which would hide the dialog, its close button and its scrim.',
        );
    }

    public function test_clearing_the_accepted_answer_asks_before_it_submits(): void
    {
        $author = $this->makeUser(['username' => 'study_unaccept_author']);
        $answerer = $this->makeUser(['username' => 'study_unaccept_answerer']);
        $board = $this->makeBoard($this->makeCategory('Study Unaccept'));
        $thread = $this->makeThread($board, $author, 'The solved mark can wait', 'Opening record.');
        $replyId = $this->posting()->reply($this->userEntity($answerer), $thread['thread_id'], [
            'body' => 'The record lives in the hall.',
        ]);

        $this->actingAs($author);
        $this->assertRedirectContains($this->post('/posts/' . $replyId . '/accept'), '/t/' . $thread['thread_id']);

        $page = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug']);
        $html = $page->body();
        self::assertMatchesRegularExpression('~<summary class="linkbtn">Clear accepted answer<svg[^>]*topic-tools-chevron.*?</svg>\s*</summary>~s', $html);
        self::assertStringContainsString('The solved mark comes off this topic.', $html);
        self::assertStringContainsString('You can mark another reply as the answer.', $html);
        self::assertStringContainsString('>Clear the accepted answer</button>', $html);
        self::assertStringContainsString('aria-label="More post actions"', $html);
        self::assertStringContainsString('class="composer-send-word">Reply</span>', $html);
        self::assertDoesNotMatchRegularExpression(
            '#<form method="post" action="/t/' . $thread['thread_id'] . '/unaccept"><input[^>]*><button class="linkbtn" type="submit">Clear accepted answer</button></form>#',
            $html,
        );
    }

    /**
     * D1: Delete in the post menu is a native two-step disclosure. Its only
     * form sits inside the disclosure, and the submit names what it removes.
     */
    public function test_own_reply_delete_asks_before_its_form_is_reachable(): void
    {
        $author = $this->makeUser(['username' => 'study_delete_author']);
        $replier = $this->makeUser(['username' => 'study_delete_replier']);
        $board = $this->makeBoard($this->makeCategory('Study Delete'));
        $thread = $this->makeThread($board, $author, 'A reply worth keeping', 'Opening record.');
        $replyId = $this->posting()->reply($this->userEntity($replier), $thread['thread_id'], ['body' => 'Second thoughts.']);

        $this->actingAs($replier);
        $html = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug'])->body();

        self::assertSame(1, substr_count($html, 'action="/posts/' . $replyId . '/delete"'), 'one delete form, and no one-click copy');
        self::assertMatchesRegularExpression(
            '~<details class="post-delete-confirm" data-post-delete>\s*<summary class="danger">.*?<span>Delete</span></summary>\s*'
            . '<div class="post-delete-panel">\s*<p class="post-delete-question"><strong>Delete this reply\?</strong> A moderator with permission can restore it\.</p>\s*'
            . '<form method="post" action="/posts/' . $replyId . '/delete" class="post-delete-actions">.*?'
            . '<button class="btn btn-small danger" type="submit" name="confirm" value="1">Delete reply</button>\s*'
            . '<button class="btn btn-small btn-secondary" type="button" data-post-delete-keep hidden>Keep it</button>~s',
            $html,
        );
    }

    /**
     * D9 / ADR 0036: the head's Star pill draws the commend star in outline
     * until the topic is starred, as the queue's icon toggle already does.
     */
    public function test_star_pill_draws_an_outline_star_until_the_topic_is_starred(): void
    {
        $author = $this->makeUser(['username' => 'study_star_author']);
        $reader = $this->makeUser(['username' => 'study_star_reader']);
        $board = $this->makeBoard($this->makeCategory('Study Star'));
        $thread = $this->makeThread($board, $author, 'A topic worth keeping', 'Opening record.');
        $topic = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];

        $this->actingAs($reader);
        $html = $this->get($topic)->body();
        self::assertMatchesRegularExpression(
            '~<button class="linkbtn star-btn" type="submit" aria-pressed="false"><svg class="icon icon-commend-star is-outline"~',
            $html,
        );

        $this->assertRedirect($this->post('/t/' . $thread['thread_id'] . '/star', ['starred' => '1', 'return' => $topic]));
        $html = $this->get($topic)->body();
        self::assertMatchesRegularExpression(
            '~<button class="linkbtn star-btn star-on" type="submit" aria-pressed="true"><svg class="icon icon-commend-star"~',
            $html,
        );
        self::assertDoesNotMatchRegularExpression('~star-btn star-on"[^>]*><svg class="icon icon-commend-star is-outline"~', $html);
    }

    public function test_own_unanswered_topic_delete_names_the_topic(): void
    {
        $author = $this->makeUser(['username' => 'study_delete_topic']);
        $board = $this->makeBoard($this->makeCategory('Study Delete Topic'));
        $thread = $this->makeThread($board, $author, 'Nobody has answered', 'Opening record.');
        $opId = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 1', [$thread['thread_id']]);

        $this->actingAs($author);
        $html = $this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug'])->body();

        self::assertMatchesRegularExpression(
            '~<summary class="danger">.*?<span>Delete topic</span></summary>\s*<div class="post-delete-panel">\s*'
            . '<p class="post-delete-question"><strong>Delete this topic\?</strong> You can’t undo this\.</p>\s*'
            . '<form method="post" action="/posts/' . $opId . '/delete" class="post-delete-actions">.*?'
            . 'type="submit" name="confirm" value="1">Delete topic</button>~s',
            $html,
        );
    }

    /**
     * Thread-view audit O5: a signature is said once per author on a page, under
     * their first post there, not under every post they wrote on it.
     */
    public function test_a_signature_shows_once_per_author_on_each_page(): void
    {
        $board = $this->makeBoard($this->makeCategory('Study signatures'), ['allow_anonymous' => 1]);
        $signer = $this->makeUser(['username' => 'study_signer']);
        $other = $this->makeUser(['username' => 'study_other']);
        $this->db->run('UPDATE users SET signature = ? WHERE id = ?', ['Signed, the signer', (int) $signer['id']]);
        $thread = $this->makeThread($board, $signer, 'Signed more than once', 'Opening record.');
        $opId = (int) $thread['post_id'];
        $posting = $this->posting();
        // Replies 1-24: odd ones by the other member, even ones by the signer.
        // Page 1 holds the opening post and replies 1-19; page 2, replies 20-24.
        $replies = [];
        for ($i = 1; $i <= 24; $i++) {
            $author = $i % 2 === 0 ? $signer : $other;
            $replies[$i] = $posting->reply($this->userEntity($author), (int) $thread['thread_id'], ['body' => 'Reply number ' . $i]);
        }
        $url = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];
        $signed = function (string $html): array {
            $ids = [];
            foreach ($this->xpath($html)->query('//article[@data-post][.//*[contains(concat(" ", @class, " "), " post-signature ")]]') as $article) {
                $ids[] = (int) substr((string) $article->getAttribute('id'), 1);
            }
            return $ids;
        };

        self::assertSame([$opId], $signed($this->get($url)->body()));
        self::assertSame([$replies[20]], $signed($this->get($url, ['page' => 2])->body()));
    }

    /**
     * An anonymous post shows no signature, and it does not use up its author's
     * one signature on the page: a missing signature under their next named post
     * would point back at the anonymous one.
     */
    public function test_an_anonymous_post_does_not_use_up_its_authors_signature(): void
    {
        $board = $this->makeBoard($this->makeCategory('Study anonymous signature'), ['allow_anonymous' => 1]);
        $signer = $this->makeUser(['username' => 'study_masked_signer']);
        $this->db->run('UPDATE users SET signature = ? WHERE id = ?', ['Signed, in the open', (int) $signer['id']]);
        $thread = $this->makeThread($board, $this->makeUser(), 'A question for anyone', 'Opening record.');
        $masked = $this->posting()->reply($this->userEntity($signer), (int) $thread['thread_id'], ['body' => 'Said without a name.', 'is_anonymous' => true]);
        $this->posting()->reply($this->userEntity($this->makeUser()), (int) $thread['thread_id'], ['body' => 'Someone in between.']);
        $named = $this->posting()->reply($this->userEntity($signer), (int) $thread['thread_id'], ['body' => 'Said with my name.']);

        $xpath = $this->xpath($this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug'])->body());
        $signature = './/*[contains(concat(" ", @class, " "), " post-signature ")]';
        self::assertSame(0, $xpath->query($signature, $xpath->query('//article[@id="p' . $masked . '"]')->item(0))->length);
        self::assertSame('Signed, in the open', trim((string) $xpath->evaluate('string(' . $signature . ')', $xpath->query('//article[@id="p' . $named . '"]')->item(0))));
    }

    /** Thread-view audit O5: each post's time links to the post's own address. */
    public function test_each_posts_time_links_to_the_posts_own_address(): void
    {
        $board = $this->makeBoard($this->makeCategory('Study time links'));
        $author = $this->makeUser();
        $thread = $this->makeThread($board, $author, 'Times that link', 'Opening record.');
        $replies = [];
        for ($i = 1; $i <= 21; $i++) {
            $replies[$i] = $this->posting()->reply($this->userEntity($author), (int) $thread['thread_id'], ['body' => 'Reply number ' . $i]);
        }
        $url = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];
        $timeLink = static fn (int $postId): string => '//article[@id="p' . $postId . '"]//*[contains(concat(" ", @class, " "), " post-head ")]/a[@class="post-time-link"][time[@class="post-time"]]/@href';

        $first = $this->xpath($this->get($url)->body());
        self::assertSame($url . '#p' . $thread['post_id'], $first->evaluate('string(' . $timeLink((int) $thread['post_id']) . ')'));
        self::assertSame($url . '#p' . $replies[19], $first->evaluate('string(' . $timeLink($replies[19]) . ')'));

        $second = $this->xpath($this->get($url, ['page' => 2])->body());
        self::assertSame($url . '?page=2#p' . $replies[20], $second->evaluate('string(' . $timeLink($replies[20]) . ')'));
    }

    private function xpath(string $html): \DOMXPath
    {
        $dom = new \DOMDocument();
        $previous = libxml_use_internal_errors(true);
        $dom->loadHTML('<?xml encoding="UTF-8">' . $html);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);
        return new \DOMXPath($dom);
    }

    /**
     * Thread-view audit U17: every post printed every reaction twice, in the
     * desktop picker and in the phone menu (about 360 of a 20-post page's 567
     * icons, and most of its forms). The page prints them once, in a template
     * app.js copies into a picker when it opens; each picker holds a link to
     * the post's reaction page for readers without JavaScript.
     */
    public function test_a_twenty_post_page_prints_one_reaction_palette(): void
    {
        $author = $this->makeUser(['username' => 'study_palette_author']);
        $reactor = $this->makeUser(['username' => 'study_palette_reactor']);
        $reader = $this->makeUser(['username' => 'study_palette_reader']);
        $board = $this->makeBoard($this->makeCategory('Study Palette'));
        $thread = $this->makeThread($board, $author, 'Twenty posts and one palette', 'Opening record.');
        $postIds = [(int) $thread['post_id']];
        for ($i = 1; $i < 20; $i++) {
            $postIds[] = $this->posting()->reply($this->userEntity($author), (int) $thread['thread_id'], ['body' => 'Reply number ' . $i . '.']);
        }
        $this->db->insert(
            "INSERT INTO custom_emoji (shortcode, name, image_path, mime, is_enabled, allow_reactions, created_by)
             VALUES ('party', 'Party', '/emoji/party.webp', 'image/webp', 1, 1, ?)",
            [(int) $this->makeAdmin()['id']],
        );
        $reactions = new ReactionRepository($this->db);
        $types = ['👍', '🔥', ':party:'];
        foreach ($postIds as $postId) {
            foreach ($types as $emoji) {
                $reactions->toggle($postId, (int) $reactor['id'], $emoji);
            }
        }

        $this->actingAs($reader);
        $xpath = $this->xpath($this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug'])->body());

        $palettes = $xpath->query('//template[@data-reaction-palette]');
        self::assertSame(1, $palettes->length, 'one palette for the whole page');
        $offered = [];
        self::assertSame(1, $xpath->query('//form[@id="thread-reactions"][@method="post"]')->length);
        self::assertSame(1, $xpath->query('//form[@id="thread-reactions"]/input[@name="_token"][@value!=""]')->length);
        foreach ($xpath->query('./button[@name="emoji"][@form="thread-reactions"]', $palettes->item(0)) as $button) {
            $offered[] = $button->getAttribute('value');
            self::assertFalse($button->hasAttribute('formaction'), 'app.js sets the target when copying the palette');
            self::assertSame('false', $button->getAttribute('aria-pressed'));
        }
        self::assertSame([...ReactionService::ALLOWED, ':party:'], $offered, 'the palette offers custom reactions too');

        self::assertSame(0, $xpath->query('//*[contains(@class, "reaction-menu") or contains(@class, "post-menu-reactions")]//form')->length);
        $posts = $xpath->query('//div[@class="post-stream"]//article[@data-post]');
        self::assertSame(20, $posts->length);
        foreach ($postIds as $postId) {
            $tray = '//article[@id="p' . $postId . '"]//div[@class="reactions"]';
            self::assertSame(0, $xpath->query($tray . '//form')->length);
            $chips = $xpath->query($tray . '/button[@form="thread-reactions"][@formaction="/posts/' . $postId . '/react"][@name="emoji"]');
            self::assertEqualsCanonicalizing($types, array_map(static fn ($chip) => $chip->getAttribute('value'), iterator_to_array($chips)));
            foreach (['reaction-menu', 'post-menu-reactions'] as $container) {
                $links = $xpath->query('//article[@id="p' . $postId . '"]//*[@class="' . $container . '"][@data-reaction-post="' . $postId . '"]/a');
                self::assertSame(1, $links->length, $container . ' of post ' . $postId . ' holds one link');
                $link = $links->item(0);
                self::assertInstanceOf(\DOMElement::class, $link);
                self::assertSame('/posts/' . $postId . '/react', $link->getAttribute('href'));
                self::assertSame('Choose a reaction', trim($link->textContent));
            }
        }
        foreach ($posts as $post) {
            self::assertLessThanOrEqual(3, $xpath->query('.//form', $post)->length, 'no more than three forms per post');
        }
    }

    public function test_unavailable_custom_reactions_stay_visible_as_counts_only(): void
    {
        $author = $this->makeUser();
        $board = $this->makeBoard($this->makeCategory());
        $thread = $this->makeThread($board, $author);
        $postId = (int) $thread['post_id'];
        $repo = new ReactionRepository($this->db);
        $repo->toggle($postId, (int) $author['id'], ':retired:');
        $repo->toggle($postId, (int) $author['id'], '👍');
        $this->actingAs($this->makeUser());
        $xpath = $this->xpath($this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug'])->body());
        $tray = '//article[@id="p' . $postId . '"]//div[@class="reactions"]';
        self::assertSame(1, $xpath->query($tray . '/span[@class="reaction reaction-static"]')->length);
        self::assertSame(1, $xpath->query($tray . '/button[@value="👍"]')->length);
        self::assertSame(0, $xpath->query('//button[@value=":retired:"]')->length);
    }

    public function test_active_chips_beyond_the_picker_limit_can_still_be_toggled(): void
    {
        $author = $this->makeAdmin();
        $thread = $this->makeThread($this->makeBoard($this->makeCategory()), $author);
        $postId = (int) $thread['post_id'];
        for ($i = 0; $i <= 50; $i++) {
            $this->db->insert(
                "INSERT INTO custom_emoji (shortcode, name, image_path, mime, is_enabled, allow_reactions, created_by)
                 VALUES (?, 'Party', '/emoji/party.webp', 'image/webp', 1, 1, ?)",
                [sprintf('party%02d', $i), (int) $author['id']],
            );
        }
        $this->actingAs($this->makeUser());
        $path = '/posts/' . $postId . '/react';
        $this->assertRedirect($this->post($path, ['emoji' => ':party50:']));
        $xpath = $this->xpath($this->get('/t/' . $thread['thread_id'] . '-' . $thread['slug'])->body());
        $picker = '//template[@data-reaction-palette]';
        self::assertSame(count(ReactionService::ALLOWED) + 50, $xpath->query($picker . '/button')->length);
        self::assertSame(0, $xpath->query($picker . '/button[@value=":party50:"]')->length);
        self::assertSame(1, $xpath->query('//button[@formaction="' . $path . '"][@value=":party50:"][@aria-pressed="true"]')->length);
        $this->assertRedirect($this->post($path, ['emoji' => ':party50:']));
    }

    public function test_no_reaction_palette_or_link_where_the_reader_cannot_react(): void
    {
        $author = $this->makeUser(['username' => 'study_no_palette_author']);
        $board = $this->makeBoard($this->makeCategory('Study No Palette'));
        $thread = $this->makeThread($board, $author, 'Nothing to react with', 'Opening record.');
        $topic = '/t/' . $thread['thread_id'] . '-' . $thread['slug'];
        foreach (['👍', '🔥', '👀'] as $emoji) {
            (new ReactionRepository($this->db))->toggle((int) $thread['post_id'], (int) $author['id'], $emoji);
        }
        $absent = static function (string $html, string $case): void {
            self::assertStringNotContainsString('thread-reactions', $html, $case);
            self::assertStringNotContainsString('data-reaction-palette', $html, $case);
            self::assertStringNotContainsString('/react"', $html, $case);
        };

        $this->actingAs($this->makeUser(['status' => 'suspended', 'suspended_until' => '2099-01-01 00:00:00']));
        $absent($this->get($topic)->body(), 'a suspended reader');

        $this->actingAs($this->makeUser());
        self::assertStringContainsString('data-reaction-palette', $this->get($topic)->body());
        $this->post('/settings/preferences', ['show_signatures' => '1', 'show_avatars' => '1']);
        $absent($this->get($topic)->body(), 'reactions hidden');

        $this->post('/settings/preferences', ['show_signatures' => '1', 'show_avatars' => '1', 'show_reactions' => '1']);
        // An archived board refuses every reaction ("This board is archived and
        // is read-only."), so it offers none.
        $this->boards()->setArchived((int) $board['id'], true);
        $archived = $this->get($topic)->body();
        $absent($archived, 'an archived board');
        self::assertSame(3, substr_count($archived, 'class="reaction reaction-static"'));
        self::assertStringNotContainsString('reaction-tip-', $archived);
        $this->assertStatus(403, $this->post('/posts/' . $thread['post_id'] . '/react', ['emoji' => '🔥']));
        $this->boards()->setArchived((int) $board['id'], false);
        self::assertStringContainsString('data-reaction-palette', $this->get($topic)->body());

        (new SettingRepository($this->db))->set('features', ['engagement' => false]);
        $absent($this->get($topic)->body(), 'engagement off');
    }
}
