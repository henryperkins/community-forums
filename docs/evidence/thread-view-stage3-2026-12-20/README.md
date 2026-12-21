# Thread view Stage 3 evidence

Stage 3 of the December 9, 2026 thread-view audit: U4–U10, U15 and U16, the audit's navigation, feedback and structure, with the owner's decisions 2 (reactions only in a locked topic) and 7 (the first rank is Newcomer) on their recommended options. The captures come from `tests/browser/thread-navigation.spec.ts` on the final candidate, using RetroBoards' seeded content, the spec's own fixture (`tests/browser/thread-navigation-fixture.php`: a 431-post topic over 22 pages whose reader has read to reply 225, a short topic to answer and a tagged topic with a two-line title) and the Paging Reader member account. Playwright's desktop project uses 1280 × 800 and its mobile Chromium project uses 390 × 844 with touch, at device scale 2. Each project ran once in light and once in dark (`RB_COLOR_SCHEME`). Names ending in `-native` were taken with JavaScript off. The audit's own before captures show the same surfaces on `main` at `03c75eb`: A9 the phone pager, A10 the locked topic, A11 the expanded reply box and A7 the phone's first screen. [Decision](../../adr/0075-thread-view-stage-3-navigation-and-feedback.md) · [Plan](../../superpowers/plans/2026-12-20-thread-view-stage-3-navigation-feedback.md)

| Finding | Desktop | Phone |
| --- | --- | --- |
| U5 where the reader is in a long topic | [Pager on page 12](desktop-light/01-pager-page-12.png) · [Page 1 of 22 with the jump](desktop-dark/02-position-page-1.png) · [Landed on the first unread reply](desktop-light/03-jumped-to-first-unread.png) | [Pager on page 12](mobile-light/01-pager-page-12.png) · [Page 1 of 22 with the jump](mobile-dark/02-position-page-1.png) · [Landed on the first unread reply](mobile-light/03-jumped-to-first-unread.png) |
| U6 Skip to reply | [Focused](desktop-light/04-skip-to-reply-focused.png) · [Reply box opened](desktop-dark/05-skip-to-reply-opened.png) | [Focused](mobile-dark/04-skip-to-reply-focused.png) · [Reply box opened](mobile-light/05-skip-to-reply-opened.png) |
| U7 what an action did | [Reaction, no JavaScript](desktop-light/06-reaction-added-native.png) · [Reply posted](desktop-dark/07-reply-posted.png) · [Changes saved](desktop-light/08-changes-saved.png) | [Reaction, no JavaScript](mobile-dark/06-reaction-added-native.png) · [Reply posted](mobile-light/07-reply-posted.png) · [Changes saved](mobile-dark/08-changes-saved.png) |
| U4 the reply box folds away | [A long draft at 1440 × 900](desktop-light/09-long-draft-wide-window.png) · [Minimized, draft kept](desktop-dark/10-minimized-with-draft.png) | [Minimized, draft kept](mobile-light/10-minimized-with-draft.png) |
| U8 the opening post's first lines | Not pictured: the tags follow the opening post at every width | [Textarea editor, 390 × 664](mobile-light/11-phone-first-screen-textarea.png) · [Rich editor](mobile-dark/11-phone-first-screen-rich.png) |
| U9 Mark unread from here | [In the menu](desktop-light/12-mark-unread-menu.png) · [Back at the board's row](desktop-dark/13-marked-unread.png) · [No JavaScript](desktop-light/13-marked-unread-native.png) | [In the menu](mobile-dark/12-mark-unread-menu.png) · [Back at the board's row](mobile-light/13-marked-unread.png) · [No JavaScript](mobile-dark/13-marked-unread-native.png) |
| U10 and decision 2, a locked topic | [Head](desktop-light/14-locked-topic.png) · [No JavaScript](desktop-dark/14-locked-topic-native.png) · [In place of the reply box](desktop-light/15-locked-topic-foot.png) · [Your reply's menu](desktop-dark/16-locked-own-reply-menu.png) | [Head](mobile-dark/14-locked-topic.png) · [No JavaScript](mobile-light/14-locked-topic-native.png) · [In place of the reply box](mobile-dark/15-locked-topic-foot.png) · [Your reply's menu](mobile-light/16-locked-own-reply-menu.png) |
| U15 and decision 7, Newcomer | [Rank](desktop-light/17-newcomer-rank.png) | [Rank](mobile-dark/17-newcomer-rank.png) |
| U16 Catch me up | [Leading page 1](desktop-light/18-catch-up-leading.png) · [Open, with the way to the first new reply](desktop-dark/19-catch-up-open.png) | [Leading page 1](mobile-dark/18-catch-up-leading.png) · [Open](mobile-light/19-catch-up-open.png) |

