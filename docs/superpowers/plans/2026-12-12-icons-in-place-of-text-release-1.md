# Icons in place of repeated words, release 1 (topic rows): implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every topic row (Discussions, tag pages, board pages, the Inbox) says replies, time, author, pinned, locked, status and inclusion reason with a mark where it used words, and ends on a phone with one closing line.

**Architecture:** Five small partials carry the marks so each idea is drawn in one place: `row_count`, `row_time`, `topic_status_chip`, `inbox_reason`, and the pin and lock marks built once in `thread_row.php`. A phone regroups each row's existing elements with `display: contents` and a grid; no content is printed twice. Wide-screen geometry changes only where the spec says.

**Tech Stack:** PHP 8.2+ templates, the Forum CSS builder (`resources/forum/` to `public/assets/*.css`), Vite asset build (`npm run build`), Fluent icons through `resources/icons/` and `bin/build-icons.php`, PHPUnit, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-12-icons-in-place-of-text-design.md`

**Executed** 2026-12-13 on pull request #118, whose description lists every ruling made against a step. Two steps below were corrected afterwards: the `replies` registry name moves from Task 2 to Task 4, where the first template draws it (the icon builds refuse an icon nothing draws), and Task 7's target check follows the owner's shorter Discussions rows (ADR 0072).

## Global Constraints

- One mark per idea. Registry names: `replies` (Comment), `pin`, `lock`, `solved`, `needs-answer` (Question Circle), `decision` (Gavel), `archived` (Archive), `assigned` (Person Arrow Right), `mention`, `reply`, `bell`, `number-symbol`, `tag`, `commend-star`.
- Every word removed from sight stays in the accessibility tree once. No content is printed twice for breakpoints.
- Short times: `now`, `{n}m`, `{n}h`, `{n}d`, `{n}w`, `{n}mo`, `{n}y`. The long form stays for screen readers; the full date stays in `title`.
- A row mark that stands for a word is 16 px. A mark inside a pill is `1em`. Neither follows `--icon-size`.
- Phone breakpoints stay where they are: Discussions to 767 px, board rows to 680 px, Inbox rows to 760 px.
- Board rows state status once, in `.thread-row-status`.
- Not in this release: search results, profile activity rows, the rail, menus, headers, the console, and the unused `default` row presentation.
- Icons only through `partials/icon` and the registry. Artwork from `@fluentui/svg-icons` 1.1.341. New names follow ADR 0060 item 3.
- Styles are edited in `resources/forum/` and built; generated files are never hand-edited. State the intended rules (spec, "Intended style rules") before editing styles.
- Commands in a root container: `vendor/bin/phpunit …` (not `composer test`), `php bin/build-forum-css.php`, `php bin/build-icons.php`, `php bin/build-icon-catalogue.php`, `npm run build`.
- Browser specs run from `tests/browser` with an uncommitted wrapper config that sets `use.launchOptions.executablePath: '/opt/pw-browsers/chromium'`, with `RB_EVIDENCE_DIR` set and `--trace off`.

## Review Focus

1. **A long author name on a 320 px phone.** The closing line truncates the name; the count and time stay on screen and the page does not scroll sideways. Test in Task 7 (`row-marks.spec.ts`, "a long name and a large count fit").
2. **A four- or five-digit reply count.** It fits the closing line on a phone and the 5.5rem Replies column on a wide screen without wrapping. Same test.
3. **Times at the edges of a unit and in the future.** 59 s is `now`, 60 s is `1m`, 7 days is `1w`, 35 days is `1mo`, 365 days is `1y`; a timestamp a few seconds ahead of the server clock is `now`; an empty or unreadable value prints nothing. Test in Task 2 (`ShortDatetimeTest`).
4. **One reply.** A screen reader hears "1 reply", not "1 replies". Test in Task 2 (`RowPartialsTest`).
5. **The Inbox row menu opened without JavaScript on a phone.** It takes its own full-width line below the row and stays inside the viewport. Test in Task 7.

---

### Task 1: Record the live asset release

The live site serves asset release `c2fc2ad02e7bd483`, verified on 2026-12-12: all 11 files of that release answer 200 from the live host with the manifest's SHA-256, and the live home page links them. `config/assets.json` does not list it under `deployedReleases`, so the next deployment would drop its files. The runbook (`docs/runbooks/deployment-cloudflare.md`, "Release overlap") says to record it before the next release, and the command only works while the sources still build that version.

**Files:**
- Modify: `config/assets.json`, `public/assets/dist/` (generated)

- [ ] **Step 1:** With a clean tree at the baseline, run `npm run assets:record-release -- c2fc2ad02e7bd483`. Expected: "Recorded deployed asset release c2fc2ad02e7bd483."
- [ ] **Step 2:** Run `npm run check:assets`. Expected: "Generated assets and manifest are current." `deployedReleases` now starts with `c2fc2ad02e7bd483` and holds three versions.
- [ ] **Step 3:** Commit `config/assets.json` and `public/assets/dist` (and `.build/static` only if tracked).

### Task 2: Short times and the count mark

**Files:**
- Modify: `src/Support/helpers.php`
- Create: `templates/partials/row_time.php`, `templates/partials/row_count.php`
- Test: `tests/Unit/Support/ShortDatetimeTest.php`, `tests/Unit/Core/RowPartialsTest.php`

**Interfaces:**
- Produces: `short_datetime(?string $utcDateTime): string`.
- Produces: `partials/row_time` with `at` (UTC datetime string). Output: `<time class="row-time" datetime="{iso_datetime}" title="{human_datetime}"><span aria-hidden="true">{short_datetime}</span><span class="sr-only">{relative_datetime}</span></time>`; nothing when `at` is empty.
- Produces: `partials/row_count` with `icon` (registry name), `count` (int), `noun` (already singular or plural). Output: `<span class="row-count" title="{count} {noun}">{icon}<span class="row-count-n">{count}</span><span class="row-count-noun"> {noun}</span></span>`. Callers write the literal `'icon' => 'replies'` so `IconsTest` sees the name.

- [ ] **Step 1: Write the failing tests.**

`ShortDatetimeTest` (plain PHPUnit `TestCase`; build inputs with `gmdate('Y-m-d H:i:s', time() - $seconds)`):

```php
public function test_each_unit_has_a_short_form(): void
{
    $ago = static fn (int $s): string => gmdate('Y-m-d H:i:s', time() - $s);
    self::assertSame('now', short_datetime($ago(5)));
    self::assertSame('2m', short_datetime($ago(150)));
    self::assertSame('3h', short_datetime($ago(3 * 3600 + 300)));
    self::assertSame('1d', short_datetime($ago(86400 + 3600)));
    self::assertSame('6d', short_datetime($ago(6 * 86400 + 3600)));
    self::assertSame('1w', short_datetime($ago(7 * 86400 + 3600)));
    self::assertSame('4w', short_datetime($ago(34 * 86400 + 3600)));
    self::assertSame('1mo', short_datetime($ago(35 * 86400 + 3600)));
    self::assertSame('12mo', short_datetime($ago(364 * 86400 + 3600)));
    self::assertSame('1y', short_datetime($ago(365 * 86400 + 3600)));
}

