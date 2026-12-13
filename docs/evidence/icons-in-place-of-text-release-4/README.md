# Icons in place of repeated words, release 4 (the operator console): evidence

**Date:** 2026-12-13 (UTC) · **Base:** `main` @ `408c1a5` · **Decision:**
[ADR 0072, release 4](../../adr/0072-icons-in-place-of-repeated-words.md#release-4-the-operator-console)
· **Design:** [Icons in place of repeated words](../../superpowers/specs/2026-12-12-icons-in-place-of-text-design.md)
· **Plan:** [Release 4](../../superpowers/plans/2026-12-13-icons-in-place-of-text-release-4.md)
· **Asset candidate:** `3d461ab6f203515b`

Local evidence only: PHP 8.3.6, Node 22.23.5, MariaDB 10.11.14, Playwright
1.61.1 and Chrome for Testing 158.0.8127.88 at 1280 × 800 (desktop) and
390 × 844 (mobile), with cases from 1760 down to 1040 px wide on the desktop
project and at 390 and 320 px on both. WebKit, Firefox, physical devices and
manual assistive-technology testing are not covered. Production deployment and
verification are separate outcomes.

## Results

Each run of the older specs started from `tests/browser/prepare.sh` on a fresh
database. Each failure below was compared with `main` @ `408c1a5`: `main`'s own
specs, run from a worktree against `main` served on the same kind of fresh
database, fail on the same tests, at the same lines, with the same values
(compared by script, not by eye). They are listed under Limits.

| Check | Result |
|---|---|
| `console-marks.spec.ts` (new) | 10 passed. 4 skipped by design: the tier's three cases and the branding preview are measured on the desktop project |
| `header-marks.spec.ts`, with its two new cases, alone on a fresh database | 20 passed. 4 skipped by design: release 3's three, and Topic tools' Status history, measured on the desktop project |
| `admin-dashboard`, `content-console`, `mod-console`, `branding-revisions`, `branding-styles`, `admin-appearance-followup`, `a11y` (which also runs `field-error-a11y`), `chrome-consistency`, `header-marks`, `nav-marks`, `fluent-icons`, `fluent-icons-complete`, `topic-tools` and `thread-view-study` | 157 passed, 40 failed, 39 skipped, 30 did not run, because a file's serial cases stop at its first failure. On `main`: 156 passed, 41 failed, 39 skipped, 26 did not run. The 40 fail on `main` too, at the same lines with the same values. `main`'s 41st, an axe contrast finding on a phone's package details in `admin-appearance-followup`, passed on the branch. The four tests `main` lacks are `header-marks`' new cases, which did not run here: in this order the file's first case fails on both, and the file passes alone (row above) |
| `gate-a` alone, on a fresh database | 45 passed, 10 failed, 3 skipped, on the branch and on `main`; the same 10 fail on both, at the same lines with the same values |
| After the review's fix: `admin-dashboard`, `content-console`, `mod-console` and `chrome-consistency`, on a fresh database | 25 passed, 9 failed, 16 skipped, on the branch and on `main`; the same 9 fail on both, at the same lines with the same values. In this order `content-console`'s structure case stops at its category count, since `chrome-consistency`'s fixture adds a category first |
| `mod-console` alone | 4 passed, 2 skipped by design. The queues carry the console bar with its marks for a board moderator and pass axe in every register |
| `vendor/bin/phpunit`, full suite, on the final candidate | 4,043 tests: 4,042 passed and 1 skipped by design (the Thread Intelligence migration rehearsal runs only on its own clean database). The run before the review's fix failed one old assertion on the tier's label in `AppThemePackageTest`; it and one in `AppImladrisFidelityTest` were changed (below) |
| PHPUnit for each task: the console's marks and the tier's markup, the branding preview | 92 and 103 tests passed (tasks 2 and 3) |
| `php bin/build-forum-css.php --check`, `php bin/build-icons.php --check`, `php bin/build-icon-catalogue.php --check`, `npm run check:assets`, `git diff --check` | Current |

The accessibility case for the console's pages runs axe on six of them (the
dashboard, General settings, the members' directory and invitations, Email
and Announcements) before its shared failure, a 404 on `/admin/extensions`.
All six pass at 1280 and 390 px. That run came before the review's fix, when
1,280 px still drew the tier's marks; the fix only leaves them out there.

## What the spec measures

`tests/browser/console-marks.spec.ts` runs against the seeded browser database,
signed in as the administrator. `tests/browser/console-marks-fixture.php`
switches the Packages area dark for one case, by turning `package_registry` and
`server_extensions` off in the `features` setting, and puts the setting back as
it found it (or removes it, if there was none), however the case ends. The spec
refuses any database but an isolated `retroboards_e2e` one before the fixture
runs, and puts the administrator back on the system theme, standard icons and
medium text afterwards.

- **The marks** (desktop, 1440 px): the tier's eleven items, in order, lead
  with their marks (`overview`, `shield`, `boards`, `roles`, `users`, `sun`,
  `bell`, `integrations`, `packages`, `features`, `settings`), each a
  `.label-mark` hidden from assistive technology and drawn at 16 px. Overview,
  the current area, gives its mark the item's ink; every other mark is muted.
  Nothing scrolls sideways.
