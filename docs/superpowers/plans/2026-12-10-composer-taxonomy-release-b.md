# Composer taxonomy Release B implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship Release B (Composer Taxonomy & Tag Governance) with zero migrations and one optional setting. A new topic starts on a sensible board. The composer says who can post on that board and offers Primary subjects first. A topic published outside the reader's tag filter says where it went. Only a topic's author or the board's moderators can change its tags.

**Architecture:** Server-rendered forms remain the source of every control. `composer.js` decorates `[data-tag-checkboxes]` and never replaces it: every enhanced control changes a native checkbox, so drafts, the 10-second Undo and ADR 0068's `submissionFingerprint` see what they see today. One method, `TagService::canEditThreadTags()`, decides both the **Edit tags** control and `POST /t/{id}/tags`. `TagService::updateThreadTags()` saves in one transaction that locks the thread, the board, the tags and then the topic's tag rows. `default_compose_board_id` lives in `settings`: an audited admin form writes it, and `PostController`'s four-tier fallback reads it. CSS follows Release A's tiers: the unlayered `theme.css`, `discovery.css` and `writing.css` beat the `application` layer whatever the specificity.

**Tech Stack:** PHP 8.2+ (no framework), MariaDB, vanilla progressive-enhancement JavaScript, PHPUnit 11 (strict), Playwright 1.61 (Chromium and WebKit).

**Spec:** [Subject discovery and composer taxonomy](../specs/2026-12-10-subject-discovery-and-composer-taxonomy.md): Part II (the Release B decisions and B1–B3), Part III (stylesheet ownership, flag matrix, deferrals) and Part IV "Release B acceptance checks".

**Baseline:** Release B builds on Release A ([plan](2026-12-10-subject-discovery-release-a.md)). It reuses `TagRepository::allEnabledOrdered()`, `Controller::discussionReturn()`, `Controller::readingOrigin()` and the Topic Tools origin fields, and it edits nine files that Release A edits. Tasks therefore cite functions and templates. A line number, where given, is from the Release A worktree on 2026-12-10 and only helps you find the spot.

## Global Constraints

- Browser qualification is one Chromium run of `tests/browser/composer-taxonomy-release-b.spec.ts`. WebKit, a second engine, and the Task 1 baseline list are not release holds. Do not run them to finish this plan. Owner instruction, 2026-12-11: that matrix is slow and it does not help. ADR 0051 already treats a broad browser matrix as optional.
- Zero migrations. One new optional `settings` key: `default_compose_board_id`. Do not change `CapabilityRules`, `EnforcedCapabilities`, `ResolverParityService`, `SubmissionFingerprint`, the draft storage format or `PostingService::createThread()`.
- Every flow works without JavaScript. Scripts only enhance server-rendered forms and links.
- Strict CSP: no inline `<script>`, `<style>` or `style=` attribute.
- CSS changes go only in `resources/forum/`. An unlayered declaration (in `tokens.css`, `theme.css`, `discovery.css` or `writing.css`) beats every `application`-layer declaration, whatever the specificity. Before adding a rule, search both tiers for the selector and the property.
  - The composer tag rules (`.composer-tags`, `.composer-tag-choice`, `.composer-tag-option`, `.composer-tag-chips`) are unlayered in `theme.css`. New picker rules go beside them.
  - The Topic details sidebar rules are unlayered in `writing.css`. The rule that hides Topic Tools on phones without JavaScript is unlayered in `theme.css`.
  - The codebase has no global `[hidden]` rule. A component that sets `display` also needs its own `…[hidden] { display: none; }`.
  - Run `composer build:forum` and then `npm run build` after each change. Never hand-edit `public/assets/*.css`, `public/assets/dist/*` or `config/assets.json`. After a CSS change, also run `composer check:forum` and `vendor/bin/phpunit tests/Unit/Core/ForumRuntimeAssetTest.php tests/Integration/Core/AppForumRuntimeTest.php`.
  - `public/assets` holds both hand-written scripts (`app.js`, `composer.js`) and generated files (`app.css`, `forum-base.css`, `forum-theme.css`, `dist/`). A commit step that stages `public/assets config/assets.json` takes only what `git status --short` shows changed.
- Work in the worktree Task 1 creates. Before every commit, run `git status --short` and stage only the files the task names. If anything else is modified or untracked, stop and report it.
- `[data-tag-checkboxes]` stays the only tag state:
  - Every enhanced control changes a native checkbox and dispatches `new Event('change', { bubbles: true })`.
  - The five-tag limit never sets `disabled` on a native checkbox. `selectedTags()` skips disabled boxes, and `boardChanged()` alone owns their `disabled` state.
  - Every `tag_ids[]` checkbox stays inside the one wrapper. Each choice keeps `<label><strong>{Name}</strong>…</label>`. Inputs keep the attribute order `name="tag_ids[]" value="{id}" checked`. The fieldset keeps `data-composer-tags data-compose-prefilled-tag` adjacent.
- Compose board `<option>` attributes keep their order: `value`, `data-board-slug`, `data-board-name`, `data-board-tags-enabled`, `data-board-anonymous`, then the new `data-board-helper`, then `selected` or `disabled`.
- A tag write locks, inside one `Database::transaction()`, the thread, the board, the membership row, the tags, and then the topic's `thread_tags` rows, in that order. A 404 always comes before any 403.
- In the retained layers, write any size below `.875rem` as `max(var(--text-floor), …)`. Write labels in sentence case in the source.
- At 860 px and narrower, every link and control is at least 44 × 44 CSS px.
- Escape output with `$e()`. Set script-built text with `textContent`.
- Use this copy verbatim. `{…}` marks a value.
  - Admin card: `Default topic board`, `The board a new topic starts in when the member has not chosen one.`, `Board for new topics`, `Automatic`, `Automatic picks the first board every member can post in that takes tags. A private board applies only to its members; everyone else gets the automatic choice.`, `Save default board`, `Default topic board updated.` and `Choose Automatic or a board that is not archived or hidden.`
  - Board hint: the nine sentences in spec B1.3's table.
  - `Only administrators can open a topic here.`
  - Composer tags: `Primary tags`, `More tags ({N})`, `Choose up to five tags.`, `Optional · choose up to 5 tags.`, `{N} of 5 tags selected.`, `5 of 5 tags selected — remove a tag to choose another.`, `{N} of 5 tags selected — remove {N - 5} to create this topic.`, `(matches “{alias}”)`, `No existing tag matches “{query}”. Tags are curated by staff — pick a broad subject above or continue without another tag.` and `Remove {Name}`
  - `Topic published in #{BoardName}. It does not match your previous tag filter.`
  - Topic Tools: `Choose up to five tags.`, `Remove one tag to save tags.`, `Remove {N} tags to save tags.` and `Only the topic author or a moderator can edit tags on this topic.`
  - `Thread moved. Tags are hidden on #{BoardName} because tagging is disabled there.`
- The focused Chromium spec covers 320 × 844, 390 × 844 (also with Large text and dark mode), 1280 × 800 and 1440 × 900, with JavaScript on and off. Large text means `data-font-size="large"`. Do not add WebKit to that run.

## Decisions this plan adds to the spec

Each item settles a point the spec leaves open. ADR 0070 records them beside the spec's three Release B decisions (Task 13).

1. **The tag controller checks only the read gate itself.** `TagController::updateThread()` runs `requireTags()`, `requireUser()` and `ThreadReadService::loadForUser()`, then calls `TagService::updateThreadTags()`. The service runs the spec's steps 3–7 once, on locked rows, in the order `PostingService::withReadableThread()` uses: it reads the locked membership and refreshes the gate with `invalidate()` and `primeBoard()` before the read gate, not after it. The controller's unlocked read of a held topic therefore cannot leave a stale decision for the locked read gate to reuse. The statuses and their order are the spec's, without a second, unlocked copy of the same checks.
2. **One row shape for the authority method.** `canEditThreadTags()` reads a `ThreadRepository::findWithBoard()` row: `board_id`, `user_id`, `board_tags_enabled`, `board_is_archived`, `board_visibility` and `board_post_min_role`. `updateThreadTags()` copies its locked board row onto those keys before calling it.
3. **The admin card's copy and stored value.** The spec gives the card no copy, so Global Constraints fixes it. **Automatic** is stored as JSON `null`, so the audit reads `None` before or after a board ID. `defaultComposeBoardId()` accepts only a positive integer, or a digit string without a leading zero.
4. **`App\Support\BoardAccessHint::for()` builds the hint.** It reads unknown values the way `BoardPolicy` does: an unknown visibility as public, an unknown posting floor as members.
5. **Picker styles go in the unlayered `theme.css`,** beside the existing composer tag rules, not in `application/discovery.css` as Part III's layout list suggests. Those neighbours are unlayered, and Part III's cascade rule keeps a component in one tier. The board hint follows the spec: beside `.compose-board-field` in `application/shell-and-features.css`.
6. **Once the picker is enhanced, the static `Choose up to five tags.` line is hidden.** The live count replaces it. Without JavaScript it stays.
7. **The closed Topic details chevron.** Instead of a new `:not([open])` rule that would restate a `display` value, the desktop rule that hides the destination and chevron applies only to an open section.
8. **The listbox takes `tabindex="-1"`.** Touching or scrolling it then moves focus inside the picker, and the `focusout` check keeps it open.
9. **The Release B browser spec copies its small helpers** (`signInAs`, `targets`, `capture` and the contrast measurement) from the Release A spec instead of refactoring a shipped spec. Folding both specs onto one module is a follow-up. The fixture follows Release A's corrected fixture: it finds tags by slug directly, because `TagRepository::findBySlug()` skips disabled tags, and its cleanup demotes Primary tags as well as disabling them.
10. **Release B's ADR is 0070.** Release A takes 0069.

## Review Focus

- A `return` on `POST /threads` that names six real tags, unknown tags or an alias, or that points somewhere other than Discussions or a tag page, never turns a published topic into an error page. Only a real mismatch with the filter earns the notice. Pinned in Task 8.
- An actor who cannot read a topic gets 404 from `POST /t/{id}/tags` before any 403, whatever the board's tagging and archive state and whatever the actor's account state. Pinned in Task 9.
- A saved default board that is later archived, hidden, deleted, made admin-only or private to others, or a malformed stored value, never breaks `/compose`; the next tier decides. Pinned in Task 2.
- After a save with more than five tags is rejected, in the composer or in Topic Tools, with or without JavaScript, and on a phone, every submitted tag stays checked, visible and removable, and the error is on screen. Pinned in Tasks 5, 6, 7 and 10.
- A board switch, a draft restore and Undo keep the enhanced picker, the board hint and the URL's tag prefill in step with the native checkboxes, and the tag limit never disables a native checkbox. Pinned in Tasks 4 and 7.

## Files

| Path | Responsibility | Task |
| --- | --- | --- |
| `src/Controller/PostController.php` | Admin-only board copy; four-tier default; placement notice | 1, 2, 8 |
| `templates/thread.php` | Comment wording; tag error pass-through to Topic Tools | 1, 10 |
| `src/Repository/SettingRepository.php` | `defaultComposeBoardId()` | 2 |
| `src/Service/AdminSettingsService.php`, `src/Controller/AdminSettingsController.php`, `templates/admin/settings.php` | The **Default topic board** card | 3 |
| `src/Core/App.php` | `AdminSettingsService` and `TagService` bindings; the new route | 3, 9 |
| `src/Support/AuditEntryPresenter.php` | Labels for the setting and for topic tag edits | 3, 9 |
| `src/Support/BoardAccessHint.php` (new) | The hint sentence | 4 |
| `templates/compose.php` | Hint, option attribute, tag query attribute, Topic details open state | 4, 6 |
| `public/assets/app.js` | `syncCompose`: the hint and the tag query | 4 |
| `src/Controller/Controller.php`, `src/Controller/BoardController.php` | Ordered options with aliases; query-only path for the board page | 5 |
| `templates/partials/composer_tags.php`, `templates/partials/composer_tag_choice.php` (new) | Primary group, **More tags**, choice attributes | 5 |
| `public/assets/composer.js` | `wireWritingLayout()` error check; `enhanceComposerTags()` | 6, 7 |
| `resources/forum/writing.css` | Closed Topic details chevron | 6 |
| `resources/forum/theme.css` | Picker and group styles; phone Topic Tools without JavaScript | 5, 7, 10 |
| `resources/forum/application/shell-and-features.css` | Board hint | 4 |
| `src/Service/TagService.php`, `src/Controller/TagController.php`, `src/Controller/ThreadController.php` | Tag-edit authority, locked save, five-tag limit, 422 | 9, 10 |
| `templates/partials/thread_tools.php` | Tags section open state, error, kept choices, Primary dots | 10 |
| `src/Service/ModerationService.php`, `src/Controller/ModerationController.php` | Move result keys and notice | 11 |
| `tests/Unit/Support/RetiredCopyTest.php`, `BoardAccessHintTest.php` (new); `AuditEntryPresenterTest.php` | Copy, hint and audit labels | 1, 3, 4, 9 |
| `tests/Integration/Core/AppComposeDefaultBoardTest.php`, `AppDefaultComposeBoardSettingTest.php`, `AppComposeBoardHintTest.php`, `AppTopicPlacementNoticeTest.php`, `AppThreadTagGovernanceTest.php`, `AppThreadMoveTagNoticeTest.php` (new) | HTTP contracts | 2–4, 8–11 |
| `tests/Support/TagEditActors.php`, `tests/Integration/Service/TagEditAuthorityParityTest.php` (new) | Seven actors; zero resolver mismatches | 9 |
| `tests/Integration/Core/AppTopicComposerTagsTest.php`, `AppThreadTagDisplayTest.php`, `AppComposeMemberSurfaceTest.php`, `AppAdminDashboardRemediationTest.php` | Updated contracts | 1, 3, 5, 6, 9 |
| `tests/browser/composer-taxonomy-release-b.spec.ts`, `composer-taxonomy-release-b-fixture.php` (new); `tag-first.spec.ts`, `admin-remediation.spec.ts` | Browser contract | 3–7, 10, 12 |
| `docs/evidence/composer-taxonomy-release-b/` (new) | Captures, contrast, receipt | 12, 13 |
| `docs/adr/0070-composer-taxonomy-and-tag-governance.md` (new), `COMPOSER.md`, `ADMIN.md`, `USER.md`, `docs/runbooks/phase4-tags-feeds-reputation.md`, `CHANGELOG.md` | Decisions and documentation | 13 |

## Running the checks on this machine

The repository's command is `composer test`. On this Windows machine it hits Composer's 300 s timeout, and the combined run exceeds the 128M `memory_limit`. Run the two suites one after the other against a private database. Release B uses its own databases, so it can run beside a Release A session:

```bash
export DB_TEST_DATABASE=retroboards_test_r3   # already created and granted to `retro`
vendor/bin/phpunit tests/Integration/Core/AppComposeDefaultBoardTest.php   # one file
vendor/bin/phpunit tests/Integration/ > storage/cache/release-b/integration.txt 2>&1; echo "exit $?"
vendor/bin/phpunit tests/Unit/        > storage/cache/release-b/unit.txt 2>&1;        echo "exit $?"
```

Never pipe PHPUnit into `tail`, because the pipe hides PHPUnit's exit code. If key-generation tests fail with an OpenSSL `no such file` error, export `OPENSSL_CONF` as the WinGet PHP's `extras/ssl/openssl.cnf`. Add `RB_TEST_FRESH=1` once after a migration change or an interrupted run.

Browser runs use a private stack. `retroboards_e2e_browser_release_b` passes the database guard of every fixture this plan runs: tag-first, tag-taxonomy, compose-destination, composer-phase3-drafts, theming and the new one.

