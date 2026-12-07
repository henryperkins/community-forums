# Tag-first browser evidence

The focused Chromium suite exercises a guest moving from Boards to Discussions and a member following a subject, drafting a tagged topic, publishing it and returning to the filtered list. Its fixture uses a seeded, isolated browser database with six public tags, a merged alias, a board that disallows tags and a dedicated member.

| Surface | Phone | Desktop |
| --- | --- | --- |
| Filtered Discussions | [390 × 844](discussions-390.png) | [1440 × 900](discussions-1440.png) |
| Tag catalogue | [390 × 844](catalogue-390.png) | [1440 × 900](catalogue-1440.png) |
| Search with matching tag | [390 × 844](search-390.png) | [1440 × 900](search-1440.png) |
| Tag detail | [390 × 844](tag-390.png) | [1440 × 900](tag-1440.png) |
| JavaScript disabled | [320 × 844](native-filter-320.png), [390 × 844](native-filter-390.png), [six-tag validation](native-composer-422.png) | |
| Dark theme and Large text | [Keyboard tag picker](picker-dark-large-390.png) | [For You](for-you-dark-large.png), [filtered list](discussions-dark-large.png), [resumed draft](composer-dark-large.png) |

The phone checks enter through the enhanced drawer or the visible native Explore rail. They verify all four sorts, tag filtering and removal, unique discussion rows, return to the originating topic in the list, tag count agreement between catalogue and search, and alias navigation. The member checks verify the named For You reason and the followed-tag shortcut. The composer checks cover keyboard selection and focus return, a disabled destination, retained validation input, browser-local and server draft state, a saved draft that explicitly clears prefilled tags and replay of a successfully submitted form.

Every capture checks for horizontal document overflow. Enhanced captures run axe with the WCAG 2.0 and 2.1 A/AA rule tags. The filtered list also checks 44 CSS-pixel minimum heights for sort, filter removal and New topic.

## Reproduce

Start from a migrated, standard-seeded browser database. The following PowerShell commands use the isolated database used for these captures.

```powershell
$env:DB_DATABASE = 'retroboards_tag_r1_e2e'
$env:E2E_PORT = '8147'
Set-Location tests/browser
npx playwright test tag-first.spec.ts --project=desktop
```

The spec overrides the desktop project's viewport for each phone case and turns JavaScript off for the native cases.

The December 7, 2026 run passed all ten tests in 31.5 seconds.
