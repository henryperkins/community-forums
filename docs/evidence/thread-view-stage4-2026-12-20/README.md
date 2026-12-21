# Thread view Stage 4 evidence

Stage 4 of the December 9, 2026 thread-view audit: U17 (page weight) and U18 (smaller items), with the two optional extras the owner chose, O3 (a next step at a topic's end) and O5 (lighter repeated chrome). The original captures come from `tests/browser/thread-lighter-pages.spec.ts` on the pre-review candidate, using RetroBoards' seeded content, Stage 3's navigation fixture (`tests/browser/thread-navigation-fixture.php`, which this stage extends with "A reply in two parts", a reply grouped with the one before it), the Living Brief fixture of `thread-intelligence-fixture.php` and the Paging Reader member account. Playwright's desktop project uses 1280 × 800 and its mobile Chromium project uses 390 × 844 with touch, at device scale 2. Each project ran once in light and once in dark (`RB_COLOR_SCHEME`). Names ending in `-native`, and the reaction page, were taken with JavaScript off. [Decision](../../adr/0076-thread-view-stage-4-lighter-pages.md) · [Plan](../../superpowers/plans/2026-12-20-thread-view-stage-4-lighter-pages.md)

## PR 128 review follow-up

Local changes based on `c8bb59c040a80c36319db6b980b1ddd4107a0292`. The baseline table and earlier run records below are historical. All follow-up checks used disposable databases.

### Application checks

- The complete Linux run used PHP 8.2.36, PHPUnit 11.5.56 and MariaDB 10.11.19. `php vendor/bin/phpunit --display-skipped` finished in 4 min 34 s with 4,160 tests, 75,075 assertions, zero failures and one intentional skip. The 0077 migration rehearsal passed separately with 26 assertions on its required empty `retroboards_thread_intelligence_clean` database in an isolated MariaDB container.
- Windows PHP 8.3.37 with `DB_EMULATE_PREPARES=false` passed all 138 tests and 1,549 assertions in `AppReactionTest`, `AppThreadViewStudyTest`, `AppThreadControlHierarchyTest`, `AppThreadNavigationTest` and `AppRequestPerformanceTest`.
- The 21-post test removes an earlier reply. Back and the POST confirmation land beside the last post on page two for an administrator and page one for a regular reader. Missing cached HTML yields the same spoiler-safe excerpt without a database write.
- An assigned nonmember moderator can read the private topic and sees static counts. Both reaction endpoints return 404 until membership is granted. An archived board preserves counts and refuses the toggle with 403. A separate test verifies an enabled 51st custom reaction remains removable even though only 50 custom choices fit in the picker.
- For a first visit with the same starting cursor, the member request used 52 queries with the queue empty, populated and cleared. One and six unread replies each used 56 queries with or without another unread topic. The tests also cover a deleted cursor, held and deleted posts, timestamp ties, out-of-order IDs, muted boards, snoozes and private topics.
- The Forum CSS, asset manifest and icon catalogue checks passed. All 35 Worker and asset tests passed.

### Browser checks after review

Local Playwright runs used Chromium 149.0.7827.55 with desktop and touch emulation. The phone checks reset the viewport explicitly. The 200% text check sets a 32px root font size.

- `thread-lighter-pages.spec.ts` passed 23 tests in light and 23 in dark. Each run skipped the three phone-only tests on desktop.
- At [320px](review/o3-next-200-320.png), [360px](review/o3-next-200-360.png) and [390px](review/o3-next-200-390.png), the next topic retains a visible title and count. Neither the row nor the document overflows.
- With JavaScript off, a 64-character token wraps at [320px](review/u17-long-excerpt-320.png) and [390px](review/u17-long-excerpt-390.png). The test checks the bounds and 44px height of every choice, adds a reaction from the page and removes it through the native chip.
- The [900px breadcrumb comparison](review/u18-breadcrumb-long-board-name.png) constrains the 80-character label to 24ch in both measurements. The test confirms wrapping and compares subheader heights with and without the enlarged targets.
- `conversation-reactions.spec.ts` passed 37 cases with one touch-only skip. The focused reaction and answer cases from `mobile-controls`, `thread-control-hierarchy`, `thread-navigation` and `thread-view-study` passed 41 with nine layout-specific skips. Both custom emoji cases in `gate-a` passed on fresh data.
- Reusing a custom shortcode triggered the replacement confirmation during a repeat run. The creation check was rerun against freshly seeded data with its original assertion. A native page measurement also caught 29px buttons during navigation. The test now waits for page load before measuring the controls. Three repeats per viewport passed with custom emoji enabled.

### Original Stage 4 captures

| Finding | Desktop | Phone |
| --- | --- | --- |
| U17 one reaction palette per page | [The picker, filled when opened](desktop-light/u17-palette-filled.png) · [Its link, no JavaScript](desktop-dark/u17-picker-link-native.png) | [The ⋯ menu, filled when opened](mobile-light/u17-palette-filled.png) · [Its link, no JavaScript](mobile-dark/u17-picker-link-native.png) |
| U17 the reaction page | [Every reaction named](desktop-light/u17-reaction-page.png) · [Heart pressed after choosing it](desktop-dark/u17-reaction-page-pressed.png) | [Every reaction named](mobile-dark/u17-reaction-page.png) · [Heart pressed after choosing it](mobile-light/u17-reaction-page-pressed.png) |
| U18 the crumbs | [With Back to Discussions](desktop-light/u18-breadcrumb.png) · [An 80-character board name at 900px](desktop-dark/u18-breadcrumb-long-board-name.png) | [With Back to Discussions](mobile-dark/u18-breadcrumb.png) · [An 80-character board name](mobile-light/u18-breadcrumb-long-board-name.png) |
| U18 the Living Brief's links | [Where this came from, open](desktop-light/u18-brief-targets.png) | [Where this came from, open](mobile-dark/u18-brief-targets.png) |
| U18 Topic tools without JavaScript | [Opened from the head's link](desktop-dark/u18-topic-tools-native.png) | [Opened from the head's link](mobile-light/u18-topic-tools-native.png) |
| O3 the next unread topic | [The last page's end](desktop-light/o3-next-step.png) | [The last page's end](mobile-dark/o3-next-step.png) |
| O5 a grouped reply on a phone | Not pictured: desktop keeps its layout | [Closer to the reply it continues](mobile-light/o5-grouped-reply.png) |

Every capture exists in each project and theme folder where the spec takes it; the table links one of each. The opener named on page 2, post paragraphs that wrap "pretty", a signature once per author per page and each post's time as its link are checked by the spec and by PHPUnit, not pictured.

## Measurements

**Page weight (U17).** Page 2 of the long topic contains 20 posts. The first two columns are the original measurements. The last column comes from a local Chromium session as the Paging Reader after the review fixes. HTML and gzip sizes can vary with the session, IDs and fixture state.

| Page 2 | Stage 3 | Original Stage 4 | Review fixes |
| --- | ---: | ---: | ---: |
| HTML bytes | 647,902 | 268,548 | 267,238 |
| Gzip bytes | 24,025 | 18,392 | 18,210 |
| Forms with CSRF tokens | 410 | 59 | 51 |
| Most forms in one article | 20 | 2 | 2 |
| Inline SVG icons | 587 | 236 | 236 |

Page 1 after the fixes measured 266,455 bytes, 18,226 gzipped, with 51 forms and 235 icons. Both pages had exactly one shared reaction form. Counts use the HTML response including inert templates, with per-article form counts taken from the rendered page. A separate kernel fixture gave each post one, two and then three distinct reactions. All 20 articles retained two forms at each step for a third-party reader.

**Heights that must not change (U18).** The topic's crumbs and the brief's two links take block padding up to 44px and give it back with a negative margin. Measured on Stage 3 and on this branch, signed in, the subheader's height in pixels (and the height of each crumb's box):

