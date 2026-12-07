# Compact desktop header prototype

This prototype tested desktop creation in the global bar against the single-tag discovery release at `29031ee1`. The combined Release 2 subsequently adopted this placement. [Promotion decision](../../adr/0063-responsive-create-control.md)

Above 860px, **+ New** opens New topic and New message before the pane controls or bell. With Messages disabled it links directly to New topic. Breadcrumbs, headings and toolbars keep their row. A profile or error page with no leading content reserves zero pixels for it.

At 860px and below, the 44px plus stays in the page row. With the drawer active, the full phone bar retains five controls and three primary routes. Disabling JavaScript exposes the native board rail and hides its opener. On tag detail and filtered Discussions the page-level New topic stays below the row.

Both placements reuse one rendered partial. CSS removes the inactive placement from layout, keyboard navigation and the accessibility tree. Menu links and dialog dismissals participate in WebKit's Tab sequence.

Native Inbox and Messages rooms use their actual heading height. The phone rail can yield space while the conversation keeps its reading floor. At 320px with Large text, both engines showed 100% of Send, with its bottom at 804.5px in the 844px viewport.

## Browser evidence

The 16-route matrix crosses seven widths (320, 390, 860, 861, 1024, 1280 and 1440px), three account states (guest, member and member with Messages disabled), light and dark themes, medium and Large text, and JavaScript on and off. The archives record route names, redirect destinations and measured geometry. [Chromium matrix](chromium-matrix.json.gz) · [WebKit matrix](webkit-matrix.json.gz)

| Engine | Distinct route checks passed | Desktop after rechecks | Mobile after rechecks |
| --- | ---: | --- | --- |
| Chromium | 2,688 | 36 passed, 3 skipped | 34 passed, 5 skipped |
| WebKit | 2,688 | 36 passed, 3 skipped | 34 passed, 5 skipped |

The skips assign each width to its project and the classic-scrollbar case to desktop. The initial Chromium jobs started before the final JavaScript build. Their 390px Inbox geometry and 320px classic-scrollbar checks each failed once. The repeat against the completed build passed all seven member widths. The WebKit desktop draft check failed while the validation POST was still navigating. Test commit `1ede87b7` waits for the returned 422 and its error message. Both engines passed all eight enhanced and native validation, focus and Inbox Help follow-ups. [Per-run counts and case results](browser-checks.json)

Long-context tests exercise 80-character tag and saved-feed names, Follow, Unfollow, Manage and the page-level New topic. The composer preserves the checked tag and exact return URL from tag detail and filtered Discussions. Axe checks the open creation menu and shared Inbox controls. Messages retains the draft after a 422 and restores focus to the visible trigger after validation or a viewport change.

| Capture | What to inspect |
| --- | --- |
| [Desktop menu at 861px](desktop-menu-861.png) | The open menu shares the global bar with Search and the pane controls. |
| [Phone menu at 320px](phone-menu-320.png) | The compact plus opens from the breadcrumb row below the five controls and three routes. |
| [Desktop 404 at 1440px](desktop-empty-row-1440.png) | The page retains creation in the global bar and has no visible subheader. |
| [Long tag at 320px](tag-320.png) | Follow and the shared plus remain alongside the title. New topic sits below them. |
| [Native conversation at 320px](native-conversation-320.png) | With Large text the rail, conversation history and Send remain visible. |

## Candidate and reproduction

The runtime commit is `2af9629ba8171c66ebc9eebc751413ebf2d0f800`. The build produced asset manifest `ab0fe5aafef5af95`. All eleven immutable files from the confirmed Release 1 manifest `059c6563d72c58be` matched their recorded SHA-256 digests at pin `b529348a`.

The browser harness ran on Windows with Node 24.15.0, PHP 8.3.37, Playwright 1.61.1, Chromium 149.0.7827.55 and WebKit 26.5. The four parallel lanes used separate migrated and seeded MariaDB databases, rate-limit directories, evidence directories and PHP servers. Each matrix viewport was 844 CSS pixels tall.

| Engine | Project | Database | Port |
| --- | --- | --- | --- |
| Chromium | desktop | `retroboards_e2e_r2_header` | 8188 |
| Chromium | mobile | `retroboards_e2e_r2_header_mobile_cgb` | 8198 |
| WebKit | desktop | `retroboards_e2e_r2_header_probe_0744` | 8197 |
| WebKit | mobile | `retroboards_e2e_r2_header_webkit` | 8189 |

The following PowerShell commands reproduce the desktop Chromium lane with a private database. Repeat with the other engine, project and port combinations.

```powershell
$env:DB_DATABASE = 'retroboards_e2e_r2_header'
$env:APP_KEY = '0' * 64
$env:E2E_LAYOUT_BROWSER = 'chromium'
$env:E2E_PORT = '8188'
$env:RATELIMIT_PATH = "$PWD/storage/ratelimit-e2e-chromium-desktop"
$env:PACKAGES_STORAGE_PATH = "$PWD/storage/packages-e2e-chromium-desktop"
$env:RB_EVIDENCE_DIR = 'tests/browser/test-results/compact-header/chromium-desktop'
php bin/console migrate
php tests/browser/seed.php
Set-Location tests/browser
$env:PLAYWRIGHT_JSON_OUTPUT_FILE = "$PWD/test-results/compact-header/chromium-desktop/playwright-report.json"
& .\node_modules\.bin\playwright.cmd test create-menu-subheader.spec.ts create-menu-regressions.spec.ts shared-subheader-long-contexts.spec.ts shared-subheader-context.spec.ts --project=desktop --reporter=list,json
```

The native-prepares PHP check used a separate test database. The normal build and verification commands ran at the repository root.

```powershell
$env:DB_TEST_DATABASE = 'retroboards_r2_header_test'
$env:DB_EMULATE_PREPARES = 'false'
$env:MAIL_DRIVER = 'array'
php vendor/bin/phpunit --display-skipped tests/Integration/Core/AppCreateMenuTest.php tests/Integration/Core/AppTagFirstJourneyTest.php tests/Integration/Core/AppMemberShellTest.php
composer build:forum
npm run build
composer check:forum
npm run check:assets
npm run test:assets
```

The native-prepares suite passed 35 tests and 848 assertions with zero skips. Full Linux `composer test` on `c8619eff` completed in 6m 32s with 3,705 tests, 36,865 assertions, zero failures and two environment skips. They require a dedicated empty database for migration 0077 and MariaDB with `innodb_snapshot_isolation=ON`. Both generated-asset checks and all 35 asset and Worker tests passed with zero skips.

The combined-source check used the separate multi-tag discovery revision `da4777d6` and this prototype's runtime commit. At 390px and 1024px, both Chromium and WebKit opened New topic without JavaScript, kept the two selected tags checked and returned to the exact filtered Discussions URL. That check covers four combinations. This branch itself exercises the released single-tag behavior.
