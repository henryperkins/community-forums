# Fluent Icon Gaps and Icon Catalogue Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the places where the forum breaks ADR 0060's icon rule, replace the typed characters that do an icon's job, and generate an icon catalogue from the registry.

**Architecture:** Every icon stays a registry entry in `resources/icons/icons.json` drawn by `templates/partials/icon.php` or the composer's `actionIcon()`. Three new names (`search-empty`, `seconded`, `minus`) follow the `board-empty` precedent. A new dependency-free build script reads the registry and writes one static catalogue page.

**Tech Stack:** PHP 8.2+, PHPUnit 11, MariaDB, plain CSS built by `bin/build-forum-css.php`, Vite asset build, Playwright 1.61 browser evidence.

**Spec:** `docs/superpowers/specs/2026-12-12-fluent-icon-gaps-design.md`

## Global Constraints

- Artwork comes only from `@fluentui/svg-icons` 1.1.341, pinned in `resources/icons/fluent/`. No package, sprite or CDN.
- Templates draw through `partials/icon`; `public/assets/composer.js` through `actionIcon()`. `createElementNS(` appears exactly twice in `composer.js`.
- No inline style or script in an application page (strict CSP).
- Accessible names do not change. The partial marks icons `aria-hidden`.
- Edit `resources/forum/` and `resources/icons/` only; never hand-edit `public/assets/*.css`, `public/assets/dist/`, `config/assets.json` or `src/Support/IconSet.php`.
- Build order: `php bin/build-icons.php`, `php bin/build-forum-css.php`, `npm run build`. Do not run `npm run assets:record-release`.
- New CSS is token-first (`--icon-size`, `--space-1`, `--text-faint`).
- The Members console disclosures keep ADR 0024's `+`/`−` anatomy.
- PHPUnit is strict: every test asserts, no output, no warnings.
- Commit messages are imperative sentences with a body, ending with the session's attribution lines.

## Review Focus

1. **Larger icons.** With `data-icon-size="large"` the changed controls draw 20px artwork and nothing overflows. Pinned in Task 6's browser spec.
2. **JavaScript off.** The Members console disclosures show Add when closed and Subtract when open with scripts disabled. Pinned in Task 6.
3. **Long tag names at 320px.** A remove chip and a related-tag link with a long name keep their icon beside the text and cause no document overflow. Pinned in Task 6.
4. **Dark register.** The new icons inherit `currentColor` in the dark theme; none is stroked or invisible. Pinned in Task 6.
5. **A one-size name at either setting.** `seconded` and `search-empty` return the same artwork for `standard` and `large`. Pinned in Task 1's unit test.

---

### Task 1: Search state marks and Seconded draw artwork made for their size

**Files:**
- Create: `resources/icons/fluent/search_28_regular.svg` (byte copy from the 1.1.341 release)
- Modify: `resources/icons/icons.json`, `templates/search.php` (lines 117 and 124), `templates/partials/reaction_face.php`
- Regenerate: `src/Support/IconSet.php`
- Test: `tests/Unit/Support/IconsTest.php`, `tests/Integration/Core/AppSearchTest.php`, `tests/Integration/Core/AppImladrisFidelityHighImpactTest.php`, `tests/Integration/Core/AppReactionTest.php`

**Interfaces:**
- Produces: registry names `search-empty` (`{"fluent": "search", "sizes": [28]}`) and `seconded` (`{"fluent": "checkmark", "sizes": [20]}`).

- [ ] **Step 1: Write the failing tests**

In `IconsTest::test_single_size_artwork_is_drawn_at_either_setting`, extend the map to
`['commend-star' => 20, 'heart' => 20, 'surprised' => 20, 'seconded' => 20, 'inbox' => 28, 'board-empty' => 28, 'search-empty' => 28]`.
In `AppSearchTest` (line 311) expect `icon-search-empty search-state-icon`. In `AppImladrisFidelityHighImpactTest` (line 251) expect `icon-search-empty search-state-icon`. In `AppReactionTest` (line 218) expect `icon-seconded` and assert `icon-check` is absent from that reaction's markup.

- [ ] **Step 2: Run them and see them fail**

