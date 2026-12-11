# Composer Format and Insert menus

**Date:** 2026-12-10 (UTC) · **Base:** `2b88402`, which records the live
release `2df53fb1a8c81d16` (built by `4e285b0`) as deployed · **Change:**
`2241982`, `62594b2` and `69fbfce` (`claude/magical-meitner-o1k5yx`), then
[merged with `main`](#merged-with-main) (`bad8360`) through `75fb849`, which
records its live release `2cdc48d7dc9cdcec` as deployed, and on 2026-12-11
[with Release A](#merged-with-release-a) (`5d9264c`) through `647bef8`, which
records `0237ae448f49b359` · Chrome for Testing 158.0.8127.88 driven by
Playwright 1.61.1 · Node 22.23.5 · PHP 8.3.6 · MariaDB 10.11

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

## Merged with main

While this branch was open, `1491050` (*Refine responsive discussion
composer*, merged to `main` as `bad8360`) rebuilt the writing views. Its build,
`2cdc48d7dc9cdcec`, is live. `75fb849`, on top of `bad8360`, records that
release as deployed, so the rebuild below keeps its files
([record](../asset-record-2cdc48d7dc9cdcec/README.md)). It differs from
`bad8360` only in that record, and the runs below call it *main*. Merging
`75fb849` conflicted in only three places: `config/assets.json`, one rich
editor bundle, and the list of scripts in `resources/icons/icons.json`. Three
other parts of main's change meet these menus:

- **Unlayered menu rules.** `resources/forum/writing.css` styles the menus
  inside a writing form. It gives each item a row at least 2.5rem (40px) high
  with 12px side padding, a hairline between neighbouring items and a `font`
  reset to the form's. At 360px and narrower it makes Discard a block. The file
  is built into `public/assets/forum-theme.css` outside any cascade layer, so
  its rules beat this change's layered rules in `app.css`, whatever their
  specificity.
- **Source and Discard in the Format menu.** `wireWritingLayout()` in
  `composer.js` moves each control between its desktop and phone places. At
  360px and narrower it moves **Source** and **Discard** into the Format menu,
  and in a phone's post edit it moves **Source** there.
- **Tools near the top.** On the desktop New topic page and in a phone's
  expanded reply, the Format and Insert buttons sit near the top of the screen.

Merged unchanged, the two clashed. Desktop rows grew to 40px. Hairlines crossed
both columns of Format's grid. At 320px, *Numbered list* wrapped inside the
12px padding. `place()` capped each menu at the room above its button, which is
small where the tools sit near the top. On the desktop New topic page the menus
scrolled, with *Show formatting row* out of view. In the phone's writing view,
Format shrank to 167px. These were seen while merging, and no captures were
kept. The table below compares main with the merged build.

### Reconciliation

- **`resources/forum/writing.css`.** Main's row height, side padding and
  hairlines no longer apply to menu items, so the menus keep this change's icon
  rows. Items still take the form's type size, even in a post's edit form, but
  `font` is no longer reset. That reset would have removed the semibold of a
  format applied at the caret. When Source and Discard move into the Format
  menu, each takes a full row after *Show formatting row*. Its label sits on the
  same edge as the other labels, in the rows' type, colour and hover, and the
  row is 44px high at 860px and narrower. These rules replace main's 360px rule
  for Discard.
- **`resources/forum/application/shell-and-features.css`.** A menu marked
  `data-opens-below` opens 4px under its button. On phones it is fixed there
  from `--composer-tool-panel-top`, in the compact reply too. At 360px and
  narrower, Format's grid items keep 4px of end padding, so *Numbered list*
  fits at 320px.
- **`place()` in `public/assets/composer.js`.** A menu that does not fit above
  its button opens below when there is more room there. Its height is then
  capped by the room on the side it opens.

### Tests

- `composer-shell.spec.ts` › *writing view Format and Insert menus open below
  their toggle and fit* (new, desktop and mobile). On the desktop New topic page
  and in a phone's expanded reply, each menu opens below its button, ends on
  screen and does not scroll.
- `composer-phase3-journeys.spec.ts` › *a 320px reply keeps both paragraphs,
  its attributed quote and the tools above the keyboard* (main's test). After
  main's check that Source and Discard are in the Format menu, it now also
  checks that both span the menu and start their labels on the format labels'
  edge.
- *phone Format and Insert menus list icon rows that fit above the keyboard*
  now checks where each icon and label sit (`fromStart`) instead of reading
  `text-align`.

Main's 320px journey fails in this container on both builds at its first
check. The editor measures 127.9px and the test asks for at least 140px
([`logs/merge-mobile.log`](logs/merge-mobile.log),
[`logs/triage-main-3-mobile.log`](logs/triage-main-3-mobile.log)). Main's
evidence records 148px and 147px on the machine where it was made
([design QA](../composer-writing-views/design-qa.md)). Here the posting
identity, *Bob Brooks*, takes two lines in this container's fonts. The test
therefore stops before it reaches the Format menu. To reach the new check, a
scratch copy takes out the two checks that need the 140px editor
([`journey-320-scratch.patch`](journey-320-scratch.patch)).

| Test | main `75fb849` | Merged | Logs |
|---|---|---|---|
| writing view menus open below (desktop) | failed: Format scrolls | passed | [main](logs/menu-assertions-main.log) · [merged](logs/menu-assertions-merge.log) |
| writing view menus open below (mobile) | failed: Format opens above and scrolls | passed | same |
| phone menus list icon rows (mobile) | failed: Format scrolls | passed | same |
| 320px journey, scratch copy (mobile) | failed: main's menu items have no label element | passed | [main](logs/journey-320-main.log) · [merged](logs/journey-320-merge.log) |
| 320px journey, scratch copy, merged build with main's theme stylesheet | | failed: Source and Discard neither span the menu nor sit on the labels' edge | [log](logs/journey-320-main-menu-css.log) |

The last row serves main's `forum-theme` stylesheet in place of the merged one.
That stylesheet is the merged build without its `writing.css` changes, since
main changed nothing else under `resources/forum/`. For the copies of the shell
tests, main's checkout ran the merged `composer-shell.spec.ts` unchanged.

### Browser runs on the merged candidate

Each run used one worker in Chromium on a database reseeded first.

| Specs | Project | Result | Log |
|---|---|---|---|
| the menu tests and the 320px journey | desktop, mobile | 9 passed, 1 failed (the 320px journey), 8 skipped | [`logs/merge-focused.log`](logs/merge-focused.log) |
| community-inbox-theme, composer-expansion, composer-phase3-journeys, composer-phase3-tools, composer-shell, composer-toolbar-hardening, fluent-icons-complete, mobile-board-topic, thread-view-study | desktop | 110 passed, 13 failed, 48 skipped, 4 did not run | [`logs/merge-desktop.log`](logs/merge-desktop.log) |
| wysiwyg-composer, gate-a | desktop | 54 passed, 5 failed, 3 skipped | [`logs/merge-desktop-rich-and-gate-a.log`](logs/merge-desktop-rich-and-gate-a.log) |
| all eleven | mobile | 164 passed, 21 failed, 52 skipped | [`logs/merge-mobile.log`](logs/merge-mobile.log) |

A first attempt at these runs lost its PHP server partway through, to a
background time limit on this machine, and was discarded.

Each failure was then run alone on main's checkout and on the merged build,
after reseeding. None of them comes from this branch:

- **Main fails them too, with the same error and measurements**
  ([`logs/triage-main-1.log`](logs/triage-main-1.log),
  [`logs/triage-main-2.log`](logs/triage-main-2.log) and
  [`logs/triage-merge-2.log`](logs/triage-merge-2.log),
  [`logs/triage-main-3-desktop.log`](logs/triage-main-3-desktop.log) and
  [`logs/triage-merge-3-desktop.log`](logs/triage-merge-3-desktop.log),
  [`logs/triage-main-3-mobile.log`](logs/triage-main-3-mobile.log) and
  [`logs/triage-merge-3-mobile.log`](logs/triage-merge-3-mobile.log)):
  - **Desktop:** composer-expansion 358, 581 (plain text and rich) and 628;
    fluent-icons-complete 151, where the top bar covers the emoji picker's
    close button; mobile-board-topic 120 (enhanced and native), 171 and 191;
    thread-view-study 589; wysiwyg-composer 150; gate-a 569, 697, 1076 and
    1106. fluent-icons-complete runs in order, so its last four tests did not
    run after 151. They pass alone on the merged build.
  - **Mobile:** community-inbox-theme 324, 443, 509 and 525;
    composer-expansion 358 and 628; composer-phase3-journeys 84;
    composer-shell 457 and 816 (reply dock, plain text); wysiwyg-composer 150;
    gate-a 569, 1076 and 1106.
- **They pass alone on both builds.** They depend on what the earlier tests
  left behind:
  - mobile-board-topic 67 at 320 and 360 (desktop) and at 360 (mobile), as
    recorded above.
  - On mobile, wysiwyg-composer 1032 and 1065 and gate-a 697, 888 and 982 got
    HTTP 429 from the posting rate limit (30 posts in ten minutes) after the
    run's earlier posts. gate-a 349 and 384 could not find the seeded topic
    on the first page of #General, where the run's new topics had pushed it
    down.
  - composer-toolbar-hardening 62 (desktop) failed once: after Ctrl+B in the
    rich editor, Bold stayed on. It passed alone on both builds. It passed
    on both builds when the specs before it in that run were replayed in the
    same order
    ([`logs/order-replay-main.log`](logs/order-replay-main.log),
    [`logs/order-replay-merge.log`](logs/order-replay-merge.log)). It passed
    20 times out of 20 on each build
    ([`logs/toolbar-marks-20-main.log`](logs/toolbar-marks-20-main.log),
    [`logs/toolbar-marks-20-merge.log`](logs/toolbar-marks-20-merge.log)). The
    step that failed runs main's rich editor, which this branch does not change.

### PHPUnit, generated files and asset release

- `vendor/bin/phpunit` passed the full suite on the merged candidate: 3912
  tests, 40846 assertions, 2 skipped. It ran with the same throwaway `APP_KEY`
  and `MAIL_DRIVER=array` as before, and `.env` was not changed
  ([`logs/merge-phpunit.log`](logs/merge-phpunit.log)).
- The icon, Forum CSS and asset checks report their outputs current, and
  `npm run test:assets` passes 35 of 35
  ([`logs/merge-assets.log`](logs/merge-assets.log)).
- The candidate is `0a4445a619404527`. Its new files are
  `app-style-AVRvBt6S.css`, `composer-518b1db86755543d.js` and
  `forum-theme-style-CMgkDUvw.css`. The earlier candidate's
  `app-style-COtMTtud.css` and `composer-de925519c0636c77.js` were never
  deployed, so they are removed. The manifest keeps the files of the live
  release `2cdc48d7dc9cdcec` and of `2df53fb1a8c81d16` and `852f2ea177adf252`
  before it ([record](../asset-record-2cdc48d7dc9cdcec/README.md)).

### Captures

[`capture-merge.cjs`](capture-merge.cjs) takes these on the seeded topic, signed
in as Bob, with the plain-text editor unless the case says rich text. Phones
are 393×852 with touch at 2× pixels; the small phone is 320×568; desktop is
1280×800. For *main*, it serves the live release's copies of the stylesheets and
composer bundle. `capture-merge-main.json` and `capture-merge-merged.json` hold
the measurements, in CSS pixels.

| Case | Menu | main, live `2cdc48d7dc9cdcec`: size, content | Merged: size, content | Captures |
|---|---|---|---|---|
| Phone reply, keyboard up, dark | Format | 377×288, 488px: scrolls | 377×326, fits | [main](merge-main-phone-keyboard-dark-format.png) · [merged](merge-merged-phone-keyboard-dark-format.png) |
| Phone reply, keyboard up, dark | Insert | 377×280, fits | 377×293, fits | [main](merge-main-phone-keyboard-dark-insert.png) · [merged](merge-merged-phone-keyboard-dark-insert.png) |
| Phone expanded reply, dark | Format | 208×288 above its button, top 131px off screen; scrolls | 377×326 below its button, fits | [main](merge-main-phone-writing-view-dark-format.png) · [merged](merge-merged-phone-writing-view-dark-format.png) |
| Phone New topic, dark | Format | 208×288, 488px: scrolls | 377×326, fits | [main](merge-main-phone-new-topic-dark-format.png) · [merged](merge-merged-phone-new-topic-dark-format.png) |
| Desktop reply, light | Format | 208×288, 488px: scrolls | 305×242, fits | [main](merge-main-desktop-reply-light-format.png) · [merged](merge-merged-desktop-reply-light-format.png) |
| Desktop New topic, light | Format | 208×288 below, 488px: scrolls | 305×242 below, fits | [main](merge-main-desktop-new-topic-light-format.png) · [merged](merge-merged-desktop-new-topic-light-format.png) |
| Desktop New topic, light | Insert | 208×288 below, 300px: scrolls | 285×221 below, fits | [main](merge-main-desktop-new-topic-light-insert.png) · [merged](merge-merged-desktop-new-topic-light-insert.png) |
| Phone reply, Bold and Bullet list applied, dark | Format | 208×288, 488px: scrolls; Italic also on | 377×326, fits; Italic off | [main](merge-main-phone-pressed-dark-format.png) · [merged](merge-merged-phone-pressed-dark-format.png) |
| 320×568 reply, rich text, draft saved, dark | Format | 208×256, 576px: scrolls | 304×295, 412px: scrolls | [main](merge-main-small-rich-dark-format.png) · [merged](merge-merged-small-rich-dark-format.png) |
| Phone post edit, rich text, dark | Format | 208×288, 532px: scrolls | 377×370, fits | [main](merge-main-phone-edit-rich-dark-format.png) · [merged](merge-merged-phone-edit-rich-dark-format.png) |

On main, items are text only, in 40px rows with a hairline between them. In
the desktop Insert menu, *Reference a board, topic or tag* wraps to a 61px
row. Source in the Format menu is set at 14px medium, with its label 5px off
the other labels' edge. Discard is an 82px link at the end of its row. Merged,
every item has its icon and a one-line label, in 44px rows on phones and 32px
rows on desktop. Source and Discard are full rows in the rows' 16px type, with
labels on the same edge as Bold's. At 320×568, Format still scrolls: its 14
rows need 412px, and the room above its button is 295px, more than the room
below. That capture predates the row window below.

## Follow-up

A task line is not a bullet. In the plain-text editor, `- [ ] `, `- [x] ` and
`- [X] ` mark **Task list** only; a plain `- ` marks **Bullet list** only. An
indented marker stays inactive. The rich editor uses the same split: the list
item at the caret, not an outer task that contains a nested bullet.

Eight 44px rows cannot fit the 295px above the toggle at 320×568 without
covering the button or shrinking the touch target. The menu can scroll. When it
opens or repositions, `place()` aligns its lower edge between rows. Row edges
are relative to the visible scroll window, so this also works if the member
has already scrolled. The phone fit test still expects no scroll at 390×844.

The keyboard double can now set `visualViewport.offsetTop`. The menu stays on
its toggle inside that viewport, one `--space-1` above the button. Fixed
positioning remains layout-viewport relative, which is the model `place()` and
the writing stage already use. Real iPhone Safari is still untested.

On `0065715`, the 320px regression scrolled Format by 63px and resized the
viewport from 568px to 522px high. The menu stayed anchored but clipped the
**Code block** and **Spoiler** row. On asset release `40e5ed76d33776d1`, the
same test kept the scroll position and aligned the lower edge; scrolling to
the end exposed **Show formatting row** in full.
[Capture after resize](format-scrolled-resized-320.png).

Focused Chromium verification on that asset release: 27 passed, 15 skipped
by project, across 1280px desktop, 390px phone, the 320px resize and phone
landscape. The run covered both menus, keyboard navigation and dismissal,
task and bullet state, marks and switching between source and rich editing,
and the phone suggestion lifecycle. The composer bundle to verify live is
`composer-41f658f1be662b56.js`; the CSS filenames and SHA-256 digests are
in [`config/assets.json`](../../../config/assets.json).

## Merged with Release A

`main` then merged Release A (*subject discovery and catch-up parity*,
`5d9264c`). Its build, `0237ae448f49b359`, was live at forum.candidary.online by
00:00:18Z on 2026-12-11; at 23:57:20Z the site still served
`2cdc48d7dc9cdcec`. `647bef8`, on top of `5d9264c`, records that release as
deployed, so the rebuild below keeps its files
([record](../asset-record-0237ae448f49b359/README.md)). It retires
`852f2ea177adf252`, the oldest of the three kept releases. `a7d12c9` merges
`647bef8` into this branch, and the runs below call `647bef8` *main*.

- **Conflicts.** Main (`cd322f2`) and this branch (`75fb849`) had each recorded
  `2cdc48d7dc9cdcec`, so the six files of that record conflicted. Main's copy
  is kept. `config/assets.json` was rebuilt.
- **CHANGELOG.** Main dated the section that held this branch's entry
  (*Release 4*) and opened an Unreleased section for Release A. The entry had
  merged into the dated section without a conflict. It moves to the Unreleased
  one.
- **`.impeccable/design-full.md`.** The menu notes still said that tool panels
  open upward. They now say that a panel that does not fit above its toggle,
  with more room below, opens 4px below it, as `place()` has done since the
  [merge with main](#merged-with-main).

Release A changes none of the menu code. In the composer it only keeps the
reading origin through a reply (`templates/partials/composer.php`). Its other
changes are to discussion rows, the header and `j`/`k` in the discussion list.

### Browser runs

Each run used one worker in Chromium on a database reseeded first.

| Specs | Result | Log |
|---|---|---|
| the two menu tests in `composer-shell.spec.ts`, desktop and mobile | 3 passed, 1 skipped (the keyboard test runs on phones only) | [`logs/release-a-menus.log`](logs/release-a-menus.log) |
| composer-shell, composer-toolbar-hardening, fluent-icons-complete, subject-discovery-release-a and header-phone-rows, desktop and mobile | 124 passed, 12 failed, 45 skipped, 47 did not run | [`logs/release-a-broad.log`](logs/release-a-broad.log) |

Each of the 12 failures was then run alone on main's checkout and on the
merged build ([main, desktop](logs/release-a-triage-main-desktop.log),
[merged, desktop](logs/release-a-triage-merge-desktop.log),
[main, mobile](logs/release-a-triage-main-mobile.log),
[merged, mobile](logs/release-a-triage-merge-mobile.log)). All 12 fail on both
builds, with the same errors and measurements:

- **The header.** header-phone-rows 195, 232 and 363 (desktop) and 110, 151 and
  232 (mobile); subject-discovery-release-a 193 (desktop: at 480px a member's
  routes take two rows) and 273 (mobile: at 861px the bar overflows by 6px). At
  390px the phone bar measures 163px, where header-phone-rows 110 expects 108.
  This branch does not change the header.
- **fluent-icons-complete 151 (desktop).** The top bar covers the emoji
  picker's close button, as after the first merge.
- **composer-shell 457 and 816 (mobile).** As after the first merge, a
  textarea that should grow with its text does not. In 457 it stays at 312px.
  In the reply dock (816) it measures 206px after 40 lines, against 228px
  before them.
- **composer-toolbar-hardening 62 (desktop).** After Ctrl+B in the rich editor,
  Bold stayed on. Run alone ten times more, it passed 10 of 10 on each build
  ([main](logs/release-a-toolbar-marks-10-main.log),
  [merged](logs/release-a-toolbar-marks-10-merge.log)). After the first merge it
  had failed once in a full run and passed 20 of 20. The step that fails runs
  main's rich editor, which this branch does not change.

subject-discovery-release-a and fluent-icons-complete run in order, so a failure
stops the tests after it: those are the 47 that did not run. A copy of the
discovery spec without serial mode
([`release-a-serial-scratch.patch`](release-a-serial-scratch.patch)) ran on both
builds, and the four fluent-icons-complete tests the broad run did not reach ran
on the merged build. These runs use `retroboards_e2e_browser_*` databases,
because the spec's contrast test resets a theming fixture that refuses the
`retroboards_e2e_merge` and `retroboards_e2e_main` names used above. A first
attempt on those names failed the contrast and `j`/`k` tests on both builds and
was discarded.

| Run | main | Merged | Logs |
|---|---|---|---|
| discovery spec without serial mode | 70 passed, 4 failed | 70 passed, 4 failed | [main](logs/release-a-discovery-main.log) · [merged](logs/release-a-discovery-merge.log) |
| fluent-icons-complete 222, 241, 298 and 353 | | 7 passed, 1 skipped (241 runs on desktop only) | [merged](logs/release-a-discovery-merge.log) |

Both builds fail the same four, with the same measurements. These are the member
header at 480px with JavaScript on and off, and at 861px in each project.

### PHPUnit and generated files

- `vendor/bin/phpunit` passed the full suite on the merged candidate: 3938
  tests, 41094 assertions, 2 skipped. It ran with the same throwaway `APP_KEY`
  and `MAIL_DRIVER=array`, and `.env` was not changed
  ([`logs/release-a-phpunit.log`](logs/release-a-phpunit.log)).
- The icon, Forum CSS and asset checks report their outputs current, and
  `npm run test:assets` passes 35 of 35
  ([`logs/release-a-assets.log`](logs/release-a-assets.log)).
- The candidate is `ea000c4217a8b217`. Its new files are
  `app-style-BwNaC2Jl.css` and `forum-theme-style-BRSWHPwh.css`, and it keeps
  `composer-518b1db86755543d.js` from the first merge. The first merge's
  `app-style-AVRvBt6S.css` and `forum-theme-style-CMgkDUvw.css` were never
  deployed, so they are removed. The manifest keeps the files of
  `0237ae448f49b359`, `2cdc48d7dc9cdcec` and `2df53fb1a8c81d16`.

### Captures

`capture-merge.cjs` took the same ten cases on the merged build
(`merge-release-a-*.png`, with the measurements in
`capture-merge-release-a.json`). Every size and position is the same as in the
merged column of the table above. With the keyboard up, the phone reply still
covers the top bar, so Release A's header does not reach the menus.

## Not covered

- **Other engines and real devices.** Only Chromium was available. Safari on
  iPhone, where the report came from, other WebKit browsers and Firefox were
  not tested. The keyboard double can set `visualViewport.offsetTop`, but it
  is still not a device.
- **The 320×568 dock.** At 320×568, a tap at the centre of the folded reply
  field lands on the action bar, which overlaps it, on both builds, so
  `capture.cjs` has no 320×568 case. The 320×568 cases in the regression specs
  pass. This was not investigated further.
- **A phone replay on main.** The phone failures of the merged candidate that
  passed alone were not replayed in the full run's order on main's checkout.
  Five of them show the posting rate limit's HTTP 429 page.
- **The other composer specs after Release A.** community-inbox-theme,
  composer-expansion, composer-phase3-journeys, composer-phase3-tools,
  mobile-board-topic, thread-view-study, wysiwyg-composer and gate-a ran after
  the first merge but not after Release A, which changes none of the menu code.

## Files

- [`capture.cjs`](capture.cjs), the `before-*.png` and `after-*.png` captures,
  `capture-before.json` and `capture-after.json`.
- [`suggestion-probe.patch`](suggestion-probe.patch): the event log used on the
  suggestion test.
- [`capture-merge.cjs`](capture-merge.cjs), the `merge-main-*.png` and
  `merge-merged-*.png` captures, `capture-merge-main.json` and
  `capture-merge-merged.json`.
- [`journey-320-scratch.patch`](journey-320-scratch.patch): the scratch copy of
  the 320px journey.
- The `merge-release-a-*.png` captures and `capture-merge-release-a.json`,
  taken by `capture-merge.cjs` with `PHASE=release-a`.
- [`release-a-serial-scratch.patch`](release-a-serial-scratch.patch): the copy
  of the discovery spec without serial mode.
- `logs/`: the runs above, with terminal colours removed and this machine's
  scratch directory written as `<scratch>`. Their *Error Context* paths point
  to Playwright artifacts that were not kept.
