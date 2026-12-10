# Phone reply Format and Insert menus

**Date:** 2026-12-10 (UTC) · **Base:** `64a61c0` · **Change:** `4e285b0`
(`claude/keen-wozniak-r2jlfl`) · Chrome for Testing 158.0.8127.88 driven by
Playwright 1.61.1 · Node 22.23.5 · PHP 8.3.6 · MariaDB 10.11

Reported: the mobile menus on the thread reply composer are broken.

## Cause

Both faults are in the phone writing view, which `app.js` selects
(`html[data-compact-writing]`) while the software keyboard is up or on a short
touch screen.

- **Placement.** The reply's action row scrolls sideways in that view, which
  would clip a menu, so an open **Format** or **Insert** menu is
  `position: fixed`. It was fixed `--keyboard-inset + 48px` above the bottom of
  the screen (`09061ad`, widened to the whole writing view in `f513632`). The
  reply's notes (on anonymity, the image size limit and what Enter does), draft
  status and preview sit below the action row, so the row ends well above that
  line and the menu opened over the row itself: the Format and Insert buttons,
  the preview toggle and **Reply**. A second tap on the open button, or a tap on
  the other menu, hit a menu item instead. At
  844×390 (landscape, no keyboard) the menu spanned y 167–342 over the Format
  button at 281–325.
- **Focus.** Opening a menu always focused its button (`f513632`). `462f1d9`
  stopped the tap itself from moving focus while the keyboard is up, but the
  click handler then moved it anyway. Focus left the editor, the keyboard
  closed, the writing view collapsed under the member's finger and the menu
  jumped back into the page; choosing an item raised the keyboard again.

COMPOSER.md §12 and §13 already require the fixed behavior: toolbar buttons
don't steal the selection, and Format, Insert, Preview and Minimize stay
reachable on phones. The spec is unchanged.

## Change

- **Anchored placement** (`public/assets/composer.js`). While a menu is open,
  its group measures the top of its own buttons and sets two custom properties
  on the menu: `--composer-tool-panel-bottom`, the distance from the bottom of
  the layout viewport to that edge, and `--composer-tool-panel-space`, the room
  between that edge and the top of the writing view (outside it, the sticky
  header) less 8px, at least 44px. It measures again on window and visual
  viewport resize or scroll, on any scroll in the page and when the form
  changes size (`ResizeObserver`), once per animation frame.
- **Focus stays in the editor** (`public/assets/composer.js`). The button takes
  focus only when focus would otherwise be lost: outside the form (WebKit leaves
  it on the page after a pointer press, the case `f513632` handled) or on an
  item of the menu being hidden (Escape, or the formatting-row pin chosen by
  keyboard). A focused editor keeps focus, so the keyboard stays up.
- **Style** (`resources/forum/application/shell-and-features.css`, generated
  into `public/assets/app.css` and the hashed release). In the writing view the
  menu's bottom is `var(--composer-tool-panel-bottom, <previous value>)` and its
  maximum height `min(18rem, var(--composer-tool-panel-space, 45dvh))`. No
  token, color, spacing, radius or type changed; the desktop menu rule is
  unchanged.

## Regression test

`tests/browser/composer-shell.spec.ts` › *phone reply Format and Insert open above
the action bar …* runs in the mobile project (touch) with six cases: 390×844 with
a 336px keyboard, 320×568 with a 260px keyboard and 844×390 landscape without a
keyboard, each with the textarea and with Milkdown. Headless Chromium has no
software keyboard, so the keyboard cases use the suite's existing test double
(`emulateSoftwareKeyboard`): while a text field has focus, `visualViewport.height`
reports the keyboard height less and fires `resize`.

For Format and then Insert, each case asserts that:

- the menu's bottom edge is at or above the top of its button, and the whole
  menu lies inside the visual viewport;
- both menu buttons, the preview toggle, **Reply** and the menu's first item are
  each the element hit at their centre;
- with the keyboard, the keyboard stays raised and the editor keeps focus;
- tapping the open button closes the menu.

It then chooses **Bold** from Format and asserts that the menu closes, the
editor still has focus (and the keyboard is still raised), and typing produces
`**bold**`.

