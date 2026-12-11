# Subject discovery Release A implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship Release A (Discovery & Catch-Up Parity) with zero migrations and zero new settings. Discussions becomes a primary route, and `/discussions` and `/tags/{slug}` gain an unread lens and unread row cues. The `return` destination survives every topic write, and an empty filtered view offers a way forward.

**Architecture:** Server-rendered templates remain the source of every control. `app.js` adds only `j`/`k` stepping and focus for a returning row. One SQL predicate, `ThreadUserRepository::unreadStatePredicateSql()`, now serves the board count, the Inbox flags and the new discussion lens, so a row's dot and the Unread filter always agree. `Controller::readingOrigin()` carries `return` and `from_board`/`board_page` through GET and POST. `resources/forum/application/*.css` builds the `application` cascade layer. `tokens.css`, `theme.css`, `discovery.css` and `writing.css` build the unlayered `forum-theme.css`, which beats that layer whatever the specificity. `composer build:forum` and then `npm run build` regenerate the served assets.

**Tech Stack:** PHP 8.2+ (no framework), MariaDB, vanilla progressive-enhancement JavaScript, PHPUnit 11 (strict), Playwright 1.61 (Chromium and WebKit).

**Spec:** [Subject discovery and composer taxonomy](../specs/2026-12-10-subject-discovery-and-composer-taxonomy.md): Part I (A1–A4), Part III (stylesheet ownership, flag matrix, deferrals) and Part IV "Release A acceptance checks". Release B (Part II) needs its own plan.

**Baseline:** line references are from `main` @ `bad83609`. That commit adds the composer writing views (`14910505`) and PR #110's design guide refresh to the spec's `6c805768`. Revised after review on 2026-12-10.

## Global Constraints

- Zero migrations and zero new `settings` keys. `PostingService` and `AuthorityGate` do not change (spec Part I).
- Every flow works without JavaScript. Scripts only enhance server-rendered links and forms.
- Strict CSP: no inline `<script>`, `<style>` or `style=` attribute.
- CSS changes go only in `resources/forum/`. An unlayered declaration (in `tokens.css`, `theme.css`, `discovery.css` or `writing.css`) beats every `application`-layer declaration, whatever the specificity. Before adding a rule, search both tiers for the selector and the property.
  - A rule that overrides an unlayered declaration goes in the unlayered file that holds it. For example, `discovery.css` sets `display` on `.discussion-heading` and `.discussion-create` and `font-weight` on `.discussion-title`, and `theme.css` sets `--topbar-h` and the phone route size.
  - New layout with no unlayered competitor goes in `application/discovery.css` or `application/shell-and-features.css`, and its presentation in `discovery.css` or `theme.css`.
  - Run `composer build:forum` and then `npm run build` after each change. Never hand-edit `public/assets/*.css`, `public/assets/dist/*` or `config/assets.json`.
- Work in the worktree Task 1 creates. Before every commit, run `git status --short` and stage only the files the task names. If anything else is modified or untracked, stop and report it, because another session may be using the checkout.
- In the retained layers, write any size below `.875rem` as `max(var(--text-floor), …)`. Write labels in sentence case in the source.
- At 860 px and narrower, every link and control is at least 44 × 44 CSS px.
- Escape output with `$e()`. The only raw echo remains pre-sanitized `body_html`.
- Mask the topic starter at render with `mask_author()`. A row never prints the real name or username behind an anonymous opening post.
- Every listing and count query applies `BoardRepository::listedPredicate($viewerId, $isAdmin)` and `t.is_deleted = 0 AND t.is_pending = 0`, and adds `b.tags_enabled = 1` when tags filter the list. Never cache a per-viewer result.
- Positional `?` bindings follow the SQL text order: the SELECT list, then JOINs, then WHERE. Never bind `LIMIT` or `OFFSET`.
- The unread lens exists only when `$user !== null && $flags->enabled('engagement')`. The `unread` parameter counts only when it is exactly the string `'1'`.
- A `return` value survives only when `Controller::localPath()` accepts it and its path is `/discussions` or matches `~^/tags/[a-z0-9-]+$~D`. The path is the part before any `?` or `#`.
- Listing URLs keep the parameter order `tag`/`tags`, `sort`, `unread`, `page`.
- Use this copy verbatim:
  - `Discussions`
  - `Read filter`, `All` and `Unread`
  - `Unread →`, with the accessible name `Jump to first unread in {title}`
  - `New topic`
  - `by {name}`
  - `Private board ` and `Last activity ` (screen-reader text)
  - `Opened`
  - `Primary tags` and `More tags`
  - `Comfortable rows` or `Compact rows`, followed by `Change`
  - `You’re caught up — no unread topics match this view.` and `Show all topics`
  - `No visible topics use all of these tags yet.` and `Relax to one subject`
  - `{N} topic` and `{N} topics`
  - `Clear all filters`, `Start a topic with these tags` and `Or search posts mentioning these terms`
- Browser evidence runs in Chromium and WebKit (`E2E_LAYOUT_BROWSER=webkit`) at 320 × 844, 390 × 844, 1024 × 800, 1280 × 800 and 1440 × 900. Large text means `data-font-size="large"` (112.5%). `forum-controls.spec.ts` and `member-navigation.spec.ts` ignore `E2E_LAYOUT_BROWSER` and always run Chromium. The new spec's header tests give the same checks in WebKit.

## Decisions this plan adds to the spec

Each item resolves a question the spec leaves open, or a place where the spec's wording conflicts with the existing code. ADR 0069 records them (Task 11).

1. **Unread dot colour.** Discussion rows use the shared `.unread-dot` component (8 px, `--accent-2`). The spec names `--accent`. Both are `#1d4ed8` in the Forum palette, and under operator branding every other unread mark already uses `--accent-2`: board rows, the Inbox and the top-bar Inbox count.
2. **Anonymity join.** The opening-post join copies `ThreadRepository::listBoardRows()`: `LEFT JOIN posts op ON op.thread_id = t.id AND op.is_op = 1`, with no deleted or pending filter. The spec's first draft added `is_deleted = 0 AND is_pending = 0`. With those filters, a soft-deleted anonymous opening post would give `op_is_anonymous = 0`, and the row would print the real starter. The spec now matches.
3. **Canonical link.** `<link rel="canonical">` on `/discussions` drops `unread`, because the lens belongs to one viewer. `$origin` keeps `unread` for Back links, pagination, sort links and filter chips.
4. **Returning to the Unread lens.** Once read, a topic no longer matches `?unread=1`. **Back to tag** therefore lands on the lens URL (`…?unread=1#discussion-{id}`), and the list shows the remaining unread topics. When the row the reader returns to is still listed, in either lens, `app.js` focuses its title. This is how the plan meets the spec's "focus restored".
5. **Clear all filters** opens `/discussions` with no sort and no lens, so it can never lead to a second empty page.
6. **`New topic` chip.** The chip keeps the base `.chip` colours, the verified `--brand-subtle` / `--on-brand-subtle` pair. In forced colours it gains a `1px solid ButtonText` border.
7. **`TagRepository::allEnabledOrdered()`** arrives in Release A for the tag filter `<select>`. Release B's composer reuses it.
8. **Phone header budget.** Route labels never drop below `--text-floor` (14 px, or 15.75 px with Large text) and are never abbreviated. `DESIGN.md` governs visual rules, so where four routes cannot share one line, they wrap.
   - **The arithmetic.** In `docs/evidence/create-menu-2026-10-07/regressions/chromium/mobile/13-primary-route-geometry.json`, Boards, Inbox and Messages measure 42, 34 and 59 px at 14 px. Estimates add about 71 px for Discussions and 72 px for the two `99+` counts, plus their 7 px gaps. At the application layer's narrowest padding of 6 px a side, the routes need about 350 px.
   - **320 px.** The bar's route row is 296 px wide, so the routes wrap with default and Large text.
   - **390 px.** The row is 366 px wide. Default text fits on one line only at the floor with the narrowest padding and gaps, so Task 3's measurement decides it. Large text wraps.
   - **Departure from the spec.** The spec's first draft asked for one line at 320 px with default text and at 390 px with Large text. It now matches this decision.
   - **Without JavaScript,** `--topbar-h` may over-estimate the bar's height but must never under-estimate it.
9. **Writes that keep today's redirects.** Status changes, accepting an answer, reactions, polls, pin, lock, move, reports and wiki edits do not carry `return` in Release A. ADR 0069 lists them as a follow-up.
10. **Search fallback token length.** The spec's first draft asked for 4-character tokens, the MyISAM `ft_min_word_len` default. Every table here is InnoDB: 117 migrations declare `ENGINE=InnoDB`, and PlanetScale supports nothing else. InnoDB's `innodb_ft_min_token_size` defaults to 3, and `SearchQuery::validationError()` accepts 3-character searches. `SearchTerms` therefore keeps tokens of at least 3 characters, counted with `mb_strlen`, so tags such as `PHP`, `CSS` and `API` still offer the search link.

## Review Focus

- A hostile `return` on any GET or POST must never reach a `Location` header or a Back link. Examples: `//evil.example/discussions`, `/\evil.example`, `https://evil.example/discussions`, `/admin`, `/tags/../admin` and an array. Pinned in Task 8.
- A topic the reader starred, snoozed or marked unread before ever opening it shows the unread cues but never `New topic`. So does a pre-cutover topic with new replies. Pinned in Task 5.
- A guest or a non-member must not learn that a private-board topic exists from rows, related counts, relaxation counts or lock badges. Pinned in Tasks 5, 6 and 9.
- An anonymous opening post reads `by Anonymous` for every viewer, including its author and an administrator. The real name appears nowhere in the row's markup. Pinned in Task 6.
- The page renders the All lens when `unread` is `0`, `yes` or an array, when the viewer is a guest, and when `engagement` is off. It raises no PHP warning and puts no `unread=1` in canonical, pagination or alias-redirect URLs. Pinned in Task 6.
- Every CSS rule that overrides an existing declaration sits in the same tier as that declaration. An `application`-layer rule against an unlayered one does nothing, and only a browser check shows it. Pinned by the browser checks in Tasks 2, 3 and 6.

## Files

| Path | Responsibility | Task |
| --- | --- | --- |
| `templates/partials/topbar.php` | Discussions pill; mutually exclusive route ownership | 1 |
| `templates/partials/sidebar.php` | Followed tags link to `/tags/{slug}` | 1 |
| `templates/partials/discussion_create.php`, `templates/discussions.php`, `templates/tags/show.php` | Member markers that let phones hide the in-page create button and any wrapper it would leave empty | 2 |
| `resources/forum/theme.css`, `resources/forum/application/shell-and-features.css` | Header budgets for four routes on phones and desktops | 3 |
| `tests/browser/branding-palettes.spec.ts` | Selected-state comparison that matches the public controls | 4 |
| `src/Repository/ThreadUserRepository.php` | Public static unread predicate | 5 |
| `src/Repository/ThreadRepository.php` | Unread annotation and filter, starter and board columns, sort helper, relaxation counts | 5, 9 |
| `src/Repository/TagRepository.php` | `allEnabledOrdered()` | 5 |
| `src/Controller/DiscussionController.php` | Lens, cutover, canonical URL, ordered tag choices, recovery data | 6, 9 |
| `templates/partials/discussion_list.php`, `templates/partials/thread_row.php`, `templates/discussions.php` | Read filter, tag groups, row cues, byline, lock, Opened time, density link, recovery panels | 6, 9 |
| `resources/forum/discovery.css` (unlayered), `resources/forum/application/discovery.css` | Phone create hiding, title weights, lens and jump-link styles, forced colours (unlayered); gutter, dot placement, target sizes, recovery layout (layer) | 2, 6, 9 |
| `public/assets/app.js` | `j`/`k` stepping and focus for a returning row | 7 |
| `src/Controller/Controller.php` | `discussionReturn()` (GET and POST) and `readingOrigin()` | 8 |
| `src/Controller/ThreadController.php`, `PostController.php`, `TagController.php` | Origin on the unread jump, canonical redirect, reply, edit, delete and tag redirects | 8 |
| `templates/thread.php`, `templates/partials/composer.php`, `post.php`, `post_toolbar.php`, `thread_tools.php` | Hidden origin fields on each topic write form this release covers | 8 |
| `src/Search/SearchTerms.php` | Search terms from tag names that MySQL FULLTEXT can match | 9 |
| `tests/Integration/Core/AppDiscussionUnreadTest.php` (new) | Repository contract | 5 |
| `tests/Integration/Core/AppDiscussionLensTest.php` (new) | HTTP contract for the lens and rows | 6 |
| `tests/Integration/Core/AppReadingOriginTest.php` (new) | Origin propagation | 8 |
| `tests/Integration/Core/AppDiscussionRecoveryTest.php` (new), `tests/Unit/Search/SearchTermsTest.php` (new) | Empty states | 9 |
| `tests/browser/subject-discovery-release-a.spec.ts` and `subject-discovery-release-a-fixture.php` (new) | Header, create control, rows, keys, recovery, journeys | 2–10 |
| `docs/evidence/subject-discovery-release-a/` (new) | Captures, contrast measurements, receipt | 4, 10, 11 |
| `docs/adr/0069-subject-discovery-release-a.md` (new), `USER.md`, `.impeccable/design-full.md` and `design.json`, runbook, `CHANGELOG.md` | Decisions and documentation | 11 |

## Running the checks on this machine

The repository's command is `composer test`. On this Windows machine it hits Composer's 300 s timeout, and the combined run exceeds the 128M `memory_limit`. Run the two suites one after the other against a private database:

```bash
export DB_TEST_DATABASE=retroboards_test_r2   # already created and granted to `retro`
vendor/bin/phpunit tests/Integration/Core/AppDiscussionUnreadTest.php    # one file
vendor/bin/phpunit tests/Integration/ > storage/cache/release-a/integration.txt 2>&1; echo "exit $?"
vendor/bin/phpunit tests/Unit/        > storage/cache/release-a/unit.txt 2>&1;        echo "exit $?"
```

Never pipe PHPUnit into `tail`, because the pipe hides PHPUnit's exit code. If key-generation tests fail with an OpenSSL `no such file` error, export `OPENSSL_CONF` as the WinGet PHP's `extras/ssl/openssl.cnf`. Add `RB_TEST_FRESH=1` once after a migration change or an interrupted run.

Browser runs use a private stack. The fixtures' database guards differ:
- `theming-remediation-fixture.php`, which `branding-palettes.spec.ts` runs, accepts only `retroboards_e2e` or a name containing `browser`.
- The shared-subheader and create-menu specs require `retroboards_e2e_` followed by a suffix.

`retroboards_e2e_browser_release_a` passes every guard the specs in this plan use. The new fixture accepts it too.

