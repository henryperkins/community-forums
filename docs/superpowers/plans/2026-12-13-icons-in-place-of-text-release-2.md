# Icons in place of repeated words, release 2 (navigation and menus): implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every item in the board rail and its phone drawer, the New menu, the Inbox's menus and the profile tabs carries one mark beside its label, and a private or hidden board in the rail is told by its lock or eye-off instead of a word pill.

**Architecture:** Marks come from the registry through `partials/icon`, and one class, `.label-mark`, styles every mark that sits beside a label: muted ink, or the item's own ink when it is current, selected, receding or locked. One new partial, `partials/board_mark`, draws a board's leading mark for the rail, its personal folders and the compose picker. The Inbox keeps its scope-to-mark vocabulary in `InboxView::ICONS`, beside its labels. The row menu's read toggle carries the mark for each of its two states and shows one, so `app.js` can switch it when a preview marks the topic read.

**Tech Stack:** PHP 8.2+ templates, the Forum CSS builder (`resources/forum/` to `public/assets/*.css`), Vite asset build (`npm run build`), Fluent icons through `resources/icons/` and `bin/build-icons.php`, PHPUnit, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-12-icons-in-place-of-text-design.md` (The rule, item 2; The marks; Releases 2 to 4, item 2). Release 1's record is ADR 0072.

## Global Constraints

- **A navigation or menu item gets its mark beside its label. The label stays** (spec, The rule 2). Sort choices stay words. The top bar's route labels stay as ADR 0071 has them.
- **One mark per idea**, from the table below. Registry names follow ADR 0060 item 3. A name enters `icons.json` in the task whose template first draws it: `bin/build-icons.php` refuses an unreferenced source file, and `IconsTest` refuses a name nothing draws.
- A mark beside a label is decorative (`aria-hidden`, the partial's default), comes first in its item and follows `--icon-size` (16 px, or 20 px under Larger icons). A mark that replaces a word, a private or hidden board's access, is named: `role="img"`, and `aria-label` and `title` set to the word from `label_text()`.
- No content is printed twice for a breakpoint. The read toggle's two marks are one per state, and only one is shown.
- Targets, widths and heights stay: rail rows 44 px tall and the rail 240 px wide; menu rows 44 px tall and menus `20rem` wide; the profile strip wraps on a phone as it does today. (Corrected 2026-12-13: this line first said the strip scrolls; it wraps on `main` too, see the release 2 evidence.)
- Icons only through `partials/icon` and the registry. Artwork from `@fluentui/svg-icons` 1.1.341: `https://cdn.jsdelivr.net/npm/@fluentui/svg-icons@1.1.341/icons/<slug>_<size>_<style>.svg`.
- Styles are edited in `resources/forum/` and built; generated files are never hand-edited. The intended rules are stated below, before any style is edited.
- Commands in a root container: `vendor/bin/phpunit …` (not `composer test`), `php bin/build-forum-css.php`, `php bin/build-icons.php`, `php bin/build-icon-catalogue.php`, `npm run build`, `npm run check:assets`.
- Browser specs run from `tests/browser` with an uncommitted wrapper config that sets `use.launchOptions.executablePath: '/opt/pw-browsers/chromium'`, with `RB_EVIDENCE_DIR` set and `--trace off`.

## The marks

| Where | Mark (Fluent) | Registry name |
|---|---|---|
| Rail: Discussions. Profile: Topics | Comment Multiple | `discussions` (new; the artwork `boards` drew) |
| Rail: Boards. Settings rail: Boards | Number Symbol, Filled for the settings rail's current section | `boards` (artwork changes) |
| Rail: Tags, a followed tag | Tag | `tag` |
| Rail: Connections. Profile: Connections | People | `users` |
| Rail: a public board | Number Symbol | `number-symbol` |
| Rail: a private board | Lock Closed, named "Private" | `lock` |
| Rail: a hidden board. Inbox: Hide from Inbox | Eye Off, named "Hidden" in the rail | `hidden` (new) |
| Rail: a saved feed | Filter | `saved-feed` (new) |
| Rail: a primary tag | its tone dot, unchanged | — |
| New menu: New topic | Comment Add | `new-topic` |
| New menu: New message | Chat Add | `new-message` (new) |
| Inbox view: For You | Mail Inbox | `for-you` (new) |
| Inbox view: Snoozed. Inbox: Til tomorrow | Clock | `snooze` (new) |
| Inbox view: Unread. Inbox: Mark unread | Mail Unread | `unread` (new) |
| Inbox: Mark read, Mark this page read | Mail Read | `mark-read` (new) |
| Inbox view: Mentions, Replies, Watching, Assigned | Mention, Arrow Reply, Alert, Person Arrow Right | `mention`, `reply`, `bell`, `assigned` |
| Inbox view: Starred. Inbox: Star. Profile: Commends | Star, Filled | `commend-star` |
| Inbox view: Mine. Profile: Overview | Person | `user` |
| Inbox view: Needs Answer, Decisions, Solved | Question Circle, Gavel, Checkmark Circle | `needs-answer`, `decision`, `solved` |
| Inbox: Show in Inbox | Eye | `eye` |
| Inbox: Help | Info | `info` |
| Profile: Posts | Comment | `comment` |