| Page | Width | Stage 3 | Stage 4 |
| --- | --- | ---: | ---: |
| A topic, from a board or the Inbox | 1280, 1024 with touch, 900 | 61 (crumbs 22.4) | 61 (crumbs 45) |
| A topic, from a board or the Inbox | 390 phone | 61 (crumb 44) | 61 (crumb 44) |
| A topic, from Discussions or a tag | 1280, 1024 with touch, 900 | 83.4 (crumbs 22.4) | 83.4 (crumbs 45) |
| A topic, from Discussions or a tag | 390 phone | 105 (crumb 44) | 105 (crumb 44) |
| A board | every width above | 61 | 61 |
| A tag | 1280 and 1024 / 900 / 390 | 76.9 / 73.1 / 64.4 | 76.9 / 73.1 / 64.4 |

The Living Brief's card is 387.7px on desktop and 536.2px on a phone on both. A crumb answers clicks over its whole 45px box on a topic opened from a board or the Inbox; opened from Discussions, where **Back to Discussions** has its own 44px row under the crumbs and is drawn after them, a crumb answers over 30px of height (22px on Stage 3).

The first evidence run on this branch found that the earlier rules moved things, which the spec had not been able to measure: it switched rules off with an inline `<style>`, which the page's `style-src 'self'` refuses. With 44px minimum heights the topic's subheader was 105px from Discussions above 760px, a tag page's subheader was 21.6px taller at every width, and the brief's card was 6.4px shorter. The spec now switches rules off through a constructed style sheet, and the rules above replaced those.

**A grouped reply on a phone (O5).** In the fixture's "A reply in two parts" at 390 × 844, Carol's second reply, grouped with her first, starts its text 53px below the end of the reply it continues, where Stage 3 left 65px. Its row is 32px instead of 44px, and its ⋯ is still 44px, starting where the post above's text ends. A reply that is not grouped starts its text 126.8px below the post above on both, and on desktop every post in the topic is as tall as on Stage 3. Each post's time is now a 24px link where the time was 21px tall, and no post's text moved for it.

## Original browser results

