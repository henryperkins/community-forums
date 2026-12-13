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
