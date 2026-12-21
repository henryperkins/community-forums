# Follow-ups to the icons work: evidence

## PR #124 review fixes

### Whole words in the Inbox toolbar

On Linux the resizing test failed on `e2a7d593` in both projects. This
container's `system-ui` is Inter, which sets text wider than Segoe UI. At
320 px with a 36 px root, Needs Answer broke inside its words because the
compact view label allowed `overflow-wrap: anywhere`. The desktop project
drew "Need / s / Answ / er". `main` (`595908aa`) breaks the label from a
32 px root.

A sweep measured the toolbar on `e2a7d593` in both projects at 320, 360,
390 and 430 px with 16, 18, 20, 24, 28, 32 and 36 px roots. It covered For
You, Needs Answer sorted by Commended, Decisions sorted by Newest and
Mentions: 224 combinations. 35 broke a word. Commended broke from a 24 px
root at 320 px, 28 px at 360, 32 px at 390 and 36 px at 430. Decisions,
Mentions and Newest broke from 28 px at 320 px, Activity from 32 px and
Needs Answer from 36 px. The tallest toolbar measured 463 px.

Where the row has at most 16rem, the toolbar now packs from its end and
stacks a wrapped line above ([ADR 0073](../../adr/0073-icons-work-follow-ups.md)).
View and sort words wrap only between words. When one cannot fit beside
**Inbox**, the title takes a line above the controls. The same sweep on the
fix found no broken word and no sideways scroll.

- The title moved above in 31 of the 35 combinations. In the other four the
  words now wrap between words in one row.
- No combination that kept whole words before changed its layout or height.
  Nothing changed at 16, 18 or 20 px roots.
- Of the 35, 23 toolbars are shorter, by 23 to 149 px; the tallest is now
  314 px. Ten are 6 to 9 px taller. Two are 53 px taller on the desktop
  project, Decisions and Mentions at 360 px with a 36 px root, where the
  title now has its own line.
- At 861, 1024, 1280 and 1440 px the same 224 combinations measured the
  same on both builds.

Each picture shows `e2a7d593` on the left and the fix on the right, on the
same database:

- [Needs Answer sorted by Commended at 320 px with a 36 px root](before-after-inbox-words-320-225-percent.png),
  emulated phone, and [the same on the desktop project](before-after-inbox-words-320-225-percent-desktop.png).
- [Decisions sorted by Commended at 390 px with a 32 px root](before-after-inbox-words-390-200-percent.png),
  emulated phone. The title keeps its place beside the controls.

The [resizing test](../../../tests/browser/inbox-accessibility-hardening.spec.ts)
now also covers Decisions. It checks that every word of the title, view and
sort stays on one line, and counts the title as colliding with the view only
where the two share a line. It sorts by Commended. On `e2a7d593` it fails
24 of its 120 cases in each project: every case at 320 and 390 px with a
32 or 36 px root, in both densities. Commended breaks in all of them. With
the fix it passes in both projects.

The top bar's Discussions and Messages also break inside the word at 320 px
with a 36 px root, on `main` too. This change leaves the top bar alone.

Local checks on the fix used Playwright 1.61.1 with Chrome for Testing
158.0.8127.88, PHP 8.3.6 and MariaDB 10.11.14 on Linux.

- Five related specs ran in both projects: `inbox-accessibility-hardening`,
  `inbox-reading-hardening`, `icons-follow-ups`, `shared-subheader-context`
  and `create-menu-subheader`. Of 120 tests, 87 passed, 26 were skipped by
  project and 7 failed. On freshly prepared databases `e2a7d593` and the fix
  fail the same six with the same messages. The create menu's no-JavaScript
  route matrix and the shared subheader's one-row Inbox test without
  JavaScript each find 5 px of sideways scroll at 861 px. The shared
  subheader's page-headings test finds no `h1` in the shared row, with and
  without JavaScript, in both projects. The seventh, `queue and reading-pane
  focus retain topic shortcuts` on the emulated phone, failed only late in
  the batch and passes alone on both builds.