Run: `vendor/bin/phpunit tests/Unit/Support/IconsTest.php tests/Integration/Core/AppSearchTest.php tests/Integration/Core/AppImladrisFidelityHighImpactTest.php tests/Integration/Core/AppReactionTest.php`
Expected: failures naming `seconded`, `search-empty`, `icon-search-empty`, `icon-seconded`.

- [ ] **Step 3: Implement**

Add the two registry entries (`search-empty` beside `board-empty`; `seconded` after `flame`). Copy the pinned source. In `search.php` both state marks take `'name' => 'search-empty'`; in `reaction_face.php` `'💯' => 'seconded'`. Run `php bin/build-icons.php`.

- [ ] **Step 4: Run the tests and see them pass**

Same command. Expected: OK. `php bin/build-icons.php --check` prints `Icon set is current.`

- [ ] **Step 5: Commit** (`Draw search state marks and Seconded from artwork made for their size`)

### Task 2: The single New topic trigger draws Comment Add

**Files:**
- Modify: `templates/partials/create_control.php` (line 14)
- Test: `tests/Integration/Core/AppCreateMenuTest.php`, `tests/Unit/Support/IconsTest.php`

- [ ] **Step 1: Write the failing tests**

`AppCreateMenuTest::test_the_single_new_topic_trigger_draws_comment_add_and_the_new_menu_add`: with `features.dms` false, every `a[@data-create-trigger]` on `/` contains one `svg` whose class contains `icon-new-topic` and none containing `icon-plus`; with Messages on, every `summary[@data-create-trigger]` contains `icon-plus` and no `icon-new-topic`.
`IconsTest::test_new_topic_controls_draw_comment_add`: in `create_control.php`, the line holding `aria-label="New topic"` names `'new-topic'`, and the line holding `New topic or message` is followed by a `'plus'` icon.

- [ ] **Step 2: Run and see them fail** (`vendor/bin/phpunit tests/Integration/Core/AppCreateMenuTest.php tests/Unit/Support/IconsTest.php`)

- [ ] **Step 3: Implement** — change the one name on line 14.

- [ ] **Step 4: Run and see them pass**

- [ ] **Step 5: Commit** (`Draw Comment Add on the single New topic trigger again`)

### Task 3: Tag chips and related tags draw Dismiss and Add

**Files:**
- Modify: `templates/search.php` (line 63), `templates/partials/discussion_list.php` (line 88), `public/assets/composer.js` (the chosen-tag chip, near line 5479), `resources/forum/discovery.css`
- Test: `tests/Integration/Core/AppSearchTest.php`, `tests/Integration/Core/AppDiscussionIntersectionTest.php`, `tests/Unit/Support/IconsTest.php`

- [ ] **Step 1: Write the failing tests**

`IconsTest::test_no_typed_character_does_an_icons_job`, two assertions here and a third in Task 4, each collecting offenders into a list compared with `[]`:
1. Templates: no match of `~aria-hidden="true">\s*[+×✕✖−–-]\s*</span>~u`, and no `×` or `✕` immediately before `</a>` or `</button>` (allowing whitespace).
2. Scripts (`public/assets/*.js`): no `×`, `✕` or `✖`.

`AppSearchTest`: a search with a chosen tag renders its chip link with an `svg` of class `icon icon-x`, the tag name, and no `×`; its `aria-label` is still `Remove <name>`.
`AppDiscussionIntersectionTest`: each `a[@data-related-tag]` holds one `svg` whose class contains `icon-plus`, still holds the `sr-only` text `Add `, and holds no `+` text node.

- [ ] **Step 2: Run and see them fail**

- [ ] **Step 3: Implement**

`search.php`: replace the typed ` ×` with the `x` partial after the name. `discussion_list.php`: replace the `+` span with the `plus` partial. `composer.js`: `createTextNode(label(box))` then `chip.appendChild(actionIcon('x'))`. `discovery.css`: `.discussion-related-tag > .icon` aligned to the text with `margin-inline-end: var(--space-1)`; exact alignment settled in Task 6's browser pass.

- [ ] **Step 4: Run and see the template and script assertions pass**

