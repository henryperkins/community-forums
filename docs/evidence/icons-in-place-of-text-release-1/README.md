# Icons in place of repeated words, release 1 (topic rows): evidence

**Date:** 2026-12-13 (UTC) · **Base:** `main` @ `683d3ed` · **Decision:**
[ADR 0072](../../adr/0072-icons-in-place-of-repeated-words.md) · **Design:**
[Icons in place of repeated words](../../superpowers/specs/2026-12-12-icons-in-place-of-text-design.md)
· **Plan:** [Release 1](../../superpowers/plans/2026-12-12-icons-in-place-of-text-release-1.md)
· **Asset candidate:** `0202792f3c1cd9c2`

Local evidence only: PHP 8.3.6, Node 22.23.5, MariaDB 10.11.14, Playwright
1.61.1 and Chrome for Testing 158.0.8127.88 at 1280 × 800 (desktop) and
390 × 844 (mobile), with cases at 320, 360, 768 and 1440 px wide. WebKit,
Firefox, physical devices and manual assistive-technology testing are not
covered. Production deployment and verification are separate outcomes.

## Results

Every browser run followed `tests/browser/prepare.sh`; the row specs also
seed the design's dataset (`tests/browser/forum-inbox-fixture.php`). Each
failure below was compared with `main` @ `683d3ed`, served from a worktree
against the same database, and is listed under Limits.

| Check | Result |
|---|---|
| `row-marks.spec.ts` (new) | 18 passed. 8 skipped by design: the phone layout runs in the mobile project only, the mark sizes in the desktop project only |
| After review: `topic-row-consolidation`, `forum-inbox-remediation`, `inbox-reading-hardening`, `release-4-discovery`, `subject-discovery-release-a`, `fluent-icons`, `tag-discovery`, `tag-first` | 126 passed, 20 failed, 5 skipped, 47 did not run. All 20 fail on `main` (listed under Limits). Run again without them on a fresh database: 169 passed, 5 skipped, none failed |
| After review: `inbox-controls-polish`, `inbox-accessibility-hardening` (private database) | 21 passed, 13 failed: the same 13 as before review, which fail on `main` |
| `release-4-discovery`, `subject-discovery-release-a`, `topic-row-consolidation`, `forum-inbox-remediation`, `inbox-reading-hardening`, `fluent-icons`, `forum-refinement`, `conversation-mentions`, `board-index-hardening`, `board-index-remediation` | 166 passed, 26 failed, 11 skipped. 47 did not run, because a file's serial cases stop at its first failure. 25 of the 26 fail on `main`; the other is order-dependent (see Limits). Run again without the cases that fail on `main`: 146 passed, 10 skipped, none failed |
| `inbox-controls-polish`, `inbox-accessibility-hardening` (private database, as they require) | 21 passed, 13 failed. The same 13 fail on `main` |
| `mobile-board-topic`, `forum-header`, `tag-discovery`, `tag-first`, `tag-taxonomy`, `topic-row-consolidation`, `imladris-forum-surfaces` | 99 passed, 29 failed, 4 skipped. The same 29 fail on `main`, by name and assertion |
| PHPUnit: the row partials, the Inbox, Discussions, board and runtime-asset tests | 96 tests passed; after review, with the tag, fidelity and runtime tests, 104 passed |
| `php bin/build-forum-css.php --check`, `php bin/build-icons.php --check`, `php bin/build-icon-catalogue.php --check`, `npm run check:assets` | Current |
| Shorter Discussions rows: the changed cases in `row-marks`, `subject-discovery-release-a` and `release-4-discovery` | Each failed first on the 44 px boxes (a 44 px Unread link; a tag link 17.7 px taller than its pill), then passed: 1 and 12 passed |
| Shorter Discussions rows: `row-marks`, `topic-row-consolidation`, `release-4-discovery`, `subject-discovery-release-a`, `tag-discovery`, `tag-first`, `tag-taxonomy`, without the cases that fail on `main` | 156 passed, 9 skipped, 1 failed: `tag-taxonomy`'s 320 px large-text card (mobile), which fails on `main` on the same assertion (viewport ratio 0.9989). `row-marks` alone on a fresh database: 18 passed, 8 skipped |
| Large text on a board: the new `row-marks` case | Failed first (with Large text the count started 9.5 px left of its column), then passed |
| After the large-text fix: `row-marks`, `topic-row-consolidation`, `mobile-board-topic`, `forum-header`, `tag-discovery`, without the cases that fail on `main` | 76 passed, 10 skipped, 14 failed: the `forum-header` (861 px account and community identity) and `mobile-board-topic` cases listed under Limits, which fail on `main`. Phone board rows measure the same with and without the new wrap, which never applies there |
| `vendor/bin/phpunit`, full suite, on the final candidate | 4,022 tests: 4,021 passed and 1 skipped by design (the Thread Intelligence migration rehearsal runs only on its own clean database). An earlier full run failed two tests that pinned the old contract (below) |

