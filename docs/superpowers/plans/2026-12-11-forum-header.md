# Forum header implementation plan

**Implementation update · 12 December 2026** — All six changes were adopted, including the directory title decision. This document retains the original plan and baseline. See [ADR 0071](../../adr/0071-responsive-forum-header.md) and the [local verification record](../../evidence/forum-header/README.md) for the implementation, review and remaining device checks.

> **For agentic workers** — After implementation is authorized, use `superpowers:executing-plans` for native execution or `superpowers:subagent-driven-development` if delegated execution is selected. Track steps with `- [ ]`.

**Goal** — Keep navigation reachable, preserve the reader's place and make the community identifiable even on a small phone.

**Architecture** — Keep the existing server-rendered header and context row. CSS chooses the layout from available space, enabled routes and text size. Progressive enhancement measures the result and handles focus, menus and live counts.

**Tech stack** — PHP 8.2+, Forum CSS, vanilla JavaScript, PHPUnit and Playwright.

**Spec** — [Decisions](../../../DECISIONS.md), [Product design §§5.2, 6.1, 11 and 13](../../../PRODUCT_DESIGN.md), [Forum design system](../../../DESIGN.md), [responsive creation](../../adr/0063-responsive-create-control.md) and [Release A navigation](../../adr/0069-subject-discovery-release-a.md). This proposal follows the December 11 header review. Task 6 would change [ADR 0046](../../adr/0046-directory-navigation-in-the-rail.md) and can be decided separately.

## Global constraints

- Through 860 CSS px, keep the drawer, home link, search and viewer controls above the labeled primary routes. At 861 px and above keep one header row. Preserve the rail and Inbox reading-pane controls wherever available.
- Preserve `Discussions`, `Boards`, `Inbox` and `Messages` in that order. Keep the existing URLs, current-page underline, `aria-current`, feature flags and separate Notifications bell. Guests get the first two routes. Suppress duplicate search on `/search`.
- Keep actions at least 44 × 44 CSS px and route labels at or above `--text-floor` (14 px default, 15.75 px Large). The [active Forum layout](../../../.impeccable/design-full.md) uses 116 px phone and 72 px desktop minimums, both above the older 108/62 px floors in Product Design §5.2. Allow growth for readable text. At heights of 480 px or less, let the header scroll away.
- Keep the signed-in phone **+** in the page context and desktop **New** after search. Preserve the direct topic link when messaging is disabled, posting permissions, board or subject selection, return destinations and the phone composer's hidden header.
- Keep server-rendered links and forms usable with scripts off or delayed. Preserve the fallback link to `#sidebar-nav` and the directly accessible rail without JavaScript. No new settings, database changes, dependencies or inline scripts. Leave admin and sign-in page layouts alone.
- Before editing styles, state the intended rules. Edit layout in `resources/forum/application/shell-and-features.css`, shared component sizing in `resources/forum/components.css` and active presentation in `resources/forum/theme.css`. Rebuild generated assets from source.

## Review focus

1. A long board crosses the first viewport, then rotates to landscape. The next focused topic and its unread action must stay clear of every sticky element (Task 1).
2. A reader closes the drawer after scrolling, or rotates while it is open. Keep their place and return focus to a visible control (Task 2).
3. Large text, full badges and a long account name coincide as desktop labels reappear. The avatar must still open the menu by pointer (Task 3).
4. Counts arrive after first paint or fall to zero. Keep both the route positions and the first visible topic steady (Task 4).
5. A short brand, an uploaded logo or a long configured directory title competes with actions. Keep identity understandable and the actions reachable (Tasks 5–6).

---

## Proposed phone layout

```text
Member    [Menu]  RetroBoards     [Search] [Bell] [Account]
          Discussions    Boards    Inbox 2    Messages 1
          Community boards                            [+]   on the directory

Guest     [Menu]  RetroBoards     [Search] [Sign up] [Log in]
          Discussions    Boards
```

