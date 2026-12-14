# Icons in place of repeated words, release 3 (topic and board headers): evidence

**Date:** 2026-12-13 (UTC) · **Base:** `main` @ `05ad9af` · **Decision:**
[ADR 0072, release 3](../../adr/0072-icons-in-place-of-repeated-words.md#release-3-topic-and-board-headers)
· **Design:** [Icons in place of repeated words](../../superpowers/specs/2026-12-12-icons-in-place-of-text-design.md)
· **Plan:** [Release 3](../../superpowers/plans/2026-12-13-icons-in-place-of-text-release-3.md)
· **Asset candidate:** `2af0dfaf0fd4f829`

Local evidence only: PHP 8.3.6, Node 22.23.5, MariaDB 10.11.14, Playwright
1.61.1 and Chrome for Testing 158.0.8127.88 at 1280 × 800 (desktop) and
390 × 844 (mobile), with cases at 1440, 800, 769 and 320 px wide. WebKit, Firefox,
physical devices and manual assistive-technology testing are not covered.
Production deployment and verification are separate outcomes.

## Results

Each run of the older specs started from `tests/browser/prepare.sh` on a fresh
database; the new spec seeds what it needs and takes it away. Each failure below was compared with `main` @ `05ad9af`: `main`'s own specs,
run from a worktree against `main` served on the same kind of fresh database,
fail on the same tests, at the same line, with the same values. They are
listed under Limits.

| Check | Result |
|---|---|
| `header-marks.spec.ts` (new) | 17 passed. 3 skipped by design: the 320 px byline is a phone case, and the page without JavaScript and Larger icons are measured once, in the wide layout |
| `thread-view-study`, `thread-view-remediation`, `mobile-board-topic`, `topic-tools`, `imladris-forum-surfaces`, `forum-refinement`, `forum-header`, `avatar-display`, `startup-geometry`, `gate-a`, `nav-marks`, `fluent-icons`, `fluent-icons-complete` | 190 passed, 47 failed, 51 skipped, 8 did not run, because a file's serial cases stop at its first failure. `nav-marks` among them: 19 passed, 3 skipped by design. On `main`, without `nav-marks`: 171 passed and the same 47 failed, at the same lines with the same values. Only ports and element ids differ, and one element in one contrast list, in a `topic-tools` case that passes when its file runs alone (next row) |
| `topic-tools` alone, desktop | 10 passed, on the branch and on `main`. In the run above its 4 failures, and contrast or layout failures in 5 cases of other files, follow `gate-a`'s theme-package case, which times out on both and leaves its theme active |
| The same specs without `gate-a`, `topic-tools` and `nav-marks`, on a fresh database | 115 passed, 28 failed, 45 skipped, 8 did not run. On `main`: the same counts, and the same 28 fail at the same lines with the same values. The 19 that failed only after `gate-a` pass here, among them the chip contrast case in `thread-view-study` |
| `vendor/bin/phpunit`, full suite, on the final candidate | 4,039 tests: 4,038 passed and 1 skipped by design (the Thread Intelligence migration rehearsal runs only on its own clean database) |
| PHPUnit for each task: the header's pills and Topic tools' status, the byline's counts, the watch bell and Topic tools' Inbox controls, the board's facts, the disclosures | 78, 75, 113, 57 and 83 tests passed (tasks 2 to 6) |
| `php bin/build-forum-css.php --check`, `php bin/build-icons.php --check`, `php bin/build-icon-catalogue.php --check`, `npm run check:assets`, `git diff --check` | Current |

## What the spec measures

`tests/browser/header-marks.spec.ts` runs against the design's dataset
(`tests/browser/forum-inbox-fixture.php`) and
`tests/browser/header-marks-fixture.php`, which adds a category, "The Reading
Room": a private board erestor belongs to (Warden's study), a hidden board
(Back stair), an archived public board (Old records) and a public board
(Counting house) holding an open topic erestor wrote, with one reply from
glorfindel, which he watches at Instant and has hidden from his Inbox for nine
days. The topic's stored reply count is set to 1234, so its byline carries a
four-digit count. The spec takes the category away afterwards.

- **The pills** (topics 30, 37 and 40, both projects): each pill's first child
  is its mark, hidden from assistive technology, as wide as the pill's font
  (`1em`) and in the pill's own ink: the pin and the gavel (30); the pin, the
  lock and the circle (37); the check (40). The open tally topic shows the Open
  pill and its circle on a wide screen and no chips row on a phone.
- **The byline**: topic 30's count is the Comment mark at 16 px and `42`; the
  noun is clipped from sight and the accessibility tree reads "42 replies".
- **A long byline** (320 px phone): the tally's byline wraps, `1234` stays on
  one line beside its mark, the participants summary stays at least 44 px tall
  and nothing scrolls sideways.
- **The watch tail** (desktop): at 1440 and 800 px, and at both under 200% text
  (a 32 px root, as text-only zoom gives), the Topic tools button's tail reads
  `· Instant` after the bell, the bell sits on its word's line before it, and
  the button stays inside the facts row. At 200% the button still fits one
  line, so the spec also sets 400% text (a 64 px root) at 769 and 800 px, the
  narrowest wide layouts, where it wraps: "Topic tools" takes two lines and
  `Instant` keeps one line box, with the bell on it. Topic 30, which erestor
  does not watch, reads `· Off` after the bell-off. On a phone the tail stays
  hidden.
- **Topic tools** (both projects): Your watch and Status lead their values with
  the bell and the circle at 16 px; Snooze until tomorrow and Show in Inbox
  lead with the clock and the eye, and their labels start within 1.5 px of each
  other, measured once the drawer's slide has come to rest.
- **The board header** (both projects): Access reads Public, Private and Hidden
  after the globe, the lock and the eye-off on `/c/general`, Warden's study and
  Back stair; Old records adds the archive mark before Archived; nothing
  scrolls sideways.
- **Disclosures**: the participants summary (phone) and Board details (both
  projects) draw no list marker, end with the chevron, stay at least 44 px tall
  closed and open, and turn the chevron 90° when open.
- **Without JavaScript** (desktop): the wide participants summary shows, opens
  to the roster and turns its chevron; Board details does the same.
- **Larger icons** (desktop): the access mark, the chevron and Topic tools'
  four marks measure 20 px, the access fact keeps the end of its row, and
  Snooze's and the switch's labels still start together; the Open pill's mark
  stays `1em` and the byline's count mark 16 px.
- **Pictures** at 1440 and 390 px, light and dark: the headers of topics 30,
  37 and 40 and the tally, Topic tools open, and the headers of `/c/general`,
  Warden's study and Old records; the 320 px tally header; the button under
  200% text at 1440 and 800 px and under 400% text at 769 and 800 px; the
  roster opened without JavaScript; and Topic tools under Larger icons.

## Before and after

Captured from `main` and from this branch, signed in as erestor on the same
database with the fixture above.

| Surface | Picture |
|---|---|
| Topic 37 at 1440 px: Pinned, Locked and Open lead with their marks, and the byline counts its replies | [before-after-topic-37-1440.png](before-after-topic-37-1440.png) |
| The tally at 1440 px: the four-digit count, the Open pill and the watch bell in the Topic tools button | [before-after-tally-1440.png](before-after-tally-1440.png) |
| Topic tools at 1440 px: Your watch, Snooze, the Inbox switch and Status | [before-after-topic-tools-1440.png](before-after-topic-tools-1440.png) |
| Topic 30 at 390 px: the pills, the byline and the participants summary, closed and open | [before-after-topic-30-390.png](before-after-topic-30-390.png), [before-after-participants-open-390.png](before-after-participants-open-390.png) |
| Warden's study at 1440 px: Private after the lock, and Board details' chevron | [before-after-private-board-1440.png](before-after-private-board-1440.png) |
| Old records at 390 px: Public after the globe, Archived after the archive mark, and Board details open | [before-after-archived-board-390.png](before-after-archived-board-390.png), [before-after-board-details-open-390.png](before-after-board-details-open-390.png) |

## Found in the browser

- The watch bell in the Topic tools button first drew at 16 px instead of its
  word's size. The theme's unlayered rule that sizes every icon in that button
  to the icon size beat the layered rule the plan placed in the application
  styles, so the bell's `1em` now sits beside it in `theme.css`.
- In Topic tools, Snooze's label starts 1 px to the right of the switch's,
  the width of the Snooze button's border; the switch has none. It was left
  as it is.
- The spec's first run measured Topic tools while its drawer was still
  sliding in, so two labels read 60 px apart. The spec now waits for the slide
  to finish before measuring.

## Review

A fresh reviewer read the whole change before the pull request, compared the
accessibility tree of every changed control with `main` (identical), and
checked the plan's five focus cases in the browser on its own, at 320, 390,
768 and 1440 px with standard and Larger icons. Four held. The fifth, the
watch tail when the Topic tools button wraps, had never been reached, since at
200% text the button still fits one line. Forced to wrap at 400% text at 769
and 800 px, the tail broke `Instant` mid-word ("Instan / t") with the bell
between the two lines, where `main` keeps the word whole. This release made
the tail an inline flex box, so its text runs are flex items, and the
button's inherited `overflow-wrap: anywhere` let them break at any letter.
The tail now sets `overflow-wrap: normal`, and the spec forces the wrap and
counts the word's line boxes: 2 before the fix, 1 after. A reader meets this
only at about 350% text or more on a wide screen; phones hide the tail.

Left for later, each small: an archived board's two facts now take 184 px
instead of 152 (192 under Larger icons), so between about 361 and 420 px wide,
390 among them, Follow board moves to the second row beside Board details,
and opening Board details there moves its summary below Follow board, leaving
the open header 52 px taller than `main`'s (boards with one fact, and widths
of 430 px and up, do not change); no test checks that every workflow status
has a mark; two consecutive rules share one selector in the 680 px block;
and ADR 0072's list of what release 1 left unchanged has no pointer forward to
release 3.