## What the spec measures

`row-marks.spec.ts` drives Discussions (and a tag page), a board page and the
Inbox as one member, in comfortable density, the OS theme and standard icons.

- **The closing line.** At 390 px the first row's author, count and time share
  one line (middles within 6 px), the count is right of the author and the time
  right of the count, the count still reads "N replies" and the time "… ago" to
  a screen reader, and nothing scrolls sideways.
- **A board byline beside a status pill.** At 390 px the author and the
  assignment note share a line, and the byline stops before the count, on a
  row with a status pill, an assignment and a snooze.
- **An Inbox note beside the author.** In the Snoozed and Assigned views, at
  360, 375, 390, 412, 414, 428 and 430 px, as listed, in the Commended order,
  with the longest note ("Until you turn it back on") and with a count of
  12345: the count and the time share the author's line, right of it, and the
  author is as wide as it is with the row's notes taken away.
- **The board's sign.** On Discussions, in both projects, each row's board
  link draws its `#` on the name's line, its visible text begins with `#`, and
  the author's does not.
- **The count's baseline.** The count's digits sit on the time's baseline
  (glyph bottoms within 1 px, same type size) on a tag page, beside a
  Discussions Unread link, on a board and in the Inbox.
- **Pinned and Locked.** On a tag page, a board and the Inbox, in both
  projects, each pinned row's marks sit on its title's last line (middles
  within 4 px) and after its last word. On Discussions the pinned and locked
  row is also copied with titles of 3 to 15 words and measured at every 3 px
  from 320 to 767 (mobile) and every 8 px from 768 to 1440 (desktop).
- **A long name and a large count.** The first row gets a 62-character author
  and a count of 12345. At 320 px the name truncates, the count and the time
  stay on screen, the row is no wider than its list and nothing scrolls
  sideways. At 768 px the count and the time stay inside the row. At 1440 px
  the Discussions Replies column holds the bare number on one line (its mark is
  not drawn there) and the board's activity column holds count and time on one
  line.
- **Targets.** At 390 px the Discussions Unread link, board link and tag are
  at least 24 px and under 44 px, and touch neither each other nor the title;
  the Inbox star and row menu are at least 44 × 44 px, and the Inbox star
  stands beside the details.
- **Large text on a board.** At 1440 px, with the member's Large text and with
  text at 200% (a 32 px root, as text-only zoom gives), a row with a status
  pill, a count of 9999 and an `11mo` stamp keeps its count and time inside the
  104 px activity column and clear of the pill. With Large text nothing scrolls
  sideways.
- **Mark sizes.** With icon size Larger and Standard, a row's count mark is
  16 px and a pill's mark equals the pill's font size; the bell grows.
- **The Inbox row menu without JavaScript.** At 390 px the opened menu's panel
  is inside the viewport and below the row's details.
- **Contrast.** The pinned mark and the count mark reach 3:1 against their row
  in light and dark, on a tag page, a board and the Inbox.

## Rows: height and words

Mean row height and the words a sighted reader sees (text laid out larger than
a pixel, outside clipped and hidden elements), over the first ten rows of each
list (the board has five), signed in as the dataset's member. `main` and this
branch were measured on the same freshly prepared database.