```bash
export DB_DATABASE=retroboards_e2e_browser_release_a E2E_PORT=8015 \
  RATELIMIT_PATH="$PWD/storage/ratelimit-e2e-release-a" \
  PACKAGES_STORAGE_PATH="$PWD/storage/packages-e2e-release-a" \
  PHP_INI_SCAN_DIR="$(cygpath -w "$PWD/storage/cache")"
bash tests/browser/prepare.sh   # reset and seed; repeat before each group of specs
(cd tests/browser && npx playwright test subject-discovery-release-a.spec.ts)                            # Chromium, desktop and mobile projects
(cd tests/browser && E2E_LAYOUT_BROWSER=webkit npx playwright test subject-discovery-release-a.spec.ts)
```

Delete `storage/ratelimit-e2e-release-a` before each group of specs. Pages load the built manifest, so run `composer build:forum && npm run build` after every CSS or `app.js` change and before the next browser run.

---

## Task 1: Discussions owns its route family; Followed tags open the subject page

**Files:**
- Modify: `templates/partials/topbar.php:26-31` (route predicates) and `:83-95` (comment and route links)
- Modify: `templates/partials/sidebar.php:89`
- Test: `tests/Integration/Core/AppMemberShellTest.php`: replace `test_boards_primary_route_covers_tag_pages_and_authorized_topics` and extend `test_shared_shell_keeps_primary_routes_in_the_topbar_and_directory_navigation_in_the_rail`
- Test: `tests/Integration/Core/AppTagTaxonomyTest.php:316` and `tests/Integration/Core/AppTagFirstJourneyTest.php` (around line 83)
- Test: `tests/browser/chrome-consistency.spec.ts:231-240` and `tests/browser/tag-first.spec.ts` (`checkMemberDiscussionActions` at 168-176, and lines 202, 206, 209 and 418)

**Interfaces:**
- Produces: for guests and members, `nav.forum-bar-surfaces` starts with `<a data-primary-route="discussions" class="forum-bar-surface[ is-active]" href="/discussions"[ aria-current="page"]>Discussions</a>`, ahead of Boards. Followed tags rail links use `href="/tags/{rawurlencode(slug)}"`.

- [ ] **Step 1: Isolate the work, commit the documents, and record the baselines**

Release A must not carry another change to publication, and other sessions work in the main checkout.

1. In the main checkout, run `git fetch origin` and `git status -sb`. If local `main` and `origin/main` differ, stop and ask the owner which commits publish first. On 2026-12-10, local `main` was four unpublished commits ahead: `3d1bfa0b`, `6c805768`, `14910505` and the merge `bad83609`.
2. Use superpowers:using-git-worktrees to create a worktree on the new branch `release-a/subject-discovery`, based on `origin/main`. In the worktree, run `composer install`, `npm ci` and `(cd tests/browser && npm ci)`. Copy `.env` from the main checkout, and never commit it.
3. Copy the spec, this plan and `docs/superpowers/README.md` from the main checkout into the worktree, then commit them:

```bash
git add docs/superpowers/specs/2026-12-10-subject-discovery-and-composer-taxonomy.md \
        docs/superpowers/plans/2026-12-10-subject-discovery-release-a.md docs/superpowers/README.md
git status --short   # only those three paths are staged
git commit -m "Record the subject discovery scope and the Release A plan"
mkdir -p storage/cache/release-a
```

Confirm that the live asset release is pinned before anything is rebuilt. With GET requests only, list the `/assets/dist/*` URLs on `https://forum.candidary.online/` and its preload header. Check that each one appears in `config/assets.json` under `files`. If any is missing, stop and report it. A build would otherwise drop files that live pages still load, as happened on 2026-12-10.

On this untouched head, prepare the private stack. Run the following specs in Chromium and then in WebKit, and save each list-reporter output as `storage/cache/release-a/baseline-<engine>.txt`. The list covers every spec that asserts the primary routes, the phone header, the subheader create control or the discussion rows:

- Header and routes:
  - `chrome-consistency.spec.ts`
  - `header-phone-rows.spec.ts`
  - `header-regressions.spec.ts`
  - `header-hardening.spec.ts`
  - `header-polish.spec.ts`
  - `header-unread-marks.spec.ts`
  - `forum-controls.spec.ts`, which runs in Chromium only
  - `inbox-header.spec.ts`
  - `unified-chrome.spec.ts`
  - `inbox-accessibility-hardening.spec.ts`
- Subheader and create control:
  - `create-menu-subheader.spec.ts`
  - `create-menu-regressions.spec.ts`
  - `shared-subheader-context.spec.ts`
  - `shared-subheader-long-contexts.spec.ts`
- Discussions and tags:
  - `tag-first.spec.ts`
  - `release-4-discovery.spec.ts`
- Branding:
  - `branding-palettes.spec.ts`
  - `branding-public-theme.spec.ts`
- Home and navigation:
  - `public-home.spec.ts`
  - `member-navigation.spec.ts`, which runs in Chromium only

The failures recorded here predate Release A; several header specs still assert the old 62 px and 108 px bars. A later failure counts as a regression unless it is on these lists or a task below names it.

Expect `tag-first.spec.ts`'s test "a topic started from its board can be tagged" to fail on the desktop project. Since `14910505` the desktop **Topic details** sidebar starts open, and the test's click on **Topic details** closes it. Release B changes the test to use `openTopicDetails()`.

- [ ] **Step 2: Write the failing tests.** The new test replaces `test_boards_primary_route_covers_tag_pages_and_authorized_topics`. It keeps that test's rail checks on `/tags` and `/tags/shell-tag` (lines 219–223) and its profile Connections block. `AppMemberShellTest` already imports `SettingRepository` and calls `makeAdmin()` in `setUp()`.

```php
public function test_discussions_and_boards_split_primary_route_ownership(): void
{
    $member = $this->makeUser(['username' => 'route_owner']);
    $board = $this->makeBoard($this->makeCategory(), ['slug' => 'route-board']);
    $topic = $this->makeThread($board, $member);
    (new TagRepository($this->db))->create('shell-tag', 'Shell tag', null, (int) $member['id']);
    $current = fn (string $html): array => array_map(
        static fn (\DOMAttr $route): string => $route->value,
        iterator_to_array($this->dom($html)->query('//header[@class="forum-bar"]//a[@aria-current="page"]/@data-primary-route')),
    );
    foreach ([null, $member] as $viewer) {
        if ($viewer !== null) { $this->actingAs($viewer); }
        $links = $this->dom($this->get('/discussions')->body())->query('//nav[@aria-label="Primary"]/a');
        self::assertSame(['discussions', '/discussions', 'boards'], [
            $links->item(0)->getAttribute('data-primary-route'), $links->item(0)->getAttribute('href'),
            $links->item(1)->getAttribute('data-primary-route'),
        ]);
        foreach ([['/discussions', []], ['/tags', []], ['/tags/shell-tag', []], ['/', ['pane' => 'tags']]] as [$path, $query]) {
            $body = $this->get($path, $query)->body();
            self::assertSame(['discussions'], $current($body), $path);
            if ($viewer !== null && str_starts_with($path, '/tags')) {
                // Kept from the replaced test: the rail's single current item is the Tags link.
                $rail = $this->dom($body);
                self::assertSame(1, $rail->query('//*[@data-directory-nav]//a[@data-directory-link="tags" and @aria-current="page"]')->length, $path);
                self::assertSame(1, $rail->query('//*[@data-directory-nav]//a[@aria-current="page"]')->length, $path);
            }
        }
        foreach ([['/', []], ['/', ['pane' => 'boards']], ['/c/route-board', []], ['/t/' . $topic['thread_id'] . '-' . $topic['slug'], []]] as [$path, $query]) {
            self::assertSame(['boards'], $current($this->get($path, $query)->body()), $path);
        }
    }
    (new SettingRepository($this->db))->set('features', ['tags' => false]);
    self::assertSame(['discussions'], $current($this->get('/discussions')->body()));
}
```

Update the other assertions:

- In `test_shared_shell_keeps_primary_routes_in_the_topbar_and_directory_navigation_in_the_rail`, add `self::assertStringContainsString('data-primary-route="discussions"', $html);` beside the Boards assertion.
- In `AppTagTaxonomyTest.php:316`, expect `'/tags/secondary-only'`.
- In `AppTagFirstJourneyTest::test_guest_discovery_member_follow_draft_retry_and_return_to_filtered_list`, the loop over `/discussions` and `/tags/accessibility` now expects the current rail link to have `href` `'/tags/accessibility'`. Leave every other use of `$route` unchanged.

- [ ] **Step 3: Run the tests and watch them fail**

Run: `vendor/bin/phpunit tests/Integration/Core/AppMemberShellTest.php tests/Integration/Core/AppTagTaxonomyTest.php tests/Integration/Core/AppTagFirstJourneyTest.php`
Expected: FAIL. There is no `discussions` route, Boards is current on `/tags`, and Followed tags still link to `/discussions?tag=`.

- [ ] **Step 4: Implement**

In `topbar.php`, replace `$isBoards` with the spec's pair of predicates:

```php
$isDiscussions = $hasBoardRail && ($path === '/discussions' || $path === '/tags' || str_starts_with($path, '/tags/')
    || ($path === '/' && ($home_pane ?? null) === 'tags'));
$isBoards = $hasBoardRail && (($path === '/' && !in_array($home_pane ?? null, ['notices', 'tags'], true))
    || str_starts_with($path, '/c/') || (int) ($active_thread_board_id ?? 0) > 0);
```

Render the Discussions link ahead of Boards, in the same two-branch form as the Boards link. Rewrite the comment above `<nav>` to say that Discussions covers `/discussions`, `/tags` and `/tags/*`, and that Boards covers `/`, `/c/*` and authorized canonical topics. Update the file's docblock: its sentence about a lone route on the phone row is no longer true, because a guest now has two routes. In `sidebar.php:89`, use `href="/tags/<?= $e(rawurlencode((string) $followedTag['slug'])) ?>"`.

- [ ] **Step 5: Run the PHP tests**

Run: the Step 3 command, then `vendor/bin/phpunit tests/Integration/Core/AppForumIndexViewingTest.php tests/Integration/Core/AppPublicHomeTest.php tests/Integration/Core/AppForumIndexDesignTest.php`
Expected: PASS.

- [ ] **Step 6: Update and run the browser assertions**

In `chrome-consistency.spec.ts`, rename the test to `Discussions owns tag pages, Boards owns canonical topics, and folder rows share active and unread state`. For `/tags` and `/tags/chrome-tag`:

- `[data-primary-route="discussions"]` has `aria-current="page"` and `href="/discussions"`.
- `[data-primary-route="boards"]` has no `aria-current`.

Keep the existing Boards assertions for `fixture.topic`, including `not.toHaveCSS('cursor', 'default')`.

In `tag-first.spec.ts`:
- At line 202, expect `toHaveURL(/\/tags\/accessibility$/)`.
- The Followed tags shortcut now opens the subject page, where the subheader heading is the tag's name, `Accessibility`, and not `Discussions`. Give `checkMemberDiscussionActions` a `heading` parameter that defaults to `'Discussions'`, and assert `toolbar.getByRole('heading', { name: heading })`.
- Pass `'Accessibility'` at the three calls that follow a shortcut click (lines 206, 209 and 418).

Run both specs in Chromium, in the desktop and mobile projects. Expected: PASS, apart from failures already in the baseline.

- [ ] **Step 7: Commit**

```bash
git add templates/partials/topbar.php templates/partials/sidebar.php tests/Integration/Core/AppMemberShellTest.php \
        tests/Integration/Core/AppTagTaxonomyTest.php tests/Integration/Core/AppTagFirstJourneyTest.php \
        tests/browser/chrome-consistency.spec.ts tests/browser/tag-first.spec.ts
git commit -m "Give Discussions its own primary route and open followed tags on their subject page"
```

---

## Task 2: One create control for signed-in members on phones

**Files:**
- Modify: `templates/partials/discussion_create.php`, `templates/discussions.php:16` and `templates/tags/show.php:26-46`
- Modify: `resources/forum/discovery.css`. This is the unlayered file whose `display` rules for `.discussion-heading` and `.discussion-create` (lines 13–24) the phone rule must beat. A rule in `application/discovery.css` would lose to them.
- Create: `tests/browser/subject-discovery-release-a-fixture.php` and `tests/browser/subject-discovery-release-a.spec.ts`
- Modify: `tests/browser/tag-first.spec.ts` (`checkMemberDiscussionActions`, `fromSubject`) and `tests/browser/shared-subheader-long-contexts.spec.ts:168-177,228-245`
- Test: `tests/Integration/Core/AppTagFirstJourneyTest.php`

**Interfaces:**
- Produces, for signed-in viewers:
  - `a.discussion-create[data-member-create]`.
  - `header.discussion-heading[data-create-only]` on `/discussions`.
  - `header.board-header[data-create-only]` on `/tags/{slug}`, when the header shows neither the tag description nor the follow help. Without the marker, a member with `expanded_feeds` off, or one on a Primary tag with `engagement` and `community` off, would see an empty bordered header on a phone.
- The existing `.forum-subheader[data-create-only]` keeps its own meaning. Every selector for the new markers names its element class.
- Produces (the fixture Tasks 3–10 use): `php tests/browser/subject-discovery-release-a-fixture.php setup|cleanup`.
  - Guard and idempotence: the fixture refuses any `db.database` that does not match `^retroboards_e2e(_[a-z0-9_]+)?$`. Running `setup` again gives the same state.
  - `setup` prints one JSON object: `{"subject":"release-a-primary","facet":"release-a-secondary","other":"release-a-other","members":{"default":"catchup","large":"catchup_large"},"topics":{"new":T,"replied":T,"marked":T,"read":T,"private":T,"anonymous":T}}`. Each `T` is `{"id":int,"slug":string,"title":string}`.
  - Members `catchup` and `catchup_large` sign in as `<name>@retro.test` with `password123` and are already onboarded. `catchup_large` has `font_size = large`.
  - Tags: `release-a-primary` ("Release A subject", Primary, teal, position 0), `release-a-secondary` ("Release A facet") and `release-a-other` ("Release A other").
  - Boards: the seeded `general` board, `release-a-private` (private; `catchup`, `catchup_large` and `admin` are members) and `release-a-anon` (`allow_anonymous = 1`).
  - Topics: `admin` starts each topic, the title starts with `Release A`, and every topic carries `release-a-primary`. Both members have the same reading state.
    - `new`: never opened.
    - `replied`: read by both members, then `alice` replies. Also tagged `release-a-secondary`.
    - `marked`: read, then marked unread with `markUnread()`.
    - `read`: read to the end. Also tagged `release-a-secondary`.
    - `private`: on the private board.
    - `anonymous`: posted with an anonymous opening post on `release-a-anon`. Also tagged `release-a-other`.
    - No topic carries both `release-a-secondary` and `release-a-other`.
  - Cutover: `setup` saves the current `engagement_cutover_at` in `storage/cache/release-a-fixture.json` and sets it to `2000-01-01 00:00:00`. `cleanup` restores it and soft-deletes the `Release A` topics.
  - Leftovers: `cleanup` also disables the three tags, demotes the Primary one to Secondary and hides both boards, and `setup` restores them. Specs that run later on the same database, such as `tag-taxonomy.spec.ts`, therefore never list them. The Primary tag has position 0, so while it stayed Primary it would come first in `tag-taxonomy.spec.ts`'s Primary order check (line 274), even disabled: the admin catalogue lists disabled tags.
  - Repeat setups: Playwright runs `setup` once per project, after the previous project's `cleanup`. `setup` therefore finds each tag with `SELECT id FROM tags WHERE slug = ?`, because `TagRepository::findBySlug()` skips disabled tags and `create()` would then fail on the duplicate slug.