## Rulings made while planning (my calls; list them in the pull request)

1. **All four Inbox menus take marks**: the view menu and the row menu, which the spec names, and also the selection's Actions menu and the page's More menu. ADR 0044 makes them one menu family, and the Actions menu repeats the row menu's actions; one idea drawn with a mark in one menu and as a bare word in the next breaks the design's first goal.
2. **`boards` keeps its name and job and takes the Number Symbol; Comment Multiple moves to a new `discussions`.** The spec says the name is "renamed". Keeping it changes no call site and leaves the composer's generated icon block alone, and the outcome is the one the spec wants: Comment Multiple means Discussions and `#` means boards, in the settings rail too.
3. **The compose picker's rows take the same leading board mark.** Its trailing lock for a board you cannot post to stays, so a private board you cannot post to shows two locks: the first named "Private", the second carrying the reason as its title. The spec's table gives the lock to "locked, private".
4. **The Show in Inbox switch takes the eye only in the Inbox row menu** (a `mark` flag on `partials/inbox_visibility`). Topic tools draws the same partial and belongs to release 3.
5. **The rail's active row keeps Regular artwork.** Its wash, start edge and weight mark it, as they do for a followed tag today. Only the settings rail draws Filled for its current section, as before.
6. **Profile activity filters (All, Topics, Replies) stay words.** The spec leaves profile activity out, and All has no mark.
7. **The Inbox view menu's trigger keeps its words**; the choices carry the marks.
8. **The presence widget, the drawer's heading and the rail's category headings stay as they are.**
9. **Starred and Commends draw the 20 px star at the item's icon size**, as Top contributors does in the account menu; ADR 0060 item 5 keeps the star's artwork.

## Intended style rules

Stated before any style is edited, as AGENTS.md asks.

- `.label-mark`, a mark beside its label: `flex: none; color: var(--text-muted)`. A `span.label-mark` is `display: inline-flex`. Its icon follows `--icon-size`.
- An item that is current, selected, receding or locked gives its mark the item's ink: `:is(.is-active, [aria-current="page"], .is-empty, .is-locked) > .label-mark` and the same through `.inbox-choice-label`, `color: inherit`.
- `.label-mark[hidden] { display: none; }`, for the read toggle's other mark.
- Rail rows: the mark leads the row and the row's existing gap separates it from the name; names wrap as they do today; a row stays 44 px at either icon size.
- Inbox view choices: `.inbox-choice-label { display: inline-flex; align-items: center; gap: var(--space-2); min-width: 0; }`.
- Inbox menu buttons that carry a mark (row, Actions, page): two columns, the mark then the label, `column-gap: var(--space-2)`; a note sits in the label's column. Every label in one menu starts at the same inline offset, the switch's included.
- New menu links: unchanged; they are already flex with a `--space-2` gap.
- Profile tabs: `display: inline-flex; align-items: center; gap: var(--space-2)`.
- No new tokens.

## Review Focus