```bash
export DB_DATABASE=retroboards_e2e_browser_release_b E2E_PORT=8016 \
  RATELIMIT_PATH="$PWD/storage/ratelimit-e2e-release-b" \
  PACKAGES_STORAGE_PATH="$PWD/storage/packages-e2e-release-b" \
  PHP_INI_SCAN_DIR="$(cygpath -w "$PWD/storage/cache")"
bash tests/browser/prepare.sh   # reset and seed; repeat before each group of specs
(cd tests/browser && npx playwright test composer-taxonomy-release-b.spec.ts)                            # Chromium, desktop and mobile projects. This is the browser hold.
```

Do not run WebKit, and do not rerun the Task 1 baseline list, to qualify the release. That matrix is not a hold (ADR 0051; owner instruction 2026-12-11). It is slow and it does not help. Delete `storage/ratelimit-e2e-release-b` before a focused run. Pages load the built manifest, so run `composer build:forum && npm run build` after a CSS, `app.js` or `composer.js` change and before the next focused run.

---

## Task 1: Isolate the work, record the baselines, retire the warden copy

**Files:**
- Modify: `src/Controller/PostController.php` (`composeBoards()`: the `post_block_reason` for `post_min_role = 'admin'`)
- Modify: `templates/thread.php` (the comment that mentions "a warden reading the staff…")
- Create: `tests/Unit/Support/RetiredCopyTest.php`
- Modify: `tests/Integration/Core/AppComposeMemberSurfaceTest.php` (the `title="Only wardens may open a topic here"` assertion)

**Interfaces:**
- Produces: admin-only boards carry the `post_block_reason` `Only administrators can open a topic here.`. The compose rail shows it as the locked board's `title`, and a fixed-board link to such a board shows it on its 403 page.

- [ ] **Step 1: Isolate the work and record the baselines**

1. In the main checkout, run `git fetch origin` and `git status -sb`. If local `main` and `origin/main` differ, stop and ask the owner which commits publish first.
2. Find Release A. Check whether `origin/main` contains `docs/adr/0069-subject-discovery-release-a.md` and `TagRepository::allEnabledOrdered()`, with PowerShell or with `MSYS_NO_PATHCONV=1` so Git Bash does not mangle `origin/main:path`.
   - If it does, base Release B on `origin/main`.
   - If it does not, check that every Release A commit is on `release-a/subject-discovery`, and base Release B on that branch's tip. If Release A's worktree still has uncommitted work, stop and ask the owner. Record the base commit in the ledger, and rebase onto `origin/main` once Release A merges. This plan never merges or pushes Release A.
3. Use superpowers:using-git-worktrees to create a worktree on the new branch `release-b/composer-taxonomy`. In the worktree, run `composer install`, `npm ci` and `(cd tests/browser && npm ci)`. Copy `.env` from the main checkout, and never commit it.
4. Copy this plan and `docs/superpowers/README.md` from the main checkout into the worktree, then commit them:

```bash
git add docs/superpowers/plans/2026-12-10-composer-taxonomy-release-b.md docs/superpowers/README.md
git status --short   # only those two paths are staged
git commit -m "Record the Release B composer taxonomy plan"
mkdir -p storage/cache/release-b
```

5. Confirm that the live asset release is pinned before anything is rebuilt. With GET requests only, list the `/assets/dist/*` URLs on `https://forum.candidary.online/` and in its preload header, and check that each appears in `config/assets.json` under `files`. If any is missing, stop and report it.
6. Baselines were recorded once, before implementation, as `storage/cache/release-b/baseline-<engine>.txt`. Do not record them again:
   - Composer: `tag-first.spec.ts`, `tag-taxonomy.spec.ts`, `compose-destination.spec.ts`, `composer-shell.spec.ts`, `composer-phase3-journeys.spec.ts`, `composer-phase3-drafts.spec.ts`, `draft-recovery.spec.ts`, `member-surfaces.spec.ts`
   - Topics: `thread-view-study.spec.ts`, `thread-view-remediation.spec.ts`, `mobile-board-topic.spec.ts`
   - Admin and accessibility: `admin-remediation.spec.ts`, `a11y.spec.ts`

   Expect `tag-first.spec.ts` "a topic started from its board can be tagged" to fail on the desktop project: the click on **Topic details** closes the sidebar that `14910505` opens. Task 6 fixes it. Every failure in this baseline predates Release B. Do not rerun this list to qualify the release. Task 12 is the browser hold.

- [ ] **Step 2: Write the failing tests**

```php
<?php

declare(strict_types=1);

namespace Tests\Unit\Support;

use PHPUnit\Framework\TestCase;

final class RetiredCopyTest extends TestCase
{
    public function test_source_and_templates_never_mention_wardens(): void
    {
        $root = dirname(__DIR__, 3);
        $hits = [];
        foreach (['src', 'templates'] as $dir) {
            $files = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($root . '/' . $dir, \FilesystemIterator::SKIP_DOTS));
            foreach ($files as $file) {
                if ($file->getExtension() === 'php' && preg_match('/warden/i', (string) file_get_contents($file->getPathname())) === 1) {
                    $hits[] = substr($file->getPathname(), strlen($root) + 1);
                }
            }
        }
        self::assertSame([], $hits);
    }
}
```

In `AppComposeMemberSurfaceTest`, change the title assertion to `title="Only administrators can open a topic here."`.

- [ ] **Step 3: Run them.** Run `vendor/bin/phpunit tests/Unit/Support/RetiredCopyTest.php`. Expected: FAIL, listing `src/Controller/PostController.php` and `templates/thread.php`.
- [ ] **Step 4: Implement.** Replace the string in `composeBoards()`, and reword the `thread.php` comment to "a moderator reading the staff…".
- [ ] **Step 5: Run** `RetiredCopyTest.php` and `AppComposeMemberSurfaceTest.php`. Expected: PASS.
- [ ] **Step 6: Commit**

```bash
git add src/Controller/PostController.php templates/thread.php tests/Unit/Support/RetiredCopyTest.php tests/Integration/Core/AppComposeMemberSurfaceTest.php
git commit -m "Retire the warden copy from the composer"
```

---

## Task 2: A sensible default board for new topics

**Files:**
- Modify: `src/Repository/SettingRepository.php` (add `defaultComposeBoardId()`)
- Modify: `src/Controller/PostController.php` (`composeViewModel()`, `resolveComposeBoard()`, new private `defaultComposeBoard()`)
- Create: `tests/Integration/Core/AppComposeDefaultBoardTest.php`

**Interfaces:**
- Produces: `SettingRepository::defaultComposeBoardId(): ?int`. It returns a stored JSON integer greater than 0, or a stored string matching `/^[1-9][0-9]{0,18}$/D` as an integer. Anything else returns `null`.
- Produces: `PostController::resolveComposeBoard(array $boards, mixed $requested, bool $preferSlug, ?int $defaultBoardId = null): ?array`. Its last fallback calls `defaultComposeBoard(array $boards, ?int $configured): ?array`.

- [ ] **Step 1: Write the failing tests**

```php
<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Response;
use App\Repository\SettingRepository;
use Tests\Support\TestCase;

final class AppComposeDefaultBoardTest extends TestCase
{
    /** @var array<string,mixed> */
    private array $admin;
    /** @var array<string,array<string,mixed>> */
    private array $rooms = [];
    private SettingRepository $settings;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = $this->makeAdmin();
        $this->settings = new SettingRepository($this->db);
        $category = $this->makeCategory();
        // composeBoards() keeps allOrdered()'s order: category, position, then id.
        $this->rooms['announcements'] = $this->makeBoard($category, ['slug' => 'announcements', 'name' => 'Announcements', 'post_min_role' => 'admin']);
        $this->rooms['notes'] = $this->makeBoard($category, ['slug' => 'notes', 'name' => 'Notes']);
        $this->rooms['general'] = $this->makeBoard($category, ['slug' => 'general', 'name' => 'General Discussion']);
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [(int) $this->rooms['notes']['id']]);
    }

    private function selected(Response $page): string
    {
        $this->assertStatus(200, $page);
        $dom = new \DOMDocument();
        $dom->loadHTML($page->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        return (new \DOMXPath($dom))->evaluate('string(//select[@name="board_id"]/option[@selected]/@data-board-slug)');
    }

    public function test_an_administrator_starts_on_the_first_open_board_that_takes_tags(): void
    {
        $this->actingAs($this->admin);
        self::assertSame('general', $this->selected($this->get('/compose')));
        self::assertSame('general', $this->selected($this->get('/compose', ['return' => '/discussions'])));
    }

    public function test_later_tiers_take_any_open_board_and_then_any_postable_board(): void
    {
        $this->actingAs($this->admin);
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [(int) $this->rooms['general']['id']]);
        self::assertSame('notes', $this->selected($this->get('/compose')));
        $this->db->run(
            "UPDATE boards SET post_min_role = 'moderator' WHERE id IN (?, ?)",
            [(int) $this->rooms['notes']['id'], (int) $this->rooms['general']['id']],
        );
        self::assertSame('announcements', $this->selected($this->get('/compose')));
    }

    public function test_a_configured_board_wins_only_for_members_who_can_post_there(): void
    {
        $this->settings->set('default_compose_board_id', (int) $this->rooms['announcements']['id']);
        $this->actingAs($this->admin);
        self::assertSame('announcements', $this->selected($this->get('/compose')));
        $this->actingAs($this->makeUser());
        self::assertSame('general', $this->selected($this->get('/compose')));
    }

    public function test_a_stale_or_malformed_setting_falls_back_without_an_error(): void
    {
        $member = $this->makeUser();
        $private = $this->makeBoard($this->makeCategory('Staff'), ['slug' => 'staff-room', 'visibility' => 'private']);
        $hidden = $this->makeBoard($this->makeCategory('Side'), ['slug' => 'side-door', 'visibility' => 'hidden']);
        $archived = $this->makeBoard($this->makeCategory('Old'), ['slug' => 'old-room']);
        $this->boards()->setArchived((int) $archived['id'], true);
        $this->actingAs($member);
        foreach ([(int) $private['id'], (int) $hidden['id'], (int) $archived['id'], 999999, 0, -4, 'general', [3], true] as $stored) {
            $this->settings->set('default_compose_board_id', $stored);
            self::assertSame('general', $this->selected($this->get('/compose')), var_export($stored, true));
        }
    }

    public function test_explicit_board_requests_keep_their_meaning(): void
    {
        $this->settings->set('default_compose_board_id', (int) $this->rooms['notes']['id']);
        $this->actingAs($this->makeUser());
        self::assertSame('notes', $this->selected($this->get('/compose')));
        self::assertSame('general', $this->selected($this->get('/compose', ['board' => 'general'])));
        self::assertSame('general', $this->selected($this->get('/compose', ['board' => (string) $this->rooms['general']['id']])));
        // An unpostable slug now falls back through the tiers.
        self::assertSame('notes', $this->selected($this->get('/compose', ['board' => 'announcements'])));
        $this->assertStatus(403, $this->get('/compose', ['board' => 'announcements', 'origin' => 'board']));
    }

    public function test_the_setting_reader_accepts_only_positive_board_ids(): void
    {
        self::assertNull($this->settings->defaultComposeBoardId());
        foreach ([[5, 5], ['7', 7], [0, null], [-1, null], ['07', null], ['x', null], [[3], null], [true, null], [null, null], [1.5, null]] as [$stored, $expected]) {
            $this->settings->set('default_compose_board_id', $stored);
            self::assertSame($expected, $this->settings->defaultComposeBoardId(), var_export($stored, true));
        }
    }
}
```

- [ ] **Step 2: Run the tests.** Run `vendor/bin/phpunit tests/Integration/Core/AppComposeDefaultBoardTest.php`. Expected: FAIL. Today the first postable board wins, so the administrator lands on `announcements`, and `defaultComposeBoardId()` does not exist.
- [ ] **Step 3: Implement**
  - `defaultComposeBoardId()` reads `default_compose_board_id` with `get()` and applies the rule in Interfaces.
  - `composeViewModel()` reads the setting once, and passes it to `resolveComposeBoard()` only in the general branch. The fixed-board, resumed-draft and draft-destination paths do not change.
  - `resolveComposeBoard()` keeps its slug and legacy-ID handling, including the numeric-slug protection. Its final "first postable board" loop becomes a call to `defaultComposeBoard()`.
  - `defaultComposeBoard()` walks `$boards` in order and returns the first match of the first tier that has one:
    1. the board whose `id` equals `$configured`, if `!empty($board['can_post'])`;
    2. `!empty($board['can_post'])`, `(string) ($board['post_min_role'] ?? 'user') === 'user'` and `!empty($board['tags_enabled'])`;
    3. `!empty($board['can_post'])` and the same `'user'` floor;
    4. `!empty($board['can_post'])`.

    It returns `null` when nothing is postable; the caller already turns that into "There are no boards you can post in."
- [ ] **Step 4: Run** this file, then `AppComposeMemberSurfaceTest.php`, `AppComposerDraftDestinationTest.php`, `AppComposerIntegrityTest.php`, `AppTopicComposerTagsTest.php` and `AppMemberShellTest.php`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add src/Repository/SettingRepository.php src/Controller/PostController.php tests/Integration/Core/AppComposeDefaultBoardTest.php
git commit -m "Start new topics on the first open board that takes tags"
```

---

## Task 3: The Default topic board setting

**Files:**
- Modify: `src/Service/AdminSettingsService.php` (constructor, `generalModel()`, new `updateDefaultComposeBoard()`)
- Modify: `src/Controller/AdminSettingsController.php` (new `updateDefaultComposeBoard()`)
- Modify: `src/Core/App.php` (the `AdminSettingsService` binding; register `POST /admin/settings/default-compose-board` beside `/admin/settings/public-home`)
- Modify: `templates/admin/settings.php` (a fourth card, after **Public home**)
- Modify: `src/Support/AuditEntryPresenter.php` (`FIELDS`)
- Create: `tests/Integration/Core/AppDefaultComposeBoardSettingTest.php`
- Modify: `tests/Unit/Support/AuditEntryPresenterTest.php`; `tests/Integration/Core/AppAdminDashboardRemediationTest.php` (the four `assertSame(3, substr_count(…))` lines); `tests/browser/admin-remediation.spec.ts` ("general settings site-name 422 keeps the typed value on both viewports": the three counts of 3)

**Interfaces:**
- Consumes: `SettingRepository::defaultComposeBoardId()` (Task 2).
- Produces: `AdminSettingsService::__construct(Database $db, SettingRepository $settings, ModerationLogRepository $log, WriteGate $writeGate, FeatureFlags $features, AntiAbuseService $antiAbuse, BoardRepository $boards, ?BrandingRevisionService $branding = null)`. The new parameter goes before the optional one, because PHP deprecates a required parameter after an optional one.
- Produces: `AdminSettingsService::updateDefaultComposeBoard(User $admin, mixed $boardId): void`.
- Produces: `generalModel()` adds two keys:
  - `default_compose_boards`: the `allOrdered()` boards that are not archived and not hidden.
  - `default_compose_board_id`: the saved ID when it names one of those boards, otherwise `null`.
- Produces: `AdminSettingsController::updateDefaultComposeBoard(Request $request, array $params): Response`.

- [ ] **Step 1: Write the failing tests**

```php
<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Response;
use App\Repository\SettingRepository;
use Tests\Support\TestCase;

final class AppDefaultComposeBoardSettingTest extends TestCase
{
    private const SAVE = '/admin/settings/default-compose-board';