Every capture exists in each project and theme folder where the spec takes it; the table links one of each. U15's other wording (topic for thread, **Til tomorrow**, "5 MB") is checked by PHPUnit, not pictured.

## Measurements

- **The reply box on a wide screen (U4).** With a 30-line draft at 1440 × 900 the expanded dock is 368px, the cap `max(40dvh, 23rem)`; on `main` it was 381px with a short draft and grew without limit with a long one. The draft scrolls inside a box that keeps at least 90px, about four lines, and Reply stays wholly in view.
- **The pager (U5).** On page 12 of 22 the desktop pager reads "‹ 1 … 11 12 13 … 22 ›" and the phone's "‹ 1 … 12 … 22 ›", in one row, every page at least 44 × 44px and inside a 390px window. Near an end the window fills in ("‹ 1 2 3 4 5 … 22 ›") instead of hiding one page behind "…".
- **The phone's first screen (U8).** At 390 × 664, under a two-line title, three lines of the tagged topic's opening post show above the reply box, in both editors; on `main` none did.
- **Newcomer at 320 × 667 (decision 7).** The opening post's first paragraph ends 7px above the collapsed reply dock, which the mobile boards plan of December 6 asks for. Unclipped, "Newcomer" took the post's head a third line and the paragraph ended 1.5px under the dock.
- **Catch me up (U16).** At 1280px the summary is one line and the strip 42px tall. At 320, 360 and 390px the summary takes its own row under the label, two lines with nothing cut, and the strip is 89px. **Start at the first new reply** is a 44px target. Where the strip leads the stream, the first post now starts 16px below it, as at the divider; with 2px a hovered post's toolbar covered the strip's lower edge by 10px.

## Browser results

`thread-navigation.spec.ts` on the final candidate, each run on a freshly seeded database:

| Project and theme | Passed | Skipped by the spec |
| --- | ---: | ---: |
| Desktop and phone, light | 54 | 4 |
| Desktop and phone, dark | 54 | 4 |

The four skips in each run are cases that belong to the other project: the wide-window draft and the hovered toolbar on desktop, and the phone's first screen in each editor.

### Merge-review reproduction of the rich editor's first click

The U4 Escape test initially failed at its first focus assertion on Windows Chromium, on both projects, even with a private, freshly seeded database. An instrumented desktop probe delayed the lazy Milkdown module by 1.6 seconds. The first click hit the empty composer box while the rich editor and dock controller were absent. Focus stayed outside the composer after the module mounted. With the rich surface visible and the dock wired, the identical click focused the editor, the first Escape closed the suggestion menu, the second folded the dock, and reopening restored focus and the exact typed draft. The test now waits for its selected editor and the dock controller before its first click.

A separate desktop probe delayed the module by four seconds and typed into the native textarea before enhancement. Its value, focus and visible source mode were preserved after the module mounted. This checks the native fallback independently of the enhanced Escape test. The readiness adjustment changes only the browser test.

After integrating Stage 2's revised reputation layout, focused Windows Chromium runs of U4, U8, U11 and U15 on fresh fixtures passed 16 cases in light and 15 in dark, with four project-specific skips in each. The remaining dark case was U8's rich editor phone first screen. Frame measurements at 390 × 664 showed that the dock briefly occupied 170–190px while the editor loaded; once the rich editor and dock controller were ready, it was 77px high and three opening-post lines were above it, with no scroll. Delaying the editor module by 1.4 seconds reproduced both states. U8 now waits for the selected editor and the wired, collapsed dock, then samples the dock and paragraph in the same frame. Its existing two-line requirement is unchanged. Both mobile U8 variants passed again in both light and dark on the final asset release, with the fixture reset before each case. All applicable focused cases therefore passed.

### Related specs beside Stage 2

Stage 3 changes markup, styles and wording that 33 other spec files measure or click: the 29 that Stage 2 compared with `main`, Stage 2's own `thread-control-hierarchy`, and three that page a board's topics or name an upload's size (`board-index-hardening`, `subject-discovery-release-a`, `upload-http`). They ran in one batch on `3dd8b56` and, in the same order, on Stage 2's head `b5cb69a` in its own worktree, server and database, each batch on a freshly seeded database. `main` at `595908a` ran its own copies of the same files the same way. Failures were compared by test title. **Nothing fails only on Stage 3**, beside Stage 2 or beside `main`.