| List | Rows | `main` px | Branch px | Change | `main` words | Branch words | Change |
|---|---|---|---|---|---|---|---|
| 390 Discussions, page 1 (the seed's topics) | 10 | 156.5 | 116.5 | −25.6% | 173 | 153 | −11.6% |
| 390 Discussions, the design's dataset (page 2) | 10 | 162.1 | 130.1 | −19.7% | 163 | 138 | −15.3% |
| 390 board (`/c/audit-trails`) | 5 | 126.9 | 124.7 | −1.7% | 86 | 70 | −18.6% |
| 390 Inbox | 10 | 174.3 | 131.4 | −24.6% | 331 | 288 | −13.0% |
| 1440 Discussions, page 1 | 10 | 71.4 | 71.4 | 0% | 163 | 153 | −6.1% |
| 1440 Discussions, the design's dataset | 10 | 71.0 | 71.0 | 0% | 153 | 138 | −9.8% |
| 1440 board | 5 | 68.5 | 68.6 | +0.1% | 86 | 70 | −18.6% |
| 1440 Inbox | 10 | 151.6 | 136.3 | −10.1% | 331 | 288 | −13.0% |

Measured again after review on a freshly prepared database. The board's `#`
on Discussions rows is a text node of its own and counts as a word here, as
the Inbox's `#` already did on both sides; without it Discussions shows 12 to
22 percent fewer words, as it did before review.

Words fall on every list. Height falls in the Inbox, where the star and the
menu no longer take a line of their own and the author, count and time share
the details line. A Discussions row on a phone still has three lines
(headline, board and tags, then the closing line), as it had on `main`; it is
shorter because its board, tag and Unread links now take the 24 px floor
instead of 44 px boxes (see "Shorter Discussions rows"). On a wide screen the
row is two lines either way. Board rows depend on their status:
a row with no status loses a line (123 to 101 px on `/c/audit-trails`), while a
row with a status and no tags keeps a line for the pill alone, at the right
under the title (129 to 132 px). On `/c/general` at 360 × 800, where the
`mobile-board-topic` spec measures it, the second row now ends at 791 px
instead of 830 px. The proposal's mock-ups (157 to 143 px on Discussions,
157 to 136 px on a board) assumed the pill after the title and denser demo
data.

## Shorter Discussions rows

The first build kept a Discussions row at its height on a phone (157 px at
390 px), and ADR 0072 left a shorter row to the owner, who asked for one on
2026-12-13. Three versions were mocked up in the browser on the branch, over
ten tagged topics like the live forum's, six of them unread:

| Version | 390 px | 375 px | 360 px | 320 px |
|---|---|---|---|---|
| As built first | 161.5 | 167.8 | 175.1 | 196.4 |
| Smaller links: 24 px instead of 44 px boxes | 131.1 | 137.4 | 142.7 | 160.0 |
| A fuller last line: author, count and time join the board's line when they fit | 153.4 | 159.7 | 167.0 | 190.7 |
| Both | 125.1 | 131.3 | 134.6 | 154.3 |

Tags are what keep a row's facts from sharing one line on a phone, so the
fuller last line helps only untagged topics (on the seed's, 157 to 109 px at
390 px). The owner chose the smaller links the same day, and this branch
builds them: below 768 px a Discussions row's board, tag and **Unread →**
links take `--row-link-min-size` (24 px, the WCAG 2.2 AA floor) instead of
`--control-min-size`. From 768 px to 860 px they keep 44 px boxes; the Inbox's
star and menu and every other phone control keep 44 px. The cost: a board or
tag link is a smaller target than before, though never under 24 px and never
touching another target or the title. The design system's 44 px rule for
phone tag links (`.impeccable/design-full.md`) now names this exception.

