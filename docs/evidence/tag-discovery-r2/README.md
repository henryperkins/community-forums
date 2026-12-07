# Release 2 · Multi-tag discovery

At 390 CSS pixels with JavaScript disabled, a guest opened Accessibility from a General board row, added Keyboards from the related tags, searched the intersection for “Mobile layout”, and returned to start a topic. Signing in preserved both checked subjects and the return destination. A sixth tag returned a 422 with the title and selections intact. After removing the four extra tags, the member published the topic with Accessibility and Keyboards and returned to its row in the same intersection. [Decisions](../../adr/0062-multi-tag-discovery.md)

| Surface | Browser evidence |
| --- | --- |
| Native phone journey | [Board row](board-subjects-390.png) · [Related tags](related-tags-390.png) · [Two-tag intersection](intersection-390.png) · [Scoped search result](scoped-search-390.png) · [Composer prefill](composer-prefill-390.png) |
| Five filters, dark theme and Large text at 320 px | [An 80-character subject wraps and its remove control stays visible](five-tags-320.png) |
| Desktop discovery | [Two tags under Newest](intersection-1440.png) |
| Admin tag catalogue | [A duplicate alias preserves the typed value and focuses the field with its error](admin-aliases.png) |

## Browser checks

The combined release refined the alias controls and catalogue search spacing. [Updated admin screenshot and qualification](../release-2/README.md)

- Three member and guest cases passed in Chromium and in WebKit. They exercise the native phone journey, aliases and URL normalization, individual removal, and the five-filter limit. The board subject links and title remain independently operable on a phone. [Member and guest cases](../../../tests/browser/tag-discovery.spec.ts)
- The keyboard-only admin case passed in each engine at 1280 × 860 with JavaScript disabled. It checks alias creation, collisions, form recovery and removal. A guest who has already followed the alias sees a 404 immediately after removal. [Admin case](../../../tests/browser/tag-synonyms.spec.ts)
- All 13 Release 1 tag-first browser cases passed in Chromium, including draft recovery, followed tags, phone touch targets, forced colors and keyboard focus. [Release 1 cases](../../../tests/browser/tag-first.spec.ts)

## Server checks

The full Linux PHPUnit run on application commit `712e5ee2` completed with 3,713 tests, 36,975 assertions and zero failures. Two Thread Intelligence tests skipped in this environment. The migration 0077 rehearsal requires its own empty database, and the stale-read queue test requires MariaDB with `innodb_snapshot_isolation=ON`.

The integration cases compare rows, counts and related suggestions for guests, members, moderators and administrators. They cover hidden boards, private membership, disabled tagging, deleted and held topics, per-sort counts across pagination, and a selected tag becoming hidden. Search checks both title and reply matches. Admin checks include merged and historical spellings, duplicate names and the atomic merge audit. [Intersection tests](../../../tests/Integration/Core/AppDiscussionIntersectionTest.php) · [Search tests](../../../tests/Integration/Core/AppSearchTest.php) · [Alias tests](../../../tests/Integration/Core/AppTagAdminTest.php) · [Composer and board tests](../../../tests/Integration/Core/AppTopicComposerTagsTest.php)

The generated assets and manifest reproduced at `65ee3c6687c235ba`. All 35 Worker tests passed.

## Reproduce

Use a standard-seeded private `retroboards_e2e_*` database and a new `RB_EVIDENCE_DIR` for each run. From `tests/browser`, run the following once with `E2E_LAYOUT_BROWSER=chromium` and once with `E2E_LAYOUT_BROWSER=webkit`. The specs set their own viewports.

```text
npx playwright test tag-discovery.spec.ts tag-synonyms.spec.ts --project=desktop
```