| Spec | Failing on Stage 3 | Failing on Stage 2 | Failing on `main` |
| --- | ---: | ---: | ---: |
| `a11y` | 12 | 12 | 12 |
| `admin-remediation` | 1 | 1 | 1 |
| `avatar-display` | 2 | 2 | 2 |
| `community-inbox-theme` | 2 | 2 | 2 |
| `composer-expansion` | 6 | 6 | 9 |
| `composer-phase3-journeys` | 1 | 1 | 3 |
| `composer-taxonomy-release-b` | 2 | 2 | 2 |
| `conversation-mentions` | 6 | 6 | 7 |
| `fluent-icons` | 2 | 2 | 2 |
| `gate-a` | 10 | 10 | 15 |
| `header-phone-rows` | 3 | 3 | 3 |
| `imladris-forum-surfaces` | 7 | 7 | 7 |
| `mobile-board-topic` | 7 | 7 | 7 |
| `mobile-controls` | 4 | 4 | 16 |
| `role-assignments` | 4 | 4 | 4 |
| `startup-geometry` | 3 | 3 | 3 |
| `subject-discovery-release-a` | 2 | 2 | 2 |
| `thread-control-hierarchy` | 4 | 4 | not on `main` |
| `thread-intelligence` | 1 | 1 | 1 |
| `thread-member-safety` | 3 | 3 | 3 |
| `thread-mobile-recovery` (see below) | 1 | 1 | 2 |
| `thread-view-remediation` | 3 | 3 | 3 |
| `thread-view-study` | 2 | 2 | 2 |
| `topic-row-consolidation` | 2 | 2 | 2 |
| `wysiwyg-composer` (run alone) | 2 | 2 | 2 |

`board-index-hardening`, `composer-shell`, `conversation-reactions`, `fluent-icon-gaps`, `header-marks`, `thread-unread-landing` and `topic-tools` pass on Stage 3. `header-marks`' Topic tools wrapping test fails on Stage 2 and `main`, `composer-shell` fails 2 on `main` and `conversation-reactions` 5 on `main`. `upload-http` skips all 18 of its tests in this container on every side. The failures shared by all three are this container's known ones, listed in Stage 2's evidence; `composer-expansion`'s differ only in post ids.

The batch found two things, fixed before the final candidate: under the wide-screen cap the rich editor's draft conflict notice shrank to nothing and its buttons sat under the reply box's controls (`988bcea`, four `thread-mobile-recovery` tests), and `header-marks` still expected an Open pill beside the conduct topic's lock (`e3f44ff`). `thread-mobile-recovery`, `header-marks` and `composer-expansion` then ran again on a freshly seeded database with the fixes.

- **The landscape preview** (`thread-mobile-recovery`, 844 × 390) fails on all three sides, at different checks. On Stage 2 and `main` the expanded Reply button ends at 432px, below the window; on Stage 3 it is in view, and the test stops at its next check, Minimize being out of reach after the account menu opens and closes. Run with that check made soft, Minimize is out of reach after the menu on Stage 2 and `main` too (the dock sits about 4,000px down the page).
- **`wysiwyg-composer`** failed 7 tests on Stage 3 and 6 on Stage 2 late in their batches, mostly phone timeouts. Run alone on a fresh database each side fails the same 2, the thread reply's default prompt on desktop and phone, which `main` fails as well.

## PHP and asset results

- Full `vendor/bin/phpunit` on the application candidate (`e3f44ff`, 16:53 UTC): 4,132 tests, one failure. `AppBoardIdentityDesignTest`'s board pagination test asserted the default pager's exact class, which a topic's windowed pager does not carry; `d90587f` asserts the windowed pager, and the test passes alone. Nothing else changed between that run and `d90587f`.
- `php bin/build-forum-css.php --check`, `npm run check:assets` and `php bin/build-icon-catalogue.php --check` report the generated files current on `d90587f`, and all 35 `npm run test:assets` checks pass.

### Merge-review PHP checks

Review identified interleavings in whole-topic owner retraction and Mark unread from here. Four deterministic regression cases cover a topic being locked, joined by another member or archived before the owner retracts it, and a reply being removed before the reader marks it unread. All four fail on `a58fe012` and pass with the correction in `cc2e30b`. Focused native PHPUnit passed 32 tests with 326 assertions. The fresh Linux full suite on `cc2e30b` completed with 4,139 tests, 74,661 assertions and one intentional migration rehearsal skip. Subsequent application changes were limited to the integrated Stage 2 CSS and asset retention; the remaining changes were browser-test readiness and evidence documentation. Final asset release: `b17246e3376c1b32`.
