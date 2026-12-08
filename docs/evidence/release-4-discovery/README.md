# Release 4 phone discovery

Application candidate `ac5ea171` keeps Boards as the default public home. From an untouched phone directory, a guest can press **Browse by subject**, press Enter on the focused catalogue link, read a topic and use **Back to tag** to return to that topic’s row. The same guest can reach the subject directly from Discussions. The application served these pages from a populated, isolated MariaDB database. [Approved scope](../../superpowers/specs/2026-12-07-release-4-discovery-and-css-modernization.md) · [Verification receipt and artifact hashes](checks.json)

## Phone and desktop results

Chromium 149.0.7827.55 and WebKit 26.5 each passed 39 cases under Playwright 1.61.1, with zero retries, skips or flaky results. Seven cases per engine exercise Release 4 directly. The other 32 cover tag taxonomy, the optional public home, tag-first browsing, intersections and saved feeds. The WebKit 390 px journey also passed five consecutive runs with width measured after document and font loading. [Application browser spec](../../../tests/browser/release-4-discovery.spec.ts)

| Check | Chromium | WebKit |
| --- | --- | --- |
| 320 px, signed out, system dark, JavaScript off. Boards link visible with zero rail scroll, first Primary below the sticky bar, Enter opens the subject. | [Boards](chromium/boards-320.png) · [Focused link](chromium/catalogue-focus-320.png) | [Boards](webkit/boards-320.png) · [Focused link](webkit/catalogue-focus-320.png) |
| 390 px, signed out, light, JavaScript on. Browse with the drawer closed, then return to the originating row by keyboard. | [Boards](chromium/boards-390.png) · [Catalogue](chromium/catalogue-focus-390.png) · [Subject](chromium/subject-390.png) | [Boards](webkit/boards-390.png) · [Catalogue](webkit/catalogue-focus-390.png) · [Subject](webkit/subject-390.png) |
| Unfiltered Latest activity. The first three Primary subjects wrap in order. Each row tag has an independent target of at least 44 × 44 CSS pixels on phones. | [320 px](chromium/discussions-320.png) · [390 px](chromium/discussions-390.png) · [Desktop](chromium/discussions-desktop.png) | [320 px](webkit/discussions-320.png) · [390 px](webkit/discussions-390.png) · [Desktop](webkit/discussions-desktop.png) |
| Large text, compact density and keyboard focus. An 80-character Primary name wraps inside its row link. The separate board-row subject opens its own destination. | [Wrapped label](chromium/row-large-compact-320.png) · [Forced colors](chromium/forced-colors-row-320.png) | [Wrapped label](webkit/row-large-compact-320.png) · [Forced colors](webkit/forced-colors-row-320.png) |
| Package and operator branding. The member’s subject heading, Follow action and row subjects share the page. A session-only package preview also preserves the tag colors seen by a fresh guest. | [Branded subject](chromium/branded-package-subject-390.png) · [Measurements](chromium/contrast.json) | [Branded subject](webkit/branded-package-subject-390.png) · [Measurements](webkit/contrast.json) |

The breakpoint checks cover 767/768 px for row metadata and 860/861 px for the main-pane links, plus the permanent rail at 1440 px. The Public home cases selected Discussions in the operator form, exercised both bare `/` and explicit Boards, then restored the fixture. The new journeys used reduced-motion emulation. The phone captures are desktop browser engines at the indicated CSS viewports. Physical-device and screen-reader testing are outside this evidence.

## Colors and CSS ownership

Across the five measured appearance combinations, the lowest sampled text contrast was 6.41:1, the lowest Primary pill border contrast was 5.47:1, and the lowest dot contrast was 7.25:1. The measurements include explicit light over a dark OS, explicit dark over a light OS, system dark, and light and dark with an active package plus operator branding. The taxonomy suite also checked the eight-tone catalogue and selected rail dots.

The 6.41:1 text sample came from a Discussions shortcut. Contrast on the Boards introduction background is still unmeasured. The application’s Large-text case checked the long discussion-row label and the separate board-row link. Large-text checks for the Boards entry and Discussions shortcuts are still open. [Verification follow-ups](../../adr/0066-release-4-discovery-and-css-ownership.md#verification-follow-ups)

Both engines resolved a trial `light-dark()` pair to the existing teal ink and fill in all five combinations. Serving that expression alongside complete literal fallbacks would retain the two sets of declarations. The builder instead expands one dark tone source into the explicit-dark and system-dark rules. Packages and branding keep their existing positions in the cascade. [Dark palette source](../../../resources/forum/tag-tones-dark.css) · [Runtime ownership](../../../DESIGN.md#runtime-ownership)

The first implementation commit, `2505d2fb`, moved the 276-line Boards block and the two adjacent application sections into ordered sources. Building from LF and CRLF trees reproduced all three baseline stylesheets and the asset manifest byte for byte. The application stylesheet’s SHA-256 was `7a90fc6acd997123870ee402f5ba24c762c95a70f7de04b89a8fa204ac5317d8`. [Extraction hashes](extraction.json)

## Build and application tests

| Check | Result |
| --- | --- |
| Linux PHP 8.3.37, PHPUnit 11.5.56, MariaDB 11.4.14 | 3,790 tests, 39,481 assertions, zero failures or warnings. The suite skipped the fixture-free `0077` down/up rehearsal, which passed separately with 26 assertions. |
| Data and query budgets | The full suite covers zero, one and four or more Primaries, sort ties, reordering the fragment, Secondary-only results, disabled tags, retired subjects, member follows and viewer-scoped board visibility. The existing request budgets passed. [Curation and discovery tests](../../../tests/Integration/Core/AppTagTaxonomyTest.php) · [Performance tests](../../../tests/Integration/Core/AppRequestPerformanceTest.php) |
| Generated assets and Worker | `composer check:forum` and `npm run check:assets` passed after both builds. All 35 Worker tests passed. All 23 local manifest entries matched their SHA-256, including retained assets. Candidate manifest version `8469117e4912e7e8`. |

A separate historical branding test failed identically on baseline `5044c328` and the candidate in both engines. It compares the active top navigation link’s transparent background with the filled selected-state sample. The Release 4 checks above measured the subject controls in the rendered application, including an operator’s session-only preview. [October passing result](../branding-palettes-2026-10-31/README.md#verification) · [Baseline and candidate results](checks.json) · [Open branding regression](../../adr/0066-release-4-discovery-and-css-ownership.md#branding-palette-regression)

To reproduce the focused phone checks, prepare a dedicated browser database using the repository browser harness. Run the following from `tests/browser` for each of `E2E_LAYOUT_BROWSER=chromium` and `E2E_LAYOUT_BROWSER=webkit`. Keep the database and package storage settings shared by the fixture and PHP server. Set `RB_EVIDENCE_DIR` to a separate capture directory for a rerun.

```sh
npx playwright test release-4-discovery.spec.ts --project=desktop --workers=1 --retries=0
```

Publication and verification of the hosted Worker, Cloud Run revision, jobs and live asset bytes are separate release operations. [Deployment procedure](../../runbooks/deployment-cloud-run.md)