Bracketed names describe existing controls. The directory title shows the optional Task 6 change and scrolls with the page. Keep one line of routes where the maximum badges fit. On tighter phones, put numbers below their own labels within the same touch targets. If even the four labels cannot fit at the selected text size, use two balanced lines in reading order. Avoid leaving Messages alone on a third header row. Verify the proposal with real fonts before adopting the new breakpoints.

## Starting evidence

Local `main` at `8a60fbd1063c0feb5f62f496b8c3ac68e45237fe`, emulated Chromium and WebKit on Windows. These observations are reproducible targets for the first test in each task. Physical phones and production remain unverified.

| Scenario | Observed in the review |
|---|---|
| 390 × 844, long Discussions or board | At scroll Y 1,080 the header top was −352 px. Board headings still occupied approximately Y 116–220 over topic controls. |
| Drawer closed from Y 550 | On Discussions the page returned to Y 96 in Chromium and Y 432 in WebKit. |
| 1,081 × 810, Large text, three 99+ counts | The account summary collapsed to 0 px wide with a fine pointer. Keyboard activation still worked. |
| 320 × 568, first unread message | Header height went from 116 to 159 px. The first title moved from Y 276 to 319. |
| Default community identity | Guests saw only the mark at 375 px and a clipped name at 390 px. |
| Signed-in Boards directory | Active Boards link, Boards context label and Community boards heading competed for space. |

The [Release A evidence](../../evidence/subject-discovery-release-a/README.md) documents earlier width coverage. The review passed 24 selected Release A checks in each engine. Three older Chromium checks failed on stale height or copy expectations. A header measured before a jump cannot establish what remains visible afterward.

## Execution and test setup

Read [the test guidance](../../../tests/CLAUDE.md) before editing tests. Export a dedicated local `DB_DATABASE` named `retroboards_e2e_*`, private `RATELIMIT_PATH` and `PACKAGES_STORAGE_PATH` directories, an unused local `E2E_PORT` and a temporary absolute `RB_EVIDENCE_DIR`. Confirm the server and database point to the disposable fixture before running `npm run prepare-db` in `tests/browser`. That command resets its target. Reseed between runs that change the fixture.

Create `tests/browser/forum-header.spec.ts` with Task 1. Follow `tests/browser/subject-discovery-release-a.spec.ts` for the default and Large member fixtures and engine selection. Use the existing long seeded board or seed enough topics to scroll past Y 1,080. Fail the setup if the requested depth is unreachable.

```ts
test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium' })
```

For each task run the matching test prefix before and after the change. Use this Bash command in `tests/browser`, changing `H1` to the task prefix and using `desktop` for H3. Exercise both touch and fine pointers in H3 via explicit browser contexts with `baseURL`. Rebuild after CSS changes with `composer build:forum` then `npm run build` at the repository root. Run `npm run build` after JavaScript changes.

```bash
for engine in chromium webkit; do
  E2E_LAYOUT_BROWSER="$engine" npx playwright test forum-header.spec.ts \
    --project=mobile --grep 'H1 ' --workers=1 \
    --output="$RB_EVIDENCE_DIR/$engine/H1-results" || exit 1
done
```

Review each task's diff and save its evidence separately. Commit only with authorization.

## First pass — fix the three interaction failures

### Task 1 — Keep the header and board headings together

**Files** — `resources/forum/application/shell-and-features.css`, `resources/forum/theme.css`, `public/assets/app.js`, `tests/browser/forum-header.spec.ts`. Inspect `templates/board.php` and `templates/partials/thread_row.php` for the current targets.

