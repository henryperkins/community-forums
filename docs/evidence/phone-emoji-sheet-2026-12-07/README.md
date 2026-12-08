# Phone emoji sheet above the software keyboard

**Date:** 2026-12-07 (UTC) · **Base:** `006f8df` (`claude/pensive-galileo-0ap3vk`) ·
Chrome for Testing 158.0.8127.88 driven by Playwright 1.61.1 · Node 22.23.5

Reported: on a phone, the emoji menu opened from the composer cannot be used and
extends past the visible area of the screen.

## Cause

- Opening the emoji sheet focuses its search field, which raises the software
  keyboard. The keyboard shrinks only the visual viewport: `position: fixed`,
  `100dvh` and the layout viewport ignore it. The phone sheet was fixed to the
  bottom of the layout viewport and up to `min(70dvh, 620px)` tall, so the
  keyboard covered its lower part (every emoji row in the captures below).
- Two mounts also held the sheet in place. In the New Topic modal, the modal's
  `transform` makes the modal the containing block of the fixed sheet, so a sheet
  lifted onto the keyboard lands above the top of the screen. In a topic's reply
  dock, the dock's stacking context (sticky, `z-index: 39`) sits under the sticky
  top bar (`z-index: 40`), so the bar covers a lifted sheet's title, close button
  and search.

## Change

- **Keyboard-aware sheet** (`resources/forum/components.css`, generated into
  `public/assets/forum-base.css`; the same rule in `public/assets/app.css`).
  Below 640px the sheet's bottom is
  `max(8px, env(safe-area-inset-bottom), --keyboard-inset + 8px)` and its maximum
  height is `min(70dvh, 620px, --visual-viewport-height − 16px)`. `top`, `height`,
  `margin` and `color` undo the browser's popover defaults (see Top layer). No
  token, color, radius or shadow changed.
- **Visible height** (`public/assets/app.js`). `syncKeyboardInset()` already
  published `--keyboard-inset` from `visualViewport` for the reply dock. It now
  also publishes `--visual-viewport-height`.
- **Top layer** (`public/assets/composer.js`). Below 640px the open sheet becomes
  a manual popover (`popover="manual"`, `showPopover()`), which the browser draws
  in the top layer, where no ancestor's containing block or stacking context
  applies. The element keeps its place in the form, so focus containment, the
  dock's fold check, Escape, Tab trapping and outside-tap closing are unchanged.
  The attribute is removed when the sheet closes or the viewport widens past
  640px. The browser's `[popover]` defaults, such as `inset: 0` and
  `margin: auto`, apply whenever the attribute is present, shown or not, and
  would move the anchored dialog. Browsers without the Popover API keep the sheet
  in its mount. There it still rests on the keyboard, but the two mount problems
  above remain.

## Regression test

`tests/browser/composer-shell.spec.ts` › *phone emoji sheet stays usable above the
software keyboard* runs in the mobile project (390×844, touch) with three cases:
the reply dock with the textarea, the reply dock with Milkdown, and the New Topic
modal.

Headless Chromium has no software keyboard, so the test installs a test double:
while a text field has focus, `visualViewport.height` reports 336px less and
fires `resize`, as Chrome on Android does.

Each case asserts that:

- the keyboard is raised;
- the whole sheet lies between the top of the screen and the keyboard line;
- the title, close button, search field and first emoji are each the element hit
  at their centre;
- the grid has room for three 44px rows;
- the reply dock stays expanded;
- tapping an emoji inserts it.

Results:

- Against `006f8df`, which serves the live release `059c6563d72c58be`:
  **3 failed**, each with `onScreenAboveKeyboard: false`
  (`logs/red-before-fix.log`).
- With only the CSS half applied, both reply-dock cases failed because the top
  bar covered the title, close button and search, and the New Topic case failed
  `onScreenAboveKeyboard`. These are the two mount problems. They were observed
  during development; no log was kept.
- With the change: **3 passed** (`logs/green-after-fix.log`).
- Mutation check for the dock assertion: making the dock treat focus in the sheet
  as leaving the form failed both reply-dock cases at *opening the sheet must not
  fold the reply dock*, while every placement assertion still passed. This was
  observed; no log was kept.

## Captures

`capture.cjs` opens the sheet in the rich composer with the iPhone 13 profile
(390×664 CSS px at 3×) and the same 336px keyboard double, drawn as a dark band.
The *before* captures came from a server running `006f8df`'s assets, and the
*after* captures from this change, both over one freshly seeded database.
Measurements are in `logs/captures.jsonl`.

| Capture | Sheet top–bottom (px) | Keyboard line | Whole sheet above it | Top layer | Title · close · search · first emoji reachable |
|---|---|---|---|---|---|
| `before-reply.png` | 191–656 | 328 | no | no | yes · yes · yes · **no** |
| `after-reply.png` | 8–320 | 328 | yes | yes | yes · yes · yes · yes |
| `before-new-topic.png` | 174–639 | 328 | no | no | yes · yes · yes · **no** |
| `after-new-topic.png` | 8–320 | 328 | yes | yes | yes · yes · yes · yes |
| `before-dark-reply.png` | 191–656 | 328 | no | no | yes · yes · yes · **no** |
| `after-dark-reply.png` | 8–320 | 328 | yes | yes | yes · yes · yes · yes |

Moving the sheet to the top layer leaves its colors unchanged; its text color
equals the composer's own:

