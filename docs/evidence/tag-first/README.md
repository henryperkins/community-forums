# Tag-first browser evidence

These Chromium journeys start at Boards, follow the Accessibility subject across boards, publish a tagged topic and return to the same discussion row. The fixture includes an announcement inviting members to try keyboard navigation, a topic in General, a board with tags disabled, a merged tag and an older alias pointing to the disabled merge source. Repeat runs retire earlier test posts written by the dedicated evidence member.

| Surface | Phone | Desktop |
| --- | --- | --- |
| Filtered Discussions | [390 × 844](discussions-390.png) | [1440 × 900](discussions-1440.png) |
| Tag catalogue | [390 × 844](catalogue-390.png) | [1440 × 900](catalogue-1440.png) |
| Search with matching tag | [390 × 844](search-390.png) | [1440 × 900](search-1440.png) |
| Tag detail | [390 × 844](tag-390.png) | [1440 × 900](tag-1440.png) |
| JavaScript disabled | [Filtered at 320](native-filter-320.png), [filtered at 390](native-filter-390.png), [Large catalogue at 320](native-catalogue-dark-large-320.png), [Large tag detail at 390](native-tag-dark-large-390.png), [six-tag validation at 390](native-composer-422.png) | |
| Dark theme and Large text | [For You](for-you-dark-large-390.png), [keyboard tag picker](picker-dark-large-390.png) | [For You](for-you-dark-large.png), [filtered list](discussions-dark-large.png), [resumed draft](composer-dark-large.png) |
| Workflow status on a pinned, locked topic | [Solved](mobile-solved-tag-discussions.png) | [Decision](desktop-decision-tag-discussions.png) |

## Verified behavior

- Both the enhanced drawer and the visible native Explore rail lead to Discussions. The four sorts, tag filter, removal, row identity and topic return link work. Native navigation restores keyboard focus to the originating title. Enhanced Escape closes the filter menu and restores focus to its summary.
- The catalogue and search agree on the matched tag’s count. Both the merged source URL and the older alias redirect to the active tag. Following Accessibility produces a named For You reason and a personalized rail shortcut.
- Both composer links preserve the selected subject. Phone and desktop checks switch between eligible and ineligible boards. A sixth selection returns a populated 422 form. Keyboard selection and chip removal return focus to the picker. Successful submission, retry with the original idempotency key, local and server drafts, explicitly empty tag selections, and rejected-form hydration are covered.
- Both toolbar summaries, the removable filter chip and catalogue links measure at least 44 × 44 CSS pixels. Screenshots check document overflow. A forced-colors pass verifies that the filter chip retains a visible border and keyboard focus outline.

## Accessibility checks

The axe scans request WCAG 2.0, 2.1 and 2.2 A/AA rule tags. Enhanced pages run axe in the live document, including the open mobile tag picker and the forced-colors state.

At 320 and 390 pixels, native interactions run with Chromium JavaScript disabled. This covers the Discussions filter and focus return, Large-text dark catalogue, tag detail, For You and both composer destinations. The 390-pixel case also verifies a six-tag rejection. Direct axe injection into that browser mode stalled during rule execution. Native audits therefore copy the rendered document and live form values into a fresh page with the same URL, stylesheets and viewport. They remove scripts, block script requests and verify that both documents lack the application's enhancement class. Screenshots and interaction assertions come from the original JavaScript-disabled tab.

## Reproduce

Start from a migrated, standard-seeded browser database. The suite overrides the desktop project's viewport for phone cases.

```powershell
$env:DB_DATABASE = 'retroboards_tag_r1_e2e'
$env:E2E_PORT = '8147'
$env:RATELIMIT_PATH = Join-Path $env:TEMP ('tag-first-rates-' + [guid]::NewGuid())
Set-Location tests/browser
npx playwright test tag-first.spec.ts --project=desktop
npx playwright test topic-row-consolidation.spec.ts --project=desktop --project=mobile
```

The December 7, 2026 run against application commit `8bca0aa1` recorded `13 passed (54.5s)` for the tag-first journeys and `19 passed (45.8s)` for the topic-row suite across desktop and mobile. The desktop project skipped one phone-only touch-target check, which passed on mobile. The 18 journey screenshots and two workflow-status screenshots above come from these runs.