- [ ] Add **H1 long scroll and topic focus** on `/discussions` and `/c/ti-briefs` at 320 × 568 and 390 × 844. Scroll to Y 550, 780 and 1,080, then follow a fragment and step through titles by keyboard. Read fresh rectangles after each movement. Assert `expect(Math.abs(bar.top)).toBeLessThanOrEqual(1)` and check that `document.elementFromPoint(x, y)` at each focused title or unread control's center is the control or a descendant.
- [ ] Run H1. Reproduce the disappearing header and detached board headings. Capture the visible viewport at depth, including the row under the headings.
- [ ] Replace the universal mobile `.app-shell` fixed height on document-scrolling pages with automatic height and a viewport minimum. Retain bounded height where the Inbox, Messages, search or composer actually owns a scroll pane. Check the board via `.board-view` because the directory route selector alone misses individual boards.
- [ ] Use the measured `--topbar-h` for the board stack. Recreate the board slab's IntersectionObserver when that height changes, disconnecting its predecessor. Align focus and fragment clearance with the visible `.board-identity-sticky` and `.board-topics-heading`. At short heights suppress the duplicate condensed identity and let Topics scroll normally.
- [ ] Run H1 again. Check the directory, a long settings page, a topic and the independently scrolling panes. At 667 × 375, 844 × 390, 320 × 256 and heights 480/481 verify the appropriate sticky behavior, usable focus and no stranded headings. Confirm scripts-off reading and pane scrolling.

### Task 2 — Close the drawer without moving the reader

**Files** — `public/assets/app.js` (`setNav`), `tests/browser/forum-header.spec.ts`.

- [ ] Add **H2 drawer dismissal preserves position**. From Y 550 on Discussions, a board and a topic, use viewport-coordinate taps on the visible opener and Close or backdrop. Repeat with Escape. Capture Y before opening and after closing. Assert `expect(Math.abs(after - before)).toBeLessThanOrEqual(1)`, `aria-expanded="false"`, restored main interactivity and focus on the visible `[data-nav-toggle]`.
- [ ] Run H2 and record the jump. Locator auto-scrolling can conceal this failure, so check opener visibility before tapping.
- [ ] Restore focus with `navToggle.focus({ preventScroll: true })` after dismissal when the opener is visible. Preserve navigation when a link is followed. On a breakpoint change, move focus from a hidden control to the visible equivalent or main content.
- [ ] Run H2 again, including switching directly from the open drawer to the account menu, navigating through a rail link and resizing from 860 to 861 px and back. Check that focus can leave the closed rail and the page can scroll.

### Task 3 — Protect the account menu on narrow desktops

**Files** — `resources/forum/components.css`, `resources/forum/application/shell-and-features.css`, `resources/forum/theme.css`, `tests/browser/{forum-header,header-polish}.spec.ts`.

- [ ] Add **H3 account survives desktop expansion** at 1,081 × 810 with Large text, a long display name and 105 unread in each counter. Assert both dimensions of `.identity-menu > summary` are at least 44 px, `expect(bar.scrollWidth).toBeLessThanOrEqual(bar.clientWidth + 1)` and a real center click opens an on-screen panel with Log out reachable.
- [ ] Run H3 and reproduce the zero-width target. Verify Tab and Enter independently.
- [ ] Reserve the minimum size on the menu and summary. Keep the avatar inside its hit target. Let the optional account name, chevron, search caption and complete shortcut hint give up space before controls shrink. Keep the compact search icon until the expanded group fits.
- [ ] Run H3 at 861, 1,023, 1,024, 1,080, 1,081, 1,100, 1,120, 1,180, 1,280 and 1,440 px. Check both font sizes, a wide uploaded logo, a single row, visible New, rail and eligible reading-pane controls, and menu dismissal. Verify that the search shortcut still works when the hint is hidden.

## Second pass — make the phone layout predictable

### Task 4 — Stabilize the route row as unread counts change

**Files** — `resources/forum/theme.css`, `resources/forum/application/shell-and-features.css`, `templates/partials/topbar.php` if markup is needed, and `tests/browser/{forum-header,header-phone-rows,header-regressions,header-unread-marks}.spec.ts`. Use the existing count handlers in `public/assets/app.js`.