- light: `rgb(23, 43, 77)` on `rgb(255, 255, 255)`;
- dark: `rgb(248, 250, 252)` on `rgb(31, 41, 55)`, with the system theme and an
  emulated `prefers-color-scheme: dark`.

## Related browser specs

These specs cover every test that opens the emoji dialog or reads the keyboard
inset: `composer-shell`, `forum-controls`, `composer-expansion`,
`fluent-icons-complete`, `community-inbox-theme`, `inbox-reading-hardening`,
`thread-view-study` and `wysiwyg-composer`. They ran on both projects after one
`prepare.sh`.

| Run | Passed | Failed | Skipped | Log |
|---|---|---|---|---|
| This change | 177 | 15 | 72 | `logs/related-specs-after-fix.log` |
| `006f8df` (separate worktree and database) | 174 | 15 | 69 | `logs/related-specs-head.log` |

The 15 failing tests and their first error lines are identical in both runs. The
count differences are the three new cases, which run on mobile and are skipped on
desktop.

The 15 failures come from framing and layout assertions (focus rings, the title
border, reply controls, a second attach toggle, a 116px phone top bar), a missing
*Attach images* button, a hidden textarea under Milkdown, an Inbox fetch
fallback, and a hidden mobile toolbar. The missing button stops `composer-expansion`'s
*composer-owned controls never fold the dock* before its emoji step. The new test
therefore asserts itself that the dock stays expanded.

## Final application check

`composer test` ran once on the final candidate (PHPUnit 11.5.56, PHP 8.3.6,
database `retroboards_test`, `MAIL_DRIVER=array`, `COMPOSER_PROCESS_TIMEOUT=0`):
**3705 tests, 36773 assertions, 1 failure, 2 skipped** in 2:48
(`logs/phpunit-final.log`).

The failure, `KeyCheckCommandTest::test_a_missing_app_key_fails`, is not caused by
this change. The change touches no code that the test runs, and the test fails the
same way on `006f8df`. The failure depends on this container's `.env`, which
defines `APP_KEY`:

- The test passes `APP_KEY=''` to `bin/console key:check` through `proc_open`.
- PHP drops environment entries with empty values, so `key:check` loads `APP_KEY`
  from `.env` and exits 0.
- In a worktree of `006f8df`, the test passes when `.env` lacks `APP_KEY` and
  fails once the line is restored (`logs/key-check-isolation.log`).

A first attempt with `RB_TEST_FRESH=1` hung and was stopped.
`RecoveryEmailChangeRaceTest` starts a child PHP process that inherits the
environment and loads `tests/bootstrap.php`. With the flag set, the child began
rebuilding the schema while the parent test held its transaction open, and the
child's `DROP TABLE` waited on the parent's metadata lock. The schema was then
rebuilt once on its own, and the run above used no flag.

After this run, one comment in `composer.js` was corrected. The built files did
not change, but the manifest hashes the plain `/assets/composer.js`, so the
candidate id changed (see below). The checks whose inputs changed were run again:

- `npm run check:assets` and `npm run test:assets` (see below);
- `AssetManifestTest` and `AppTest`, which read the manifest: **15 tests passed**
  (`logs/phpunit-manifest-recheck.log`);
- the new phone test: **3 passed** (`logs/green-after-comment-fix.log`).

## Generated assets and retention

The live release `059c6563d72c58be` was verified and recorded first
([record](../asset-record-059c6563d72c58be/README.md)). Then `composer build:forum`
and `npm run build` generated candidate **`dfa30c7602316c26`**. It adds
`app-4656e3191fe7793b.js`, `app-style-CdbAsJ9-.css`,
`composer-104b90d308e98236.js` and `forum-base-style-5NWFD7GQ.css`, and removes
no file. The pins are `059c6563d72c58be`, `82d6280ead066125` and
`67c5e0bc2eb4b9c8`.

The browser runs and captures above used candidate `b0fe104b8075c652`, built
before the comment in `composer.js` was corrected. The two candidates have the
same built files. They differ only in the hash of the plain `/assets/composer.js`.

- `npm run check:assets`: generated assets and manifest current
  (`logs/check-assets.log`).
- `npm run test:assets`: **35 passed** (`logs/test-assets.log`).
- `composer check:forum` and `composer check:icons`: current
  (`logs/check-forum.log`, `logs/check-icons.log`).

## Not established

- **Physical devices.** The keyboard is a test double in Chromium. iOS Safari
  (Popover API from 17.0), Chrome on Android and real keyboard heights were not
  exercised.
- **Widths above 640px.** Tablets and phones in landscape keep the anchored
  dialog, which sizes itself against the layout viewport. Whether a keyboard
  covers it there was not examined.
- **Deployment.** Nothing was published, and the live assets are unchanged.

## Follow-up found

The `:`/`@` suggestion sheet (`.composer-suggestion-popover`) has the same flaw on
phones: it is fixed to the layout bottom with no keyboard inset. A probe used the
same keyboard double at 390×844, with the keyboard line at 508px:

| Typed | Options | Sheet (px) | Result |
|---|---|---|---|
| `:smi` | 12 | 414–836 | Only the first option is above the keyboard. |
| `:thumbs` | 2 | 714–836 | Entirely under the keyboard. |
| `@bo` | 1 | 758–836 | Entirely under the keyboard. |

This change leaves that sheet as it was.