- `vendor/bin/phpunit` ran 4,047 tests with 43,872 assertions in 3 min 3 s.
  One was skipped by design, the migration 0077 rehearsal.
- `php bin/build-forum-css.php --check` and `npm run check:assets` passed.

### Short screens and the board heading

On 2026-12-20 the changes to `62df1fc8` produced asset manifest
`e45e80ded6aa9ab3`. The [regression tests](../../../tests/browser/icons-follow-ups.spec.ts)
use a 32 px root for 200% text. Four cases failed on `62df1fc8` before the
fixes, including both scripting modes on New message. The screenshots below
come from the original review and the revised tests. The seeded accounts,
unread counts and scroll positions differ.

| Reproduction on `62df1fc8` | Result with the local changes |
|---|---|
| At 1024 × 360, [Back to topics covered the start of the title](review-62df1fc8-inbox-view.png) in a 62 px preview. | Enter opens the [readable preview](inbox-preview-1024-200-percent.png) and focuses the title. Hit tests check the title and first paragraph at 1024 × 360, 896 × 414 and 1280 × 450, then repeat after returning to 1024 × 360. Back restores the queue. With JavaScript off, Enter opens the full topic. |
| At 1024 × 360, the [New message list](review-62df1fc8-dm-new.png) exposed 88% of its first conversation row. Without JavaScript only 73% of the To field scrolled into view. | Both modes expose a [whole conversation row](messages-new-1024-200-percent.png) and the recipient input on focus and scroll. The test checks each at its top and bottom edges and opens a conversation with Enter. |
| At 320 × 568 a 79-character board name placed the full heading below the screen. [The floating button disappeared](review-62df1fc8-board.png) before the compact bar was visible. | [New topic stays tappable](board-long-name-320-rest.png). A jump past the entire heading exposes the [compact button above Topics](board-long-name-320-scrolled.png). A jump back restores the floating button and tapping it opens the board composer. The test substitutes the long name in the rendered page. |

The first revised screenshot also revealed that a wrapped New topic button
overlapped the Topics heading by 38 px. The final test checks the lower edge
of the compact bar against the top of that heading and checks for sideways
overflow.

**Unread boards.** Running the Inbox fixture first made the board render an
unread count. On build `676a159625a84eeb`, [Mark all read ran off the
right edge](board-unread-320-before.png) by 6 px with two unread topics.
With a two-digit count the excess reached 21 px. Both Chromium and Chrome
reproduced the overflow.

The [header test](../../../tests/browser/forum-header.spec.ts) now uses its
own unread board. At 320 × 568 it checks a 32 px root. At 320 × 481 and
320 × 844 it checks a 36 px root. [Mark all read wraps below the count](board-unread-481.png).
When the headings would cover the list, Topics scrolls away. The test checks
the middle and last unread controls, the page count and [focus on Next](board-end-481.png)
before a trial click. With more height, [Topics stays pinned below New topic](board-unread-844.png).

### Inbox text resizing and Reply

The same 14 browser checks ran against the PR base `595908aa`, the reviewed
head `62df1fc8` and the first local fixes (`68e3595ceef603c2`) on separate
seeded databases. Each run had nine passes, one desktop-only check skipped
on mobile and four failures. Two tests failed in both projects.

**Text resizing.** The phone theme overrode the Inbox gutter limit. At a
36 px root, the two gutters took 72 px from a 320 px screen. The Inbox
now limits its own gutters and removes extra spacing around the badge and
view selector when room is tight ([ADR 0073](../../adr/0073-icons-work-follow-ups.md)).
The [resizing test](../../../tests/browser/inbox-accessibility-hardening.spec.ts)
keeps its line limits and reports every failing combination.

The table shows lines of text at 320 px in Chromium, in desktop / emulated
phone order. Both densities gave the same results. These rows account for
all 12 previously failing combinations. The links show the phone at 36 px.

