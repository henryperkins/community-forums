# Icons in place of repeated words, release 4 (the operator console): implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every area link in the operator console leads with the mark the forum already gives the same idea, in the wide area tier and in the phone's Admin areas menu; and two leftovers from releases 2 and 3 are closed: the branding page's sample board row and pill draw the marks members see, and a guest's Status history in a topic's header loses the browser's triangle that sat beside its chevron.

**Architecture:** Each area in `templates/admin/_console.php` gains an `'icon'` entry, written as a keyed literal so `IconsTest` and the catalogue builder see it, and `templates/admin/_area_links.php`, which both responsive menus already share, draws it as a `.label-mark` before the label. Marks beside labels reuse release 2's `.label-mark`. The branding preview draws the real `partials/board_mark` and `partials/topic_status_chip`. The Status history fix is CSS on the header's copy alone.

**Tech Stack:** PHP 8.2+ templates, the Forum CSS builder (`resources/forum/` to `public/assets/*.css`), Vite asset build (`npm run build`), Fluent icons through `resources/icons/` and `bin/build-icons.php`, PHPUnit, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-12-icons-in-place-of-text-design.md` (The rule, item 2; The marks; Releases 2 to 4, item 4: "The operator console. A mark beside each area link."). Releases 1 to 3 are recorded in ADR 0072.

## Global Constraints

- **A navigation or menu item gets its mark beside its label. The label stays** (spec, The rule 2). No label leaves navigation (scope B).
- **One mark per idea**, from the table below. Registry names follow ADR 0060 item 3. A name enters `icons.json` in the task whose template first draws it: `bin/build-icons.php` refuses an unreferenced source file, and `IconsTest` refuses a name nothing draws.
- Every mark this release adds is decorative (`aria-hidden`, the partial's default) and sits beside its word: no accessible name changes.
- Marks beside a label take `.label-mark` and follow `--icon-size` (16 px, or 20 px under Larger icons). The sample pill's mark is `1em`, as on a topic row.
- No content is printed twice for a breakpoint.
- Targets stay: the phone menu's rows and trigger at least 44 px tall; the wide tier keeps its 34 px items. Nothing scrolls sideways at 320, 390, 768 or 1440 px, and the wide tier scrolls at no width where it fits today.
- Icons only through `partials/icon` and the registry. Artwork from `@fluentui/svg-icons` 1.1.341: `https://cdn.jsdelivr.net/npm/@fluentui/svg-icons@1.1.341/icons/<slug>_<size>_regular.svg`, sizes 16 and 20.
- Styles are edited in `resources/forum/` and built; generated files are never hand-edited. The intended rules are stated below, before any style is edited.
- Commands in a root container: `vendor/bin/phpunit …` (not `composer test`), `php bin/build-forum-css.php`, `php bin/build-icons.php`, `php bin/build-icon-catalogue.php`, `npm run build`, `npm run check:assets`.
- Browser specs run from `tests/browser` with an uncommitted wrapper config that sets `use.launchOptions.executablePath: '/opt/pw-browsers/chromium'`, with `RB_EVIDENCE_DIR` set and `--trace off`.

## The marks

| Area (its heading) | Mark (Fluent) | Registry name |
|---|---|---|
| Overview (Admin console) | Grid | `overview` (new) |
| Moderation (Queues & anti-abuse) | Shield | `shield` |
| Content (Boards & tags) | Number Symbol | `boards` |
| People (Roles & capabilities) | Person Key | `roles` (new) |
| Members (Members & invitations) | People | `users` |
| Appearance (Branding & themes) | Weather Sunny | `sun` |
| Notifications (Email & announcements) | Alert | `bell` |
| Integrations (Tokens, webhooks & sign-in) | Plug Connected | `integrations` (new) |
| Packages (Packages & registries) | Box | `packages` (new) |
| Features (Features & badges) | Toggle Right | `features` (new) |
| Settings (General & intelligence) | Settings | `settings` |
| Branding preview: the sample board row | Number Symbol | `number-symbol` (through `partials/board_mark`) |
| Branding preview: the sample Decision pill | Gavel | `decision` (through `partials/topic_status_chip`) |

