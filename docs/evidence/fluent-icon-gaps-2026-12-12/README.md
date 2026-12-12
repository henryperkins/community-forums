# Fluent icon gaps: evidence

**Date:** 2026-12-12 (UTC) · **Base:** `main` @ `5ac42a37` · **Decision:**
[ADR 0060](../../adr/0060-fluent-system-icons-and-icon-size.md), Follow-up
(2026-12-12) · **Design:**
[Fluent icon gaps and the icon catalogue](../../superpowers/specs/2026-12-12-fluent-icon-gaps-design.md)
· **Asset candidate:** `c2fc2ad02e7bd483`

Local evidence only: PHP 8.3.6, Node 22.23.5, MariaDB 10.11.14, Playwright
1.61.1 and Chrome for Testing 158.0.8127.107 at 1280 × 800 (desktop) and
390 × 844 (mobile), with one case at 320 × 720. WebKit, Firefox, physical
devices and manual assistive-technology testing are not covered. Production
deployment and verification are separate outcomes.

## Results

| Check | Result |
|---|---|
| `php bin/build-icons.php --check`, `php bin/build-forum-css.php --check`, `php bin/build-icon-catalogue.php --check` | Current |
| `npm run check:assets` | Current |
| `fluent-icon-gaps.spec.ts` | 15 passed. 1 skipped by design: the 320px case runs in the phone project only |
| `members-console.spec.ts` | 14 passed. 2 skipped by design |
| `composer-taxonomy-release-b.spec.ts` | 52 passed |
| `fluent-icons.spec.ts`, `fluent-icons-complete.spec.ts` | 9 passed, 3 failed. The same 3 fail on `main`. With those two cases left out, 16 passed and 2 were skipped by design |
| `tag-first.spec.ts`, `tag-discovery.spec.ts`, `release-4-discovery.spec.ts` | 44 passed, 6 failed. The same 6 fail on `main` |
| `create-menu-subheader.spec.ts`, `create-menu-regressions.spec.ts` | 29 passed, 7 failed, 8 skipped. The same 7 fail on `main` |
| `vendor/bin/phpunit`, full suite | 4,010 tests and 42,492 assertions passed. 1 skipped by design: the Thread Intelligence 0077 rehearsal runs only on its own database |

Each browser run followed `tests/browser/prepare.sh` on a private database.
The failures shared with `main` are listed under Limits. The full suite ran
once, on `f38c920`. The only change after it was a sentence in the icon
catalogue, and the catalogue's and the icon set's unit tests were run again.

## What the spec measures

`fluent-icon-gaps.spec.ts` checks each changed control at standard and larger
icons, and reads each icon's ink against its background in the light and dark
registers. Every icon is filled, unstroked, `aria-hidden` and at least 3:1
against its background.

- **Single New topic trigger.** With Messages off the trigger is one link named
  New topic. It draws Comment Add at 16px from 16px artwork, or 20px from 20px.
  With Messages on, the New menu still draws Add.
- **Search state marks.** The initial and the empty state draw Search at 30px
  from 28px artwork at either icon size.
- **Reactions.** All nine marks in the picker are 18px from 20px artwork.
  Seconded draws its own Checkmark, not the 16px `check`.
- **Remove chips.** The search page's chip and the composer's chip are named
  Remove and the tag, hold no typed cross, and draw Dismiss at the chip's 11px
  mark size.
- **Related tag.** The link is named Add, the tag and its topic count. Add sits
  within 1px of the name's line at both icon sizes, 4px before the name, and
  the link keeps its 44px height.
- **Members console disclosures.** More filters and Suspend or ban draw Add
  while closed and Subtract while open, at the end of the row, by keyboard and
  with JavaScript off. Their accessible names are unchanged.
- **A long name at 320px.** With an 80-character tag name the page does not
  overflow, Dismiss stays 11px inside each chip, and Add leads the first line
  of the related tag.

## Found in the browser