| Current view | Root text | Limit | Before | After |
|---|---:|---:|---:|---:|
| For You | 36 px | 3 | [4 / 4](inbox-for-you-320-before.png) | [2 / 1](inbox-for-you-320.png) |
| Needs Answer | 32 px | 2 | 4 / 4 | 2 / 2 |
| Needs Answer | 36 px | 3 | [7 / 6](inbox-needs-answer-320-before.png) | [2 / 2](inbox-needs-answer-320.png) |

**Reply.** The test still expected a submit button in the collapsed writer.
The shared composer changed in `14910505` ([COMPOSER §2](../../../COMPOSER.md)).
The [reading pane test](../../../tests/browser/inbox-reading-hardening.spec.ts)
now checks the labelled input and [reply mark at rest](inbox-reply-rest.png),
then focuses or taps the input. It types a draft, checks that the
[44 px Reply button](inbox-reply-open.png) is reachable without submitting,
opens Format and checks the Emoji command under Insert. On the emulated
phone it also [minimizes the writer](inbox-reply-minimized.png), reopens it
and verifies the draft text.

Reusing the Chrome fixture exposed a timing issue in the test. Closing the
page immediately after clearing the text could leave the saved sample in
the account, so the next run correctly opened an expanded writer. The test
now waits for the account save and the server's discard confirmation when
account drafts are enabled. Two consecutive runs per project on the same
Chromium fixture passed, leaving no saved draft for the test member.

### Local checks on the revised build

- Playwright 1.61.1 on Windows with PHP 8.3.37 and MariaDB 11.4.12 used the
  generated assets. Chromium 149.0.7827.55 passed all 17 applicable cases in
  `icons-follow-ups.spec.ts`. The other 15 combinations were skipped by project.
  The original 14 header and Inbox checks and two new unread-board cases
  finished with 15 passes and the desktop-only rail check skipped on mobile.
  This includes all four cases that previously failed.
  Chrome 159.0.8154.112 passed the ten focused Inbox, Messages and board
  cases, with six project skips. Both new unread-board cases also passed
  in a separate Chrome run. Mobile checks used touch emulation.
  In each browser the resizing test covered 160 combinations of two projects,
  two views, five widths, two densities and four text sizes.
- On Linux with PHP 8.3.38, PHPUnit 11.5.56 and MariaDB 11.4.12,
  `COMPOSER_PROCESS_TIMEOUT=0 composer test -- --display-skipped` passed 4,046
  of 4,047 tests with 43,872 assertions. The skipped migration 0077 rehearsal
  passed separately with 26 assertions on `retroboards_thread_intelligence_clean`.
- `composer check:forum` and `npm run check:assets` passed. All 35 Worker
  tests passed. No hosted, physical-device or assistive technology checks ran.

### Earlier review of `dd68c7f3`

The 2026-12-20 local revision of `dd68c7f3` uses asset manifest
`919c7d3b1633781b`. See [ADR 0073](../../adr/0073-icons-work-follow-ups.md)
and the [upgrade instructions](../../runbooks/topic_workflow.md).

| Regression on the reviewed branch | What the revised tests check |
|---|---|
| Setting a replyless topic to Solved with reason `accepted_answer` displayed “Accepted an answer”. | The original HTTP reproduction passes. All three reserved strings and `0` remain quoted when typed, even if the form submits a source. A genuine answer change gets its label. Compare the two adjacent entries in the [guest view](status-history-guest-desktop.png), [mobile view](status-history-guest-mobile.png) and [Topic tools](status-history-topic-tools-desktop.png). |
| [Only 14 px of a populated Messages list](review-dd68c7f3-messages.png) showed at 896 × 414 with a 32 px root. | A [complete first row](messages-landscape-896-200-percent.png) is visible before scrolling with JavaScript. At 896 × 414, 1024 × 360, 667 × 375 and 390 × 844, both scripting modes allow focus and scrolling to expose a whole row. Hit tests cover both edges and Enter opens the conversation. |
| At 1280 × 720 and 200% text a long name forced a third row in the Inbox header. | The [two-row bar](top-bar-1280-long-name.png) keeps search and account controls together. The test substitutes the reported name and a 64-character name in the rendered page at 1280, 1360 and 1440 px and checks control bounds, route order and horizontal overflow. |