    /** @return list<string> The card's option values; a selected one ends in "*". */
    private function optionValues(Response $page): array
    {
        $dom = new \DOMDocument();
        $dom->loadHTML($page->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        $values = [];
        foreach ((new \DOMXPath($dom))->query('//select[@name="default_compose_board_id"]/option') as $option) {
            $values[] = $option->getAttribute('value') . ($option->hasAttribute('selected') ? '*' : '');
        }
        return $values;
    }

    public function test_the_card_offers_automatic_and_every_board_that_is_neither_archived_nor_hidden(): void
    {
        $admin = $this->makeAdmin();
        $category = $this->makeCategory();
        $open = $this->makeBoard($category, ['name' => 'Open Room']);
        $private = $this->makeBoard($category, ['name' => 'Staff Room', 'visibility' => 'private']);
        $this->makeBoard($category, ['visibility' => 'hidden']);
        $archived = $this->makeBoard($category);
        $this->boards()->setArchived((int) $archived['id'], true);
        $this->actingAs($admin);
        $page = $this->get('/admin/settings');
        $this->assertSeeText($page, '<h2 id="default-compose-board-heading">Default topic board</h2>');
        $this->assertSeeText($page, 'A private board applies only to its members; everyone else gets the automatic choice.');
        self::assertSame(['*', (string) $open['id'], (string) $private['id']], $this->optionValues($page));
    }

    public function test_saving_and_clearing_take_effect_and_audit_both_directions(): void
    {
        $admin = $this->makeAdmin();
        $settings = new SettingRepository($this->db);
        $settings->set('site_name', 'Harbour');
        $id = (int) $this->makeBoard($this->makeCategory())['id'];
        $this->actingAs($admin);
        $before = null;
        foreach ([[(string) $id, $id], ['0', null], [(string) $id, $id], ['', null]] as [$submitted, $after]) {
            $this->assertRedirect($this->post(self::SAVE, ['default_compose_board_id' => $submitted, 'site_name' => 'Ignored']), '/admin/settings');
            $page = $this->get('/admin/settings');
            $this->assertSeeText($page, 'Default topic board updated.');
            self::assertSame($after === null ? ['*', (string) $id] : ['', $id . '*'], $this->optionValues($page));
            self::assertSame($after, $settings->defaultComposeBoardId());
            $audit = $this->db->fetch(
                "SELECT actor_id, before_json, after_json FROM moderation_log
                 WHERE action = 'update_setting' AND reason = 'default_compose_board_id' ORDER BY id DESC LIMIT 1",
            );
            self::assertSame((int) $admin['id'], (int) $audit['actor_id']);
            self::assertSame(['default_compose_board_id' => $before], json_decode($audit['before_json'], true));
            self::assertSame(['default_compose_board_id' => $after], json_decode($audit['after_json'], true));
            $before = $after;
        }
        self::assertSame('Harbour', $settings->getString('site_name'));
    }

    public function test_rejected_or_unauthorized_saves_change_nothing(): void
    {
        $admin = $this->makeAdmin();
        $settings = new SettingRepository($this->db);
        $category = $this->makeCategory();
        $hidden = $this->makeBoard($category, ['visibility' => 'hidden']);
        $archived = $this->makeBoard($category);
        $this->boards()->setArchived((int) $archived['id'], true);
        $body = ['default_compose_board_id' => ''];

        $this->get('/login');
        $this->assertRedirectContains($this->post(self::SAVE, $body), '/login');
        $this->actingAs($this->makeUser());
        $this->assertStatus(403, $this->post(self::SAVE, $body));
        $this->actingAs($admin);
        $this->assertStatus(403, $this->post(self::SAVE, $body, false));
        $this->assertStatus(405, $this->get(self::SAVE));
        foreach ([(string) $archived['id'], (string) $hidden['id'], '999999', '-1', '1.5', 'abc', ['1']] as $invalid) {
            $response = $this->post(self::SAVE, ['default_compose_board_id' => $invalid, 'site_name' => 'Typed elsewhere']);
            $this->assertStatus(422, $response);
            $this->assertSeeText($response, 'Choose Automatic or a board that is not archived or hidden.');
            $this->assertSeeText($response, 'aria-invalid="true"');
            $this->assertDontSeeText($response, 'Typed elsewhere');
        }
        $this->assertStatus(422, $this->post(self::SAVE, []));
        // Validation runs before lockForUpdate(), so a rejected save leaves no seed row.
        self::assertFalse($settings->has('default_compose_board_id'));
        $this->db->run("UPDATE users SET status = 'suspended', suspended_until = NULL WHERE id = ?", [$admin['id']]);
        $this->assertStatus(403, $this->post(self::SAVE, $body));
        self::assertFalse($settings->has('default_compose_board_id'));
        self::assertSame(0, (int) $this->db->fetchValue("SELECT COUNT(*) FROM moderation_log WHERE reason = 'default_compose_board_id'"));
    }

    public function test_a_saved_board_that_is_no_longer_eligible_shows_automatic(): void
    {
        $admin = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory());
        (new SettingRepository($this->db))->set('default_compose_board_id', (int) $board['id']);
        $this->boards()->setArchived((int) $board['id'], true);
        $this->actingAs($admin);
        self::assertSame(['*'], $this->optionValues($this->get('/admin/settings')));
    }
}
```

In `AuditEntryPresenterTest`, add:

```php
    public function test_default_topic_board_saves_read_as_a_named_setting(): void
    {
        $entry = $this->entry([
            'action' => 'update_setting', 'reason' => 'default_compose_board_id',
            'before_json' => '{"default_compose_board_id":null}', 'after_json' => '{"default_compose_board_id":4}',
        ]);
        self::assertSame('Default topic board', $entry['target']);
        self::assertSame([['label' => 'Default topic board', 'before' => 'None', 'after' => '4']], $entry['changes']);
    }
```

- [ ] **Step 2: Run the tests.** Run both files. Expected: FAIL; the route answers 404.
- [ ] **Step 3: Implement the service**

`updateDefaultComposeBoard()` follows `updatePublicHome()`, with validation split around the lock:
1. `assertAdmin($admin)`.
2. Check the shape before any write. `''` and `'0'` mean **Automatic**. A string matching `/^[1-9][0-9]{0,18}$/D` is a candidate board ID. Anything else, including a missing field (`null`) or an array, throws `ValidationException(['default_compose_board_id' => …], ['default_compose_board_id' => is_string($boardId) ? $boardId : ''])` with the copy in Global Constraints.
3. Inside `$this->db->transaction()`, lock a candidate with `BoardRepository::findForUpdate()`. Throw the same `ValidationException` for a missing board, `is_archived = 1` or `visibility = 'hidden'`.
4. Only then call `$this->settings->lockForUpdate('default_compose_board_id', null)`, `set('default_compose_board_id', $id)` (an `int`, or `null` for Automatic) and `audit($admin, 'default_compose_board_id', ['default_compose_board_id' => $before], ['default_compose_board_id' => $id])`.

`lockForUpdate()` inserts a seed row, and integration tests share one outer transaction with no savepoints, so a seed written before a rejection would survive it. The last test pins this order.

- [ ] **Step 4: Implement the controller, route, binding and card**
  - The controller passes `$request->post('default_compose_board_id')` to the service unchanged, as `updatePublicHome()` does. Do not use `$request->str()`, which `updateSite()` uses: it turns an array into `''`, which would save **Automatic** instead of rejecting the request. On `ValidationException`, re-render with `settings_errors` and with `settings_old` reduced to `array_intersect_key($e->old, ['default_compose_board_id' => true])`, as `updateSite()` does, with status 422. On success, `redirectWithFlash('/admin/settings', 'Default topic board updated.')`.
  - In `App::buildContainer()`, pass `$c->get(BoardRepository::class)` before the branding service.
  - The card copies the **Public home** card's structure: `section.card.settings-card.settings-general-card` with `aria-labelledby="default-compose-board-heading"`, an `h2` with that ID, `p.muted.settings-card-intro#default-compose-board-help`, a `form.stacked` posting to the new route with `$this->csrfField()`, and `label.field` holding `span.settings-field-label`, the select and `span.muted#default-compose-board-note`.
  - Then `field_error($errors, 'default_compose_board_id')` and `div.form-actions.settings-actions` with the **Save default board** button.
  - The select has `id="admin-default-compose-board"`, `name="default_compose_board_id"` and `field_attrs($errors, 'default_compose_board_id', null, 'default-compose-board-help default-compose-board-note')`, and is not `required`.
  - Its first option is `<option value="">Automatic</option>`, followed by one option per `default_compose_boards` row, showing the board name.
  - The selected value is `$old['default_compose_board_id']` when present, otherwise `default_compose_board_id`, compared as strings. When nothing matches, **Automatic** is selected.
  - Add `'default_compose_board_id' => 'Default topic board'` to `AuditEntryPresenter::FIELDS`.
- [ ] **Step 5: Run** both files and `AppPublicHomeTest.php`. Then change the four counts in `AppAdminDashboardRemediationTest` from 3 to 4, run that file, and expect PASS.
- [ ] **Step 6: Update the browser counts.** In `admin-remediation.spec.ts`, change the counts of `.settings-general-grid > .settings-general-card`, `.settings-field-label` and `.settings-actions` from 3 to 4. Build, then run that test in Chromium only. Expected: PASS.
- [ ] **Step 7: Commit**

```bash
git add src/Service/AdminSettingsService.php src/Controller/AdminSettingsController.php src/Core/App.php templates/admin/settings.php \
  src/Support/AuditEntryPresenter.php tests/Integration/Core/AppDefaultComposeBoardSettingTest.php tests/Unit/Support/AuditEntryPresenterTest.php \
  tests/Integration/Core/AppAdminDashboardRemediationTest.php tests/browser/admin-remediation.spec.ts
git commit -m "Let administrators choose the default board for new topics"
```

---

## Task 4: The board hint, and the tag prefill in the URL