`thread-lighter-pages.spec.ts` before review, each run on a freshly seeded database:

| Project and theme | Passed | Skipped by the spec |
| --- | ---: | ---: |
| Desktop and phone, light | 21 | 1 |
| Desktop and phone, dark | 21 | 1 |

The skip in each run is the grouped reply, a phone layout, on desktop.

### Related specs beside Stage 3

Stage 4 changes markup, styles and scripts that 34 other spec files measure or click: the 33 that Stage 3 compared with Stage 2, and Stage 3's own `thread-navigation`. They ran on `45892e7`, 29 in one batch and the five longest alone (`gate-a`, `mobile-controls`, `thread-mobile-recovery`, `thread-view-remediation` and `thread-navigation`), each run on a freshly seeded database and in the order of Stage 3's final run. Failures were compared with Stage 3's by test title.

Four files failed only on Stage 4, because they read markup this stage changes on purpose. `f0f9f5b` brings them up to date:

- `conversation-reactions` counted three copies of a reaction's form in a post while a toggle was on its way, and the page now prints them only when a picker opens. Both tests now fill the desktop picker before the toggle and the ⋯ menu during it, so the lock is also checked on a copy made mid-toggle, and the response bound releases both.
- `composer-taxonomy-release-b`, `header-marks` and `thread-intelligence` expected Topic tools open without JavaScript on a wide screen. They now open them from the head's link at every width. `thread-intelligence`'s no-JavaScript brief test had failed that way on a phone, on Stage 3 and `main`, and now passes in both projects.

Those four then ran again alone on a freshly seeded database, with `composer-expansion`, whose four timeouts late in the batch did not come back alone, and `wysiwyg-composer`, which Stage 3 also ran alone. **Nothing fails only on Stage 4.** `thread-navigation`, Stage 3's own spec, passes as it did there: 54 passed and 4 skipped. `mobile-board-topic` also ran alone on a freshly seeded database on each side, because its 320 × 667 test, which keeps the opening post's first paragraph above the reply box, failed late in both batches at the same height: alone it passes on both, and the same three other tests fail on both.

| Spec | Failing on Stage 4 | Failing on Stage 3 |
| --- | ---: | ---: |
| `a11y` | 12 | 12 |
| `admin-remediation` | 1 | 1 |
| `avatar-display` | 2 | 2 |
| `community-inbox-theme` | 2 | 2 |
| `composer-expansion` (run alone) | 6 | 6 |
| `composer-phase3-journeys` | 1 | 1 |
| `composer-taxonomy-release-b` (run alone) | 2 | 2 |
| `conversation-mentions` | 6 | 6 |
| `fluent-icons` | 2 | 2 |
| `gate-a` | 10 | 10 |
| `header-phone-rows` | 3 | 3 |
| `imladris-forum-surfaces` | 5 | 7 |
| `mobile-board-topic` | 7 | 7 |
| `mobile-controls` | 4 | 4 |
| `role-assignments` | 4 | 4 |
| `startup-geometry` | 3 | 3 |
| `subject-discovery-release-a` | 2 | 2 |
| `thread-control-hierarchy` | 4 | 4 |
| `thread-intelligence` (run alone) | 0 | 1 |
| `thread-member-safety` | 3 | 3 |
| `thread-mobile-recovery` | 1 | 1 |
| `thread-view-remediation` | 3 | 3 |
| `thread-view-study` | 2 | 2 |
| `topic-row-consolidation` | 2 | 2 |
| `wysiwyg-composer` (run alone) | 2 | 2 |

`board-index-hardening`, `composer-shell`, `conversation-reactions`, `fluent-icon-gaps`, `header-marks`, `thread-unread-landing` and `topic-tools` pass on both, and `upload-http` skips all 18 of its tests in this container on both. The failures on both sides are this container's known ones, listed in Stage 2's evidence; `composer-taxonomy-release-b`'s are its theming fixture, which refuses a database whose name lacks "browser". `imladris-forum-surfaces`' no-JavaScript board and topic test passes on Stage 4, which updated it for Topic tools that start closed; on Stage 3 it failed on a phone for that reason, and on desktop for a 404 on a custom emoji's image (`/emoji/a11y_desktop.png`) in that batch.

## Original PHP and asset results

- Full `vendor/bin/phpunit` on the application candidate (`f0f9f5b`, 19:44 UTC): 4,147 tests, 74,974 assertions, one skipped by design, in 2 min 39 s, with two failures. Both were `AppRequestPerformanceTest`'s query budgets. A member's view of a topic's last page now asks for the next unread topic (O3), one query, so a member's topic view took 52 queries where the budget was 51, and the unread-context page 56 where it was 55. With that lookup switched off both stay within the old budgets, so `fc5159a` raises each by that one query, with the reason beside it, and the file passes (8 tests). Nothing else changed after the run.
- `php bin/build-forum-css.php --check`, `npm run check:assets` and `php bin/build-icon-catalogue.php --check` report the generated files current, and all 35 `npm run test:assets` checks pass.
