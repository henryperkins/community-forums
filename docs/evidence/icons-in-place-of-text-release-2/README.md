# Icons in place of repeated words, release 2 (navigation and menus): evidence

**Date:** 2026-12-13 (UTC) · **Base:** `main` @ `3d217a2` · **Decision:**
[ADR 0072, release 2](../../adr/0072-icons-in-place-of-repeated-words.md#release-2-navigation-and-menus)
· **Design:** [Icons in place of repeated words](../../superpowers/specs/2026-12-12-icons-in-place-of-text-design.md)
· **Plan:** [Release 2](../../superpowers/plans/2026-12-13-icons-in-place-of-text-release-2.md)
· **Asset candidate:** `ea6a752177bd597b`

Local evidence only: PHP 8.3.6, Node 22.23.5, MariaDB 10.11.14, Playwright
1.61.1 and Chrome for Testing 158.0.8127.88 at 1280 × 800 (desktop) and
390 × 844 (mobile), with cases at 1440 px wide and in the 390 px drawer.
WebKit, Firefox, physical devices and manual assistive-technology testing are
not covered. Production deployment and verification are separate outcomes.

## Results

Every browser run followed `tests/browser/prepare.sh` on a fresh database. The
navigation spec seeds the design's dataset (`tests/browser/forum-inbox-fixture.php`)
and its own boards, folder and feed (`tests/browser/nav-marks-fixture.php`).
Each failure below was compared with `main` @ `3d217a2`: `main`'s own specs,
run from a worktree against `main` served on the same kind of fresh database,
fail on the same tests, at the same line, with the same values. They are
listed under Limits.

| Check | Result |
|---|---|
| `nav-marks.spec.ts` (new) | 19 passed. 3 skipped by design: contrast, the reading pane and the settings rail are measured in the wide layout only |
| `unified-chrome`, `compose-destination`, `member-navigation`, `create-menu-subheader`, `inbox-header`, `member-surfaces`, `forum-inbox-remediation`, `inbox-reading-hardening`, `profile-surface`, `fluent-icons`, `fluent-icons-complete`, `row-marks`, `mobile-controls`, `nav-marks`, `forum-refinement` | 139 passed, 47 failed, 44 skipped, 64 did not run, because a file's serial cases stop at its first failure. On `main`, without `nav-marks`: 120 passed, the same 47 failed, 41 skipped, 64 did not run |
| The same specs again, without the 22 cases that fail on `main` and without `create-menu-subheader` (run below) | 127 passed, 35 skipped, 2 failed: `profile-surface`'s fixture refused to post after the run's other specs ("You cannot post in this board"), as it did for the first run's failure. Its 24 later cases did not run, so the file ran alone (below) |
| `profile-surface` alone | 20 passed, 8 failed. The same 8 fail on `main`: they expect the retired Imladris type and colours (JetBrains Mono, `rgb(250, 246, 236)`, 17 px prose at 28.9 px) |
| `create-menu-subheader` (private database, as it requires) | 22 passed, 8 skipped, 2 failed. The same 2 fail on `main`: at 861 px the home page is 866 px wide |
| `create-menu-regressions` | 7 passed, 5 failed. The same 5 fail on `main` |
| `inbox-controls-polish`, `inbox-accessibility-hardening` (private database) | 21 passed, 13 failed: the 13 that release 1 lists, which fail on `main` |
| `forum-refinement` after its change (below) | 8 passed, 3 skipped, 1 failed: the short-viewport reply dock (desktop), which fails on `main` |
| PHPUnit for each task: the rail, the New menu, the Inbox's view and action menus, the profile tabs, the icon registry, the catalogue and the runtime assets | 79, 29, 51, 65 and 100 tests passed (tasks 2 to 6) |
| `php bin/build-forum-css.php --check`, `php bin/build-icons.php --check`, `php bin/build-icon-catalogue.php --check`, `npm run check:assets` | Current |
| `vendor/bin/phpunit`, full suite, on the final candidate | 4,031 tests: 4,030 passed and 1 skipped by design (the Thread Intelligence migration rehearsal runs only on its own clean database). An earlier full run failed one test that found the New menu's link by its exact text (below) |

## What the spec measures

`nav-marks.spec.ts` signs in as one member, in comfortable density, the OS
theme and standard icons, at 1440 px and on a 390 px phone.

- **The rail.** At both icon sizes, in the wide rail and the phone's drawer,
  every row's first child is its mark (a primary tag keeps its tone dot), each
  mark measures 16 px, or 20 px under Larger icons, and every row is at least
  44 px tall. The private board is found twice by its named mark (its category
  and the member's folder) and the hidden board once; no row prints the word.
  Discussions, Boards, Tags and Connections draw their marks, the saved feed
  its filter, and nothing scrolls sideways.
- **A long board name.** "Annals of the Second Age and the Forging of the
  Rings" wraps beside its mark at both icon sizes, in both layouts. The mark
  keeps its size, stands before the name and sits on the name's first line,
  and the unread count stays inside the row.
- **Contrast.** The Private and Hidden marks reach 3:1 against the rail and
  against their own selected row, in light and dark. Translucent row washes
  are composited over the rail's ground.
- **The New menu.** New topic and New message lead with their marks, both
  rows are 44 px tall, their labels start at one offset and the panel stays in
  the viewport.
- **The Inbox view menu.** At 1440 px and in the phone's combined menu, with
  and without JavaScript, every view (eight or more) leads with its mark, the
  labels start together, the sort choices carry none, and the panel stays in
  the viewport.
- **The row menu.** Mark read, Til tomorrow and Show in Inbox lead with their
  marks, rows are 44 px tall, labels start together, and the panel stays in
  the viewport.
- **The Actions and More menus.** With and without JavaScript, More lists
  Help once and leads Mark this page read and Help with their marks. With a
  row selected, Actions leads Mark unread, Star, Til tomorrow and Hide from
  Inbox with theirs.
- **The read toggle.** After a preview marks a topic read, its row menu says
  Mark unread and shows only the Mail Unread mark; a reload renders the same.
- **Profile tabs.** Overview, Topics, Posts, Commends and Connections lead
  with their marks. The strip holds its tabs: on a phone they wrap onto at
  most two rows, on the desktop one, and nothing scrolls sideways.
- **The settings rail.** Boards draws the number symbol a board draws in the
  rail, and its Filled artwork on `/settings/boards`.

## Before and after

`main` on the left, this branch on the right, on the same database and member,
at twice the pixel density.

- `before-after-rail-top-1440.png`: the wide rail from Explore to Saved feeds.
  Explore's entries, the followed tag, the folder's three boards and the feed
  lead with their marks; the private and hidden boards' word pills became the
  lock and the eye-off, and "Council chamber" now fits on one line.
- `before-after-rail-long-1440.png`: the end of the rail. "capability-disclosure"
  now breaks at its hyphen, since the mark takes the start of the row; the long
  name wraps beside its mark as it did beside nothing.
- `before-after-drawer-390.png`: the phone's drawer.
- `before-after-new-menu-1440.png`, `before-after-view-menu-1440.png`,
  `before-after-view-menu-390.png`, `before-after-row-menu-1440.png`,
  `before-after-actions-menu-1440.png`: the New menu, the Inbox view menu at
  1440 px and in the phone's combined menu, a row's menu and the selection's
  Actions menu.
- `before-after-profile-tabs-390.png`: the profile tabs on a phone. They wrap
  three and two where `main` wraps four and one, at the same 92 px.

On the seed, the wide rail is 21 px shorter: "Council chamber" loses its
second line in the category and in the folder (65 to 44 px each), and
"capability-disclosure" gains one (44 to 65 px).

The spec's own screenshots, light and dark at 390 and 1440 px:
`{390,1440}-rail-{light,dark}.png`, `-new-menu-`, `-inbox-view-menu-`,
`-inbox-row-menu-` and `-profile-tabs-`; `{390,1440}-inbox-view-menu-no-js.png`
and `{390,1440}-inbox-more-menu-no-js.png` without JavaScript; and
`{390,1440}-rail-long-name-{standard,large}-icons.png`, the long board's row.

## Found in the browser

- **A long board name spilled out of its rail row, on `main` too.** The rail is
  capped at the viewport, so its flex column shrank every row to the row's
  44 px minimum, and a four-line name ran over the rows above and below it. The
  long-name case failed first (the name 89.6 px tall in a 44 px row; the mark's
  middle at 485.3 px against the first line's bottom at 462.3 px) and passes
  since a row may not shrink (`.board-rail-item { flex-shrink: 0 }`), at 1440 px
  and in the drawer, at both icon sizes.
- **Without JavaScript this branch's More menu showed Help twice** (`main`
  shows it once). The menu's new two-column rule set `display: grid` on the
  hidden Help button too. The rule now skips `[hidden]`; with it taken off,
  "Help shows once" fails at 1440 and 390 px without JavaScript, and passes
  with it back.

## Review

A fresh reviewer read the whole change before the pull request and checked the
plan's five focus cases in the browser on its own: a long name with a "99+"
count at 320, 390 and 1440 px under Larger icons; the compose picker's locked
private row; the read toggle after a preview; the combined view menu at 390 px
without JavaScript (12 views marked, 3 sorts unmarked); and the named marks'
contrast (7.24:1 light and 10.74:1 dark on the rail, 8.99:1 and 9.11:1 on a
selected row). It found no defect in the product. Four sentences in the
records were wrong and are corrected: the changelog and ADR 0072 claimed a
fix for a duplicate Help that only this branch ever had; the ADR put the
compose picker's reason on its trailing lock instead of the row; this file's
changed assertions left out two tests; and the design's marks table lacked
the dated note its other changes carry.

Left for later, each small: a private board's accessible name now begins with
"Private" (it still contains the visible name); one three-column menu rule
never applies, though the menus lay out as intended; a locked compose-picker
row's mark is darker than its neighbours'; a primary tag's dot centres on a
multi-line name; the admin branding preview's sample rail row has no mark; and
the spec measures menu marks at standard icons only (the reviewer checked
Larger icons by hand).

## Changed assertions

- `forum-refinement.spec.ts` read the rail's private pill
  (`.board-rail-tag`, whose text it found whether or not the drawer was open).
  It now finds the rail's named lock, `getByRole('img', { name: 'Private' })`,
  attached in the same state. `.board-rail-tag` left the spec's sentence-case
  label list, since nothing prints the class.
- `AppLabelCaseTest` and `AppMemberShellTest` found the rail's Private and
  Hidden word pills (`<span class="board-rail-tag">…</span>`). They now find
  the named marks (`role="img"`, `aria-label` and `title` "Private" or
  "Hidden") on the same rows, and `AppLabelCaseTest` still refuses the
  lower-case word.
- `AppImladrisFidelityTest` matched a profile tab's markup literally
  (`href="…">Overview</a>`). It now allows the tab's mark before the label and
  still pins which tab is current.
- `AppDiscussionIntersectionTest` found the New menu's New topic link by its
  exact text (`a[.="New topic"]`), which now begins with the whitespace after
  the mark. It compares `normalize-space(.)` and still pins the link's
  `/compose` address with its tags and return path.

## Limits

- Not covered: WebKit, Firefox, physical devices and manual
  assistive-technology testing.
- The failures that `main` shares, by spec (both projects unless named):
  - `unified-chrome.spec.ts`: the bar's height (62 px expected, 72 drawn), and
    the 320 px primary routes with and without JavaScript land on
    `/?pane=boards` where the spec expects `/`.
  - `member-navigation.spec.ts` (desktop): a guest's join bar link on page 2
    of a topic (both registration paths), and the composer's Cancel link: its
    origin, and after a board change, native and enhanced.
  - `member-surfaces.spec.ts`: the bar's height in the shortcut case, and the
    "Every board in the valley" heading in the visual-evidence case.
  - `mobile-controls.spec.ts`: the reply frame's box at 1280 px (Markdown and
    rich), and the six reaction-count cases for guests, banned and suspended
    members.
  - `forum-inbox-remediation.spec.ts`: the board reference's colour, the
    quiet state's colour and compact density's type size.
  - `inbox-reading-hardening.spec.ts`: the pane's reply box.
  - `fluent-icons.spec.ts`: the accepted flag's icons.
  - `fluent-icons-complete.spec.ts` (desktop): the composer's emoji panel
    close button sits under the bar, so the click times out.
  - `forum-refinement.spec.ts` (desktop): the short-viewport reply dock.
  - `profile-surface.spec.ts`: the eight Imladris type and colour checks above,
    and, after other specs in one run, its fixture's refusal to post.
  - `create-menu-subheader.spec.ts`: on the shared database its fixture asks
    for a private one; on a private database, the 861 px home page (desktop,
    with and without JavaScript).
  - `create-menu-regressions.spec.ts`: recipient suggestions that never appear
    (desktop and mobile, and on mobile the Escape case that waits for them), the
    long breadcrumbs at 861 px (desktop), and Shift+Tab back to the Messages
    modal's Close (mobile).
  - `inbox-controls-polish.spec.ts` and `inbox-accessibility-hardening.spec.ts`:
    as release 1 lists them.
- Side defects seen on a 390 px phone and left alone: the Messages heading
  wraps mid-word, and the floating New topic button covers a board row's reply
  count. At 200% text the signed-in top bar overflows, on `main` too.