**Files:**
- Create: `src/Support/BoardAccessHint.php`, `tests/Unit/Support/BoardAccessHintTest.php`
- Modify: `templates/compose.php` (the board select's `field_attrs`, the hint in both modes, `data-board-helper` on each option, `data-compose-tag-query` on `.compose-surface`)
- Modify: `public/assets/app.js` (`syncCompose`)
- Modify: `resources/forum/application/shell-and-features.css` (beside `.compose-board-field`)
- Create: `tests/Integration/Core/AppComposeBoardHintTest.php`
- Create: `tests/browser/composer-taxonomy-release-b-fixture.php`, `tests/browser/composer-taxonomy-release-b.spec.ts`

**Interfaces:**
- Produces: `BoardAccessHint::for(array $board): string`, built from `visibility` and `post_min_role`.
- Produces this markup:
  - General mode: `<p class="field-hint compose-board-helper" id="compose-board-helper" data-compose-board-helper[ hidden]>{sentence}</p>` right after the board `</label>` and before its `field_error`. The select carries `field_attrs($errors, 'board_id', null, 'compose-board-helper')`. `hidden` is present when `$draft_board_missing`.
  - Fixed-board mode: the same paragraph, after `p.writing-fixed-board`.
  - Each `<option>`: `data-board-helper="{sentence}"`, right after `data-board-anonymous`.
  - `.compose-surface`: `data-compose-tag-query="{query}"`, where `{query}` is `ltrim(\App\Support\TagFilter::url('', $compose_tag_query), '?')`: `tag={slug}`, `tags={a},{b}` or empty.
- Produces the fixture contract and the spec helpers that Tasks 5–7, 10 and 12 extend.

- [ ] **Step 1: Write the failing tests**

```php
<?php

declare(strict_types=1);

namespace Tests\Unit\Support;

use App\Support\BoardAccessHint;
use PHPUnit\Framework\TestCase;

final class BoardAccessHintTest extends TestCase
{
    public function test_every_visibility_and_posting_floor_has_one_sentence(): void
    {
        $expected = [
            'public' => ['user' => 'Public · Any signed-in member can post', 'moderator' => 'Public · Moderators and administrators can post', 'admin' => 'Public · Only administrators can post'],
            'private' => ['user' => 'Private · Space members can post', 'moderator' => 'Private · Moderators and administrators can post', 'admin' => 'Private · Only administrators can post'],
            'hidden' => ['user' => 'Hidden · Members with the link can post', 'moderator' => 'Hidden · Moderators and administrators can post', 'admin' => 'Hidden · Only administrators can post'],
        ];
        foreach ($expected as $visibility => $floors) {
            foreach ($floors as $floor => $sentence) {
                self::assertSame($sentence, BoardAccessHint::for(['visibility' => $visibility, 'post_min_role' => $floor]));
            }
        }
    }

    public function test_unknown_values_read_the_way_board_policy_reads_them(): void
    {
        self::assertSame('Public · Any signed-in member can post', BoardAccessHint::for([]));
        self::assertSame('Public · Any signed-in member can post', BoardAccessHint::for(['visibility' => 'secret', 'post_min_role' => 'owner']));
    }
}
```

```php
<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Repository\TagRepository;
use Tests\Support\TestCase;

final class AppComposeBoardHintTest extends TestCase
{
    public function test_the_hint_describes_the_selected_board_and_each_option_carries_its_own(): void
    {
        $admin = $this->makeAdmin();
        $category = $this->makeCategory();
        $this->makeBoard($category, ['slug' => 'open-room', 'name' => 'Open Room']);
        $this->makeBoard($category, ['slug' => 'staff-room', 'name' => 'Staff Room', 'visibility' => 'private', 'post_min_role' => 'moderator']);
        $this->actingAs($admin);

        $page = $this->get('/compose', ['board' => 'open-room']);
        $this->assertStatus(200, $page);
        $this->assertSeeText($page, '<p class="field-hint compose-board-helper" id="compose-board-helper" data-compose-board-helper>Public · Any signed-in member can post</p>');
        self::assertMatchesRegularExpression('~<select name="board_id"[^>]*\baria-describedby="compose-board-helper"~', $page->body());
        self::assertMatchesRegularExpression('~data-board-slug="staff-room"[^>]*data-board-anonymous="0"\s+data-board-helper="Private · Moderators and administrators can post"~', $page->body());

        $rejected = $this->post('/threads', ['board_id' => '999999', 'title' => 'Hint check', 'body' => 'Body text.']);
        $this->assertStatus(422, $rejected);
        self::assertMatchesRegularExpression('~<select name="board_id"[^>]*\baria-describedby="compose-board-helper err-board_id"~', $rejected->body());

        $this->assertSeeText($this->fixedBoardComposer('open-room'), 'data-compose-board-helper>Public · Any signed-in member can post</p>');
        $this->assertSeeText($this->get('/compose', ['resume' => 'local']), 'data-compose-board-helper hidden>');
    }

    public function test_the_surface_carries_the_canonical_tag_query(): void
    {
        $admin = $this->makeAdmin();
        $this->makeBoard($this->makeCategory(), ['slug' => 'open-room']);
        $tags = new TagRepository($this->db);
        $renamed = $tags->create('early-name', 'Earlier', null, (int) $admin['id']);
        $tags->update($renamed, 'current-name', 'Current', null, true);
        $tags->create('beta', 'Beta', null, (int) $admin['id']);
        $this->actingAs($admin);
        $this->assertSeeText($this->get('/compose', ['tags' => 'early-name,beta']), 'data-compose-tag-query="tags=beta,current-name"');
        $this->assertSeeText($this->get('/compose', ['tag' => 'early-name']), 'data-compose-tag-query="tag=current-name"');
        $this->assertSeeText($this->get('/compose'), 'data-compose-tag-query=""');
    }
}
```

- [ ] **Step 2: Run** both files. Expected: FAIL.
- [ ] **Step 3: Implement** `BoardAccessHint::for()` as a `final` class with one static method, and the template changes in Interfaces. Visibility `private` and `hidden` keep their names; anything else reads as `public`. Floors `moderator` and `admin` keep theirs; anything else reads as `user`.
- [ ] **Step 4: Run** both files, then `AppMemberShellTest.php` and `AppComposeMemberSurfaceTest.php`, whose option regular expressions pin the attribute order. Expected: PASS.
- [ ] **Step 5: Implement the script and the style**
  - In `syncCompose` (the block that enhances `[data-compose]`), find `[data-compose-board-helper]` and read `data-compose-tag-query` once.
  - On every sync, set the hint's `textContent` from the option's `data-board-helper`, and set `hidden` when the option's `value` is empty (the **Choose a board** placeholder) or the text is empty.
  - When `syncCompose` rewrites the URL, append `'&' + tagQuery` after `return` when the query is not empty.
  - CSS, beside `.compose-board-field`: `.compose-board-helper { display: block; max-width: 280px; margin: var(--space-1) 0 0; font-size: max(var(--text-floor), .82rem); line-height: 1.45; color: var(--text-muted); }` and `.compose-board-helper[hidden] { display: none; }`. First search both tiers for `.compose-details-body` and `.field-hint` rules that would compete.
- [ ] **Step 6: Create the fixture and the spec's first tests**

`composer-taxonomy-release-b-fixture.php` follows `subject-discovery-release-a-fixture.php`: the same database guard, the `setup` and `cleanup` commands, idempotent setup and onboarded members. Setup prints:

```json
{"boards": {"open": {"slug": "release-b-open", "name": "Bench Open"}, "quiet": {"slug": "release-b-quiet", "name": "Bench Quiet"},
            "staff": {"slug": "release-b-staff", "name": "Bench Staff"}, "private": {"slug": "release-b-private", "name": "Bench Private"}},
 "primary": [{"slug": "release-b-hardware", "name": "Bench Hardware", "tone": "teal"}, {"slug": "release-b-software", "name": "Bench Software", "tone": "indigo"},
             {"slug": "release-b-community", "name": "Bench Community", "tone": "amber"}],
 "facets": [{"slug": "release-b-pedals", "name": "Pedal boards"}, {"slug": "release-b-cables", "name": "Cable looms"}, {"slug": "release-b-mounts", "name": "Desk mounts"},
            {"slug": "release-b-cases", "name": "Case foam"}, {"slug": "release-b-firmware", "name": "Firmware forks"}, {"slug": "release-b-glow", "name": "Underglow"}],
 "alias": {"slug": "release-b-cable-loom-old", "tag": "release-b-cables"},
 "members": {"default": "composer", "large": "composer_large", "deputy": "bench_deputy"},
 "topics": {"tools": {"id": 0, "slug": "", "title": "Bench tools topic"}}}
```

- The boards sit in a new category, "Release B bench":
  - `open`: public, members may post, tags on.
  - `quiet`: public, tags off.
  - `staff`: public, `post_min_role = 'moderator'`, tags on, with `bench_deputy` as its assigned moderator.
  - `private`: private, with `composer` and `composer_large` as members.
- The Primary tags have positions 0–2, so they lead every Primary list. The facets are Secondary and have no description. The alias points at **Cable looms**.
- `composer_large` has Large text and the dark theme. Everyone signs in as `<name>@retro.test` with `password123`.
- `tools` is a topic by `composer` in `open`, tagged with the first two facets. Every topic the suite creates has a title starting with "Bench ". Setup retires earlier ones, as the Release A fixture does, and creates `tools` again.
- Setup runs once per Playwright project, after the previous project's cleanup, so every write is repeatable:
  - Find each tag with `SELECT id FROM tags WHERE slug = ?` and call `TagRepository::update()` with its enabled state, kind, tone and position; create it only when that finds nothing. Do not use `findBySlug()`: it skips disabled tags, and `create()` would then fail on the duplicate slug.
  - Insert the alias only when `SELECT 1 FROM tag_aliases WHERE alias_slug = ?` finds nothing, because `insertAlias()` throws for an existing alias.
  - Assign the board moderator and add the board members only when they are not already assigned or members.
- Setup also:
  - deletes the members' server drafts and clears their `post` rate limit;
  - deletes the `default_compose_board_id` row;
  - turns the suite's tags back on and its boards back to their visibility.
- Cleanup deletes the setting row, disables the suite's tags, demotes its Primary tags to Secondary, and hides the suite's boards. The admin catalogue's Primary order lists disabled tags too, so a disabled Primary tag at position 0 would still lead `tag-taxonomy.spec.ts`'s order check (line 274).

The spec starts like `subject-discovery-release-a.spec.ts`: `ROOT`, `ENGINE`, `EVIDENCE` (`docs/evidence/composer-taxonomy-release-b`), serial mode, `fixture()`, `beforeAll` and `afterAll`. It copies `signInAs()`, `targets()` and `capture()` (decision 9), and imports `openTopicDetails` from `./composer-discussion-helpers`. First tests:

```ts
test('the board hint follows the selected board', async ({ page }) => {
  await signInAs(page, data.members.default);
  await page.goto(`/compose?board=${data.boards.open.slug}`);
  const form = page.locator('#compose-topic-form');
  await openTopicDetails(form);
  const hint = form.locator('[data-compose-board-helper]');
  await expect(hint).toHaveText('Public · Any signed-in member can post');
  await expect(form.locator('[name=board_id]')).toHaveAttribute('aria-describedby', /\bcompose-board-helper\b/);
  await form.locator('[name=board_id]').selectOption({ label: data.boards.private.name });
  await expect(hint).toHaveText('Private · Space members can post');
  await capture(page, 'board-hint');
});

test('a board change keeps the tag prefill in the address', async ({ page }) => {
  await signInAs(page, data.members.default);
  const [a, b] = data.facets;
  await page.goto(`/compose?board=${data.boards.open.slug}&tags=${b.slug},${a.slug}&return=/discussions`);
  const form = page.locator('#compose-topic-form');
  await openTopicDetails(form);
  await form.locator('[name=board_id]').selectOption({ label: data.boards.private.name });
  await expect.poll(() => new URL(page.url()).searchParams.get('tags')).toBe([a.slug, b.slug].sort().join(','));
  await page.reload();
  await expect(form.locator('input[name="tag_ids[]"]:checked')).toHaveCount(2);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the hint is visible and nothing overflows at 320 px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await signInAs(page, data.members.default);
    await page.goto(`/compose?board=${data.boards.open.slug}`);
    await expect(page.locator('[data-compose-board-helper]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});
```

- [ ] **Step 7: Run** the new spec in Chromium only, after `composer build:forum && npm run build`. Expected: PASS.
- [ ] **Step 8: Commit**

```bash
git add src/Support/BoardAccessHint.php templates/compose.php resources/forum/application/shell-and-features.css public/assets config/assets.json \
  tests/Unit/Support/BoardAccessHintTest.php tests/Integration/Core/AppComposeBoardHintTest.php \
  tests/browser/composer-taxonomy-release-b-fixture.php tests/browser/composer-taxonomy-release-b.spec.ts
git commit -m "Say who can post on the chosen board and keep the tag prefill"
```

---

## Task 5: Primary-first tag data and the no-JavaScript floor

**Files:**
- Modify: `src/Controller/Controller.php` (`composerTags()`)
- Modify: `src/Controller/BoardController.php` (`show()`)
- Modify: `templates/partials/composer_tags.php`; Create: `templates/partials/composer_tag_choice.php`
- Modify: `resources/forum/theme.css` (beside the composer tag rules)
- Modify: `tests/Integration/Core/AppTopicComposerTagsTest.php`
- Modify: `tests/browser/tag-first.spec.ts` ("retains six selected tags and text on 422")
- Modify: `tests/browser/composer-taxonomy-release-b.spec.ts`

**Interfaces:**
- Consumes: `TagRepository::allEnabledOrdered()` (Release A) and `TagRepository::aliasesForTags(array $ids): array<int,list<array{slug:string,historical:bool}>>`.
- Produces: `Controller::composerTags(Request $request, array $old = [], bool $withOptions = true): array`, returning `['options' => list<tag row + 'aliases' => list<string>>, 'selected' => list<string>, 'query' => array<string,string>]`. With `$withOptions = false`, `options` is `[]` and no tag or alias list is read. `BoardController::show()` passes `withOptions: false`.
- Produces this markup inside `[data-tag-checkboxes]`:
  - Each choice: `<label class="composer-tag-choice" data-tag-kind data-tag-tone data-tag-slug data-tag-name data-tag-aliases>`, then the checkbox, then `<span class="primary-tag-dot" aria-hidden="true"></span>` for a Primary tag only, then `<span><strong>{Name}</strong> <small>{description}</small></span>`. `data-tag-aliases` holds the alias slugs, separated by spaces.
  - With Primary tags: `<div class="composer-tags-primary" role="group" aria-labelledby="composer-tags-primary-label">` opening with `<span class="composer-tags-group-label" id="composer-tags-primary-label">Primary tags</span>`. Then, if there are Secondary tags, `<details class="composer-tags-secondary">`, open when a Secondary tag is selected or `$errors['tag_ids']` is set. Its summary is `<summary><span>More tags ({N})</span>` followed by the `chevron-down` icon from `partials/icon`. A flex summary loses the browser's disclosure marker, and `writing.css` hides the WebKit one inside `.writing-form`, so the icon is the only sign that it opens. The icon is an `aria-hidden` SVG with no text, so the summary's text stays `More tags ({N})`.
  - Without Primary tags: the choices sit directly in the wrapper.
  - The static hint gains a class and keeps its text: `<p class="field-hint composer-tags-hint">`, still reading `No tags available.` when there are no options and `Choose up to five tags.` otherwise.

- [ ] **Step 1: Write the failing tests.** In `AppTopicComposerTagsTest`, import `App\Core\Response` and add an `xpath(Response $page): \DOMXPath` helper that loads the body with `LIBXML_NOERROR | LIBXML_NOWARNING`.

```php
    public function test_options_list_primary_subjects_first_with_tones_and_aliases(): void
    {
        $admin = $this->makeAdmin();
        $this->makeBoard($this->makeCategory(), ['slug' => 'open-room']);
        $repo = new TagRepository($this->db);
        $zeta = $repo->create('zeta', 'Zeta', null, (int) $admin['id']);
        $repo->create('alpha', 'Alpha', null, (int) $admin['id']);
        $repo->create('software', 'Software', null, (int) $admin['id'], 'primary', 'indigo', 2);
        $repo->create('hardware', 'Hardware', null, (int) $admin['id'], 'primary', 'teal', 1);
        $repo->insertAlias($zeta, 'omega');
        $this->actingAs($admin);
        $xpath = $this->xpath($this->get('/compose', ['board' => 'open-room']));
        $rows = [];
        foreach ($xpath->query('//*[@data-tag-checkboxes]//label[@class="composer-tag-choice"]') as $label) {
            $rows[] = implode('|', array_map(static fn (string $name): string => $label->getAttribute($name), ['data-tag-slug', 'data-tag-name', 'data-tag-kind', 'data-tag-tone', 'data-tag-aliases']));
        }
        self::assertSame([
            'hardware|Hardware|primary|teal|',
            'software|Software|primary|indigo|',
            'alpha|Alpha|secondary|neutral|',
            'zeta|Zeta|secondary|neutral|omega',
        ], $rows);
        self::assertSame(2, $xpath->query('//label[@data-tag-kind="primary"]/span[@class="primary-tag-dot"]')->length);
        self::assertSame(1, $xpath->query('//*[@data-tag-checkboxes]')->length);
        self::assertSame('composer-tags-primary-label', $xpath->evaluate('string(//div[@class="composer-tags-primary"][@role="group"]/@aria-labelledby)'));
        self::assertSame('Primary tags', $xpath->evaluate('string(//*[@id="composer-tags-primary-label"])'));
        self::assertSame('More tags (2)', trim($xpath->evaluate('string(//details[@class="composer-tags-secondary"]/summary)')));
        self::assertSame(0, $xpath->query('//details[@class="composer-tags-secondary"][@open]')->length);
        self::assertSame(2, $xpath->query('//details[@class="composer-tags-secondary"]//input[@name="tag_ids[]"]')->length);
    }

    public function test_more_tags_opens_for_a_chosen_or_rejected_secondary_and_is_absent_without_primaries(): void
    {
        $admin = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory(), ['slug' => 'open-room']);
        $repo = new TagRepository($this->db);
        $primary = $repo->create('hardware', 'Hardware', null, (int) $admin['id'], 'primary', 'teal', 1);
        $ids = [$primary];
        foreach (['alpha', 'beta', 'gamma', 'delta', 'epsilon'] as $slug) {
            $ids[] = $repo->create($slug, ucfirst($slug), null, (int) $admin['id']);
        }
        $this->actingAs($admin);
        $openMore = '//details[@class="composer-tags-secondary"][@open]';
        self::assertSame(1, $this->xpath($this->get('/compose', ['board' => 'open-room', 'tag' => 'beta']))->query($openMore)->length);
        self::assertSame(0, $this->xpath($this->get('/compose', ['board' => 'open-room', 'tag' => 'hardware']))->query($openMore)->length);
        $rejected = $this->post('/threads', ['board_id' => $board['id'], 'title' => 'Six subjects', 'body' => 'Too many tags.', 'tag_ids' => $ids]);
        $this->assertStatus(422, $rejected);
        self::assertSame(1, $this->xpath($rejected)->query($openMore)->length);
        $repo->update($primary, 'hardware', 'Hardware', null, true, 'public', 'secondary');
        $flat = $this->xpath($this->get('/compose', ['board' => 'open-room']));
        self::assertSame(0, $flat->query('//details[@class="composer-tags-secondary"] | //div[@class="composer-tags-primary"]')->length);
        self::assertSame(6, $flat->query('//*[@data-tag-checkboxes]/label[@class="composer-tag-choice"]')->length);
    }
```

- [ ] **Step 2: Run** `AppTopicComposerTagsTest.php`. Expected: the two new tests FAIL, and the existing ones pass.
- [ ] **Step 3: Implement**
  - `composerTags()` lists `allEnabledOrdered()`, loads aliases for all options in one `aliasesForTags()` call, and adds each option's alias slugs as `aliases`. The prefill logic is unchanged.
  - `composer_tag_choice.php` renders one choice from `option` and `selected`, using `TagTaxonomy::normalizeKind()` and `normalizeTone()`. `composer_tags.php` partitions the options and includes it for each.
  - CSS, beside the composer tag rules in `theme.css`:
    - `.composer-tags-group-label` is a block label at `max(var(--text-floor), .82rem)` in `--text-muted`.
    - `.composer-tags-secondary > summary` is a flex row with `align-items: center`, `gap: var(--space-1)`, `list-style: none`, at least 44 px tall, with a pointer cursor. Its icon turns over when the section is open: `.composer-tags-secondary[open] > summary .icon { transform: rotate(180deg); }`.
    - `.composer-tag-choice .primary-tag-dot { flex: none; }`. The dot's tone variables come from the label's data attributes.
    - `.composer-tags-hint[hidden] { display: none; }`
- [ ] **Step 4: Run** `AppTopicComposerTagsTest.php`, `AppComposeMemberSurfaceTest.php`, `AppComposerIntegrityTest.php` and `AppBoardIdentityDesignTest.php`. Expected: PASS. The `fixedBoardComposer()` tests show that the board page link still carries the canonical tag query.
- [ ] **Step 5: Update the browser tests**
  - In `tag-first.spec.ts`, before the loop in "retains six selected tags and text on 422", open **More tags** when it is present and closed: `const more = form.locator('details.composer-tags-secondary'); if (await more.count() && !await more.evaluate(n => (n as HTMLDetailsElement).open)) await more.locator('summary').click();`
  - In the new spec, without JavaScript, at 320 and 390 px:
    - On `/compose?board=${data.boards.open.slug}`, the Primary group is visible, **More tags (N)** is closed, and its summary is at least 44 px tall. Nothing overflows. Capture `tags-native-{width}`.
    - With `&tag=${data.facets[0].slug}`, **More tags** starts open.
- [ ] **Step 6: Run** the new spec and `tag-first.spec.ts` in Chromium only, after the builds. Expected: PASS, apart from failures already in the baseline.
- [ ] **Step 7: Commit**

```bash
git add src/Controller/Controller.php src/Controller/BoardController.php templates/partials/composer_tags.php templates/partials/composer_tag_choice.php \
  resources/forum/theme.css public/assets config/assets.json \
  tests/Integration/Core/AppTopicComposerTagsTest.php tests/browser/tag-first.spec.ts tests/browser/composer-taxonomy-release-b.spec.ts
git commit -m "List Primary tags first and fold Secondary tags behind More tags"
```

---

## Task 6: Topic details opens where it should

**Files:**
- Modify: `templates/compose.php` (`$composeDetailsOpen`)
- Modify: `public/assets/composer.js` (`wireWritingLayout()`)
- Modify: `resources/forum/writing.css` (the desktop rule that hides `.compose-details-dest` and the summary icon)
- Modify: `tests/browser/tag-first.spec.ts` ("a topic started from its board can be tagged")
- Test: `tests/Integration/Core/AppTopicComposerTagsTest.php`, `tests/browser/composer-taxonomy-release-b.spec.ts`

**Interfaces:**
- Produces: the server-rendered `open` state of `details[data-compose-details]` (spec B2.2).
  - General mode: open, as today.
  - A fixed board that takes tags and has tag options: open.
  - A fixed board that cannot take tags: closed, even with a `tag` prefill.
  - Always open on a board or tag error, or when the board is missing.
  - The `selected` and `query` clauses count only when the selected board takes tags.

- [ ] **Step 1: Write the failing test** (in `AppTopicComposerTagsTest`)

```php
    public function test_fixed_board_details_open_only_when_the_board_takes_tags(): void
    {
        $admin = $this->makeAdmin();
        $category = $this->makeCategory();
        $this->makeBoard($category, ['slug' => 'tagged-room']);
        $quiet = $this->makeBoard($category, ['slug' => 'quiet-room']);
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [(int) $quiet['id']]);
        $repo = new TagRepository($this->db);
        $alpha = $repo->create('alpha', 'Alpha', null, (int) $admin['id']);
        $this->actingAs($admin);
        $open = static fn (Response $page): bool => str_contains($page->body(), '<details class="compose-details-section" data-compose-details open>');
        self::assertTrue($open($this->fixedBoardComposer('tagged-room')));
        self::assertFalse($open($this->fixedBoardComposer('quiet-room')));
        self::assertFalse($open($this->fixedBoardComposer('quiet-room', ['tag' => 'alpha'])));
        self::assertTrue($open($this->get('/compose', ['board' => 'quiet-room'])));
        $repo->update($alpha, 'alpha', 'Alpha', null, false);
        self::assertFalse($open($this->fixedBoardComposer('tagged-room')));
    }
```

- [ ] **Step 2: Run it.** Expected: FAIL. Today a fixed board opens only for a prefill or a selection, and a `tag` prefill opens a board that cannot take tags.
- [ ] **Step 3: Implement**
  - In `compose.php`, compute whether the board takes tags as `!$draft_board_missing && !empty($composeSelectedBoard['can_tag'])`, and build `$composeDetailsOpen` from the rules in Interfaces.
  - In `wireWritingLayout()`, the phone condition also opens on `.field-error`: `details.querySelector('[aria-invalid="true"], .field-error')`.
  - In `writing.css`'s desktop block, the rule that hides the destination and the summary icon applies only to an open section: `.writing-form .compose-details-section[open] :is(.compose-details-dest, .compose-details-summary .icon) { display: none; }` (decision 7).
  - In `tag-first.spec.ts`, replace both `getByText('Topic details', { exact: true }).click()` calls with `await openTopicDetails(unavailable)` and `await openTopicDetails(form)`, imported from `./composer-discussion-helpers`.
- [ ] **Step 4: Add the browser checks** to the new spec:
  - Without JavaScript at 1440 × 900, on `/compose?board=${data.boards.quiet.slug}&origin=board`: the section is closed, and `.compose-details-dest` and the summary's `.icon` are visible. Capture `details-closed-1440`.
  - With JavaScript at 390 × 844, sign in and open `/compose?board=${data.boards.open.slug}`. Check six of the native boxes with `form.evaluate()`, because Task 7's picker stops at five. Fill the title and `form.getByRole('textbox', { name: 'Topic body' })`, which works in both composer modes, and select **Create topic**. The 422 page loads with `[data-compose-details]` open and `#err-tag_ids` visible.
  - `composer-phase3-journeys.spec.ts` "the dedicated topic writer keeps one publish action…" still sees the section open at 1280 px and closed at 390 px.
- [ ] **Step 5: Run** the PHP file, then the new spec, `tag-first.spec.ts` and `composer-phase3-journeys.spec.ts` in Chromium only, after the builds. Expected: PASS, apart from failures already in the baseline. The board-topic test now passes on the desktop project too.
- [ ] **Step 6: Commit**

```bash
git add templates/compose.php resources/forum/writing.css public/assets config/assets.json tests/Integration/Core/AppTopicComposerTagsTest.php \
  tests/browser/tag-first.spec.ts tests/browser/composer-taxonomy-release-b.spec.ts
git commit -m "Open Topic details for boards that take tags and for tag errors"
```

---

## Task 7: The enhanced tag picker

**Files:**
- Modify: `public/assets/composer.js` (`enhanceComposerTags()`)
- Modify: `resources/forum/theme.css` (beside the composer tag rules)
- Modify: `tests/browser/composer-taxonomy-release-b.spec.ts`

**Interfaces:**
- Consumes: the Task 5 markup.
- Produces these enhanced controls, inserted before `[data-tag-checkboxes]` (which is then hidden, as today) in this order:
  1. `div.composer-tag-quickpicks[role=group][aria-label="Primary tags"]`, only when Primary choices exist. It holds the first eight Primary choices in document order, each as `button.composer-tag-quickpick[type=button][aria-pressed]` with the choice's `data-tag-kind` and `data-tag-tone`, a `.primary-tag-dot` and the tag name.
  2. `div.composer-tag-chips`, holding a `button.chip[aria-label="Remove {Name}"]` for every checked, enabled box, as today. A Primary chip also gets the dot and the kind and tone attributes.
  3. `p.composer-tag-limit[role=status][aria-live=polite]`.
  4. `div.composer-tag-search`, wrapping the existing combobox `input`, the listbox (now `tabindex="-1"`) and `p.composer-tag-empty[role=status][hidden]`.
- The combobox keeps its attributes, its option ID scheme `topic-tag-options-{n}-{i}` and its keyboard handling, and still has no `name`, so it never submits.
- Every control is inserted beside `[data-tag-checkboxes]`. It therefore stays inside `<fieldset class="compose-draft-gate">`, and PR #107's cross-board draft gate (`disabled` plus `form.inert = true`) blocks it as it blocks the checkboxes.

- [ ] **Step 1: Write the failing browser tests.** Import `AxeBuilder` from `@axe-core/playwright`, as `tag-first.spec.ts` does.

```ts
test.describe('enhanced picker', () => {
  async function picker(page: Page, member = data.members.default) {
    await signInAs(page, member);
    await page.goto(`/compose?board=${data.boards.open.slug}`);
    const form = page.locator('#compose-topic-form');
    await openTopicDetails(form);
    return {
      form,
      picks: form.locator('.composer-tag-quickpicks'),
      limit: form.locator('.composer-tag-limit'),
      search: form.getByRole('combobox', { name: 'Search tags' }),
    };
  }
  const name = (i: number) => data.facets[i].name;

  test('quick-picks, chips and the five-tag limit stay in step with the checkboxes', async ({ page }) => {
    const { form, picks, limit, search } = await picker(page);
    const [first, second] = data.primary.map((tag) => picks.getByRole('button', { name: tag.name, exact: true }));
    await expect(limit).toHaveText('Optional · choose up to 5 tags.');
    await expect(form.locator('.composer-tags-hint')).toBeHidden();
    await first.click();
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await expect(form.getByRole('button', { name: 'Remove ' + data.primary[0].name })).toBeVisible();
    await expect(limit).toHaveText('1 of 5 tags selected.');
    for (const i of [0, 1, 2, 3]) {
      await search.fill(name(i));
      await form.getByRole('option', { name: name(i), exact: true }).click();
    }
    await expect(limit).toHaveText('5 of 5 tags selected — remove a tag to choose another.');
    await expect(second).toBeDisabled();
    await expect(first).toBeEnabled();
    await search.fill(name(4));
    await expect(form.getByRole('option', { name: name(4), exact: true })).toHaveAttribute('aria-disabled', 'true');
    await search.press('ArrowDown');
    await search.press('Enter');
    await expect(form.locator('input[name="tag_ids[]"]:checked')).toHaveCount(5);
    await expect(form.locator('input[name="tag_ids[]"]:disabled')).toHaveCount(0);
    await form.getByRole('button', { name: 'Remove ' + name(0) }).click();
    await expect(limit).toHaveText('4 of 5 tags selected.');
    await expect(second).toBeEnabled();
  });

  test('a rejected six-tag topic keeps six chips and says how many to remove', async ({ page }) => {
    const { form, picks, limit, search } = await picker(page);
    const six = [...data.primary, ...data.facets.slice(0, 3)].map((tag) => `[data-tag-slug="${tag.slug}"] input`).join(', ');
    // The picker stops at five, so check the native boxes directly, as a stale page or another client could.
    await form.locator(six).evaluateAll((boxes) => boxes.forEach((box) => { (box as HTMLInputElement).checked = true; }));
    await form.locator('[name=title]').fill('Six subjects ' + Date.now());
    await form.getByRole('textbox', { name: 'Topic body' }).fill('Keep every subject after the rejection.');
    await form.getByRole('button', { name: 'Create topic', exact: true }).click();
    await expect(form.locator('#err-tag_ids')).toHaveText('Remove one tag to create this topic.');
    await openTopicDetails(form);
    await expect(form.locator('.composer-tag-chips button')).toHaveCount(6);
    await expect(limit).toHaveText('6 of 5 tags selected — remove 1 to create this topic.');
    await expect(picks.getByRole('button', { name: data.primary[0].name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(picks.getByRole('button', { name: data.primary[0].name, exact: true })).toBeEnabled();
    await search.fill(name(4));
    await expect(form.getByRole('option', { name: name(4), exact: true })).toHaveAttribute('aria-disabled', 'true');
  });

  test('aliases match, a miss says so, and Enter never submits', async ({ page }) => {
    const { form, search } = await picker(page);
    await search.fill(data.alias.slug);
    await expect(form.getByRole('option', { name: `${data.facets[1].name} (matches “${data.alias.slug}”)` })).toBeVisible();
    await search.fill('zz-no-such-subject');
    await expect(form.locator('.composer-tag-empty')).toHaveText('No existing tag matches “zz-no-such-subject”. Tags are curated by staff — pick a broad subject above or continue without another tag.');
    await expect(form.getByRole('listbox')).toBeHidden();
    await search.press('Enter');
    await expect(page).toHaveURL(/\/compose\?/);
  });

  test('the list stays open while focus is inside it and closes outside', async ({ page }) => {
    const { form, search } = await picker(page);
    await search.fill('a');
    const list = form.getByRole('listbox');
    await expect(list).toBeVisible();
    await list.focus();
    await expect(list).toBeVisible();
    await list.press('Escape');
    await expect(list).toBeHidden();
    await search.fill('a');
    await expect(list).toBeVisible();
    // On phones the open Topic details panel covers the title, so click inside the panel, outside the picker.
    await form.locator('.composer-tags > legend').click();
    await expect(list).toBeHidden();
  });

  test('a resumed draft redraws the quick-picks and chips', async ({ page }) => {
    const { form, picks } = await picker(page);
    await picks.getByRole('button', { name: data.primary[1].name, exact: true }).click();
    await form.locator('[name=title]').fill('Resume the picker ' + Date.now());
    const id = await form.locator(`[data-tag-slug="${data.primary[1].slug}"] input`).inputValue();
    await expect.poll(async () => (await (await page.request.get('/api/drafts/~2Fthreads')).json()).draft?.metadata?.state?.fields?.tag_ids?.map(String)).toEqual([id]);
    await page.goto('/drafts');
    await page.getByRole('link', { name: 'Resume', exact: true }).first().click();
    await openTopicDetails(form);
    await expect(picks.getByRole('button', { name: data.primary[1].name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(form.getByRole('button', { name: 'Remove ' + data.primary[1].name })).toBeVisible();
  });

  test('the picker passes axe in dark mode with Large text', async ({ page }) => {
    await picker(page, data.members.large);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa']).analyze();
    expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
    await capture(page, 'picker-dark-large');
  });
});
```

Discard the member's server and local drafts before each test, as `tag-first.spec.ts`'s `resetDraft()` does.

- [ ] **Step 2: Run them** in Chromium. Expected: FAIL; no quick-picks or count line exist yet.
- [ ] **Step 3: Implement `enhanceComposerTags()`**
  - **State.** The count is the number of checked boxes that are not disabled, the same set `selectedTags()` reads. One `render()` redraws:
    - the quick-picks: `aria-pressed` follows the box, and `disabled` when the board cannot take tags or when the box is unchecked and the count is at least 5. Create the quick-pick buttons once and update them in place. Rebuilding them would drop keyboard focus to `document.body` each time Space or Enter toggles one;
    - the chips;
    - the count line, with the copy in Global Constraints for 0, 1–4, 5 and more than 5;
    - the open list.
  - **Changes.** A quick-pick toggles its box through the existing `change()`. `render()` runs on native `change`, on board `change` and `input`, and on `rb:draft-fields-restored`, as `draw()` does today.
  - **Matching.** Lower-case the query and match it as a substring of each choice's `data-tag-name`, `data-tag-slug`, `<small>` description and aliases. Split `data-tag-aliases` on whitespace and drop empty entries, and look for an alias match only when the query is not empty. Keep document order, which is already Primary first. When only an alias matches, append ` (matches “{alias}”)` with the first matching alias. An option otherwise keeps today's text, so its accessible name stays the label text. A Primary option starts with `<span class="primary-tag-dot" aria-hidden="true">` and carries the choice's `data-tag-kind` and `data-tag-tone`.
  - **Limit.** When the count is at least 5, every listed option gets `aria-disabled="true"`, and `choose()` ignores it.
  - **No match.** When the query is not empty and nothing matches, hide the listbox, set `aria-expanded="false"`, and show `.composer-tag-empty` with the copy. Enter stays `preventDefault()`.
  - **Dismissal.** Replace the `blur` listener with a `focusout` listener on `.composer-tag-search` that closes the list when `event.relatedTarget` is outside the wrapper, and a `pointerdown` listener on `document` that closes it when the target is outside the wrapper. Move the Escape handling from the input to the wrapper, so Escape still closes the list while the listbox holds focus. Closing, by any of these routes or by `boardChanged()` on a board that cannot take tags, also hides `.composer-tag-empty`.
  - **Choosing.** Keep `choose()`'s order: clear the query, change the box, focus the input, then redraw with the list closed. Focusing the input reopens the list, so the redraw must come last.
  - **Listeners.** Register every new listener with `listenWithCleanup(form, target, type, listener)`, as the rest of `composer.js` does, so a torn-down composer leaves none behind on `document`.
  - **Hint.** Set `hidden` on `.composer-tags-hint` (decision 6).
- [ ] **Step 4: Implement the styles.** These go in `theme.css`, beside the composer tag rules, after searching both tiers for each selector:
  - `.composer-tag-quickpicks`: a wrapping flex row with `gap: var(--space-1)`.
  - `.composer-tag-quickpick`: an `inline-flex` pill with `align-items: center`, `gap: var(--space-2)`, at least 44 × 44 px, with `--radius-pill`, `padding-inline: var(--space-3)`, a 1 px `var(--tag-border)` border, `--text-strong` text on a transparent background and a pointer cursor.
  - `.composer-tag-quickpick[aria-pressed="true"]`: `--tag-fill` background, `--tag-ink` text, a 2 px border and semibold weight. Pressed is never shown by colour alone.
  - `.composer-tag-chips .chip[data-tag-kind="primary"]`: `--tag-fill` background, `--tag-ink` text and a `--tag-border` border (spec B2.3), so a Primary chip carries its tone rather than the base chip's `--brand-subtle`. Chips are also at least 44 px wide, so a short tag name still makes a 44 × 44 target.
  - `.composer-tag-quickpick:disabled`: `--text-muted` and `cursor: not-allowed`.
  - `.composer-tag-option[aria-disabled="true"]`: `--text-muted` and `cursor: not-allowed`.
  - `.composer-tag-limit` and `.composer-tag-empty`: no margin, at `max(var(--text-floor), .82rem)` in `--text-muted`. Add `.composer-tag-empty[hidden] { display: none; }`.
  - Dots inside quick-picks, options and chips: `flex: none`.
  - Forced colours: a pressed quick-pick has a `Highlight` border, and a disabled one uses `GrayText`.
- [ ] **Step 5: Run** the new spec, `tag-first.spec.ts`, `composer-phase3-drafts.spec.ts` and `draft-recovery.spec.ts` in Chromium only, after the builds. Expected: PASS, apart from failures already in the baseline. `tag-first.spec.ts`'s six-chip recovery, keyboard selection with Large text and draft tests, and `composer-phase3-drafts.spec.ts`'s cross-board draft gate, pin the PR #107–#109 behaviour.
- [ ] **Step 6: Commit**

```bash
git add resources/forum/theme.css public/assets config/assets.json tests/browser/composer-taxonomy-release-b.spec.ts
git commit -m "Add Primary quick-picks, a live five-tag count and truthful tag search"
```

---

## Task 8: A topic outside the reader's filter says where it went

**Files:**
- Modify: `src/Controller/PostController.php` (`submitTopic()`, new private `placementNotice()`)
- Create: `tests/Integration/Core/AppTopicPlacementNoticeTest.php`

**Interfaces:**
- Consumes: `Controller::discussionReturn(Request $request): string` (Release A), `TagFilter::resolve()` and `TagRepository::forThread()`.
- Produces: `PostController::placementNotice(Request $request, int $threadId, array $board): ?string`.

- [ ] **Step 1: Write the failing tests**

```php
<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Response;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use Tests\Support\TestCase;

final class AppTopicPlacementNoticeTest extends TestCase
{
    private const NOTICE = 'It does not match your previous tag filter.';

    /** @param list<int> $tagIds */
    private function publish(array $board, array $tagIds, string $return, string $key): Response
    {
        $created = $this->post('/threads', [
            'board_id' => (int) $board['id'], 'title' => 'Placement ' . $key, 'body' => 'Body for ' . $key,
            'tag_ids' => $tagIds, 'return' => $return, 'idempotency_key' => 'placement-' . $key,
        ]);
        $this->assertRedirectContains($created, '/t/');
        return $this->get((string) parse_url((string) $created->getHeader('location'), PHP_URL_PATH));
    }

    public function test_a_topic_outside_its_origin_filter_says_where_it_went(): void
    {
        $admin = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory(), ['name' => 'Open Room']);
        $repo = new TagRepository($this->db);
        $alpha = $repo->create('alpha', 'Alpha', null, (int) $admin['id']);
        $beta = $repo->create('beta', 'Beta', null, (int) $admin['id']);
        $repo->insertAlias($beta, 'old-beta');
        $this->actingAs($admin);
        $this->assertSeeText($this->publish($board, [$alpha], '/discussions?tags=alpha,old-beta', 'miss'), 'Topic published in #Open Room. ' . self::NOTICE);
        $this->assertSeeText($this->publish($board, [], '/tags/alpha?sort=newest', 'path-miss'), self::NOTICE);
        foreach ([
            'both' => [[$alpha, $beta], '/discussions?tags=alpha,old-beta'],
            'path' => [[$alpha], '/tags/alpha'],
            'path-and-query' => [[$alpha, $beta], '/tags/alpha?tags=beta&unread=1'],
            'unfiltered' => [[], '/discussions?sort=newest'],
            'board' => [[], '/c/' . $board['slug']],
            'unknown' => [[$alpha], '/discussions?tags=alpha,nope-1,nope-2,nope-3,nope-4,nope-5'],
        ] as $key => [$ids, $return]) {
            $this->assertDontSeeText($this->publish($board, $ids, $return, $key), self::NOTICE);
        }
        (new SettingRepository($this->db))->set('features', ['tags' => false]);
        $this->assertDontSeeText($this->publish($board, [], '/discussions?tag=alpha', 'flag-off'), self::NOTICE);
    }

    public function test_a_crafted_return_never_breaks_a_published_topic(): void
    {
        $admin = $this->makeAdmin();
        $board = $this->makeBoard($this->makeCategory());
        $repo = new TagRepository($this->db);
        foreach (range(1, 6) as $n) {
            $repo->create("crafted-$n", "Crafted $n", null, (int) $admin['id']);
        }
        $this->actingAs($admin);
        $page = $this->publish($board, [], '/discussions?tags=crafted-1,crafted-2,crafted-3,crafted-4,crafted-5,crafted-6', 'crafted');
        $this->assertStatus(200, $page);
        $this->assertSeeText($page, 'Placement crafted');
        $this->assertDontSeeText($page, self::NOTICE);
        // parse_str() turns tags[]= into an array; TagFilter::resolve() takes strings.
        foreach (['array-tags' => '/discussions?tags[]=crafted-1', 'array-tag' => '/tags/crafted-1?tag[]=crafted-2'] as $key => $return) {
            $this->assertSeeText($this->publish($board, [], $return, $key), 'Placement ' . $key);
        }
    }

    public function test_an_untagged_board_and_a_replayed_submission_get_the_same_notice(): void
    {
        $admin = $this->makeAdmin();
        $quiet = $this->makeBoard($this->makeCategory(), ['name' => 'Quiet Room']);
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [(int) $quiet['id']]);
        $alpha = (new TagRepository($this->db))->create('alpha', 'Alpha', null, (int) $admin['id']);
        $this->actingAs($admin);
        for ($attempt = 0; $attempt < 2; $attempt++) {
            $this->assertSeeText($this->publish($quiet, [$alpha], '/tags/alpha', 'quiet'), 'Topic published in #Quiet Room. ' . self::NOTICE);
        }
        self::assertSame(1, (int) $this->db->fetchValue('SELECT COUNT(*) FROM threads WHERE title = ?', ['Placement quiet']));
    }
}
```

- [ ] **Step 2: Run** the file. Expected: FAIL; no notice exists.
- [ ] **Step 3: Implement**
  - `placementNotice()` returns `null` when the `tags` flag is off, or when `discussionReturn($request)` is empty.
  - Otherwise it parses that URL with `parse_url()` and `parse_str()`. The query's `tag` and `tags` count only when they are strings: `parse_str()` turns `tags[]=…` into an array, and passing one to `TagFilter::resolve()` would throw a `TypeError` and a 500. A path matching `~^/tags/([a-z0-9-]+)$~D` adds its slug to the `tags` list, so `/tags/alpha?tag=beta` keeps both. It resolves them with `TagFilter::resolve($repo, $tag, $tags, ignoreMissing: true)` inside `try`, and returns `null` on `HttpException`.
  - It returns `null` when the filter resolves to no tags. The saved tags are `[]` when `empty($board['tags_enabled'])`, otherwise `array_map('intval', array_column($repo->forThread($threadId), 'id'))`. With emulated prepares the IDs arrive as strings, while `TagFilter::ids()` returns integers, so compare them as integers. When any filter ID is missing from the saved tags, it returns the notice with the board's name.
  - `submitTopic()` calls it inside the `withReadableThread()` callback, after the pending branch, and adds a non-null result with `$this->flash()->add()` before the redirect. A fresh topic and an idempotent replay take the same path.
- [ ] **Step 4: Run** the file, `AppTopicComposerTagsTest.php`, `AppComposeMemberSurfaceTest.php` and `AppReadingOriginTest.php`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add src/Controller/PostController.php tests/Integration/Core/AppTopicPlacementNoticeTest.php
git commit -m "Tell authors when a new topic leaves their tag filter"
```

---

## Task 9: Only authors and board staff edit a topic's tags

**Files:**
- Modify: `src/Service/TagService.php` (constructor, new `canEditThreadTags()` and `updateThreadTags()`)
- Modify: `src/Core/App.php` (the `TagService` binding)
- Modify: `src/Controller/TagController.php` (`updateThread()`)
- Modify: `src/Controller/ThreadController.php` (`renderThread()`: the `$canEditTags` block and its comment)
- Modify: `src/Support/AuditEntryPresenter.php` (`ACTIONS`, `FIELDS`)
- Create: `tests/Support/TagEditActors.php`, `tests/Integration/Core/AppThreadTagGovernanceTest.php`, `tests/Integration/Service/TagEditAuthorityParityTest.php`
- Modify: `tests/Integration/Core/AppThreadTagDisplayTest.php`, `tests/Unit/Support/AuditEntryPresenterTest.php`

**Interfaces:**
- Produces: `TagService::__construct(Database $db, TagRepository $tags, ModerationLogRepository $log, WriteGate $writeGate, ThreadRepository $threads, BoardRepository $boards, BoardMemberRepository $members, BoardPolicy $policy, ThreadReadService $reads, BoardAuthority $authority, AuthorityGate $gate)`. No test constructs it except the parity test below.
- Produces: `TagService::canEditThreadTags(User $actor, array $thread, bool $isMember): bool`, reading a `findWithBoard()` row (decision 2).
  - It returns `false` before either arm runs when `board_tags_enabled` is not 1, when `board_is_archived` is 1, or when `$this->writeGate->canWrite($actor)` fails.
  - **Arm A**, only when `$actor->owns((int) $thread['user_id'])`: `$this->gate->allows(fn () => $this->policy->canPost(['visibility' => …, 'post_min_role' => …, 'is_archived' => …], $actor, $isMember), $actor, Cap::THREAD_TAG, ['board_id' => $boardId], 'TagService::canEditThreadTags')`.
  - **Arm B**, when Arm A did not allow: `$this->authority->canModerate($actor, $boardId, Cap::THREAD_MANAGE_WORKFLOW)`, with no `owner_id`.
- Produces: `TagService::updateThreadTags(User $user, int $threadId, array $requestedIds): void`. `$requestedIds` is the output of `ComposerDraft::tagIds()`.
- Produces: the audit row `['actor_id' => $user->id(), 'action' => 'update_thread_tags', 'target_type' => 'thread', 'target_id' => $threadId, 'before' => ['tag_ids' => list<int>], 'after' => ['tag_ids' => list<int>]]`.

- [ ] **Step 1: Write the shared actors**

```php
<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Repository\BoardModeratorRepository;

/** The seven actors of spec B3.1. Each case: actor row, topic, whether the actor may edit its tags. */
trait TagEditActors
{
    /**
     * @param array<string,mixed> $admin
     * @return array<string,array{0:array<string,mixed>,1:array{thread_id:int,slug:string},2:bool}>
     */
    private function tagEditCases(array $admin): array
    {
        $category = $this->makeCategory();
        $open = $this->makeBoard($category);
        $raised = $this->makeBoard($category);
        $author = $this->makeUser(['username' => 'tag_author']);
        $deputy = $this->makeUser(['username' => 'tag_deputy']);
        $suspended = $this->makeUser(['username' => 'tag_suspended']);
        $openTopic = $this->makeThread($open, $author);
        $raisedTopic = $this->makeThread($raised, $author);
        $suspendedTopic = $this->makeThread($open, $suspended);
        // Raise the floor after the author posted: the author keeps a topic they can no longer post beside.
        $this->db->run("UPDATE boards SET post_min_role = 'moderator' WHERE id = ?", [(int) $raised['id']]);
        (new BoardModeratorRepository($this->db))->assign((int) $raised['id'], (int) $deputy['id']);
        $this->db->run("UPDATE users SET status = 'suspended', suspended_until = NULL WHERE id = ?", [(int) $suspended['id']]);
        return [
            'author' => [$author, $openTopic, true],
            'author below the posting floor' => [$author, $raisedTopic, false],
            'assigned deputy below the floor' => [$deputy, $raisedTopic, true],
            'unassigned global moderator' => [$this->makeUser(['username' => 'tag_global_mod', 'role' => 'moderator']), $openTopic, false],
            'member who can post' => [$this->makeUser(['username' => 'tag_member']), $openTopic, false],
            'administrator' => [$admin, $openTopic, true],
            'suspended author' => [$suspended, $suspendedTopic, false],
        ];
    }
}
```

- [ ] **Step 2: Write the failing tests**

```php
<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\App;
use App\Core\Config;
use App\Core\Response;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use Tests\Support\TagEditActors;
use Tests\Support\TestCase;

final class AppThreadTagGovernanceTest extends TestCase
{
    use TagEditActors;

    /** Rebuild the kernel with this capability mode, whatever CAPABILITIES_MODE says in .env. */
    private function decideWith(string $mode): void
    {
        $items = $this->config->all();
        $items['capabilities']['mode'] = $mode;
        $this->app = new App(new Config($items), $this->db, $this->rateLimiter);
    }

    /** @var array<string,mixed> */
    private array $admin;
    private int $tagId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = $this->makeAdmin();
        $this->tagId = (new TagRepository($this->db))->create('governed', 'Governed', null, (int) $this->admin['id']);
    }

    /** @param array{thread_id:int,slug:string} $topic */
    private function topicUrl(array $topic): string
    {
        return '/t/' . (int) $topic['thread_id'] . '-' . $topic['slug'];
    }

    /** @param array{thread_id:int,slug:string} $topic @param list<int|string> $ids @param array<string,string> $extra */
    private function saveTags(array $topic, array $ids, array $extra = []): Response
    {
        return $this->post('/t/' . (int) $topic['thread_id'] . '/tags', ['tag_ids' => $ids] + $extra);
    }

    public function test_authors_and_board_staff_edit_tags_alike_in_legacy_and_enforced_modes(): void
    {
        $cases = $this->tagEditCases($this->admin);
        // In shadow mode the legacy checks decide; in enforce mode the resolver does.
        foreach (['shadow', 'enforce'] as $mode) {
            $this->decideWith($mode);
            foreach ($cases as $name => [$actor, $topic, $allowed]) {
                $this->actingAs($actor);
                $page = $this->get($this->topicUrl($topic));
                $this->assertStatus(200, $page);
                self::assertSame($allowed, str_contains($page->body(), 'Edit tags'), "$name ($mode)");
                self::assertSame($allowed ? 303 : 403, $this->saveTags($topic, [$this->tagId])->status(), "$name ($mode)");
            }
        }
    }

    public function test_a_topic_the_actor_cannot_read_answers_404_before_any_403(): void
    {
        $private = $this->makeBoard($this->makeCategory(), ['visibility' => 'private']);
        $topic = $this->makeThread($private, $this->admin);
        $outsider = $this->makeUser();
        $this->actingAs($outsider);
        foreach (['tags_enabled = 0', 'tags_enabled = 1, is_archived = 1'] as $state) {
            $this->db->run("UPDATE boards SET $state WHERE id = ?", [(int) $private['id']]);
            $this->assertStatus(404, $this->saveTags($topic, []));
        }
        $this->db->run("UPDATE users SET status = 'suspended', suspended_until = NULL WHERE id = ?", [(int) $outsider['id']]);
        $this->assertStatus(404, $this->saveTags($topic, []));
        $this->actingAs($this->admin);
        $this->assertStatus(403, $this->saveTags($topic, []));
        $this->assertStatus(404, $this->post('/t/999999/tags', ['tag_ids' => []]));
        (new SettingRepository($this->db))->set('features', ['tags' => false]);
        $this->assertStatus(404, $this->saveTags($topic, []));
    }

    public function test_untagged_or_archived_boards_refuse_even_administrators(): void
    {
        $board = $this->makeBoard($this->makeCategory());
        $topic = $this->makeThread($board, $this->admin);
        $this->actingAs($this->admin);
        foreach (['tags_enabled = 0' => 'tags_enabled = 1', 'is_archived = 1' => 'is_archived = 0'] as $set => $reset) {
            $this->db->run("UPDATE boards SET $set WHERE id = ?", [(int) $board['id']]);
            $this->assertStatus(403, $this->saveTags($topic, [$this->tagId]));
            $this->assertDontSeeText($this->get($this->topicUrl($topic)), 'Edit tags');
            $this->db->run("UPDATE boards SET $reset WHERE id = ?", [(int) $board['id']]);
        }
        self::assertSame([], (new TagRepository($this->db))->forThread((int) $topic['thread_id']));
    }

    public function test_staff_changes_to_someone_elses_tags_are_audited_once_per_change(): void
    {
        $author = $this->makeUser();
        $topic = $this->makeThread($this->makeBoard($this->makeCategory()), $author);
        $second = (new TagRepository($this->db))->create('second', 'Second', null, (int) $this->admin['id']);
        $audits = fn (): array => $this->db->fetchAll(
            "SELECT actor_id, target_type, target_id, before_json, after_json FROM moderation_log WHERE action = 'update_thread_tags' ORDER BY id",
        );
        $this->actingAs($author);
        $this->assertRedirect($this->saveTags($topic, [$this->tagId]));
        self::assertSame([], $audits());

        $this->actingAs($this->admin);
        $this->assertRedirect($this->saveTags($topic, [$second, $this->tagId, (string) $second, 'bad']));
        $this->assertRedirect($this->saveTags($topic, [$this->tagId, $second]));
        $rows = $audits();
        self::assertCount(1, $rows);
        self::assertSame([(int) $this->admin['id'], 'thread', (int) $topic['thread_id']], [(int) $rows[0]['actor_id'], $rows[0]['target_type'], (int) $rows[0]['target_id']]);
        self::assertSame(['tag_ids' => [$this->tagId]], json_decode($rows[0]['before_json'], true));
        self::assertSame(['tag_ids' => [$this->tagId, $second]], json_decode($rows[0]['after_json'], true));
    }
}
```

The parity test builds the service by hand around a shadow-mode gate, as `tests/Integration/Security/AuthorityGateTest.php` does, and fails on any mismatch event:

```php
<?php