- [ ] **Step 1: Write the failing PHP test** (in `AppTagFirstJourneyTest`)

```php
public function test_member_create_button_is_marked_for_the_phone_context_row(): void
{
    $owner = $this->makeAdmin();
    (new TagRepository($this->db))->create('marker', 'Marker', null, (int) $owner['id']);
    $guest = $this->dom($this->get('/discussions'));
    self::assertCount(1, $guest->query('//a[contains(@class,"discussion-create")]'));
    self::assertCount(0, $guest->query('//*[@data-member-create] | //header[@data-create-only]'));
    $this->actingAs($this->makeUser());
    $list = $this->dom($this->get('/discussions'));
    self::assertCount(1, $list->query('//header[@data-create-only]/a[contains(@class,"discussion-create") and @data-member-create]'));
    self::assertCount(1, $list->query('//header[@data-create-only]/*'));
    $tagPage = $this->dom($this->get('/tags/marker'));
    self::assertCount(1, $tagPage->query('//a[contains(@class,"discussion-create") and @data-member-create]'));
    self::assertCount(0, $tagPage->query('//header[@data-create-only]'), 'the follow help keeps the header');
    (new SettingRepository($this->db))->set('features', ['expanded_feeds' => false]);
    $bare = $this->dom($this->get('/tags/marker'));
    self::assertCount(1, $bare->query('//header[contains(@class,"board-header") and @data-create-only]/*'));
}
```

- [ ] **Step 2: Run it.** Run `vendor/bin/phpunit --filter test_member_create_button_is_marked_for_the_phone_context_row tests/Integration/Core/AppTagFirstJourneyTest.php`. Expected: FAIL, because neither marker exists yet.

- [ ] **Step 3: Implement the markers and the CSS rule**
  - `discussion_create.php`: add `<?= ($current_user ?? null) !== null ? ' data-member-create' : '' ?>` to the anchor.
  - `discussions.php:16`: write the heading as `<header class="discussion-heading"<?= $current_user !== null ? ' data-create-only' : '' ?>>`.
  - `tags/show.php`:
    - Compute `$showDescription = !empty($tag['description'])`.
    - Compute `$showFollowHelp` with the condition the follow-help paragraph already uses: `$current_user !== null && $expanded_feeds && (!$isPrimaryTag || !empty($features['engagement']) || !empty($features['community']))`.
    - Use both values for the two paragraphs.
    - Stamp ` data-create-only` on `<header class="board-header">` when `$current_user !== null && !$showDescription && !$showFollowHelp`.
  - In the unlayered `resources/forum/discovery.css`, add after the `display` rules it overrides:

    ```css
    @media (max-width: 860px) {
        .discussion-create[data-member-create],
        :is(.discussion-heading, .board-header)[data-create-only] { display: none; }
    }
    ```

  Then run `composer build:forum && npm run build`.

- [ ] **Step 4: Run the PHP test.** Expected: PASS.

- [ ] **Step 5: Create the fixture and the spec's create-control tests**

Write the fixture to the contract above. Model the bootstrap and database guard on `tests/browser/tag-first-fixture.php`, and the JSON output on `branding-identity-fixture.php`. Create topics through `PostingService` and reading state through `ThreadUserRepository`.

Start the spec with this setup:
- `test.use({ browserName })`, choosing the engine from `E2E_LAYOUT_BROWSER`.
- `test.describe.configure({ mode: 'serial' })`.
- A `beforeAll` that parses the JSON from `setup` into `data`, and an `afterAll` that runs `cleanup`.
- Three helpers:
  - `signInAs(page, username)`, which caches cookies like the helper in `header-phone-rows.spec.ts`.
  - `targets(locator)`, which requires every matched box to be at least 44 × 44.
  - `capture(page, name)`, which writes `docs/evidence/subject-discovery-release-a/<engine>/<name>.png`, or the same path under `RB_EVIDENCE_DIR` when set.

Then add:

```ts
for (const width of [320, 390]) {
  test(`signed-in phone at ${width} px keeps the context-row plus as its only create control`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await signInAs(page, data.members.default);
    for (const path of ['/discussions', `/tags/${data.subject}`]) {
      await page.goto(path);
      const direct = page.locator('.discussion-create');
      await expect(direct).toBeHidden();
      await expect(page.locator('.discussion-view > .discussion-heading')).toBeHidden();   // no empty wrapper; absent on tag pages
      await targets(page.locator('[data-subheader] [data-create-trigger]'));
      await expect(page.locator('[data-subheader] [data-create-menu] a').first()).toHaveAttribute('href', (await direct.getAttribute('href'))!);
      await expect(page.locator('[data-subheader] [data-new-message]')).toHaveCount(1);
    }
    await capture(page, `create-${width}`);
  });
}
test('desktop members and phone guests keep the in-page New topic button', async ({ browser, page, baseURL }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signInAs(page, data.members.default);
  await page.goto('/discussions');
  await targets(page.locator('.discussion-create'));
  // A context made by hand does not inherit the project's `use` options, so pass baseURL.
  const guest = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
  await guest.goto('/discussions');
  await targets(guest.locator('.discussion-create'));
  await guest.close();
});
```

- [ ] **Step 6: Update the existing journeys**
  - `tag-first.spec.ts`, `checkMemberDiscussionActions` (it already takes Task 1's `heading` parameter): when `page.viewportSize()!.width <= 860`, assert that `.discussion-create` is hidden, run `targets(page, '[data-subheader] [data-create-trigger]')`, and return. Keep the desktop checks for wider viewports.
  - `tag-first.spec.ts`, `fromSubject`: keep the `href` assertions. If `.discussion-create` is visible, click it. Otherwise open `[data-subheader] [data-create-menu]` and click its `New topic` link; when there is no menu, click `[data-subheader] [data-create-trigger]` directly.
  - `shared-subheader-long-contexts.spec.ts`, in both places that check the in-page `New topic` link:
    - The 80-character tag test (lines 168–177) runs at 320, 390 and 860 px. At those widths, replace `expectTarget(pageCreate)` and its box checks with `await expect(pageCreate).toBeHidden()`.
    - The creation test (lines 228–245) runs at 860 px. At that width, replace `expectTarget(action)` and the `y` check with `await expect(action).toBeHidden()`, and keep the `href` assertion.
    - Keep every check for wider viewports.

- [ ] **Step 7: Run** the new spec, `tag-first.spec.ts` and `shared-subheader-long-contexts.spec.ts` in Chromium, in both projects. Expected: PASS, apart from failures already in the baseline.

- [ ] **Step 8: Commit**

```bash
git add templates/partials/discussion_create.php templates/discussions.php templates/tags/show.php resources/forum public/assets config/assets.json \
        tests/Integration/Core/AppTagFirstJourneyTest.php tests/browser/subject-discovery-release-a.spec.ts \
        tests/browser/subject-discovery-release-a-fixture.php tests/browser/tag-first.spec.ts tests/browser/shared-subheader-long-contexts.spec.ts
git commit -m "Keep one create control for signed-in members on phones in Discussions and on tag pages"
```

---

## Task 3: Header budgets for four routes

**Files:**
- Modify: `resources/forum/theme.css:372-379`, the unlayered phone block. It sets `--topbar-h: 116px` and the phone route size (`.9375rem`, padding `.625rem`), and both beat the application layer. Change `resources/forum/application/shell-and-features.css:17587-17601`, the phone route row, only where the measurements require it.
- Test: `tests/browser/subject-discovery-release-a.spec.ts`
- Modify:
  - `tests/browser/header-phone-rows.spec.ts:131,186,196-224`
  - `tests/browser/header-regressions.spec.ts:80`
  - `tests/browser/forum-controls.spec.ts:195,206`
  - `tests/browser/create-menu-subheader.spec.ts:166-167`
  - `tests/browser/inbox-header.spec.ts:59`

**Interfaces:**
- Consumes: Task 1's four route links; Task 2's fixture (`catchup`, `catchup_large`).
- Produces:
  - A spec helper, `headerFacts(page)`, which returns `{ routes: {label, top, bottom, left, right, width, height, textLeft, textRight}[], header: DOMRect, token: number, overflow: number, viewport: number }`. `token` is the computed `--topbar-h` as a number, and the text bounds come from a `Range` over each link's label text node, as in `forum-controls.spec.ts:187-194`.
  - `pairs(items)`, which returns every unordered pair of the items.
  - `intersects(a, b)`, which is true when two boxes overlap by more than 0.5 px.

- [ ] **Step 1: Measure first.** Make both counts `99+`:
  - Mock `**/notifications/bell?format=json` with `{ unread: 105, dm_unread: 105, items: [] }`.
  - Write the Inbox and Messages counts as `99+` with `page.evaluate`, which also works with page scripts disabled. Copy `widestCounts` and `widestInbox` from `header-phone-rows.spec.ts`. Extend `widestInbox` to set Messages, and skip its wait for the bell's `99+` when JavaScript is off, because only the script poll writes that count.

  At 320 and 390 px, with default and Large text, record two facts in both engines to `storage/cache/release-a/header-widths.json`:
  - Each route's natural width, measured at the current size and again at the text floor with 6 px padding.
  - `need`, the sum of those widths and the gaps, against `room`, the route row's inner width. Compute it for the four-route bar and for both three-route bars: DMs off gives Discussions, Boards and Inbox; `engagement` off gives Discussions, Boards and Messages. The route widths are independent, so each subset's `need` is its routes' widths plus their gaps.

  Decision 8's arithmetic predicts that only 390 px with default text can fit four routes on one line, and only at the floor. A three-route bar with Large text is borderline at 320 px: Messages and its count need about 320 px at today's size, and about 280 px at the floor. Copy the measured four-route outcome into `fitsAt390` below. Record the measurements in the evidence README in Task 10.

- [ ] **Step 2: Write the failing geometry tests**

```ts
// From Step 1: true only if `need <= room` at 390 px with default text in both engines (Decision 8).
const fitsAt390 = true;
const memberCases = [
  { width: 390, member: 'default', oneRow: fitsAt390 }, { width: 390, member: 'large', oneRow: false },
  { width: 320, member: 'default', oneRow: false }, { width: 320, member: 'large', oneRow: false },
];
for (const js of [true, false]) {
  for (const c of memberCases) {
    test(`member header ${c.width} px, ${c.member} text, JavaScript ${js ? 'on' : 'off'}`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ baseURL, viewport: { width: c.width, height: 844 }, javaScriptEnabled: js });
      const page = await context.newPage();
      await signInAs(page, data.members[c.member]);
      if (js) await widestCounts(page);
      await page.goto('/discussions');
      await widestInbox(page);   // both counts at 99+
      const m = await headerFacts(page);
      expect(m.overflow).toBeLessThanOrEqual(0);
      expect(m.routes.map(r => r.label)).toEqual(['Discussions', 'Boards', 'Inbox', 'Messages']);
      for (const r of m.routes) {
        expect(r.height).toBeGreaterThanOrEqual(44);
        expect(r.width).toBeGreaterThanOrEqual(44);
        expect(r.textLeft).toBeGreaterThanOrEqual(r.left);
        expect(r.textRight).toBeLessThanOrEqual(r.right);
        expect(r.right).toBeLessThanOrEqual(m.viewport);
      }
      if (c.oneRow) expect(new Set(m.routes.map(r => Math.round(r.top))).size).toBe(1);
      for (const [a, b] of pairs(m.routes)) expect(intersects(a, b)).toBe(false);
      if (js) expect(m.token).toBe(Math.ceil(m.header.height));
      else expect(m.token).toBeGreaterThanOrEqual(m.header.height);
      await page.evaluate(id => { location.hash = id; }, `discussion-${data.topics.new.id}`);
      expect((await page.locator(`#discussion-${data.topics.new.id}`).boundingBox())!.y).toBeGreaterThanOrEqual(m.header.bottom);
      await capture(page, `header-${c.width}-${c.member}-${js ? 'js' : 'nojs'}`);
      await context.close();
    });
  }
}
```

Add the remaining cases in the same style:

- **A three-route member bar** at 320 px with Large text and JavaScript off, with `dms` turned off.
  - Toggle the flag with a `php()` helper modelled on `shared-subheader-long-contexts.spec.ts`, and restore the saved `features` value in `finally`.
  - `token` is at least the header height, and the first topic title sits below the bar.
- **Guests** at 320 and 390 px, with default and Large text, and with JavaScript on and off. Set Large text by writing `data-font-size="large"` with `page.evaluate`.
  - `Discussions` and `Boards` are both visible below the first row while the drawer is closed, and both are at least 44 px tall.
  - `token` is at least the header height.
  - At rest, `.subject-entry` on `/?pane=boards` and the first `.discussion-title` on `/discussions` both sit below the bottom of the header.
- **Desktop** at 1024 × 800, 1280 × 800 and 1440 × 900, for a member with `99+` counts and for a guest.
  - The header keeps its single-row height and nothing overflows.
  - No route label is cut off: `scrollWidth <= clientWidth` on each link.
  - Search, the create control, the rail toggle, the bell and the account menu button all sit inside the viewport.

- [ ] **Step 3: Run the tests** in both engines. Expected: FAIL. The wrapped cases fail on `--topbar-h` without JavaScript. With `fitsAt390`, the one-line case fails too, and so do the guest rows' offsets without JavaScript.

- [ ] **Step 4: Implement within the constraints.** Make these CSS changes in the unlayered `theme.css`, where the declarations they replace live:
  - In the ≤ 860 px block, size `.forum-bar-surface` with the `forum-bar` container units the application layer already declares. Use `font-size: clamp(var(--text-floor), …, .9375rem)`, so wide phones keep today's 15 px, and a `clamp()` for `padding-inline` that never goes below 6 px. Tighten the `.forum-bar-surfaces` gaps and the count badges' inline padding before anything else. Apply these only as far as `fitsAt390` requires.
  - Without JavaScript, `--topbar-h` must cover every wrapped bar, because `app.js` overrides it with an inline value only when scripts run.
    - For each width and text size where Step 1 found a member bar wraps, set `--topbar-h`, and nothing else, to the measured wrapped height, rounded up.
    - Scope each rule to bars with at least N routes: `:root:has(.forum-bar-surfaces > .forum-bar-surface:nth-child(N))`. N is the fewest routes that Step 1 found wrapping at that width and text size, so 3 wherever a three-route bar wraps, and 4 otherwise. Also scope it to the measured width threshold and, for Large text, to `:root[data-font-size="large"]`.
    - Over-estimating a bar whose counts are absent is acceptable (Decision 8).

  Never shrink a route label below `--text-floor` or abbreviate it to win a line (Decision 8).

- [ ] **Step 5: Update the existing header specs**
  - `header-phone-rows.spec.ts:131` and `header-regressions.spec.ts:80`: expect four routes.
  - `header-phone-rows.spec.ts:186`: the Tab order continues `…, 'Account menu for Alice Avery', 'Discussions', 'Boards', /^Inbox/, /^Messages/`. Raise the loop's stop count from 8 to 9.
  - `header-phone-rows.spec.ts:196-224`: the guest test becomes `a guest's phone bar shows Discussions and Boards on its second row`. Both routes are visible, both are at least 44 px tall, and the drawer and scrim `y` positions equal the measured header height. Raise the screenshot clip at line 216 from a height of 70 to the measured header height, so the second row is in the picture.
  - `forum-controls.spec.ts:195`: expect `['Discussions', 'Boards', 'Inbox', 'Messages']`. At line 206, the control count rises from 8 to 9. This test runs at 320 px with Large text, so it checks complete labels and targets, not one line.
  - `create-menu-subheader.spec.ts:166-167`: expect `dms ? 4 : 3` visible primary routes.
  - `inbox-header.spec.ts:59`: add `'Discussions'`.

  Leave unchanged the stale 62 px and 108 px height assertions that already failed in the baseline. Task 10 records them.

