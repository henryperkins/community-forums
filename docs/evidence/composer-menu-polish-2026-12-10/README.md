# Composer Format and Insert menus

**Date:** 2026-12-10 (UTC) · **Base:** `2b88402`, which records the live
release `2df53fb1a8c81d16` (built by `4e285b0`) as deployed · **Change:**
`2241982`, `62594b2` and `69fbfce` (`claude/magical-meitner-o1k5yx`) · Chrome
for Testing 158.0.8127.88 driven by Playwright 1.61.1 · Node 22.23.5 · PHP
8.3.6 · MariaDB 10.11

Reported with two iPhone Safari captures (dark theme) of a topic reply's
**Format** and **Insert** menus: "This looks like shit."

## Cause

`buildDiscussionGroups()` in `public/assets/composer.js` builds both menus, and
`resources/forum/application/shell-and-features.css` styles them.

- **Width.** The open panel is positioned inside its menu group, which is only
  as wide as its toggle, so it shrank to its 10rem (160px) minimum.
  *Show formatting row*, *Mention a member* and *Reference a board, topic or
  tag* wrapped onto two or three lines.
- **Alignment.** Items shared the toggles' rule, an inline-flex button with a
  border, and added only `justify-content: start`. That moves a one-line label
  to the start edge, but a wrapped label fills its row and keeps the button's
  centred `text-align`. Wrapped labels were centred; the others were not.
- **Height.** Rows grow to 44px at 860px and below, and the wrapped ones to
  50px and 70px. The panel stopped at `min(18rem, 45dvh)` (288px), so Format's
  twelve rows (542px) and Insert's six (357px) scrolled inside it and the list
  ended mid-row. In the report, the image size note under *Attach images* is
  cut through.
- **No icons.** Items were text only. The post and account menus draw a Fluent
  icon before each label.

While the keyboard is up, the writing view already spread the panel across the
screen, so labels did not wrap there. The panel still stopped at 288px and
scrolled: Format needed 536px.

## Change

- **Items** (`composer.js`, `62594b2`). Each item is its Fluent icon and a
  one-line label (`toolRow()`), drawn from the toolbar's own copy of the
  artwork (ADR 0060). Insert's mention, reference and command items draw the
  character that starts each one as you type: `@`, `#` and `/`. Task list has
  its own icon instead of sharing Bullet list's. *Show formatting row* is a
  setting: it spans the menu below a hairline and shows a check while the row
  is on. The icon set gains `task-list`, `number-symbol` and `slash-forward`
  (`resources/icons/`, built into `src/Support/IconSet.php` and the generated
  block in `composer.js`).
- **Panel** (`shell-and-features.css`, generated into `public/assets/app.css`).
  The panel is as wide as its labels and at least 12rem; Format sets its eleven
  formats in two columns. Items are 2rem rows, 44px at 860px and below, with a
  muted icon and start-aligned text. Hover and keyboard focus use the sunken
  surface; a format applied at the caret takes the brand tint and semibold.
  The open toggle stays on the sunken surface with a strong border. On phones
  the open panel is fixed just above its own toggle and spans the screen less
  8px gutters, at most 24rem, as the writing view already did. The image size
  note is a caption under *Attach images*, aligned with the labels. The rules
  use existing tokens only.
- **Room** (`composer.js`, `place()`). The panel's maximum height is now the
  room above its toggle, up to 30rem. That room was measured from the top of
  the reply stage even while the stage sat in the page. It is now measured from
  the writing view only while that view is fixed over the page, and otherwise
  from the bottom of the sticky header.

`.impeccable/design-full.md`, the full text behind `DESIGN.md`, describes the
new items under *Menus* and *Composer › Tools*.

### Italic in the plain-text editor (`69fbfce`)

With the selection inside `**bold**` in the plain-text editor, the formatting
row and the Format menu both marked **Italic** as applied
(`aria-pressed="true"`). The check looked for one `*` on each side of the
selection, and bold's `**` contains one. The row has shown that state for a
long time; the new menu styling showed it in the menu too. `actionActive()` now
counts the run of stars on each side: one or three stars is italic, and two is
bold only. Nothing else uses this check, so applying a format is unchanged.
The rich text editor reads its own marks and was not affected.