The design left the values that depend on how the result looks to be settled
here. Three things changed after looking.

1. **Related tag.** Drawn inline, the icon left a space before the name that
   the link's underline ran under, sat 1.5px above the name's line with larger
   icons, and at 320px took a line to itself above an 80-character name. On
   `main` the typed `+` stayed on the name's first line. The icon now floats at
   the start of the link and is centred on the first line:
   `float: inline-start`, `margin-inline-end: var(--space-1)` and
   `margin-block-start: calc((1lh - var(--icon-size)) / 2)`. The three-line
   name at 320px is 60.9px tall, as on `main`.
2. **Search remove chip.** Beside the 80-character name at 320px, Dismiss was
   squeezed to 4.8px wide. `.search-form .chip-row a > .icon` takes
   `flex: none`.
3. **Composer remove chip.** Beside the same name, Dismiss collapsed to
   nothing. The name also ran past the chip's edge, which it does on `main`:
   591px of text in a 246px chip, and no × in the capture. The chip takes
   `overflow-wrap: anywhere`, like the quick-pick beside it, and its icon
   `flex: none`. The name now wraps inside the chip.

One thing was left alone. A mark inside a chip is 11px (`.chip svg`), so
Dismiss in a chip is drawn smaller than the 16px or 20px artwork it comes from,
as the other chip marks are. Fluent has 12px Dismiss artwork.

## Screenshots

Named `{desktop,mobile}-<control>-<icon size>-<register>.png`.

- Single trigger: `new-topic-trigger-{standard-light,standard-dark,large-light}`.
- Search states: `search-initial-standard-light`,
  `search-empty-standard-{light,dark}`.
- Reaction picker: `reactions-standard-{light,dark}`.
- Remove chips: `search-chips-…` and `composer-chips-…`, in
  `{standard-light,standard-dark,large-light}`.
- Related tags: `related-tags-{standard-light,standard-dark,large-light}`.
- Disclosures: `more-filters-…` and `suspend-or-ban-…`, as
  `closed-standard-light`, `open-{standard-light,standard-dark,large-light}`
  and `open-no-js`.
- The long name at 320px: `mobile-long-name-320-{search-chip,composer-chip,related-tag}`.

## Limits

- **Failures shared with `main`.** Each was run on `main` @ `5ac42a37` in the
  same environment and fails there on the same assertion. None was
  investigated further.
  - `fluent-icons.spec.ts`, "icons stay filled inside containers that once
    stroked an svg", desktop and mobile: it expects two icons in
    `.accepted-flag` and finds one.
  - `fluent-icons-complete.spec.ts`, "the composer draws Fluent formatting
    icons at the member's icon size", desktop: the forum bar covers the emoji
    dialog's close button, so the click never lands.
  - `tag-discovery.spec.ts`, two cases in each project: the compose page has no
    link named Cancel.
  - `tag-first.spec.ts`, "server draft explicitly clearing tags overrides board
    URL prefill", desktop and mobile: the new-topic composer's body is not
    found.
  - `create-menu-subheader.spec.ts`, the 861px member matrix and its
    no-JavaScript twin: `/` measures 866px in an 861px viewport.
    `create-menu-regressions.spec.ts`, the long breadcrumb case, measures its
    topic page the same.
  - `create-menu-regressions.spec.ts`, four Messages dialog cases: recipient
    suggestions do not appear, and focus does not land on the close button.
- **Serial files.** Both Fluent specs run in serial mode, so a failure skips
  the cases after it. Those cases were run again with the two failing ones
  left out.
- **Database names.** `theming-remediation-fixture.php` accepts
  `retroboards_e2e` or a name containing `browser`. The first run of
  `composer-taxonomy-release-b.spec.ts` on `retroboards_e2e_icons` stopped
  there; the recorded run used `retroboards_e2e_browser_icons`.
- **One browser.** Chrome for Testing 158 only, a newer build than the
  Chromium 149 the earlier Fluent evidence used.