| Build | Result | Log |
|---|---|---|
| `64a61c0` | 6 failed | [`logs/red-before-fix.log`](logs/red-before-fix.log) |
| `64a61c0` with only the focus half of the change | 6 failed | [`logs/red-focus-only.log`](logs/red-focus-only.log) |
| `4e285b0` | 6 passed | [`logs/green-after-fix.log`](logs/green-after-fix.log) |

On `64a61c0` the four keyboard cases stop at the first keyboard check, because
opening Format drops the keyboard, and the two landscape cases fail on
placement: the menu is not above its button, and the buttons, preview toggle and
**Reply** are covered. With only the focus half (`focusStranded()` without the
anchoring), the keyboard stays up and the editor keeps focus, but the menu stays
pinned over the action row, so all six cases fail on placement; at 390×844 the
menu spans y 172–460 over the Format button at 399–443
([`logs/capture-focus-only.json`](logs/capture-focus-only.json)). The test
covers each half of the change.

The pin, **Show formatting row**, closes its menu by a different path from
**Bold**. [`pin-check.cjs`](pin-check.cjs) checks it at 390×844 with the keyboard
up: pinning and then unpinning the row each close the menu, show or hide the
row, and leave the keyboard up and the textarea focused
([`logs/pin-check.json`](logs/pin-check.json)).

## Related browser specs

Each row ran with one worker in Chromium on a database reseeded first. The same
spec files from this branch then ran against a server on `64a61c0` with its own
freshly seeded database, so the six new cases are the only expected difference.

| Specs | Project | `4e285b0` | `64a61c0` |
|---|---|---|---|
| composer-phase3-journeys, composer-phase3-tools, wysiwyg-composer, mobile-board-topic | desktop, mobile | 126 passed, 8 failed, 18 skipped | 126 passed, 8 failed, 18 skipped |
| composer-shell, composer-expansion, composer-toolbar-hardening, gate-a, server-drafts | mobile | 92 passed, 3 failed, 17 skipped | 86 passed, 9 failed (the six new cases and the same three), 17 skipped |
| composer-shell, composer-expansion, composer-toolbar-hardening | desktop | 44 passed, 1 failed, 33 skipped | 44 passed, 1 failed, 33 skipped |
| server-drafts, gate-a | desktop | 30 passed, 3 failed, 1 skipped | 30 passed, 3 failed, 1 skipped |
| community-inbox-theme, inbox-reading-hardening, chrome-consistency | desktop, mobile | 44 passed, 9 failed, 25 skipped | 44 passed, 9 failed, 25 skipped |
| thread-view-study | desktop | 20 passed, 4 skipped | not run |
| thread-view-study | mobile | 12 passed, 12 skipped | not run |

Each of these also fails on `64a61c0`:

- `mobile-board-topic` › *directory, board, opening paragraph and reply at
  360 × 800* (desktop, mobile). It depends on the tests before it: run alone on a
  fresh database it passes on both builds.
- `mobile-board-topic` › *page two returns to the same title and keyboard
  position* (enhanced and native navigation), *phone tools contain the star and
  return focus to the opener* and *reply formatting respects saved choices and
  attachments disclose the file limit* (desktop).
- `wysiwyg-composer` › *no-op edit does not rewrite body* and *server preview
  matches final rendered post for supported syntax* (desktop).
- `gate-a` › *theme packages: preview, activate, safe mode, and LKG rollback*,
  *phase 4 slash status rows consume Enter when enter-to-send is enabled* (it
  expects `/c/general`; new topics now start at `/compose`) and *phase 3 branding
  preview and product-tour replay* (desktop, mobile).
- `composer-shell` › *the Inbox reply shows the same posting identity as the
  full topic* (desktop): `/inbox?t=` for the shortcuts topic never shows a reply
  form in the pane.
- `chrome-consistency` › *every member route, the inbox included, shares one
  centred shell frame* and *the inbox reading pane keeps every formatting
  command reachable inside the shared frame* (desktop); *long subscription names
  fit the settings content* with JavaScript on and off (mobile).
- `community-inbox-theme` › *mobile top bar stays one row and Search remains
  reachable*, *failed Inbox fetches fall back to the canonical topic route* and
  *canonical mobile composer keeps formatting and anonymous controls contained*
  (mobile). The last expects the formatting row to show without being pinned.
- `inbox-reading-hardening` › *the pane's reply box rests on one line, opens to
  answer and folds away* (desktop: the same unpinned formatting row; mobile: see
  below).

