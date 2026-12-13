# Icons in place of repeated words, release 3 (topic and board headers): implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A topic's header states its standing, its counts and the reader's watch with the same marks the lists and menus use, a board's header marks its access and archive, and the two header disclosures turn the set's chevron instead of the browser's triangle.

**Architecture:** One new partial, `partials/topic_status_mark`, holds the map from a topic's status to its mark and is drawn by the row's pill, the header's pill and Topic tools, so the three cannot drift. A second, `partials/watch_mark`, draws the bell or the bell-off for a watch frequency, in the Topic tools button and the drawer. The byline reuses release 1's `partials/row_count`, and marks beside a word reuse release 2's `.label-mark`. One new class, `.disclosure-chevron`, turns the header disclosures' chevron as Topic tools turns its own.

**Tech Stack:** PHP 8.2+ templates, the Forum CSS builder (`resources/forum/` to `public/assets/*.css`), Vite asset build (`npm run build`), Fluent icons through `resources/icons/` and `bin/build-icons.php`, PHPUnit, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-12-icons-in-place-of-text-design.md` (The rule, items 1, 3 and 4; The marks; Releases 2 to 4, item 3). Releases 1 and 2 are recorded in ADR 0072.

## Global Constraints

- **A workflow state keeps its word and gains its mark inside the pill** (spec, The rule 3). **On the topic's own page a known mark sits beside its word** (The rule 4). **A repeated count is a mark and a number**, the noun kept for screen readers (The rule 1).
- **One mark per idea**, from the table below. Registry names follow ADR 0060 item 3. A name enters `icons.json` in the task whose template first draws it: `bin/build-icons.php` refuses an unreferenced source file, and `IconsTest` refuses a name nothing draws.
- Every mark this release adds is decorative (`aria-hidden`, the partial's default): each sits beside its word, or beside its number with the noun kept in the markup. No accessible name changes, and the topic's `h1` stays the title alone.
- Pill marks are `1em` and count marks 16 px, whatever the icon size (ADR 0060 item 6). Marks beside a word or value take `.label-mark` and follow `--icon-size` (16 px, or 20 px under Larger icons).
- No content is printed twice for a breakpoint.
- Targets stay: the participants and Board details summaries at least 44 px tall, Topic tools rows 44 px, the Topic tools and Star buttons as they are. Nothing scrolls sideways at 320, 390, 768 or 1440 px.
- Icons only through `partials/icon` and the registry. Artwork from `@fluentui/svg-icons` 1.1.341: `https://cdn.jsdelivr.net/npm/@fluentui/svg-icons@1.1.341/icons/<slug>_<size>_<style>.svg`.
- Styles are edited in `resources/forum/` and built; generated files are never hand-edited. The intended rules are stated below, before any style is edited.
- Commands in a root container: `vendor/bin/phpunit …` (not `composer test`), `php bin/build-forum-css.php`, `php bin/build-icons.php`, `php bin/build-icon-catalogue.php`, `npm run build`, `npm run check:assets`.
- Browser specs run from `tests/browser` with an uncommitted wrapper config that sets `use.launchOptions.executablePath: '/opt/pw-browsers/chromium'`, with `RB_EVIDENCE_DIR` set and `--trace off`.

## The marks

| Where | Mark (Fluent) | Registry name |
|---|---|---|
| Header pill: Pinned | Pin, Filled | `pin` |
| Header pill: Locked | Lock Closed | `lock` |
| Header pill and Topic tools: Open | Circle | `open` (new) |
| Header pill and Topic tools: Needs answer, Solved, Decision made, Archived | Question Circle, Checkmark Circle, Gavel, Archive | `needs-answer`, `solved`, `decision`, `archived` |
| Byline: replies | Comment | `replies` |
| Byline: participants | People | `users` |
| Topic tools button and Your watch: Instant, Daily | Alert | `bell` |
| Topic tools button and Your watch: Off | Alert Off | `bell-off` |
| Topic tools: Snooze until tomorrow | Clock | `snooze` |
| Topic tools: Show in Inbox | Eye | `eye` |
| Board access: Public | Globe | `public` (new) |
| Board access: Private | Lock Closed | `lock` |
| Board access: Hidden | Eye Off | `hidden` |
| Board status: Archived | Archive | `archived` |
| Participants, Board details | Chevron Right, turned down when open | `chevron-right` |

