# Tag-first Discussions verification

These Chromium journeys start at Boards, follow the Accessibility subject across boards, publish a tagged topic and return to the same discussion row. The fixture includes an announcement inviting members to try keyboard navigation, a topic in General, a board with tags disabled, a merged tag and an older alias pointing to the disabled merge source. Repeat runs retire earlier test posts written by the dedicated evidence member.

Release 1 keeps Boards as the public home, puts Discussions first under Explore and allows up to five optional tags when creating a topic. [ADR 0061](../../adr/0061-tag-first-discussions.md)

| Surface | Phone | Desktop |
| --- | --- | --- |
| Filtered Discussions | [390 × 844](discussions-390.png) | [1440 × 900](discussions-1440.png) |
| Signed-in Discussions | [390 px with Large text](member-discussions-dark-large-390.png), [320 px with JavaScript disabled](native-member-discussions-320.png) | [Large text and active followed tag](discussions-dark-large.png) |
| Tag catalogue | [390 × 844](catalogue-390.png) | [1440 × 900](catalogue-1440.png) |
| Search with matching tag | [390 × 844](search-390.png) | [1440 × 900](search-1440.png) |
| Tag detail | [390 × 844](tag-390.png) | [1440 × 900](tag-1440.png) |
| JavaScript disabled | [Filtered at 320](native-filter-320.png), [filtered at 390](native-filter-390.png), [Large catalogue at 320](native-catalogue-dark-large-320.png), [Large tag detail at 390](native-tag-dark-large-390.png), [six-tag validation at 390](native-composer-422.png) | |
| Dark theme and Large text | [For You](for-you-dark-large-390.png), [keyboard tag picker](picker-dark-large-390.png) | [For You](for-you-dark-large.png), [filtered list](discussions-dark-large.png), [resumed draft](composer-dark-large.png) |
| Workflow status on a pinned, locked topic | [Solved](mobile-solved-tag-discussions.png) | [Decision](desktop-decision-tag-discussions.png) |
| 80-character tag name with Large text | [320 px, dark, JavaScript disabled](long-tag-320.png), [390 px, light, enhanced](long-tag-390.png) | |

## Verified behavior

- Both the enhanced drawer and the visible native Explore rail lead to Discussions. The four sorts, tag filter, removal, row identity and topic return link work. Native navigation restores keyboard focus to the originating title. Enhanced Escape closes the filter menu and restores focus to its summary.
- On signed-in Discussions the page-level New topic button sits below the shared create control. A followed tag has a single current-page rail link on both its detail page and its filtered Discussions list. A rejected six-tag submission tells the member to remove one tag and preserves their selections.
- The catalogue and search agree on the matched tag’s count. Both the merged source URL and the older alias redirect to the active tag. Following Accessibility produces a named For You reason and a personalized rail shortcut.
- Both composer links preserve the selected subject. Phone and desktop checks switch between eligible and ineligible boards. A sixth selection returns a populated 422 form. Keyboard selection and chip removal return focus to the picker. Successful submission, retry with the original idempotency key, local and server drafts, explicitly empty tag selections, and rejected-form hydration are covered.
- Both toolbar summaries, the removable filter chip and catalogue links measure at least 44 × 44 CSS pixels. Screenshots check document overflow. A forced-colors pass verifies that the filter chip retains a visible border and keyboard focus outline.
- An 80-character unbroken tag name wraps without overlapping Follow or the shared create control. The page-level New topic link fits below the toolbar. The test measured all three controls in both themes at 320 and 390 pixels with JavaScript enabled and disabled. [Long-name regression](../../../tests/browser/shared-subheader-long-contexts.spec.ts)

## Accessibility checks

The axe scans request WCAG 2.0, 2.1 and 2.2 A/AA rule tags. Enhanced pages run axe in the live document, including the open mobile tag picker and the forced-colors state.

At 320 and 390 pixels, native interactions run with Chromium JavaScript disabled. This covers the Discussions filter and focus return, Large-text dark catalogue, tag detail, For You and both composer destinations. The 390-pixel case also verifies a six-tag rejection. Direct axe injection into that browser mode stalled during rule execution. Native audits therefore copy the rendered document and live form values into a fresh page with the same URL, stylesheets and viewport. They remove scripts, block script requests and verify that both documents lack the application's enhancement class. Screenshots and interaction assertions come from the original JavaScript-disabled tab.

## Server and asset verification

The full suite ran on the Linux PHP 8.3.37 image against an isolated MariaDB database with the in-memory mailer and a generated test application key. On publication candidate `498d2489`, `composer test -- --display-skipped` finished in 4 minutes 49 seconds with 3,705 tests, 36,777 assertions, zero failures and two skips. The migration rehearsal requires its own named throwaway database. The stale-read locking test requires MariaDB snapshot isolation. All 33 focused discovery, composer and shell tests also passed with native PDO prepares. [Verification results](verification.txt)

The kernel journey covers guest, member and admin discovery, hidden and private boards, both composers, five-tag validation, duplicate submissions, draft recovery, merged tag URLs and named For You reasons. The focused journey also passed with native PDO prepares. [Discovery and follow tests](../../../tests/Integration/Core/AppTagFirstJourneyTest.php) · [Composer tests](../../../tests/Integration/Core/AppTopicComposerTagsTest.php)

`composer check:forum` and `composer check:icons` reproduced the generated files on `8bca0aa1`. On `498d2489`, `npm run check:assets` reproduced the production bundle and all 35 Worker tests passed. Release 1 uses manifest `059c6563d72c58be` and retains its predecessor `82d6280ead066125`. All 30 files from the preceding production manifest matched their live SHA-256 hashes before publication.

## Reproduce

Start from a migrated, standard-seeded browser database. The tag-first suite overrides the desktop project's viewport for its phone cases. Use a private `retroboards_e2e_*` database for the long-name fixture.

```powershell
$env:DB_DATABASE = 'retroboards_tag_r1_e2e'
$env:E2E_PORT = '8147'
$env:RATELIMIT_PATH = Join-Path $env:TEMP ('tag-first-rates-' + [guid]::NewGuid())
$env:RB_EVIDENCE_DIR = Join-Path $env:TEMP ('tag-first-evidence-' + [guid]::NewGuid())
Set-Location tests/browser
npx playwright test tag-first.spec.ts --project=desktop
npx playwright test topic-row-consolidation.spec.ts --project=desktop --project=mobile
npx playwright test forum-inbox-remediation.spec.ts --project=desktop -g 'For You distinguishes direct'
$env:DB_DATABASE = 'retroboards_e2e_tag_r1_long'
npx playwright test shared-subheader-long-contexts.spec.ts --project=mobile -g '80-character tag names'
```

All 13 tag-first journeys passed on publication candidate `498d2489` on December 7, 2026. The earlier run on `8bca0aa1` also passed 19 desktop and mobile topic-row cases, both long-name cases and the Inbox reason regression. The desktop project skipped one phone-only touch-target check, which passed on mobile. [Tag-first journeys](../../../tests/browser/tag-first.spec.ts) · [Topic rows](../../../tests/browser/topic-row-consolidation.spec.ts) · [Inbox reasons](../../../tests/browser/forum-inbox-remediation.spec.ts)