The run logs are [`logs/related-with-change.log`](logs/related-with-change.log)
and [`logs/related-base.log`](logs/related-base.log).

## PHPUnit and generated files

- `composer test`: 3911 tests, 40822 assertions, 1 failure, 2 skipped. The
  failure, `KeyCheckCommandTest::test_a_missing_app_key_fails`, comes from the
  local `.env`, which sets `APP_KEY`; the empty key the test passes does not
  override it. With `APP_KEY` blank in `.env` the file passes (3 tests). The
  change touches no PHP.
- `composer check:forum`: Forum CSS is current. `npm run check:assets`:
  generated assets and manifest are current.

## Captures

Chromium phone emulation (touch, 2× pixels) of the seeded topic *Share your
favourite keyboard shortcuts*, signed in as Bob, with Format opened from the
writing view. Keyboard captures are cropped to the area visible above the
keyboard test double. [`capture.cjs`](capture.cjs) takes them;
`logs/capture-*.json` holds the measured positions (CSS pixels from the top of
the screen).

Before (`64a61c0`), Format opened from the writing view:

| Case | Keyboard | Menu (y) | Format button (y) | Buttons and Reply tappable | Focus | Capture |
|---|---|---|---|---|---|---|
| 844×390, landscape | none | 167–342 | 281–325 | no | Format | [before](before-844x390-format.png) |
| 390×844, 40 ms after the tap | up (508 visible) | 172–460 | 399–443 | no | Format | [before](before-390x844-keyboard-format-tapped.png) |
| 390×844, settled | **closed** | 343–631 | 631–675 | yes | Format | [before](before-390x844-keyboard-format.png) |
| 320×568, 40 ms after the tap | up (308 visible) | 4–260 | 199–243 | no | Format | [before](before-320x568-keyboard-format-tapped.png) |
| 320×568, settled | **closed** | 142–398 | 398–442 | yes | Format | [before](before-320x568-keyboard-format.png) |

After (`4e285b0`); the positions are the same 40 ms after the tap and settled:

| Case | Keyboard | Menu (y) | Format button (y) | Buttons and Reply tappable | Focus | Capture |
|---|---|---|---|---|---|---|
| 844×390, landscape | none | 16–281 | 281–325 | yes | Format | [after](after-844x390-format.png) |
| 390×844 | up (508 visible) | 111–399 | 399–443 | yes | editor | [after](after-390x844-keyboard-format.png) |
| 320×568 | up (308 visible) | 8–199 | 199–243 | yes | editor | [after](after-320x568-keyboard-format.png) |

Without a keyboard the tap still focuses the button, as before; there is no
keyboard to keep. At 320×568 the open menu covers the writing view's header
(*Your reply*, *Expand*): 308px is visible and the menu needs the room.

## Not covered

- **Other engines and real devices.** Only Chromium was available. WebKit (iOS
  Safari), Firefox and real phones were not tested. The keyboard is a test double
  that keeps `visualViewport.offsetTop` at 0; a real keyboard animates and can
  scroll the visual viewport, which the placement reads but this run did not
  exercise.
- **The Inbox reading pane on phones.** The pane mounts the same reply composer,
  but on a phone its reply box does not open, on either build
  (`inbox-reading-hardening` above), so its menus can't be reached there. Tapping
  the empty one-line box focuses the editor and expands the composer, which shows
  the writing view's header row (`.reply-stage-topic`) above the box and moves the
  field about 110px down. The end of the tap then lands on that header, outside
  the form, so the browser sends the click to `.reply-composer-stage`, and the
  dock's outside-click handler (`collapseOutside` in `composer.js`) folds the
  still-empty composer. This change leaves that path alone.

## Files

- [`capture.cjs`](capture.cjs) and the `before-*.png` / `after-*.png` captures;
  [`pin-check.cjs`](pin-check.cjs) and `logs/pin-check.json`.
- `logs/red-before-fix.log`, `logs/red-focus-only.log`, `logs/green-after-fix.log`:
  the six new cases on each build.
- `logs/capture-before.json`, `logs/capture-after.json`: the measurements behind
  the capture tables; `logs/capture-focus-only.json`: the same measurements with
  only the focus half applied to `64a61c0`.
- `logs/related-with-change.log`, `logs/related-base.log`: the related specs.
  Their *Error Context* paths point to Playwright artifacts that were not kept.