public function test_the_edges_and_bad_input(): void
{
    $ago = static fn (int $s): string => gmdate('Y-m-d H:i:s', time() - $s);
    self::assertSame('now', short_datetime($ago(-30)));   // a clock a little ahead
    self::assertSame('1m', short_datetime($ago(65)));
    self::assertSame('', short_datetime(null));
    self::assertSame('', short_datetime(''));
    self::assertSame('', short_datetime('not a date'));
}

public function test_the_long_form_is_unchanged(): void
{
    $ago = static fn (int $s): string => gmdate('Y-m-d H:i:s', time() - $s);
    self::assertSame('just now', relative_datetime($ago(5)));
    self::assertSame('2 minutes ago', relative_datetime($ago(150)));
    self::assertSame('yesterday', relative_datetime($ago(86400 + 3600)));
    self::assertSame('6 days ago', relative_datetime($ago(6 * 86400 + 3600)));
    self::assertSame('1 week ago', relative_datetime($ago(7 * 86400 + 3600)));
    self::assertSame('1 month ago', relative_datetime($ago(35 * 86400 + 3600)));
    self::assertSame('1 year ago', relative_datetime($ago(365 * 86400 + 3600)));
}
```

`RowPartialsTest` (model: `tests/Unit/Core/SharedConsolePartialsTest.php`; render with `new View(templates)` and query with `DOMXPath`):

```php
public function test_a_count_is_one_number_one_hidden_noun_and_one_mark(): void
// partial('partials/row_count', ['icon' => 'comment', 'count' => 2, 'noun' => 'replies'])
// (the partial is generic over its icon; `replies` is registered in Task 4)
// - one <span class="row-count"> whose title is "2 replies"
// - exactly one svg with class "icon icon-comment" and aria-hidden="true"
// - string(.row-count-n) === '2'; string(.row-count-noun) === ' replies'
// - normalize-space of the whole element === '2 replies'