A separate Playwright check saved the reported name through Account settings.
The Inbox header at 1280 × 720 went from [245 px on the reviewed branch](review-dd68c7f3-saved-name.png)
to [187.375 px with the fix](saved-name-1280.png). After resizing through
1920 px and back, the account menu still opened. The test restored the seed
profile. The two runs used different unread counts.

Migration `0090` was applied to a private MariaDB database containing four
history rows. All four retained their values with a null source. A second
migration run found nothing pending. The PHP regression tests also call the
guarded migration again and check that ambiguous legacy reasons stay quoted.

On Linux, `COMPOSER_PROCESS_TIMEOUT=0 composer test -- --display-skipped`
ran 4,047 tests with PHP 8.3.38 and PHPUnit 11.5.56. 4,046 passed with
43,871 assertions. The one skipped test, the migration 0077 rehearsal,
passed separately with 26 assertions on its required empty database
`retroboards_thread_intelligence_clean`. The passing run used a disposable
application key, `APP_ENV=testing`, the repository's `deploy/php-uploads.ini`
and a 768 MiB PHP memory limit. Earlier attempts hit the container's 128 MiB
limit and then failed with an unconfigured application key and default PHP
settings. No application code changed between these runs.

Playwright 1.61.1 ran locally on Windows with Chromium 149.0.7827.55,
PHP 8.3.37 and MariaDB 11.4.12. `icons-follow-ups.spec.ts` passed 14 cases
and skipped 12 by project. Seven related desktop cases passed, covering the
861 px create menu matrix, account expansion with mouse and touch, headers
at 861, 1280 and 1440 px, and board row marks under large text.
`composer check:forum` and `npm run check:assets` passed. All 35 Worker
tests passed. These are local checks. Physical devices, assistive technology
and hosted deployments were outside this run.

## Original branch evidence

The remaining sections record the original comparison before review fixes.
They describe `main` at `595908a` and the initial PR through `dd68c7f3`
with asset manifest `7e3b2392277ffb06`. The original before-and-after images
are preserved. The individual history captures above show the revised fixture.

Local evidence only: PHP 8.3.6, Node 22.23.5, MariaDB 10.11.14, Playwright
1.61.1 and Chrome for Testing 158.0.8127.88 at 1280 × 800 (desktop) and
390 × 844 (mobile), with cases from 861 to 1920 px wide on the desktop project
and from 320 to 430 px on the mobile one. WebKit, Firefox, physical devices
and manual assistive-technology testing are not covered. Production deployment
and verification are separate outcomes.

Each defect was reproduced on `main` @ `595908a` before it was fixed. "200%
text" is a 32 px root, as text-only zoom gives; "Large" is the forum's own text
setting.

## Before and after

Each picture shows `main` on the left (or above) and this change on the right
(or below), from the same database at the same size.

| Picture | What it shows |
|---|---|
| [before-after-moderator-tier-1000.png](before-after-moderator-tier-1000.png) | A board moderator's console at 1,000 px: Moderation regains its shield. |
| [before-after-status-history-1440.png](before-after-status-history-1440.png) | A guest's Status history: `“accepted_answer_cleared”` and the other codes become words; a member's typed reason stays quoted. |
| [before-after-messages-heading-390.png](before-after-messages-heading-390.png) | Messages at 390 px: the heading no longer breaks inside the word. |
| [before-after-messages-heading-320-200-percent.png](before-after-messages-heading-320-200-percent.png) | Messages at 320 px and 200% text: the heading keeps one line and the controls move under it. |
| [before-after-board-fab-390-scrolled.png](before-after-board-fab-390-scrolled.png) | A board at 390 px after scrolling: the floating New topic no longer covers a row's count; the compact bar's New topic remains. |
| [before-after-top-bar-1440-200-percent.png](before-after-top-bar-1440-200-percent.png) | The signed-in top bar at 1,440 px and 200% text: the routes take a second row instead of running 254 px past the window. |
| [before-after-top-bar-861-large.png](before-after-top-bar-861-large.png) | The top bar at 861 px under the forum's Large text: it ran 5 px past the window; it now stacks. |