- [ ] Add **H4 live counts hold position**. At 320 × 568 delay the first `/notifications/bell?format=json` response, then return `{ unread: 1, dm_unread: 1, items: [] }`. Exercise 0 → 1 → 12 → 105 → 0 through polling with the browser clock. Separately seed Inbox unread topics and mark the last one read through the preview. Check the zero, single and capped states, including the accessible names.
- [ ] Run H4. Confirm the first message moves the first Discussions title by 43 px before the fix. For each poll require the header height, route boxes and title Y to change by at most 1 px. For Inbox removal compare the header only, since the list itself can change.
- [ ] Reserve space on the counted links for the widest `99+` even when the count span is hidden or absent. Keep zero visually and audibly absent. Preserve `data-count-name`, exact counts in link names such as “Messages, 105 unread conversations” and the existing bell. Keep targets fixed as the digits change.
- [ ] Choose the route arrangement with CSS container rules based on the usable width, text preference and number of links. Measure both engines for each switch. Use inline counts where possible, a reserved line inside the links at compact widths and a two-by-two fallback for four oversized labels. Align label baselines and keep the underline clear. Aim for 116 px at 320 px default text, including the first message. If extra height is needed for legibility, verify it is stable even at zero and record the measured tradeoff.
- [ ] Run H4 at 320, 360, 375, 390, 412, 480 and 860 px, with both text sizes, a classic scrollbar and two, three and four enabled routes. Check each side of the measured transitions. Require one route line by 480 px at default size, no overlap, no horizontal scrolling and no reduction below the text floor.
- [ ] Check `expect(token).toBe(Math.ceil(header.height))` after enhancement and `expect(token).toBeGreaterThanOrEqual(header.height)` without scripts. Remeasure the 163/171/175 px fallback allowances and corresponding menu heights before changing them. Verify a fragment target, drawer and an open subheader menu after resize and delayed script startup.
- [ ] Update the old 108 px assertions and “Search the council” expectation to check measured height, the chosen row arrangement and “Search forums”. Retain focus order, control gaps, text bounds, tap sizes and no-overflow assertions. Capture the whole measured header. Rerun the affected older tests and report any other failures separately.

### Task 5 — Give the community name priority

**Files** — `resources/forum/theme.css`, `resources/forum/application/shell-and-features.css`, `templates/partials/topbar.php`, `templates/partials/sidebar.php`, `tests/browser/{forum-header,header-hardening,header-polish,branding-identity}.spec.ts`, `tests/Integration/Core/AppBrandIdentityTest.php`.

- [ ] Add **H5 community identity and actions** for guests and members at 320, 360, 375, 390 and 412 px. Check the brand's accessible name and home URL. At 375 and 390 px with default text and the stock identity, require a visible wordmark and `expect(wordmark.scrollWidth).toBeLessThanOrEqual(wordmark.clientWidth + 1)`. Run H5 to reproduce the missing or truncated wordmark.
- [ ] Restore the intended responsive first-row gaps where the unlayered 1 rem gap overrides them. Reclaim space around the generic mark first. Prefer a complete site name over the generic mark when only one fits. Keep the uploaded light or dark logo and existing fallback behavior under [ADR 0054](../../adr/0054-expanded-branding-contract.md).
- [ ] For very narrow widths or long names, retain a recognizable home target with the full accessible name. Avoid a shortened wordmark below 3 em. Display the full escaped site name in the phone drawer beside Close, allowing it to wrap. Keep search, both guest actions, the member bell and account reachable.
- [ ] Update the old `header-polish` test that requires the name to disappear at 390 px. Preserve its checks for a correctly sized link, inert spare space and visible keyboard focus. Record the narrow-screen exception to the default house mark plus name in the design guidance.
- [ ] Run H5 with the default name, a long unbroken name, light and dark logos, no logo, Large text and capped counts. Inspect the closed and open drawer, with scripts on and off. Repeat H3 and H4 to catch any space taken from the account or routes.

## Separate design decision

### Task 6 — Use the directory title once for signed-in members