Release 4 added ADR 0072's pointer forward to release 3. The follow-up below
closes the other three.

On the pull request, a review bot found that this spec ran the design's
dataset fixture before checking the database's name, so a `DB_DATABASE`
pointing at a working database would have taken that fixture's writes before
the header fixture refused it. The spec now refuses any database but an
isolated `retroboards_e2e` one before either fixture runs: pointed at an empty
database, it first reached that fixture's SQL, and now stops with no fixture
run. Two readability notes from another bot were taken: one map in
`board.php` gives a board's access word and mark, and Topic tools reads the
watch frequency once.

## Changed assertions

- `thread-view-study.spec.ts` stated that the status chip is "a word alone".
  The case is now "state status as one word and one mark": the chip still
  reads `Solved`, and it also requires the chip's decorative check and the
  same mark in Topic tools' Status.
- `AppNavMarksTest` asserted that Topic tools draws the Show in Inbox switch
  without its eye (release 2's ruling 4). It now requires the eye there.
- `AppBoardIdentityDesignTest` matched the access fact as `<dd>Public</dd>`.
  It now allows the globe before the word.

## Limits

- Not covered: WebKit, Firefox, physical devices and manual
  assistive-technology testing.
- The failures that `main` shares, by spec (both projects unless named):
  - `fluent-icons.spec.ts`: the accepted flag draws one icon where the spec
    expects two.
  - `fluent-icons-complete.spec.ts` (desktop): the composer's emoji panel
    close button sits under the bar, so the click times out.
  - `forum-header.spec.ts`: at 861 px under large text the account bar
    scrolls by 15 px (desktop) and its control measures 43.99 px (mobile);
    and the community header's third and fourth links sit on different lines
    (105 against 53), default and, on mobile, large.
  - `forum-refinement.spec.ts` (desktop): the short-viewport reply dock.
  - `imladris-forum-surfaces.spec.ts`: "Your own cross-board queue" is not
    on the page, and the condensed board identity has no New topic trigger;
    on mobile also the Follow button's tones, which do not change when on,
    and Topic tools, not rendered without JavaScript.
  - `mobile-board-topic.spec.ts` (desktop): page two's return times out on
    the back link's height (enhanced and native), and the 320 px page is
    310 px wide where the spec expects 320.
  - `thread-view-remediation.spec.ts`: the thread column is 804 px where the
    spec's measure is 646 (desktop), and the archived board's notice ("This
    board is archived and is not accepting replies.") is not on the page.
  - `thread-view-study.spec.ts` (desktop): the same 804 px column.
  - `avatar-display.spec.ts` (mobile): a reply still draws the uploaded
    avatar where the spec expects none.
  - `startup-geometry.spec.ts` (mobile): the composer is never requested on
    the home page, the thread case times out, and Topic tools is hidden
    without JavaScript.
  - `gate-a.spec.ts`: five cases on each project (the theme package, whose
    case times out with its theme still active; the composer journeys; slash
    status rows; the branding preview; and a webhook URL the destination
    guard refuses).
  - Only after `gate-a` has left its theme active: contrast or layout
    failures in `topic-tools` (four cases, desktop), `forum-refinement` (two,
    mobile), and `thread-view-remediation`, `thread-view-study` and
    `mobile-board-topic` (one each, mobile). These nine fail on `main` in the
    same run order and pass on both without `gate-a`.
- The private board's lock in the board header was first measured by PHPUnit
  alone: the seeded browser data has no private board erestor can read.
  The fixture's Warden's study covers it in the browser.
- Side defects seen on a 390 px phone and left alone, as release 2 lists them:
  the Messages heading wraps mid-word, and the floating New topic button
  covers a board row's reply count. At 200% text the signed-in top bar
  overflows, on `main` too.

## Follow-up

**Date:** 2026-12-14 (UTC) · **Base:** `main` @ `01d5a4f` · **Decision:**
[ADR 0072, release 3 follow-up](../../adr/0072-icons-in-place-of-repeated-words.md#release-3-follow-up)
· **Plan:** [Release 3 follow-ups](../../superpowers/plans/2026-12-13-icons-release-3-follow-ups.md)

The follow-up closes ten findings, each under the ID its plan gives it: four
from release 3's pull request review (F1 to F4), two code review nits (N1,
N2), the three items left for later that release 4 did not close (D1 to D3)
and a merge check on Windows (C1). Its visible fixes change styles only: no
template, accessible name or role.

Local evidence only, on Windows 11: PHP 8.3.37, Node 24.15.0, MariaDB
10.11.19, Playwright 1.61.1 and its Chromium 149.0.7827.55 at 1280 × 800
(desktop) and 390 × 844 (mobile), with cases at 1440, 414, 390 and 320 px
wide. The interface font there is Segoe UI, narrower than the Linux fonts
release 3 was measured with. The archived board's widths were also measured
under DejaVu Sans, in WSL's Chromium of the same build. Production
deployment and verification are separate outcomes.

### Findings, fixes and proof

- **F1: Topic tools broke words at large text** (review, important). On
  `main` the label and value of Your watch and Status shrank into each other
  until a word broke. In the 392 px drawer at 1440 px the Status of topic 30,
  the decision topic, broke from 187.5% text ("Statu / s") and the tally's
  Instant from 200% ("Instan / t"); on a 320 px phone both broke from 175%.
  At 400% text under Larger icons, Your watch's "Off" ran 4.16 px under its
  label. Wherever a row wrapped, the chevron left the label's first line, by
  19.7 to 23.3 px at 175% and 200%. Now Your watch and Status let the value
  take a line of its own under the label, at the row's end, and the chevron
  is placed at the end of the first line. At small text (the member's
  Smaller text is a 14 px root) a value summary's padding, not its minimum
  height, makes up its 44 px, which keeps the chevron on the label's first
  line there too. The new case "Topic tools moves a value under its label
  before it breaks a word, and never runs sideways" measures both rows at
  1440, 390 and 320 px and at seven text sizes from 75% to 400% (12 to 64 px
  roots): as erestor at both icon sizes, on the tally (Instant; Open, a
  disclosure) and on topic 30 (Off; Decision made, a static row); as elrond,
  a moderator, whose Status on topic 30 is a disclosure; and without
  JavaScript at 1440 px, where the drawer is inline, at 100% and 200%. Words
  stay whole up to 200%. At every size label and value never overlap,
  nothing leaves its row, the drawer never scrolls sideways and the chevron
  sits within 1.5 px of the label's first line; up to 100% label and value
  share their first line. Without the fix the case failed on both projects,
  with "Instant" broken at 200% text at 1440 and 390 px; it passes.
- **F2 and N1: Snooze and the Until note** (review, minor; code review,
  nit). Once "Snooze until tomorrow" wrapped, from 162.5% text, its lines
  were centred: at 175% in the drawer the second line started 62 px into the
  label column but only about 15.4 px right of the first, which started
  about 47 px in. (The plan's "62 px right of the first" measures from the
  label column.) A hidden topic's "Until …" note started at the row's edge,
  36 px left of the switch's own note at 100% text. Now every line of
  Snooze's label starts in the switch label's column, and the Until note
  starts with the switch's note. The new case "Topic tools starts a wrapped
  Snooze label and the Until note in the label column", as erestor on the
  tally at 1440 and 390 px and at 100%, 175% and 200% text, checks that the
  wrapped label's lines start within 0.5 px of each other (at 175% and
  200%), that the note's first line starts within 0.5 px of the switch's
  note and of the switch's label, and that Snooze's and the switch's labels
  start within 1.5 px. Without the fix it failed on both projects at 100%,
  on the note; with the note's rule alone, at 175%, on Snooze's lines; with
  both rules it passes. Measured from 100% to 200% text, Snooze's lines and
  the note now start in the label column, 0 px off. Snooze's label still
  starts 1 px right of the switch's, the width of its border, as release 3
  recorded.
- **D1 and D3: an archived board's header on a phone** (left for later).
  Release 3's marks widened an archived board's two facts, so on a phone
  Follow board dropped to the second row beside Board details, and opening
  Board details there moved its summary 52 px down, below Follow board. At
  430 px and below the rule between two facts now has `--space-2` on either
  side (22 px above), so the archived board's facts take 148.20 px instead of
  176.20 (156.20 instead of 184.20 under Larger icons), and the facts sit
  `--space-2` from Follow board (`--space-3` from 431 to 680 px). D3's
  repeated selectors, two rules in the 680 px block and two at the base
  level, are each folded into one rule. The folds alone change no computed
  value in the board header: 0 of 2,303,416 values per project differ, over
  three boards, ten widths from 320 to 1440 px, both icon sizes and Board
  details closed and open. The new phone case "an archived board keeps
  Follow board beside its facts on a phone", at both icon sizes, reads the
  fix's values at 390 px from computed styles, which do not depend on the
  fonts: the facts sit `--space-2` from Follow board (the aside's column
  gap), the rule between them has `--space-2` on either side, and the first
  fact starts and the last ends with no padding. At 414 px it checks that
  Follow board shares the facts' row, that Board details takes a row of its
  own, that opening it leaves its summary where it was (within 0.5 px) and
  that nothing scrolls sideways; at 390 px it checks the same wherever
  Follow board fits beside the facts, as it does with Segoe UI, and
  otherwise records the widths as a test annotation (W2 under Limits).
  Without the fix it fails at 390 px on any fonts: the gap is 12 px
  (`--space-3`) where it expects 8, and the rule has 22 px on either side.
  With Segoe UI the 414 px rows pass without the fix too, since Follow
  board then dropped only below 392 px (400 under Larger icons). With the
  fix it passes. Its widths, and the gap's reach on other boards, are under
  Measurements below.
- **F4: the spec's topic ids** (review, nit). `header-marks.spec.ts` visited
  topics 30, 37 and 40, ids that depend on what created topics first;
  release 4 recorded it failing after other specs. Its fixture now finds the
  decision, conduct and retention topics by title, as the dataset fixture
  does, checks each one's board and reports their ids; the pictures keep
  their `topic-30`, `topic-37` and `topic-40` names. Run after
  `tests/browser/thread-view-fixture.php`, which creates a topic first and
  so moves the dataset's later topics up one id, the old spec failed its
  pill case on both projects: on the desktop topic 37 drew only Open's mark,
  and on the phone the chips row was hidden. The fixed spec passed with that
  fixture run first and without it, 18 passed and 4 skipped at that point,
  with W1's case left out, as runs then needed; the case now runs last, so
  runs need no filter (W1 under Limits). The fix also changed the two visits
  to the decision topic in W1's case: the desktop one has not run on
  Windows, and under Linux fonts it ran and passed (under Qualification).
- **N2: the spec's member** (code review, nit). The spec saved comfortable
  density and the system theme on the shared member erestor and restored
  neither. Its fixture now records erestor's stored theme, density and icon
  size before the run and puts them back after it, removing any he did not
  have. Checked end to end with the dark theme and Larger icons stored
  first: both were back after the run.
- **F3: the watch bell's class** (review, minor). `AppHeaderMarksTest`
  matched the Topic tools button's bell with `contains(@class, …)`, so
  `icon-bell` also matched `icon-bell-off`. It now requires one mark in the
  tail, carrying the exact class. With the tail made to draw the bell-off
  for every watch, the old check passed and the new one fails ("Instant
  carries icon-bell").
- **D2: every status's mark** (left for later).
  `RowPartialsTest::test_every_workflow_status_draws_its_mark` ties a fixed
  map of the five statuses and their marks to
  `ThreadWorkflowService::STATUSES` and checks that
  `partials/topic_status_mark` draws exactly that mark for each. It fails
  for Archived when the partial loses its `archived` arm, and on its key
  check when a status is added without a mark. With F3's change, both test
  files pass: 14 tests, 325 assertions.
- **C1: the icon catalogue on Windows** (merge check). With
  `core.autocrlf=true` Git checked out
  `docs/design-system/icon-catalogue.html` with CRLF, so
  `IconCatalogueTest::test_the_catalogue_is_current`, which compares the
  page byte for byte, failed though the committed page was current
  (`i/lf w/crlf`). `.gitattributes` now gives the page `text eol=lf`, as it
  gives `src/Support/IconSet.php`. Checked out afresh, the page shows
  `i/lf w/lf attr/text eol=lf`, renormalizing stages nothing, the builder's
  `--check` reports it current and the test passes (3 tests, 350
  assertions). A Windows checkout made before the rule keeps its CRLF copy
  until it deletes the page and checks it out once more after the merge.

### Pictures

| Surface | Picture |
|---|---|
| Topic tools on the tally under 200% text, at 1440 and 390 px: Your watch's "Instant" sits on its own line under the label, at the row's end, with the chevron on the first line; Status keeps "Open" beside its label, since the two fit | [1440-topic-tools-200-percent-text.png](1440-topic-tools-200-percent-text.png), [390-topic-tools-200-percent-text.png](390-topic-tools-200-percent-text.png) |
| The same on a 320 px phone. The picture is 324 px wide, since the page already scrolls sideways by 4 px at 200% (P1 under Limits); it shows a dimmed band at the top and cuts off "Topic management". It is not taken at 400%, where the sheet opens off screen; the 400% cases are still measured | [320-topic-tools-200-percent-text.png](320-topic-tools-200-percent-text.png) |
| Old records at 390 px, standard icons: Access, Status and Follow board share a row, and Board details opens on its own row below them | [390-board-archived-header-follow-up.png](390-board-archived-header-follow-up.png), [390-board-archived-details-open-follow-up.png](390-board-archived-details-open-follow-up.png) |

Release 3's own Topic tools pictures above, `before-after-topic-tools-1440.png`
among them, were taken before this follow-up and were not taken again: their
Until note still starts at the row's edge.

### Measurements

Topic tools' value rows, from a separate measurement pass over the new
test's cases with 187.5% text added, on `main`'s styles and with the fix.
The padding for small text came after this table and changes nothing from
100% text up. The phone figures at 300% and 400%, and at 200% on the 320 px
phone (by 4 px), are on a sheet the page's overflow has widened (P1).

| | 1440 px drawer (desktop) | Phones (390 and 320 px) |
|---|---|---|
| Rows the same height as on `main` | 100%: 14 of 14; 175%: 12 of 12 | 100%: 24 of 24; 175%: 18 of 24 (6 rows 4.9 px shorter, where `main` broke a word at 320 px) |
| 187.5% | 8 of 12 the same; 4 rows 5.25 px shorter, where `main` broke "Statu / s" | 10 of 24 the same; the others up to 5.25 px shorter |
| 200% | 8 of 14 the same; the others up to 5.61 px shorter | 8 of 24 the same; −5.61 to +33.58 px (a line taller at 320 px, where `main` broke a word) |
| 300% / 400% | −42 to +59 px / −101 to −224 px, where `main` broke words across many lines | −17 to +59 px / −22 to +78 px |
| Words broken | Only at 400%: "Instan / t" and "Decisi / on", each wider than the 392 px drawer's row | None at any size |
| Value on its own line | 34 rows | 76 rows |

At 12, 14 and 16 px roots (75%, 87.5% and 100% text) the chevron's offset
from the label's first line and the row's height equal `main`'s at both icon
sizes: +0.41 px and 44 px, +0.30 px and 44 px, and +0.69 px and 46.39 px.

An archived board on the phone project, as erestor, from 340 to 440 px wide
in 2 px steps: the narrowest width at which Follow board stays beside the
facts. The DejaVu Sans figures come from the board's page saved with its
three stylesheets and laid out in WSL's Chromium; laid out on Windows, the
same pages reproduce the Segoe UI figures exactly.

| Fonts, icons | On `main` | With the fix |
|---|---|---|
| Segoe UI (Windows), standard | 392 px | 360 px |
| Segoe UI, Larger | 400 px | 368 px |
| DejaVu Sans (Linux), standard | 424 px | 392 px |
| DejaVu Sans, Larger | 432 px | 400 px |

With Segoe UI, below those widths Follow board shares the second row with
Board details, and opening Board details moves its summary 52 px down; from
them up, Board details has its own row and opening it moves nothing. Nothing
scrolls sideways at any width, open or closed.

The narrower column gap applies to every board at 430 px and below. A board
with one fact keeps Follow board beside it at every width, but its closed
Board details now joins that row 8 px narrower than before: from 392 px on
the general board (400 before), 396 px on a private board (404) and 400 px
on a hidden one (408), each 8 px more under Larger icons. In each 8 px band
the closed header is 52 px shorter, and opening Board details moves its
summary 53 px down to a row of its own, as those boards already did at their
old widths. Under DejaVu Sans the narrower gap makes no such difference at
430 px or below.

### Qualification

The candidate is `c22d95c5`, the branch's code before this records-only
change. `header-marks.spec.ts` ran unfiltered on Windows, on a fresh private
database, in Chromium 149.0.7827.55 from Playwright 1.61.1 with Segoe UI. It
also ran under Linux fonts: in WSL's Ubuntu 26.04, with the same Chromium
build and DejaVu Sans 2.37, read back from the browser for the board header,
the topic header and Topic tools. For that run the app was served from a
Linux PHP container. PHPUnit ran the full suite on Linux, which is
authoritative, and on Windows. On Linux it ran in Docker
(`retroboards-qualification-tests:local`, PHP 8.2), from an LF `git archive`
of the commit plus `vendor`, on a new empty database on MariaDB 10.11.19. On
Windows (PHP 8.3.37) it ran `tests/Integration`, then `tests/Unit`, on a
private test database.

| Check | Result |
|---|---|
| `header-marks.spec.ts`, Windows | 24 passed, 1 failed, 5 skipped. The failure is release 3's watch-tail case on the desktop, at its 769 px, 400% precondition (W1). It now runs last, so it stops nothing else |
| `header-marks.spec.ts`, Linux fonts | 25 passed, 5 skipped, no failures (desktop 13 passed and 2 skipped; mobile 12 passed and 3 skipped), the plan's count. The watch-tail case passes, and its desktop visit to the decision topic ran and passed (`· Off` after the bell-off). That closes the gap the Windows runs leave (W1). The archived board's case recorded a `fonts` annotation at 390 px for each icon size: the facts and Follow board need 319.89 px (327.89 px under Larger icons), and the aside has 318 px. All its 414 px checks passed (W2) |
| `vendor/bin/phpunit`, full suite, Linux | 4,044 tests, 43,835 assertions, 1 skipped by design (`AppThreadIntelligenceMigrationTest`'s 0077 down-and-up rehearsal, which runs only on its own throwaway database). Exit 0 |
| `vendor/bin/phpunit`, full suite, Windows | `tests/Integration`: 3,163 tests, 27,650 assertions, 1 skipped (the same designed skip). `tests/Unit`: 881 tests, 16,148 assertions, 5 skipped (the POSIX-only Cloud Run contract cases, which the Linux run covers: three in `CloudRunBrowserCiContractTest` and one each in `CloudRunBrowserCiUploaderContractTest` and `CloudRunDeploymentContractTest`). 4,044 in all, no failures. `IconCatalogueTest` now passes on Windows (C1) |
| `php bin/build-forum-css.php --check`, `php bin/build-icons.php --check`, `php bin/build-icon-catalogue.php --check`, `npm run check:assets` | Current at `9f4116b2`. The final review's fixes rebuilt the generated files, and they were current again at `c22d95c5` |
| `git diff --check origin/main...HEAD` | Clean. No migration changed |

Release 3's related specs ran on Windows against the candidate, each on a
fresh private database, and were compared with `main` @ `01d5a4f3`, run the
same way. Every failure on the branch also fails on `main` at the same file,
line and project, with the same message. `topic-tools.spec.ts`'s fixture
refuses a database whose name does not end in `_e2e`, so it ran on such a
database. `gate-a` was left out, as the plan says.

| Spec | Branch | `main` |
|---|---|---|
| `topic-tools` | 20 passed | 20 passed |
| `thread-view-study` | 31 passed, 1 failed (`:589`, desktop), 16 skipped | The same |
| `thread-view-remediation` | 17 passed, 3 failed (`:234` desktop; `:707` desktop and mobile), 14 skipped | The same |
| `forum-header` | 26 passed | 26 passed |
| `imladris-forum-surfaces` | 5 passed, 6 failed (`:278` and `:399` desktop and mobile; `:459` and `:587` mobile), 3 skipped | The same |
| `mobile-board-topic` | 21 passed, 3 failed (`:120` twice and `:200`, desktop) | The same |
| `nav-marks` | 11 passed, 2 failed (`:402` desktop and mobile), 1 skipped, 8 did not run | `:402` is a race on `main` too: in three runs it passed once, failed on mobile once, and failed on both projects once (N3) |

The asset candidate is manifest version `783026f50b50c0b5`:
`app-style-CtfJaFJB.css` and `forum-theme-style-VBqDETB3.css` are new, and
`forum-base-style-CH7RA7wA.css` and every script are unchanged.
`deployedReleases` stays `3d461ab6f203515b`, `2af0dfaf0fd4f829` and
`ea6a752177bd597b`. As step 4 of the Cloud Run runbook's
[§5a](../../runbooks/deployment-cloud-run.md#5a-ordinary-releases-and-optional-broad-browser-regression)
says, the next planned change records `783026f50b50c0b5` as deployed in its
first commit, once it has checked that the release is live.

### Limits of the follow-up

- Not covered: WebKit, Firefox, right-to-left layouts, physical devices and
  manual assistive-technology testing.
- **W1, pre-existing.** Release 3's case "the watch tail carries its bell on
  its word's line inside the facts row" fails with Windows' fonts at its
  769 px, 400% check: it expects the Topic tools button to wrap there, and
  in Segoe UI the button fits one line. The file runs its cases in order and
  stops a project at its first failure. While the case stood among the
  others, the desktop cases after it did not run, so the follow-up's Windows
  runs left it out (`--grep-invert "watch tail carries its bell"`); in the
  unfiltered runs it was the only failure. It now runs last, its body
  unchanged, so its failure stops nothing else and Windows runs need no
  filter; it is still their only failure. Its failing check is release 3's
  and is unchanged. F4's fix changed the case's two visits to the decision
  topic. The desktop one comes after that check, so it has not run on
  Windows; the phone branch makes the same visit and checks the same
  bell-off mark, and passes. Under Linux fonts the case passes, and the
  desktop visit ran and passed (under Qualification).
- **W2.** Follow board shares a row with the archived board's facts at
  390 px only with Windows' fonts. Under DejaVu Sans the board's first row
  needs 319.89 px (327.89 px under Larger icons) of the 318 px it has at
  390 px, so Follow board still drops there. No single width's rows fail
  without the fix and pass with it under both fonts: at 390 px they do so
  only with Segoe UI, and at 414 px only with DejaVu Sans. So the case pins
  the fix's values at 390 px from computed styles, which fail without the
  fix and pass with it on any fonts, checks the rows at 414 px always, and
  checks them at 390 px only where Follow board fits beside the facts; under
  DejaVu Sans it records the 390 px widths as a test annotation instead of
  failing. At 414 px the rows hold under DejaVu Sans by the widths measured
  (Follow board beside the facts from 392 px, 400 under Larger icons). Run
  with those fonts (under Qualification), the case recorded a `fonts`
  annotation at 390 px for each icon size, with the same widths: the facts
  and Follow board need 319.89 px (327.89 px under Larger icons), and the
  aside has 318 px. All its 414 px checks passed.
- **M1.** The build's minifier, lightningcss 1.33.0 under Vite 8's default
  targets (which include Firefox 114, without `:has()`), splits a selector
  list that mixes `:has()` with a plain selector. Beside a rule with that
  plain selector it merged the plain half into that rule and silently
  dropped the `:has()` half. The plan's grouping of the value rows lost the
  summaries' `flex-wrap: wrap; row-gap: 0` that way, so those declarations
  now stand in a rule of their own. A declaration-level scan of all three
  shipped stylesheets found no other loss; no build check guards against it.
- **P1, pre-existing.** The topic page scrolls sideways on a phone at large
  text: the tally by 4 px at 200%, 159 px at 300% and 315 px at 400% at
  320 px wide, and by 90 px at 300% and 245 px at 400% at 390 px. The
  phone's layout viewport widens with it, so at 300% and 400% Topic tools'
  sheet is 401 to 635 CSS px wide, and at 320 px and 400% it opens off
  screen. The topic's sticky composer dock can also cover the Topic tools
  button there, so the new case opens Topic tools before it enlarges the
  text. Topic tools' own rows hold; the page's overflow is outside this
  follow-up.
- **N3, pre-existing.** `nav-marks.spec.ts:402` ("the Actions and More menus
  lead every action with its mark, and Help shows once") counts the Actions
  panel's buttons before `app.js` has revealed the panel, so it races the
  script: it failed in 2 of 3 runs on `main` and in all three plain runs on
  this branch. With one more round trip after the click the file passes, 19
  passed and 3 skipped, as in `main`'s first run.