- [ ] **Step 6: Run** the new spec, the five updated specs and the rest of the baseline's header group in both engines. Then run `composer check:forum` and `vendor/bin/phpunit tests/Unit/Core/ForumRuntimeAssetTest.php tests/Integration/Core/AppForumRuntimeTest.php`. Expected: PASS, apart from failures already in the baseline.

- [ ] **Step 7: Commit**

```bash
git add resources/forum public/assets config/assets.json tests/browser/subject-discovery-release-a.spec.ts \
        tests/browser/header-phone-rows.spec.ts tests/browser/header-regressions.spec.ts \
        tests/browser/forum-controls.spec.ts tests/browser/create-menu-subheader.spec.ts tests/browser/inbox-header.spec.ts
git commit -m "Fit four primary routes in the phone and desktop headers"
```

---

## Task 4: Close ADR 0066's branding palette regression

**Files:**
- Modify: `tests/browser/branding-palettes.spec.ts:94-125` (`compareMode`)

**Interfaces:**
- Produces: `paintPseudo(locator, '::after', 'backgroundColor')`. It reads colour through the same canvas as `paint()`, but from `getComputedStyle(element, pseudo)`.

- [ ] **Step 1: Replace the comparison.** The public header marks its current route with accent-coloured text and an underline on a transparent background, so it never draws the preview's filled selected state.
  - Compare `sample.selected` and `sample.selectedInk` with the guest home page's current rail row, `[data-directory-nav] a[aria-current="page"]`. That row is `.board-rail-item.is-active`, which `theme.css` fills with `--brand-subtle` and inks with `--on-brand-subtle`.
  - Separately, compare `sample.link` (`--accent`) with the current route's text colour and with the background of its `::after` underline.

```ts
const selected = gp.locator('[data-directory-nav] a[aria-current="page"]');
near(await paint(selected, 'backgroundColor'), sample.selected, `${mode} selected`);
near(await paint(selected, 'color'), sample.selectedInk, `${mode} selected ink`);
const route = gp.locator('.forum-bar-surface.is-active').first();
near(await paint(route, 'color'), sample.link, `${mode} current route ink`);
near(await paintPseudo(route, '::after', 'backgroundColor'), sample.link, `${mode} current route underline`);
```

- [ ] **Step 2: Run all branding palette cases** in Chromium and WebKit with `RB_EVIDENCE_DIR=docs/evidence/subject-discovery-release-a/branding-palettes`. Expected: every case passes, including `package: extreme and cleared per-mode colours match fresh public pages`. A remaining failure is a real colour defect. Investigate it with superpowers:systematic-debugging, and never widen the one-channel tolerance in `near()`.

- [ ] **Step 3: Commit**

```bash
git add tests/browser/branding-palettes.spec.ts docs/evidence/subject-discovery-release-a/branding-palettes
git commit -m "Compare branding states with the public controls that draw them"
```

---

## Task 5: One unread predicate and unread-aware discussion rows

**Files:**
- Modify: `src/Repository/ThreadUserRepository.php:741-755`
- Modify: `src/Repository/ThreadRepository.php:16-66`
- Modify: `src/Repository/TagRepository.php` (after `allEnabled()` at 88-95)
- Create: `tests/Integration/Core/AppDiscussionUnreadTest.php`

**Interfaces:**
- Produces:
  - `public static function ThreadUserRepository::unreadStatePredicateSql(string $cutoverPlaceholder = '?'): string`: the `CASE` that `unreadStateSql()` returns today. It reads the aliases `t`, `tu` and `read_post` and uses one cutover binding. `unreadStateSql()` returns it, so the SQL in `unreadCountForBoard()`, `unreadFlags()` and the Inbox fragments does not change.
  - `public function ThreadRepository::discussions(int $viewerId, bool $isAdmin, array $tagIds, string $sort, int $requestedPage, int $perPage, bool $workflow, ?string $unreadCutover = null, bool $onlyUnread = false): array`. The return keys stay the same.
    - Every row gains `board_visibility`, `author_username`, `author_display_name`, `author_role`, `author_avatar_path` and `op_is_anonymous`.
    - When `$unreadCutover !== null && $viewerId > 0`, rows also gain `is_unread` and `is_unopened_new` (each 0 or 1), and `$onlyUnread` narrows the total, the rows, the page count and `related_tags`.
    - A `null` cutover ignores `$onlyUnread` and joins no per-viewer state.
  - `private function ThreadRepository::sortPredicate(string $sort, bool $workflow): string`: `''`, or `' AND …'` for `solved` and `unanswered`. The logic moves out of `discussions()` unchanged.
  - `public function TagRepository::allEnabledOrdered(): array`: enabled public tags (`SELECT *`), ordered by `TagTaxonomy::subjectOrderSql('t')`.

- [ ] **Step 1: Write the failing tests**

```php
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
```

- [ ] **Step 2: Run the tests.** Run `vendor/bin/phpunit tests/Integration/Core/AppDiscussionUnreadTest.php`. Expected: FAIL, with unknown named parameters, missing columns or a missing method.

- [ ] **Step 3: Implement.** Keep the existing statements in `discussions()` and add the per-viewer state in this binding order:

```text
viewerJoin  = LEFT JOIN thread_user tu ON tu.thread_id = t.id AND tu.user_id = ?
              LEFT JOIN posts read_post ON read_post.id = tu.last_read_post_id AND read_post.thread_id = t.id
                                       AND read_post.is_deleted = 0 AND read_post.is_pending = 0
annotate    = $unreadCutover !== null && $viewerId > 0;   filter = annotate && $onlyUnread
WHERE       = existing scope + tag EXISTS clauses + sortPredicate() + (filter ? AND (unreadStatePredicateSql()) : '')
              whereParams = [...listedParams, ...tagIds, ...(filter ? [cutover] : [])]
COUNT, related:  FROM threads t JOIN boards b … + (filter ? viewerJoin : '')
                 params [...(filter ? [viewerId] : []), ...whereParams]   (related appends ...tagIds as today)
rows:            SELECT existing columns, b.visibility AS board_visibility, u.username AS author_username,
                        u.display_name AS author_display_name, u.role AS author_role, u.avatar_path AS author_avatar_path,
                        COALESCE(op.is_anonymous, 0) AS op_is_anonymous
                        [annotate: , (unreadStatePredicateSql()) AS is_unread, (tu.thread_id IS NULL AND t.created_at > ?) AS is_unopened_new]
                 FROM threads t JOIN boards b … + (annotate ? viewerJoin : '')
                      JOIN users u ON u.id = t.user_id LEFT JOIN posts op ON op.thread_id = t.id AND op.is_op = 1
                 params [...(annotate ? [cutover, cutover, viewerId] : []), ...whereParams]
```

`is_unopened_new` must test `tu.thread_id IS NULL`, never `tu.last_read_post_id IS NULL`, because `markUnread()`, `setStar()` and `setSnooze()` all leave a `thread_user` row whose cursor is null. The `op` join omits the deleted and pending filters on purpose (Decision 2). Add `allEnabledOrdered()` beside `allEnabled()`.

- [ ] **Step 4: Run** this file, then `AppDiscussionIntersectionTest.php`, `AppThreadStateTest.php`, `AppTagFirstJourneyTest.php` and `AppMemberShellTest.php`. Expected: PASS. The intersection test's four-query budget still holds.

- [ ] **Step 5: Commit**

```bash
git add src/Repository/ThreadUserRepository.php src/Repository/ThreadRepository.php src/Repository/TagRepository.php \
        tests/Integration/Core/AppDiscussionUnreadTest.php
git commit -m "Share one unread predicate with the discussion list and add the starter and board columns"
```

---

## Task 6: The unread lens and row cues on Discussions and tag pages

**Files:**
- Modify: `src/Controller/DiscussionController.php:27-90`
- Modify: `templates/partials/discussion_list.php`, `templates/partials/thread_row.php:56-86` and `templates/discussions.php:6-10`
- Modify: `resources/forum/discovery.css` (unlayered: title weights at line 64, lens and jump-link styles, forced colours) and `resources/forum/application/discovery.css` (gutter, dot placement, target sizes)
- Create: `tests/Integration/Core/AppDiscussionLensTest.php`
- Test: `tests/browser/subject-discovery-release-a.spec.ts`

**Interfaces:**
- Consumes: Task 5's `discussions(…, ?string $unreadCutover, bool $onlyUnread)` and `allEnabledOrdered()`.
- Produces:
  - New `$listing` keys: `unread_enabled` (bool), `only_unread` (bool), `canonical` (string) and `compose_href` (string).
  - In its discussion presentation, `thread_row` accepts `sort` and `unread_enabled`.
  - Markup in each row:
    - `li.discussion-row`, with `.has-unread-gutter` and `.is-unread` when they apply.
    - `span.unread-dot[aria-hidden=true]` as the first child of `.discussion-subject`.
    - `span.chip.chip-new` for the `New topic` chip.
    - `a.discussion-unread-jump` inside `.discussion-replies`.
    - `span.discussion-author`, last in `.discussion-meta`, which now always renders.
    - On a private board, `.discussion-board` gains the `lock` icon and `<span class="sr-only">Private board </span>`.
    - `span.discussion-activity-label` (`Opened`) when sorted by Newest; otherwise the existing screen-reader `Last activity `.
  - Markup around the list: `div.discussion-lens[role=group][aria-label="Read filter"]` and `p.discussion-density`.

- [ ] **Step 1: Write the failing HTTP tests.** In `AppDiscussionLensTest`, `setUp()` calls `$this->makeAdmin()` and sets `engagement_cutover_at` to `'2026-01-01 00:00:00'`. Until an administrator exists, `App` redirects every request to `/setup` (`SetupService::isInitialized()`). Four of these tests create no administrator of their own. `dom()` asserts status 200 and returns a `DOMXPath`.

