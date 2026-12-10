# Subject discovery Release A: browser and release evidence

**Date:** 2026-12-10 (UTC) · **Base:** `bad83609` · **Candidate code:** `f3e180f5` on `release-a/subject-discovery` · **Asset manifest:** `0237ae448f49b359`

Windows 11, PHP 8.3.37, MariaDB 10.11.19, Node 24.15.0, Playwright 1.61.1 with Chromium 149.0.7827.55 and WebKit 26.5. Every browser run used a private database reset with `tests/browser/prepare.sh` before each spec. [ADR 0069](../../adr/0069-subject-discovery-release-a.md) · [Plan](../../superpowers/plans/2026-12-10-subject-discovery-release-a.md) · [Machine-readable receipt](checks.json)

## Results

[`subject-discovery-release-a.spec.ts`](../../../tests/browser/subject-discovery-release-a.spec.ts) passed 74 of 74 in each engine, in both Playwright projects (desktop, and mobile with touch emulation). Every test sets its own viewport, so only the desktop project's captures are kept.

| Check | Chromium | WebKit |
| --- | --- | --- |
| One create control on signed-in phones | [320](chromium/create-320-desktop.png) · [390](chromium/create-390-desktop.png) | [320](webkit/create-320-desktop.png) · [390](webkit/create-390-desktop.png) |
| Member phone header, JavaScript on and off, default and Large text | [320 default](chromium/header-320-default-nojs-desktop.png) · [320 Large](chromium/header-320-large-nojs-desktop.png) · [390 default](chromium/header-390-default-nojs-desktop.png) · [390 Large](chromium/header-390-large-nojs-desktop.png) · [480 one row](chromium/header-480-default-nojs-desktop.png) | [320 default](webkit/header-320-default-nojs-desktop.png) · [320 Large](webkit/header-320-large-nojs-desktop.png) · [390 default](webkit/header-390-default-nojs-desktop.png) · [390 Large](webkit/header-390-large-nojs-desktop.png) · [480 one row](webkit/header-480-default-nojs-desktop.png) |
| Three-route bar, 320 px, Large text, no JavaScript | [capture](chromium/header-320-large-three-routes-nojs-desktop.png) | [capture](webkit/header-320-large-three-routes-nojs-desktop.png) |
| Guest phone header | [320](chromium/header-guest-320-default-nojs-desktop.png) · [390 Large](chromium/header-guest-390-large-js-desktop.png) | [320](webkit/header-guest-320-default-nojs-desktop.png) · [390 Large](webkit/header-guest-390-large-js-desktop.png) |
| Desktop header with `99+` counts | [861](chromium/header-desktop-861-member-desktop.png) · [861 Large](chromium/header-desktop-861-member-large-desktop.png) · [901](chromium/header-desktop-901-member-desktop.png) · [1024](chromium/header-desktop-1024-member-desktop.png) · [1440](chromium/header-desktop-1440-member-desktop.png) | [861](webkit/header-desktop-861-member-desktop.png) · [861 Large](webkit/header-desktop-861-member-large-desktop.png) · [901](webkit/header-desktop-901-member-desktop.png) · [1024](webkit/header-desktop-1024-member-desktop.png) · [1440](webkit/header-desktop-1440-member-desktop.png) |
| Unread rows, one title edge, separate targets | [320](chromium/rows-320-desktop.png) · [390](chromium/rows-390-desktop.png) · [800](chromium/rows-800-desktop.png) · [1280](chromium/rows-1280-desktop.png) | [320](webkit/rows-320-desktop.png) · [390](webkit/rows-390-desktop.png) · [800](webkit/rows-800-desktop.png) · [1280](webkit/rows-1280-desktop.png) |
| Empty intersection and empty Unread | [320 guest](chromium/recovery-320-desktop.png) · [390 Unread](chromium/recovery-unread-390-desktop.png) | [320 guest](webkit/recovery-320-desktop.png) · [390 Unread](webkit/recovery-unread-390-desktop.png) |
| Catch up, reply and return to the Unread lens | [capture](chromium/catch-up-return-390-desktop.png) | [capture](webkit/catch-up-return-390-desktop.png) |