public function test_one_reply_is_singular_for_a_screen_reader(): void
// count 1, noun 'reply' -> normalize-space === '1 reply', title "1 reply"

public function test_a_time_is_short_for_the_eye_and_long_for_a_screen_reader(): void
// partial('partials/row_time', ['at' => gmdate('Y-m-d H:i:s', time() - 150)])
// - time.row-time with datetime = iso_datetime(at) and title = human_datetime(at)
// - span[@aria-hidden="true"] === '2m'; span[@class="sr-only"] === '2 minutes ago'
// - empty 'at' renders ''
```

- [ ] **Step 2:** Run `vendor/bin/phpunit tests/Unit/Support/ShortDatetimeTest.php tests/Unit/Core/RowPartialsTest.php`. Expected: errors for the undefined function and missing templates.
- [ ] **Step 3:** Implement `short_datetime()` beside `relative_datetime()`. Both read one private bucket function, so the two can never disagree about a unit; `relative_datetime()`'s output does not change.
- [ ] **Step 4:** Create the two partials.
- [ ] **Step 5:** Run the two test files plus `tests/Unit/Support/IconsTest.php tests/Unit/Support/IconCatalogueTest.php`. Expected: pass.
- [ ] **Step 6:** Commit.

### Task 3: Status and reason marks

**Files:**
- Create: `templates/partials/topic_status_chip.php`, `templates/partials/inbox_reason.php`
- Create: `resources/icons/fluent/question_circle_{16,20}_regular.svg`, `resources/icons/fluent/person_arrow_right_{16,20}_regular.svg` (from `https://cdn.jsdelivr.net/npm/@fluentui/svg-icons@1.1.341/icons/`)
- Modify: `resources/icons/icons.json`, `resources/icons/catalogue.json`, generated icon set and catalogue
- Modify: `src/Repository/ThreadUserRepository.php` (`annotateForYouReasons()`)
- Test: `tests/Unit/Core/RowPartialsTest.php`, `tests/Integration/Core/AppThreadStateTest.php`

**Interfaces:**
- Produces: `partials/topic_status_chip` with `status` (string). Nothing for `open`. Otherwise `<span class="chip {class}">{icon}{label}</span>` from this table, with `'icon' => '…'` literals in the partial:

| status | class | label | icon |
|---|---|---|---|
| `solved` | `chip-solved` | Solved | `solved` |
| `needs_answer` | `chip-needs` | Needs answer | `needs-answer` |
| `decision_made` | `chip-decision_made` | Decision | `decision` |
| `archived` | `chip-archived` | Archived | `archived` |
| anything else | `chip-{slug}` | the value, first letter upper, underscores as spaces | none |