- **The tier's room** (desktop): fourteen pairs of width and register. With
  standard icons and medium text the marks show at 1440 and 1366 px and not at
  1280, 1100 or 1040 px; under Larger icons they show at 20 px at 1440 and
  1366 px and not at 1300 px; under large text they show at 1440 px and not at
  1366 px; under both at 1440 px and not at 1400 px; and with small text at
  1280 px and not at 1100 px. At every pair the tier's `scrollWidth` is at most
  its `clientWidth`, and the items keep the height they have without marks.
- **The browser's own text** (desktop): with the page's root text at 20 px, as
  a browser whose default is 20 px draws medium text, the marks leave the tier
  at 1280, 1366 and 1440 px and show at 1600 px; under Larger icons they leave
  it at 1440 px and show at 1600 px; at 24 px they leave it at 1440 px and show
  at 1760 px. At every pair the tier fits.
- **A disabled area** (both projects): with the fixture's flags off, only
  Packages is disabled; it still leads with its mark, the mark takes the
  item's computed colour, the item's opacity is 0.55, and neither menu links to
  `/admin/packages`. Measured in the tier at 1440 px and in the phone menu.
- **The phone menu** (both projects): at 390 and 320 px, with and without
  JavaScript, the trigger names the current area (Overview) and its chevron
  starts unturned; opened, the menu lists the eleven areas with their marks in
  order, each visible at 16 px and unturned, each row at least 44 px tall, the
  labels starting within 0.5 px of each other; the trigger's chevron turns
  180°; nothing scrolls sideways.
- **The branding preview** (desktop, 1440 px): the sample rail row leads with
  the number symbol before "General discussion", and the sample Decision pill
  leads with the gavel at the pill's font size (`1em`, within 0.5 px) in the
  pill's ink.
- **A guest's Status history**, in `tests/browser/header-marks.spec.ts` (both
  projects): `tests/browser/header-marks-fixture.php` now adds one status
  change to its open topic, so a guest's header shows Status history. The
  summary is not a list item and has no list marker, ends with the set's
  chevron, unturned when closed and turned 90° when open, keeps a 44 px target
  at 390 px, and the open list shows without sideways scroll. In Topic tools
  (desktop), Status history's chevron still ends its row, within 1.5 px.
- **Pictures**, light and dark: the console bar at 1440, 1366 and 1280 px; the
  phone menu open at 390 px; the branding preview at 1440 px; a guest's Status
  history at 1440 and 390 px, closed and open; and Packages disabled, in the
  tier at 1440 px and in the phone menu.

## Before and after

Captured from `main` and from this branch on the same database, signed in as
the administrator, and as a guest on the header fixture's open topic for
Status history.

| Surface | Picture |
|---|---|
| The area tier at 1440 px: every area leads with its mark, Overview's in the current area's ink | [before-after-tier-1440.png](before-after-tier-1440.png) |
| The area tier at 1366 px, a common laptop width. With standard icons and medium text the marks show from 1,294 px, so at 1,280 px the tier keeps its labels alone, as today | [before-after-tier-1366.png](before-after-tier-1366.png) |
| The phone's Admin areas menu, open at 390 px. The panel scrolls at 60% of the screen's height, so Settings sits below its fold on both | [before-after-areas-menu-390.png](before-after-areas-menu-390.png) |
| The branding preview at 1440 px: the sample board's number symbol and the Decision pill's gavel | [before-after-branding-preview-1440.png](before-after-branding-preview-1440.png) |
| A guest's Status history at 1440 px, closed and open: no triangle before the words, and the chevron turns down when open | [before-after-status-history-closed-1440.png](before-after-status-history-closed-1440.png), [before-after-status-history-open-1440.png](before-after-status-history-open-1440.png) |

## Found in the browser

- The plan set the tier's thresholds on the window from medium text alone
  (1,280 px, and 1,366 px under Larger icons). Measured under large text, the
  marked tier needed 1,345 px (1,389 px under Larger icons) and scrolled from
  1,280 to 1,365 px, so the build added a third, 1,440 px under large text. The
  final review then found that thresholds on the window in px miss the
  browser's own text size: under a 20 px browser default the marked tier
  scrolled from 1,280 to 1,449 px. The spec's case for the browser's own text
  failed first (at 1,280 px, eleven marks drawn where none should be).
