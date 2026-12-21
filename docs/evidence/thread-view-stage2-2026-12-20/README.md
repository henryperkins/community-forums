# Thread view Stage 2 evidence

Stage 2 of the December 9, 2026 thread-view audit: U1–U3 and U11–U14, the audit's control hierarchy. The captures come from `tests/browser/thread-control-hierarchy.spec.ts` on the final candidate, using RetroBoards' seeded content, the spec's own fixture topic and the Elladan member account. Playwright's desktop project uses 1280 × 800 and its mobile Chromium project uses 390 × 844 with touch, at device scale 2. Each project ran once in light and once in dark (`RB_COLOR_SCHEME`). Names ending in `-native` were taken with JavaScript off; `-320` at 320 × 667; `-large-text` with a 32px root size, which is 200% text. The audit's own before captures (A1–A13) show the same surfaces on `main` at `03c75eb`. [Decision](../../adr/0074-thread-view-stage-2-control-hierarchy.md) · [Plan](../../superpowers/plans/2026-12-20-thread-view-stage-2-control-hierarchy.md)

| Finding | Desktop | Phone |
| --- | --- | --- |
| U1 Star, Watch and Topic tools in the head | [Head](desktop-light/u1-head.png) · [Watch panel](desktop-dark/u1-watch-panel.png) · [Confirmed](desktop-light/u1-watch-confirmed.png) · [Daily digest, Email off](desktop-dark/u1-watch-daily-digest.png) · [Refused channel save](desktop-light/u1-watch-refused.png) · [Starred in place](desktop-dark/u1-starred.png) | [Head](mobile-light/u1-head.png) · [Head at 320px](mobile-dark/u1-head-320.png) · [Watch panel](mobile-light/u1-watch-panel.png) · [Confirmed](mobile-dark/u1-watch-confirmed.png) · [Daily digest, Email off](mobile-light/u1-watch-daily-digest.png) · [Starred, no JavaScript](mobile-dark/u1-starred-native.png) |
| U2 one ordered post menu | [Own post's menu](desktop-light/u2-menu.png) | [Reactions first](mobile-light/u2-menu-react-first.png) · [Named tiles](mobile-dark/u2-menu-names.png) · [320px](mobile-light/u2-menu-names-320.png) · [200% text](mobile-dark/u2-menu-names-large-text.png) · [No JavaScript](mobile-light/u2-menu-react-first-native.png) |
| U3 accept once, change on purpose, Undo | [Accept answer](desktop-light/u3-accept-offered.png) · [Accepted with Undo](desktop-light/u3-accepted-undo.png) · [Change confirmation](desktop-dark/u3-change-confirm.png) · [Changed with Undo](desktop-dark/u3-changed-undo.png) · [No JavaScript](desktop-light/u3-change-confirm-native.png) | [Accept answer](mobile-dark/u3-accept-offered.png) · [Accepted with Undo](mobile-light/u3-accepted-undo.png) · [Change confirmation](mobile-light/u3-change-confirm.png) · [Changed with Undo](mobile-dark/u3-changed-undo-native.png) |
| U11 the word reputation | [Default text](desktop-light/u11-reputation.png) · [200% text](desktop-dark/u11-reputation-large-text.png) | [Default text](mobile-light/u11-reputation.png) · [200% text](mobile-dark/u11-reputation-large-text.png) |
| U12 a quiet resting toolbar | [At rest](desktop-light/u12-rest.png) · [On hover](desktop-dark/u12-hover.png) | Unchanged on touch |
| U13 a report form that names its post | [Form](desktop-light/u13-report-form.png) · [Reported](desktop-dark/u13-reported.png) | [Form](mobile-dark/u13-report-form.png) · [Reported](mobile-light/u13-reported.png) |
| U14 your own reaction | [Chips](desktop-light/u14-chips.png) · [Dark](desktop-dark/u14-chips.png) | [Chips](mobile-light/u14-chips.png) · [Dark](mobile-dark/u14-chips.png) |

Every capture exists in all four project and theme folders where the spec takes it; the table links one of each.

## Measurements

- **Head on phones.** At 360px "Starred", "Not watching" and "Tools" share one row (331 of 332px with Larger icons). From 360px up the phone head is one 22px line taller than `main`'s. Below 360px Star and Watch show their marks only, and at 320 × 667 the head is `main`'s height.
- **Opening paragraph at 320 × 667.** The mobile boards plan of December 6 keeps the opening post's first paragraph above the collapsed reply dock (`mobile-board-topic.spec.ts`). The labelled head row broke it by 100px, and the reputation word by 11px (paragraph bottom 600.75px, dock top 590px). With the marks-only head and the word left out below 360px it holds again.
- **The word reputation.** Desktop post heights are unchanged at default and 200% text: the 71px avatar rail holds the 67px word, and at 200% its 141px holds the 134px word. On a 390px phone each post with a number grows 17.7px. The word's colour, `--text-faint`, measures at least 4.5:1 against the post in both themes (the spec asserts it).
- **Reaction chips.** The resting edge is `--border-strong`: 4.76:1 on white and about 5.9:1 on the dark surface, up from 1.49:1. The chosen chip's 2px edge does not change its size.

### Review correction for the reputation label

Reviewing `383dddbd` with Windows Chromium exposed a narrower 7ch author rail: the label extended 2.05px outside its left edge at default text and 4.09px at 200% text. The shared desktop avatar and grouped-reply spacer now use `max(48px, 8ch)`, with the phone grid and the caption hidden below 360px preserved. With asset release `d9a6abf1dd6c7954`, Playwright 1.61.1 and Chromium 149.0.7827.55 passed the U11 cases and the 320 × 667 opening-paragraph and reply check on freshly seeded private databases in both light and dark schemes. Seven tests passed per scheme and the mobile-only caption case was skipped on desktop. The tests checked label containment, whole words, contrast, post overflow, accessible name at narrow widths, and the opening paragraph clearing the reply dock. The original captures and measurements above record the earlier layout.

## Browser results

`thread-control-hierarchy.spec.ts` on the final candidate, each run on a freshly seeded database:

| Project and theme | Passed | Skipped by the spec |
| --- | ---: | ---: |
| Desktop and phone, light | 50 | 6 |
| Desktop and phone, dark | 50 | 6 |

The six skips in each run are cases that belong to the other project: five phone-only cases (the touch menu and the 320px reputation rule) skipped on desktop, and the hover case skipped on the phone.

### Related specs beside `main`

The branch changes markup and styles that 23 other spec files measure or click. Each ran on the final candidate in the same batches and order as on `main` at `595908a` (a separate worktree, server and database, each batch on a freshly seeded database), and failures were compared by test title. Nothing fails only on the branch, and a [rerun beside a clean `main`](#rerun-beside-a-clean-main) agrees. `header-marks` and `topic-tools` passed in full on the branch, so they needed no comparison.

| Spec | Failing on the branch | Failing on `main` | Only on the branch | Only on `main` |
| --- | ---: | ---: | ---: | ---: |
| `a11y` | 12 | 12 | 0 | 0 |
| `admin-remediation` | 0 | 0 | 0 | 0 |
| `avatar-display` | 2 | 2 | 0 | 0 |
| `community-inbox-theme` | 2 | 2 | 0 | 0 |
| `composer-taxonomy-release-b` | 2 | 2 | 0 | 0 |
| `conversation-reactions` | 0 | 5 | 0 | 5 |
| `fluent-icon-gaps` | 0 | 0 | 0 | 0 |
| `gate-a` (run alone) | 8 | 10 | 0 | 2 |
| `header-phone-rows` | 3 | 3 | 0 | 0 |
| `imladris-forum-surfaces` | 6 | 6 | 0 | 0 |
| `mobile-board-topic` | 3 | 3 | 0 | 0 |
| `mobile-controls` (run alone) | 4 | 17 | 0 | 13 |
| `role-assignments` | 4 | 4 | 0 | 0 |
| `startup-geometry` | 3 | 3 | 0 | 0 |
| `thread-intelligence` | 1 | 1 | 0 | 0 |
| `thread-member-safety` | 2 | 2 | 0 | 0 |
| `thread-mobile-recovery` (run alone) | 1 | 1 | 0 | 0 |
| `thread-unread-landing` | 0 | 0 | 0 | 0 |
| `thread-view-remediation` (run alone) | 3 | 4 | 0 | 1 |
| `thread-view-study` | 1 | 2 | 0 | 1 |
| `topic-row-consolidation` | 2 | 2 | 0 | 0 |

The failures on both sides are this container's known ones: axe findings, branding colours, theme fixtures that reset with the checkout's path, the reply box's frame on composer pages, the landscape preview's header and older header assumptions. They are not diagnosed here. The failures only on `main` are `main`'s own versions of tests that pass on the branch: touch reactions in the phone menu (`conversation-reactions`, `mobile-controls`), the watch's channel editor (`thread-view-study`, `thread-view-remediation`) and focus after a topic workflow change (`gate-a`).

Files marked "run alone" were rerun by themselves on a fresh database. In the batch, `mobile-controls` collected 429 responses from the application's own rate limits after three thread specs before it, and one `thread-mobile-recovery` draft test timed out; both pass alone. `gate-a` always runs alone, because its theme package case leaves a theme active.

Where a test fails on both sides with different numbers in its message, the numbers are page heights that Stage 2 changes; the assertion that fails is the same.

### Composer and icon specs, run after the pull request opened

Six more spec files open a post's Edit or Quote, or count icons on the topic page, and were missed by the comparison above. Four of them failed only on the branch, because Stage 2 moved two controls: on your own post the pill holds Edit and Quote is a row of the ⋯ menu. `composer-expansion`, `composer-phase3-journeys`, `conversation-mentions` and `wysiwyg-composer` now open Edit from the pill when it shows and from the menu otherwise, and Quote on your own post from the menu. Each side then ran on a freshly seeded database. `main`'s run of the three composer files overlapped another run, so some of its extra failures may be timing.

| Spec | Failing on the branch | Failing on `main` | Only on the branch | Only on `main` |
| --- | ---: | ---: | ---: | ---: |
| `composer-expansion` | 6 | 6 | 0 | 0 |
| `composer-phase3-journeys` | 1 | 11 | 0 | 10 |
| `composer-shell` | 0 | not run | 0 | 0 |
| `conversation-mentions` | 6 | 7 | 0 | 1 |
| `fluent-icons` | 2 | 2 | 0 | 0 |
| `wysiwyg-composer` | 2 | 9 | 0 | 7 |

The failures on both sides are the reply box's frame on composer pages, the composer's preview colours and caret test, the 320px reply, and `fluent-icons` counting two marks in the accepted answer's flag where both sides draw one. `composer-phase3-journeys`' desktop T02 case was fixed after its batch started and passed in both projects when rerun alone.

### Rerun beside a clean `main`

The `main` side of both tables above ran in a worktree whose `vendor` directory linked to this checkout's. Composer's autoloader follows that link, so that server drew `main`'s templates, styles and scripts with the branch's PHP classes. On December 20 all 29 files ran again on this branch's head `b5cb69a`, in a worktree with its own server and database, and on `main` at `595908a` with its own `vendor`: the same files in the same order on each side, each side on a freshly seeded database, and `wysiwyg-composer` alone. Failures were compared by test title. **Nothing fails only on the branch.**

| Spec | Failing on the branch | Failing on `main` |
| --- | ---: | ---: |
| `a11y` | 12 | 12 |
| `admin-remediation` | 1 | 1 |
| `avatar-display` | 2 | 2 |
| `community-inbox-theme` | 2 | 2 |
| `composer-expansion` | 6 | 9 |
| `composer-phase3-journeys` | 1 | 3 |
| `composer-shell` | 0 | 2 |
| `composer-taxonomy-release-b` | 2 | 2 |
| `conversation-mentions` | 6 | 7 |
| `conversation-reactions` | 0 | 5 |
| `fluent-icon-gaps` | 0 | 0 |
| `fluent-icons` | 2 | 2 |
| `gate-a` | 10 | 15 |
| `header-marks` | 2 | 2 |
| `header-phone-rows` | 3 | 3 |
| `imladris-forum-surfaces` | 7 | 7 |
| `mobile-board-topic` | 7 | 7 |
| `mobile-controls` | 4 | 16 |
| `role-assignments` | 4 | 4 |
| `startup-geometry` | 3 | 3 |
| `thread-intelligence` | 1 | 1 |
| `thread-member-safety` | 3 | 3 |
| `thread-mobile-recovery` | 1 | 2 |
| `thread-unread-landing` | 0 | 0 |
| `thread-view-remediation` | 3 | 3 |
| `thread-view-study` | 2 | 2 |
| `topic-row-consolidation` | 2 | 2 |
| `topic-tools` | 0 | 0 |
| `wysiwyg-composer` (run alone) | 2 | 2 |

Some counts are higher on both sides than in the first run (`admin-remediation`, `imladris-forum-surfaces`, `mobile-board-topic`, `thread-member-safety`); each of those tests fails on both sides. `header-marks`' Topic tools wrapping test, which passed on the branch in the first run, fails here on both sides at the same check, the decision topic's Status row; the branch renamed it, so the two titles differ. `main`'s extra composer failures from the overlapped run mostly did not come back: `composer-phase3-journeys` fails 3 on `main` rather than 11, and `wysiwyg-composer` 2 rather than 9.

## PHP and asset results

- Full `vendor/bin/phpunit` on the final candidate, `096f5f5` with these documents: 4,084 tests, 44,302 assertions, one skipped by design, in 2 min 54 s (PHP 8.3, MariaDB 10.11). It also passed on `b00675c` before the last style rule.
- `php bin/build-forum-css.php --check`, `npm run check:assets` and `php bin/build-icon-catalogue.php --check` report the generated files current, and all 35 `npm run test:assets` checks pass.
- An unanchored code review of the whole branch found that Undo was checked only when the page was drawn. The fix and its five tests are in `b00675c`; the review's other notes are answered in the decision record.