- [ ] **Step 5: Commit** (`Draw Dismiss and Add on tag chips and related tags`)

### Task 4: Members console disclosures draw Add and Subtract; dead compose rules go

**Files:**
- Create: `resources/icons/fluent/subtract_16_regular.svg`, `resources/icons/fluent/subtract_20_regular.svg`
- Modify: `resources/icons/icons.json`, `templates/admin/users.php` (line 75), `templates/admin/user_record.php` (line 334), `resources/forum/application/shell-and-features.css`, `resources/forum/writing.css` (line 166), `tests/browser/members-console.spec.ts`
- Regenerate: `src/Support/IconSet.php`, `public/assets/{forum-base,app,forum-theme}.css`
- Test: `tests/Integration/Admin/AdminUserBulkTest.php`, `tests/Integration/Admin/AppAdminUserRecordTest.php`, `tests/Unit/Support/IconsTest.php`

**Interfaces:**
- Produces: registry name `minus` (`{"fluent": "subtract", "sizes": [16, 20]}`), placed after `plus`.

- [ ] **Step 1: Write the failing tests**

`AdminUserBulkTest` and `AppAdminUserRecordTest`: the disclosure's `summary` contains its label followed by exactly one `icon-plus` and one `icon-minus`, in that order.
`IconsTest::test_no_typed_character_does_an_icons_job` gains its third assertion. Stylesheets (`resources/forum/**/*.css`, comments stripped): no `content:` whose first string is one of `+ - − × ✕ ▸ ▾ ▴ ▹ ▿`.

- [ ] **Step 2: Run and see them fail**

- [ ] **Step 3: Implement**

Both summaries become `<summary><span>Label</span>` + `plus` partial + `minus` partial + `</summary>`. Add the registry entry and sources; run `php bin/build-icons.php`. In `shell-and-features.css` delete the two `summary::after` rules and their comment, and add:

```css
/* The glyph is decoration: both marks are aria-hidden, and the disclosure
   already announces expanded/collapsed (ADR 0024). One shows at a time. */
.member-directory-advanced-filters > summary > .icon,
.member-record-restrict > summary > .icon { flex: none; margin-inline-start: auto; color: var(--text-faint); }
:is(.member-directory-advanced-filters, .member-record-restrict) > summary > .icon-minus,
:is(.member-directory-advanced-filters, .member-record-restrict)[open] > summary > .icon-plus { display: none; }
:is(.member-directory-advanced-filters, .member-record-restrict)[open] > summary > .icon-minus { display: block; }
```

Delete `.compose-details-summary::before`, `.compose-details-section[open] > summary::before` and `.writing-form .compose-details-summary::before`. Run `php bin/build-forum-css.php`.
In `members-console.spec.ts` replace the two `::after` content assertions: closed, `.icon-plus` is visible and `.icon-minus` hidden; after Enter, the reverse. The accessible-name assertion stays.

- [ ] **Step 4: Run and see them pass**, including all of `IconsTest` and `php bin/build-forum-css.php --check`

- [ ] **Step 5: Commit** (`Draw the Members console disclosure glyph with Fluent Add and Subtract`)

### Task 5: Icon catalogue generated from the registry

**Files:**
- Create: `resources/icons/catalogue.json`, `bin/build-icon-catalogue.php`, `docs/design-system/icon-catalogue.html` (generated), `tests/Unit/Support/IconCatalogueTest.php`
- Modify: `composer.json` (scripts `build:icon-catalogue`, `check:icon-catalogue`), `resources/icons/README.md`

**Interfaces:**
- `catalogue.json`: `{"groups": [{"title": string, "icons": {"<name>": "<one-line job>"}}], "stylesheets": {"public/assets/app.css": ["flash-success", "flash-error"]}}`.
- `php bin/build-icon-catalogue.php [--check]`: exit 0 and `Icon catalogue is current.` / `Built icon catalogue: N icons.`; exit 1 with a message naming the fault.

- [ ] **Step 1: Write the failing test**