`composer-toolbar-hardening.spec.ts` › *source toolbar tells italic stars from
bold ones* (desktop) selects `bold`, `italic` and `both` in
`**bold** *italic* ***both***` and checks Bold and Italic on the row and in the
menu. Before the fix it failed at `bold`, with Italic pressed
([`logs/italic-before-fix.log`](logs/italic-before-fix.log)). With the fix it
passes ([`logs/italic-after-fix.log`](logs/italic-after-fix.log)).

## Regression test

`composer-shell.spec.ts` › *phone Format and Insert menus list icon rows that
fit above the keyboard* runs in the mobile project at 390×844 with the
plain-text reply and the suite's 336px keyboard test double
(`emulateSoftwareKeyboard`). For Format and then Insert, it asserts that the
open menu does not scroll and has more than four items, and that every item
starts with an `svg.icon`, is start-aligned and has a one-line label.

| Build | Result | Log |
|---|---|---|
| live release `2df53fb1a8c81d16` (its stylesheet and composer bundle) | failed: Format scrolls | [`logs/menu-test-live-release.log`](logs/menu-test-live-release.log) |
| `62594b2` | passed, with the six cases of *phone reply Format and Insert open above the action bar* | [`logs/menu-test.log`](logs/menu-test.log) |

## Phone suggestion test race (`2241982`)

`composer-shell.spec.ts` › *phone suggestion lifecycle repositions on resize
and closes on dismissal and teardown* failed now and then at its second `@bo`
suggestion, the one typed after Escape dismissed the first. An event log added
to the test ([`suggestion-probe.patch`](suggestion-probe.patch), against
`2b88402`; set `FLAKE_DIR` for its output) showed the cause:

- The composer keeps a dismissed query closed until it sees a different one
  (`refresh()` in `wireSuggestions()`). Selecting the whole body is a different
  state, so it clears that memory.
- `fill('@bo')` selects the body and types `@bo` within a few milliseconds. In
  all 57 passing runs of the second batch, Chromium delivered the selection's
  `selectionchange` before the typed text: 0.5 to 7.7ms before it, median
  0.9ms ([`logs/suggestion-pass.log`](logs/suggestion-pass.log)). In all four
  failing runs, three on this change and one on the live release, no
  `selectionchange` came first. A single one followed the text, when the caret
  again followed the same `@bo`, so the suggestion stayed dismissed
  ([`logs/suggestion-fail.log`](logs/suggestion-fail.log),
  [`logs/suggestion-fail-live-release.log`](logs/suggestion-fail-live-release.log)).

A member cannot hit this. Selecting and retyping take human time, so the
selection's event always arrives first.

| Runs (mobile project, one worker, database reseeded first) | Failed |
|---|---|
| this change, 60 and then 60 runs with the event log | 5, then 3 |
| live release `2df53fb1a8c81d16`, 60 runs with the event log | 1 |
| `selectionchange` hidden during the refill, the step before the fix | 3 of 3 |
| `selectionchange` hidden during the refill, with the fix | 0 of 3 |
| with the fix, 100 runs | 0 |