- Produces: `partials/inbox_reason` with `kind`, `label`, `direct` (bool). Nothing when `label` is empty or `kind` is `starred`. Otherwise `<span class="chip chip-reason[ is-direct]">{icon}{label}</span>`. Kinds and icons: `assigned` → `assigned`, `mention` → `mention`, `reply` → `reply`, `watched_topic` → `bell`, `watched_board` → `bell`, `followed_board` → `number-symbol`, `followed_tag` → `tag`. An unknown kind prints the label without a mark.
- Produces: each For You row carries `for_you_reason_kind` (one of the kinds above, `starred`, or `''`), set wherever `for_you_reason` is set.
- Produces: registry names `needs-answer` (`question_circle`), `decision` (`gavel`), `archived` (`archive`), `assigned` (`person_arrow_right`), each sizes 16 and 20, regular.

- [ ] **Step 1: Write the failing tests.** In `RowPartialsTest`:

```php
public function test_each_workflow_state_keeps_its_word_and_gains_its_mark(): void
// for [solved, 'chip chip-solved', 'Solved', 'icon-solved'], [needs_answer, 'chip chip-needs', 'Needs answer', 'icon-needs-answer'],
//     [decision_made, 'chip chip-decision_made', 'Decision', 'icon-decision'], [archived, 'chip chip-archived', 'Archived', 'icon-archived']:
// one span with that class; normalize-space === the label; exactly one svg whose class contains the icon class
// 'open' renders ''; 'under_review' renders <span class="chip chip-under_review">Under review</span> with no svg

public function test_a_reason_leads_with_its_mark_and_a_starred_reason_prints_nothing(): void
// ['reply', 'Replies to your topic', true]  -> class "chip chip-reason is-direct", one svg.icon-reply, text 'Replies to your topic'
// ['followed_tag', 'Because you follow conduct', false] -> class "chip chip-reason", one svg.icon-tag
// ['watched_board', 'Watched board', false] -> svg.icon-bell;  ['assigned', 'Assigned to you', true] -> svg.icon-assigned
// ['starred', 'Starred by you', false] -> ''   ;   ['', '', false] -> ''
```

In `AppThreadStateTest`, beside the existing `for_you_reason` assertions (the mention and reply tests): `self::assertSame('mention', $rows[0]['for_you_reason_kind']);` and `self::assertSame('reply', $rows[0]['for_you_reason_kind']);`.

- [ ] **Step 2:** Run both files. Expected: fail (missing templates, missing key).
- [ ] **Step 3:** Fetch the four SVGs, add the four registry names and catalogue jobs, build the icon set and the catalogue. Update the `solved` and `check` jobs in `catalogue.json` when Task 5 moves the board's Solved pill (re-read every job whose uses change).
- [ ] **Step 4:** Create the two partials and set `for_you_reason_kind` in `annotateForYouReasons()`.
- [ ] **Step 5:** Run the two test files plus `IconsTest` and `IconCatalogueTest`. Expected: pass.
- [ ] **Step 6:** Commit.

### Task 4: Discussions and tag-page rows

**Files:**
- Modify: `templates/partials/thread_row.php` (the `discussion` presentation, and the shared head: `$titleMarks`, the status chip)
- Modify: `resources/icons/icons.json`, `resources/icons/catalogue.json`; generated `src/Support/IconSet.php`, `docs/design-system/icon-catalogue.html`
- Modify: `resources/forum/application/discovery.css` (layout), `resources/forum/discovery.css` (presentation), generated CSS and assets
- Test: `tests/Integration/Core/AppDiscussionLensTest.php`

**Interfaces:**
- Consumes: `row_count`, `row_time`, `topic_status_chip`.
- Produces: registry name `replies` (`"fluent": "comment", "sizes": [16, 20]`).
- Produces (shared head of `thread_row.php`): `$titleMarks`, HTML for `<span class="thread-mark is-pinned" role="img" aria-label="Pinned" title="Pinned">{pin}</span>` and the same for `is-locked` / "Locked" / `lock`, empty when neither applies. Tasks 5 and 6 print it.
- Produces markup:

```html
<li class="discussion-row …" data-discussion-id="N">
  <div class="discussion-subject">
    <div class="discussion-headline">[dot]<a class="discussion-title" …>Title</a> {titleMarks} [chip-new] {topic_status_chip}</div>
    <div class="discussion-meta">
      <span class="discussion-where">[board link] [two tags] [+N]</span>   <!-- omitted when empty -->
      <span class="discussion-author"><span class="sr-only">by </span>Name</span>
    </div>
  </div>
  <span class="discussion-replies">{row_count}[ unread jump link, unchanged]</span>
  <span class="discussion-activity">[label as today]{row_time}</span>
</li>
```

