# Icons in place of text, release 3 follow-ups: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close every open finding from the release 3 reviews (PR #120, merged as `408c1a5f`). Topic tools keeps its words whole at 200% text. A wrapped Snooze label and its Until note start in the label column. An archived board keeps Follow board beside its facts on a phone. The tests find their topics and pin the marks exactly, and the icon catalogue stays current on Windows checkouts.

**Baseline:** `main` at `01d5a4f3`, which merged release 4 (PR #121) at 17:42 UTC on 2026-12-13. Every line number below is at that commit. Release 4 changed four things this plan relies on:
- it added two cases to the header spec;
- it gave the spec fixture's topic a Status history;
- it recorded release 3's asset release (`067839ef`);
- it closed one deferral (D4).

**Architecture:** CSS only for the visible fixes: no template or accessible-name change.
- A Topic tools row that states a value (Your watch, Status) stops shrinking its label and value into each other. Instead it lets the value wrap onto a line of its own, and the chevron is positioned on the first line.
- The board's narrow-width spacing tightens at 430 px and below.
- Test changes:
  - the spec's fixture finds its topics as the dataset fixture does and restores its member;
  - one XPath is tightened;
  - one status guard is added.
- `.gitattributes` pins the catalogue to LF.

**Tech Stack:** PHP 8.2+ templates; the Forum CSS builder (`resources/forum/` → `public/assets/*.css`); the asset build (`npm run build`); PHPUnit 11; Playwright (`tests/browser`).

**Spec:** The findings below are the spec. Their sources:
- the PR #120 review (this plan records each finding and its evidence);
- `docs/evidence/icons-in-place-of-text-release-3/README.md` ("Left for later");
- `docs/evidence/icons-in-place-of-text-release-4/README.md` (Limits: the header spec's run-order failure);
- ADR 0072, release 3;
- the design: `docs/superpowers/specs/2026-12-12-icons-in-place-of-text-design.md`.

## Findings this plan closes

| ID | Source | Finding | Task |
|---|---|---|---|
| F1 | Review, important | At about 200% text, Topic tools' Your watch row breaks Instant mid-word ("Instan / t"). Measured for this plan, the same squeeze also breaks the Status label mid-word ("Statu / s") from 188% text, where it broke from 200% before release 3. At 400% text with Larger icons, the staff drawer's "Off" slides 4 px under its label. | 2 |
| F2 | Review, minor | Once "Snooze until tomorrow" wraps (from about 160–175% text), its lines centre in the label column instead of starting in it. | 3 |
| N1 | Code review, nit | The "Until …" note under the Show in Inbox switch starts at the row's edge, not in the switch's label column. | 3 |
| F3 | Review, minor | `AppHeaderMarksTest` checks the Topic tools button's bell with a substring, so `icon-bell` also matches `icon-bell-off`. | 5 |
| D2 | Deferred | No test checks that every workflow status draws a mark. | 5 |
| F4 | Review, nit | `header-marks.spec.ts` hard-codes topic ids 30, 37 and 40, which depend on what created topics first. Release 4's evidence records it biting: run after other specs, topic 30 showed Open where the spec expects Pinned and Decision, while the file passed alone. | 1 |
| N2 | Code review, nit | The spec saves density `comfortable` and theme `system` on the shared member `erestor` and restores neither. | 1 |
| D1 | Deferred | On an archived board between about 361 and 420 px, Follow board drops to the second row, and an opened Board details makes the header 52 px taller than `main`'s. | 4 |
| D3 | Deferred | Two rules in the board's 680 px block share one selector, as do two at the base level. | 4 |
| C1 | Merge check | On a Windows checkout (`core.autocrlf=true`), `IconCatalogueTest::test_the_catalogue_is_current` fails. The catalogue is checked out with CRLF and compared byte for byte. The committed file is current: `git ls-files --eol` shows `i/lf w/crlf`. | 6 |

Already closed, no work here:
- By `f7a904e9`:
  - `board.php`'s double visibility switch;
  - `thread_tools.php` reading the watch frequency several times;
  - the spec running a fixture before checking the database name.
- By release 4:
  - D4: ADR 0072's list of what release 1 left unchanged now ends "release 3 the topic header's state, and release 4 the operator console" (`a37fcc49`);
  - the branding preview's chips now draw the members' marks (`03f67156`).

Out of scope, each a recorded ruling:
- Snooze's label starting 1 px right of the switch's (its border; asserted within 1.5 px);
- the bell showing while every delivery channel is off;
- the circle and chevron choices;
- WebKit, Firefox and right-to-left, which Task 8 records as not measured.

## Global Constraints

- Styles are edited in `resources/forum/application/shell-and-features.css` and `resources/forum/theme.css`, then built with `php bin/build-forum-css.php` and `npm run build`. Generated CSS, `public/assets/dist/*` and `config/assets.json` are never hand-edited.
- State the intended rules (each task's "Rule" block) in the PR body before review: AGENTS.md treats CSS changes as regression-sensitive. Keep new styling token-first: `var(--space-*)` and `var(--icon-size)`, no raw colours.
- No template, accessible-name or role changes. The topic's `h1` stays the title alone.
- Before the first rebuild on the branch, record the release production serves (Task 2, step 1), as `067839ef` did for release 3's.
- PHPUnit runs as `vendor/bin/phpunit` (not `composer test`). Release qualification is one full suite on Linux for the final candidate. A Windows run must also pass once Task 6 has landed.
- Browser specs run from `tests/browser` against an isolated `retroboards_e2e*` database prepared by `tests/browser/prepare.sh`, in both projects (`desktop`, `mobile`), with `--trace off`. Evidence images land in `docs/evidence/icons-in-place-of-text-release-3/` (the spec's `OUT`).
- Nothing scrolls sideways at the widths the spec measures: 320, 390, 414 and 1440 px.
- Branch `claude/icons-release-3-follow-ups` from `origin/main` at `01d5a4f3`, with one commit per task.
  - If `main` has moved, find each anchor by its selector or text, not its line number.
  - Merging to `main` deploys production, so merge only on the owner's word.
- This plan is untracked in the main checkout. It travels with the branch's working tree and is committed in Task 7 with the index row that links to it. If you work in another worktree, copy it in first.

## Measured before planning

A throwaway harness rendered the real pages through the in-process kernel and loaded the built CSS in Chromium on Windows (Segoe UI). It measured:
- every word of the Your watch and Status rows;
- overlap between label and value;
- whether either leaves the row, and sideways scroll;
- the chevron's line, and row heights.

The page states were the author's static Status row and a moderator's Status disclosure, each with "Decision made". "Text %" means the root font size, as `header-marks.spec.ts` sets it (16 px = 100%).

The harness ran on `408c1a5f`. Release 4 changes none of the rules these numbers depend on. Its CSS adds:
- the console tier's marks and their container rule;
- a gap beside an area item's mark;
- a disabled item's mark ink;
- the branding preview's chip marks;
- the guest header's Status history summary.

Its fixture gives the tally topic a Status history, so the tally's Status is now a disclosure for `erestor` too. `thread_tools.php` draws the static row only for a topic with no history. Task 2's test covers both forms.

**First root size at which a word breaks (Instant or Off / Status), standard icons:**

| Layout | Before release 3 | `main` | Task 2 rule |
|---|---|---|---|
| 392 px drawer (1440 viewport), author | 34 / 32 px | 32 / 30 px | none below 64 px; at 64 px, only a word wider than the row |
| 390 px sheet, author | 34 / 32 | 32 / 30 | none at any size up to 64 |
| 360 px sheet, author | 31 / 30 | 30 / 28 | none at any size up to 64 |
| 392 px drawer, moderator | 40 / 32 | 38 / 30 | none below 64 |

With the Task 2 rule:
- No row overflows, no label and value overlap and no text leaves its row at any size, width or icon size. On `main`, by contrast, at 400% text with Larger icons the moderator's "Off" overlaps its label by 4 px.
- Row heights match `main` at every size up to 175% text.
- From 188% text the rows are 5–7 px shorter than `main`'s.
- At 250–300% text, a few rows are one line taller, where `main` broke a word instead.
- The harness did not measure the inline drawer without JavaScript, or a 320 px phone. Task 2's test covers both.

Two alternatives were measured and rejected:
- **Clamping words by min-width:** flex shrink always takes a sub-pixel share from the label, so "Status" still breaks. Capping the shares instead wraps rows early at 175%.
- **A container query on the drawer's width in rem:** keeps words whole only up to a threshold tuned to one font. Wider fonts would overflow.

**Archived board, Follow board's row (390 px phone layout, Windows fonts):**
- Before release 3, Follow board leaves the facts row at widths of 354 px and below.
- On `main` it leaves at 390 px and below with standard icons, and at 398 px and below with Larger icons.
- With the Task 4 rule it leaves only at 358 px and below, or 366 px with Larger icons.
- The PR's own Linux measurements put every threshold some 10–30 px higher, since its fonts are wider.

**Snooze and Until:**
- On `main`, the second line of a wrapped Snooze label starts 62 px right of the first at 175% text in the drawer.
- The Until note starts 36 px left of the switch's note at 100% text.
- With the Task 3 rules, both differences are 0 px at every size.

## Review Focus

1. **A 320 px phone under 400% text.** Expected: a single word wider than the row may break, but nothing scrolls sideways and label and value never overlap. Pinned in Task 2's test (320 px at 300% and 400%).
2. **JavaScript off on a wide screen, where the drawer is inline.** Expected: value rows behave as in the drawer. Pinned in Task 2's test (a no-JavaScript context at 1440 px, 100% and 200% text).
3. **A moderator, whose Status is a disclosure with a chevron, on a long status ("Decision made").** Expected: the value moves under the label and the chevron stays on the first line. Pinned in Task 2's test, signed in as `elrond@retro.test`.
4. **Larger icons (20 px marks and chevron).** Expected: the same as standard icons. Pinned in Task 2's test (both icon sizes) and Task 4's test (both icon sizes).
5. **An archived board with Board details opened on a phone.** Expected: Follow board stays beside the facts, and Board details opens on its own row. Pinned in Task 4's test.

---

### Task 1: The spec finds its topics as the dataset does and restores its member

**Files:**
- Modify: `tests/browser/header-marks-fixture.php`
- Modify: `tests/browser/header-marks.spec.ts`

**Interfaces:**
- Produces, in the fixture's setup contract:
  - `topics: { decision: number; conduct: number; retention: number }`: the ids of the design dataset's topics, found as `forum-inbox-fixture.php` finds them;
  - `appearance: { theme: string | null; density: string | null; icon_size: string | null }`: `erestor`'s stored values before the spec runs, `null` where unset.
- Produces: `php tests/browser/header-marks-fixture.php cleanup [<appearance JSON>]` merges that JSON back into `erestor`'s preferences. In the spec, `headerFixture(command: 'setup' | 'cleanup', ...args: string[])`, and `signIn(page: Page, email = 'erestor@retro.test')`.

- [ ] **Step 1: Reproduce the run-order failure.** Before changing anything:
  - Prepare a fresh database with `tests/browser/prepare.sh`.
  - Run `php tests/browser/thread-view-fixture.php` against it. That fixture adds two topics before the design's dataset exists, so the dataset's later topics take higher ids than on a fresh run.
  - Then run `npx playwright test header-marks.spec.ts --trace off`.
  - Expected: FAIL in `every header pill leads with its mark`, because `/t/37` and `/t/40` now name other topics. Release 4's evidence recorded the same dependence on ids in a combined run.
- [ ] **Step 2: Make the fixture find the dataset's topics.** Add the constant `HEADER_MARKS_DATASET_TOPICS`, with role ⇒ [board slug, title], from `forum-inbox-fixture.php`'s list:
  - `decision` ⇒ [`the-archive`, `Where should ratified decisions live once the council has spoken?`]
  - `conduct` ⇒ [`announcements`, `Council conduct — read before posting`]
  - `retention` ⇒ [`audit-trails`, `Retention windows for anonymised IPs`]

  In setup, find each topic that `forum-inbox-fixture.php` has just updated.
  - That fixture keys topics by title alone (`SELECT id FROM threads WHERE title = ? LIMIT 1`). Since `threads.title` has no index, that query takes the lowest id.
  - Use `SELECT t.id, b.slug FROM threads t JOIN boards b ON b.id = t.board_id WHERE t.title = ? ORDER BY t.id LIMIT 1`.
  - Do not narrow the search to the board: `thread-view-fixture.php` puts a second topic with the decision topic's title on `the-archive` (slug `ratified-decisions`).
  - If a topic is missing, write `Run tests/browser/forum-inbox-fixture.php first: it creates the design's topics.` to STDERR and exit 1.
  - If its board slug is not the one listed, write `The design's <role> topic is on <slug>, not <expected>.` and exit 1.
  - Return the ids as `topics`.
- [ ] **Step 3: Snapshot and restore the member's appearance.**
  - Before the setup transaction, read `(new UserPreferenceRepository($db))->get($me)`. Return `appearance` with `theme`, `density` and `icon_size`, each its stored value or `null`.
  - In cleanup, accept an optional `$argv[2]`. It must decode to an array whose keys are a subset of those three, each value `null` or allowed: theme `system|light|dark`, density `comfortable|compact`, icon size `PreferenceSchema::ICON_SIZES`. Anything else writes `Unexpected appearance snapshot.` to STDERR and exits 2.
  - Merge the snapshot with `UserPreferenceRepository::merge()` inside the existing cleanup transaction. `null` removes a key.
  - Update the usage line (line 53) and the doc comment's contract.
- [ ] **Step 4: Use the contract in the spec.**
  - The `Contract` type (line 31) gains `topics` and `appearance`.
  - `PILLS` (line 242) becomes `[['decision', ['icon-pin', 'icon-decision']], ['conduct', ['icon-pin', 'icon-lock', 'icon-open']], ['retention', ['icon-solved']]]`, typed `[keyof Contract['topics'], string[]][]`. It visits `/t/${contract.topics[role]}`, and its messages name the role.
  - Every `'/t/30'` (lines 278, 332 and 370) becomes `` `/t/${contract.topics.decision}` ``.
  - In the evidence test (line 569), the URLs come from `contract.topics`, but the image names stay `topic-30`, `topic-37` and `topic-40`, which the evidence README cites.
  - `afterAll` (line 57):
    - Returns early when `!isolated` or when `contract` was never set (setup failed).
    - Otherwise calls `headerFixture('cleanup', JSON.stringify(contract.appearance))`.
    - Drops its browser sign-in that reset the icon size: the fixture now restores all three keys.
- [ ] **Step 5: Verify.**
  - Run `php tests/browser/forum-inbox-fixture.php` and then `php tests/browser/header-marks-fixture.php setup`, with `DB_DATABASE=retroboards_e2e`. Expected: the JSON carries three integer `topics` and an `appearance` object, `density` `compact`.
  - Repeat Step 1 on a fresh database. Expected: PASS, `20 passed, 4 skipped`.
  - On another fresh database, run the spec alone: `npx playwright test header-marks.spec.ts --trace off`. Expected: `20 passed, 4 skipped`, release 4's counts. The four skips are by design: release 3's three, and Topic tools' Status history, which is measured on the desktop project only.
  - Then run `SELECT prefs FROM user_preferences WHERE user_id = (SELECT id FROM users WHERE username = 'erestor')`. Expected: `density` is `compact`, and `theme` and `icon_size` are as the snapshot recorded.
- [ ] **Step 6: Commit**: `git add tests/browser/header-marks-fixture.php tests/browser/header-marks.spec.ts`, then `git commit -m "Find the header spec's topics as the dataset does and restore its member's appearance"`.

### Task 2: Topic tools moves a value under its label before it breaks a word (F1)

**Files:**
- Modify: `resources/forum/application/shell-and-features.css` (after `.topic-tools-status { padding-inline-end: … }`, line 11918)
- Generated: `public/assets/app.css`, `public/assets/dist/*`, `config/assets.json`
- Test: `tests/browser/header-marks.spec.ts`

**Interfaces:**
- Consumes Task 1's `contract.topics.decision` and `signIn(page, email)`.
- Produces two spec helpers, used again by Task 3:
  - `wordsAcrossLines(item: Locator): Promise<string[]>`: the words whose letters fall on more than one line box, ignoring `[hidden]` and `.row-count-noun`;
  - `valueRow(row: Locator): Promise<{ overlap: number; outside: boolean; chevronOffset: number | null; oneLine: boolean }>`, where:
    - `overlap` is the widest intersection, in px, between the label's and the value's text boxes;
    - `outside` is true when any text box leaves the row's content box;
    - `chevronOffset` is the chevron's centre minus the centre of the label's first line;
    - `oneLine` is true when the label's and the value's first lines share a top within 2 px.

**Rule** (state it in the PR):
- In Topic tools, a row that states a value is the Your watch summary, or the Status summary or static row.
- While its label and its value (the mark and words) fit side by side, nothing changes.
- When they do not, the value moves to a line of its own under the label, at the row's end. A word breaks only when it alone is wider than the row.
- The chevron stays at the end of the first line. Rows without a value, such as the Status history inside the Status section, are untouched.

```css
/* A row that states a value (Your watch, Status) gives the value a line of its
   own when label and value cannot sit side by side, rather than break a word;
   the chevron keeps the end of the first line (release 3 follow-up). */
.topic-tools-body > details > summary:has(> .topic-tools-value),
.topic-tools-status { flex-wrap: wrap; row-gap: 0; }
.topic-tools-body > details > summary:has(> .topic-tools-value) {
    position: relative;
    padding-inline-end: calc(var(--icon-size) + var(--space-3));
}
.topic-tools-body > details > summary:has(> .topic-tools-value) > .topic-tools-chevron {
    position: absolute;
    inset-inline-end: var(--space-1);
    inset-block-start: calc(var(--space-3) + (1lh - var(--icon-size)) / 2);
}
```

The new end padding equals the space the chevron took before (`--space-1` padding, the chevron, a `--space-2` gap). So a value's right edge is where it was, and the static row already reserves the same padding. The open chevron's `rotate(90deg)` is unaffected. Release 4's `Topic tools' Status history keeps its chevron at the row's end` measures a summary these selectors do not reach.

- [ ] **Step 1: Record the release production serves.**
  - Find the live release. Run `curl -s https://forum.candidary.online/ | grep -oE '/assets/dist/app-style-[A-Za-z0-9_-]+\.css'`, then find the release in `config/assets.json` whose `files` include that stylesheet.
    - At 03:46 UTC on 2026-12-14 the home page loaded `app-style-8h8ymhAQ.css`. That is release 4's `3d461ab6f203515b`, served since 17:43 UTC on 2026-12-13 by Worker version `31196500-0c49-4522-b58f-d1c5b1326df8`.
  - If `deployedReleases` already lists that version, skip to Step 2. At `01d5a4f3` it lists `2af0dfaf0fd4f829`, `ea6a752177bd597b` and `0202792f3c1cd9c2`.
  - Check every file of that release: `https://forum.candidary.online<url>` must answer 200, with the SHA-256 the manifest gives in `files[url].sha256`. On 2026-12-14 at 03:46 UTC, all 11 did.
  - Run `npm run assets:record-release -- 3d461ab6f203515b`. It drops `0202792f3c1cd9c2`, the fourth-oldest, and the dist files that only that release used.
  - Commit with `git add -A config/assets.json public/assets/dist`, then `git commit -m "Record live asset release 3d461ab6f203515b as deployed"`. Give it a body like `067839ef`'s: since when the release was served, and that all 11 files answered 200 with the manifest's SHA-256.
- [ ] **Step 2: Write the failing test.** Add `wordsAcrossLines` and `valueRow`, and the test `Topic tools moves a value under its label before it breaks a word, and never runs sideways`:
  - **Rows:** `[data-topic-tools-section="watch"] > summary` and `div[data-topic-tools-section="standing"], [data-topic-tools-section="standing"] > summary`. The label is the row's first `span`, the value its `.topic-tools-value`.
  - **Cases:**
    - As `erestor`, at both icon sizes (set with `setAppearance`, then back to `standard`): `contract.tally.path` (Instant, Open) and `` `/t/${contract.topics.decision}` `` (Off, Decision made). Since release 4, the tally's Status is a disclosure; the decision topic's is the static row.
    - As `elrond@retro.test` in a second context of the project's kind, at standard icons: the decision topic, whose Status is a disclosure.
    - Without JavaScript, desktop project only: a `contextFor(browser, info, false)` page signed in as `erestor`, with the drawer inline. The tally at 100% and 200%.
  - **Widths:** desktop project 1440; phone project 390 and 320 (`page.setViewportSize`).
  - **Text:** root `''`, `'28px'`, `'32px'`, `'48px'`, `'64px'`, set as the existing watch-tail test sets it, then `openTopicTools(page)`.
  - **Assertions:**
    - For every root up to `'32px'`: `expect(await wordsAcrossLines(label), …).toEqual([])` and the same for the value.
    - For every root: `overlap` is `0`, `outside` is `false`, and the drawer body's `scrollWidth - clientWidth` is at most `0`.
    - For summary rows: `Math.abs(chevronOffset)` is at most `1.5`.
    - At root `''`: `oneLine` is `true`, so nothing changes at normal size.
  - **Images:** `1440-topic-tools-200-percent-text`, `390-topic-tools-200-percent-text`, `320-topic-tools-400-percent-text`.
- [ ] **Step 3: Run it and watch it fail.** Run `npx playwright test header-marks.spec.ts -g "moves a value" --trace off`. Expected: FAIL. On the desktop project at 200% text, `wordsAcrossLines` returns `["Instant"]` or `["Status"]`.
- [ ] **Step 4: Add the rule above** after line 11918. Then run `php bin/build-forum-css.php` and `npm run build`.
- [ ] **Step 5: Run it and watch it pass.**
  - The same command: PASS on both projects.
  - The whole spec: `npx playwright test header-marks.spec.ts --trace off`, expecting `22 passed, 4 skipped`.
  - Then `topic-tools.spec.ts` and `thread-view-study.spec.ts`, on the branch and on `main` against fresh databases. Every failure on the branch must also fail on `main` at the same line.
  - Finally `php bin/build-forum-css.php --check` and `npm run check:assets`, expecting `Forum CSS is current.` and `Generated assets and manifest are current.`
- [ ] **Step 6: Commit**: `git add resources/forum public/assets config/assets.json tests/browser/header-marks.spec.ts docs/evidence/icons-in-place-of-text-release-3`, then `git commit -m "Give Topic tools' values a line of their own before a word breaks"`.

### Task 3: A wrapped Snooze label and the Until note start in the label column (F2, N1)

**Files:**
- Modify: `resources/forum/application/shell-and-features.css`. One rule goes after the `.topic-tools-section-body :is(.snooze-choice, …) { … }` block (lines 12088–12092). The other goes after `.inbox-visibility:has(> .inbox-visibility-toggle > .label-mark) > .inbox-menu-note { … }` (line 18064).
- Generated: as Task 2.
- Test: `tests/browser/header-marks.spec.ts`

**Interfaces:**
- Consumes `labelStart` (existing).
- Produces `lineStarts(item: Locator): Promise<number[]>`: the left edge of each text line, excluding the mark.

**Rule:**
- Snooze's label wraps from its start, in the column where the switch's label starts.
- A hidden topic's "Until …" note starts in the switch's label column, with the switch's own note.
- Scoped to Topic tools: the Inbox menus already start-align their labels.

```css
/* Snooze's label wraps from its start, in the switch label's column. */
.topic-tools-section-body .snooze-choice { text-align: start; }
```
```css
/* In Topic tools a hidden topic's "Until …" note follows the switch's own note. */
.snooze-row:has(> .inbox-visibility > .inbox-visibility-toggle > .label-mark) > .inbox-menu-note { padding-inline-start: calc(var(--space-3) + var(--icon-size) + var(--space-2)); }
```

- [ ] **Step 1: Write the failing test** `Topic tools starts a wrapped Snooze label and the Until note in the label column`. As `erestor`, open the tally, which is hidden until a date, so the Until note shows. Use the desktop project at 1440 and the phone project at 390, with roots `''`, `'28px'` and `'32px'`. Assertions:
  - At `'28px'` and `'32px'`: `lineStarts(snooze label span)` has at least 2 entries, and each is within 0.5 px of the first.
  - At every root: the Until note's first line starts within 0.5 px of the switch note's first line, and within 0.5 px of `labelStart(toggle)`.
  - The existing assertion stays: Snooze's and the switch's labels start within 1.5 px.
- [ ] **Step 2: Run it and watch it fail.** Run `npx playwright test header-marks.spec.ts -g "wrapped Snooze" --trace off`. Expected: FAIL. At 1440 and 175% text the second line starts about 62 px right of the first, and the Until note about 36 px left of the switch's note.
- [ ] **Step 3: Add both rules,** then build as in Task 2, step 4.
- [ ] **Step 4: Run it and watch it pass.**
  - The same command: PASS.
  - The whole spec: `24 passed, 4 skipped`.
  - Then `nav-marks.spec.ts`, which covers the Inbox's own Snooze and switch and must be unchanged.
  - Then the generated checks, as in Task 2, step 5.
- [ ] **Step 5: Commit**: `git commit -m "Start a wrapped Snooze label and the Until note in Topic tools' label column"`, with the CSS, generated files and spec.

### Task 4: An archived board keeps Follow board beside its facts on a phone (D1, D3)

**Files:**
- Modify: `resources/forum/application/shell-and-features.css`:
  - fold the base-level rule at line 9858 into the `dd` block at 9848, and keep its release 3 comment;
  - fold the 680 px block's `dd { justify-content: flex-start; }` (10850) and `dd { font-size: .95rem; }` (10852) into one rule;
  - add one line to the `@media (max-width: 430px)` block (10971).
- Modify: `resources/forum/theme.css` (a new `@media (max-width: 430px)` block after the 680 px block that ends at line 607).
- Generated: as Task 2.
- Test: `tests/browser/header-marks.spec.ts`

**Interfaces:** Consumes `contract.archived` (existing).

**Rule:**
- At 430 px and below, the rule between a board's facts gets `--space-2` on either side (22 px above that width).
- The facts sit `--space-2` from Follow board (`--space-3` above).
- The first fact keeps no start padding and the last no end padding: their `:first-child` and `:last-child` rules outrank this one.

```css
/* shell-and-features.css, inside @media (max-width: 430px): an archived board's
   two facts and Follow board share a row on a phone (release 3 follow-up). */
    .board-view .board-identity-facts > div { padding-inline: var(--space-2); }
```
```css
/* theme.css, after the 680px block; unlayered, so it outranks that block's gap. */
@media (max-width: 430px) {
    .board-view .board-identity-aside { column-gap: var(--space-2); }
}
```

- [ ] **Step 1: Write the failing test** `an archived board keeps Follow board beside its facts on a phone`. It runs in the phone project only (`test.skip(!isPhone(info), …)`). As `erestor`, at widths 390 and 414 and both icon sizes, on `/c/${contract.archived.slug}`:
  - `.board-identity-actions`' top is less than `.board-identity-facts`' bottom (same row);
  - `.board-details`' top is at least the actions' bottom minus 0.5 (Board details on its own row);
  - after clicking the Board details summary, the summary's top is unchanged within 0.5 px, so nothing above it moved, and nothing scrolls sideways.
  - Images: `390-board-archived-header-follow-up` and `390-board-archived-details-open-follow-up`.
- [ ] **Step 2: Run it and watch it fail.** Run `npx playwright test header-marks.spec.ts -g "keeps Follow board" --trace off --project mobile`. Expected: FAIL at 390 px, where Follow board starts below the facts.
- [ ] **Step 3: Add both rules,** fold the duplicate selectors (D3), and build. The folds change no computed value: each moves a declaration into a rule with the same selector, layer and media condition, ahead of no competing declaration.
- [ ] **Step 4: Run it and watch it pass.**
  - The same command: PASS.
  - The whole spec: `25 passed, 5 skipped`.
  - Record, without asserting, the narrowest width at which Follow board stays beside the facts, at both icon sizes, from 340 px up in 2 px steps. The evidence README cites it.
  - Run `forum-header.spec.ts`, `imladris-forum-surfaces.spec.ts` and `mobile-board-topic.spec.ts` on the branch and on `main`, with the same failures on both.
  - Then the generated checks.
- [ ] **Step 5: Commit**: `git commit -m "Keep an archived board's Follow button beside its facts on a phone"`.

### Task 5: PHPUnit pins the watch bell exactly and every status's mark (F3, D2)

**Files:**
- Modify: `tests/Integration/Core/AppHeaderMarksTest.php` (`test_the_watch_state_carries_its_bell`, line 186)
- Modify: `tests/Unit/Core/RowPartialsTest.php`

- [ ] **Step 1: Tighten the bell assertion.**
  - Replace line 186's `contains(@class, "…")` count with these assertions:
    - exactly one `./*[local-name()="svg"]` in `$tail`, with the message `$word . ': one mark in the tail'`;
    - name that element `$bell` (the loop already uses `$mark` further down), then `self::assertTrue(self::hasClass($bell, $icon), $word . ' carries ' . $icon)`.
  - Then a mutation check:
    - In `templates/thread.php`, temporarily pass `['frequency' => 'off']` to both `partials/watch_mark` calls in the Topic tools tail.
    - Run `vendor/bin/phpunit --filter test_the_watch_state_carries_its_bell`. Expected: FAIL with `Instant carries icon-bell`. With the old line 186 this test passed.
    - Revert the template.
- [ ] **Step 2: Write the status guard** `test_every_workflow_status_draws_its_mark` in `RowPartialsTest`. Its fixed map is `['open' => 'icon-open', 'needs_answer' => 'icon-needs-answer', 'solved' => 'icon-solved', 'decision_made' => 'icon-decision', 'archived' => 'icon-archived']`.
  - `self::assertSame(array_keys(ThreadWorkflowService::STATUSES), array_keys($map), 'every status has its mark here')`.
  - For each pair, render `partials/topic_status_mark` with `['status' => $status]`, then assert one `//*[local-name()="svg"]` whose `class` is `'icon ' . $icon`.
- [ ] **Step 3: Run it and check it bites.**
  - Run `vendor/bin/phpunit tests/Unit/Core/RowPartialsTest.php tests/Integration/Core/AppHeaderMarksTest.php`. Expected: PASS.
  - Temporarily delete the `'archived'` arm in `templates/partials/topic_status_mark.php` and rerun. Expected: FAIL in `test_every_workflow_status_draws_its_mark` for `archived`. Revert.
- [ ] **Step 4: Commit**: `git commit -m "Pin the Topic tools bell exactly and every workflow status's mark"`.

### Task 6: The icon catalogue keeps LF on every checkout (C1)

**Files:**
- Modify: `.gitattributes`

- [ ] **Step 1: Watch it fail on Windows** (a checkout with `core.autocrlf=true`).
  - Run `vendor/bin/phpunit tests/Unit/Support/IconCatalogueTest.php`. Expected: FAIL with `Icon catalogue is stale`.
  - Also, `git ls-files --eol docs/design-system/icon-catalogue.html` shows `i/lf w/crlf attr/`.
  - On Linux the test passes, and only the attribute check applies.
- [ ] **Step 2: Add the attribute.** Add these lines after `src/Support/IconSet.php text eol=lf` (line 7):
  ```
  # The icon catalogue builder compares this generated page byte for byte on every OS.
  docs/design-system/icon-catalogue.html text eol=lf
  ```
- [ ] **Step 3: Refresh the working file and check it.**
  - Run `rm docs/design-system/icon-catalogue.html`, then `git checkout -- docs/design-system/icon-catalogue.html`.
  - `git ls-files --eol docs/design-system/icon-catalogue.html` should show `i/lf w/lf attr/text eol=lf`.
  - `git add --renormalize docs/design-system/icon-catalogue.html` should stage nothing, because the blob is already LF.
  - `php bin/build-icon-catalogue.php --check` should print `Icon catalogue is current.`, and the PHPUnit file should pass.
- [ ] **Step 4: Commit**: `git commit -m "Keep the icon catalogue LF on Windows checkouts"`.

### Task 7: Record the follow-ups

**Files:**
- Modify: `docs/adr/0072-icons-in-place-of-repeated-words.md`
- Modify: `docs/evidence/icons-in-place-of-text-release-3/README.md`
- Modify: `CHANGELOG.md`
- Modify: `docs/superpowers/README.md`
- Add: `docs/superpowers/plans/2026-12-13-icons-release-3-follow-ups.md` (this plan)

- [ ] **Step 1: ADR 0072.**
  - Add a new subsection, `### Release 3 follow-up`, after "Consequences of release 3" (lines 120–124) and before `## Release 4: the operator console` (line 126). It states Tasks 2–4's rules with their measured results:
    - no word breaks below 400% text in the drawer, and none on phones up to 400%;
    - rows unchanged to 175%;
    - Snooze and Until in the label column;
    - the 430 px facts spacing, with Task 4's recorded widths.
  - Its second bullet: the 1 px Snooze offset still holds.
  - Line 43 needs no change: release 4 added its pointer forward to release 3 (D4).
- [ ] **Step 2: Evidence README.**
  - After the "Left for later" paragraph, add: "Release 4 added ADR 0072's pointer forward to release 3. The follow-up below closes the other three."
  - Add `## Follow-up`, with:
    - each finding (F1–F4, N1, N2, D1–D3, C1), its fix and its proof;
    - F4's reproduction (Task 1, step 1), failing on `main` and passing on the branch;
    - the new images;
    - `header-marks.spec.ts`: 25 passed and 5 skipped;
    - the related specs compared with `main`;
    - Task 4's widths and Task 2's before-and-after table (from this plan's "Measured before planning", re-measured by the spec);
    - Limits: WebKit, Firefox, right-to-left and assistive technology not measured.
- [ ] **Step 3: CHANGELOG.** Add a top section, `## [Unreleased] - Topic tools at large text and the archived board header`, above `## [Unreleased] - Marks beside the operator console's areas` (line 5). Give it three bullets:
  - Your watch and Status put their value on its own line rather than break a word, as on 200% text, and the chevron stays on the first line;
  - a wrapped Snooze label and the Until note start in the label column;
  - an archived board keeps Follow board beside its facts on a phone.

  End each with `[Decision](…#release-3-follow-up) · [Evidence](…/README.md#follow-up)`.
- [ ] **Step 4: Plans index.** Add this row above release 4's (line 11): `| 2026-12-13 | [Icons in place of text, release 3 follow-ups](plans/2026-12-13-icons-release-3-follow-ups.md) | Topic tools at large text, Snooze and Until alignment, the archived board's facts, and the release 3 test and checkout fixes | — |`.
- [ ] **Step 5: Leave the design docs as they are.** `DESIGN.md`, `.impeccable/design-full.md` and `.impeccable/design.json` describe the marks, not Topic tools' wrapping or the facts' spacing, so they need no edit. At `01d5a4f3`, `git grep -n "Topic tools" DESIGN.md .impeccable/design-full.md .impeccable/design.json` finds three lines:
  - the toggle's button style;
  - its settings mark;
  - `design.json`'s note that the header pills lead with their marks as Topic tools does.

  None describes wrapping or spacing. Confirm nothing contradicts the new rules.
- [ ] **Step 6: Commit.**
  - Run `git add docs/adr/0072-icons-in-place-of-repeated-words.md docs/evidence/icons-in-place-of-text-release-3/README.md CHANGELOG.md docs/superpowers/README.md docs/superpowers/plans/2026-12-13-icons-release-3-follow-ups.md`.
  - Then run `git commit -m "Record the release 3 follow-ups in ADR 0072, the evidence and the changelog"`.
  - The plan goes in with the index row so that its link resolves.

### Task 8: Qualify, publish and verify

- [ ] **Step 1: Generated checks.** Run `php bin/build-forum-css.php --check`, `php bin/build-icons.php --check`, `php bin/build-icon-catalogue.php --check`, `npm run check:assets` and `git diff --check origin/main...HEAD`. All must report current and clean.
- [ ] **Step 2: Full suite, once, on the final candidate.**
  - On Linux (authoritative), from an LF export of the candidate: `vendor/bin/phpunit`. Expected: 4,044 tests, 4,043 passed and 1 skipped by design (the Thread Intelligence migration rehearsal). Release 4's final candidate ran 4,043, and Task 5 adds one.
  - On Windows: 4,044 tests and no failures. `IconCatalogueTest` now passes. The only skips are the designed one and the POSIX-only Cloud Run contracts.
  - If anything after this run changes only records, rerun only the checks those records feed.
- [ ] **Step 3: Browser evidence.**
  - `header-marks.spec.ts`, both projects: `25 passed, 5 skipped`.
  - Run release 3's related specs on the branch and on `main`, each on a fresh database: `topic-tools`, `thread-view-study`, `thread-view-remediation`, `forum-header`, `imladris-forum-surfaces`, `mobile-board-topic` and `nav-marks`.
    - Every branch failure must also fail on `main` at the same line. Release 4's evidence lists `thread-view-study`'s two failures on `main` (desktop).
    - Leave out `gate-a`, whose timed-out theme case leaks into later files.
  - Put the counts in the evidence README.
- [ ] **Step 4: Publish.**
  - Check `git diff --name-only origin/main...HEAD -- database/migrations/` prints nothing.
  - Push the branch and open a draft PR. Its body carries the stated rules, the findings table with the task for each, the measurements, the checks and the limits.
  - Mark it ready after review. Merge only when the owner says to: merging deploys both halves.
- [ ] **Step 5: Verify production after the merge.** Workers Builds and Cloud Build deploy independently, so check both (Cloud Run runbook §5a, step 4).
  - **The Worker.**
    - Run `gh api repos/henryperkins/community-forums/commits/<merge sha>/check-runs --jq '.check_runs[] | select(.name|test("Workers")) | "\(.status) \(.conclusion) \(.output.summary)"'`. It must read `completed success`.
    - The summary's `Version ID` must be the version that `npx wrangler deployments status` shows at `(100%)`.
    - For `01d5a4f3`, both read `31196500-0c49-4522-b58f-d1c5b1326df8`.
  - **Cloud Run.** These commands need the owner's `gcloud auth login`: at 03:46 UTC on 2026-12-14, this machine's gcloud asked to reauthenticate. Ask the owner to sign in, or to run the commands and share their output.
    - `gcloud builds list --region=us-east4 --limit=5 --format='table(id,status,substitutions._SHA,createTime)'`: the build for the merge commit is `SUCCESS`.
    - `gcloud run services describe retroboards --region=us-east4 --format='value(status.latestCreatedRevisionName,status.latestReadyRevisionName,status.traffic[0].revisionName,status.traffic[0].percent,spec.template.spec.containers[0].image)'` shows:
      - one revision name three times;
      - `100`;
      - the image `us-east4-docker.pkg.dev/rising-woods-449718-v6/retroboards/app:<merge sha>`.
    - `gcloud run revisions list --service=retroboards --region=us-east4 --limit=3`: that revision is Ready (✔).
    - `for j in 5m 6h 0310 0700; do gcloud run jobs describe retroboards-cron-$j --region=us-east4 --format='value(spec.template.spec.template.spec.containers[0].image)'; done`: the service's image, four times.
  - **Health.** `/healthz` answers `{"status":"ok","database":"ok"}`.
  - **Assets.**
    - The home page loads the merged manifest's new `app-style-*.css` and `forum-theme-style-*.css`.
    - Every file of the manifest's new `version` answers 200 with its manifest SHA-256, the same check as Task 2, step 1.
  - **Changed behavior.** The live app stylesheet contains the new rules. Search it for `summary:has(>.topic-tools-value)`, `row-gap:0` and `.snooze-choice{text-align:start}`.
  - **Receipt.** Post one PR comment with:
    - the check run link and the Worker version;
    - the Cloud Build id, the revision and its traffic;
    - the four job images;
    - health and the asset results.

    Do not commit the receipt: a commit made only for proof would deploy again.
  - **The next release's pin.** Leave this PR's asset release unrecorded. The next planned change records it as its first commit, once it has checked that the release is live (runbook §5a, step 4). Task 2, step 1 does the same here for release 4's.