## Rulings made while planning (my calls; list them in the pull request)

1. **Six areas take the mark the member side already gives their idea**: Moderation the shield (the settings rail's Moderation), Content the boards mark (its heading is "Boards & tags" and its first tab "Boards & categories"), Members the people mark (Connections, a group's members), Appearance the sun (the settings rail's Appearance), Notifications the bell (the top bar, the account menu and the settings rail, so the console bar shows the bell twice, as the settings page does) and Settings the gear. **Five have no counterpart and get new names**: Overview the Grid; People the Person Key, since that area holds roles and capabilities, not the member list; Integrations the Plug Connected; Packages the Box; Features the Toggle Right, for its feature flags.
2. **Both responsive menus draw the marks** from the one `admin/_area_links` partial, so they cannot drift. A disabled area draws its mark in its own faded ink; its note for screen readers stays.
3. **The phone menu's trigger keeps its words**, as release 2 ruled for the Inbox view menu's trigger; its chevron is unchanged.
4. **The wide tier hides its marks below 1,280 px, and below 1,366 px under Larger icons.** Measured on the local console with every area enabled, the labels end at 1,003 px today and at 1,223 px with 16 px marks and a 4 px gap, so marks at every width would make the tier scroll from about 1,260 px down, where today it fits down to about 1,040 px, and put Features, Packages and Settings off-edge at common laptop widths. The top bar already drops its account icon below 1,280 px. The phone menu, at 860 px and below, always draws them.
5. **The section tabs keep their words.** The spec marks the area links only, and most tabs (Permission simulator, Registry trust, General & registration) name a task with no settled mark.
6. **The current area's mark keeps Regular artwork** and takes the item's ink, as the rail's current row does (release 2, ruling 5).
7. **Carried from releases 2 and 3: the branding preview draws the members' marks.** Its sample board row draws `partials/board_mark` for a public board and its sample pill draws `partials/topic_status_chip` for `decision_made`, so the preview shows what members see.
8. **Carried from release 3's live check: a guest's Status history drops the browser's triangle.** Above 860 px the summary is a list item, so the browser draws its triangle before the words while the set's chevron follows them (older than release 3: the same with release 2's styles). The header's copy now draws no triangle and turns its chevron down when open, as the header's other disclosures do. Topic tools' copy is unchanged.

## Intended style rules

Stated before any style is edited, as AGENTS.md asks.

- Wide tier: `.admin-tier-item { display: inline-flex; align-items: center; gap: var(--space-1); }`; its mark is a `.label-mark` at `--icon-size`. `@media (max-width: 1279px) { .admin-tier-item > .label-mark { display: none; } }` and `@media (max-width: 1365px) { html[data-icon-size="large"] .admin-tier-item > .label-mark { display: none; } }`. The items keep their 34 px height and their padding.
- Phone menu: `.admin-area-item { gap: var(--space-2); }` inside the existing 860 px block; the rows keep `min-height: 44px`. The trigger's rule `.admin-area-menu > summary .icon` reaches only the trigger's chevron, as today.
- A disabled area's mark takes the item's ink: `.is-disabled` joins release 2's list `:is(.is-active, [aria-current="page"], .is-empty, .is-locked) > .label-mark { color: inherit; }`, whose comment already names "receding" items.
- Branding preview: `.brand-preview-content` joins the row pill rule `:is(.discussion-headline, .thread-row-chips, .thread-row-status) .chip > .icon` in `theme.css`, so the sample pill's mark is `1em`. The sample rail row takes the real rail row's rules unchanged.
- A guest's Status history, in `theme.css` beside the header disclosures: `.thread-head > .thread-status-history > summary { display: flex; align-items: center; gap: var(--space-1); list-style: none; }`, its `::-webkit-details-marker` hidden, and `.thread-head > .thread-status-history[open] > summary > .topic-tools-chevron { transform: rotate(90deg); }`. The `.linkbtn` colour, underline and phone minimum height stay.
- No new tokens.

## Review Focus

1. **A wide window between 1,040 and 1,279 px.** The tier shows every label without scrolling, as today; from 1,280 px the marks show and the tier still fits; under Larger icons the same holds from 1,366 px. Test in Task 5 ("the tier's room").
2. **An area whose every tab is switched off.** It stays a span with its note, leads with its mark in the item's faded ink in both menus, and links nowhere. Tests in Task 2 (markup) and Task 5 (ink).
3. **A board moderator on a queue.** The tier offers Moderation alone, with the shield, and no admin-only area or tab. Test in Task 2.
4. **The phone menu at 320 and 390 px, with and without JavaScript.** It opens natively; every row leads with its mark and stays at least 44 px tall; nothing scrolls sideways; opening turns the trigger's chevron and no row's mark. Test in Task 5.
5. **A guest opening Status history at 1,440 px, and Topic tools' copy.** No triangle before the words, the chevron turns down when open, the summary stays at least 44 px tall at 390 px, and in Topic tools the chevron keeps the row's end. Test in Task 4.

---

### Task 1: Record the live asset release

Release 3 merged as `408c1a5` and the live site has served its asset release `2af0dfaf0fd4f829` since 15:19 UTC on 2026-12-13. `config/assets.json` does not list it under `deployedReleases` yet, so the next deployment would drop its files (ADR 0041). The record command only works while the sources still build that version, so this runs first, on a clean tree at `408c1a5`.

**Files:**
- Modify: `config/assets.json`, `public/assets/dist/` (generated)

- [ ] **Step 1:** For every file of release `2af0dfaf0fd4f829` in `config/assets.json`, fetch its URL from `https://forum.candidary.online` and compare its SHA-256 with the manifest's. Expected: every file answers 200 with the manifest's hash, and the live home page links the release's stylesheets.
- [ ] **Step 2:** Run `npm run assets:record-release -- 2af0dfaf0fd4f829`, then `npm run check:assets`. Expected: "Recorded deployed asset release 2af0dfaf0fd4f829." and "Generated assets and manifest are current."; `deployedReleases` is `2af0dfaf0fd4f829`, `ea6a752177bd597b`, `0202792f3c1cd9c2`.
- [ ] **Step 3:** Commit `config/assets.json` and `public/assets/dist`.

### Task 2: Marks beside the console's area links

**Files:**
- Modify: `templates/admin/_console.php` (the `$areas` map and `$tierEntries`), `templates/admin/_area_links.php`
- Modify: `resources/icons/icons.json`, `resources/icons/catalogue.json`, `resources/icons/fluent/` (`grid`, `person_key`, `plug_connected`, `box`, `toggle_right`, each `_{16,20}_regular.svg`); generated `src/Support/IconSet.php`, `docs/design-system/icon-catalogue.html`
- Modify: `resources/forum/components.css` (the tier item), `resources/forum/application/shell-and-features.css` (the phone menu and the `.label-mark` list), generated CSS and assets
- Test: `tests/Integration/Admin/AppConsoleMarksTest.php` (new); `tests/Integration/Admin/AppAdminNavIaTest.php`, `tests/Integration/Core/AppAdminDashboardRemediationTest.php`, `tests/Integration/Core/AppImladrisFidelityTest.php` (their active-area assertions)

**Interfaces:**
- Produces: each `$areas` entry carries `'icon' => '<name>'` as a keyed literal, from the marks table; `$tierEntries[$key]['icon']` passes it on; `admin/_area_links` draws `partials/icon` with that name and `'class' => 'label-mark'` as the item's first child, before the label's text or, in a disabled item, before `.subnav-item-label`.
- Produces: registry names `overview` (`grid`), `roles` (`person_key`), `integrations` (`plug_connected`), `packages` (`box`), `features` (`toggle_right`), sizes 16 and 20, in the catalogue's "Admin console" group.
- Unchanged: the trigger (`summary[data-admin-current-area]`), the section tabs, the area order, labels, destinations and flag gates.

- [ ] **Step 1: Write the failing tests.** `AppConsoleMarksTest` extends `Tests\Support\TestCase` and queries with `DOMXPath` (helpers `dom()`, `only()`, `hasClass()` and `text()` as in `AppHeaderMarksTest`).
  - `test_every_area_link_leads_with_its_mark`: an admin on `/admin`. In `nav[@data-admin-tier]` and in `nav[@data-admin-mobile-areas]`, the eleven items, in order, each have as first element child an `svg` with classes `label-mark` and `icon-<name>` (Overview `overview`, Moderation `shield`, Content `boards`, People `roles`, Members `users`, Appearance `sun`, Notifications `bell`, Integrations `integrations`, Packages `packages`, Features `features`, Settings `settings`) and `aria-hidden="true"`, and the item's text is its label. Overview is `span.is-active[@aria-current="page"]`. The trigger holds one `svg`, `icon-chevron-down`, after its `span` (`Admin areas`) and `strong` (`Overview`); `nav.admin-tabs` holds no `svg`.
  - `test_a_disabled_area_keeps_its_mark_and_its_note`: with `package_registry` and `server_extensions` off, Packages in both menus is `span.is-disabled[@aria-disabled="true"][@data-destination="/admin/packages"]` whose children are `svg.label-mark.icon-packages`, `span.subnav-item-label` (`Packages`) and `span.subnav-item-note` (`Disabled until the feature flag is enabled`); the page holds no `href="/admin/packages"`.
  - `test_a_board_moderator_sees_the_moderation_mark_alone`: a board moderator (`BoardModeratorRepository::assign`) on `/mod/reports`: each menu holds one item, `span.is-active` reading `Moderation` and led by `svg.label-mark.icon-shield`, and one `label-mark` in all.
  - Update to the new contract, keeping what each pins: `AppAdminNavIaTest`'s active Overview, `AppAdminDashboardRemediationTest`'s active Settings and `AppImladrisFidelityTest`'s active Settings in both menus and its moderator's active Moderation each allow the item's mark, `<svg class="icon icon-<name> label-mark"[^>]*>.*?</svg>`, between the opening tag and the label.
- [ ] **Step 2:** Run the four files. Expected: the new tests and the four changed assertions fail (no marks).
- [ ] **Step 3:** Change the two templates. Fetch the five artworks, add the names to `icons.json` and their jobs to the catalogue's "Admin console" group ("Overview in the admin console's areas", and so on); add the console's areas to the jobs of `shield`, `boards`, `users`, `sun`, `bell` and `settings`; run `php bin/build-icons.php` and `php bin/build-icon-catalogue.php`.
- [ ] **Step 4:** Run the four files, `tests/Unit/Support/IconsTest.php`, `tests/Unit/Support/IconCatalogueTest.php` and `tests/Integration/Core/AppModQueueDiscoveryTest.php`. Expected: pass.
- [ ] **Step 5: Styles.** The tier, the phone menu and the `.label-mark` list, as stated above; then `php bin/build-forum-css.php` and `npm run build`.
- [ ] **Step 6:** Run `vendor/bin/phpunit tests/Unit/Core/ForumRuntimeAssetTest.php tests/Integration/Core/AppForumRuntimeTest.php` and look at `/admin` at 1440, 1280, 1279 and 390 px (menu open). Expected: tests pass; at 1440 and 1280 px each area leads with its muted mark and the current one with its own ink, at 1279 px the labels stand alone, and the phone rows line their labels up after the marks.
- [ ] **Step 7:** Commit.

### Task 3: The branding preview draws the members' marks

**Files:**
- Modify: `templates/admin/branding.php` (the sample rail row and the sample pill)
- Modify: `resources/forum/theme.css` (the row pill rule), `resources/icons/catalogue.json` (the jobs of `number-symbol` and `decision`); generated CSS, assets and catalogue
- Test: `tests/Integration/Admin/AppConsoleMarksTest.php`

**Interfaces:**
- Consumes: `partials/board_mark` (`visibility`) and `partials/topic_status_chip` (`status`), as releases 2 and 3 left them.
- Produces markup: the sample row is `<a class="board-rail-item is-active" …>{board_mark for public}<span class="board-rail-name">General discussion</span><span class="board-rail-unread" …>3</span></a>`; the sample pill is `partials/topic_status_chip` for `decision_made`, which prints `<span class="chip chip-decision_made">{decision}Decision</span>`.

- [ ] **Step 1: Write the failing test** `test_the_branding_preview_draws_the_members_marks`: an admin on `/admin/branding` (with `branding` on). In `nav.brand-preview-rail`, the one `a.board-rail-item` has as first element child `svg.label-mark.icon-number-symbol` with `aria-hidden="true"`, then `span.board-rail-name` reading `General discussion`; in `.brand-preview-content`, the one `span.chip.chip-decision_made` has as first element child `svg.icon-decision` and reads `Decision`.
- [ ] **Step 2:** Run it. Expected: fail.
- [ ] **Step 3:** Change the template; add the branding preview to the jobs of `number-symbol` and `decision`; build the catalogue.
- [ ] **Step 4:** Run `AppConsoleMarksTest`, `AppBrandingStyleTest`, `AppBrandingThemeTest`, `AppBrandingPaletteTest`, `AppImladrisFidelityTest` and `IconCatalogueTest`. Expected: pass.
- [ ] **Step 5: Styles.** The row pill rule, as stated above; build the CSS and the assets.
- [ ] **Step 6:** Look at `/admin/branding`'s preview at 1440 and 390 px, light and dark. Expected: the row's `#` sits before the name as in the real rail; the pill's gavel is `1em`, in the pill's ink.
- [ ] **Step 7:** Commit.

### Task 4: A guest's Status history

**Files:**
- Modify: `tests/browser/header-marks-fixture.php` (one status history row on the tally topic), `tests/browser/header-marks.spec.ts` (a new case)
- Modify: `resources/forum/theme.css` (beside the header disclosures), generated CSS and assets

**Interfaces:**
- Consumes: release 3's fixture contract; its `tally.path`.
- Produces: the fixture writes one `thread_status_history` row for the tally topic (previous `needs_answer`, new `open`, actor erestor), so a guest's header shows Status history while the topic stays open. Cleanup still takes the category away whole; the row goes with its topic.

- [ ] **Step 1: Write the failing test** in `header-marks.spec.ts`, *a guest's status history*: as a guest at 1440 px on the tally topic, `.thread-head > .thread-status-history > summary` computes `display: flex` and `list-style-type: none`, its last child is `svg.topic-tools-chevron`, and after a click the chevron's computed transform is a 90° turn; at 390 px (mobile project) the summary is at least 44 px tall. Signed in as erestor at 1440 px, Topic tools' Status history chevron still ends its row (its right edge within 1.5 px of the summary's content box).
- [ ] **Step 2:** Add the fixture row; run the case on both projects. Expected: the wide case fails on `display` (`list-item`); the phone and Topic tools checks pass.
- [ ] **Step 3: Styles.** The guest's Status history rules, as stated above; build the CSS and the assets.
- [ ] **Step 4:** Run the case and the rest of `header-marks.spec.ts` on both projects. Expected: pass.
- [ ] **Step 5:** Commit.

### Task 5: Browser evidence and the specs that pinned the old console

**Files:**
- Create: `tests/browser/console-marks-fixture.php`, `tests/browser/console-marks.spec.ts`
- Modify: any spec the run shows pinned to the old markup
- Create: `docs/evidence/icons-in-place-of-text-release-4/README.md` and screenshots

- [ ] **Step 1: Write the fixture** (model: `header-marks-fixture.php`, `setup` and `cleanup`, repeatable, refusing a database that is not `retroboards_e2e…`). Setup records the `features` setting as it found it and switches `package_registry` and `server_extensions` off; cleanup puts the recorded value back. Contract: `{"admin": "admin@retro.test", "disabled": "Packages"}`.
- [ ] **Step 2: Write `console-marks.spec.ts`** (model: `header-marks.spec.ts`; the spec checks its database before the fixture runs, as that one does):
  - *the marks*: signed in as the admin at 1440 px, the tier's eleven items lead with their marks, visible and 16 px, in order; Overview's mark has the item's colour and the others `--text-muted`.
  - *the tier's room*: at 1440 and 1280 px the marks show and the tier's `scrollWidth` is at most its `clientWidth`; at 1279 and 1100 px the marks are not displayed and the tier still fits; under Larger icons, at 1366 px the marks measure 20 px and the tier fits, and at 1300 px they are not displayed.
  - *a disabled area*: with the fixture's flags off, Packages' mark has the item's computed colour and the item's opacity is 0.55, at 1440 px and in the phone menu.
  - *the phone menu*: at 390 and 320 px, with and without JavaScript, the menu opens, every row leads with its visible mark, each row is at least 44 px tall, labels start at one offset, nothing scrolls sideways, and the trigger's chevron turns while no row's mark does.
  - *the branding preview*: at 1440 px the sample row's mark sits before its name, and the sample pill's mark is `1em` of the pill's font.
  - Screenshots, light and dark: the tier at 1440, 1280 and 1100 px; the phone menu open at 390 px; the branding preview at 1440 px. With the header-marks case: a guest's Status history at 1440 px, closed and open.
- [ ] **Step 3:** Prepare the browser database, run the fixture's setup and the new spec on both projects, then its cleanup. Fix the product for any real defect.
- [ ] **Step 4:** Run the specs that touch the console and the topic header on both projects: `admin-dashboard`, `content-console`, `mod-console`, `branding-revisions`, `branding-styles`, `admin-appearance-followup`, `a11y`, `header-marks`, `nav-marks`, `fluent-icons`, `fluent-icons-complete`, `topic-tools`, `thread-view-study`, `gate-a`. Expected: pass, or fail as they do on `main` (compare with a `main` worktree and by failure signature, not by eye). Change an old assertion only where this release changed the contract, and name it in the evidence README.
- [ ] **Step 5:** Write the evidence README (what ran, where, what was measured, failures shared with `main`) and before-and-after pictures against `main`; commit it with the screenshots, the fixture and the specs.

### Task 6: Records and the release check

**Files:**
- Modify: `docs/adr/0072-icons-in-place-of-repeated-words.md`, `ADMIN.md` (§9.2), `docs/superpowers/specs/2026-12-12-icons-in-place-of-text-design.md`, `CHANGELOG.md`, `.impeccable/design-full.md`, `.impeccable/design.json`, `docs/superpowers/README.md`

- [ ] **Step 1:** ADR 0072: add a "Release 4: the operator console" section (the area marks and why the wide tier hides them below 1,280 px, the branding preview, a guest's Status history) and what it amends: ADR 0060 item 3's set, which gains `overview`, `roles`, `integrations`, `packages` and `features`, and the console's area tier in ADMIN.md §9.2 as amended by ADR 0024. Link the plan and the evidence, and point the release 1 paragraph forward to releases 3 and 4. In ADMIN.md §9.2 item 2 add one sentence: each area leads with its mark (ADR 0072), which the desktop row leaves out below 1,280 px, or 1,366 px under Larger icons, rather than scroll; the version log is left as recent edits left it.
- [ ] **Step 2:** In the spec's marks table add the five areas' new names, and point "Releases 2 to 4" item 4 at this plan.
- [ ] **Step 3:** Add the CHANGELOG entry under `[Unreleased]`; in `design-full.md`, say that the console's area links lead with their marks, hidden in the wide tier where they would make it scroll; extend `design.json`'s icon treatment the same way; add the plan's row to `docs/superpowers/README.md`.
- [ ] **Step 4:** Run `php bin/build-forum-css.php --check`, `php bin/build-icons.php --check`, `php bin/build-icon-catalogue.php --check`, `npm run check:assets` and `git diff --check`, then the full suite once: `vendor/bin/phpunit`. Expected: all current; the suite passes.
- [ ] **Step 5:** Commit, push the branch and open a draft pull request that lists the planning rulings, the build rulings and any deferred minors.