declare(strict_types=1);

namespace Tests\Integration\Service;

use App\Core\Config;
use App\Core\Telemetry;
use App\Repository\BoardMemberRepository;
use App\Repository\BoardModeratorRepository;
use App\Repository\BoardRepository;
use App\Repository\ModerationLogRepository;
use App\Repository\TagRepository;
use App\Security\AuthorityGate;
use App\Security\BoardAuthority;
use App\Security\BoardPolicy;
use App\Security\WriteGate;
use App\Service\ResolverShadow;
use App\Service\TagService;
use App\Service\ThreadReadService;
use Tests\Support\TagEditActors;
use Tests\Support\TestCase;

final class TagEditAuthorityParityTest extends TestCase
{
    use TagEditActors;

    /** @var list<string> */
    private array $lines = [];

    public function test_both_arms_agree_with_the_resolver_for_every_actor(): void
    {
        $telemetry = new Telemetry(new Config(['telemetry' => ['enabled' => true]]), function (string $line): void {
            $this->lines[] = $line;
        });
        $gate = new AuthorityGate($this->capabilityResolver(), new ResolverShadow($this->capabilityResolver(), $telemetry), $telemetry, AuthorityGate::MODE_SHADOW);
        $authority = new BoardAuthority(new WriteGate(), new BoardModeratorRepository($this->db), new BoardRepository($this->db), $gate);
        $members = new BoardMemberRepository($this->db);
        $service = new TagService(
            $this->db, new TagRepository($this->db), new ModerationLogRepository($this->db), new WriteGate(),
            $this->threads(), $this->boards(), $members, new BoardPolicy(),
            new ThreadReadService($this->threads(), new BoardPolicy(), $members, $authority), $authority, $gate,
        );
        foreach ($this->tagEditCases($this->makeAdmin()) as $name => [$actor, $topic, $allowed]) {
            $thread = $this->threads()->findWithBoard((int) $topic['thread_id']);
            $user = $this->users()->findEntity((int) $actor['id']);
            self::assertSame($allowed, $service->canEditThreadTags($user, $thread, $members->isMember((int) $thread['board_id'], $user->id())), $name);
        }
        self::assertSame([], array_values(array_filter($this->lines, static fn (string $line): bool => str_contains($line, 'resolver.shadow_mismatch'))));
    }
}
```

In `AppThreadTagDisplayTest`, rename `test_staff_without_posting_rights_get_no_phantom_tag_control` to `test_a_board_moderator_below_the_posting_floor_edits_tags_and_is_audited`. With the same setup, the deputy now sees `Edit tags`. A save of `[$tagId]` redirects and writes one `update_thread_tags` row with the deputy as actor. Rewrite the class comment: it describes the two arms, and display and write sharing one method.

In `AuditEntryPresenterTest`, add:

```php
    public function test_topic_tag_edits_name_their_action_and_field(): void
    {
        $entry = $this->entry([
            'action' => 'update_thread_tags', 'target_type' => 'thread', 'target_id' => 9,
            'before_json' => '{"tag_ids":[1]}', 'after_json' => '{"tag_ids":[1,2]}',
        ]);
        self::assertSame('Updated topic tags', $entry['action']);
        self::assertSame([['label' => 'Tag IDs', 'before' => '1', 'after' => '1, 2']], $entry['changes']);
    }