The race exists on the live release too. The two rates, 8 of 120 and 1 of 60,
are not significantly different (two-sided Fisher's exact test, p = 0.28), and
none of this change's code runs when the selection changes. The test now
empties the body before typing `@bo` again. Emptying it is an input with no
query, which always clears the memory. All runs are in
[`logs/suggestion-runs.log`](logs/suggestion-runs.log).

## Related browser specs

Each run used one worker in Chromium on a database reseeded first.

On the final candidate `c4b8080e7a2417ca`:

| Specs | Projects | Result |
|---|---|---|
| composer-shell, fluent-icons-complete, composer-toolbar-hardening, gate-a 697 | desktop, mobile | 94 passed, 3 failed, 41 skipped ([`logs/final.log`](logs/final.log)) |

- *the Inbox reply shows the same posting identity as the full topic* (desktop
  and mobile) fails on the live release too
  ([`logs/related-isolated-live-release.log`](logs/related-isolated-live-release.log),
  mobile). `/inbox?t=` for the shortcuts topic opens the full topic instead of
  the reading pane; the phone reply menu evidence recorded the same on desktop.
- gate-a 697, *phase 3 composer, drafts, upload, and preferences JS journeys*
  (desktop), opened Bob's new topic with a leftover server draft, "Text
  before." and an uploaded image, so Bold added `****` after it. Only the rich
  image tests in composer-toolbar-hardening type that text, and they ran
  earlier in the run. gate-a 697 passed alone on this change, on both projects
  ([`logs/gate-a-alone.log`](logs/gate-a-alone.log)). It also passed straight
  after composer-toolbar-hardening on the live release, where the new Italic
  test fails as expected
  ([`logs/gate-a-after-toolbar-live-release.log`](logs/gate-a-after-toolbar-live-release.log)).
  Four runs of the image tests alone left no draft
  ([`logs/toolbar-image-drafts.log`](logs/toolbar-image-drafts.log)). The
  leak was not reproduced, and its timing was not established. This change
  does not touch drafts.

On the earlier candidate `c5ca0454e62056ea`, before the Italic fix, which
changes only the pressed state in the plain-text editor:

| Specs | Projects | Result |
|---|---|---|
| fluent-icons-complete, mobile-board-topic, thread-view-study, composer-toolbar-hardening, composer-phase3-tools, composer-expansion, community-inbox-theme | desktop, mobile | 145 passed, 13 failed, 46 skipped ([`logs/related-1.log`](logs/related-1.log)) |
| wysiwyg-composer, gate-a 697, a11y 493, chrome-consistency, inbox-reading-hardening | desktop, mobile | 82 passed, 8 failed, 22 skipped ([`logs/related-2.log`](logs/related-2.log)) |
| mobile-board-topic and composer-phase3-tools, with their own `playwright.mobile-remediation.config.ts` | chromium | 26 passed, 1 failed ([`logs/related-mobile-config.log`](logs/related-mobile-config.log)) |
| mobile-board-topic alone, with that config | chromium | 12 passed ([`logs/related-mobile-config-alone.log`](logs/related-mobile-config-alone.log)) |

None of these failures concerns the menus:

- All 8 in the second row fail on the live release as well
  ([`logs/related-2-live-release.log`](logs/related-2-live-release.log)):
  a11y 493 (both projects), chrome-consistency 112 and 163 (desktop),
  chrome-consistency 294 with JavaScript on and off (mobile) and
  inbox-reading-hardening 169 (both projects).
- In the first row, mobile-board-topic (5, desktop) and composer-phase3-tools
  (3, mobile) belong to the mobile remediation config. Under that config,
  composer-phase3-tools passed all 16 and mobile-board-topic passed all 12
  alone. The one failure there, *directory, board, opening paragraph and reply
  at 360 × 800*, depends on the tests before it, as the phone reply menu
  evidence recorded. It passes alone on the live release too
  ([`logs/related-mobile-config-live-release.log`](logs/related-mobile-config-live-release.log)).
- community-inbox-theme 443, 509 and 525 (mobile) fail on the live release as
  well ([`logs/related-isolated-live-release.log`](logs/related-isolated-live-release.log)).
- composer-expansion 286 (textarea, mobile) timed out waiting for the network
  to settle after sending. thread-view-study 436 (mobile) got HTTP 429 from the
  posting rate limit while creating its topic, after the run's earlier posts.
  Both passed when rerun alone ([`logs/related-isolated.log`](logs/related-isolated.log)).

## PHPUnit, generated files and asset releases

- `vendor/bin/phpunit` (Composer refuses to run its scripts as root on this
  machine) passed the full suite: 3911 tests, 40845 assertions, 2 skipped. This
  machine's `.env` sets no application key and names the sendmail driver with
  no From address, so that run set a throwaway `APP_KEY` and
  `MAIL_DRIVER=array` in its environment; `.env` was not changed. Without the
  key, 72 tests that need one failed or stopped with an error (*APP_KEY is
  required…*). With the key alone, one test failed: `AppEmailChangeTest` ›
  *request keeps the old contact and shows pending address* got a 422, because
  the service refuses an email change while mail is not configured. It passes
  with the array mailer. The only PHP file this change touches is the generated
  `src/Support/IconSet.php`. All runs are in
  [`logs/phpunit.log`](logs/phpunit.log).
- `php bin/build-icons.php --check`, `php bin/build-forum-css.php --check` and
  `npm run check:assets` report their outputs current, and `npm run test:assets`
  passes 35 of 35 ([`logs/assets.log`](logs/assets.log)).
- The candidate is `c4b8080e7a2417ca`. Its new files are
  `app-style-COtMTtud.css` and `composer-de925519c0636c77.js`; the rest are
  unchanged. Before this build, `2b88402` recorded the live release
  `2df53fb1a8c81d16` as deployed
  ([evidence](../asset-record-2df53fb1a8c81d16/README.md)), so the build keeps
  the files that live pages reference.
- The Impeccable design detector reported nothing on the changed lines.

## Captures

Chromium emulation of the seeded topic *Share your favourite keyboard
shortcuts*, signed in as Bob, with the plain-text reply. Phones are 393×852,
the size of the report's iPhone, with touch at 2× pixels; desktop is 1280×800.
[`capture.cjs`](capture.cjs) takes them. For *before*, it serves this build's
stylesheet and composer bundle from the live release's copies.
`capture-before.json` and `capture-after.json` hold the measurements, in CSS
pixels.

| Case | Menu | Before: size, content | After: size, content | Captures |
|---|---|---|---|---|
| Phone, dark | Format | 160×288, 542px: scrolls | 377×326, fits | [before](before-phone-dark-format.png) · [after](after-phone-dark-format.png) |
| Phone, dark | Insert | 160×288, 357px: scrolls | 377×293, fits | [before](before-phone-dark-insert.png) · [after](after-phone-dark-insert.png) |
| Phone, light | Format | 160×288, 542px: scrolls | 377×326, fits | [before](before-phone-light-format.png) · [after](after-phone-light-format.png) |
| Phone, keyboard up (516px visible), dark | Format | 377×288, 536px: scrolls | 377×326, fits | [before](before-phone-keyboard-dark-format.png) · [after](after-phone-keyboard-dark-format.png) |
| Phone, keyboard up, dark | Insert | 377×288, 302px: scrolls | 377×293, fits | [before](before-phone-keyboard-dark-insert.png) · [after](after-phone-keyboard-dark-insert.png) |
| Desktop, light | Format | 160×288, 410px: scrolls | 305×242, fits | [before](before-desktop-light-format.png) · [after](after-desktop-light-format.png) |
| Desktop, light | Insert | 160×288, 309px: scrolls | 285×221, fits | [before](before-desktop-light-insert.png) · [after](after-desktop-light-insert.png) |
| Desktop, dark | Insert | | 285×221, fits | [after](after-desktop-dark-insert.png) |
| Phone, large icons, dark | Insert | | 377×293, fits | [after](after-phone-large-icons-dark-insert.png) |
| Phone landscape 844×390, writing view, light | Format | | 384×265, 324px: scrolls | [after](after-landscape-light-format.png) |
| Phone, Bold and Bullet list applied, row pinned, dark | Format | | 377×326, fits | [after](after-phone-pressed-dark-format.png) |

Before, the items were text only, with rows of 44px on phones and 32px on
desktop, and 50px or 70px where a label wrapped; wrapped labels were centred.
After, every item has an icon, is start-aligned and fits on one line, in rows
of 44px on phones and 32px on desktop. Each open menu ends 4px above its
toggle. In landscape, the writing view leaves 263px above the toggle, so
Format, at 324px, scrolls there. The pressed capture applies Bold and Bullet
list and pins the formatting row: Bold, Bullet list and *Show formatting row*
read as on, and Italic does not.

## Not covered

- **Other engines and real devices.** Only Chromium was available. Safari on
  iPhone, where the report came from, other WebKit browsers and Firefox were
  not tested. The keyboard is a test double.
- **The 320×568 dock.** At 320×568, a tap at the centre of the folded reply
  field lands on the action bar, which overlaps it, on both builds, so
  `capture.cjs` has no 320×568 case. The 320×568 cases in the regression specs
  pass. This was not investigated further.

## Files

- [`capture.cjs`](capture.cjs), the `before-*.png` and `after-*.png` captures,
  `capture-before.json` and `capture-after.json`.
- [`suggestion-probe.patch`](suggestion-probe.patch): the event log used on the
  suggestion test.
- `logs/`: the runs above, with terminal colours removed and this machine's
  scratch directory written as `<scratch>`. Their *Error Context* paths point
  to Playwright artifacts that were not kept.