```php
public function test_member_rows_show_unread_cues_and_guests_and_engagement_off_see_none(): void
{
    $author = $this->makeUser();
    $reader = $this->makeUser();
    $board = $this->makeBoard($this->makeCategory());
    $new = $this->makeThread($board, $author, 'Never opened');
    $read = $this->makeThread($board, $author, 'Already read');
    (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], (int) $read['thread_id'], (int) $read['post_id']);
    $row = static fn (array $t): string => '//li[@data-discussion-id="' . $t['thread_id'] . '"]';
    $cues = '//li[contains(@class,"has-unread-gutter")] | //span[contains(@class,"unread-dot")] | //*[contains(@class,"chip-new")]'
        . ' | //a[@class="discussion-unread-jump"] | //*[@aria-label="Read filter"]';
    self::assertSame(0, $this->dom($this->get('/discussions'))->query($cues)->length);

    $this->actingAs($reader);
    $dom = $this->dom($this->get('/discussions'));
    self::assertSame('discussion-row has-unread-gutter is-unread', $dom->evaluate('string(' . $row($new) . '/@class)'));
    self::assertSame('discussion-row has-unread-gutter', $dom->evaluate('string(' . $row($read) . '/@class)'));
    self::assertSame(1, $dom->query($row($new) . '/div[@class="discussion-subject"]/span[1][@class="unread-dot" and @aria-hidden="true"]')->length);
    self::assertSame('New topic', $dom->evaluate('string(' . $row($new) . '//span[@class="chip chip-new"])'));
    $jump = '/t/' . $new['thread_id'] . '-' . $new['slug'] . '?' . http_build_query(['unread' => 1, 'return' => '/discussions']);
    self::assertSame($jump, $dom->evaluate('string(' . $row($new) . '//a[@class="discussion-title"]/@href)'));
    self::assertSame($jump, $dom->evaluate('string(' . $row($new) . '//span[@class="discussion-replies"]/a[@class="discussion-unread-jump"]/@href)'));
    self::assertSame('Jump to first unread in Never opened', $dom->evaluate('string(' . $row($new) . '//a[@class="discussion-unread-jump"]/@aria-label)'));
    self::assertSame('/t/' . $read['thread_id'] . '-' . $read['slug'] . '?' . http_build_query(['return' => '/discussions']),
        $dom->evaluate('string(' . $row($read) . '//a[@class="discussion-title"]/@href)'));
    self::assertSame(0, $dom->query($row($read) . '//*[contains(@class,"unread-dot") or contains(@class,"chip-new") or @class="discussion-unread-jump"]')->length);

    (new SettingRepository($this->db))->set('features', ['engagement' => false]);
    self::assertSame(0, $this->dom($this->get('/discussions'))->query($cues)->length);
}

public function test_read_filter_keeps_tags_and_sort_and_every_list_link_keeps_the_lens(): void
{
    $items = $this->config->all();
    $items['pagination']['threads_per_page'] = 1;
    $this->app = new App(new Config($items), $this->db, $this->rateLimiter);
    $owner = $this->makeAdmin();
    $board = $this->makeBoard($this->makeCategory());
    $tags = new TagRepository($this->db);
    $alpha = $tags->create('alpha', 'Alpha', null, (int) $owner['id']);
    $beta = $tags->create('beta', 'Beta', null, (int) $owner['id']);
    for ($i = 0; $i < 3; ++$i) {
        $tags->setForThread((int) $this->makeThread($board, $owner)['thread_id'], [$alpha, $beta], (int) $owner['id']);
    }
    $this->actingAs($this->makeUser());
    $filter = '//*[@aria-label="Read filter"]';
    $all = $this->dom($this->get('/tags/alpha', ['sort' => 'newest', 'page' => 2]));
    self::assertSame(['All', '/tags/alpha?sort=newest'], [
        trim($all->evaluate("string($filter/a[@aria-current='page'])")), $all->evaluate("string($filter/a[@aria-current='page']/@href)"),
    ]);
    self::assertSame('/tags/alpha?sort=newest&unread=1', $all->evaluate("string($filter/a[normalize-space(.)='Unread']/@href)"));
    $lens = $this->dom($this->get('/tags/alpha', ['sort' => 'newest', 'unread' => '1']));
    self::assertSame('Unread', trim($lens->evaluate("string($filter/a[@aria-current='page'])")));
    self::assertSame('/tags/alpha?sort=solved&unread=1', $lens->evaluate('string(//a[.="Solved"]/@href)'));
    self::assertSame('/discussions?tags=alpha,beta&sort=newest&unread=1', $lens->evaluate('string(//a[@data-related-tag="beta"]/@href)'));
    self::assertSame('/discussions?sort=newest&unread=1', $lens->evaluate('string(//a[@aria-label="Remove Alpha filter"]/@href)'));
    self::assertSame('/tags/alpha?sort=newest&unread=1&page=2', $lens->evaluate('string(//a[@rel="next"]/@href)'));
    self::assertSame(1, $lens->query('//form[@action="/discussions"]//input[@name="unread" and @value="1"]')->length);
    self::assertStringContainsString(rawurlencode('/tags/alpha?sort=newest&unread=1'), $lens->evaluate('string(//a[@class="discussion-title"]/@href)'));
    self::assertStringEndsWith('/tags/alpha', $lens->evaluate('string(//link[@rel="canonical"]/@href)'));
    self::assertStringEndsWith('/discussions?tag=alpha',
        $this->dom($this->get('/discussions', ['tag' => 'alpha', 'unread' => '1']))->evaluate('string(//link[@rel="canonical"]/@href)'));
}

public function test_other_unread_values_guests_and_engagement_off_render_the_all_lens(): void
{
    $author = $this->makeUser();
    $reader = $this->makeUser();
    $board = $this->makeBoard($this->makeCategory());
    $read = $this->makeThread($board, $author, 'Read topic');
    $this->makeThread($board, $author, 'Unread topic');
    (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], (int) $read['thread_id'], (int) $read['post_id']);
    $lensLinks = '//a[contains(@href,"unread=1")] | //link[contains(@href,"unread=1")]';
    $guest = $this->dom($this->get('/discussions', ['unread' => '1']));
    self::assertSame([2, 0], [$guest->query('//li[@data-discussion-id]')->length, $guest->query($lensLinks)->length]);
    $this->actingAs($reader);
    foreach (['0', 'yes', ['1']] as $value) {
        $dom = $this->dom($this->get('/discussions', ['unread' => $value]));
        self::assertSame(2, $dom->query('//li[@data-discussion-id]')->length);
        self::assertSame('All', trim($dom->evaluate('string(//*[@aria-label="Read filter"]/a[@aria-current="page"])')));
    }
    (new SettingRepository($this->db))->set('features', ['engagement' => false]);
    $off = $this->dom($this->get('/discussions', ['unread' => '1']));
    self::assertSame([2, 0], [$off->query('//li[@data-discussion-id]')->length, $off->query($lensLinks)->length]);
}

public function test_alias_redirects_keep_the_lens_for_members_only(): void
{
    $tags = new TagRepository($this->db);
    $tags->insertAlias($tags->create('alpha', 'Alpha', null, (int) $this->makeAdmin()['id']), 'old-alpha');
    $this->assertRedirect($this->get('/tags/old-alpha', ['unread' => '1']), '/tags/alpha');
    $this->actingAs($this->makeUser());
    $member = $this->get('/tags/old-alpha', ['sort' => 'newest', 'unread' => '1']);
    $this->assertRedirect($member, '/tags/alpha?sort=newest&unread=1');
    self::assertStringContainsString('no-store', (string) $member->getHeader('Cache-Control'));
    $this->assertRedirect($this->get('/discussions', ['tags' => 'old-alpha', 'unread' => '1']), '/discussions?tag=alpha&unread=1');
}

public function test_rows_name_the_starter_mask_anonymous_openers_for_everyone_and_lock_private_boards(): void
{
    $starter = $this->makeUser(['username' => 'row_starter', 'display_name' => 'Row Starter']);
    $member = $this->makeUser();
    $admin = $this->makeAdmin();
    $category = $this->makeCategory();
    $open = $this->makeBoard($category, ['allow_anonymous' => 1]);
    $private = $this->makeBoard($category, ['visibility' => 'private']);
    foreach ([$starter, $member] as $user) {
        (new BoardMemberRepository($this->db))->add((int) $private['id'], (int) $user['id'], (int) $admin['id']);
    }
    $named = $this->makeThread($open, $starter, 'Named starter');
    $masked = $this->posting()->createThread($this->userEntity($starter), [
        'board_id' => (int) $open['id'], 'title' => 'Masked starter', 'body' => 'Posted anonymously.', 'is_anonymous' => '1',
    ]);
    $secret = $this->makeThread($private, $starter, 'Members only');
    foreach ([$member, $starter, $admin] as $viewer) {
        $this->actingAs($viewer);
        $dom = $this->dom($this->get('/discussions'));
        $maskedRow = $dom->query('//li[@data-discussion-id="' . $masked['thread_id'] . '"]')->item(0);
        self::assertSame('by Anonymous', trim($dom->evaluate('string(.//span[@class="discussion-author"])', $maskedRow)));
        self::assertDoesNotMatchRegularExpression('/row_starter|Row Starter/', $dom->document->saveHTML($maskedRow));
        self::assertSame('by Row Starter', trim($dom->evaluate('string(//li[@data-discussion-id="' . $named['thread_id'] . '"]//span[@class="discussion-author"])')));
    }
    $this->actingAs($member);
    $dom = $this->dom($this->get('/discussions'));
    $lock = '//li[@data-discussion-id="' . $secret['thread_id'] . '"]//a[@class="discussion-board"]';
    self::assertSame([1, 'Private board '], [$dom->query($lock . '/svg')->length, $dom->evaluate("string($lock/span[@class='sr-only'])")]);
    self::assertSame(0, $dom->query('//li[@data-discussion-id="' . $named['thread_id'] . '"]//a[@class="discussion-board"]/span[@class="sr-only"]')->length);
    $this->logoutClient();
    self::assertSame(0, $this->dom($this->get('/discussions'))->query('//li[@data-discussion-id="' . $secret['thread_id'] . '"]')->length);
}

public function test_newest_sort_dates_rows_by_when_they_opened(): void
{
    $topic = $this->makeThread($this->makeBoard($this->makeCategory()), $this->makeUser());
    $this->db->run("UPDATE threads SET created_at = '2026-03-01 10:00:00', last_post_at = '2026-04-01 12:00:00' WHERE id = ?", [$topic['thread_id']]);
    $row = '//li[@data-discussion-id="' . $topic['thread_id'] . '"]';
    $cell = $row . '//span[@class="discussion-activity"]';
    $active = $this->dom($this->get('/discussions'));
    self::assertSame([iso_datetime('2026-04-01 12:00:00'), 'Last activity', 'Activity', '0 replies'], [
        $active->evaluate("string($cell/time/@datetime)"), trim($active->evaluate("string($cell/span[@class='sr-only'])")),
        $active->evaluate('string(//div[@class="discussion-columns"]/span[3])'),
        $active->evaluate("normalize-space($row//span[@class='discussion-replies'])"),
    ]);
    $newest = $this->dom($this->get('/discussions', ['sort' => 'newest']));
    self::assertSame([iso_datetime('2026-03-01 10:00:00'), 'Opened', 'Opened'], [
        $newest->evaluate("string($cell/time/@datetime)"), $newest->evaluate("string($cell/span[@class='discussion-activity-label'])"),
        $newest->evaluate('string(//div[@class="discussion-columns"]/span[3])'),
    ]);
}

public function test_tag_filter_groups_primary_tags_first_only_when_both_kinds_exist(): void
{
    $actor = (int) $this->makeAdmin()['id'];
    $tags = new TagRepository($this->db);
    $tags->create('zeta', 'Zeta', null, $actor);
    $tags->create('alpha', 'Alpha', null, $actor);
    $second = $tags->create('second', 'Second subject', null, $actor, 'primary', 'teal', 2);
    $first = $tags->create('first', 'First subject', null, $actor, 'primary', 'blue', 1);
    $values = fn (DOMXPath $dom, string $path): array => array_map(static fn (\DOMAttr $a): string => $a->value, iterator_to_array($dom->query($path)));
    $grouped = $this->dom($this->get('/discussions'));
    self::assertSame(['Primary tags', 'More tags'], $values($grouped, '//select[@id="discussion-tag"]/optgroup/@label'));
    self::assertSame(['first', 'second'], $values($grouped, '//select[@id="discussion-tag"]/optgroup[1]/option/@value'));
    self::assertSame(['alpha', 'zeta'], $values($grouped, '//select[@id="discussion-tag"]/optgroup[2]/option/@value'));
    foreach ([[$first, 'first', 'First subject'], [$second, 'second', 'Second subject']] as [$id, $slug, $name]) {
        $tags->update($id, $slug, $name, null, true, 'public', 'secondary');
    }
    $flat = $this->dom($this->get('/discussions'));
    self::assertSame(['', 'alpha', 'first', 'second', 'zeta'], $values($flat, '//select[@id="discussion-tag"]/option/@value'));
    self::assertSame(0, $flat->query('//select[@id="discussion-tag"]/optgroup')->length);
}

public function test_unread_lens_drops_phone_subject_shortcuts_and_lists_offer_row_density(): void
{
    $member = $this->makeUser();
    (new TagRepository($this->db))->create('first', 'First subject', null, (int) $member['id'], 'primary', 'blue', 1);
    $this->actingAs($member);
    $shortcuts = '//nav[@aria-labelledby="discussion-subjects"]';
    $plain = $this->dom($this->get('/discussions'));
    self::assertSame(1, $plain->query($shortcuts)->length);
    self::assertSame(0, $this->dom($this->get('/discussions', ['unread' => '1']))->query($shortcuts)->length);
    self::assertSame(['Comfortable rows Change', '/settings/appearance'], [
        $plain->evaluate('normalize-space(//p[@class="discussion-density"])'), $plain->evaluate('string(//p[@class="discussion-density"]/a/@href)'),
    ]);
    (new UserPreferenceRepository($this->db))->merge((int) $member['id'], ['density' => 'compact']);
    self::assertSame('Compact rows Change', $this->dom($this->get('/tags/first'))->evaluate('normalize-space(//p[@class="discussion-density"])'));
}
```

- [ ] **Step 2: Run the tests.** Run `vendor/bin/phpunit tests/Integration/Core/AppDiscussionLensTest.php`. Expected: FAIL.

