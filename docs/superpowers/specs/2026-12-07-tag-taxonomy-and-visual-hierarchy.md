# Tag taxonomy and visual hierarchy

Proposed scope for RetroBoards, December 7, 2026. Baseline `84ef99aa` (Release 3).

Primary tags give a community a short, ordered list of subjects to browse. Secondary tags describe topics across those subjects. Operators curate both from the existing Tags screen. A topic may have zero or several Primary tags within the existing five-tag creation limit. Boards continue to own visibility, posting and moderation. [Flarum’s primary and secondary tags](https://docs.flarum.org/extensions/tags/) · [RetroBoards discovery decisions](../../adr/0062-multi-tag-discovery.md)

## 1. Persist and curate the hierarchy

Add `database/migrations/0088_tag_taxonomy.php`. At the Release 3 baseline the last migration is `0087`.

| Column on `tags` | Definition | Operator meaning |
| --- | --- | --- |
| `kind` | `ENUM('primary','secondary') NOT NULL DEFAULT 'secondary'` | Promote a subject into navigation or return it to the ordinary catalogue. |
| `tone` | `VARCHAR(24) NOT NULL DEFAULT 'neutral'` | Choose a named palette entry. Secondary tags retain the selection for later promotion. |
| `position` | `INT NOT NULL DEFAULT 0` | Smaller values appear earlier among Primary tags. Ties use name, then numeric ID. |

Use a separate `information_schema.COLUMNS` check scoped to `DATABASE()`, `tags` and the column name before each additive `ALTER TABLE`. Use the existing migration PDO and nowdoc DDL. An interrupted run resumes at the missing column. The defaults give existing rows and inserts from a Release 3 application the same Secondary presentation. Apply the migration before activating the new readers. An application rollback leaves the additive columns in place. Update the table shape and version history in `SCHEMA.md`. [Migration conventions](../../../database/CLAUDE.md) · [Prior migration](../../../database/migrations/0087_app_key_attribution.php)

Extend the native create and edit forms at `/admin/tags` with **Kind**, **Tone** and **Display order**. Accept the two kinds, the eight tones below and whole numbers from 0 to 2,147,483,647. On create, omitted fields take the defaults. On edit, omitted fields preserve their stored values so an older form can still rename a tag. Invalid fields return 422 with the inputs preserved. Save metadata atomically with the existing tag edit, under the admin, CSRF, write-state and slug-namespace checks. Operators can type the order with a keyboard or use the form with JavaScript off. [Tag controller](../../../src/Controller/TagController.php) · [Tag repository](../../../src/Repository/TagRepository.php)

Promotion, demotion and reordering preserve tag IDs and assignments. On merge the destination keeps its own kind, tone and position. Aliases resolve to that destination. Saved feeds retain their original IDs and queued digests retain their per-source eligible post IDs. Nested tags, mandatory facets and tag-specific permissions are deferred. [Saved-feed and digest contract](../../adr/0064-tag-saved-feeds-and-digests.md)

## 2. Display subjects and promote Primary tags

| Surface | Proposed behavior |
| --- | --- |
| Side rail and phone drawer | Put **Primary tags** immediately after the Explore group and before Followed tags, personal shortcuts and the board lists. Discussions stays first in Explore. Guests and members see enabled public Primary tags ordered by `position, name, id`. Each links to `/tags/{slug}`. Omit the group when empty or when the global `tags` flag is off. |
| Current location | Render a followed Primary tag once in the Primary group. Its link is current on its canonical page and on its single-tag Discussions view. Followed Secondary tags keep their shortcut. On a multi-tag intersection, Discussions is current. Exactly one rail link announces the current destination when represented. |
| Catalogue and search | Use the same catalogue partial for `/tags` and `/?pane=tags`. On browse, show ordered Primary tags first, followed by alphabetical Secondary tags. An all-Secondary catalogue keeps its simple list. Search retains exact and prefix match priority. A public tag may show zero topics. Counts use the viewer's listed boards with board tagging enabled. |
| Topic lists and controls | Give Primary subjects a small tinted label or dot. Secondary subjects use an ordinary underlined link or a quiet hairline treatment. Rank Primary subjects before Secondary subjects when choosing the existing two visible links on board and discussion rows. Keep workflow states such as Solved, Locked and Pinned in their own controls. Filters keep canonical slug order, related tags keep their co-occurrence ranking, and form checkboxes keep native selection cues. |

Load Primary rail metadata once on demand, including for guests. The existing personalized `rail_shortcuts` closure returns early for guests. The new lookup needs only public tag metadata and must tolerate an unavailable table during setup. Batch the row metadata through `TagRepository::forDiscussionRows()`. Topic counts and related links continue using `BoardRepository::listedPredicate()`. A curated label can be public even when none of its assigned topics are visible to the viewer. [Shell globals](../../../src/Core/App.php) · [Rail](../../../templates/partials/sidebar.php) · [Row rendering](../../../templates/partials/thread_row.php)

### Proposed palette

Use allowlisted `data-tag-kind` and `data-tag-tone` attributes on subject elements. Define fixed pairs in `resources/forum/tokens.css` and their presentation in `resources/forum/theme.css`. Keep the tone tokens private to Forum, outside the package token allowlist. Escape the attributes and fall back to Secondary or neutral for an unrecognized kind or tone respectively. This works under the existing CSP using external stylesheets. [Theme token policy](../../../src/Security/Packages/ThemeTokenPolicy.php)

| Tone | Light ink / fill | Contrast | Dark ink / fill | Contrast |
| --- | --- | ---: | --- | ---: |
| Neutral | `#334155` / `#F1F5F9` | 9.45:1 | `#E2E8F0` / `#293548` | 10.04:1 |
| Blue | `#1E40AF` / `#EFF6FF` | 8.01:1 | `#BFDBFE` / `#1E3555` | 8.72:1 |
| Indigo | `#3730A3` / `#EEF2FF` | 8.88:1 | `#C7D2FE` / `#2E3150` | 8.42:1 |
| Violet | `#5B21B6` / `#F5F3FF` | 8.19:1 | `#DDD6FE` / `#382B50` | 9.28:1 |
| Teal | `#115E59` / `#F0FDFA` | 7.27:1 | `#99F6E4` / `#183E3C` | 9.29:1 |
| Emerald | `#065F46` / `#ECFDF5` | 7.29:1 | `#A7F3D0` / `#1B3C30` | 9.43:1 |
| Amber | `#92400E` / `#FFFBEB` | 6.84:1 | `#FDE68A` / `#43351E` | 9.54:1 |
| Rose | `#9F1239` / `#FFF1F2` | 7.30:1 | `#FECDD3` / `#442938` | 9.19:1 |

The ratios are foreground against its opaque fill, computed with the repo’s `BrandPalette::contrastRatio()` and rounded for display. Rendered text must meet 4.5:1 in light, dark and system modes, including hover and current states. Keep rail text on its normal surface when using just a dot. Identify Primary through grouping and shape as well as colour. In forced colours, use system text, link, canvas and focus colours with a visible outline. Verify at least 3:1 wherever an indicator or boundary conveys interaction or state. [Contrast calculation](../../../src/Support/BrandPalette.php) · [WCAG text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [WCAG non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

## 3. Optional guest landing page

**The populated-catalogue baseline passed.** On the unmodified Release 3 application, a signed-out visitor started at Boards, opened Explore → Tags, chose Accessibility, narrowed to Keyboards, opened a matching public topic, returned to the same intersection, then followed Boards. The isolated fixture contained eight public tags and two guest-visible Accessibility topics. Chromium and WebKit each completed the route at 320 px with JavaScript off and at 390 px with JavaScript on. All four runs fit the viewport. The catalogue and narrowing links each met the 44 px target. This establishes the baseline for ADR 0062. Repeat the journey with the promoted rail before shipping the setting. [Guest browser results](../../evidence/tag-taxonomy-baseline/guest-phone.json) · [390 px catalogue](../../evidence/tag-taxonomy-baseline/catalogue-390.png) · [320 px intersection](../../evidence/tag-taxonomy-baseline/intersection-320.png)

Add an independent **Public home** setting to Admin → General through `AdminSettingsService`. Offer **Boards** (default) and **Discussions**. Store the allowlisted value in the existing settings store. Give it a dedicated audited POST, with CSRF, the admin write gate and 422 recovery. Missing or invalid stored values resolve to Boards.

With Discussions selected, a guest’s query-free `GET /` receives a temporary 302 to `/discussions` with `Cache-Control: private, no-store`. The brand link remains the site entry point. Explicit **Boards** links, including the current topbar route, must point to `/?pane=boards` so the directory is always reachable. Existing root queries, including `pane`, `sort`, `peek` and catalogue searches, continue through the directory handler. Signed-in direct visits to `/` retain their directory behavior. The default sign-in destination remains `/inbox` and an explicit local return destination still wins. The unfiltered Discussions route works with tagging disabled. Switching back to Boards takes effect on the next guest visit. [Home controller](../../../src/Controller/HomeController.php) · [Topbar](../../../templates/partials/topbar.php) · [Admin settings service](../../../src/Service/AdminSettingsService.php)

## Delivery and acceptance

1. **Schema and curation.** Exercise fresh, upgraded and partially applied schemas, then rerun the migration. Check default values on existing tags and old-style inserts. Cover admin validation, omitted fields, restricted writes and merge/alias behavior with PHPUnit.
2. **Hierarchy and discovery.** Cover empty and mixed catalogues, sort ties, a followed Primary, the global flag, and zero-count public tags. Compare guest, member and admin counts across public, private, hidden and tags-off boards. Recheck canonical intersections, saved feeds and digest payloads. In Chromium and WebKit, exercise 320, 390 and 1440 px, Large text, an 80-character label, keyboard focus, and native navigation. Check forced colours on a supporting engine, actual rendered contrast, active package themes, and 44 px phone targets.
3. **Public home.** After the hierarchy journey passes, cover both setting values and both viewer states. Exercise bare `/`, explicit Boards, deep links, sign-in returns, disabled tags and switching back. The taxonomy and rail can ship independently of the setting.
4. **Release candidate.** Update the product, schema, admin and member specs as applicable. Build Forum assets from their sources with the verified Release 3 asset pin, run generated-asset and Worker checks, full PHPUnit and focused Playwright, and record the candidate evidence under the existing release contract. [ADR 0051](../../adr/0051-simpler-release-contract.md)