## Rulings made while planning (my calls; list them in the pull request)

1. **Open gets a mark in the header and in Topic tools**: Fluent's Circle under a new name, `open`, so every state pill in the header carries one, and the ring reads as the family the solved check and the question mark complete. Rows still print nothing for an open topic (release 1).
2. **One status-to-mark map, `partials/topic_status_mark`**, drawn by the row pill, the header pill and Topic tools. The header's note "a word and a colour, no glyph" goes: the header and the drawer state one status with one word and one mark, which is what that note was protecting.
3. **The watch bell sits in the Topic tools button's tail and in the drawer's Your watch summary**, Alert for Instant and Daily and Alert Off for Off. The three watch choices stay words, since each would draw the same bell. On a phone the tail stays hidden, as today.
4. **Topic tools' Inbox controls take the marks release 2 gave them in the Inbox**: Snooze until tomorrow leads with `snooze`, and the Show in Inbox switch is drawn with `mark`. Release 2 left them here (its ruling 4); its assertion that Topic tools draws the switch bare changes.
5. **The board's access mark sits beside its word and is decorative**: Public draws the globe, Private the lock and Hidden the eye-off, the marks the rail names for the same boards; Archived draws the archive mark. The facts keep their `dt` and `dd` register.
6. **The participants and Board details disclosures** drop the browser's triangle for the set's Chevron Right after their words, turned 90° when open, as Topic tools' rows are. The other disclosures on these pages keep what they have.
7. **Kept as words:** the typed `#` in board headings, breadcrumbs and rows (the question release 2 left open: it is a character of the name and is read with it, and the rail already draws the Number Symbol before every board); View answer; Follow board and Following; Mark all read; the watch choices; Status history; the board's post and topic counts; the byline's "Opened by" and date; and the byline's Inbox note ("Until …"), which the Inbox row's note also prints without a mark.

## Intended style rules

Stated before any style is edited, as AGENTS.md asks.

- Header pills: `:is(.thread-state-chip, .thread-status-chip) > .icon { flex: none; inline-size: 1em; block-size: 1em; margin-inline-end: var(--space-1); }`, in the chip's own ink, beside the row chips' rule in `theme.css`.
- The byline's count and the participants count are `.row-count` exactly as rows draw it (16 px mark, the number, the noun clipped from sight); the count keeps the byline's baseline.
- The watch tail: `.topic-tools-watch { display: inline-flex; align-items: center; gap: var(--space-1); }`, its mark `1em` square and `flex: none`. The phone rule that hides the tail is unchanged.
- Topic tools values that carry a mark (Your watch, Status, in a summary or the static row): `.topic-tools-value { display: inline-flex; align-items: center; justify-content: flex-end; gap: var(--space-1); }`; their mark is a `.label-mark`.
- Topic tools' Inbox controls: the release 2 rule that lays a menu button with a `.label-mark` out as two columns (mark, label) and the switch as three (mark, label, track) also applies inside `.topic-tools-section-body`, so Snooze's label and the switch's label start at one offset and the track keeps the end.
- Board facts: `.board-view .board-identity-facts dd { display: flex; align-items: center; justify-content: flex-end; gap: var(--space-1); }`, and `justify-content: flex-start` at 680 px and below, where the facts are left-aligned.
- Header disclosures: `:is(.thread-participants-rule, .board-details) > summary { display: flex; align-items: center; gap: var(--space-1); list-style: none; }`, no `::-webkit-details-marker`; `.disclosure-chevron { flex: none; inline-size: var(--icon-size); block-size: var(--icon-size); color: var(--text-muted); }`; `details[open] > summary > .disclosure-chevron { transform: rotate(90deg); }`. The summaries keep `min-block-size: 44px`.
- No new tokens.