- [ ] **Step 3: Implement the controller.** In `listing()`:
  - Resolve `$user` before the canonical-redirect check.
  - Set `$unreadOn = $user !== null && $flags->enabled('engagement')` and `$onlyUnread = $unreadOn && $request->query('unread') === '1'`. Compare strictly, without a cast, so an array value cannot raise a warning.
  - Build `$query = $tagQuery + ($sort === 'active' ? [] : ['sort' => $sort]) + ($onlyUnread ? ['unread' => '1'] : [])`. The existing 301 redirect already uses `$query`.
  - When `$unreadOn` is true, load `engagement_cutover_at` once, with `ThreadUserRepository::NO_CUTOVER` as the default. Pass it to `discussions()` with `$onlyUnread`.
  - Build the tag choices from `allEnabledOrdered()`.
  - Add `unread_enabled`, `only_unread`, `canonical` (`$origin` without `unread`) and `compose_href` to `$listing`. Also keep passing `compose_href` at the top level of the view data. `layout.php:114` (the subheader's create menu), `discussions.php:18` and `tags/show.php:31,34` read it there, and without it the create menu falls back to a bare `/compose`.

- [ ] **Step 4: Implement the templates.**
  - `discussions.php`: take the canonical URL from `$listing['canonical']`. Add `empty($listing['only_unread'])` to the condition that shows the subject shortcuts.
  - `discussion_list.php`:
    - Derive `$tagQuery = array_diff_key($query, ['sort' => true, 'unread' => true])` and define `$lensUrl = fn (string $sortKey, bool $unread): string => TagFilter::url($path, $tagQuery + ($sortKey === 'active' ? [] : ['sort' => $sortKey]) + ($unread ? ['unread' => '1'] : []))`.
    - Build the sort links with `$lensUrl`.
    - When `$unread_enabled` is true, render `div.discussion-lens` first in `.discussion-controls`, with `All` (`$lensUrl($sort, false)`) and `Unread` (`$lensUrl($sort, true)`), and `aria-current="page"` on the active one.
    - Append `+ ($only_unread ? ['unread' => '1'] : [])` to the lens query in `$discussionUrl`.
    - When the lens is active, add a hidden `unread` input to the filter form.
    - Split `$filter_tags` with `TagTaxonomy::normalizeKind()` into `<optgroup label="Primary tags">` and `<optgroup label="More tags">`, but only when both kinds are present.
    - Make the third column header `Opened` when `$sort === 'newest'`.
    - When `$unread_enabled` is true, add the `has-unread-gutter` class to `.discussion-columns`.
    - After the controls, render `<p class="discussion-density">{Comfortable|Compact} rows <a href="/settings/appearance">Change</a></p>` from the shared `$appearance['density']`.
    - Pass `sort` and `unread_enabled` to each row.
  - `thread_row.php` (discussion presentation only):
    - Write the row classes in the order `discussion-row`, `has-unread-gutter`, `is-unread`.
    - Build the title's `href` from `($rowUnread ? ['unread' => 1] : []) + ['return' => $return_to]`.
    - Make the dot the first child of `.discussion-subject`.
    - Place the `New topic` chip after the title only when `$rowUnread && !empty($t['is_unopened_new'])`. The spec shows the chip only on unread rows. That rule covers a topic whose posts are all gone, which has no `last_post_at`.
    - Put `Unread <span aria-hidden="true">→</span>` inside `.discussion-replies`.
    - Always render `.discussion-meta`, ending with `<span class="discussion-author">by <?= $e($a['label']) ?></span>`.
    - Add the private-board lock inside `.discussion-board`.
    - Show the `Opened` label with `created_at` when sorted by Newest; otherwise show the screen-reader `Last activity ` with `$activityAt`.

- [ ] **Step 5: Implement the CSS.** First check each selector against both tiers (Global Constraints).
  - `application/discovery.css`, for rules with no unlayered competitor:
    - Give `.discussion-row.has-unread-gutter` and `.discussion-columns.has-unread-gutter` a 20 px inline-start gutter on top of their existing padding, at both breakpoints.
    - Position the row's dot in the gutter, vertically centred on the first line of the title. Reset the shared component's `margin-right: 6px` (`shell-and-features.css:699-703`) with `margin: 0`, as `.board-view .thread-row-board > .unread-slot .unread-dot` already does.
    - Add `.discussion-board` to the `display: inline-flex; align-items: center; gap: var(--space-1)` rule that `.discussion-tag` uses (line 15). The board link holds the lock icon, and `min-block-size` has no effect on an inline element.
    - In the ≤ 860 px block, widen the `.discussion-meta > .discussion-tag` target rule (lines 43–46) to `.discussion-meta > :is(.discussion-board, .discussion-tag)`.
    - Give `.discussion-unread-jump` exactly these rules. Both media blocks apply between 768 and 860 px, and these rules give that range a single result:

      ```css
      .discussion-unread-jump { display: inline-flex; align-items: center; gap: var(--space-1); }
      @media (min-width: 768px) {
          .discussion-unread-jump { display: flex; justify-content: flex-end; }   /* its own line under the count */
      }
      @media (max-width: 860px) {
          .discussion-unread-jump { min-block-size: var(--control-min-size); min-inline-size: var(--control-min-size); }
      }
      ```

    - Hide `.discussion-density` at ≤ 860 px.
  - `discovery.css` (unlayered):
    - At line 64, change `.discussion-title`'s weight from `var(--weight-bold)` to `var(--weight-semibold)`. Add `.discussion-row.is-unread .discussion-title { font-weight: var(--weight-bold); }`, which keeps the existing `--text-strong` colour. A weight rule in the layer would lose to line 64.
    - Add `.discussion-lens a` to the `.discussion-create, .discussion-chip, …` rule at lines 21–23. The lens links are then 44 px tall at every width, like the sort and filter controls beside them. Give the current link (`aria-current="page"`) the `.discussion-chip` colours.
    - Colour `.discussion-unread-jump` with `--accent` and underline it.
    - Under `@media (forced-colors: active)`, add `.discussion-row .unread-dot { forced-color-adjust: none; background: Highlight; border: 1px solid Highlight; }`, `.chip-new { border: 1px solid ButtonText; }` and `.discussion-title:focus-visible { outline: 3px solid Highlight; }`.

  Then rebuild both asset layers.

- [ ] **Step 6: Add the browser row checks** to the new spec. For `catchup` on `/tags/${data.subject}` at 320, 390, 800 and 1280 px:
  - The `new` and `read` titles start within 1 px of each other.
  - Their computed weights are `700` and `600`. A guest's titles are `600`, with no gutter.
  - The dot is 8 × 8. Its centre is within 2 px of the centre of its title's `getClientRects()[0]`, and its right edge is at or left of the title's left edge.
  - At ≤ 860 px, the `.discussion-unread-jump`, `.discussion-board` and `.discussion-tag` boxes are at least 44 px and intersect neither each other nor the title.
  - At every width, both `.discussion-lens a` links are at least 44 px tall.
  - At 800 px, the jump link sits on its own line inside the Replies column. It overflows neither the column nor the row.
  - Capture `rows-<width>`.

  In Chromium only, check forced colours with `page.emulateMedia({ forcedColors: 'active' })`: the dot stays non-transparent and `.chip-new` has a border of at least 1 px. Skip this check in WebKit, because Playwright emulates forced colours only in Chromium.

- [ ] **Step 7: Run** the PHP file, `AppDiscussionIntersectionTest.php`, `AppTagFirstJourneyTest.php`, `AppBoardIdentityDesignTest.php`, `AppTopicRowConsolidationTest.php` and `AppTagTaxonomyTest.php`. Then run the browser checks in both engines. Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/Controller/DiscussionController.php templates resources/forum public/assets config/assets.json \
        tests/Integration/Core/AppDiscussionLensTest.php tests/browser/subject-discovery-release-a.spec.ts
git commit -m "Add the unread lens and unread row cues to Discussions and tag pages"
```

---

## Task 7: Row keys and focus for a returning row

**Files:**
- Modify: `public/assets/app.js`. Add a new block after `editableTarget` is defined (line 1760), modelled on the guards of the Inbox key handler (lines 2397–2401).
- Test: `tests/browser/subject-discovery-release-a.spec.ts`

**Interfaces:**
- Consumes: `.discussion-list`, `.discussion-row` and `a.discussion-title[id^="discussion-"]` (Task 6).

- [ ] **Step 1: Write the failing browser tests**

```ts
test('j and k step between topic titles and leave form fields alone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signInAs(page, data.members.default);
  await page.goto(`/tags/${data.subject}`);
  const titles = page.locator('.discussion-list .discussion-title');
  await titles.nth(0).focus();
  await page.keyboard.press('j');
  await expect(titles.nth(1)).toBeFocused();
  await page.keyboard.press('k');
  await expect(titles.nth(0)).toBeFocused();
  await page.locator('.discussion-list .discussion-tag').first().focus();   // a link inside the first row
  await page.keyboard.press('j');
  await expect(titles.nth(1)).toBeFocused();
  await page.keyboard.press('Control+j');                                    // Cmd/Ctrl+J stays the reading-pane shortcut
  await expect(titles.nth(1)).toBeFocused();
  await page.locator('.discussion-control').last().locator('summary').click();
  await page.locator('#discussion-tag').focus();
  await page.keyboard.press('j');
  await expect(page.locator('#discussion-tag')).toBeFocused();
});
test('a return to a listed row focuses its title', async ({ page }) => {
  await signInAs(page, data.members.default);
  await page.goto(`/tags/${data.subject}#discussion-${data.topics.read.id}`);
  await expect(page.locator(`#discussion-${data.topics.read.id}`)).toBeFocused();
});
```

- [ ] **Step 2: Run the tests** in both engines. Expected: FAIL.

- [ ] **Step 3: Implement** inside the existing IIFE. When `.discussion-list` exists:
  - If the URL hash matches `#discussion-\d+` and the list contains that element, focus it with `focus({ preventScroll: true })`, so the browser's own fragment scroll position stands.
  - Add a `keydown` listener to the list. It ignores:
    - events with Ctrl, Meta or Alt held;
    - any event for which `editableTarget(event.target)` is true;
    - any target inside `details[open], [role="dialog"], dialog[open]`, the Inbox handler's guard.
  - On `j` or `k`, call `preventDefault()` and move focus to the next or previous `.discussion-title`, counting from the row that holds the focused element and stopping at both ends.

- [ ] **Step 4: Run the tests again** after `npm run build`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add public/assets/app.js public/assets/dist config/assets.json tests/browser/subject-discovery-release-a.spec.ts
git commit -m "Step through discussion rows with j and k and focus the row a reader returns to"
```

---

## Task 8: The reading origin through every covered topic write

**Files:**
- Modify: `src/Controller/Controller.php` (after `boardOrigin()` at 172-184)
- Modify: `src/Controller/ThreadController.php`: delete the private method at `:44-49`, and change `:64-80`, `:126-143` and `:557`
- Modify: `src/Controller/PostController.php`: `:182-218` (reply), `:250-297` (edit), `:300-391` (delete) and `:393-409` (`redirectToStaffPost`)
- Modify: `src/Controller/TagController.php:261`
- Modify: `templates/thread.php:147-184,287-327,376-384`, `templates/partials/composer.php:56`, `templates/partials/post.php:201`, `templates/partials/post_toolbar.php:87-91,191,286-290` and `templates/partials/thread_tools.php:126-133`
- Create: `tests/Integration/Core/AppReadingOriginTest.php`

**Interfaces:**
- Produces:
  - `protected function Controller::discussionReturn(Request $request): string`. It reads `return` from the POST body on a POST and from the query on a GET, strips any `#…`, and returns the URL only when its path is `/discussions` or matches `~^/tags/[a-z0-9-]+$~D`. Otherwise it returns `''`.
  - `protected function Controller::readingOrigin(Request $request, int $boardId): array`. It returns `boardOrigin($request, $boardId)`, plus `['return' => …]` when `discussionReturn()` is not empty.
  - Templates receive `reading_origin` (`array<string,int|string>`) in `partials/composer`, `partials/post`, `partials/post_toolbar` and `partials/thread_tools`.

- [ ] **Step 1: Write the failing tests.** `setUp()` calls `$this->makeAdmin()`, because no test here creates an administrator, and without one every request redirects to `/setup`. `xpath()` loads a response the same way `back()` does and returns the `DOMXPath`.

```php
final class AppReadingOriginTest extends TestCase
{
    private const RETURN = '/tags/catch-up?sort=newest&unread=1';

    /** @return array{0:array,1:array,2:array,3:string} board, author, topic, topic URL */
    private function topic(array $boardAttrs = []): array
    {
        $board = $this->makeBoard($this->makeCategory(), $boardAttrs);
        $author = $this->makeUser();
        $topic = $this->makeThread($board, $author, 'Origin topic');
        return [$board, $author, $topic, '/t/' . $topic['thread_id'] . '-' . $topic['slug']];
    }

    private function back(Response $response): ?string
    {
        $doc = new DOMDocument();
        $doc->loadHTML($response->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        return (new DOMXPath($doc))->query('//a[@class="discussion-return"]')->item(0)?->getAttribute('href');
    }

    public function test_return_survives_only_for_listing_paths_on_get_and_post(): void
    {
        [, , $topic, $url] = $this->topic();
        $this->actingAs($this->makeUser());
        foreach (['/discussions', '/discussions?tags=a,b&unread=1', self::RETURN] as $ok) {
            self::assertSame($ok . '#discussion-' . $topic['thread_id'], $this->back($this->get($url, ['return' => $ok])));
        }
        foreach (['//evil.example/discussions', '/\\evil.example', 'https://evil.example/discussions', '/admin',
                  '/tags/../admin', '/tags/Catch-Up', '/discussions/x', "/discussions\t", ['/discussions']] as $bad) {
            self::assertNull($this->back($this->get($url, ['return' => $bad])), var_export($bad, true));
        }
        $reply = '/t/' . $topic['thread_id'] . '/reply';
        $failed = $this->post($reply, ['body' => '   ', 'return' => self::RETURN]);
        $this->assertStatus(422, $failed);
        self::assertSame(self::RETURN . '#discussion-' . $topic['thread_id'], $this->back($failed));
        self::assertNull($this->back($this->post($reply, ['body' => '   ', 'return' => '//evil.example/discussions'])));
    }

    public function test_unread_jump_and_canonical_slug_keep_the_whole_origin(): void
    {
        [$board, $author, $topic, $url] = $this->topic();
        $reader = $this->makeUser();
        (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], (int) $topic['thread_id'], (int) $topic['post_id']);
        $this->posting()->reply($this->userEntity($author), (int) $topic['thread_id'], ['body' => 'Unread for the reader.']);
        $this->actingAs($reader);
        $origin = ['from_board' => (string) $board['id'], 'board_page' => '2', 'return' => self::RETURN];
        $this->assertRedirect($this->get($url, ['unread' => '1'] + $origin), $url . '?' . http_build_query(['page' => 1] + $origin) . '#first-unread');
        $this->assertRedirect($this->get('/t/' . $topic['thread_id'] . '-stale', ['unread' => '1'] + $origin), $url . '?unread=1&' . http_build_query($origin));
    }

    public function test_reply_form_redirects_and_validation_keep_the_origin(): void
    {
        [$board, , $topic, $url] = $this->topic();
        $this->actingAs($this->makeUser());
        $reply = '/t/' . $topic['thread_id'] . '/reply';
        self::assertSame(self::RETURN, $this->xpath($this->get($url, ['return' => self::RETURN]))->evaluate('string(//form[@action="' . $reply . '"]//input[@name="return"]/@value)'));
        $query = http_build_query(['return' => self::RETURN]);
        $this->assertRedirectContains($this->post($reply, ['body' => 'Back to the list after this.', 'return' => self::RETURN]), '?' . $query . '#p');
        $this->db->run('UPDATE boards SET require_approval = 1 WHERE id = ?', [$board['id']]);
        $this->assertRedirect($this->post($reply, ['body' => 'Held for review.', 'return' => self::RETURN]), $url . '?' . $query);
    }

    public function test_inline_edit_redirect_replay_conflict_and_validation_keep_the_origin(): void
    {
        [, , $topic, $url] = $this->topic();
        $writer = $this->makeUser();
        $postId = $this->posting()->reply($this->userEntity($writer), (int) $topic['thread_id'], ['body' => 'First words.']);
        $this->actingAs($writer);
        $edit = '/posts/' . $postId . '/edit';
        self::assertSame(self::RETURN, $this->xpath($this->get($url, ['return' => self::RETURN]))->evaluate('string(//form[@action="' . $edit . '"]//input[@name="return"]/@value)'));
        $payload = ['body' => 'Corrected once.', 'edit_base' => $this->editBase($postId), 'idempotency_key' => 'release-a-edit', 'return' => self::RETURN];
        $saved = $this->post($edit, $payload);
        $this->assertRedirectContains($saved, '?' . http_build_query(['return' => self::RETURN]) . '#p' . $postId);
        self::assertSame($saved->getHeader('location'), $this->post($edit, $payload)->getHeader('location'));
        $conflict = $this->post($edit, ['body' => 'From a stale tab.', 'idempotency_key' => 'release-a-stale'] + $payload);
        $this->assertStatus(409, $conflict);
        self::assertSame(self::RETURN . '#discussion-' . $topic['thread_id'], $this->back($conflict));
        $invalid = $this->post($edit, ['body' => '', 'edit_base' => $this->editBase($postId), 'idempotency_key' => 'release-a-empty', 'return' => self::RETURN]);
        $this->assertStatus(422, $invalid);
        self::assertSame(self::RETURN . '#discussion-' . $topic['thread_id'], $this->back($invalid));
    }

    public function test_deletes_keep_the_origin_and_a_removed_topic_returns_to_its_list(): void
    {
        [$board, $author, $topic, $url] = $this->topic();
        $writer = $this->makeUser();
        $moderator = $this->makeUser(['role' => 'moderator']);
        (new BoardModeratorRepository($this->db))->assign((int) $board['id'], (int) $moderator['id']);
        $first = $this->posting()->reply($this->userEntity($writer), (int) $topic['thread_id'], ['body' => 'First reply.']);
        $second = $this->posting()->reply($this->userEntity($writer), (int) $topic['thread_id'], ['body' => 'Second reply.']);
        $query = http_build_query(['return' => self::RETURN]);
        $this->actingAs($writer);
        $this->assertRedirectContains($this->post('/posts/' . $first . '/delete', ['return' => self::RETURN]), '?' . $query . '#p' . $first);
        $this->assertRedirect($this->post('/posts/' . $first . '/delete', ['confirm' => '1', 'return' => self::RETURN]), $url . '?' . $query . '#post-delete-feedback');
        $this->assertRedirect($this->post('/posts/' . $first . '/delete', ['confirm' => '1', 'return' => self::RETURN]), $url . '?' . $query);
        $own = $this->makeThread($board, $writer, 'Retracted alone');
        $this->assertRedirect($this->post('/posts/' . $own['post_id'] . '/delete', ['confirm' => '1', 'return' => self::RETURN]), self::RETURN);
        $this->actingAs($moderator);
        $this->assertRedirectContains($this->post('/posts/' . $second . '/delete', ['reason' => 'Off topic', 'return' => self::RETURN]), '?' . $query . '#post-feedback-' . $second);
        $this->assertRedirect($this->post('/posts/' . $topic['post_id'] . '/delete', ['reason' => 'Duplicate', 'return' => self::RETURN]), self::RETURN);
        $plain = $this->makeThread($board, $author, 'No list to return to');
        $this->assertRedirect($this->post('/posts/' . $plain['post_id'] . '/delete', ['reason' => 'Duplicate']), '/c/' . $board['slug']);
    }

    public function test_tag_update_returns_to_the_same_page_and_origin(): void
    {
        [$board, $author, $topic, $url] = $this->topic();
        $tag = (new TagRepository($this->db))->create('origin-tag', 'Origin tag', null, (int) $author['id']);
        $this->actingAs($author);
        $form = '//form[@action="/t/' . $topic['thread_id'] . '/tags"]';
        $page = $this->xpath($this->get($url, ['return' => self::RETURN]));
        self::assertSame([self::RETURN, 1], [$page->evaluate("string($form//input[@name='return']/@value)"), $page->query("$form//input[@name='page']")->length]);
        $origin = ['from_board' => (string) $board['id'], 'board_page' => '3', 'return' => self::RETURN];
        $this->assertRedirect(
            $this->post('/t/' . $topic['thread_id'] . '/tags', ['tag_ids' => [(string) $tag], 'page' => '2'] + $origin),
            $url . '?' . http_build_query(['page' => 2] + $origin),
        );
    }
}
```

