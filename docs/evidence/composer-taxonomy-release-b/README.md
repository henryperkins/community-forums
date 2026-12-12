# Composer taxonomy Release B: browser and release evidence

**Date:** 2026-12-11 (UTC) · **Original base:** `5d9264c7` · **Original candidate:** `c6b91b57` plus the documentation commit · **Original assets:** `a398a1d22963e72b` · **Maintenance assets:** `b9f79c1f38936211`

Windows 11, PHP 8.3.37, MariaDB 10.11.19, Node 24.15.0, Playwright 1.61.1 with Chromium and focused WebKit. Browser sequences used private databases reset with `tests/browser/prepare.sh`; the fixture's setup/cleanup isolated focused reruns. [ADR 0070](../../adr/0070-composer-taxonomy-and-tag-governance.md) · [Plan](../../superpowers/plans/2026-12-10-composer-taxonomy-release-b.md)

Browser evidence is one Chromium run of the focused spec. The two-engine baseline matrix in the original plan and spec is **not** a release hold. The owner rejected it on 2026-12-11: it is slow, and it does not catch defects this spec misses. [ADR 0051](../../adr/0051-simpler-release-contract.md) already treats a broad browser matrix as optional regression coverage.

## Original results before the menu merge

[`composer-taxonomy-release-b.spec.ts`](../../../tests/browser/composer-taxonomy-release-b.spec.ts) passed 38 of 38 in Chromium, in both Playwright projects (desktop, and mobile with touch emulation). It ran on the candidate tree before the documentation commit, after the board-hint CSS relocation, and took 74 seconds.

| Check | Result |
| --- | --- |
| Board hint, visibility and posting floor | pass |
| Primary quick-picks, pressed state and chips | pass |
| Live five-tag count and no-match line | pass |
| More tags without JavaScript | pass |
| Topic details at 1440, 390 and 320, JS on and off | pass |
| Topic Tools six-tag 422, boxes kept, section open, 390 and 1280, JS on and off | pass |
| Keyboard selection, axe and focus | pass |
| Contrast in four appearances | pass |
| Forced colours, pressed border and dots (Chromium) | pass |

The `tag-first` board-topic test passed on the desktop project in the Chromium candidate run, as Task 6 intended. The two `tag-first` failures that remain there are the known baseline ones: "server draft explicitly clears tags overrides board URL prefill" on desktop and mobile. They fail identically on the base.

## Captures

Captures are in [`chromium/`](chromium). Desktop and mobile projects use the same base names with a project suffix.

| Task | Capture |
| --- | --- |
| Board hint under the select | [`board-hint-desktop.png`](chromium/board-hint-desktop.png) · [`board-hint-mobile.png`](chromium/board-hint-mobile.png) |
| Native tag list, 320 and 390, Large text and dark | [`tags-native-320-desktop.png`](chromium/tags-native-320-desktop.png) · [`tags-native-390-desktop.png`](chromium/tags-native-390-desktop.png) |
| Topic details closed at 1440 | [`details-closed-1440-desktop.png`](chromium/details-closed-1440-desktop.png) |
| Picker in dark with Large text | [`picker-dark-large-desktop.png`](chromium/picker-dark-large-desktop.png) |
| Topic Tools 422, 390 and 1280, JS on and off | [`topic-tools-422-390-nojs-desktop.png`](chromium/topic-tools-422-390-nojs-desktop.png) · [`topic-tools-422-390-js-desktop.png`](chromium/topic-tools-422-390-js-desktop.png) · [`topic-tools-422-1280-nojs-desktop.png`](chromium/topic-tools-422-1280-nojs-desktop.png) · [`topic-tools-422-1280-js-desktop.png`](chromium/topic-tools-422-1280-js-desktop.png) |

## Contrast

[`contrast-chromium.json`](contrast-chromium.json) holds all 136 pairs. The spec measured each cue in light, explicit dark, system dark, and an active package with operator branding, against the nearest opaque background and compositing translucent fills. All 136 pairs have a numeric ratio and meet their minimum; none is excluded for image backing. The lowest ratios:

| Element | Minimum | Light | Explicit dark | System dark | Package and branding |
| --- | --- | --- | --- | --- | --- |
| Board hint | 4.5 | 7.58 | 9.89 | 9.89 | 11.66 |
| Quick-pick | 4.5 | 14.10 | 14.03 | 14.03 | 14.67 |
| Pressed quick-pick | 4.5 | 6.84 | 8.42 | 8.42 | 6.84 |
| Primary dot | 3 | 6.84 | 8.42 | 8.42 | 6.84 |
| Chip | 4.5 | 6.84 | 8.42 | 8.42 | 6.84 |
| Count line | 4.5 | 7.58 | 9.89 | 9.89 | 11.66 |
| No-match line | 4.5 | 7.58 | 9.89 | 9.89 | 11.66 |
| More tags | 4.5 | 12.95 | 11.86 | 11.86 | 14.67 |
| Topic Tools error | 4.5 | 6.57 | 7.56 | 7.56 | 6.57 |

The package appearance paints a one-pixel red texture under the page. The spec loads and samples that actual pixel when an image contributes to a pair; an unreadable or non-uniform texture produces a null ratio and fails. For an incomplete package, `BrandPalette` supplies paired fallbacks scoped to `.writing-form`, and only for omitted aliases; complete palettes keep their explicit values. The composer and its wide Topic details use opaque surfaces, so the final 34 package pairs resolve before the page texture and have `onImage: false`. Unpressed Primary dots inherit their quick-pick's paired text colour; pressed dots retain their tone ink/fill pair.

With `forcedColors: 'active'` in Chromium, a pressed quick-pick keeps a border of at least 1 px and every Primary dot stays visible.

## Still to check on devices

- iOS Safari and Android Chrome with their software keyboards over the picker and the phone `#Board ▾` disclosure.
- NVDA with a desktop browser and VoiceOver on iOS reading the count line, the no-match line and the pressed quick-picks.

The phone prefill disclosure and custom-theme contrast follow-ups are closed in the maintenance qualification below. Browser emulation does not substitute for the physical keyboards or screen readers above.

## Maintenance qualification on `composer/mobile-followup`

The maintenance patch keeps the posting and draft formats unchanged. The textarea failures were stale expectations, not sizing defects: the dedicated writer already starts at its `clamp()` floor, so the test now crosses that floor with 24 lines and checks the maximum-height ceiling. The compact reply dock intentionally uses `field-sizing: fixed`; long text scrolls, the writer cannot collapse when the status line appears, and Send remains above the emulated keyboard.

Tag guidance and validation errors are associated with the native fieldset, enhanced combobox and Topic Tools correction controls. The composer 422 error is a focusable alert and receives focus after the responsive disclosure opens. A phone prefill opens Topic details only when the selected board can use it, while retaining the marker needed by draft reconciliation. Focused WebKit evidence also exposed a second-press toolbar bug: WebKit moved focus to `<main>`, the outside-focus handler closed the panel, and the following click reopened it. An open toggle now suppresses that native `mousedown` focus move, with a Chromium regression reproducing the same event order. Closing after keyboard entry into the menu restores focus to its toggle rather than stranding it on a hidden item.

| Check | Result |
| --- | --- |
| `composer-taxonomy-release-b.spec.ts`, Chromium desktop + mobile | **52 passed** on asset build `b9f79c1f38936211` |
| `composer-shell.spec.ts`, Chromium desktop + mobile | **75 passed, 37 skipped, 0 failed**; 36 skips are pre-existing project-specific cases and one is the mobile skip for the desktop WebKit-order simulation |
| Focused Release B picker/draft/422/320/390 px slice, WebKit mobile | **8 passed** |
| Existing tag-first draft/selection slice, Chromium desktop + mobile | **6 passed, 2 known stale baseline failures**; both stop before their draft assertion because they seek a composer form on `/c/general?tag=…`, which no longer contains one |
| Fixture preservation probe | **pass**: repeated setup preserved the original default-board value and timestamp; cleanup retired fixture rows but left an unrelated `Bench ` topic, its posts and its board unchanged |
| Focused branding/package, Forum and default-board PHP tests | **119 tests, 3,203 assertions passed** |
| Full PHP release gate, Linux | **3,973 tests, 41,542 assertions, zero failures or warnings; two documented environment skips**; [remediation and complete logs](test-remediation.md) |
| Forum/asset generation and Worker retention | `composer check:forum` and `npm run check:assets` current; `npm run test:assets` **35/35 passed** |