1. **A long board name with an unread count, in the 240 px rail and the 390 px drawer, under Larger icons.** The mark keeps its size, the name wraps beside it, the count stays on the row, and nothing scrolls sideways. Test in Task 7 ("a long board name").
2. **A private board you cannot post to, in the compose picker.** The leading lock is named "Private", the trailing lock keeps its reason, and the row is still not a control. Test in Task 2 (`test_the_compose_picker_marks_boards_like_the_rail`).
3. **The row menu after a preview marks the topic read.** The read toggle says Mark unread and shows the Mail Unread mark; a reload renders the same. Test in Task 5 (both server states) and Task 7 (the switch in the browser).
4. **The Inbox's combined view menu on a 390 px phone without JavaScript.** Scope choices carry their marks, sort choices none, and the panel stays inside the viewport. Test in Task 7.
5. **The named access marks' contrast.** The private lock and the hidden eye-off reach 3:1 against the rail in light and dark, on a selected row too. Test in Task 7.

---

### Task 1: Record the live asset release

Release 1 merged as `3d217a2` and the live site has served its asset release `0202792f3c1cd9c2` since 07:33 UTC on 2026-12-13. `config/assets.json` does not list it under `deployedReleases` yet, so the next deployment would drop its files (ADR 0041; `docs/runbooks/deployment-cloudflare.md`, "Release overlap"). The record command only works while the sources still build that version, so this runs first, on a clean tree at `3d217a2`.

**Files:**
- Modify: `config/assets.json`, `public/assets/dist/` (generated)

- [ ] **Step 1:** For every file of release `0202792f3c1cd9c2` in `config/assets.json`, fetch its URL from `https://forum.candidary.online` and compare its SHA-256 with the manifest's. Expected: every file answers 200 with the manifest's hash, and the live home page links the release's stylesheets.
- [ ] **Step 2:** Run `npm run assets:record-release -- 0202792f3c1cd9c2`, then `npm run check:assets`. Expected: "Recorded deployed asset release 0202792f3c1cd9c2." and "Generated assets and manifest are current."; `deployedReleases` starts with `0202792f3c1cd9c2` and holds three versions.
- [ ] **Step 3:** Commit `config/assets.json` and `public/assets/dist`.

### Task 2: The board rail, its drawer and the compose picker