```

- [ ] **Step 3: Run** the four files. Expected: FAIL. Today any member who can post edits any topic's tags, the deputy is refused, `TagService` has no such methods, and nothing is audited.
- [ ] **Step 4: Implement the service.** `updateThreadTags()` runs everything inside one `$this->db->transaction()`, in `PostingService::withReadableThread()`'s order (decision 1):
  1. `$this->threads->findForUpdate($threadId)`, else `NotFoundException`.
  2. `$this->boards->findForUpdate((int) $thread['board_id'])`, else `NotFoundException`.
  3. `$this->gate->invalidate()`, then `$isMember = $this->members->isMember($boardId, $user->id(), true)` and `$this->gate->primeBoard($user, $board, $isMember)`. None of these throws, so a 404 still comes before any 403.
  4. `$this->reads->assertReadableRows($user, $thread, $board, lockAccess: true)`.
  5. From the locked board, in order: `tags_enabled = 1`, else `ForbiddenException('Tags are disabled for this board.')`; `$this->writeGate->assertCanWrite($user)`; `is_archived = 0`, else `ForbiddenException('This board is archived and is read-only.')`.
  6. Call `canEditThreadTags()` with the thread row overlaid by the locked board's `tags_enabled`, `is_archived`, `visibility` and `post_min_role` under the `board_*` keys, and with `$isMember`. When it returns false, throw `ForbiddenException('Only the topic author or a moderator can edit tags on this topic.')`.
  7. `$resolved = $this->tags->enabledPublicIds($requestedIds, forUpdate: true)`. Task 10 adds the five-tag check here.
  8. Read `$before` with `SELECT tag_id FROM thread_tags WHERE thread_id = ? ORDER BY tag_id FOR UPDATE`, casting every ID to `int`. Emulated prepares return strings, and a list of strings never equals the `int` list from `enabledPublicIds()`.
  9. `$this->tags->setForThread($threadId, $resolved, $user->id())`. Inside an open transaction, `Database::transaction()` only runs its callback, so the call joins this transaction.
  10. When `!$user->owns((int) $thread['user_id'])` and `$before !== $resolved`, write the audit row in Interfaces.
- [ ] **Step 5: Implement the wiring**
  - Bind the new constructor in `App::buildContainer()`.
  - `TagController::updateThread()` (decision 1): `requireTags()`, `requireUser()`, `ThreadReadService::loadForUser($user, $threadId)`, then `updateThreadTags($user, $threadId, ComposerDraft::tagIds($request->post('tag_ids', [])))`. Then the existing redirect, with `page` and `readingOrigin()`. Remove its inline gate.
  - In `renderThread()`, set `$canEditTags = $this->container->get(TagService::class)->canEditThreadTags($user, $thread, $isMember)` for a signed-in user. Rewrite the comment above it: display and write share one method with two arms, the author through `Cap::THREAD_TAG` and the board's moderators and administrators through `Cap::THREAD_MANAGE_WORKFLOW`.
  - Add `'update_thread_tags' => 'Updated topic tags'` to `ACTIONS` and `'tag_ids' => 'Tag IDs'` to `FIELDS`.
- [ ] **Step 6: Run** the four files. Then run `tests/Integration/Service/ResolverParityTest.php`, `tests/Unit/Security/CapabilityRulesTest.php`, `tests/Unit/Security/EnforcedCapabilitiesTest.php`, `tests/Integration/Security/AuthorityGateTest.php`, `AppTagFirstJourneyTest.php`, `AppReadingOriginTest.php` and `AppEnforcementCutoverTest.php`. Expected: PASS.
- [ ] **Step 7: Commit**

```bash
git add src/Service/TagService.php src/Core/App.php src/Controller/TagController.php src/Controller/ThreadController.php src/Support/AuditEntryPresenter.php \
  tests/Support/TagEditActors.php tests/Integration/Core/AppThreadTagGovernanceTest.php tests/Integration/Service/TagEditAuthorityParityTest.php \
  tests/Integration/Core/AppThreadTagDisplayTest.php tests/Unit/Support/AuditEntryPresenterTest.php
