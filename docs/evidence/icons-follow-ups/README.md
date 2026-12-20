# Follow-ups to the icons work: evidence

**Date:** 2026-12-20 (UTC) · **Base:** `main` @ `595908a` · **Decision:**
[ADR 0073](../../adr/0073-icons-work-follow-ups.md) · **Asset candidate:**
`38c01e9e39402b04`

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
| `vendor/bin/phpunit`, the full suite | 4,045 tests and 43,850 assertions pass in 3 min 38 s; 1 skipped by design, as on recent runs |
| `AppPhase4GateATest::testStatusHistoryWordsTheForumsOwnReasons` (new) | Fails on `main`, where the codes print in quotes; passes here |
| `npm run check:assets` and `php bin/build-forum-css.php --check` | Current |
| `icons-follow-ups.spec.ts` (new), on a freshly prepared database | 11 passed; 9 skipped by design, as each case runs on one project |
| The same spec against `main`, served from a worktree on a freshly prepared database | 8 failed, at least one per defect: the moderator's shield is hidden at 880 px; Status history prints the codes (three cases); under Large text at 861 px the page scrolls 5 px sideways; the bar never stacks; the Messages heading takes 3 lines at 320 px; the floating button stays opaque when scrolled. 3 passed: the full tier's rule, the standard single row and the bar without JavaScript, which this change keeps |
| 25 related specs, on this branch and on `main` | Running when this was written; the result replaces this line |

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
- A guest's bar, which has no routes, fits one row up to 300% text and stacks
  at 400%. A member's bar stacks at 200 to 400% text on Discussions, the board
  index, a board, the Inbox, Messages and a topic.
- Scrolled, the rail's sticky top equals the stacked bar's bottom (188 px).
  Opening the New and account menus and resizing at default text never
  restacks the bar, and the open menus stay inside the window. Over a resize
  sweep the bar never flipped between one row and two (a mutation observer
  counted no changes), and no page logged an error. Touch, Larger icons and
  the bar without JavaScript are unchanged at default text.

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