The spec also covers `j`/`k` stepping and its guards, focus on a returning row, the All lens return below the sticky bar, axe on the rows, forced colours, and the contrast below.

## Baseline comparison

The 20 specs that assert the primary routes, the phone header, the subheader create control or the discussion rows ran on `bad83609` with their old assertions, and on the candidate. `forum-controls` and `member-navigation` run in Chromium only. Failures are matched by project, spec and test title.

| Engine | Baseline (`bad83609`) | Candidate | New failures |
| --- | --- | --- | --- |
| Chromium | 183 passed, 97 failed | 256 passed, 93 failed | none |
| WebKit | 160 passed, 98 failed | 241 passed, 91 failed | none |

The candidate totals include the new spec. One title appears new in each engine: `header-phone-rows.spec.ts` "a guest's phone bar shows Discussions and Boards on its second row". That is Task 3's rename of "a guest's phone bar keeps one row…". On the desktop project it stops at the same stale 62 px assertion that failed at baseline, which Task 3 leaves unchanged. The Chromium candidate run of the new spec hit one touch-emulation failure in its `j`/`k` form-field check. `f3e180f5` fixed the test, and the spec then passed three times in a row.

Now passing: "a dark override from the suggestion fixes dark mode without touching light" and the retro palette case in `branding-palettes.spec.ts`, plus one `unified-chrome` and one `create-menu-subheader` test in WebKit.

### Failures carried forward

These fail identically on `bad83609`. [`checks.json`](checks.json) lists every title.

| Spec | Chromium | WebKit |
| --- | --- | --- |
| `create-menu-subheader` | 17 | 17 |
| `branding-public-theme` | 14 | 14 |
| `header-polish` | 7 | 7 |
| `unified-chrome` | 6 | 8 |
| `header-phone-rows` | 5 | 5 |
| `header-unread-marks` | 5 | 5 |
| `member-navigation` | 5 | — |
| `chrome-consistency` | 4 | 4 |
| `shared-subheader-context` | 4 | 4 |
| `shared-subheader-long-contexts` | 4 | 4 |
| `tag-first` | 4 | 7 |
| `branding-palettes` | 4 | 4 |
| `header-regressions`, `create-menu-regressions`, `header-hardening`, `inbox-accessibility-hardening`, `forum-controls` | 12 | 11 |

In Chromium, `tag-first` fails two tests in both projects on `bad83609`: "a topic started from its board can be tagged" and "server draft explicitly clearing tags overrides board URL prefill". The plan expected only the first, and only on desktop, so both predate Release A and Release B changes them. WebKit lists three more `tag-first` titles in `checks.json`.

## ADR 0066's branding palette check

The package case compared the preview's filled selected state with the public header's current route. That route draws accent ink and an underline on a transparent background, so the comparison could never pass. [`8b7b31d7`](../../../tests/browser/branding-palettes.spec.ts) compares the preview's selected fill and ink with the current rail row, which draws those roles, and checks the route's ink and underline against the link colour. With that change the dark-override and retro cases pass, and the classic and package cases get past the selected-state comparisons in light mode, which is as far as they run before failing.

The classic and package cases now get further and fail at the primary button's hover against the preview sample:
- light classic: `24,64,177`, off by 6;
- light package: `172,144,80`, off by 142.

That failure is the same in both projects and engines, and the corrected spec fails the same way on `bad83609`, so Release A did not cause it. It is a separate colour defect that the earlier comparison hid, and it keeps ADR 0066's check open. [Captures](branding-palettes/chromium/desktop/package-extreme-states.png) · [WebKit](branding-palettes/webkit/desktop/package-extreme-states.png)

## Contrast