git commit -m "Limit topic tag edits to the author and the board's moderators"
```

---

## Task 10: The five-tag limit, and a Topic Tools form that survives a rejection

**Files:**
- Modify: `src/Service/TagService.php` (`updateThreadTags()`, step 6)
- Modify: `src/Controller/TagController.php` (`updateThread()`)
- Modify: `src/Controller/ThreadController.php` (`renderThread()`: defaults and `$allTags`)
- Modify: `templates/thread.php` (the `partials/thread_tools` arguments)
- Modify: `templates/partials/thread_tools.php`
- Modify: `resources/forum/theme.css` (the 768 px rule that hides Topic Tools before enhancement)
- Test: `tests/Integration/Core/AppThreadTagGovernanceTest.php`, `tests/browser/composer-taxonomy-release-b.spec.ts`

**Interfaces:**
- Consumes: `TagService::updateThreadTags()` (Task 9) and `TagRepository::allEnabledOrdered()`.
- Produces: `renderThread()` view data `'tags_error' => ''` and `'tags_old' => null`, beside `'move_error'`. `thread.php` passes both to `partials/thread_tools`.
- Produces this Topic Tools markup:
  - `<aside data-topic-tools … data-topic-tools-error>` when there are subscription errors or a tags error.
  - `<details data-topic-tools-section="watch">`, open unless there is a tags error; `<details data-topic-tools-section="tags">`, open when there is one.
  - `<p class="field-hint">Choose up to five tags.</p>`, then, on a tags error, `<p class="field-error" id="err-thread-tags-{id}" role="alert" data-thread-feedback tabindex="-1" autofocus>{error}</p>`. This copies the watch errors in the same drawer: after enhancement `app.js` focuses `[data-thread-feedback]`, so focus lands on the error rather than on the drawer's close button.
  - Each choice: `<label class="checkline" data-tag-kind="{kind}" data-tag-tone="{tone}"><input type="checkbox" name="tag_ids[]" value="{id}"[ checked]>[<span class="primary-tag-dot" aria-hidden="true"></span>]{Name}</label>`, with the dot for Primary tags only. `.checkline` already spaces its items 8 px apart, and the dot is already `flex: none`, so no new rule is needed.
  - Checked state: from `tags_old` when it is an array, otherwise from the topic's tags. `tags_old` comes from `ComposerDraft::tagIds()` as strings, so build the lookup with `array_flip(array_map('intval', $tags_old))`.

- [ ] **Step 1: Write the failing tests** (in `AppThreadTagGovernanceTest`)

```php
    public function test_more_than_five_tags_reopen_the_tags_section_with_every_choice_kept(): void
    {
        $author = $this->makeUser();
        $topic = $this->makeThread($this->makeBoard($this->makeCategory()), $author);
        $repo = new TagRepository($this->db);
        $ids = [$this->tagId];
        foreach (range(1, 5) as $n) {
            $ids[] = $repo->create("extra-$n", "Extra $n", null, (int) $this->admin['id']);
        }
        $repo->setForThread((int) $topic['thread_id'], [$this->tagId], (int) $author['id']);
        $this->actingAs($author);
        $rejected = $this->saveTags($topic, $ids, ['page' => '1', 'return' => '/discussions?tag=governed']);
        $this->assertStatus(422, $rejected);
        $this->assertSeeText($rejected, '<p class="field-error" id="err-thread-tags-' . (int) $topic['thread_id'] . '" role="alert" data-thread-feedback tabindex="-1" autofocus>Remove one tag to save tags.</p>');
        $this->assertSeeText($rejected, '<details data-topic-tools-section="tags" open>');
        $this->assertDontSeeText($rejected, '<details data-topic-tools-section="watch" open>');
        $this->assertSeeText($rejected, ' data-topic-tools-error');
        foreach ($ids as $id) {
            $this->assertSeeText($rejected, 'name="tag_ids[]" value="' . $id . '" checked');
        }
        $this->assertSeeText($rejected, 'name="return" value="/discussions?tag=governed"');
        self::assertSame([$this->tagId], array_map('intval', array_column($repo->forThread((int) $topic['thread_id']), 'id')));
        $ids[] = $repo->create('extra-6', 'Extra 6', null, (int) $this->admin['id']);
        $this->assertSeeText($this->saveTags($topic, $ids), 'Remove 2 tags to save tags.');
        // Five is the limit, not one past it, and clearing every tag is a valid save.
        $this->assertRedirect($this->saveTags($topic, array_slice($ids, 0, 5)));
        self::assertCount(5, $repo->forThread((int) $topic['thread_id']));
        $this->assertRedirect($this->saveTags($topic, []));
        self::assertSame([], $repo->forThread((int) $topic['thread_id']));
        self::assertSame(0, (int) $this->db->fetchValue("SELECT COUNT(*) FROM moderation_log WHERE action = 'update_thread_tags'"));
    }

    public function test_topic_tools_lists_primary_tags_first_with_their_tone(): void
    {
        $author = $this->makeUser();
        $topic = $this->makeThread($this->makeBoard($this->makeCategory()), $author);
        $hardware = (new TagRepository($this->db))->create('hardware', 'Hardware', null, (int) $this->admin['id'], 'primary', 'teal', 1);
        $this->actingAs($author);
        $body = $this->get($this->topicUrl($topic))->body();
        self::assertStringContainsString('<label class="checkline" data-tag-kind="primary" data-tag-tone="teal"><input type="checkbox" name="tag_ids[]" value="' . $hardware . '"><span class="primary-tag-dot" aria-hidden="true"></span>Hardware</label>', $body);
        self::assertLessThan(
            strpos($body, 'name="tag_ids[]" value="' . $this->tagId . '"'),
            strpos($body, 'name="tag_ids[]" value="' . $hardware . '"'),
        );
    }