## Review Focus

1. **A 320 px phone with a four-digit reply count and the Inbox note in the byline.** The byline wraps as text, each count stays whole beside its mark, the participants summary stays at least 44 px tall, and nothing scrolls sideways. Test in Task 7 ("a long byline").
2. **A wide screen without JavaScript.** The script that opens the participants disclosure is absent, so its summary shows with its chevron, opens to the roster and turns its chevron; Board details does the same. Test in Task 7 ("disclosures without scripts").
3. **Larger icons.** Marks beside words (board access, Topic tools' values, Snooze, the switch) grow to 20 px while pill marks stay `1em` and count marks 16 px, and the board facts and drawer rows keep their alignment. Test in Task 7 ("larger icons").
4. **An open topic that is neither pinned nor locked, on a phone.** The chips row stays hidden there, as today (`.thread-study-chips:not(:has(> :not(.is-open)))`); on a wide screen the Open pill shows its circle. Test in Task 2 (the Open pill's mark) and Task 7 (the phone hides the row).
5. **The Topic tools button's watch tail when the button wraps** (signed in, watching Instant, at 800 px and under 200% text). The bell stays on its word's line and the button stays inside the facts row. Test in Task 7 ("the watch tail").

---

### Task 1: Record the live asset release

Release 2 merged as `05ad9af` and the live site has served its asset release `ea6a752177bd597b` since 10:36 UTC on 2026-12-13. `config/assets.json` does not list it under `deployedReleases` yet, so the next deployment would drop its files (ADR 0041). The record command only works while the sources still build that version, so this runs first, on a clean tree at `05ad9af`.

**Files:**
- Modify: `config/assets.json`, `public/assets/dist/` (generated)

- [ ] **Step 1:** For every file of release `ea6a752177bd597b` in `config/assets.json`, fetch its URL from `https://forum.candidary.online` and compare its SHA-256 with the manifest's. Expected: every file answers 200 with the manifest's hash, and the live home page links the release's stylesheets.
- [ ] **Step 2:** Run `npm run assets:record-release -- ea6a752177bd597b`, then `npm run check:assets`. Expected: "Recorded deployed asset release ea6a752177bd597b." and "Generated assets and manifest are current."; `deployedReleases` is `ea6a752177bd597b`, `0202792f3c1cd9c2`, `c2fc2ad02e7bd483`.
- [ ] **Step 3:** Commit `config/assets.json` and `public/assets/dist`.

### Task 2: The status mark and the header's pills

**Files:**
- Create: `templates/partials/topic_status_mark.php`
- Modify: `templates/partials/topic_status_chip.php`, `templates/thread.php` (the standing chips and the header's note), `templates/partials/thread_tools.php` (Status)
- Modify: `resources/icons/icons.json`, `resources/icons/catalogue.json`, `resources/icons/fluent/` (`circle_{16,20}_regular.svg`); generated `src/Support/IconSet.php`, `docs/design-system/icon-catalogue.html`
- Modify: `resources/forum/theme.css`, `resources/forum/application/shell-and-features.css` (the Topic tools block), generated CSS and assets
- Test: `tests/Integration/Core/AppHeaderMarksTest.php` (new)

**Interfaces:**
- Produces: `partials/topic_status_mark` with `status` (string, `threads.status`) and `class` (string, optional). It draws `open` for `open`, `solved` for `solved`, `needs-answer` for `needs_answer`, `decision` for `decision_made` and `archived` for `archived`, each written as a keyed `'icon' => '…'` literal so `IconsTest` sees it, and nothing for a state it does not know.
- Produces: registry name `open` (`circle`, sizes 16 and 20).
- Produces markup: `.thread-state-chip.is-pinned` is `{pin}Pinned`, `.is-locked` is `{lock}Locked`, and `.thread-status-chip` is `{status mark}{label}`; marks are the first child and carry no class. In Topic tools, Status's value, in its summary and in the static `.topic-tools-status`, is `<span class="topic-tools-value">{status mark with class label-mark}{label}</span>`.
- Produces: the `.topic-tools-value` class and its rule (Intended style rules), used again by Task 4.
- Unchanged: `partials/topic_status_chip` still prints nothing for an open topic, and its pills' markup is what release 1 shipped.

- [ ] **Step 1: Write the failing tests.** `AppHeaderMarksTest` extends `Tests\Support\TestCase`, queries with `DOMXPath` (helpers `dom()`, `firstChild()` and `hasClass()` as in `AppNavMarksTest`), sets standing with `$this->db->run('UPDATE threads SET is_pinned = ?, is_locked = ?, status = ? WHERE id = ?', …)`, and adds a second author with `$this->posting()->reply($this->userEntity($other), $threadId, ['body' => …])`.
  - `test_the_header_pills_lead_with_their_marks`: a pinned, locked topic at `decision_made`. In `.thread-study-chips`, the Pinned chip's first child is an `svg` of class `icon-pin` with `aria-hidden="true"` and the chip's text is `Pinned`; Locked's is `icon-lock` and `Locked`; the status chip's is `icon-decision` and `Decision made`. A topic at `open` shows `icon-open` and `Open`; at `solved`, `icon-solved` and `Solved`. The `h1` holds no `svg` and its text is the title.
  - `test_topic_tools_states_the_status_with_its_mark`: the topic's author opens it (Status is a summary) and another member opens it (Status is the static row). Each has one `span.topic-tools-value` under Status whose first child is `svg.label-mark.icon-decision` and whose text is `Decision made`.
  - `test_the_row_pill_draws_the_shared_mark`: on the board page, the topic's row pill still leads with `icon-decision` and reads `Decision`, and an open topic's row prints no pill.
- [ ] **Step 2:** Run `vendor/bin/phpunit tests/Integration/Core/AppHeaderMarksTest.php`. Expected: the first two fail (no marks in the header or the drawer); the third passes, guarding the row through the refactor.
- [ ] **Step 3:** Write the partial; draw it from `topic_status_chip.php` (dropping that partial's own `'icon'` entries), from the header's status chip and from both Status forms in `thread_tools.php`; draw `pin` and `lock` in the standing chips. Rewrite the header's comment to say the header and Topic tools state one status with one word and one mark. Fetch the Circle artwork, add `open` to `icons.json` and its job to `catalogue.json` ("An open topic, in its status pill on the topic's page and in Topic tools"), add the header pill and Topic tools to the jobs of `pin`, `lock`, `solved`, `needs-answer`, `decision` and `archived`, and run `php bin/build-icons.php` and `php bin/build-icon-catalogue.php`.
- [ ] **Step 4:** Run `AppHeaderMarksTest`, `AppThreadViewStudyTest`, `AppBoardIdentityDesignTest`, `tests/Unit/Support/IconsTest.php` and `tests/Unit/Support/IconCatalogueTest.php`. Expected: pass.
- [ ] **Step 5: Styles.** The header pills' rule and `.topic-tools-value`, as stated above; then `php bin/build-forum-css.php` and `npm run build`.
- [ ] **Step 6:** Run `vendor/bin/phpunit tests/Unit/Core/ForumRuntimeAssetTest.php tests/Integration/Core/AppForumRuntimeTest.php` and look at topics 30, 37 and 40 of the design dataset at 1440 and 390 px. Expected: tests pass; each pill leads with its mark in its own ink, and the pills keep their height.
- [ ] **Step 7:** Commit.

### Task 3: The byline's counts

**Files:**
- Modify: `templates/thread.php` (the byline and the participants summary)
- Modify: `resources/icons/catalogue.json` (the jobs of `replies` and `users`); generated `docs/design-system/icon-catalogue.html`
- Test: `tests/Integration/Core/AppHeaderMarksTest.php`

**Interfaces:**
- Consumes: `partials/row_count` (`icon`, `count`, `noun`), as release 1 wrote it.
- Produces markup: the byline's reply count is `partials/row_count` with `'icon' => 'replies'` and the noun `reply` or `replies`; the participants summary opens with `partials/row_count` with `'icon' => 'users'` and the noun `participants`. Task 6 adds the chevron after it.

- [ ] **Step 1: Write the failing test** `test_the_byline_counts_with_marks`: a topic with one reply from a second author, then the same topic after a second reply. The byline holds one `span.row-count` whose first child is `svg.icon-replies`, whose `.row-count-n` is `1` and whose `.row-count-noun` is ` reply`, then `2` and ` replies`; the byline's text still contains `1 reply`, then `2 replies`, once. The participants summary's first child is `span.row-count` with `svg.icon-users`, `.row-count-n` `2` and `.row-count-noun` ` participants`. `AppImladrisFidelityTest`'s byline assertion ("Until Jan 2, 2030") still holds.
- [ ] **Step 2:** Run it. Expected: fail.
- [ ] **Step 3:** Change the byline and the summary; add the topic's byline to the jobs of `replies` and `users`; build the catalogue.
- [ ] **Step 4:** Run `AppHeaderMarksTest`, `AppImladrisFidelityTest`, `AppInboxSnoozeTest`, `AppThreadViewStudyTest` and `IconCatalogueTest`. Expected: pass.
- [ ] **Step 5:** Look at topic 30's byline at 1440 and 390 px. Expected: the count sits on the byline's baseline; on the phone the summary reads as the People mark and 2.
- [ ] **Step 6:** Commit.

### Task 4: The watch bell and Topic tools' marks

**Files:**
- Create: `templates/partials/watch_mark.php`
- Modify: `templates/thread.php` (both Topic tools controls), `templates/partials/thread_tools.php` (Your watch, Snooze, the switch)
- Modify: `resources/icons/catalogue.json` (the jobs of `bell`, `bell-off`, `snooze` and `eye`); generated `docs/design-system/icon-catalogue.html`
- Modify: `resources/forum/application/shell-and-features.css` (the topic facts and Topic tools blocks), generated CSS and assets
- Test: `tests/Integration/Core/AppHeaderMarksTest.php`, `tests/Integration/Core/AppNavMarksTest.php`

**Interfaces:**
- Consumes: `.topic-tools-value` (Task 2); `.label-mark` and the `mark` flag on `partials/inbox_visibility` (release 2).
- Produces: `partials/watch_mark` with `frequency` (string) and `class` (string, optional): `bell` for `instant` and `daily`, `bell-off` for anything else, each a literal `partials/icon` call.
- Produces markup: both Topic tools controls end with `<span class="topic-tools-watch">· {watch mark}{Instant|Daily|Off}</span>`. Your watch's value is `<span class="topic-tools-value">{watch mark with class label-mark}{label}</span>`. The Snooze button is `{snooze with class label-mark}<span>Snooze until tomorrow</span>`. Topic tools draws `partials/inbox_visibility` with `'mark' => true`.

- [ ] **Step 1: Write the failing tests.**
  - `test_the_watch_state_carries_its_bell`: a member watching a topic at Instant (post `/t/{id}/subscribe` with `intent` `frequency` and `frequency` `instant`): in both `.topic-tools-open` controls, `.topic-tools-watch` holds `svg.icon-bell` and its text is `· Instant`; Your watch's `span.topic-tools-value` leads with `svg.label-mark.icon-bell`. At Daily, the bell and `· Daily`; at Off, `svg.icon-bell-off` and `· Off`. The controls' text is still `Topic tools · Instant` and so on.
  - `test_topic_tools_marks_its_inbox_controls`: the Snooze button's first child is `svg.label-mark.icon-snooze` and its text is `Snooze until tomorrow`; the switch's first child is `svg.label-mark.icon-eye`.
  - In `AppNavMarksTest::test_the_row_menu_marks_its_actions_and_its_read_state`, the closing check becomes: Topic tools draws the same switch with its `eye` mark (one `label-mark` under `form[@data-inbox-visibility]`).
- [ ] **Step 2:** Run `AppHeaderMarksTest` and `AppNavMarksTest`. Expected: the new and changed assertions fail.
- [ ] **Step 3:** Write the partial and change both templates; add the Topic tools button and Your watch to the jobs of `bell` and `bell-off` (`bell-off`'s job also keeps muting a conversation), and Topic tools to the jobs of `snooze` and `eye`; build the catalogue.
- [ ] **Step 4:** Run `AppHeaderMarksTest`, `AppNavMarksTest`, `AppInboxSnoozeTest`, `AppTopicToolsIntegrityTest`, `AppThreadUxAuditTest`, `AppImladrisFidelityTest`, `IconsTest` and `IconCatalogueTest`. Expected: pass.
- [ ] **Step 5: Styles.** The watch tail and Topic tools' Inbox controls, as stated above. Build the CSS and the assets.
- [ ] **Step 6:** Look at the Topic tools button at 1440 and 800 px and the drawer at 1440 and 390 px, with and without JavaScript. Expected: the bell sits on its word's line; in the drawer, Snooze's label and the switch's label start at one offset and the track keeps the end.
- [ ] **Step 7:** Commit.

### Task 5: The board's access and archive

**Files:**
- Modify: `templates/board.php` (the facts)
- Modify: `resources/icons/icons.json`, `resources/icons/catalogue.json`, `resources/icons/fluent/` (`globe_{16,20}_regular.svg`); generated icon files
- Modify: `resources/forum/application/shell-and-features.css` (the board identity block), generated CSS and assets
- Test: `tests/Integration/Core/AppHeaderMarksTest.php`, `tests/Integration/Core/AppBoardIdentityDesignTest.php`

**Interfaces:**
- Consumes: `.label-mark`.
- Produces: registry name `public` (`globe`, sizes 16 and 20).
- Produces markup: the access fact's `dd` is `{mark with class label-mark}{Public|Private|Hidden}`, the mark `public`, `lock` or `hidden`, chosen beside `$accessWord` as keyed `'icon' => '…'` literals; the archive fact's `dd` is `{archived with class label-mark}Archived`. Each `div` keeps its `data-board-fact`, `dt` and `dd`.

- [ ] **Step 1: Write the failing tests.**
  - `test_the_board_header_marks_access_and_archive`: a public, a private (the viewer a member) and a hidden board, and an archived public board. The access `dd`'s first child is `svg.label-mark` of class `icon-public`, `icon-lock` and `icon-hidden` in turn, `aria-hidden="true"`, and its text is `Public`, `Private` or `Hidden`; the archived board's archive `dd` leads with `icon-archived` and reads `Archived`.
  - `AppBoardIdentityDesignTest`: where it asserts `<dd>Public</dd>`, assert the access fact's text is `Public` and its `dd` leads with `icon-public`.
- [ ] **Step 2:** Run both files. Expected: the new and changed assertions fail.
- [ ] **Step 3:** Change the template. Fetch the Globe artwork, add `public` with its job ("A public board, beside Public in its header's facts"), add the board header to the jobs of `lock`, `hidden` and `archived`, and build the icons and the catalogue.
- [ ] **Step 4:** Run both files, `IconsTest` and `IconCatalogueTest`. Expected: pass.
- [ ] **Step 5: Styles.** The facts' `dd`, as stated above. Build the CSS and the assets.
- [ ] **Step 6:** Look at `/c/general` and an archived board at 1440 and 390 px, at both icon sizes. Expected: the mark sits before its word, right-aligned with it on a wide screen and left-aligned on the phone.
- [ ] **Step 7:** Commit.

### Task 6: The header disclosures' chevron

**Files:**
- Modify: `templates/thread.php` (the participants summary), `templates/board.php` (Board details)
- Modify: `resources/icons/catalogue.json` (the job of `chevron-right`); generated `docs/design-system/icon-catalogue.html`
- Modify: `resources/forum/theme.css` (beside the participants and Board details rules), generated CSS and assets
- Test: `tests/Integration/Core/AppHeaderMarksTest.php`

**Interfaces:**
- Consumes: Task 3's participants summary.
- Produces markup: the participants summary is `{row_count}{chevron-right with class disclosure-chevron}`; Board details' summary is `<span>Board details</span>{chevron-right with class disclosure-chevron}`.
- Produces: the `.disclosure-chevron` class and the summaries' rules (Intended style rules).

- [ ] **Step 1: Write the failing test** `test_the_header_disclosures_end_with_the_chevron`: the participants summary's last child and Board details' summary's last child are `svg.disclosure-chevron.icon-chevron-right` with `aria-hidden="true"`; Board details' summary text is `Board details`.
- [ ] **Step 2:** Run it. Expected: fail.
- [ ] **Step 3:** Change both templates; add the two disclosures to `chevron-right`'s job; build the catalogue.
- [ ] **Step 4:** Run `AppHeaderMarksTest` and `IconCatalogueTest`. Expected: pass.
- [ ] **Step 5: Styles.** The header disclosures' rules, as stated above. Build the CSS and the assets.
- [ ] **Step 6:** Look at the participants summary at 390 px and Board details at 1440 and 390 px, closed and open, with and without JavaScript. Expected: no triangle; the chevron follows the words and turns down when open; each summary is at least 44 px tall.
- [ ] **Step 7:** Commit.

### Task 7: Browser evidence and the specs that pinned the old header

**Files:**
- Create: `tests/browser/header-marks-fixture.php`, `tests/browser/header-marks.spec.ts`
- Modify: `tests/browser/thread-view-study.spec.ts` (its comment that the chip is "the word alone"), and any other spec the run shows pinned to the old markup
- Create: `docs/evidence/icons-in-place-of-text-release-3/README.md` and screenshots

- [ ] **Step 1: Write the fixture** (model: `nav-marks-fixture.php`, `setup` and `cleanup`, repeatable, refusing a database that is not `retroboards_e2e…`). It runs after `tests/browser/forum-inbox-fixture.php` and adds, in a category of its own ("The Reading Room"): a private board, "Warden's study", with `erestor@retro.test` a member; a hidden board, "Back stair"; an archived public board, "Old records"; and a public board, "Counting house", holding an open topic erestor wrote with one reply from another member, erestor watching it at Instant and hiding it from his Inbox until a date. That topic's `threads.reply_count` is set to `1234` so the byline carries a four-digit count; the fixture says so, and its cleanup takes the category away whole. Contract: `{"member", "private": {"slug", "name"}, "hidden": {…}, "archived": {…}, "tally": {"slug", "topic", "path"}}`.
- [ ] **Step 2: Write `header-marks.spec.ts`** (model: `nav-marks.spec.ts`):
  - *the pills*: topics 30, 37 and 40 at 1440 and 390 px: every pill's first child is its mark, `1em` of the pill's font, in the pill's ink; the tally topic, open and neither pinned nor locked, shows the Open pill with its circle at 1440 px and no chips row at 390 px.
  - *the byline*: the reply count is the Comment mark and the number, its accessible text the count and noun, at 1440 and 390 px.
  - *a long byline*: the tally topic at 320 px: the byline wraps, `1234` stays beside its mark on one line, the participants summary is at least 44 px tall, nothing scrolls sideways.
  - *the watch tail*: signed in as erestor, the tally topic's Topic tools button reads `· Instant` after the bell at 1440 and 800 px and under 200% text, the bell on its word's line and the button inside the facts row; at 390 px the tail is hidden; topic 30 (not watched) draws the bell-off.
  - *Topic tools*: the drawer at 1440 and 390 px: Your watch and Status lead their values with their marks; Snooze's and the switch's labels start at one offset.
  - *the board header*: the access fact reads Public, Private and Hidden after the globe, the lock and the eye-off on `/c/general`, Warden's study and Back stair; Old records adds the archive mark before Archived; nothing scrolls sideways at 390 px.
  - *disclosures*: the participants (390 px) and Board details (1440 and 390 px) summaries draw no list marker, end with the chevron, turn it 90° when open and are at least 44 px tall.
  - *disclosures without scripts*: with JavaScript off at 1440 px, the participants summary shows, opens to the roster and turns its chevron.
  - *larger icons*: under Larger icons, the board's access mark and Topic tools' value, Snooze and switch marks measure 20 px; pill marks stay `1em` and count marks 16 px.
  - Screenshots at 390 and 1440 px, light and dark: the headers of topics 30, 37 and 40 and the tally topic, Topic tools open, and the headers of `/c/general`, Warden's study and Old records.
- [ ] **Step 3:** Prepare the browser database, run both fixtures' setup and the new spec on both projects. Fix the product for any real defect.
- [ ] **Step 4:** Run the specs that touch these headers on both projects: `thread-view-study`, `thread-view-remediation`, `mobile-board-topic`, `topic-tools`, `imladris-forum-surfaces`, `forum-refinement`, `forum-header`, `avatar-display`, `startup-geometry`, `gate-a`, `nav-marks`, `fluent-icons`, `fluent-icons-complete`. Expected: pass, or fail as they do on `main` (compare with a `main` worktree before calling a failure shared). Change an old assertion only where this release changed the contract, and name it in the evidence README.
- [ ] **Step 5:** Write the evidence README (what ran, where, what was measured, failures shared with `main`) and before-and-after pictures against `main`; commit it with the screenshots, the fixture and the spec changes.

### Task 8: Records and the release check

**Files:**
- Modify: `docs/adr/0072-icons-in-place-of-repeated-words.md`, `docs/superpowers/specs/2026-12-12-icons-in-place-of-text-design.md`, `CHANGELOG.md`, `.impeccable/design-full.md`, `.impeccable/design.json`, `docs/superpowers/README.md`

- [ ] **Step 1:** ADR 0072: add a "Release 3: topic and board headers" section (the pills, the byline's counts, the watch bell, Topic tools' marks, the board's facts, the disclosures' chevron) and what it amends: the topic header's "a word and a colour, no glyph" note, which the ADR lists as unchanged until a later release; release 2's ruling that Topic tools draws its Inbox controls bare; and ADR 0060 item 3's set, which gains `open` and `public`. Link the plan and the evidence.
- [ ] **Step 2:** In the spec's marks table, give Public its registry name, add Open with Circle and `open`, and point "Releases 2 to 4" item 3 at this plan.
- [ ] **Step 3:** Add the CHANGELOG entry under `[Unreleased]`; in `design-full.md`, say that a header's state pills lead with their marks, the byline's counts are marks and numbers, the watch state carries its bell, a board's access and archive facts lead with their marks, and the header disclosures turn the set's chevron; extend `design.json`'s icon treatment the same way; add the plan's row to `docs/superpowers/README.md`.
- [ ] **Step 4:** Run `php bin/build-forum-css.php --check`, `php bin/build-icons.php --check`, `php bin/build-icon-catalogue.php --check`, `npm run check:assets` and `git diff --check`, then the full suite once: `vendor/bin/phpunit`. Expected: all current; the suite passes.
- [ ] **Step 5:** Commit, push the branch and open a draft pull request that lists the planning rulings, the build rulings and any deferred minors.