- [ ] **Step 1: Write the failing tests** in `AppDiscussionLensTest`:
  - Update the dot assertion to `…/div[@class="discussion-subject"]/div[@class="discussion-headline"]/span[1][@class="unread-dot" and @aria-hidden="true"]`.
  - New `test_rows_say_replies_time_and_state_with_marks()`: a topic made pinned, locked and solved, last post 150 s ago. On `/discussions`: `normalize-space` of `.discussion-replies` is `0 replies`; one `svg` with class `icon icon-replies` inside it; `string(.discussion-activity/time/span[@aria-hidden="true"])` is `2m` and its sibling `sr-only` is `2 minutes ago`; the headline holds `span.thread-mark.is-pinned[@role="img"][@aria-label="Pinned"]` and the same for Locked; no `chip-pinned` or `chip-locked` in the row; `span.chip.chip-solved` has text `Solved` and one `svg` of class `icon-solved`; `string(.discussion-author)` is `by {name}` with `by ` inside a `sr-only` span; `.discussion-where` is a child of `.discussion-meta` and holds the board link.
- [ ] **Step 2:** Run the file. Expected: the new test and the dot assertion fail.
- [ ] **Step 3:** Change the template. Add `replies` to `icons.json` and a job line to `catalogue.json` ("How many replies a topic has, on a topic row."), and run `php bin/build-icons.php` and `php bin/build-icon-catalogue.php`, now that a template draws it.
- [ ] **Step 4:** Run the file. Expected: pass.
- [ ] **Step 5: Styles.** Rules as the spec states them. In `application/discovery.css`: move the dot's positioning context and the 44 px target selectors to the new wrappers; to 767 px make `.discussion-subject` and `.discussion-meta` `display: contents`, the row `minmax(0, 1fr) auto auto`, headline and where spanning the row, author in column one with an ellipsis, and drop `.discussion-activity`'s inline-start padding; from 768 px make `.discussion-where` `display: contents`, hide the replies mark, and point the hidden-noun rule at `.row-count-noun` (it must stop matching `.discussion-replies > span`). In `discovery.css`: the shared row-mark block (`.row-count`, `.row-count-noun`, `.thread-mark`, pill marks) and removal of the phone hairline. Then `php bin/build-forum-css.php` and `npm run build`.
- [ ] **Step 6:** Run `vendor/bin/phpunit tests/Unit/Core/ForumRuntimeAssetTest.php tests/Integration/Core/AppForumRuntimeTest.php tests/Integration/Core/AppDiscussionLensTest.php` and look at `/discussions` and a tag page at 390 and 1440 px. Expected: tests pass; the phone shows the closing line; the wide row keeps its columns.
- [ ] **Step 7:** Commit.

### Task 5: Board rows

**Files:**
- Modify: `templates/partials/thread_row.php` (the `board` presentation)
- Modify: `resources/forum/application/shell-and-features.css` (board row blocks), `resources/forum/discovery.css` if presentation needs it, generated CSS and assets
- Modify: `resources/icons/catalogue.json` (`check` and `solved` jobs)
- Test: `tests/Integration/Core/AppBoardIdentityDesignTest.php`

**Interfaces:**
- Consumes: `$titleMarks`, `row_count`, `row_time`, `topic_status_chip`.
- Produces markup: `.thread-title-line` holds the title link then `$titleMarks`; `.thread-meta-author` is `<span class="sr-only">by </span>Name`; `.thread-row-status` holds `topic_status_chip` (still emitted when empty, still the only status in the row); `.thread-row-activity` holds `row_count` then `row_time` (the `thread-row-replies` class goes).