- [ ] **Step 2: Run the tests.** Run `vendor/bin/phpunit tests/Integration/Core/AppReadingOriginTest.php`. Expected: FAIL. Today `return` is lost on POST, on the unread jump and on every write redirect.

- [ ] **Step 3: Implement the helpers and the topic routes.**
  - Add `discussionReturn()` and `readingOrigin()` to `Controller`.
  - Delete `ThreadController::discussionReturn()`. A private method cannot redeclare a protected parent method; PHP raises a fatal error.
  - In `show()`, append `http_build_query($this->readingOrigin(…))` in place of the separate board-origin and `return` appends.
  - In `renderThread()`, build the unread redirect from `['page' => $firstUnread['page']] + $this->readingOrigin($request, (int) $thread['board_id'])`.

- [ ] **Step 4: Implement the write redirects.**
  - **Reply:** use `$origin = $this->readingOrigin($request, (int) $board['id'])` for both the pending and the published redirect.
  - **Edit:** redirect to `postLocation((int) $thread['id'], (string) $thread['slug'], $postId, $this->readingOrigin($request, (int) $thread['board_id']))`. A replayed submission reuses this location.
  - **Delete:**
    - Compute `$origin = $this->readingOrigin($request, (int) $post['board_id'])` once.
    - Pass it to the unconfirmed `postLocation()` and append it to the repeat-delete URL.
    - Build the ordinary URL as `$threadUrl . '?' . http_build_query(($page > 1 ? ['page' => $page] : []) + $origin)`, omitting the `?` when the query is empty, followed by `#post-delete-feedback`.
    - Extend the helper to `redirectToStaffPost(array $post, string $notice, bool $error = false, array $origin = [])`. Its pending branch appends the query, and its stub branch passes it to `postLocation()`. Pass `$origin` at all three call sites (lines 350, 374 and 386). The default `[]` would otherwise drop it without any error.
    - When an author's deletion retracts the topic (`topic_retracted`), or a moderator removes the opening post, redirect to `discussionReturn()` if it is not empty, and to `/c/{board_slug}` otherwise.
  - **Tags:** with `$page = max(1, $request->int('page', 1))`, redirect to `'/t/' . $threadId . '-' . $slug`, followed by `'?' . http_build_query(($page > 1 ? ['page' => $page] : []) + $this->readingOrigin($request, $boardId))` when that query is not empty.

  The 409 and 422 responses render through `renderThread()`, which reads POST through the new helper, so they need no other change.

- [ ] **Step 5: Implement the forms.**
  - `thread.php`:
    - Pass `'reading_origin' => $readingOrigin` to `partials/composer` in place of `board_origin`, because `composer.php:56` is its only reader.
    - Pass it to `partials/post` beside `'board_origin' => $boardOrigin` (line 292), which the report form still reads.
    - Pass it to `partials/thread_tools`.
    - `ThreadController::renderThread()` keeps passing `board_origin` and `discussion_return` separately (lines 556–557), and `thread.php:12` combines them. Line 557 now calls the inherited protected method.
  - `composer.php`: set `hidden_fields` to `['page' => …] + ($reading_origin ?? [])`.
  - `post.php`: forward `reading_origin` to `post_toolbar`.
  - `post_toolbar.php`:
    - Set the edit form's `hidden_fields` to `['edit_base' => $formEditBase] + ($reading_origin ?? [])`.
    - In the member delete form and the moderator remove form, emit one escaped hidden input per `reading_origin` entry.
    - Leave the report form on `board_origin`, with its integer cast.
  - `thread_tools.php`: the tags form emits the same hidden inputs, plus `page`.

- [ ] **Step 6: Run** this file, then `AppThreadViewStudyTest.php`, `AppPostingTest.php`, `AppDeletedPostStubTest.php`, `AppComposerIntegrityTest.php`, `AppAutomatedContextTest.php`, `AppTagFirstJourneyTest.php`, `AppBoardIdentityDesignTest.php` and `AppThreadTagDisplayTest.php`. Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/Controller templates tests/Integration/Core/AppReadingOriginTest.php
git commit -m "Keep the Discussions return through unread jumps, replies, edits, deletes and tag changes"
```

---

## Task 9: Empty states that offer a way forward

**Files:**
- Create: `src/Search/SearchTerms.php`, `tests/Unit/Search/SearchTermsTest.php` and `tests/Integration/Core/AppDiscussionRecoveryTest.php`
- Modify: `src/Repository/ThreadRepository.php` (new method), `src/Controller/DiscussionController.php` and `templates/partials/discussion_list.php:61-66`
- Modify: `resources/forum/application/discovery.css` and `resources/forum/discovery.css`
- Test: `tests/Integration/Core/AppDiscussionIntersectionTest.php:262` and `tests/browser/subject-discovery-release-a.spec.ts`

**Interfaces:**
- Consumes: Task 5's `sortPredicate()` and `unreadStatePredicateSql()`; Task 6's `only_unread` and `compose_href`.
- Produces:
  - `public function ThreadRepository::tagCountsForViewer(int $viewerId, bool $isAdmin, array $tagIds, string $sort, bool $workflow, ?string $unreadCutover): array`.
    - Returns `array<int,int>` keyed by every requested ID in request order, with 0 for tags that have no matching topics.
    - Runs one `GROUP BY tt.tag_id` query with `listedPredicate`, `b.tags_enabled = 1`, `t.is_deleted = 0 AND t.is_pending = 0`, enabled public tags and `sortPredicate()`. When `$unreadCutover !== null`, it also applies the unread predicate with the per-viewer join.
    - The result is never memoized.
  - `final class App\Search\SearchTerms`, with `public const MIN_LENGTH = 3;` (Decision 10) and `public static function fromNames(array $names): string`:
    1. Lower-case each name with `mb_strtolower` and split it on `/[^\p{L}\p{N}]+/u`.
    2. Keep each token whose `mb_strlen` is at least `MIN_LENGTH` and that is not in InnoDB's default full-text stopword list. The list is `INFORMATION_SCHEMA.INNODB_FT_DEFAULT_STOPWORD`: a, about, an, are, as, at, be, by, com, de, en, for, from, how, i, in, is, it, la, of, on, or, that, the, this, to, was, what, when, where, who, will, with, und, www.
    3. Remove duplicates, keeping the first occurrence, and join the tokens with single spaces. Return `''` when no token remains.
  - New `$listing` keys: `tag_counts` (`array<int,int>`) and `empty_search_href` (`?string`).

- [ ] **Step 1: Write the failing tests**

```php
final class SearchTermsTest extends TestCase
{
    public function test_keeps_words_full_text_search_indexes(): void
    {
        self::assertSame('accessibility keyboards', SearchTerms::fromNames(['Accessibility', 'Keyboards']));
        self::assertSame('screen readers', SearchTerms::fromNames(['Screen readers', 'screen-readers']));
        self::assertSame('café design', SearchTerms::fromNames(['Café design']));
        self::assertSame('2026 roadmap', SearchTerms::fromNames(['2026 roadmap']));
        self::assertSame('php api', SearchTerms::fromNames(['PHP', 'API']));   // InnoDB indexes 3-character tokens
    }

    public function test_returns_nothing_when_every_word_is_short_or_a_stopword(): void
    {
        // 'Çé' is four bytes but two characters: strlen() would keep it, mb_strlen() drops it.
        foreach ([[], ['AI', 'UI'], ['How', 'About'], ['What is this', 'with'], ['C#', 'Go'], ['Çé']] as $names) {
            self::assertSame('', SearchTerms::fromNames($names), implode(', ', $names));
        }
    }
}
```

`AppDiscussionRecoveryTest`'s `setUp()` sets `engagement_cutover_at` to `'2026-01-01 00:00:00'` and stores `$this->actor = $this->makeAdmin()`. The helper `tag(string $slug, string $name, string $kind = 'secondary'): int` creates the tag as `$this->actor`, with tone `teal`. `dom()` works as in `AppDiscussionLensTest`.

```php
public function test_empty_unread_lens_offers_every_topic_with_the_same_tags_and_sort(): void
{
    $reader = $this->makeUser();
    $topic = $this->makeThread($this->makeBoard($this->makeCategory()), $this->actor);
    (new TagRepository($this->db))->setForThread((int) $topic['thread_id'], [$this->tag('alpha', 'Alpha')], (int) $this->actor['id']);
    (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], (int) $topic['thread_id'], (int) $topic['post_id']);
    $this->actingAs($reader);
    $dom = $this->dom($this->get('/tags/alpha', ['sort' => 'newest', 'unread' => '1']));
    self::assertSame('You’re caught up — no unread topics match this view.', $dom->evaluate('normalize-space(//div[@class="discussion-caught-up"]/p)'));
    self::assertSame('/tags/alpha?sort=newest', $dom->evaluate('string(//a[normalize-space(.)="Show all topics"]/@href)'));
    self::assertSame(0, $dom->query('//section[@class="discussion-empty-recovery"]')->length);
}

public function test_empty_intersection_lists_each_tag_with_the_count_this_viewer_may_see(): void
{
    $member = $this->makeUser();
    $outsider = $this->makeUser();
    [$alpha, $beta, $gamma] = [$this->tag('alpha', 'Alpha', 'primary'), $this->tag('beta', 'Beta'), $this->tag('gamma', 'Gamma')];
    $category = $this->makeCategory();
    $public = $this->makeBoard($category);
    $private = $this->makeBoard($category, ['visibility' => 'private']);
    $hidden = $this->makeBoard($category, ['visibility' => 'hidden']);
    $untagged = $this->makeBoard($category);
    $this->db->run('UPDATE boards SET tags_enabled = 0 WHERE id = ?', [$untagged['id']]);
    (new BoardMemberRepository($this->db))->add((int) $private['id'], (int) $member['id'], (int) $this->actor['id']);
    $tags = new TagRepository($this->db);
    foreach ([[$public, $alpha, null], [$public, $alpha, null], [$public, $beta, null], [$private, $alpha, null],
              [$hidden, $alpha, null], [$untagged, $alpha, null], [$public, $alpha, 'pending'], [$public, $alpha, 'deleted']] as $i => [$board, $tagId, $state]) {
        $topic = $this->makeThread($board, $this->actor, 'Recovery ' . $i);
        $tags->setForThread((int) $topic['thread_id'], [$tagId], (int) $this->actor['id']);
        if ($state !== null) {
            $this->db->run('UPDATE threads SET is_' . $state . ' = 1 WHERE id = ?', [$topic['thread_id']]);
        }
    }
    $panel = '//section[@class="discussion-empty-recovery"]';
    foreach ([[null, '2 topics'], [$outsider, '2 topics'], [$member, '3 topics'], [$this->actor, '3 topics']] as [$viewer, $alphaCount]) {
        $viewer === null ? $this->logoutClient() : $this->actingAs($viewer);
        $dom = $this->dom($this->get('/discussions', ['tags' => 'alpha,beta']));
        self::assertSame('No visible topics use all of these tags yet.', $dom->evaluate("normalize-space($panel/h2)"));
        self::assertSame('Relax to one subject', $dom->evaluate("normalize-space($panel/p[@id='discussion-relax-heading'])"));
        self::assertStringContainsString($alphaCount, $dom->evaluate("normalize-space($panel//a[@href='/tags/alpha'])"));
        self::assertSame(1, $dom->query("$panel//a[@href='/tags/alpha']/span[@class='primary-tag-dot']")->length);
        self::assertStringContainsString('1 topic', $dom->evaluate("normalize-space($panel//a[@href='/tags/beta'])"));
        self::assertSame('/discussions', $dom->evaluate("string($panel//a[normalize-space(.)='Clear all filters']/@href)"));
        self::assertSame('/compose?tags=alpha,beta&return=' . rawurlencode('/discussions?tags=alpha,beta'),
            $dom->evaluate("string($panel//a[normalize-space(.)='Start a topic with these tags']/@href)"));
    }
    self::assertSame([$alpha => 2, $beta => 1, $gamma => 0], $this->threads()->tagCountsForViewer(0, false, [$alpha, $beta, $gamma], 'active', true, null));
}

public function test_relaxation_counts_follow_the_sort_and_unread_lens(): void
{
    $reader = $this->makeUser();
    $board = $this->makeBoard($this->makeCategory());
    $alpha = $this->tag('alpha', 'Alpha');
    $this->tag('beta', 'Beta');
    $tags = new TagRepository($this->db);
    $answered = $this->makeThread($board, $this->actor, 'Answered');
    $quiet = $this->makeThread($board, $this->actor, 'Quiet');
    foreach ([$answered, $quiet] as $topic) {
        $tags->setForThread((int) $topic['thread_id'], [$alpha], (int) $this->actor['id']);
    }
    $this->posting()->reply($this->userEntity($this->actor), (int) $answered['thread_id'], ['body' => 'An answer.']);
    (new ThreadUserRepository($this->db))->markRead((int) $reader['id'], (int) $quiet['thread_id'], (int) $quiet['post_id']);
    $this->actingAs($reader);
    $panel = '//section[@class="discussion-empty-recovery"]';
    $unanswered = $this->dom($this->get('/discussions', ['tags' => 'alpha,beta', 'sort' => 'unanswered']));
    self::assertStringContainsString('1 topic', $unanswered->evaluate("normalize-space($panel//a[@href='/tags/alpha?sort=unanswered'])"));
    $lens = $this->dom($this->get('/discussions', ['tags' => 'alpha,beta', 'unread' => '1']));
    self::assertStringContainsString('1 topic', $lens->evaluate("normalize-space($panel//a[@href='/tags/alpha?unread=1'])"));
    self::assertSame('/discussions?tags=alpha,beta', $lens->evaluate('string(//a[normalize-space(.)="Show all topics"]/@href)'));
}