The initial 23-failure Windows run was remediated as a release gate. Twenty failures reproduced on parent `caa9b2f0`; the three new failures were exact-markup expectations after accessibility attributes were added. The remediation separates real packaging portability, test-environment isolation, CRLF/path handling and POSIX-only host requirements. Five Windows-only POSIX skips all execute in the focused Linux slice and the full Linux gate. The complete initial, parent, focused and final logs are preserved in the [test-remediation record](test-remediation.md).

The cleanup transaction restores a setting snapshot only after all database work succeeds, and the state file is removed only after that transaction commits. Browser evidence was captured at the affected desktop/mobile viewports; the additional WebKit slice is targeted regression coverage, not a restored two-engine release matrix.

**Full PHP suite timeout:** always invoke it as `COMPOSER_PROCESS_TIMEOUT=0 composer test` (PowerShell: `$env:COMPOSER_PROCESS_TIMEOUT='0'; composer test`). The suite runs longer than Composer's default 300-second script timeout and is otherwise killed near the end; that is a harness timeout, not a test failure. Direct `vendor/bin/phpunit` invocations do not use Composer's timeout.

**Full PHP suite freshness:** do not add `RB_TEST_FRESH=1` to the full suite. `RecoveryEmailChangeRaceTest` spawns a child PHP process that runs `tests/bootstrap.php`; the inherited flag makes that child rebuild the schema, and its `DROP TABLE` waits forever on the parent test's open transaction. The suite hangs on a metadata lock instead of failing, which is easily mistaken for slowness. Point `DB_TEST_DATABASE` at a new empty database instead — the absent schema stamp rebuilds once at suite start and every child then reuses it. `RB_TEST_FRESH=1` remains correct for scoped runs that spawn no subprocesses and for clearing an interrupted run's committed rows.

## Original PHP and asset results

- **Integration:** 3107 tests, 6 failures and 2 skipped on `retroboards_test_r3` on the final candidate. The six are the known `AppEmailChangeTest` failure and five `AppRegistryFormErrorsTest` failures, and they fail the same way on the base. The `AppImladrisFidelityTest` failure from the earlier run is gone after the board-hint rule moved out of the mirrored block.
- **Unit:** 862 tests, 14 failures and 2 warnings on the same database. Thirteen are the known Windows set: the Cloud Run browser-CI and deployment contract tests, `KeyCheckCommandTest` and the two `IconsTest` cases. The fourteenth, `CloudRunDeploymentContractTest::test_console_batch_runs_every_command_in_order_and_reports_any_failure`, fails with `proc_open(): CreateProcess failed, error code: 2`; it fails identically on the base when run alone. Both warnings are the same Windows `symlink()`/`proc_open()` limitations.
- `composer check:forum` and `npm run check:assets` report current outputs. `npm run test:assets` passes 35/35.
- The live asset release `0237ae448f49b359` stays pinned and its bytes still match. The local manifest advanced to `a398a1d22963e72b` for the board-hint CSS move.

## After integrating the Format and Insert menus

Release B includes main at `fcc74dc3` and records its live release
`40e5ed76d33776d1` before rebuilding from the combined sources. The build is
`77126caec78eaf8a`; the deployed pins are `40e5ed76d33776d1`, `0237ae448f49b359`
and `2cdc48d7dc9cdcec`. The landed Release A receipt is preserved.
[Composer menu deployment receipt](https://github.com/henryperkins/community-forums/pull/111#issuecomment-7631297011).

At 390px, a rejected tag save leaves all six choices checked with the inline
error visible even when `app.js` is blocked on the response.
[Chromium desktop capture](chromium/topic-tools-422-390-app-blocked-desktop.png) · [mobile capture](chromium/topic-tools-422-390-app-blocked-mobile.png).
When staff change public choices, unavailable links and their attribution
are preserved, and the audit compares the actual links before and after.
Integrated qualification results are recorded on
[#112](https://github.com/henryperkins/community-forums/pull/112).