The spec measured 112 pairs per engine in four appearances: light, explicit dark, system dark, and an active package with operator branding. Each pair was measured against the nearest opaque background, compositing translucent fills ([Chromium](contrast-chromium.json), [WebKit](contrast-webkit.json)). Both engines agree. The lowest ratios:

| Element | Minimum | Light | Explicit dark | System dark | Package and branding |
| --- | --- | --- | --- | --- | --- |
| Unread and read titles | 4.5 | 14.1 | 14.03 | 14.03 | 14.1 |
| **Unread →** | 4.5 | 6.7 | 8.14 | 8.14 | 5.98 |
| **New topic** chip | 4.5 | 8.99 | 9.11 | 9.11 | 4.85 |
| Read filter links | 4.5 | 8.99 | 9.11 | 9.11 | 4.85 |
| Recovery links | 4.5 | 6.7 | 9.84 | 9.84 | 5.98 |
| Unread dot | 3 | 6.7 | 8.14 | 8.14 | 6.7 |

## Header measurements

[`header-widths.json`](header-widths.json) holds the phone measurement, the 320–860 px sweep and the desktop sweep, with both counts at `99+`.

| Bar | Need at the floor | Room at 320 px | Room at 390 px | Outcome |
| --- | --- | --- | --- | --- |
| Four routes, default text | 362 px | 296 px (WebKit), 286 px (Chromium, classic scrollbar) | 366 px (WebKit), 356 px (Chromium) | Wraps at 320 px; at 390 px fits in WebKit by 4 px and wraps in Chromium. `fitsAt390 = false` |
| Four routes, Large text | 395 px | 293 px | 363 px | Wraps at both widths; labels grow to 16.875 px, so it wraps up to about 520 px |
| Discussions, Boards and Messages, Large text | 289 px | 293 px (WebKit), 283 px (Chromium) | 363 px | Wraps only in Chromium at 320 px |
| Discussions, Boards and Inbox, Large text | 265 px | 293 px | 363 px | One line |

The measured wrapped heights are 163 px for four routes, 174 px for four routes with Large text, and 166 px for three routes with Large text. Without JavaScript `--topbar-h` is set to:
- 163 px for four routes up to 439 px;
- 175 px for four routes with Large text up to 559 px;
- 171 px for three or more routes with Large text up to 379 px.

Each rule reaches about 40 px past the measured wrap width, because phones use their own system font. The sweep found no under-estimate beyond a 0.5 px one for single-row Large text bars, which the shared 116 px token already had.

On desktop, a member's four routes with `99+` counts overflowed the bar at 861 px with default text (by about 26 px, counting a classic scrollbar) and, with Large text, from 861 px up to about 920 px (by about 54 px at 861 px). Up to 1023 px those routes now use the text floor with `.5rem` padding, and Large text also narrows the bar's gaps to `.5rem`. Neither engine scrolls sideways from 861 to 1060 px.

## PHP and assets

- **Integration:** 3081 tests, 6 failures and 2 skipped.
- **Unit:** 857 tests, 13 failures and 1 warning.

All 19 failures and the warning fail identically on `bad83609` on this machine:
- `AppEmailChangeTest` (1) and `AppRegistryFormErrorsTest` (5);
- the Cloud Run browser-CI and deployment contract tests (10);
- `KeyCheckCommandTest` (1) and `IconsTest` (2).

`composer check:forum` and `npm run check:assets` report current outputs, and `npm run test:assets` passes 35/35. The manifest keeps the recorded live release `2cdc48d7dc9cdcec` and its two predecessors ([record](../asset-record-2cdc48d7dc9cdcec/README.md)).

## Still to check on devices

- iOS Safari and Android Chrome with their software keyboards.
- The phone header's route lines on both, because `--font-ui` is the platform's system font and these runs measured Windows fonts. That includes the no-JavaScript wrap at 393 and 414 px.
- NVDA with a desktop browser.
- VoiceOver on iOS.