The other pictures in this folder are written by
`tests/browser/icons-follow-ups.spec.ts`.

## Results

| Check | Result |
|---|---|
| `vendor/bin/phpunit`, the full suite, on the final candidate's code (`295e058`; later commits change only browser specs and documents) | 4,045 tests and 43,850 assertions pass in 2 min 14 s; 1 skipped by design, as on recent runs |
| `AppPhase4GateATest::testStatusHistoryWordsTheForumsOwnReasons` (new) | Fails on `main`, where the codes print in quotes; passes here |
| `npm run check:assets` and `php bin/build-forum-css.php --check` | Current |
| `icons-follow-ups.spec.ts` (new), on a freshly prepared database | 11 passed; 9 skipped by design, as each case runs on one project |
| The same spec against `main`, served from a worktree on a freshly prepared database | 8 failed, at least one per defect: the moderator's shield is hidden at 880 px; Status history prints the codes (three cases); under Large text at 861 px the page scrolls 5 px sideways; the bar never stacks; the Messages heading takes 3 lines at 320 px; the floating button stays opaque when scrolled. 3 passed: the full tier's rule, the standard single row and the bar without JavaScript, which this change keeps |
| 29 related spec files beside `main`, desktop project ([below](#related-specs-beside-main)) | 298 tests a side. None fails only on this branch. 6 fail only on `main`, each where the page or bar runs past an 861 px window: `forum-header` H3 (mouse and touch), the create menu's 861 px route matrix and three shared-subheader cases. 65 fail on both sides with the same message at the same step, 19 of them in the branding specs, 18 at a fixture that refused the database's name (re-run below) |
| The same files on the mobile project | 279 tests a side for 26 of them (the other three ran separately: no differences, 7 shared branding failures at the same fixture). None fails only on this branch. 2 fail only on `main` (`forum-header` H3, mouse and touch). Release A's 861 px desktop header failed on both sides for different reasons: `main` scrolled 5 px sideways, and this branch stacked the routes that the test expected in one row. With the test change below it passes here. 37 fail on both sides with the same message at the same step, 11 of them at the branding fixture |
| The branding specs and Release A again, both projects, on databases every fixture accepts | 120 tests a side. None fails only on this branch. 1 fails only on `main`: Release A's 861 px desktop header on the mobile project, 5 px sideways; the Release A tests after it then do not run on `main`. 19 fail on both sides with the same message at the same step |
| `gate-a.spec.ts` alone, both projects | 58 tests a side. No differences: 45 pass and the same 10 fail on both sides |

## What the new spec measures

`tests/browser/icons-follow-ups.spec.ts` runs against the seeded browser
database; `icons-follow-ups-fixture.php` adds four Status history rows to the
seed's welcome topic and removes them afterwards.

1. **Moderator's tier.** Alice, a board moderator, on `/mod/reports` at 880,
   1,000, 1,200, 1,293, 1,294 and 1,440 px: the shield is visible and the tier
   does not scroll; the same at 880 px under Larger icons. Site Admin's full
   tier still leaves its marks out at 1,000 px and shows them at 1,440 px.
2. **Status history.** A guest's copy in the topic header, on both projects,
   reads newest first: `Open ← Solved · Site Admin · … · Cleared the accepted
   answer`, `Solved ← Needs answer · Site Admin · … · Accepted an answer`,
   `Needs answer ← Open · Alice Avery · … “Still checking the venue”` and
   `Open · System · … · Recorded when status history began`. Topic tools' copy
   reads the same for a member on the desktop project.
3. **Messages heading.** At 320, 360, 390 and 430 px, at default, Large and
   200% text: the heading is one line, unclipped, overlaps no control, and the
   subheader does not scroll sideways. At default text from 360 px the
   heading, filters and search share one row; at 200% text the controls sit
   under the heading. `/messages/new`'s heading is one line where it shows.
4. **Floating New topic.** On a board at 390 × 844: at rest the button shows
   and takes a tap at its centre. Scrolled 900 px, the board condenses, the
   compact bar's New topic shows, and the button is transparent, takes no
   pointer events and is not what a tap at its centre hits. Tab from the
   control before it focuses it and brings it back. At 390 × 470, where the
   compact bar is hidden, the button stays and takes the tap.
5. **Top bar.** At default text, from 861 to 1,920 px: one row, 72 px, no
   inline `--topbar-h`. At Large, 150% and 200% text across 861, 1,024, 1,280,
   1,440 and 1,920 px: no sideways scroll, every visible control inside the
   window; a stacked bar draws its routes under the first row, in one line,
   last in the document, and the sticky token equals the bar's height. At
   1,440 px and 200% text the bar must stack. Stacked, Tab goes row by row
   (the first row's controls, then Discussions, Boards, Inbox and Messages);
   widening the window to 1,920 px returns the bar to one row with focus kept
   on Inbox, and default text returns it to 72 px with no inline token.
   Without JavaScript the bar keeps its single 72 px row.

## Measurements behind the top bar

A throwaway script measured `main` and this change, signed in as Alice, at
861, 1,024, 1,180, 1,280, 1,440 and 1,920 px at default, Large, 150%, 175% and
200% text:

- This change never scrolls sideways. `main` ran past the window under Large
  text at 861 px (5 px), at 150% text up to 1,280 px (68 to 192 px), at 175%
  text up to 1,440 px (104 to 327 px) and at 200% text up to 1,440 px (255 to
  480 px; 255 px at 1,440 px in this container, 254 px when first reported).
- At default text the bar is unchanged: one row, 72 px, no inline token, the
  same pixels as `main` apart from rendering noise that `main` shows against
  itself.
- Stacked heights: 111 px under Large text at 861 px (Large fits one row from
  1,024 px); 141 to 146 px at 150% text up to 1,280 px; 161 to 167 px at 175%
  text up to 1,440 px; 181 to 188 px at 200% text up to 1,440 px. At 1,440 px
  and 150% text, and at 1,920 px at every size, one row fits (72, 81 and 93 px
  high at 150%, 175% and 200% text at 1,920 px, rounded up).
- A guest's bar fits one row up to 300% text and stacks
  at 400%. A member's bar stacks at 200 to 400% text on Discussions, the board
  index, a board, the Inbox, Messages and a topic.
- At 150% text the single row fits at 1,358 px, overflows again from 1,365
  to 1,406 px and fits from 1,407 px. A sweep in 7 px steps from 861 to
  1,920 px at 150%, 175% and 200% text, sampling every painted frame, found
  the bar stacked exactly where its single row overflowed, painted no other
  change between one row and two, and never let a visible control run past
  the window.
- Resizing: over 60 resizes between 1,000 and 1,246 px, Chrome's performance
  counters show the same work as `main` at default text. At 200% text the
  stacked bar spends 70 to 90 ms recalculating styles and 88 to 113 ms in
  layout (`main`, whose bar does not stack there, 46 and 67 to 72 ms). Before
  295e058 the bar rewrote the root's height token on every call and spent
  about 1.3 s on styles.
- Scrolled, the rail's sticky top equals the stacked bar's bottom (188 px).
  Opening the New and account menus and resizing at default text never
  restacks the bar, and the open menus stay inside the window. Over a resize
  sweep the bar never flipped between one row and two (a mutation observer
  counted no changes), and no page logged an error. Touch, Larger icons and
  the bar without JavaScript are unchanged at default text.

## Related specs beside `main`

Each side ran from its own checkout and server against its own freshly
prepared private database (`retroboards_e2e_branch`, `retroboards_e2e_main`),
with the same file list in the same order, one worker, on the final candidate.
A script compared the failures by message and failing step, ignoring the port,
the checkout's path and line numbers that the test changes below moved. The
theming fixture accepts only `retroboards_e2e` or a name containing `browser`,
so on those databases the branding specs failed at their fixture on both
sides. They ran again with Release A on `retroboards_e2e_browser_branch` and
`retroboards_e2e_browser_main`, names every fixture accepts.

The files: the 25 that pin the top bar, Messages, boards, the operator console
and topic headers (`forum-header`, `header-hardening`, `header-phone-rows`,
`header-polish`, `header-regressions`, `unified-chrome`, `account-console`,
`create-menu-subheader`, `subject-discovery-release-a`, `messages-refinement`,
`messages-audit-regressions`, `shared-subheader-context`,
`shared-subheader-long-contexts`, `branding-public-theme`, `mobile-board-topic`,
`thread-view-remediation`, `fluent-icons`, `imladris-forum-surfaces`,
`console-marks`, `mod-console`, `admin-dashboard`, `content-console`,
`header-marks`, `a11y`, `row-marks`); `field-error-a11y`, which the runner's
`a11y.spec.ts` filter also picks up; and four more that read the same parts:
`branding-revisions` and `gate-a` (the console tier; gate-a also opens Status
history), `branding-palettes` and `header-unread-marks` (the route links).
gate-a ran alone, as its theme-package case leaves a theme active.

Three existing tests now allow the stacked bar (ADR 0073), and each still
fails on `main`, where the bar runs past the window:

- **`forum-header.spec.ts` H3** measured the bar straight after each resize.
  The bar stacks or unstacks in its resize handler, before the next frame
  paints, so the first read could catch the previous, never-painted state and
  the next read the settled one. It now waits two frames after resizing.
- **`create-menu-subheader.spec.ts`**, the header-height rule, recognised a
  wrapped route row by its routes' distinct tops. A stacked bar's routes share
  one row under the lockup, so a stacked bar is now held to the same rule:
  taller than the standard bar, with `--topbar-h` covering it.
- **`subject-discovery-release-a.spec.ts`**, the desktop header at 861 to
  1,440 px, required every control in the routes' band. It now waits the frame
  the bar takes to restack after its counts change; requires one row for
  default text and for guests; and, where the Large text member's bar stacks,
  requires the controls above the routes and `--topbar-h` covering the bar.

The failures both sides share, by file (desktop, then mobile; the branding
files from their re-run): `a11y` 4 and 4; `admin-dashboard` 1 and 1;
`branding-palettes` 2 and 2; `branding-public-theme` 7 and 7;
`content-console` 2 and 1; `create-menu-subheader` 1 on desktop (its no-JS
matrix); `field-error-a11y` 2 and 2; `fluent-icons` 1 and 1; `forum-header`
1 and 2 (H5); `gate-a` 5 and 5; `header-phone-rows` 1 on desktop;
`header-polish` 2 and 2; `header-unread-marks` 3 on desktop;
`imladris-forum-surfaces` 3 and 4; `messages-audit-regressions` 4 on
desktop; `messages-refinement` 3 on desktop; `mobile-board-topic` 5 and 1;
`shared-subheader-context` 3 and 2; `shared-subheader-long-contexts` 4 and 2;
`subject-discovery-release-a` 1 on desktop (the 480 px member header);
`thread-view-remediation` 2 and 1; `unified-chrome` 3 and 3. They fail the
same way on `main`, so this change does not cause them; this evidence does
not diagnose them.

## Limits

- Without JavaScript a desktop bar at 200% text still runs past the window,
  as on `main`: nothing measures it, so it keeps its single row.
- At the top of a phone board, before the reader scrolls, the floating New
  topic still covers the last row on screen ([ADR 0073](../../adr/0073-icons-work-follow-ups.md)
  item 4 records the alternative the owner was offered).
- The container draws the interface in its own fonts, so the widths at which
  the bar stacks, and the Messages controls move under the heading, differ a
  little with other fonts. The spec measures behaviour (no sideways scroll,
  one line), not those widths.