public function test_search_fallback_needs_search_and_an_indexable_term(): void
{
    foreach ([['ai', 'AI'], ['ui', 'UI'], ['css', 'CSS'], ['accessibility', 'Accessibility']] as [$slug, $name]) { $this->tag($slug, $name); }
    $search = '//a[@class="discussion-empty-search"]';
    self::assertSame(0, $this->dom($this->get('/discussions', ['tags' => 'ai,ui']))->query($search)->length);
    self::assertSame('/search?q=css', $this->dom($this->get('/discussions', ['tags' => 'css,ui']))->evaluate("string($search/@href)"));
    $dom = $this->dom($this->get('/discussions', ['tags' => 'accessibility,ui']));
    self::assertSame(['Or search posts mentioning these terms', '/search?q=accessibility'], [$dom->evaluate("normalize-space($search)"), $dom->evaluate("string($search/@href)")]);
    (new SettingRepository($this->db))->set('features', ['search' => false]);
    self::assertSame(0, $this->dom($this->get('/discussions', ['tags' => 'accessibility,ui']))->query($search)->length);
}
```

In `AppDiscussionIntersectionTest.php:262`, replace the `<p class="empty">` assertion with `self::assertSame('No visible topics use all of these tags yet.', $empty->evaluate('normalize-space(//section[@class="discussion-empty-recovery"]/h2)'));`.

- [ ] **Step 2: Run the tests.** Run `vendor/bin/phpunit tests/Unit/Search/SearchTermsTest.php`, then `vendor/bin/phpunit tests/Integration/Core/AppDiscussionRecoveryTest.php tests/Integration/Core/AppDiscussionIntersectionTest.php`. Expected: FAIL.

- [ ] **Step 3: Implement the data.**
  - Add `SearchTerms` and `tagCountsForViewer()` to their contracts above. Put the per-viewer join and its viewer binding before the WHERE bindings, as in Task 5.
  - In `listing()`, when `count($filter->tags) >= 2 && $listing['threads'] === []`:
    - Set `tag_counts` to `tagCountsForViewer($viewerId, $isAdmin, $filter->ids(), $sort, $workflow, $onlyUnread ? $cutover : null)`.
    - Set `empty_search_href` to `TagFilter::url('/search', ['q' => $terms])` only when the `search` flag is on and `SearchTerms::fromNames(array_column($filter->tags, 'name'))` returned a non-empty `$terms`.
  - In every other case, `tag_counts` is `[]` and `empty_search_href` is `null`.

- [ ] **Step 4: Implement the panels** in `discussion_list.php`, replacing the empty branch. The two recovery blocks are independent `if` blocks, not an `if`/`elseif` ladder. An empty Unread view of two or more tags shows both, and `test_relaxation_counts_follow_the_sort_and_unread_lens` asserts that.
  - When `$only_unread`, render `<div class="discussion-caught-up"><p>You’re caught up — no unread topics match this view.</p><a class="btn" href="{$lensUrl($sort, false)}">Show all topics</a></div>`.
  - When there are two or more active tags, whatever the lens, render `<section class="discussion-empty-recovery" aria-labelledby="discussion-empty-heading">` containing:
    - `<h2 id="discussion-empty-heading">No visible topics use all of these tags yet.</h2>`.
    - `<p id="discussion-relax-heading">Relax to one subject</p>`.
    - A `<ul aria-labelledby="discussion-relax-heading">` with one link per active tag to `TagFilter::url('/tags/' . rawurlencode($slug), $sortPart + $unreadPart)`. Each link shows a `.primary-tag-dot` with `data-tag-kind` and `data-tag-tone` for a Primary tag, the tag's name, and its count as `{N} topic` or `{N} topics` in `.discussion-related-count`.
    - `Clear all filters` (`/discussions`) and `Start a topic with these tags` (`$compose_href`).
    - The `discussion-empty-search` paragraph, when `$empty_search_href` is set.
  - Only when neither block applies (`!$only_unread && count($active_tags) < 2`), keep the existing `<p class="empty">` messages for zero and one tag.

  In the CSS, stack the panel with the spacing tokens. At ≤ 860 px, make every link in it a target of at least 44 × 44, and use the existing link and count colours. Then rebuild.

- [ ] **Step 5: Add the browser check.** As a guest with JavaScript off at 320 px, open `/discussions?tags=${data.facet},${data.other}`. The panel is visible, every relaxation link and both action links are at least 44 × 44, and nothing overflows. Capture `recovery-320`. As `catchup`, open the same page with `&unread=1` and capture `recovery-unread-390`.

- [ ] **Step 6: Run** the Step 2 files, then `AppDiscussionLensTest.php` and `AppTagFirstJourneyTest.php`, then the browser check in both engines. Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/Search/SearchTerms.php src/Repository/ThreadRepository.php src/Controller/DiscussionController.php templates \
        resources/forum public/assets config/assets.json tests/Unit/Search/SearchTermsTest.php \
        tests/Integration/Core/AppDiscussionRecoveryTest.php tests/Integration/Core/AppDiscussionIntersectionTest.php \
        tests/browser/subject-discovery-release-a.spec.ts
git commit -m "Offer a way forward from empty unread and tag-intersection views"
```

---

## Task 10: Browser evidence in both engines

**Files:**
- Modify: `tests/browser/subject-discovery-release-a.spec.ts` (journeys and contrast)
- Create: `docs/evidence/subject-discovery-release-a/README.md`, `checks.json`, `contrast-chromium.json`, `contrast-webkit.json`, `chromium/` and `webkit/`

- [ ] **Step 1: Write the catch-up journey.** Put these journeys at the end of the spec. They change the fixture's reading state, and the earlier tests read that state.

```ts
test('catching up on a subject returns to its unread lens after a reply', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs(page, data.members.default);
  const list = `/tags/${data.subject}?unread=1`;
  const id = data.topics.replied.id;
  await page.goto(list);
  await page.locator(`li[data-discussion-id="${id}"] .discussion-unread-jump`).click();
  await expect(page).toHaveURL(/#first-unread$/);
  const back = page.getByRole('link', { name: 'Back to tag', exact: true });
  await expect(back).toHaveAttribute('href', `${list}#discussion-${id}`);
  const form = page.locator('form.composer[data-composer-context=reply]').first();
  await form.locator('textarea.composer-input').fill('Caught up, thanks.');
  await form.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(page).toHaveURL(new RegExp('return=' + encodeURIComponent(list).replace(/[.?]/g, '\\$&')));
  await back.click();
  await expect(page).toHaveURL(new RegExp(`/tags/${data.subject}\\?unread=1#discussion-${id}$`));
  await expect(page.locator(`li[data-discussion-id="${id}"]`)).toHaveCount(0);   // read now, so it leaves the lens
  await expect(page.locator('li.discussion-row.is-unread').first()).toBeVisible();
  await capture(page, 'catch-up-return-390');
});
test('returning to the All lens lands on the row below the sticky bar with focus', async ({ page }) => {
  await signInAs(page, data.members.default);
  await page.goto(`/t/${data.topics.read.id}-${data.topics.read.slug}?return=${encodeURIComponent(`/tags/${data.subject}`)}`);
  await page.getByRole('link', { name: 'Back to tag', exact: true }).click();
  const title = page.locator(`#discussion-${data.topics.read.id}`);
  await expect(title).toBeFocused();
  const bar = (await page.locator('header.forum-bar').boundingBox())!;
  expect((await title.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
});
```

- [ ] **Step 2: Measure contrast.** Add a test that computes WCAG contrast in four appearances: light, explicit dark, system dark (a `colorScheme: 'dark'` context), and an active package with operator branding. For the last, activate `acme/theme-evidence` and publish a primary colour, as `branding-palettes.spec.ts` does. Measure each element against the nearest opaque ancestor background:

| Element | Minimum contrast |
| --- | --- |
| Read and unread `.discussion-title` | 4.5:1 |
| `.discussion-unread-jump` | 4.5:1 |
| `.chip-new` text on its fill | 4.5:1 |
| Links in `.discussion-lens` | 4.5:1 |
| `.discussion-empty-recovery` links | 4.5:1 |
| `.unread-dot` | 3:1 |

Assert each minimum, and write every pair and its ratio to `docs/evidence/subject-discovery-release-a/contrast-<engine>.json`.

- [ ] **Step 3: Run the candidate's browser evidence.** In Chromium and then in WebKit, run the complete new spec, every spec changed in Tasks 1–4, and the Task 1 baseline list. Start each group from a fresh `prepare.sh` with a cleared rate-limit store. Save the outputs as `storage/cache/release-a/candidate-<engine>.txt`, and compare them with the baselines. Every new failure blocks the release until it is fixed.

- [ ] **Step 4: Write the evidence.**
  - `README.md`:
    - A results table by check and engine, linking the captures.
    - The baseline failures carried forward, unchanged.
    - The contrast summary.
    - Task 3's header measurements: `need` against `room` for each case, which cases wrap, and the no-JavaScript `--topbar-h` values.
    - The closure of ADR 0066's branding palette check.
    - The checks still outstanding on physical devices:
      - iOS Safari and Android Chrome with their software keyboards;
      - the phone header's route lines on both, because `--font-ui` is the platform's system font and the local runs measure Windows fonts;
      - NVDA with a desktop browser;
      - VoiceOver on iOS.
  - `checks.json`: the source and baseline commits, browser and Playwright versions, cases passed per engine, the baseline comparison and the contrast minimums. Task 11 adds the PHPUnit counts and the manifest version.

- [ ] **Step 5: Commit**

```bash
git add tests/browser/subject-discovery-release-a.spec.ts docs/evidence/subject-discovery-release-a
git commit -m "Record Release A browser evidence in Chromium and WebKit"
```

---

## Task 11: Decisions, member documentation and release qualification

**Files:**
- Create: `docs/adr/0069-subject-discovery-release-a.md`
- Modify:
  - `docs/adr/0066-release-4-discovery-and-css-ownership.md` (its Branding palette regression section)
  - `USER.md` (§4.3)
  - `.impeccable/design-full.md` (Layout, Components, and Primary and Secondary tags), its sidecar `.impeccable/design.json`, and the `DESIGN.md` map only if a line it extracts changes
  - `docs/runbooks/phase4-tags-feeds-reputation.md` (What the flags gate)
  - `CHANGELOG.md`
  - `docs/evidence/subject-discovery-release-a/README.md` and `checks.json`
  - `docs/superpowers/README.md` (this plan's row)

- [ ] **Step 1: Write ADR 0069.** Record:
  - Route ownership.
  - The unread lens's scope, its `engagement` gate and the `New topic` rule.
  - The `return` contract, including the writes that keep today's redirects (Decision 9).
  - The empty-state recovery.
  - Decisions 1–8 and 10, including the measured phone header outcome from Task 3.
  - The spec's six deferrals (Part III), restated as follow-ups ADR 0069 keeps open.
  - That success is measured only with the existing telemetry and tables.

  Link the spec, this plan and the evidence README.

- [ ] **Step 2: Close ADR 0066's regression in place.** Start its Branding palette regression section with "Closed by Release A on {date}", and link the branding palette evidence. Keep the original text below as history.

- [ ] **Step 3: Update the documentation.**
  - **`USER.md` §4.3:**
    - Followed tags open the subject page.
    - The top bar has a Discussions route.
    - Explain the Unread lens: what it counts, that unlike the Inbox it includes muted boards and snoozed topics, that it is unavailable without `engagement`, and the `New topic` cue.
    - List the row cues and the `j`/`k` keys.
    - Back links survive replies, edits, deletes and tag changes.
    - Describe the empty-state recovery.
  - **The Forum design guide.** PR #110 refreshed it on 2026-12-09, and `DESIGN.md` is now a map whose sections link into the full guide.
    - In `.impeccable/design-full.md`, Layout (around line 313) now says "Preserve the existing Discussions, Boards, Inbox and Messages routes". The Three-Pane Rule (around line 355) names the three-pane surfaces. Discussions is not one of them, so leave that rule as it is.
    - Discussion rows get the gutter, dot and weight rules, the `New topic` chip, the byline and the private-board lock. The phone header gets the wrapped route line from Decision 8.
    - In the sidecar `.impeccable/design.json`, update `discussionSubjects` and the discussion component entries to match.
    - Rebuild the `DESIGN.md` map with `impeccable design-compact` only if a line it extracts has changed: a `**The … Rule.**` paragraph, or a Do or Don't bullet.
    - Write `design.json` last, or `impeccable doctor` reports `design-sidecar-stale`. If `impeccable doctor` is available, run it and resolve any new findings.
  - **Runbook:** the unread lens needs `engagement`, and the recovery panel's search link needs `search`.
  - **`CHANGELOG.md`:** keep a single `[Unreleased]` section. The top section was `## [Unreleased] - Release 4 phone discovery and CSS modernization` on 2026-12-10.
    - If that section's work has been published (its release is in `config/assets.json` under `deployedReleases`, or its evidence records the deployment), change its heading to its publication date. Then add `## [Unreleased] - Subject discovery Release A` above it.
    - Otherwise, add the Release A bullets at the top of the existing `[Unreleased]` section.
    - Write four bullets: the route and headers, the unread lens and rows, `return` preservation, and the empty states. Each bullet links its decision and evidence.
  - **`docs/superpowers/README.md`:** this plan's last column links ADR 0069 and the evidence.

- [ ] **Step 4: Qualify the final candidate.** Run these in order:
  1. `composer build:forum && composer check:forum`.
  2. `npm run build && npm run check:assets && npm run test:assets`.
  3. The Integration suite, then the Unit suite, using the commands in "Running the checks on this machine".

  Expected: zero failures and zero warnings. Record the versions, counts and manifest version in `checks.json` and the README.

- [ ] **Step 5: Review the branch.** Read `git diff main...HEAD` file by file, and confirm it contains no unrelated changes. Then request a whole-branch review with superpowers:requesting-code-review, and resolve its findings.

- [ ] **Step 6: Commit**

```bash
git add docs USER.md .impeccable/design-full.md .impeccable/design.json CHANGELOG.md   # and DESIGN.md if the map was rebuilt
git status --short   # nothing outside the task's files
git commit -m "Record Release A decisions, documentation and qualification"
```

- [ ] **Step 7: Stop for publication approval.** Merging to `main` publishes the release automatically through Workers Builds and the Cloud Run trigger. Ask the owner to approve the merge, and do nothing further without that approval.

  After approval, follow `docs/runbooks/deployment-cloud-run.md` §3 and §5a. Verify:
  - The Worker version and the Cloud Run revision.
  - Readiness and traffic, and image parity between the service and its jobs.
  - `/healthz`.
  - The live asset bytes against the manifest, including retained releases (ADR 0041).
  - The changed routes: `/discussions`, `/tags/{slug}?unread=1`, and a topic opened with `?unread=1&return=…`.

  Record the deployed asset version with `npm run assets:record-release -- <version>` in the next planned change, never in a commit made only for proof.
