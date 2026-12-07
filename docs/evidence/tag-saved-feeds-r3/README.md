# Release 3 · Tag-powered saved feeds and daily digests

Application commit `6a926c72` uses the Release 2 asset pin at `73b13d17`. The database schema and dependency locks are unchanged. [ADR 0064](../../adr/0064-tag-saved-feeds-and-digests.md)

## Saved-feed journey

At 390 CSS pixels with JavaScript disabled, a member opened Discussions filtered to Accessibility and Keyboards, chose **Save as feed**, and found both tags checked in Boards settings. Selecting six tags returned HTTP 422 with focus on the error and all six selections, the name and the Digest switch preserved. After removing the four extra tags, the member saved the feed and opened it from the rail. The feed showed the matching topic and excluded the two single-tag controls. [Discussions](discussions-390.png) · [Prefilled form](prefill-390.png) · [Validation](validation-390.png) · [Rail](rail-390.png) · [Saved feed](saved-feed-390.png)

Hiding or disabling a selected tag emptied the feed. The settings summary counted the unavailable tag and the member could remove the checked **Unavailable tag** without seeing its hidden label. Revoking private-board membership removed the matching activity from a feed limited to that board. [Unavailable count](unavailable-summary-390.png) · [Tag repair](unavailable-tag-390.png) · [Revoked access](private-revoked-390.png)

At 320 CSS pixels with Large text, dark mode and JavaScript disabled, an 80-character tag wrapped inside the picker and the saved summary. In both engines the document stayed 320 pixels wide and every checkbox label had a target of at least 44 × 44 CSS pixels. The desktop check followed the single-tag link to a form with just that tag selected. [320 px picker](long-tag-dark-large-320.png) · [320 px summary](long-summary-dark-large-320.png) · [1440 px tag page](detail-1440.png) · [1440 px prefill](settings-1440.png)

## Digest and rollback

The worker integration test submits the settings form, queues a real daily digest and drains it through the capture mailer after changing tag assignments, visibility and access. The queued payload contains separate post IDs for each tagged source. Delivery excludes posts that first qualified after enqueue, removes posts that lost eligibility and counts overlapping sources once. The larger overlap case exercises 512 posts per source. Malformed tag or post ID lists produce `invalid_digest_payload` and the following valid job still drains. [Worker cases](../../../tests/Integration/Worker/TaggedSavedDigestTest.php) · [Filter contract](../../../tests/Unit/Support/SavedFeedFilterTest.php)

The actual Release 2 parsers from `73b13d17` accepted a board-only filter and version 1 job written by Release 3. They rejected a tagged filter and tagged job. This checks the rollback behavior across the binary boundary.

## Verification

| Check | Result |
| --- | --- |
| Full Linux PHPUnit | The final application ran 3,775 cases on PHP 8.3.37 with 37,764 assertions, zero failures and two environment-specific skips. Both skipped cases passed separately on an empty MariaDB 11.4.14 database with snapshot isolation enabled, adding 34 assertions. Together the runs passed all 3,775 cases. |
| Playwright 1.61.1 | All 154 cases passed, 77 in Chromium 149 and 77 in WebKit 26.5. Each engine passed seven saved-feed cases, four discovery cases and 33 account-settings cases on each of the desktop and phone projects. [Browser results and capture details](browser-checks.json) |
| Generated assets and Worker | `composer check:forum` and `npm run check:assets` reproduced manifest `17de8c4c429c7bb8`. All 35 Worker and asset tests passed. The manifest retains the Release 2 assets. |

The account-settings tests wait for native form submissions and their redirects before inspecting persisted state. The email-log accessibility test selects screen media for each navigation. On mobile WebKit this makes axe read the painted dark background, `#1f2937`. The captured pixels matched before and after that selection, and the test passed on Linux WebKit with the same WCAG rules. [Account-settings tests](../../../tests/browser/account-settings-repairs.spec.ts)

To reproduce the member journey, use a standard-seeded disposable `retroboards_e2e_*` database. From `tests/browser`, run `npx playwright test tag-saved-feeds.spec.ts tag-discovery.spec.ts --project=desktop` once with `E2E_LAYOUT_BROWSER=chromium` and once with `E2E_LAYOUT_BROWSER=webkit`. The saved-feed spec sets the 320, 390 and 1440 px viewports. Use a separate `RB_EVIDENCE_DIR` for each run. The account-settings fixture uses its own `retroboards_unified_e2e_*` database. [Saved-feed journey](../../../tests/browser/tag-saved-feeds.spec.ts) · [Discovery journey](../../../tests/browser/tag-discovery.spec.ts)