- [ ] **Step 1: Update and add the failing tests** in `AppBoardIdentityDesignTest`:
  - `test_board_rows_keep_one_left_edge_and_lead_with_the_title`: replace the reply assertions with: exactly one `class="row-count"` in the body; it contains one `row-count-n` of `0` and one `row-count-noun` of ` replies`; no `thread-row-replies`; no `<span class="sr-only">0 replies</span>`. Replace the time regex with `/<time class="row-time" datetime="[^"]+" title="[^"]+UTC"><span aria-hidden="true">[^<]+<\/span><span class="sr-only">[^<]+<\/span><\/time>/`.
  - Where the first test counts `0 replies`, count `class="row-count"` instead.
  - `test_board_rows_state_status_once_in_its_own_column`: the pinned mark is `<span class="thread-mark is-pinned" role="img" aria-label="Pinned" title="Pinned">` and the row prints no visible word "Pinned" (strip tags from the row and assert it lacks `Pinned`); the solved pill holds one `icon-solved` mark and no `icon-check`.
- [ ] **Step 2:** Run the file. Expected: those assertions fail.
- [ ] **Step 3:** Change the template; update the two catalogue jobs; rebuild the catalogue.
- [ ] **Step 4:** Run the file plus `IconCatalogueTest`. Expected: pass.
- [ ] **Step 5: Styles.** Above 680 px: `.thread-row-activity` one line, count then time, right-aligned; marks 16 px; pill mark `1em`. To 680 px: `.thread-row-main` `display: contents`; areas `"gutter mono title title star" "gutter mono tags status status" "gutter mono byline activity activity"` (and the flat variant without `mono`); status right-aligned; byline and activity centred on one line. Build.
- [ ] **Step 6:** Run the runtime asset tests and look at a board page at 390, 681 and 1440 px, with and without avatars. Expected: one status pill per row at every width; the activity column does not shift between rows on a wide screen.
- [ ] **Step 7:** Commit.

### Task 6: Inbox rows

**Files:**
- Modify: `templates/partials/thread_row.php` (the `inbox` presentation)
- Modify: `resources/forum/application/shell-and-features.css` (Inbox row blocks), generated CSS and assets
- Test: `tests/Integration/Core/AppInboxRemediationTest.php`

**Interfaces:**
- Consumes: `$titleMarks`, `inbox_reason`, `topic_status_chip`, `row_count`, `row_time`.
- Produces markup: `.thread-title-line` holds the title, then `$titleMarks`, then `.thread-row-chips` with the reason pill and the status pill (the chips span is not printed when both are absent; no `chip-pinned` or `chip-locked`). `.thread-meta` holds the board link, `<span><span class="sr-only">by </span>Name</span>`, `row_count`, `row_time`, then commends and asides as today.

- [ ] **Step 1: Write the failing tests** in `AppInboxRemediationTest`:
  - In `test_only_a_direct_call_wears_the_gold_reason_cue`: the direct pill holds one `svg` of class `icon-mention`; the quiet pill holds one of class `icon-bell`. Text assertions stay.
  - New `test_a_starred_topic_prints_no_reason_pill()`: a reader stars a topic; in For You that row has no `chip-reason` and its star control is pressed.
  - New `test_inbox_rows_say_replies_and_time_with_marks()`: the row's `.thread-meta` holds one `row-count` reading `0 replies` to a screen reader, one `time.row-time`, and `by ` only inside `sr-only`; `textContent` of the row still matches `/\d+\s+repl/` (the reading-pane spec reads the count that way).
- [ ] **Step 2:** Run the file. Expected: fail.
- [ ] **Step 3:** Change the template.
- [ ] **Step 4:** Run the file. Expected: pass.
- [ ] **Step 5: Styles.** Marks join the title line after the title (same flex order as the chips). To 760 px the row takes the grid the reading-pane layout already uses: columns `44px 7px minmax(0, 1fr) 44px 44px`, areas `"select dot head head head" "select dot snip snip snip" "select dot meta star menu"`, `.thread-row-main` `display: contents`; the no-JS open menu moves to row 4. Build.
- [ ] **Step 6:** Run the runtime asset tests and the Inbox test file; look at `/inbox` at 390, 1100 and 1440 px (pane open and closed). Expected: star and menu beside the details on a phone; wide rows unchanged apart from their words.
- [ ] **Step 7:** Commit.