```

- [ ] **Step 2: Run them.** Expected: FAIL. Six tags are saved today, and the choices carry no kind.
- [ ] **Step 3: Implement**
  - In `updateThreadTags()`, right after `enabledPublicIds()`: when `count($resolved) > 5`, set `$remove` to `'one tag'` or `"{$excess} tags"` and throw `ValidationException(['tag_ids' => "Remove $remove to save tags."], ['tag_ids' => $requestedIds])`, before any `thread_tags` row is read or written.
  - `TagController::updateThread()` catches `ValidationException`, reloads the topic with `ThreadReadService::loadForUser()`, and returns `(new ThreadController($this->container))->renderThread($request, $thread, ['tags_error' => $e->first(), 'tags_old' => $requested, 'render_page' => max(1, $request->int('page', 1))])->withStatus(422)`, as `ModerationController::rerenderThread()` does.
  - In `renderThread()`, fill `$allTags` from `allEnabledOrdered()`, and add the two defaults.
  - Implement the markup in Interfaces. Keep Release A's `page` and `reading_origin` hidden inputs.
  - In `theme.css`, the rule inside `@media (max-width: 768px)` becomes `[data-thread-study]:not([data-thread-enhanced]) .topic-tools:not(:target):not([data-topic-tools-error]) { display: none; }`. Leave the copy in `application/shell-and-features.css` alone: it sits inside `@media (scripting: enabled)` and lasts only until enhancement.
- [ ] **Step 4: Run** `AppThreadTagGovernanceTest.php`, `AppThreadTagDisplayTest.php`, `AppThreadViewStudyTest.php` and `AppReadingOriginTest.php`. Expected: PASS.
- [ ] **Step 5: Add the browser check.** As `composer`, open the `tools` topic at 390 × 844 and at 1280 × 800, with JavaScript off and on.
  - Reach Topic Tools. With JavaScript, use the opener button. Without it at 390 px, use the `[data-topic-tools-fallback]` link. Without it at 1280 px, Topic Tools is already shown inline and the fallback link is hidden, so use `.topic-tools` directly.
  - Open the tags section, check four more tags (six in all) and save.
  - The response is 422. Topic Tools is visible, the tags section is open, `#err-thread-tags-{id}` reads `Remove one tag to save tags.`, and six boxes are checked. With JavaScript, the error has focus.
  - Capture `topic-tools-422-{width}-{js|nojs}`.
- [ ] **Step 6: Run** the browser check, `thread-view-study.spec.ts` and `mobile-board-topic.spec.ts` in Chromium only, after the builds. Expected: PASS, apart from failures already in the baseline.
- [ ] **Step 7: Commit**

```bash
git add src/Service/TagService.php src/Controller/TagController.php src/Controller/ThreadController.php templates/thread.php templates/partials/thread_tools.php \
  resources/forum/theme.css public/assets config/assets.json \
  tests/Integration/Core/AppThreadTagGovernanceTest.php tests/browser/composer-taxonomy-release-b.spec.ts
git commit -m "Keep rejected topic tags on screen in Topic Tools"
```

---

## Task 11: A move that hides a topic's tags says so

**Files:**
- Modify: `src/Service/ModerationService.php` (`moveThread()`)
- Modify: `src/Controller/ModerationController.php` (`move()`)
- Create: `tests/Integration/Core/AppThreadMoveTagNoticeTest.php`

**Interfaces:**
- Produces: every `moveThread()` result has the keys `thread`, `moved`, `tags_hidden` (bool) and `dest_board_name` (string). The same-board early return carries `'tags_hidden' => false, 'dest_board_name' => ''`. The constructor does not change.

- [ ] **Step 1: Write the failing test**

```php
<?php

declare(strict_types=1);

namespace Tests\Integration\Core;

use App\Core\Response;
use App\Repository\SettingRepository;
use App\Repository\TagRepository;
use Tests\Support\TestCase;

final class AppThreadMoveTagNoticeTest extends TestCase
{
    /** @param array{thread_id:int,slug:string} $topic */
    private function move(array $topic, array $to): Response
    {
        $moved = $this->post('/mod/t/' . (int) $topic['thread_id'] . '/move', ['board_id' => (int) $to['id']]);
        $this->assertRedirect($moved);
        return $this->get((string) parse_url((string) $moved->getHeader('location'), PHP_URL_PATH));
    }

    public function test_moving_a_tagged_topic_to_a_board_without_tags_says_its_tags_are_hidden(): void
    {
        $admin = $this->makeAdmin();
        $category = $this->makeCategory();
        $from = $this->makeBoard($category, ['name' => 'Open Room']);
        $quiet = $this->makeBoard($category, ['name' => 'Quiet Room']);
        $other = $this->makeBoard($category, ['name' => 'Other Room']);
        $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [(int) $quiet['id']]);
        $repo = new TagRepository($this->db);
        $visible = $repo->create('visible', 'Visible', null, (int) $admin['id']);
        $retired = $repo->create('retired', 'Retired', null, (int) $admin['id']);
        $tagged = $this->makeThread($from, $admin, 'Tagged topic');
        $plain = $this->makeThread($from, $admin, 'Plain topic');
        $stale = $this->makeThread($from, $admin, 'Stale topic');
        $repo->setForThread((int) $tagged['thread_id'], [$visible], (int) $admin['id']);
        $repo->setForThread((int) $stale['thread_id'], [$retired], (int) $admin['id']);
        $repo->update($retired, 'retired', 'Retired', null, false);
        $this->actingAs($admin);

        $this->assertSeeText($this->move($tagged, $quiet), 'Thread moved. Tags are hidden on #Quiet Room because tagging is disabled there.');
        foreach ([[$tagged, $other], [$plain, $quiet], [$stale, $quiet]] as [$topic, $to]) {
            $page = $this->move($topic, $to);
            $this->assertSeeText($page, 'Thread moved.');
            $this->assertDontSeeText($page, 'Tags are hidden');
        }
        $this->assertSeeText($this->move($plain, $quiet), 'Thread already in that board.');
        (new SettingRepository($this->db))->set('features', ['tags' => false]);
        $page = $this->move($tagged, $quiet);
        $this->assertSeeText($page, 'Thread moved.');
        $this->assertDontSeeText($page, 'Tags are hidden');
    }
}
```

- [ ] **Step 2: Run it.** Expected: FAIL; the flash never mentions tags.
- [ ] **Step 3: Implement**
  - In `moveThread()`, after the counters move and before the log entry: when `(int) $dest['tags_enabled'] === 0`, set `$hasTags` from `SELECT 1 FROM thread_tags tt JOIN tags tg ON tg.id = tt.tag_id AND tg.is_enabled = 1 AND tg.visibility = 'public' WHERE tt.thread_id = ? LIMIT 1` (`fetchValue(…) !== false`). Return `'tags_hidden' => $hasTags, 'dest_board_name' => (string) $dest['name']` with the existing keys.
  - In `move()`, flash `'Thread moved. Tags are hidden on #' . $result['dest_board_name'] . ' because tagging is disabled there.'` only when the `tags` flag is on, `$result['moved']` is true and `$result['tags_hidden']` is true. Otherwise keep today's two messages.
- [ ] **Step 4: Run** this file, `AppModeratorScopeTest.php`, `AppModerationReadGateTest.php`, `AppAdminArchiveTest.php` and `tests/Integration/ThreadIntelligence/ThreadIntelligenceEnqueueIntegrationTest.php`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add src/Service/ModerationService.php src/Controller/ModerationController.php tests/Integration/Core/AppThreadMoveTagNoticeTest.php
git commit -m "Warn moderators when a move hides a topic's tags"
```

---

## Task 12: Focused browser evidence

The two-engine baseline matrix is not a release hold. Owner instruction, 2026-12-11: it is slow and it does not help. Qualify with one Chromium run of the new spec. ADR 0051 already says a broad browser matrix is optional regression coverage, never an automatic merge hold.

**Files:**
- Modify: `tests/browser/composer-taxonomy-release-b.spec.ts`
- Create: `docs/evidence/composer-taxonomy-release-b/README.md`, plus the captures and measurements the spec writes

- [ ] **Step 1: Measure contrast.** Add a test that copies the Release A spec's composite-background `contrast()` measurement (decision 9), with these checks:

| Name | Selector | Kind | Minimum |
| --- | --- | --- | --- |
| board hint | `.compose-board-helper` | text | 4.5 |
| quick-pick | `.composer-tag-quickpick[aria-pressed="false"]` | text | 4.5 |
| pressed quick-pick | `.composer-tag-quickpick[aria-pressed="true"]` | text | 4.5 |
| Primary dot | `.composer-tag-quickpick .primary-tag-dot` | mark | 3 |
| chip | `.composer-tag-chips .chip` | text | 4.5 |
| count line | `.composer-tag-limit` | text | 4.5 |
| no-match line | `.composer-tag-empty` | text | 4.5 |
| More tags | `.composer-tags-secondary > summary` | text | 4.5 |
| Topic Tools error | `.topic-tools .field-error` | text | 4.5 |

   Follow the Release A spec's `measureAppearance()`: sign in as `composer` in every appearance, and get explicit dark by setting `data-theme="dark"` on `<html>`, not by signing in as `composer_large`, who cannot edit the `tools` topic's tags. Then, in each appearance:
   - On `/compose?board=${data.boards.open.slug}`, open **Topic details** and measure before pressing anything, so the unpressed quick-picks and their dots exist. Press all three Primary quick-picks, one per fixture tone, and measure the pressed ones and the chips. Then type an unmatched query and measure the no-match line.
   - In a context with JavaScript off, measure **More tags**. With JavaScript on, it sits inside the hidden `[data-tag-checkboxes]`.
   - On the `tools` topic, save six tags in Topic Tools and measure the error on the 422 page.

   Measure in light, explicit dark, system dark (a `colorScheme: 'dark'` context), and with an active package and operator branding, as the Release A spec does. Every pair meets its minimum, and every name in the table is measured in every appearance. Write all pairs to `docs/evidence/composer-taxonomy-release-b/contrast-${ENGINE}.json`, as Release A does. Only when `ENGINE === 'chromium'`, because Playwright emulates forced colours only there: with `forcedColors: 'active'`, a pressed quick-pick keeps a visible border and every Primary dot stays visible.
- [ ] **Step 2: Run the focused spec once.** Run `composer-taxonomy-release-b.spec.ts` in Chromium only, desktop and mobile projects, from a fresh `prepare.sh`. That run is the browser evidence. Do not run WebKit. Do not rerun the Task 1 baseline list, or the specs from Tasks 3–7 and 10, as a release condition. A failure in the focused spec blocks the release. A failure already known from an earlier run does not, and it is not a reason to expand the run.
- [ ] **Step 3: Write the evidence.** `README.md` records:
  - the commit and the Chromium run;
  - the focused spec's pass count. Do not record a two-engine baseline comparison as a release condition. Note that the `tag-first` board-topic test passed on desktop when it was run during implementation;
  - the captures by task: `board-hint`, `tags-native-{320,390}`, `details-closed-1440`, `picker-dark-large`, `topic-tools-422-*`;
  - the contrast tables;
  - the outstanding device observations, in ADR 0068's ledger format: the iOS Safari and Android Chrome virtual keyboard over the picker and the phone `#Board ▾` disclosure, and NVDA and VoiceOver reading the count line, the no-match line and the pressed quick-picks.
- [ ] **Step 4: Commit**

```bash
git add tests/browser/composer-taxonomy-release-b.spec.ts docs/evidence/composer-taxonomy-release-b
git commit -m "Record Release B browser evidence"
```

---

## Task 13: Decisions, documentation and release qualification

**Files:**
- Create: `docs/adr/0070-composer-taxonomy-and-tag-governance.md`
- Modify: `COMPOSER.md`, `ADMIN.md`, `USER.md`, `docs/runbooks/phase4-tags-feeds-reputation.md`, `CHANGELOG.md`
- Modify: `docs/evidence/composer-taxonomy-release-b/README.md` (the receipt)

- [ ] **Step 1: Write ADR 0070.** Record:
  - The spec's three Release B decisions: Topic details follows the writing views, the board hint names visibility and who can post, and the mobile browse sheet is deferred.
  - This plan's decisions 1–9.
  - The behaviour changes: a board's assigned moderators, including plain-user deputies, and administrators can now edit any topic's tags, and their edits are audited. Members can no longer edit tags on other members' topics.
  - The deferred items: the browse sheet (Part III item 7), and folding the two release specs' helpers onto one module.
  - Link the spec, this plan and the evidence.
- [ ] **Step 2: Update the documentation**
  - `COMPOSER.md`:
    - In §2's New Thread column, describe the four-tier default board, the board hint, the Primary quick-picks, the live five-tag count, alias matching, the no-match line and the placement notice.
    - Next to "A new topic on mobile opens a dedicated page…", say when the destination disclosure opens on load (decision 1).
    - Add a row to the version table, and bump the **Status** version and **Last updated** date in the header to match it.
  - `ADMIN.md`: beside the **Public home** bullet, add **Default topic board**: its options, its private-board fallback, and its `update_setting` audit with reason `default_compose_board_id`. Where tags are described, say who can edit a topic's tags, and that staff edits log `update_thread_tags`.
  - `USER.md`: who can edit a topic's tags, the composer's tag picker and its five-tag limit, and the notice after publishing outside a filter.
  - `docs/runbooks/phase4-tags-feeds-reputation.md`:
    - The sentence "The five-tag limit applies when creating a topic." becomes: the limit applies when creating a topic and when editing a topic's tags.
    - Add "Choose the default topic board" after "Choose the public home", with how to verify it in a fresh window and how to switch back to Automatic.
    - In Verification, add the tag-edit authority check and the `update_thread_tags` audit.
  - `CHANGELOG.md`: add one bullet under the existing `## [Unreleased]` heading. Do not add a second heading.
  - `docs/superpowers/README.md`: in this plan's row, link ADR 0070 and the evidence README in the last column, as the Release 4 rows do.
- [ ] **Step 3: Qualify the final candidate.** Run these in order:
  1. Repeat Task 1's live asset check, with GET requests only.
  2. `composer build:forum && composer check:forum`, then `npm run build && npm run check:assets && npm run test:assets`. `git status --short` must show no generated-asset drift.
  3. `vendor/bin/phpunit tests/Integration/` and then `vendor/bin/phpunit tests/Unit/`, against `retroboards_test_r3`. Both exit 0. Record the totals in the receipt.
  4. Confirm the focused Chromium spec in Task 12 ran after the last composer UI or asset change. If those inputs changed, rerun that spec only. Do not start a second engine or the baseline list.
- [ ] **Step 4: Review the branch.** Read `git diff <base>...HEAD` file by file, where `<base>` is Task 1's recorded base, and confirm that it contains no unrelated change. Then request a whole-branch review with superpowers:requesting-code-review, and resolve its findings.
- [ ] **Step 5: Commit**

```bash
git add docs/adr/0070-composer-taxonomy-and-tag-governance.md COMPOSER.md ADMIN.md USER.md docs/runbooks/phase4-tags-feeds-reputation.md CHANGELOG.md \
  docs/evidence/composer-taxonomy-release-b/README.md docs/superpowers/README.md
git commit -m "Document Release B composer taxonomy and tag governance"
```

- [ ] **Step 6: Stop for publication approval.** Merging to `main` publishes the release automatically through Workers Builds and the Cloud Run trigger. If Release B was stacked on an unmerged Release A, Release A must merge first, and Release B is rebased onto `origin/main` and requalified. Ask the owner to approve the merge, and do nothing further without that approval.
