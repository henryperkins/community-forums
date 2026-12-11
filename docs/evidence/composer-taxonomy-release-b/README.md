# Composer taxonomy Release B: browser and release evidence

**Date:** 2026-12-11 (UTC) · **Original base:** `5d9264c7` · **Original candidate:** `c6b91b57` plus the documentation commit · **Original assets:** `a398a1d22963e72b`

Windows 11, PHP 8.3.37, MariaDB 10.11.19, Node 24.15.0, Playwright 1.61.1 with Chromium. Every run used a private database reset with `tests/browser/prepare.sh`. [ADR 0070](../../adr/0070-composer-taxonomy-and-tag-governance.md) · [Plan](../../superpowers/plans/2026-12-10-composer-taxonomy-release-b.md)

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

Captures are in [`chromium/`](chromium). The mobile project writes the same names; the desktop set is kept.

| Task | Capture |
| --- | --- |
| Board hint under the select | [`board-hint-desktop.png`](chromium/board-hint-desktop.png) · [`board-hint-mobile.png`](chromium/board-hint-mobile.png) |
| Native tag list, 320 and 390, Large text and dark | [`tags-native-320-desktop.png`](chromium/tags-native-320-desktop.png) · [`tags-native-390-desktop.png`](chromium/tags-native-390-desktop.png) |
| Topic details closed at 1440 | [`details-closed-1440-desktop.png`](chromium/details-closed-1440-desktop.png) |
| Picker in dark with Large text | [`picker-dark-large-desktop.png`](chromium/picker-dark-large-desktop.png) |
| Topic Tools 422, 390 and 1280, JS on and off | [`topic-tools-422-390-nojs-desktop.png`](chromium/topic-tools-422-390-nojs-desktop.png) · [`topic-tools-422-390-js-desktop.png`](chromium/topic-tools-422-390-js-desktop.png) · [`topic-tools-422-1280-nojs-desktop.png`](chromium/topic-tools-422-1280-nojs-desktop.png) · [`topic-tools-422-1280-js-desktop.png`](chromium/topic-tools-422-1280-js-desktop.png) |

## Contrast

[`contrast-chromium.json`](contrast-chromium.json) holds all 136 pairs. The spec measured each cue in light, explicit dark, system dark, and an active package with operator branding, against the nearest opaque background and compositing translucent fills. Every scored pair meets its minimum. The lowest ratios:

| Element | Minimum | Light | Explicit dark | System dark | Package and branding |
| --- | --- | --- | --- | --- | --- |
| Board hint | 4.5 | 7.58 | 11.95 | 11.95 | on image |
| Quick-pick | 4.5 | 14.10 | 16.96 | 16.96 | on image |
| Pressed quick-pick | 4.5 | 6.84 | 8.42 | 8.42 | 6.84 |
| Primary dot | 3 | 6.84 | 8.42 | 8.42 | 6.84 |
| Chip | 4.5 | 6.84 | 8.42 | 8.42 | 6.84 |
| Count line | 4.5 | 7.58 | 11.95 | 11.95 | on image |
| No-match line | 4.5 | 7.58 | 11.95 | 11.95 | on image |
| More tags | 4.5 | 12.95 | 14.33 | 14.33 | on image |
| Topic Tools error | 4.5 | 6.57 | 7.56 | 7.56 | 6.57 |

The package appearance paints a red background image under the page. A pair on an image cannot be reduced to one colour, so it is recorded with `onImage` and not scored. That is the same limitation the Release A spec has, and it is why the follow-up in ADR 0070 stays open: muted composer text, old and new, is hard to read under that fixture.

With `forcedColors: 'active'` in Chromium, a pressed quick-pick keeps a border of at least 1 px and every Primary dot stays visible.

## Still to check on devices

- iOS Safari and Android Chrome with their software keyboards over the picker and the phone `#Board ▾` disclosure.
- NVDA with a desktop browser and VoiceOver on iOS reading the count line, the no-match line and the pressed quick-picks.
- The phone Topic details disclosure for a prefill the selected board cannot take. ADR 0070 records this as a follow-up: the attribute is stamped in general mode even when the board cannot tag.

## PHP and assets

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
[Chromium capture](chromium/topic-tools-422-390-app-blocked-desktop.png).
When staff change public choices, unavailable links and their attribution
are preserved, and the audit compares the actual links before and after.
Integrated qualification results are recorded on
[#112](https://github.com/henryperkins/community-forums/pull/112).