### Task 7: Browser evidence and the specs that pinned the old words

**Files:**
- Create: `tests/browser/row-marks.spec.ts`
- Modify: `tests/browser/release-4-discovery.spec.ts` (measure `.discussion-headline` below 768 px), `tests/browser/subject-discovery-release-a.spec.ts` (measure `.row-count`, not the cell's first node), `tests/browser/forum-inbox-remediation.spec.ts` (a mark in each reason pill; the pinned mark and status pill), `tests/browser/fluent-icons.spec.ts` (pill mark size), and any other spec the run shows pinned to the old words
- Create: `docs/evidence/icons-in-place-of-text-release-1/README.md` and screenshots

- [ ] **Step 1: Write `row-marks.spec.ts`** (fixture `tests/browser/forum-inbox-fixture.php`, member `erestor@retro.test`, model `fluent-icons.spec.ts`):
  - *the closing line*: at 390 px on `/discussions`, a board page and `/inbox`, the author, the count and the time of the first row share one line (vertical centres within 6 px), the count is right of the author, and nothing scrolls sideways.
  - *a long name and a large count fit*: at 320 px, set the first row's author text to a 60-character name and its count to `12345` in the page; the count's right edge stays inside the viewport, the row is no wider than the list, and the page does not scroll sideways. At 1440 px the count stays on one line inside the Replies column.
  - *targets*: at 390 px the Discussions unread link, board link and tag are at least 44 by 44 px and do not overlap; the Inbox star and row menu are at least 44 by 44 px. *Amended 2026-12-13 (ADR 0072):* the owner chose shorter Discussions rows, so those three links are at least 24 px and under 44 px, and still touch neither each other nor the title.
  - *marks keep their size*: with Icon size Larger and Standard, `.row-count .icon` is 16 px and a pill mark equals the pill's font size; the bell in the top bar still grows.
  - *the Inbox menu without JavaScript*: a context with JavaScript off at 390 px; open the first row's menu; its panel is inside the viewport and below the row's details.
  - *contrast*: in light and dark, the pinned mark and the count mark reach 3:1 against the row.
  - Screenshots at 390 and 1440 px, light and dark, of Discussions, a board page and the Inbox.
- [ ] **Step 2:** Prepare the browser database and run the new spec plus the specs listed above. Fix the product for any real defect; update an old assertion only where the spec changed the contract, and say which in the evidence README.
- [ ] **Step 3:** Run every spec that touches rows (`release-4-discovery`, `subject-discovery-release-a`, `topic-row-consolidation`, `forum-inbox-remediation`, `inbox-reading-hardening`, `fluent-icons`, `forum-refinement`, `conversation-mentions`, `board-index-*`) on both projects. Expected: pass.
- [ ] **Step 4:** Write the evidence README (what was run, where, the numbers measured) and commit it with the screenshots and spec changes.

### Task 8: Records and the release check

**Files:**
- Create: `docs/adr/0072-icons-in-place-of-repeated-words.md`
- Modify: `CHANGELOG.md`, `DESIGN.md`, `.impeccable/design-full.md` and `.impeccable/design.json` where they describe row marks, `docs/superpowers/README.md`, `docs/adr/` index if one exists

- [ ] **Step 1:** Write ADR 0072: the rule, the marks, the sizes, what release 1 changed, and what it amends (ADR 0027 decisions 5 and 7; ADR 0029 decision 1's reason pill and the starred reason; ADR 0060's row-mark sizes). Link the spec, the plan and the evidence.
- [ ] **Step 2:** Add the CHANGELOG entry, the design-system notes and the two index rows.
- [ ] **Step 3:** Run `php bin/build-forum-css.php --check`, `php bin/build-icons.php --check`, `php bin/build-icon-catalogue.php --check`, `npm run check:assets`, then the full suite once: `vendor/bin/phpunit`. Expected: all current; the suite passes.
- [ ] **Step 4:** Commit, push the branch and open a draft pull request.
