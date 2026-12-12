# Forum header checks · 12 December 2026

Local candidate based on `3f85182800cb`. Asset version `cab221ac904bfdd2`, manifest SHA-256 `62d8ff9a5c34a60692d67647c0b52afc99fda0c6db4ecc573b17d862d066bc90`. [Decision](../../adr/0071-responsive-forum-header.md) · [Plan and baseline](../../superpowers/plans/2026-12-11-forum-header.md) · [Regression cases](../../../tests/browser/forum-header.spec.ts)

## Compatibility with pages already open

At 06:38 UTC on 12 December, the public homepage referenced `forum-theme-style-B8pBsQnC.css`. All 30 public assets responded with HTTP 200 and matched the SHA-256 values in the source manifest for `b9f79c1f38936211`. The first local header build served only 10 of that release's 11 fingerprinted files. The missing stylesheet returned 404 in the local Worker.

Following [ADR 0041](../../adr/0041-asset-release-retention.md), the live version was recorded against matching sources in isolation, then the header was rebuilt. Its own asset version stayed the same. The deployed versions retained are `b9f79c1f38936211`, `77126caec78eaf8a` and `40e5ed76d33776d1`. Five files exclusive to the oldest version, `0237ae448f49b359`, expired.

| Check after synchronization | Result |
| --- | --- |
| Miniflare with the candidate Worker and staged static directory | All 29 manifest files returned 200 with the expected bytes. All 11 current live fingerprints matched. The previously missing CSS returned SHA-256 `ee3f9ad1b84be66db34c0b99eae587d3d1765f738600e8c10e0f4501449721b4`. |
| [Asset layout cases](../../../tests/browser/asset-release-layout.spec.ts) | 32 passed across the candidate and three retained releases, Chromium and WebKit, desktop and mobile, with scripts on and off. These cases substitute the release's asset URLs in the member page. |
| Signed-in pages rendered separately by the base and candidate PHP sources | 16 passed with asset requests routed to the candidate Worker in Miniflare. Fresh browser contexts loaded the original URLs at 390 and 1,280 px, with scripts on and off in both engines. |
| Focused header and Release A navigation tests | 52 and 48 passed respectively. The [writer colour probe](../writer-fallback-dark-alias-2026-12-12/README.md) also matched the upstream result in all eight cases. |
| Generated CSS, assets and Worker tests | Both generated-file checks passed and all 35 Worker tests passed. |
| Linux PHP 8.2.36, PHPUnit 11.5.56, MariaDB 10.11.19 | 3,973 passed with 41,559 assertions. The single skip, migration 0077, passed separately with 26 assertions on its required empty database. |

Independent review confirmed the corrected asset set and expiry. The compatibility check used the candidate Worker in both cases. The previous Worker lacks the four new URLs for Forum base CSS, application CSS, Forum theme CSS and application JavaScript. During rollout, verify those URLs are available before the new PHP pages depend on them. Follow the [deployment checks](../../runbooks/deployment-cloud-run.md) before recording the new asset version.

## What changed for readers

| Case | Observation |
| --- | --- |
| Long board and Discussions | The header top remained within 1 px of zero through Y 1,080 at 320 and 390 px. On a board, returning to a topic then tabbing to its unread button cleared the measured headings, including a wrapped Topics row with a classic scrollbar. At heights through 480 px the headings scrolled away. |
| Drawer | Close, Escape and scrim dismissal preserved position to within 1 px. At Y 550 the 390 × 844 to 844 × 390 rotation retained Y 550 and returned focus to main content. A separate 390 → 861 → 860 px check kept Y 550 and returned focus from the rail to the opener. |
| Account | With Large text, a long name and three capped counts, the summary was at least 44 × 44 px and opened by center click and tap at tested widths from 861 to 1,440 px. |
| Live counts | At 320 px default size the header remained 116 px high and the first title stayed in place through 0 → 1 → 12 → 105 → 0. In a separate 320 px probe the Inbox target stayed 52 px wide through 99+ → 99 → absent. At double text size the 28 px bell digits fit a 32 px badge. |
| Community name | The default name fit at 375 and 390 px. The drawer showed the full name at 320 px. Delaying the script until after opening the native drawer retained focus on Close. With scripts off the rail remained in the document. |
| Boards | One member H1 remained through sorting, preview changes and a trip away and back, with an 80-character title and optional tagline. The test exercised both enhanced and native form navigation. |

## Original header verification

The original UI checks used base `8a60fbd1063c` and manifest SHA-256 `5f3943619b95e674bd3abcd4b79c948bd4a3f5f733c5d823696c9365877787d7`. The compatibility checks above cover the updated release history.

- Windows, Playwright 1.61.1, Chromium 149.0.7827.55 and WebKit 26.5. The header spec uses the desktop and mobile projects, 13 cases each. The Release A header subset covered 24 cases per engine, including disabled scripts. Use the plan's isolated databases and run the two fixture-based specs serially.
- The retained header specs passed 48 checks with 16 project-specific skips. The mobile account and board run passed all 34. Branding and creation were checked in both projects, including a separate rerun of the desktop native creation group after a failure during an asset rebuild. The final focused creation run passed nine with one project skip.
- WebKit's default Tab order skips ordinary links. Its account and sign-in checks verify explicit link focus separately from native control traversal. Chromium also covered keyboard navigation to the links.
- Linux PHP 8.2.36 and PHPUnit 11.5.56 ran the full Composer suite on a private database. 3,972 passed, 41,554 assertions, one skip for the dedicated migration 0077 down/up rehearsal. Forum CSS and generated asset checks passed. All 35 Worker tests passed.
- Independent review identified offscreen focus after rotation, movement when the Inbox count fell below 100, a fixed-height badge at doubled text size and desktop pointer handling in the tests. The reviewer rechecked those corrections and the wrapped-heading fix.

Public reads established the previous release's assets. The new header was tested locally. Physical devices, native assistive technology and a deployment of this candidate remain unverified.
