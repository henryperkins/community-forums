<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\App;
use App\Core\Config;
use App\Core\Response;
use App\Repository\BoardMemberRepository;
use App\Repository\IdempotencyRepository;
use App\Repository\TagRepository;
use App\Support\SubmissionFingerprint;
use DOMDocument;
use DOMXPath;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\TestCase;

/** Native HTTP writes, current authorization, durable receipts and form recovery. */
final class AppComposerIntegrityTest extends TestCase
{
    private array $member;
    private array $board;
    private array $topic;
    private string $threadPath;
    private string $editPath;
    private int $postId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->makeAdmin();
        $this->member = $this->makeUser(['username' => 'ordinaryeditor']);
        $this->board = $this->makeBoard($this->makeCategory(), ['allow_anonymous' => 1]);
        $this->topic = $this->makeThread($this->board, $this->member, 'Original discussion', "Original 🪴\r\nMarkdown");
        $this->postId = (int) $this->topic['post_id'];
        $this->threadPath = '/t/' . $this->topic['thread_id'] . '-' . $this->topic['slug'];
        $this->editPath = '/posts/' . $this->postId . '/edit';
        $this->actingAs($this->member);
    }

    private function xpath(Response $response): DOMXPath
    {
        $dom = new DOMDocument();
        $dom->loadHTML('<?xml encoding="utf-8">' . $response->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        return new DOMXPath($dom);
    }

    private function editFields(Response $page): array
    {
        $fields = [];
        $xpath = $this->xpath($page);
        foreach (['edit_base', 'idempotency_key'] as $name) {
            $value = $xpath->evaluate('string(//form[@action="' . $this->editPath . '"]/input[@name="' . $name . '"]/@value)');
            self::assertNotSame('', $value, $name);
            $fields[$name] = $value;
        }
        return $fields;
    }

    private function completion(Response $page): ?array
    {
        $json = $this->xpath($page)->evaluate('string(//*[@data-composer-completion]/@data-composer-completion)');
        return $json === '' ? null : json_decode($json, true, flags: JSON_THROW_ON_ERROR);
    }

    private function postBody(): string
    {
        return (string) $this->posts()->find($this->postId)['body'];
    }

    public function test_two_edit_forms_conflict_again_after_an_intervening_save_and_only_reviewed_text_can_win(): void
    {
        $first = $this->editFields($this->get($this->threadPath));
        $other = $this->editFields($this->get($this->threadPath));
        self::assertSame($first['edit_base'], $other['edit_base']);
        self::assertNotSame($first['idempotency_key'], $other['idempotency_key']);
        $this->assertRedirectContains($this->post($this->editPath, ['body' => 'Published first'] + $first), '#p' . $this->postId);

        $proposed = 'Keep this correction <draft>';
        $conflict = $this->post($this->editPath, ['body' => $proposed] + $other);
        $this->assertStatus(409, $conflict);
        $xpath = $this->xpath($conflict);
        self::assertStringContainsString('Published first', $xpath->evaluate('string(//*[@data-edit-conflict-current])'));
        self::assertSame($proposed, $xpath->evaluate('string(//*[@data-edit-proposed-text])'));
        self::assertSame(1, $xpath->query('//details[@data-edit-reconcile and not(@open)]//form[@action="' . $this->editPath . '"]')->length);
        self::assertSame('Published first', $this->postBody());

        $reviewed = $this->editFields($conflict);
        self::assertNotSame($other['idempotency_key'], $reviewed['idempotency_key']);
        self::assertNotSame($other['edit_base'], $reviewed['edit_base']);
        $third = $this->editFields($this->get($this->threadPath));
        $this->assertRedirect($this->post($this->editPath, ['body' => 'Published third'] + $third));
        $conflictAgain = $this->post($this->editPath, ['body' => $proposed] + $reviewed);
        $this->assertStatus(409, $conflictAgain);
        $this->assertSeeText($conflictAgain, 'Published third');
        self::assertSame('Published third', $this->postBody());
        $final = $this->editFields($conflictAgain);
        $this->assertRedirect($this->post($this->editPath, ['body' => $proposed] + $final));
        self::assertSame($proposed, $this->postBody());
        $oldRetry = $this->post($this->editPath, ['body' => 'Published first'] + $first);
        $this->assertRedirectContains($oldRetry, '#p' . $this->postId);
        $after = $this->get($this->threadPath);
        $this->assertSeeText($after, 'This correction was accepted earlier.');
        $this->assertSeeText($after, 'Keep this correction &lt;draft&gt;');
        self::assertSame($proposed, $this->postBody());
    }

    public function test_missing_and_invalid_bases_require_review_and_a_field_error_retains_the_original_base(): void
    {
        $form = $this->editFields($this->get($this->threadPath));
        foreach ([[], ['edit_base' => 'invalid'], ['edit_base' => str_repeat('0', 64)]] as $base) {
            $res = $this->post($this->editPath, ['body' => 'Legacy correction', 'idempotency_key' => 'older-open-form'] + $base);
            $this->assertStatus(409, $res);
            self::assertSame($form['edit_base'], $this->editFields($res)['edit_base']);
            self::assertSame("Original 🪴\r\nMarkdown", $this->postBody());
        }
        $new = $form;
        $new['idempotency_key'] = 'other-editor';
        $this->assertRedirect($this->post($this->editPath, ['body' => 'New current'] + $new));
        $rejected = $this->post($this->editPath, ['body' => str_repeat('e', 20001)] + $form);
        $this->assertStatus(422, $rejected);
        self::assertSame($form['edit_base'], $this->editFields($rejected)['edit_base']);
        $this->assertSeeText($rejected, str_repeat('e', 20001));
        $this->assertStatus(409, $this->post($this->editPath, ['body' => 'Corrected length'] + $this->editFields($rejected)));
        self::assertSame('New current', $this->postBody());
    }

    public function test_reuse_with_changed_body_base_target_or_legacy_claim_never_confirms_an_edit(): void
    {
        $form = $this->editFields($this->get($this->threadPath));
        $this->assertRedirect($this->post($this->editPath, ['body' => 'Accepted'] + $form));
        $this->get($this->threadPath); // consume the first response's receipt
        $author = $this->userEntity($this->member);
        $other = $this->posting()->reply($author, $this->topic['thread_id'], ['body' => 'Other original']);
        $cases = [
            [$this->editPath, ['body' => 'Changed body'] + $form],
            [$this->editPath, ['body' => 'Accepted', 'edit_base' => $this->editBase($this->postId)] + $form],
            ['/posts/' . $other . '/edit', ['body' => 'Accepted', 'edit_base' => $this->editBase($other)] + $form],
        ];
        $repo = new IdempotencyRepository($this->db);
        self::assertTrue($repo->record($author->id(), $repo->hash('legacy-edit'), 'post_edit', 'post', $this->postId));
        $cases[] = [$this->editPath, ['body' => 'New proposal', 'edit_base' => $this->editBase($this->postId), 'idempotency_key' => 'legacy-edit']];
        foreach ($cases as [$url, $payload]) {
            $response = $this->post($url, $payload);
            $this->assertStatus(409, $response);
            self::assertSame('Review your correction before saving', $this->xpath($response)->evaluate('string(//*[@data-edit-conflict]//h3)'));
            self::assertNull($this->completion($response));
            self::assertNull($response->getHeader('location'));
        }
        self::assertSame('Accepted', $this->postBody());
        self::assertSame('Other original', $this->posts()->find($other)['body']);
    }

    public function test_current_private_access_is_required_for_a_valid_save_validation_comparison_and_exact_replay(): void
    {
        $this->db->run("UPDATE boards SET visibility = 'private', name = 'Protected board sentinel' WHERE id = ?", [$this->board['id']]);
        $membership = new BoardMemberRepository($this->db);
        $membership->add($this->board['id'], $this->member['id'], null);
        $first = $this->editFields($this->get($this->threadPath));
        $accepted = ['body' => 'Protected version sentinel'] + $first;
        $this->assertRedirect($this->post($this->editPath, $accepted));
        $current = $this->editFields($this->get($this->threadPath));
        $membership->remove($this->board['id'], $this->member['id']);
        foreach ([$accepted, ['body' => ''], ['body' => 'stale correction'] + $first, ['body' => 'fresh correction'] + $current] as $input) {
            $res = $this->post($this->editPath, $input);
            $this->assertStatus(404, $res);
            self::assertNull($res->getHeader('location'));
            foreach (['Protected board sentinel', 'Protected version sentinel', 'Original discussion', 'data-edit-conflict-current'] as $privateText) {
                $this->assertDontSeeText($res, $privateText);
            }
            self::assertNull($this->completion($res));
        }
        self::assertSame('Protected version sentinel', $this->postBody());
    }

    public function test_fresh_replies_require_the_same_held_thread_read_access_as_replays(): void
    {
        $other = $this->makeUser();
        $this->db->run('UPDATE boards SET require_approval = 1 WHERE id = ?', [$this->board['id']]);
        $held = $this->makeThread($this->board, $other, 'Private pending topic marker');
        $threadId = (int) $held['thread_id'];
        $this->db->run('UPDATE boards SET require_approval = 0 WHERE id = ?', [$this->board['id']]);
        $path = '/t/' . $threadId . '/reply';
        $payload = ['body' => 'Hold this reply for @' . $this->member['username'], 'idempotency_key' => 'held-thread-key'];
        $denied = $this->post($path, $payload);
        $this->assertStatus(404, $denied);
        $this->assertDontSeeText($denied, 'Private pending topic marker');
        self::assertNull($denied->getHeader('location'));
        self::assertNull($this->completion($denied));
        self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM posts WHERE thread_id = ? AND is_op = 0', [$threadId]));
        self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM submission_idempotency WHERE user_id = ?', [$this->member['id']]));

        $this->actingAs($other);
        $accepted = $this->post($path, $payload);
        $this->assertRedirect($accepted);
        $this->assertRedirect($this->post($path, $payload), $accepted->getHeader('location'));
        $postId = (int) $this->db->fetchValue('SELECT id FROM posts WHERE thread_id = ? AND is_op = 0 AND is_pending = 1', [$threadId]);
        self::assertGreaterThan(0, $postId);
        self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND post_id = ?', [$this->member['id'], $postId]));
        self::assertSame(0, (int) $this->db->fetchValue('SELECT reply_count FROM threads WHERE id = ?', [$threadId]));
        self::assertFalse($this->posting()->approvePendingPost($postId));
        self::assertTrue($this->posting()->approvePendingThread($threadId));
        self::assertTrue($this->posting()->approvePendingPost($postId));
        self::assertSame(1, (int) $this->db->fetchValue('SELECT reply_count FROM threads WHERE id = ?', [$threadId]));
    }

    public function test_edit_uses_the_same_effective_request_values_for_the_claim_comparison_and_receipt(): void
    {
        $form = $this->editFields($this->get($this->threadPath));
        $csrf = ['_token' => $this->csrfToken()];
        $query = ['body' => 'Correction entered through the request query'] + $form;
        $accepted = $this->request('POST', $this->editPath, $csrf, $query);
        $this->assertRedirect($accepted);
        self::assertSame($query['body'], $this->postBody());
        self::assertSame($form['idempotency_key'], $this->completion($this->get($this->threadPath))['submission']);
        $this->assertRedirect($this->request('POST', $this->editPath, $csrf, $query), $accepted->getHeader('location'));
        $changed = ['body' => 'New proposal via query'] + $query;
        $conflict = $this->request('POST', $this->editPath, $csrf, $changed);
        $this->assertStatus(409, $conflict);
        self::assertSame($changed['body'], $this->xpath($conflict)->evaluate('string(//*[@data-edit-proposed-text])'));
    }

    public function test_a_moved_and_then_deleted_target_uses_its_current_access_and_locked_topics_refuse_owner_edits(): void
    {
        $form = $this->editFields($this->get($this->threadPath));
        $this->db->run('UPDATE threads SET is_locked = 1 WHERE id = ?', [$this->topic['thread_id']]);
        $this->assertStatus(403, $this->post('/t/' . $this->topic['thread_id'] . '/reply', ['body' => 'New reply']));
        $payload = ['body' => 'Owner correction on locked topic'] + $form;
        // A lock keeps the post as the moderators left it (thread-view audit,
        // owner decision 2); the refusal keeps the correction in the form.
        $refused = $this->post($this->editPath, $payload);
        $this->assertStatus(422, $refused);
        $this->assertSeeText($refused, 'This topic is locked. Ask a moderator to change or remove a post.');
        $this->assertSeeText($refused, 'Owner correction on locked topic');
        $this->db->run('UPDATE threads SET is_locked = 0 WHERE id = ?', [$this->topic['thread_id']]);
        $this->assertRedirect($this->post($this->editPath, $payload));

        $destination = $this->makeBoard($this->makeCategory(), ['visibility' => 'private', 'name' => 'Moved private destination']);
        $this->db->run('UPDATE threads SET board_id = ? WHERE id = ?', [$destination['id'], $this->topic['thread_id']]);
        $denied = $this->post($this->editPath, $payload);
        $this->assertStatus(404, $denied);
        $this->assertDontSeeText($denied, 'Moved private destination');
        $this->assertDontSeeText($denied, 'Owner correction on locked topic');
        (new BoardMemberRepository($this->db))->add($destination['id'], $this->member['id'], null);
        $this->assertRedirect($this->post($this->editPath, $payload));
        $this->db->run('UPDATE posts SET is_deleted = 1 WHERE id = ?', [$this->postId]);
        $this->assertStatus(404, $this->post($this->editPath, $payload));
    }


    public function test_fixed_numeric_slug_guest_login_422_and_mismatched_board_return_to_the_original_destination(): void
    {
        $collision = $this->makeBoard($this->makeCategory(), ['slug' => (string) $this->board['id'], 'allow_anonymous' => 1]);
        $this->logoutClient();
        $return = '/c/' . $collision['slug'] . '?page=2';
        $query = ['board' => $collision['slug'], 'origin' => 'board', 'return' => $return];
        $guest = $this->get('/compose', $query);
        $this->assertRedirect($guest, '/login?next=' . rawurlencode('/compose?' . http_build_query($query, '', '&', PHP_QUERY_RFC3986)));
        $this->actingAs($this->member);
        $page = $this->get('/compose', $query);
        $this->assertStatus(200, $page);
        $xp = $this->xpath($page);
        self::assertSame((string) $collision['id'], $xp->evaluate('string(//input[@name="origin_board_id"]/@value)'));
        self::assertSame(0, $xp->query('//select[@name="board_id"]')->length);
        $tag = (new TagRepository($this->db))->create('native-retry', 'Native tag', null, $this->member['id']);
        $invalid = [
            'origin' => 'board', 'origin_board_id' => (string) $collision['id'], 'board_id' => (string) $collision['id'],
            'return' => $return, 'title' => 'Hi', 'body' => 'Fixed-board text', 'tag_ids' => [(string) $tag], 'is_anonymous' => '1',
            'idempotency_key' => $xp->evaluate('string(//form[@action="/threads"]/input[@name="idempotency_key"]/@value)'),
        ];
        foreach ([$invalid, ['board_id' => (string) $this->board['id'], 'title' => 'Good title'] + $invalid] as $input) {
            $response = $this->post('/threads', $input);
            $this->assertStatus(422, $response);
            $fields = $this->xpath($response);
            self::assertSame((string) $collision['id'], $fields->evaluate('string(//input[@name="board_id"]/@value)'));
            self::assertSame($input['title'], $fields->evaluate('string(//input[@name="title"]/@value)'));
            self::assertSame($return, $fields->evaluate('string(//form[@action="/threads"]/input[@name="return"]/@value)'));
            self::assertSame('Fixed-board text', $fields->evaluate('string(//form[@action="/threads"]//textarea[@name="body"])'));
            self::assertSame(1, $fields->query('//input[@name="is_anonymous" and @checked]')->length);
            self::assertSame(1, $fields->query('//input[@name="tag_ids[]" and @value="' . $tag . '" and @checked]')->length);
            self::assertSame($invalid['idempotency_key'], $fields->evaluate('string(//form[@action="/threads"]/input[@name="idempotency_key"]/@value)'));
        }
        $this->assertStatus(422, $this->post('/compose/switch-board', ['switch_board' => $this->board['slug']] + $invalid));
        $valid = ['title' => 'Ready to post'] + $invalid;
        $sent = $this->post('/threads', $valid);
        $this->assertRedirect($sent);
        $read = $this->db->fetch('SELECT t.board_id, p.is_anonymous, p.body FROM threads t JOIN posts p ON p.thread_id = t.id AND p.is_op = 1 WHERE t.title = ?', [$valid['title']]);
        self::assertSame((int) $collision['id'], (int) $read['board_id']);
        self::assertSame('Fixed-board text', $read['body']);
        self::assertSame(1, (int) $read['is_anonymous']);
    }

    public function test_native_global_board_switch_retains_title_text_and_key_and_rechecks_tags_and_anonymity(): void
    {
        $other = $this->makeBoard($this->makeCategory(), ['slug' => 'simple-native-destination', 'allow_anonymous' => 0]);
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [$other['id']]);
        $tag = (new TagRepository($this->db))->create('switch-away', 'Switch away', null, $this->member['id']);
        $form = $this->xpath($this->get('/compose', ['board' => $this->board['slug']]));
        self::assertSame(1, $form->query('//select[@name="board_id"]')->length);
        $key = $form->evaluate('string(//form[@action="/threads"]/input[@name="idempotency_key"]/@value)');
        $source = [
            'board_id' => (string) $this->board['id'], 'body' => 'Typed before board switch', 'title' => 'Native title',
            'is_anonymous' => '1', 'tag_ids' => [(string) $tag], 'idempotency_key' => $key, 'return' => '/inbox',
        ];
        foreach ([['switch_board' => $other['slug']], ['board_id' => (string) $other['id']]] as $switch) {
            $response = $this->post('/compose/switch-board', $switch + $source);
            $this->assertStatus(200, $response);
            $xp = $this->xpath($response);
            self::assertSame((string) $other['id'], $xp->evaluate('string(//select[@name="board_id"]/option[@selected]/@value)'));
            self::assertSame($key, $xp->evaluate('string(//form[@action="/threads"]/input[@name="idempotency_key"]/@value)'));
            self::assertSame('Typed before board switch', $xp->evaluate('string(//form[@action="/threads"]//textarea[@name="body"])'));
            self::assertSame('Native title', $xp->evaluate('string(//input[@name="title"]/@value)'));
            self::assertSame(0, $xp->query('//input[(@name="is_anonymous" or @name="tag_ids[]") and @checked]')->length);
        }
    }

    public function test_fixed_entry_blocks_unassigned_and_other_board_drafts_until_revision_matched_discard(): void
    {
        $a = $this->makeBoard($this->makeCategory(), ['slug' => 'previous-board']);
        $api = '/api/drafts/~2Fthreads';
        $input = ['origin' => 'board', 'origin_board_id' => (string) $this->board['id'], 'board_id' => (string) $this->board['id'], 'title' => 'New topic', 'body' => 'Intended new text', 'idempotency_key' => 'fresh-fixed-key'];
        foreach ([[], ['board_id' => (string) $a['id']]] as $fields) {
            $saved = $this->post($api, ['body' => 'Other draft body', 'metadata' => json_encode(['state' => ['version' => 1, 'fields' => $fields]])]);
            $draft = json_decode($saved->body(), true, flags: JSON_THROW_ON_ERROR)['draft'];
            $entry = $this->fixedBoardComposer($this->board['slug']);
            $this->assertSeeText($entry, 'href="/compose?draft=' . $draft['id'] . '"');
            self::assertSame('', $this->xpath($entry)->evaluate('string(//form[@action="/threads"]//textarea[@name="body"])'));
            $this->assertStatus(409, $this->post('/threads', $input));
            $resumed = $this->get('/compose', ['draft' => (string) $draft['id']]);
            $this->assertSeeText($resumed, 'Other draft body');
            if ($fields === []) { $this->assertSeeText($resumed, 'Choose a board before posting.'); }
            $updated = $this->post($api, ['draft_id' => (string) $draft['id'], 'revision' => '1', 'body' => 'Later version', 'metadata' => json_encode(['state' => ['version' => 1, 'fields' => $fields]])]);
            $this->assertStatus(200, $updated);
            $discard = '/drafts/' . $draft['id'] . '/discard';
            $native = ['context_key' => '~2Fthreads', 'revision' => '1', 'return' => '/compose?origin=board'];
            $this->assertRedirect($this->post($discard, $native), '/compose?origin=board');
            $after = json_decode($this->get($api)->body(), true, flags: JSON_THROW_ON_ERROR)['draft'];
            self::assertSame('Later version', $after['body']);
            self::assertSame(2, $after['revision']);
            $this->assertRedirect($this->post($discard, ['revision' => '2'] + $native));
            self::assertNull(json_decode($this->get($api)->body(), true, flags: JSON_THROW_ON_ERROR)['draft']);
        }
        $this->assertRedirect($this->post('/threads', $input));
    }

    public function test_new_in_a_board_names_it_so_that_a_draft_for_another_board_is_asked_about(): void
    {
        $other = $this->makeBoard($this->makeCategory());
        $board = (string) $this->board['id'];
        $named = fn (Response $page): string => $this->xpath($page)->evaluate('string(//form[@action="/threads"]/@data-compose-named-board)');
        self::assertSame($board, $named($this->get('/compose', ['board' => $this->board['slug']])));
        self::assertSame($board, $named($this->get('/compose', ['board' => $board])), 'an older link that gives its number');

        $saved = $this->post('/api/drafts/~2Fthreads', ['body' => 'Other draft body', 'metadata' => json_encode(['state' => ['version' => 1, 'fields' => ['board_id' => (string) $other['id']]]])]);
        $draft = json_decode($saved->body(), true, flags: JSON_THROW_ON_ERROR)['draft'];
        $entry = $this->get('/compose', ['board' => $this->board['slug'], 'return' => '/inbox']);
        $this->assertStatus(200, $entry);
        $native = $this->xpath($entry);
        self::assertSame($board, $named($entry));
        self::assertSame(1, $native->query('//fieldset[@data-compose-draft-gate and @disabled]//form[@action="/threads"]')->length);
        self::assertSame(1, $native->query('//section[@data-compose-cross-board-draft]//a[@href="/compose?draft=' . $draft['id'] . '"]')->length);
        self::assertSame(1, $native->query('//section[@data-compose-cross-board-draft]//a[@href="/inbox"]')->length);
        self::assertSame(iso_datetime($draft['updated_at']), $native->evaluate('string(//section[@data-compose-cross-board-draft]//time/@datetime)'));
        $discard = '//form[@action="/drafts/' . $draft['id'] . '/discard"]';
        self::assertSame((string) $draft['revision'], $native->evaluate('string(' . $discard . '/input[@name="revision"]/@value)'));
        self::assertSame('/compose?board=' . $this->board['slug'] . '&origin=board&return=%2Finbox', $native->evaluate('string(' . $discard . '/input[@name="return"]/@value)'));
        $this->assertDontSeeText($this->get('/compose', ['board' => $other['slug']]), 'data-compose-draft-gate');
        foreach ([
            'no board was open' => [],
            'the board is not there, so another is chosen' => ['board' => 'no-such-board'],
            'the form asks by itself' => ['board' => $this->board['slug'], 'origin' => 'board'],
            'the draft was asked for' => ['draft' => (string) $draft['id']],
            'the copy on the device was asked for' => ['board' => $this->board['slug'], 'resume' => 'local'],
        ] as $why => $query) {
            $page = $this->get('/compose', $query);
            $this->assertStatus(200, $page);
            self::assertSame('', $named($page), $why);
        }
        $rejected = $this->post('/threads', ['board_id' => $board, 'title' => '', 'body' => 'Typed here']);
        $this->assertStatus(422, $rejected);
        self::assertSame('', $named($rejected), 'what was typed stays in the form');
    }

    public function test_unavailable_draft_destination_discloses_no_private_preview_and_cannot_be_resumed(): void
    {
        $private = $this->makeBoard($this->makeCategory(), ['visibility' => 'private', 'name' => 'Private draft board sentinel']);
        $saved = $this->post('/api/drafts/~2Fthreads', ['title' => 'Sensitive draft title', 'body' => 'Sensitive draft text',
            'metadata' => json_encode(['state' => ['version' => 1, 'fields' => ['board_id' => (string) $private['id'], 'title' => 'Sensitive draft title']]])]);
        $draft = json_decode($saved->body(), true, flags: JSON_THROW_ON_ERROR)['draft'];
        $entry = $this->fixedBoardComposer($this->board['slug']);
        $this->assertSeeText($entry, 'data-compose-cross-board-draft');
        self::assertSame(0, $this->xpath($entry)->query('//section[@data-compose-cross-board-draft]//time')->length);
        foreach (['Private draft board sentinel', 'Sensitive draft title', 'Sensitive draft text', 'href="/compose?draft=' . $draft['id'] . '"'] as $protected) {
            $this->assertDontSeeText($entry, $protected);
        }
        $named = $this->get('/compose', ['board' => $this->board['slug']]);
        $this->assertDontSeeText($named, 'data-compose-draft-gate');
        $this->assertDontSeeText($named, 'Sensitive draft title');
        $this->assertStatus(404, $this->get('/compose', ['draft' => (string) $draft['id']]));
    }

    public function test_exact_thread_and_reply_replays_bind_the_authorized_target_and_keep_later_drafts(): void
    {
        $other = $this->makeBoard($this->makeCategory());
        $otherTopic = $this->makeThread($other, $this->member, 'Second destination');
        $cases = [
            ['/threads', '/threads', ['board_id' => (string) $this->board['id'], 'title' => 'A fingerprinted topic'], ['board_id' => (string) $other['id']]],
            ['/t/' . $this->topic['thread_id'] . '/reply', '/t/' . $otherTopic['thread_id'] . '/reply', [], []],
        ];
        foreach ($cases as [$path, $otherPath, $fields, $otherFields]) {
            $key = 'bound-key-' . $path;
            $api = '/api/drafts/' . str_replace('%', '~', rawurlencode($path));
            $payload = $fields + ['body' => "Café 🪴\r\nBody", 'idempotency_key' => $key];
            $one = $this->post($path, $payload);
            $this->assertRedirect($one);
            $receipt = $this->completion($this->get($this->threadPath));
            self::assertSame($key, $receipt['submission']);
            self::assertSame($path, $receipt['context']);
            self::assertSame((new IdempotencyRepository($this->db))->findClaim($this->member['id'], hash('sha256', $key))['request_fingerprint'], $receipt['fingerprint']);
            $this->assertStatus(200, $this->post($api, ['body' => "Café 🪴\nBody", 'title' => $fields['title'] ?? '', 'metadata' => json_encode(['submission' => $key, 'state' => ['version' => 1, 'fields' => $fields]])]));
            $this->assertRedirect($this->post($path, ['body' => "Café 🪴\nBody"] + $payload), $one->getHeader('location'));
            self::assertSame($receipt, $this->completion($this->get($this->threadPath)));
            foreach ([[$path, ['body' => 'Changed proposal']], [$otherPath, $otherFields]] as [$destination, $changes]) {
                $response = $this->post($destination, $changes + $payload);
                $this->assertStatus(422, $response);
                self::assertNull($this->completion($response));
            }
            self::assertSame("Café 🪴\nBody", json_decode($this->get($api)->body(), true, flags: JSON_THROW_ON_ERROR)['draft']['body']);
        }
    }


    public function test_completed_legacy_topic_and_reply_claims_preserve_drafts_and_require_a_new_identity(): void
    {
        $repo = new IdempotencyRepository($this->db);
        $reply = $this->posting()->reply($this->userEntity($this->member), $this->topic['thread_id'], ['body' => 'Old reply']);
        $cases = [
            ['thread', 'thread', $this->topic['thread_id'], '/threads', ['board_id' => (string) $this->board['id'], 'title' => 'Original discussion']],
            ['reply', 'post', $reply, '/t/' . $this->topic['thread_id'] . '/reply', []],
        ];
        foreach ($cases as [$operation, $type, $result, $path, $fields]) {
            $key = 'legacy-null-' . $operation;
            self::assertTrue($repo->record($this->member['id'], $repo->hash($key), $operation, $type, $result));
            $api = '/api/drafts/' . str_replace('%', '~', rawurlencode($path));
            $this->assertStatus(200, $this->post($api, ['body' => 'Keep my version']));
            $response = $this->post($path, ['body' => 'Keep my version', 'idempotency_key' => $key] + $fields);
            $this->assertStatus(422, $response);
            self::assertNull($this->completion($response));
            self::assertNull($response->getHeader('location'));
            $replacement = $this->xpath($response)->evaluate('string(//form[@action="' . $path . '"]/input[@name="idempotency_key"]/@value)');
            self::assertNotSame('', $replacement);
            self::assertNotSame($key, $replacement);
            self::assertSame('Keep my version', json_decode($this->get($api)->body(), true, flags: JSON_THROW_ON_ERROR)['draft']['body']);
        }
    }

    public function test_an_old_draft_revision_cannot_clear_a_newer_identical_copy_even_when_both_share_a_submission_key(): void
    {
        $url = '/api/drafts/~2Fthreads';
        $key = 'same-key-in-two-tabs';
        $fields = ['board_id' => (string) $this->board['id'], 'title' => 'Shared composition'];
        $draftFields = ['title' => $fields['title'], 'body' => "Line one\nLine two", 'metadata' => json_encode(['submission' => $key, 'state' => ['version' => 1, 'fields' => $fields]])];
        $first = json_decode($this->post($url, $draftFields)->body(), true, flags: JSON_THROW_ON_ERROR)['draft'];
        $second = json_decode($this->post($url, ['draft_id' => (string) $first['id'], 'revision' => '1'] + $draftFields)->body(), true, flags: JSON_THROW_ON_ERROR)['draft'];
        $submit = ['idempotency_key' => $key, 'body' => "Line one\r\nLine two", 'draft_source' => $first['id'] . ':1'] + $fields;
        $this->assertRedirect($this->post('/threads', $submit));
        $later = json_decode($this->get($url)->body(), true, flags: JSON_THROW_ON_ERROR)['draft'];
        self::assertSame($second['id'], $later['id']);
        self::assertSame(2, $later['revision']);
        $this->assertRedirect($this->post('/threads', ['draft_source' => $second['id'] . ':2'] + $submit));
        self::assertNull(json_decode($this->get($url)->body(), true, flags: JSON_THROW_ON_ERROR)['draft']);
    }

    public function test_a_tag_removed_from_the_accepted_topic_cannot_retire_the_saved_tagged_version(): void
    {
        $tags = new TagRepository($this->db);
        $tag = $tags->create('selected-before-disable', 'Originally selected', null, $this->member['id']);
        $fields = ['board_id' => (string) $this->board['id'], 'title' => 'Preserve tagged draft', 'tag_ids' => [(string) $tag]];
        $body = 'This native form still has the tag checked.';
        $key = 'native-disabled-tag';
        $url = '/api/drafts/~2Fthreads';
        $saved = $this->post($url, ['title' => $fields['title'], 'body' => $body,
            'metadata' => json_encode(['submission' => $key, 'state' => ['version' => 1, 'fields' => $fields]])]);
        $this->assertStatus(200, $saved);
        $draft = json_decode($saved->body(), true, flags: JSON_THROW_ON_ERROR)['draft'];
        $tags->update($tag, 'selected-before-disable', 'Originally selected', null, false);
        $submit = $fields + ['body' => $body, 'idempotency_key' => $key, 'draft_source' => $draft['id'] . ':' . $draft['revision']];
        $accepted = $this->post('/threads', $submit);
        $this->assertRedirect($accepted);
        $claim = (new IdempotencyRepository($this->db))->findClaim($this->member['id'], hash('sha256', $key));
        self::assertSame(SubmissionFingerprint::forThread($this->board['id'], $fields['title'], $body, [], false), $claim['request_fingerprint']);
        self::assertSame(0, (int) $this->db->fetchValue('SELECT COUNT(*) FROM thread_tags WHERE thread_id = ?', [$claim['result_id']]));
        $this->assertRedirect($this->post('/threads', $submit), $accepted->getHeader('location'));
        $retained = json_decode($this->get($url)->body(), true, flags: JSON_THROW_ON_ERROR)['draft'];
        self::assertSame($draft['id'], $retained['id']);
        self::assertSame($draft['revision'], $retained['revision']);
        self::assertSame([(string) $tag], $retained['metadata']['state']['fields']['tag_ids']);
    }

    public static function keySizes(): array
    {
        return [
            'one non-UTF-8 byte' => [chr(255), true],
            '200 non-UTF-8 bytes' => [str_repeat(chr(255), 200), true],
            '191 bytes' => [str_repeat('a', 191), true],
            '192 bytes' => [str_repeat('a', 192), true],
            '200 UTF-8 bytes' => [str_repeat('🪴', 50), true],
            '201 UTF-8 bytes' => [str_repeat('🪴', 50) . 'a', false],
            'missing' => [null, false],
            'blank' => [" \t ", false],
        ];
    }

    #[DataProvider('keySizes')]
    public function test_key_byte_boundaries_apply_to_the_write_and_receipt(?string $key, bool $keyed): void
    {
        $context = '/t/' . $this->topic['thread_id'] . '/reply';
        $url = '/api/drafts/' . str_replace('%', '~', rawurlencode($context));
        $this->assertStatus(200, $this->post($url, ['revision' => '0', 'body' => 'Wire body']));
        $payload = ['body' => 'Wire body'];
        if ($key !== null) { $payload['idempotency_key'] = $key; }
        $first = $this->post($context, $payload);
        $this->assertRedirect($first);
        $receipt = $this->completion($this->get($this->threadPath));
        $second = $this->post($context, $payload);
        $this->assertRedirect($second);
        if ($keyed) {
            $keyField = mb_check_encoding($key, 'UTF-8') ? ['submission' => $key] : ['submission_base64' => base64_encode($key)];
            self::assertSame(['context' => $context] + $keyField + ['fingerprint' => SubmissionFingerprint::forReply($this->topic['thread_id'], 'Wire body', false)], $receipt);
            self::assertSame($receipt, $this->completion($this->get($this->threadPath)));
            self::assertSame($first->getHeader('location'), $second->getHeader('location'));
        } else {
            self::assertNull($receipt);
            self::assertNotSame($first->getHeader('location'), $second->getHeader('location'));
        }
        self::assertSame($keyed ? 1 : 2, (int) $this->db->fetchValue('SELECT COUNT(*) FROM posts WHERE thread_id = ? AND is_op = 0', [$this->topic['thread_id']]));
        $draft = json_decode($this->get($url)->body(), true, flags: JSON_THROW_ON_ERROR)['draft'];
        self::assertSame(!$keyed, $draft !== null);
    }


    public function test_default_limits_accept_n_minus_one_and_n_and_retain_n_plus_one(): void
    {
        $fields = ['board_id' => $this->board['id']];
        foreach ([-1, 0, 1] as $delta) {
            $title = str_repeat('t', 157 + $delta) . "🪴e\u{0301}";
            $body = str_repeat('b', 19995 + $delta) . "🪴e\u{0301}\r\n";
            self::assertSame(160 + $delta, mb_strlen($title));
            self::assertSame(20000 + $delta, mb_strlen($body));
            $sent = $this->post('/threads', ['title' => $title, 'body' => $body] + $fields);
            if ($delta > 0) {
                $this->assertStatus(422, $sent);
                $this->assertSeeText($sent, $title);
                $this->assertSeeText($sent, $body);
            } else {
                $this->assertRedirect($sent);
                self::assertSame($body, $this->db->fetchValue('SELECT p.body FROM posts p JOIN threads t ON t.id = p.thread_id WHERE t.title = ? AND p.is_op = 1', [$title]));
            }
        }
    }

    public function test_nondefault_limits_use_trimmed_titles_and_unmodified_wire_body_code_points(): void
    {
        $cfg = $this->config->all();
        $cfg['limits']['thread_title_max'] = 4;
        $cfg['limits']['post_body_max'] = 5;
        $this->app = new App(new Config($cfg), $this->db, $this->rateLimiter);
        $form = $this->get('/compose');
        $this->assertSeeText($form, 'data-title-max="4"');
        $this->assertSeeText($form, 'data-body-max="5"');
        $this->assertDontSeeText($form, 'maxlength="5"');
        $base = ['board_id' => $this->board['id']];
        foreach (["🪴e\u{0301}\n", "🪴e\u{0301}\r\n"] as $body) {
            $payload = ['title' => '  🪴abc ', 'body' => $body] + $base;
            $this->assertRedirect($this->post('/threads', $payload));
            self::assertSame($body, $this->db->fetchValue('SELECT p.body FROM posts p JOIN threads t ON t.id = p.thread_id WHERE t.title = ? ORDER BY t.id DESC LIMIT 1', ['🪴abc']));
        }
        foreach ([['title' => '🪴abcd', 'body' => 'valid'], ['title' => 'abc', 'body' => "🪴e\u{0301}\r\nx"]] as $bad) {
            $rejected = $this->post('/threads', $bad + $base);
            $this->assertStatus(422, $rejected);
            $this->assertSeeText($rejected, $bad['title']);
            $this->assertSeeText($rejected, $bad['body']);
        }
    }

    public function test_configured_title_limit_cannot_exceed_the_thread_title_column(): void
    {
        $previous = getenv('LIMIT_THREAD_TITLE_MAX');
        putenv('LIMIT_THREAD_TITLE_MAX=500');
        try {
            $fileConfig = Config::fromFile(dirname(__DIR__, 3) . '/config/config.php');
            $cfg = $this->config->all();
            $cfg['limits']['thread_title_max'] = $fileConfig->get('limits.thread_title_max');
        } finally {
            putenv($previous === false ? 'LIMIT_THREAD_TITLE_MAX' : 'LIMIT_THREAD_TITLE_MAX=' . $previous);
        }
        $this->app = new App(new Config($cfg), $this->db, $this->rateLimiter);
        $this->assertSeeText($this->get('/compose'), 'data-title-max="160"');
        $title = str_repeat('🪴', 161);
        $response = $this->post('/threads', ['board_id' => $this->board['id'], 'title' => $title, 'body' => 'A valid body.']);
        $this->assertStatus(422, $response);
        $this->assertSeeText($response, $title);
    }

    public function test_resent_edit_replays_after_edit_window_closes(): void
    {
        $this->db->run('UPDATE boards SET edit_window_seconds = 60 WHERE id = ?', [$this->board['id']]);
        $postId = (int) $this->topic['post_id'];
        $base = $this->editBase($postId);
        $payload = ['body' => 'Corrected right before window close', 'edit_base' => $base, 'idempotency_key' => 'edit-window-replay'];
        $first = $this->post('/posts/' . $postId . '/edit', $payload);
        $this->assertRedirect($first);

        // Age the post past the 60-second edit window before the retry arrives.
        $this->db->run('UPDATE posts SET created_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 120 SECOND) WHERE id = ?', [$postId]);

        $retry = $this->post('/posts/' . $postId . '/edit', $payload);
        $this->assertRedirect($retry);
        self::assertSame($first->getHeader('location'), $retry->getHeader('location'));
        $page = $this->get($this->threadPath);
        $this->assertSeeText($page, 'This correction was accepted earlier.');

        // A genuinely new edit with a fresh key is still refused once the window closes.
        $blocked = $this->post('/posts/' . $postId . '/edit', [
            'body' => 'Too late for a new edit',
            'edit_base' => $this->editBase($postId),
            'idempotency_key' => 'edit-window-new-attempt',
        ]);
        $this->assertStatus(422, $blocked);
        $this->assertSeeText($blocked, 'edit window');
    }

    public function test_leading_newline_post_body_is_preserved_in_edit_textarea(): void
    {
        $postId = (int) $this->topic['post_id'];
        foreach (["\nStarts with LF", "\r\nStarts with CRLF"] as $body) {
            $edit = $this->post('/posts/' . $postId . '/edit', [
                'body' => $body,
                'edit_base' => $this->editBase($postId),
                'idempotency_key' => 'leading-newline-' . md5($body),
            ]);
            $this->assertRedirect($edit);
            $page = $this->get($this->threadPath);
            $this->assertStatus(200, $page);
            $html = $page->body();
            // HTML5 parsers strip one single newline immediately after <textarea>,
            // so the rendered markup must include an extra leading LF to preserve $body.
            $expectedEncoded = "\n" . htmlspecialchars($body, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
            self::assertStringContainsString('>' . $expectedEncoded . '</textarea>', $html);
        }
    }
}