Three specs pinned 44 px boxes on these links and were changed to the new
contract, not skipped: `row-marks.spec.ts` ("targets beside the closing line
keep their floors and do not overlap": at least 24 px, under 44 px, apart from
each other and the title; the Inbox controls still at least 44 px),
`subject-discovery-release-a.spec.ts` (unread rows: a 24 px floor and under
44 px below 768 px, 44 px at 800 px), and `release-4-discovery.spec.ts` (a
phone row's tag link is its pill, at least 24 px).

## Found in the browser

1. **The Discussions count sat high on a phone.** Centred on its mark, the
   count's number sat 2.1 px above the time on read rows and 4.2 px beside the
   Unread link. `.row-count` now aligns on the baseline and centres only its
   mark.
2. **Inbox pins fell onto a line of their own.** As separate flex items, the
   pin and the lock dropped under a wrapped title at 520 px and below, and
   beside an open reading pane. The title and its marks are now one inline
   item (`.thread-title-text`), so the marks follow the title's last word, as
   on Discussions and board rows.
3. **The narrowest Inbox rows.** Below 375 px, two 44 px targets beside the
   details left the board and the author a few letters, so the star and the
   menu take a line of their own under the closing line, at the right.
4. **A wide pill squeezed the board byline.** With one content-sized grid
   track, a status pill's width on the middle line also narrowed the byline on
   the closing line, so "Lindir", "assigned to @erestor" and the snooze date
   stacked into three lines (174 px against `main`'s 150). Board rows now have
   two content-sized tracks, so each line splits at its own point; the row is
   153 px.
5. **While building.** A board title is set as inline text so its marks follow
   the last word; below 375 px a board row's status pill takes its own line,
   because a 320 px tags line beside "Needs answer" broke a tag name mid-word;
   and the Inbox count and time are kept together, since they broke apart at
   390 px.

## Found in review

A fresh reviewer read the whole change before the pull request. Each finding
fixed here was first reproduced by a test that failed, then fixed.

1. **An Inbox note squeezed the author.** On a phone the author gave way to
   anything after the time: in the Snoozed view at 360 px the snooze date left
   the name 43 px of its 174. An author floor was tried first and dropped: at
   375 and 390 px the closing line is 159 and 174 px, so a readable floor
   pushed the count and the time off the author's line. A row's notes
   (commends, an assignment, a snooze) now take a line of their own under the
   closing line, only when there is one.
2. **The board read as the author.** Without a visible "by", a wide
   Discussions or tag row read "the-archive Erestor", two muted names side by
   side. The board link now draws the board's `#`, as Inbox rows, breadcrumbs
   and board headers already do.
3. **Marks alone under a Discussions title.** Swept across title lengths and
   widths, about one title in twelve left the pin and the lock on a line of
   their own. The Discussions headline now uses `text-wrap: pretty`, as the
   board and Inbox title lines already did. It acts only on a short last line:
   where a status pill follows the marks under a title that fills its last
   line, the marks lead the pill onto the next line (the 390 px Discussions
   shots show one), as the Pinned pill did on `main`.
4. **Discussions and board rows are not shorter on a phone.** Recorded in
   ADR 0072 at first. The owner then asked for shorter Discussions rows and
   chose the smaller links (see "Shorter Discussions rows"). Board rows stand,
   at 125 px against 127 on `main`.
5. **The stamp and the spoken time read the clock apart** (from the code
   review on the pull request). A row printed its short stamp and its long
   form from two clock readings, so a second ticking over between them at a
   unit's edge could show "59m" and say "1 hour ago". The row now reads the
   clock once and passes that instant to both. The race itself cannot be timed
   in a test, so the test that failed first pins what the fix rests on:
   `ShortDatetimeTest` hands both forms a fixed instant and checks each side of
   every unit's edge, which failed while the helpers read the clock themselves.
6. **Large text ran a board row's count and time into its status pill** (from
   a CodeRabbit note on the pull request). A board's activity column is
   104 px, and the count and the stamp now share one line there that could not
   wrap. With the member's Large text a four-digit count and an `11mo` stamp
   left the column by 10 px; with text at 200%, as browsers' text-only zoom or
   a very large default font gives, even a two-digit count ran into the pill.
   On `main` the column's two lines wrapped inside it. The stamp now wraps under
   the count when the two do not fit (`flex-wrap`, a `--space-1` row gap), so
   the usual row keeps its one line. The test that failed first is the
   "Large text on a board" case above.

## Tests that pinned the old words

Each was changed to the contract the design sets, not skipped. Each changed
case passes.

- `fluent-icons.spec.ts`: a pill's mark equals the pill's font size at both
  icon sizes, instead of a fixed 9 px.
- `forum-inbox-remediation.spec.ts`: each reason pill leads with its mark (the
  words are matched after it); no row carries "Starred by you"; Pinned is a
  named mark after the title, not a pill; the Decision pill keeps its word and
  draws the Gavel.
- `release-4-discovery.spec.ts`: the count and the time share a line measured
  by their middles (the count carries a 16 px mark), and below 768 px the count
  closes the row under the headline instead of under the whole subject.
- `subject-discovery-release-a.spec.ts`: the count is measured from
  `.row-count`, since the cell's first node is now the mark.
- `topic-row-consolidation.spec.ts`: on a phone a board row's copy column is
  `display: contents`; Pinned and Locked are named marks in the headline, not
  pills.
- `inbox-controls-polish.spec.ts`: where a phone row's copy column is
  `display: contents` and has no box, "topic copy keeps useful width" measures
  the title line, as the same spec already does elsewhere.
- `AppAnonymousPostingTest`: a board listing names the masked starter as
  "Anonymous" with "by" read to a screen reader only, instead of the visible
  "by Anonymous".
- `AppImladrisFidelityTest`: the member-surface bridge in `app.css` must equal
  its archived closure apart from listed deliberate edits; ADR 0072's Inbox
  edits (the pill mark's fixed 9 px removed, the title and its marks as one
  inline item, the meta line's author and its count and time kept together)
  join that list.

## Screenshots

- `{390,1440}-{discussions,board,inbox}-{light,dark}.png`: each list in both
  registers. Discussions opens at the design dataset's first marked row, on
  page 2. The phone Discussions shots show the 24 px row links.
- `320-{discussions,board,inbox}-long-name.png`: the first row with the
  62-character name and the 12345 count at 320 px.
- `390-inbox-menu-no-js.png`: an Inbox row menu opened without JavaScript.
- `1440-board-{large,200-percent}-text.png`: a board row with a status pill, a
  count of 9999 and an `11mo` stamp, with the member's Large text and with text
  at 200%; the stamp wraps under the count.

## Limits

- **Failures shared with `main`.** Each fails on `main` @ `683d3ed` in the same
  environment, on the same assertion. None was investigated further.
  - `fluent-icons.spec.ts`, "icons stay filled inside containers that once
    stroked an svg", both projects: it expects two icons in `.accepted-flag`
    and finds one.
  - `forum-inbox-remediation.spec.ts`, both projects: "the board reference is
    Bruinen…" (a CSS value), "the quiet state is centred, gold, and 30px" and
    "compact density applies the register the design states".
  - `forum-refinement.spec.ts`, "a short viewport keeps the reply dock in the
    topic flow", desktop: its script reads the style of an element that is not
    there.
  - `inbox-reading-hardening.spec.ts`, "the pane's reply box rests on one
    line…", both projects.
  - `subject-discovery-release-a.spec.ts`: the 480 px member header with
    JavaScript on and off (desktop) puts the routes on two rows, and the 861 px
    header (mobile) overflows.
  - `topic-row-consolidation.spec.ts`, "phone board opens from the far edge of
    the native topic link", both projects: the URL does not change.
  - `conversation-mentions.spec.ts`, both projects: the bare-mention caret case
    and the light and dark server previews (a timeout).
  - `board-index-remediation.spec.ts`, both projects: the centred reading
    column and the board description beside its name.
  - `inbox-controls-polish.spec.ts`: the 861 px header overflows (desktop), and
    hide, tomorrow, restore and the snooze shortcut read "Til" against "Until
    Dec 14, 2026" (both projects). `inbox-accessibility-hardening.spec.ts`,
    both projects: a two-word scope label at 320 px and 200% text.
  - `imladris-forum-surfaces.spec.ts`: the production contract and the
    condensing identity (both projects), the phone board's activity column and
    the no-JavaScript composer (mobile).
  - `mobile-board-topic.spec.ts`: at 320 and 360 px the opening paragraph runs
    under the reply dock and the second board row ends below the New topic
    button (791 px on this branch, 830 px on `main`, against 722 px), plus two
    page-two returns and the 320 px reply toolbar (desktop).
  - `forum-header.spec.ts`, the 861 px account and community-identity cases;
    `tag-discovery.spec.ts`, two cases in each project (no link named Cancel);
    `tag-first.spec.ts`, "server draft explicitly clearing tags overrides board
    URL prefill", both projects; `tag-taxonomy.spec.ts`, the 320 px large-text
    catalogue card (mobile).
- **The top bar at 200% text.** With a 32 px root the signed-in top bar runs
  254 px past a 1440 px window, on `main` as well, so the large-text case checks
  sideways scrolling only with the member's Large text.
- **Order-dependent.** `release-4-discovery.spec.ts`, "keeps private subject
  colours … in an operator's session-only package preview", failed when it ran
  after other specs in the same run (on `main` it failed one step earlier, at
  End preview). Alone on a freshly prepared database it passes on both
  projects, on `main` and on this branch.
- **Firefox.** `text-wrap: pretty` is in Chromium and Safari 26, not
  Firefox, so there a pin and a lock can still stand on a line of their own
  under a long title.
- **Not changed.** A board row's "assigned to @name" and snooze date stay in
  words; the design's change table does not cover them. A board row with a
  status and no tags keeps a line for the pill. At 320 px the Inbox reason
  "Because you follow conduct" wraps inside its pill. The row partial's
  `default` presentation, which no page renders, still prints the old words.
- **Data.** The first page of Discussions holds the browser seed's untagged
  topics, so the design's dataset is measured on page 2 as well.
- **Run order.** The spec files share one database and run in one worker; the
  two Inbox suites that require a private database ran on their own. A
  stylesheet rebuild during one earlier run made two cases flaky; they were
  run again after it.