**Files:**
- Create: `templates/partials/board_mark.php`
- Modify: `templates/partials/sidebar.php`, `templates/partials/board_rail_item.php`
- Modify: `resources/icons/icons.json`, `resources/icons/catalogue.json`, `resources/icons/fluent/` (add `number_symbol_{16,20}_filled.svg` and `filter_{16,20}_regular.svg`; remove `comment_multiple_{16,20}_filled.svg`, which nothing draws once `boards` moves); generated `src/Support/IconSet.php`, `docs/design-system/icon-catalogue.html`
- Modify: `resources/forum/application/shell-and-features.css` (the member chrome's rail block), generated CSS and assets
- Test: `tests/Integration/Core/AppNavMarksTest.php` (new), `tests/Integration/Core/AppLabelCaseTest.php`, `tests/Integration/Core/AppMemberShellTest.php`, `tests/Unit/Support/IconsTest.php`

**Interfaces:**
- Produces: `partials/board_mark` with `visibility` (`'public'`, `'private'` or `'hidden'`). Public, or anything unknown: the `number-symbol` icon with class `label-mark`. Private: `<span class="label-mark" role="img" aria-label="Private" title="Private">{lock}</span>`. Hidden: the same with `Hidden` and the `hidden` icon. Words come from `label_text()`. Write each name as a literal `partials/icon` call so `IconsTest` sees it.
- Produces: the `.label-mark` class and its rules (Intended style rules), used by Tasks 3 to 6.
- Produces: registry names `discussions` (`comment_multiple`, sizes 16 and 20), `boards` (`number_symbol`, sizes 16 and 20, styles regular and filled), `hidden` (`eye_off`, 16 and 20) and `saved-feed` (`filter`, 16 and 20).
- Produces markup: the Explore links come from `$directoryLinks` entries shaped `['label' => …, 'icon' => …]`, so the names stay visible to `IconsTest` as `'icon' =>` keys. Each rail row is `{mark}<span class="board-rail-name">…</span>` followed by what it carries today; `.board-rail-tag` is no longer printed.

- [ ] **Step 1: Write the failing tests.** `AppNavMarksTest` (extends `Tests\Support\TestCase`; query with `DOMXPath`; seed with `BoardMemberRepository::add`, `BoardFolderRepository::create`/`addBoard`, `SavedFeedRepository::create` and `FollowRepository::followTarget($id, 'tag', $tagId)`):
  - `test_the_rail_draws_one_mark_before_each_label`: a member of a private board, with a personal folder holding a public, the private and a hidden board, a followed tag and a saved feed, on `/`. In `nav.board-rail`, every `.board-rail-item`'s first element child has class `label-mark` or `primary-tag-dot`. The Explore marks are `icon-discussions`, `icon-boards`, `icon-tag` and `icon-users`. A public board's mark is an `svg` of class `icon-number-symbol` with `aria-hidden="true"`. The private board's first child is `span.label-mark[@role="img"][@aria-label="Private"][@title="Private"]` holding `icon-lock`; the hidden folder row's is the same with `Hidden` and `icon-hidden`. The saved feed draws `icon-saved-feed`; the followed tag's `icon-tag` has class `label-mark`. No `board-rail-tag` appears.
  - `test_the_compose_picker_marks_boards_like_the_rail`: on `/compose`, each picker button's first child is the board's mark; a private board the member may read but not post to (`post_min_role` `admin`) shows the named lock first and `board-rail-lock` last, with the reason as the row's title.
  - `IconsTest::test_boards_draws_the_board_mark`: `Icons::glyph('boards')['paths']` equals `Icons::glyph('number-symbol')['paths']`, and `Icons::glyph('boards', 'standard', 'filled')` differs from the regular artwork.
  - `AppLabelCaseTest`: where it asserts `<span class="board-rail-tag">Private</span>`, assert `aria-label="Private"` on the rail's mark and no `aria-label="private"`.
  - `AppMemberShellTest`: the hidden folder row holds `role="img" aria-label="Hidden"` instead of `board-rail-tag">Hidden</span>`.
- [ ] **Step 2:** Run `vendor/bin/phpunit tests/Integration/Core/AppNavMarksTest.php tests/Integration/Core/AppLabelCaseTest.php tests/Integration/Core/AppMemberShellTest.php tests/Unit/Support/IconsTest.php`. Expected: the new and changed assertions fail.
- [ ] **Step 3:** Write `partials/board_mark` and draw it from `board_rail_item.php` and both compose-picker branches of `sidebar.php`; draw the Explore, saved-feed and followed-tag marks; drop `.board-rail-tag`. Fetch the artwork, change `icons.json`, remove the two unreferenced files, give each new or changed name its job in `catalogue.json` (`boards`: the Boards directory in the board rail and Boards in the settings rail; `number-symbol`, `lock` and `tag` gain their rail uses), and run `php bin/build-icons.php` and `php bin/build-icon-catalogue.php`.
- [ ] **Step 4:** Run the Step 2 command plus `tests/Unit/Support/IconCatalogueTest.php`. Expected: pass.
- [ ] **Step 5: Styles.** The `.label-mark` rules and the rail rules, as stated above, in `shell-and-features.css`; then `php bin/build-forum-css.php` and `npm run build`.
- [ ] **Step 6:** Run `vendor/bin/phpunit tests/Unit/Core/ForumRuntimeAssetTest.php tests/Integration/Core/AppForumRuntimeTest.php` and look at the rail at 1440 px and the drawer at 390 px. Expected: tests pass; every row leads with its mark and keeps its height.
- [ ] **Step 7:** Commit.

### Task 3: The New menu

**Files:**
- Modify: `templates/partials/create_control.php`
- Modify: `resources/icons/icons.json`, `resources/icons/catalogue.json`, `resources/icons/fluent/` (`chat_add_{16,20}_regular.svg`); generated icon files
- Test: `tests/Integration/Core/AppNavMarksTest.php`

**Interfaces:**
- Consumes: `.label-mark`.
- Produces: registry name `new-message` (`chat_add`, 16 and 20).
- Produces markup: `.create-menu-panel > a` is `{mark with class label-mark}New topic` and `{mark}New message`. The single trigger shown when Messages is off is unchanged (`IconsTest::test_new_topic_controls_draw_comment_add` still holds).

- [ ] **Step 1: Write the failing test** `test_the_new_menu_marks_each_item`: on `/` with Messages on, the panel's two links lead with `svg.label-mark` of class `icon-new-topic` and `icon-new-message`, and their accessible text is still `New topic` and `New message`.
- [ ] **Step 2:** Run it. Expected: fail.
- [ ] **Step 3:** Change the template; add `new-message` with its artwork and job ("Starts a conversation: New message in the New menu"); add the New menu to `new-topic`'s job; build the icons and the catalogue.
- [ ] **Step 4:** Run `AppNavMarksTest`, `AppCreateMenuTest`, `IconsTest` and `IconCatalogueTest`. Expected: pass.
- [ ] **Step 5:** Commit.

### Task 4: The Inbox view menu

**Files:**
- Modify: `src/Support/InboxView.php`, `templates/partials/inbox_choices.php`
- Modify: `resources/icons/icons.json`, `resources/icons/catalogue.json`, `resources/icons/fluent/` (`mail_inbox_{16,20}_regular.svg`, `clock_{16,20}_regular.svg`, `mail_unread_{16,20}_regular.svg`); generated icon files
- Modify: `resources/forum/application/shell-and-features.css` (the Inbox menu block), generated CSS and assets
- Test: `tests/Unit/Support/InboxViewMarksTest.php` (new), `tests/Unit/Support/IconsTest.php`, `tests/Integration/Core/AppNavMarksTest.php`

**Interfaces:**
- Produces: `InboxView::ICONS`, `array<string, string>` from each scope to its registry name: `for_you` `for-you`, `unread` `unread`, `mentions` `mention`, `replies` `reply`, `watching` `bell`, `assigned` `assigned`, `starred` `commend-star`, `mine` `user`, `snoozed` `snooze`, `needs_answer` `needs-answer`, `decisions` `decision`, `solved` `solved`.
- Produces: registry names `for-you` (`mail_inbox`), `snooze` (`clock`) and `unread` (`mail_unread`), each 16 and 20. Task 5 draws `snooze` and `unread` again.
- Produces markup: a scope choice is `<a …><span class="inbox-choice-label">{mark with class label-mark}<span>{label}</span></span><span class="inbox-choice-state">…</span></a>`; sort choices are unchanged.

- [ ] **Step 1: Write the failing tests.**
  - `InboxViewMarksTest`: the keys of `InboxView::ICONS` are exactly `InboxView::SCOPES`, in order, and every value passes `Icons::has()`.
  - `IconsTest::namesDrawn()` gains `...array_values(InboxView::ICONS)`, beside `NotificationPresenter::ICONS`.
  - `test_every_inbox_view_choice_carries_its_mark`: on `/inbox` with workflow and mentions on, every scope choice in each of the three view panels holds one `span.inbox-choice-label` whose first child is the `svg.label-mark` of class `icon-{InboxView::ICONS[scope]}`; the sort choices hold no `label-mark`; the current choice keeps its check and count.
- [ ] **Step 2:** Run the three files. Expected: fail (no `ICONS` constant).
- [ ] **Step 3:** Add the constant and change the template; add the three names with artwork and jobs; add the Inbox view menu to the jobs of the reused names; build the icons and the catalogue.
- [ ] **Step 4:** Run the three files plus `IconCatalogueTest` and `AppInboxRemediationTest`. Expected: pass.
- [ ] **Step 5: Styles.** `.inbox-choice-label` as stated above. Build the CSS and the assets.
- [ ] **Step 6:** Look at the Inbox view menu at 1440 px and the combined menu at 390 px. Expected: the marks line up in one column and the counts stay at the end.
- [ ] **Step 7:** Commit.

### Task 5: The Inbox's actions: the row menu, the Actions menu and the page's More menu

**Files:**
- Modify: `templates/partials/thread_row.php` (the Inbox row menu), `templates/partials/inbox_visibility.php`, `templates/inbox.php`
- Modify: `public/assets/app.js` (the read row's reconciliation)
- Modify: `resources/icons/icons.json`, `resources/icons/catalogue.json`, `resources/icons/fluent/` (`mail_read_{16,20}_regular.svg`); generated icon files
- Modify: `resources/forum/application/shell-and-features.css` (the Inbox menu block), generated CSS and assets
- Test: `tests/Integration/Core/AppNavMarksTest.php`

**Interfaces:**
- Consumes: `.label-mark`; registry names `snooze` and `unread` from Task 4.
- Produces: registry name `mark-read` (`mail_read`, 16 and 20).
- Produces markup: the read toggle's button holds `<span class="label-mark" data-read-mark="read">{mark-read}</span><span class="label-mark" data-read-mark="unread">{unread}</span><span data-read-label>Mark read|Mark unread</span>`, with `hidden` on the mark that does not match the label. Til tomorrow leads with `snooze`. `partials/inbox_visibility` takes an optional `mark` (bool, default false); when true the switch leads with `eye`. The Actions menu leads Mark unread with `unread`, Star with `commend-star`, Til tomorrow with `snooze`, Show in Inbox with `eye` and Hide from Inbox with `hidden`; the page's More menu leads Mark this page read with `mark-read` and Help (its summary and its button) with `info`.
- Produces script behaviour: when a preview marks a row read, `app.js` sets the button's `[data-read-label]` to Mark unread and shows only the `unread` mark.

- [ ] **Step 1: Write the failing tests.**
  - `test_the_row_menu_marks_its_actions_and_its_read_state`: an unread row's toggle shows `mark-read` and hides `unread` under the label Mark read; a read row's shows the reverse under Mark unread; Til tomorrow leads with `icon-snooze`; the row menu's switch leads with `icon-eye`; the switch in Topic tools on the topic's page has no `label-mark`.
  - `test_the_actions_and_more_menus_mark_their_actions`: the Actions menu's five buttons and the More menu's two items lead with the marks above; Hide from Inbox keeps its note.
- [ ] **Step 2:** Run them. Expected: fail.
- [ ] **Step 3:** Change the three templates; add `mark-read` with its artwork and job; add the Inbox's actions to the jobs of `unread`, `snooze`, `eye`, `hidden`, `info` and `commend-star`; build the icons and the catalogue.
- [ ] **Step 4:** In `app.js`'s read-row reconciliation, replace the button's `textContent` assignment with the label and mark switch above, keeping the plain-text path for a button without `[data-read-label]`.
- [ ] **Step 5:** Run `AppNavMarksTest`, `AppInboxSnoozeTest`, `AppInboxHardenTest`, `AppTopicRowConsolidationTest`, `IconsTest` and `IconCatalogueTest`. Expected: pass.
- [ ] **Step 6: Styles.** The two-column menu rows, `.label-mark[hidden]` and the switch's label offset, as stated above. Build the CSS and the assets.
- [ ] **Step 7:** Look at a row menu, the Actions menu and the More menu at 1440 and 390 px, with and without JavaScript. Expected: in each menu every label starts at one offset; the switch's track stays at the end.
- [ ] **Step 8:** Commit.

### Task 6: The profile tabs

**Files:**
- Modify: `templates/profile/show.php`
- Modify: `resources/icons/catalogue.json`; generated `docs/design-system/icon-catalogue.html`
- Modify: `resources/forum/application/shell-and-features.css` (the profile block), generated CSS and assets
- Test: `tests/Integration/Core/AppNavMarksTest.php`

**Interfaces:**
- Consumes: `.label-mark`; registry names `user`, `discussions`, `comment`, `commend-star`, `users`.
- Produces markup: each `.profile-tab` is `{mark with class label-mark}{label}`: Overview `user`, Topics `discussions`, Posts `comment`, Commends `commend-star`, Connections `users`.

- [ ] **Step 1: Write the failing test** `test_profile_tabs_lead_with_their_marks`: with community on, the five tabs lead with those marks in that order and keep their text; with community off, the three remain and lead with theirs.
- [ ] **Step 2:** Run it. Expected: fail.
- [ ] **Step 3:** Change the template; add the profile tabs to the five names' jobs; build the catalogue.
- [ ] **Step 4: Styles.** `.profile-tab` as stated above. Build the CSS and the assets.
- [ ] **Step 5:** Run `AppNavMarksTest`, `IconCatalogueTest`, `AppImladrisFidelityTest` and the runtime asset tests; look at a profile at 1440 and 390 px. Expected: pass; the strip wraps on the phone and nothing scrolls sideways.
- [ ] **Step 6:** Commit.

### Task 7: Browser evidence and the specs that pinned the old pills

**Files:**
- Create: `tests/browser/nav-marks-fixture.php`, `tests/browser/nav-marks.spec.ts`
- Modify: `tests/browser/forum-refinement.spec.ts` (its `.board-rail-tag` assertion becomes the named lock), and any other spec the run shows pinned to the old markup
- Create: `docs/evidence/icons-in-place-of-text-release-2/README.md` and screenshots

- [ ] **Step 1: Write the fixture.** It runs after `tests/browser/forum-inbox-fixture.php` and gives `erestor@retro.test` a private board membership, a personal folder holding a public, the private and a hidden board, a saved feed, and one public board with a long name ("Annals of the Second Age and the Forging of the Rings") holding an unread topic.
- [ ] **Step 2: Write `nav-marks.spec.ts`** (model: `row-marks.spec.ts`):
  - *the rail*: at 1440 px and in the 390 px drawer, every rail row's first child is its mark; marks measure 16 px, and 20 px under Larger icons; every row is at least 44 px tall; the private and hidden marks are found by `getByRole('img', { name: 'Private' })` and `{ name: 'Hidden' }`; nothing scrolls sideways.
  - *a long board name*: the long board's name wraps beside its mark, the mark keeps its size, the unread count stays inside the row, at 1440 px and in the 390 px drawer, at both icon sizes.
  - *contrast*: in light and dark, the private and hidden marks reach 3:1 against the rail ground and against a selected row.
  - *the New menu*: both items lead with their marks and their labels start at one offset.
  - *the Inbox view menu*: at 1440 px and in the combined menu at 390 px, with and without JavaScript, every scope choice leads with its mark, the sort choices have none, and the panel stays inside the viewport.
  - *the row menu*: labels start at one offset; after a preview opens an unread topic, the row's menu reads Mark unread with only the Mail Unread mark shown.
  - *the Actions and More menus*: every item leads with its mark.
  - *profile tabs*: marks at 1440 and 390 px; on the phone the strip wraps and nothing scrolls sideways.
  - *the settings rail*: Boards draws the number symbol, Filled on `/settings/boards`.
  - Screenshots at 390 and 1440 px, light and dark: the rail and drawer, the New menu, the Inbox view menu and row menu, a profile's tabs.
- [ ] **Step 3:** Prepare the browser database and run the new spec and `forum-refinement`. Fix the product for any real defect; change an old assertion only where this release changed the contract, and name it in the evidence README.
- [ ] **Step 4:** Run the specs that touch these surfaces on both projects: `unified-chrome`, `member-navigation`, `create-menu-subheader`, `create-menu-regressions`, `inbox-controls-polish`, `inbox-header`, `member-surfaces`, `forum-inbox-remediation`, `inbox-reading-hardening`, `profile-surface`, `fluent-icons`, `fluent-icons-complete`, `compose-destination`. Expected: pass, or fail as they do on `main` (compare with a `main` worktree before calling a failure shared).
- [ ] **Step 5:** Write the evidence README (what ran, where, what was measured, failures shared with `main`) and before-and-after pictures against `main`; commit it with the screenshots and spec changes.

### Task 8: Records and the release check

**Files:**
- Modify: `docs/adr/0072-icons-in-place-of-repeated-words.md`, `docs/superpowers/specs/2026-12-12-icons-in-place-of-text-design.md`, `CHANGELOG.md`, `.impeccable/design-full.md`, `.impeccable/design.json`, `docs/superpowers/README.md`

- [ ] **Step 1:** ADR 0072: the status line says it was accepted on 2026-12-13, when release 1 merged; add a "Release 2: navigation and menus" section (the marks, the named access marks, the read toggle) and its amendments: ADR 0032 decision 1 (the rail row's `.board-rail-tag` visibility word becomes a named mark before the name) and ADR 0060 item 3 (`boards` draws the Number Symbol; Comment Multiple is `discussions`). Link the plan and the evidence.
- [ ] **Step 2:** In the spec's marks table, give the release 2 rows their registry names and point "Releases 2 to 4" item 2 at this plan.
- [ ] **Step 3:** Add the CHANGELOG entry; in `design-full.md`, say that rail items, menu items and profile tabs lead with their mark and that a private or hidden board is told by a named mark, and change "The words on navigation, menus, buttons and settings stay" to keep the words and add the marks; extend `design.json`'s icon treatment the same way; add the plan's row to `docs/superpowers/README.md`.
- [ ] **Step 4:** Run `php bin/build-forum-css.php --check`, `php bin/build-icons.php --check`, `php bin/build-icon-catalogue.php --check`, `npm run check:assets` and `git diff --check`, then the full suite once: `vendor/bin/phpunit`. Expected: all current; the suite passes.
- [ ] **Step 5:** Commit, push the branch and open a draft pull request that lists the planning rulings, the build rulings and any deferred minors.