`IconCatalogueTest`:
- `test_the_catalogue_is_current`: runs the script with `--check`, expects status 0.
- `test_every_icon_is_listed_once_with_a_job`: every `Icons::names()` entry appears in exactly one group with a non-empty job; no group names an unknown icon.
- `test_the_page_shows_every_icon_and_carries_no_date`: the HTML holds one `data-icon="<name>"` row per name, the string `@fluentui/svg-icons 1.1.341`, and no `\d{4}-\d{2}-\d{2}` date.

- [ ] **Step 2: Run and see it fail**

- [ ] **Step 3: Implement**

The script is dependency-free like `bin/build-icons.php`. It fails when a registry name is missing from the catalogue, the catalogue names an unknown icon, a listed stylesheet icon's path data is absent from that stylesheet, or nothing draws a name. "Drawn in" comes from the same sources `IconsTest::namesDrawn()` reads: literal names and `'icon' =>` keys in templates, the reaction map, `$railIcon`, the appearance previews, `NotificationPresenter::ICONS`, the registry's `scripts`, and the catalogue's `stylesheets`. The page takes its palette from `resources/forum/tokens.css` (light and dark), embeds each artwork once as a `<symbol>`, and lists each icon at every size and style it is drawn from. It embeds no date or commit.

- [ ] **Step 4: Run and see it pass**; open the page once and fix what it shows

- [ ] **Step 5: Commit** (`Generate an icon catalogue from the registry`)

### Task 6: Browser evidence

**Files:**
- Create: `tests/browser/fluent-icon-gaps.spec.ts`, `tests/browser/fluent-icon-gaps-fixture.php` if seed data lacks a tag or reaction the spec needs, `docs/evidence/fluent-icon-gaps-2026-12-12/README.md` and captures
- Modify: CSS values from Task 3 if the browser shows a misalignment (then rebuild)

- [ ] **Step 1: Build assets** — `php bin/build-forum-css.php && npm run build`; `npm run check:assets` passes.

- [ ] **Step 2: Write the spec** — desktop 1280 × 800 and mobile 390 × 844, standard and larger icons, light and dark:
  - the single New topic trigger with Messages off draws `icon-new-topic` at the icon size;
  - the search page's state marks are 30px from a `0 0 28 28` viewBox;
  - Seconded is 18px from a `0 0 20 20` viewBox, like its neighbours;
  - a search remove chip and a composer remove chip draw `icon-x`, keep the name `Remove <tag>`, and hold no `×`;
  - a related tag draws `icon-plus` and keeps the name `Add <tag> · N topics` as before;
  - both Members console disclosures: Add closed, Subtract open, by keyboard and with JavaScript off; accessible names `More filters` and `Suspend or ban`;
  - at 320px with a long tag name: no document overflow; the icon sits on the name's line;
  - every changed icon has `fill` other than `none` and no stroke.

- [ ] **Step 3: Run** the new spec, `members-console.spec.ts`, `fluent-icons.spec.ts`, `fluent-icons-complete.spec.ts` and `composer-taxonomy-release-b.spec.ts` on a freshly prepared private database. Record results and captures.

- [ ] **Step 4: Commit** (`Record browser evidence for the Fluent icon gaps`)

### Task 7: Records

**Files:**
- Modify: `docs/adr/0060-fluent-system-icons-and-icon-size.md` (new `## Follow-up (2026-12-12)`), `.impeccable/design-full.md` (§Icons; the compose-page line), `.impeccable/design.json` (iconography), `CHANGELOG.md`, `docs/superpowers/README.md`, `AGENTS.md` (one clause naming `composer build:icon-catalogue`)

- [ ] **Step 1: Write the records** from the design's Records section and the evidence README.
- [ ] **Step 2: Commit** (`Record the Fluent icon follow-up`)

### Task 8: Final candidate

- [ ] **Step 1:** `php bin/build-icons.php --check && php bin/build-forum-css.php --check && php bin/build-icon-catalogue.php --check && npm run check:assets`
- [ ] **Step 2:** `vendor/bin/phpunit` once on the final tree; compare any failure with `main`.
- [ ] **Step 3:** Review the whole diff against the design.
- [ ] **Step 4:** Push `fix/fluent-icon-gaps`; publish `docs/design-system/icon-catalogue.html` over the icon-set page.