- So the tier now measures itself. It is a size container and leaves the marks
  out when its content box is narrower than 436 px of item padding, gaps and
  16 px marks (480 px with Larger icons' 20 px marks) plus 49.75 rem of labels
  and the gaps beside the marks. Measured, the eleven labels take 44.83 rem in
  Inter (the container's interface font), 46.96 rem in DejaVu Sans and
  41.98 rem in Liberation Sans; the rule allows 47 rem. A window adds the
  tier's 52 px of side padding and the 10 px scrollbar gutter, so at the
  browser's 16 px default the marks show from 1,294 px, from 1,338 px under
  Larger icons, from 1,394 px under large text and from 1,438 px under both.
  Where they do not show, the tier is `main`'s, and its labels alone scroll
  only where they do on `main`: at 1,024 px and below with medium text,
  1,100 px with large text and 900 px with small text.
- On a phone a guest's Status history already drew the chevron alone: the
  summary is a flex box there, so its list marker never draws. The new rules
  apply there too: the summary spans its row with a small gap before the
  chevron, and the chevron turns down when open.

## Review

A fresh review of the whole branch found one important issue and four minor
ones.

- Important, fixed: the tier's thresholds were window widths in px, which
  ignore the browser's own text size (Found in the browser). The tier now
  measures itself, and the spec's case for the browser's own text pins it.
- Minor, settled by the same fix: a desktop whose interface font is DejaVu
  Sans scrolled the marked tier from 1,280 to 1,293 px, and the records counted
  the scrollbar gutter twice.
- Minor, left for later: the phone's Status history summary changed with the
  wide screen's (Found in the browser), and the tier's hiding rules sit in the
  lowest style layer, where a later layer's rule could override them. The room
  table also lacked 1,040 px, which it now has.

## Changed assertions

- `AppAdminNavIaTest`, `AppAdminDashboardRemediationTest` and
  `AppImladrisFidelityTest` matched a tier label straight after its opening
  tag (`>Overview</span>`, `>Settings</span>`, `>Moderation</span>`). A label now
  follows its mark, so they match the mark and then the label, and the two
  checks of the tier's order read the labels with the whitespace after each
  tag removed.
- `AppThemePackageTest` found the Appearance area on the packages page by
  `>Appearance<`; it now matches the sun mark and then the label. The full
  suite found it.
- `AppImladrisFidelityTest` pinned a board moderator's one area as
  `>Moderation</span>`. With the mark before the label, that matched only the
  bar's Moderation badge, so it now matches the current item's shield and then
  its label.

## Limits

- Not covered: WebKit, Firefox, physical devices and manual
  assistive-technology testing.
- The failures that `main` shares, by spec (both projects unless named):
  - `a11y.spec.ts`: `/admin/extensions` answers 404, after six console pages
    pass; the member appeal page never shows "Saved reply draft"; the custom
    emoji's reaction button is not found; the composer body's accessible name
    is "Topic body" where the spec expects its placeholder.
  - `field-error-a11y.spec.ts`: an invalid field paints as it did before a
    round-trip; the shell's scroll padding is 72 px where the spec expects 62
    (desktop), and 116 against 108 (mobile).
  - `admin-appearance-followup.spec.ts`: two rejected branding uploads answer
    303 where the spec expects 422, with and without JavaScript; without
    JavaScript the reset preview's body is white where the spec expects
    rgb(250, 246, 236).
  - `admin-dashboard.spec.ts`: the audit log's buttons have 16 px text with
    normal tracking where the spec expects 12.8 px and 0.512 px.
  - `content-console.spec.ts`: the same button metrics (desktop), five category
    cards where the spec expects two (mobile), and `has-js` on a page the
    spec loads without JavaScript (desktop). In the run after the review's fix,
    which takes `chrome-consistency` first, the structure case stops earlier on
    both projects, at three category cards.
  - `branding-styles.spec.ts`: the Ledger and Vellum presets draw navigation
    in system-ui, not EB Garamond, and an override over a package draws
    `ui-serif, Georgia, serif`.
  - `chrome-consistency.spec.ts`: `/compose` at 1280 px has no shell frame and
    the Inbox reading pane's formatting command is never visible, so its case
    times out (desktop); at 719 px a long subscription's off action sits 43 px
    before the controls' end, with and without JavaScript (mobile).
  - `fluent-icons.spec.ts`: the accepted flag draws one icon where the spec
    expects two.
  - `fluent-icons-complete.spec.ts` (desktop): the composer's emoji panel
    close button sits under the bar, so the click times out.
  - `header-marks.spec.ts`, in this run order only: topic 30 shows Open where
    the spec expects Pinned and Decision (desktop), and its chips row is hidden
    (mobile). The file passes alone.
  - `thread-view-study.spec.ts` (desktop): the thread column is 804 px where
    the spec's measure is 646, and the reaction picker offers 10 reactions
    where the spec expects 9.
  - `gate-a.spec.ts`, alone: five cases on each project (the theme package,
    whose case times out; the composer journeys; slash status rows; the
    branding preview's bar colour; and a webhook URL the destination guard
    refuses).
- The tier's rule allows for labels as wide as DejaVu Sans draws them. A theme
  package's wider label font, or a browser minimum font size larger than the
  labels' text, could still make the marked tier scroll just above the width
  where its marks appear, as `main`'s tier scrolls below 1,040 px.
- The plan's first ruling named the settings rail's Moderation as the shield's
  member-side use. The settings rail's shield is Security; the account menu
  draws it for Administration and Moderation, and the records say so.
- Side defects seen on a 390 px phone and left alone, as earlier releases list
  them: the Messages heading wraps mid-word, and the floating New topic button
  covers a board row's reply count. At 200% text the signed-in top bar
  overflows, on `main` too.