**Decision** — Recommend keeping the active **Boards** tab and replacing the extra **Boards** context label with the configured directory H1, normally **Community boards**. This revises ADR 0046's explicit choice to keep a quiet context label and a separate hero. If that choice stands, omit Task 6. Tasks 1–5 are independent.

**Files** — `templates/home.php`, `resources/forum/theme.css`, `tests/Integration/Core/{AppCreateMenuTest,AppForumIndexDesignTest,AppForumIndexViewingTest,AppBrandIdentityTest}.php` and `tests/browser/{forum-header,create-menu-subheader}.spec.ts`. Keep the shared slot in `templates/partials/subheader.php`.

- [ ] Add **H6 directory heading and creation** and update the assertions that require `[data-directory-context]` with no H1. Require one H1, the configured title in the signed-in Boards context, one visible **+** on phones and **New** on desktop. Run H6 and the named integration tests to expose the current split. From the root use `php vendor/bin/phpunit tests/Integration/Core/{AppCreateMenuTest,AppForumIndexDesignTest,AppForumIndexViewingTest,AppBrandIdentityTest}.php` in Bash with a private test database.
- [ ] Resolve the existing heading and optional tagline before rendering `subheader_leading`. Render them in their current order for signed-in Boards, with the escaped `BrandIdentity::DEFAULT_DIRECTORY_HEADING` fallback. Keep the guest hero, introduction, subject link, totals, sort and preview controls. Leave Tags, Connections and Notifications unchanged.
- [ ] Run H6 again with an 80-character title, an optional tagline, a flash message, and messaging disabled. Check sort and preview changes that replace `[data-directory-pane]`, back navigation and scripts-off forms. Verify the heading stays unique and the create target remains available at 320, 390, 860, 861 and 1,280 px.
- [ ] Record the approved change in a new ADR that supersedes only the relevant part of ADR 0046. Update the corresponding current design guidance and tests together.

## Completion evidence for implementation

- [ ] Run H1–H5 and H6 if adopted. Save paired viewport screenshots at rest, after a late count, deep in a board and with the drawer and account menu open. Include the revision, engines, viewport, font setting, measured heights, scroll deltas and hit-test results. Include one dark-theme and one forced-colors check of active and focused links.
- [ ] Repeat the existing Release A checks with each engine in `tests/browser`. Run the affected phone rows, header regression, unread, branding and creation checks in their applicable projects. Use the mobile remediation configuration for account and board cases.

```bash
for engine in chromium webkit; do
  E2E_LAYOUT_BROWSER="$engine" npx playwright test subject-discovery-release-a.spec.ts \
    --project=desktop --grep 'member header |guest header |desktop header |three-route' \
    --output="$RB_EVIDENCE_DIR/$engine/release-a" || exit 1
done
npx playwright test header-phone-rows.spec.ts header-regressions.spec.ts header-unread-marks.spec.ts \
  header-hardening.spec.ts header-polish.spec.ts branding-identity.spec.ts create-menu-subheader.spec.ts
npx playwright test --config=playwright.mobile-remediation.config.ts mobile-account-menu.spec.ts mobile-board-topic.spec.ts
```

- [ ] Document the chosen widths, height allowances and any approved change to [ADR 0069's header budget](../../adr/0069-subject-discovery-release-a.md) in current guidance. Retain the original measurements as history. Review the generated diff and run `composer check:forum`, `npm run check:assets` and `npm run test:assets` at the root.
- [ ] Follow [ADR 0051](../../adr/0051-simpler-release-contract.md) for the final application candidate. Run `COMPOSER_PROCESS_TIMEOUT=0 composer test` once on Linux with a private `DB_TEST_DATABASE` separate from browser fixtures and `RB_TEST_FRESH` unset. Include member shell, branding, creation and directory coverage.
- [ ] On available iOS Safari and Android Chrome devices check real system fonts, orientation changes, browser toolbar collapse, taps, drawer dismissal and text enlargement. Report physical-device, assistive technology and hosted checks separately, marking anything unrun. This plan authorizes no publication or deployment.
