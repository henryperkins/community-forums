# A slimmer phone layout: evidence

[Decision](../../adr/0077-slimmer-phone-layout.md) · [Plan](../../superpowers/plans/2026-12-22-slimmer-phone-layout.md)

Every picture is a real page. In the original before-and-after pairs the left side is `main` (`22bc490f`) and the right side is the submitted PR #130 (`59e1c43a`), on the same database, signed in as the same administrator. The window is an emulated phone's, 390 × 664, which is what a browser's own bars leave of a 390 × 844 screen, at device scale 2. The people and topics are samples. Follow-up review evidence appears below.

## Pages, before and after

| Page | What to look at |
| --- | --- |
| [Discussions](before-after-discussions.png) and [the same, scrolled](before-after-scrolled.png) | The first topic starts at 148px instead of 491px. Only the row of sections stays while you scroll |
| [A board](before-after-board.png) | The name with **Follow**, what the board is for, its tools, then the topics |
| [A topic](before-after-topic.png), [a solved one](before-after-solved.png) and [further down](before-after-topic-scrolled.png) | Star, Watch and Topic tools are marks beside the way back. Posts have no frame, and rank and reputation are one line |
| [Writing a reply](before-after-reply.png) | The box rests on one line and opens when it is used |
| [The Inbox](before-after-inbox.png) and [a topic opened in it](before-after-inbox-topic.png) | Checkboxes come with **Select**. The topic is read on the page itself |
| [Boards](before-after-boards.png) | Each board with its latest topics on one line each |
| [Messages](before-after-messages.png), [a conversation](before-after-conversation.png) and [New message](before-after-new-message.png) | The head says who the conversation is with and whether they are here, once. **New message** is a page |
| [Notifications](before-after-notifications.png) | Seven on the first screen instead of two |
| [Search](before-after-search.png) | The field, the number of results and three choices on two lines |
| [Following](before-after-following.png), [Top contributors](before-after-top-contributors.png), [Members online](before-after-members-online.png) | The name and its choices on one line, then plain rows |
| [Tags](before-after-tags.png) and [one tag](before-after-tag.png) | Two lines for a tag. A tag's page starts like a board's |
| [A profile](before-after-profile.png) | No dark card. The numbers and what you can do take one line each, and five tabs fit on one line |
| [Profile settings](before-after-profile-settings.png), [Composing](before-after-composing.png), [Security](before-after-security.png) | Each page is named after its section, and **All settings** opens the others |
| [New topic](before-after-new-topic.png) | One page: the action at the top, the tools at the foot, 474px for the words instead of 246px |
| [The side menu](before-after-side-menu.png) | What the header doesn't have, without scrolling |

## This branch in other conditions

| Picture | Pages in it |
| --- | --- |
| [Dark theme](dark.png) | Discussions, a topic, the Inbox, a conversation |
| [Text at twice its size](doubled-text.png) | Discussions, a topic, the Inbox |
| [A phone 320px wide](320px.png) | Discussions, a board, a topic, a conversation |
| [A phone on its side](sideways.png) | Discussions, a topic |
| [Without JavaScript](no-javascript.png) | Discussions, a topic, New topic, and the side menu, which stands above the page there |
| [A visitor](visitor.png) | Discussions, a topic, a board |

## Measurements

### The first screen

390 × 664, the same data on both. "Starts at" is the top of the first item, in pixels from the top of the window: its first words, or its row on Boards, Notifications and Top contributors. "Boxed parts" counts what has a frame or a ground of its own on the first screen.

| Page | Starts at | Whole items in view | Height of an item | Boxed parts | Height of the page |
| --- | --- | --- | --- | --- | --- |
| Discussions | 491 → 148 | 1 → 4 | 152 → 98 | 10 → 2 | 1,952 → 1,051 |
| A board | 492 → 213 | 1 → 4 | 164 → 97 | 9 → 2 | 1,637 → 876 |
| A topic | 571 → 317 | 0 → 0 | 361 → 205 | 14 → 6 | 2,998 → 1,612 |
| A solved topic | 552 → 314 | 0 → 1 | 270 → 134 | 14 → 7 | 2,164 → 1,054 |
| The Inbox | 255 → 148 | 2 → 3 | 156 → 124 | 9 → 2 | its own scroller → 960 |
| Boards | 530 → 223 | 1 → 6 | 79 → 44 | 6 → 2 | 1,311 → 753 |
| Messages | 195 → 149 | 5 → 5 | 65 → 66 | 13 → 7 | one screen |
| Notifications | 274 → 141 | 2 → 7 | 118 → 73 | 12 → 2 | 1,334 → 828 |
| Search | 626 → 253 | 0 → 3 | 190 → 129 | 9 → 3 | 1,445 → 791 |
| Following | 343 → 171 | 1 → 3 | 226 → 143 | 8 → 6 | 4,183 → 2,482 |
| Top contributors | 268 → 141 | 4 → 10 | 65 → 52 | 14 → 12 | 1,218 → 785 |
| Tags | 318 → 228 | 4 → 7 | 58 → 49 | 12 → 3 | 887 → 664 |
| A tag | 607 → 220 | 0 → 3 | 178 → 104 | 11 → 3 | 1,237 → 664 |
| A profile's activity | 1,016 → 455 | 0 → 2 | 53 → 64 | 14 → 5 | 1,433 → 754 |
| Members online | 417 → 237 | 4 → 5 | 51 → 57 | 16 → 10 | 1,290 → 802 |
| Profile settings | 503 → 147 | 1 → 5 | 73 → 68 | 9 → 9 | 2,278 → 1,348 |

What stays at the top of a scrolled page is 45px instead of 116px. A conversation shows six whole messages instead of three, because its box rests at 63px instead of 83px and nothing repeats above it. In the Inbox a topic opened in place starts at 122px instead of 291px, and its reply line is on the first screen (578px; it was at 854px).

Settings pages, 390px wide, in pixels: Profile 2,167 → 1,348, Security 1,464 → 1,076, Privacy 1,008 → 666, Appearance 2,073 → 1,000, Reading 1,285 → 898, Composing 918 → 664, Drafts 899 → 664, Connections 902 → 664, Account status 1,392 → 976, Email 1,148 → 795. A page can't be shorter than the window, 664px.

### Typing

What the browser spends on styles for one letter, in milliseconds, with the number of elements it restyles in brackets. Each cell is 36 letters typed in each of three rounds on one computer, with the quickest and the slowest round where they differ. A phone's processor is slower, so read the pairs and not the milliseconds.

| Where | Phone, `main` | Phone, this branch | 1280px, `main` | 1280px, this branch |
| --- | --- | --- | --- | --- |
| A reply in a topic of 20 posts | 6.4–7.1 (523) | 5.9–6.9 (280) | 8.1–8.9 (735) | 5.1–5.3 (328) |
| A message | 4.2–4.8 (335) | 3.8–3.9 (149) | 6.1–6.8 (533) | 3.0–3.1 (216) |
| New topic | 2.8 (134) | 2.3–2.4 (73) | 5.1 (367) | 2.8–3.0 (172) |

The rewrite behind the lower numbers changed no look: every element's computed styles were compared before and after it on 385 common pages and states and on 24 lists of less common ones, for eight people at 390 and 1280px. None differed. Two states it had not opened were then caught by the checks below and fixed.

### While a page loads

The browser's own score for how far a page jumps (cumulative layout shift; 0 is none), with the scripts arriving after the first paint:

| Page at 390px | `main` | This branch |
| --- | --- | --- |
| A topic | 0.029–0.081 | 0.000 |
| New topic | 0.361 | 0.000; 0.500 when its scripts take over a second |
| Profile settings | not measured | 0.000 |

At 1280px nothing changed: 0.047 and 0.019 on two topics, 0.025 on New topic.

### Weight

| | `main` | This branch |
| --- | --- | --- |
| Styles, compressed | 113.7 KB | 134.6 KB |
| `app.js` and `composer.js`, compressed | 76.1 KB | 78.0 KB |
| Discussions, a page of HTML, compressed | 9.2 KB | 9.4 KB |
| A topic | 23.8 KB | 24.3 KB |
| The Inbox | 15.4 KB | 15.5 KB |

The phone layout adds 21 KB of styles. A browser loads them once and keeps them, because a style file's name changes only when what is in it does.

## Every control has a place

Every button, link, menu, field and form was listed on `main` and on this branch and compared: 91 lists (53 pages as an administrator, 21 as a member, 17 as a visitor) and 96 more of less common pages, for eight people, such as private, archived and hidden boards, polls, held and deleted posts, a published brief, pictures, link previews, a suspended member and a group's owner. About 18,000 controls were compared at phone width and as many at 1280px. What is no longer in the same place at phone width is in the [decision's table](../../adr/0077-slimmer-phone-layout.md#what-leaves-a-phones-page), with where it went. At 1280px every control is where it was, and in a board that isn't listed the header's **New** now starts a topic there.

## Original checks at `59e1c43a`

The original submission recorded checks on Linux with PHP 8.3.6, MariaDB 10.11.14, PHPUnit 11.5.56, Playwright 1.61.1 and Chrome for Testing 159.0.8154.112.

- **PHPUnit, the whole suite, on the originally submitted sources:** 4,200 tests and 77,784 assertions, 1 skipped, none failed. It ran in three parts side by side, each on its own database.
- **Built files:** `composer check:forum` and `npm run check:assets` say they are current, and the 35 checks of `npm run test:assets` pass.
- **This change's own browser checks:** `tests/browser/phone-layout*.spec.ts`, seven files. At phone width 213 pass and 3 are skipped by design. At 1280px the 10 that apply there pass.
- **The forum's older browser checks:** every file that opens a page changed here ran at phone width and at 1280px, on this branch and on `main`, each on its own fresh data. The original report found no additional failures in those runs. The subsequent review reproduced failures described below. Where the phone layout is meant to differ, the older check now says what the phone shows.

### Fail on `main` too

The numbers are lines in the files on `main`. "×2" fails at both widths.

| File | Tests |
| --- | --- |
| `a11y` | 192, 319, 492, 567 |
| `account-settings-repairs` | 405, 484 |
| `admin-appearance-followup`, `admin-dashboard`, `content-console` | 155 at 1280px and 250; 472; 98 and 339 |
| `auth-polish` | 126 ×2, 229 ×2 |
| `avatar-display`, `members-select-contrast`, `members-people-remediation` | 133; 81; 43 |
| `board-index-remediation` | 92, 113 |
| `branding-drafts`, `branding-palettes`, `branding-public-theme`, `branding-styles` | 92 and 177; 200 ×2; the six "admin save reaches public selections"; 165 ×2 and 183 |
| `chamfer-removal` | all 30 |
| `chrome-consistency`, `header-phone-rows` | 112, 163, 300 ×2; 231 |
| `community-inbox-theme` | 324, 443, 509, 525 |
| `composer-expansion`, `composer-phase3-tools`, `wysiwyg-composer` | 360, 593 ×2, 639; "T06 late references"; 150 ×2 |
| `composer-upload-reliability`, `draft-recovery` | 436 (axe asks for keyboard access to an open box's scroll area); 111 (source and rich) and 160, where a computer's scrollbar makes 320px 310 |
| `conversation-mentions`, `conversation-motion` | the bare-mention query and both server previews; 93 |
| `create-menu-subheader`, `shared-subheader-context`, `shared-subheader-long-contexts` | the checks without scripts at 861px, where the page is 866px wide |
| `dm-reimagine`, `messages-audit`, `messages-poll`, `messages-refinement` | 65; P1-3 and P2-3; 168; 35, 150, 168, 209 |
| `features-remediation`, `features-toggles`, `role-assignments`, `package-integrations` | 37; 82 and 181; 117 and 258; 33, 41, 50, 65 |
| `field-error-a11y`, `fluent-icons-complete`, `forum-controls`, `forum-refinement` | 94 and 135; 151; 271 ×2; 321 |
| `forum-inbox-remediation`, `topic-row-consolidation` | 189, 288, 361; 276 |
| `gate-a` | 588, 716, 1097, 1127 |
| `header-unread-marks`, `mobile-controls`, `mobile-board-topic` | 81 ×2 and 167; 139; 124 ×2 and 210 |
| `imladris-forum-surfaces`, `rich-content`, `theming-remediation` | 279 ×2 and 410; 70; 208 |
| `member-navigation`, `member-surfaces` | 47 ×2, 245, 268 ×2; 129 and 411 |
| `settings-copy-type`, `settings-layout` | 50; the phantom grid rows at 861px |
| `startup-geometry` | 190 ×2 |
| `tag-discovery`, `tag-first` | 28 and 102; 348 |
| `thread-member-safety`, `thread-mobile-recovery`, `thread-view-remediation`, `thread-view-study` | 467; 157; 728 ×2 and 245; 633 |

### Failed on `main`, pass here

`branding-public-theme` 200, `create-menu-regressions` 205, `fluent-icons` 181, `forum-header` 334, `inbox-accessibility` 94, `inbox-controls-polish` 300, 371 and 413, `mobile-controls` 139 on a phone, `shared-subheader-context` 157, `shared-subheader-long-contexts` 219, `startup-geometry` 420, `thread-control-hierarchy` 643 and 681, `unified-chrome` 742, and `icons-follow-ups` 302, which a check of the new layout replaces.

## Seen on `main` too, and left for their own changes

- `.env.example` sets `UPLOADS_PATH=` to nothing, and an empty value is used as it stands, so a new installation writes uploads under `/2026/12` at the root of the disk (`src/Core/Env.php`, `config/config.php`).
- Marking a topic read from a board returns to the top of the board.
- The initials in the smallest pictures are 8 to 9px.
- At 861px without JavaScript a page is 866px wide.
- The links in a brief's list of sources can be 6 to 10px wide.

## PR #130 review follow-up (2026-12-23)

Review against `59e1c43a` reproduced an unintended topic POST when Return was pressed in a valid title field, including with scripts disabled. The fixed and selectable forms now put a disabled default submitter ahead of their other submit controls. The title's enhancement moves focus into the editor even when the rich module has not loaded. Explicit Create topic and board-change actions continue to work.

- Three links, as well as four, now wrap at enlarged text sizes. Counts have room of their own, and the normal 320px guest header and 99+ counts pass the existing geometry assertions.
- WebKit's native photo file input is contained in the input's own box, keeping the visible Change control and its focus indicator. Photo tests wait for the form to finish enhancing after each response.
- Writing tests wait for the rich editor before tapping it. The delayed editor proof holds the module on the network, fills the native body, and presses Return. Related navigation tests wait for their resulting page.
- The browser draft discard follows the original device write even when an autosave acknowledgement updates its account metadata. The resolved server row and revision remain independently checked. Controlled tests hold the save response, open the draft from a sibling tab, exercise Undo, and preserve an independent identical edit. An independent review checked the exact state and identity comparisons.
- A native participant or status-history disclosure stays in a normal layout box to preserve keyboard navigation. Its full target height is reserved while focused or open, including space for an inset focus ring and its text.
- The broader tests now exercise the actual draft identity that is cleared and the independent open tab that restores its own copy. The archive assertion checks the existing page copy and absence of reply controls. The byline test requires wrapping at enlarged text and keeps the count whole at both sizes. The keyboard walk uses successive Tab presses and allows newly exposed controls to be visited.

### Verification

The follow-up used disposable fixtures, separate databases and evidence directories. The full PHP suite ran on Linux PHP 8.3.33 with MariaDB 11.4.12 and PHPUnit 11.5.56. Browser runs used PHP 8.3.38 on Windows and Playwright 1.61.1 (Chromium 149.0.7827.55, WebKit 26.5 and Firefox 151.0).

| Check | Result |
| --- | --- |
| Full Linux `composer test -- --display-skipped` on the final application files | 4,200 tests, 77,793 assertions, zero failures, one deliberate skip for the dedicated-database migration down/up rehearsal |
| All seven `phone-layout*.spec.ts` files in Chromium before the final focus-ring styling refinement | Mobile 220 passed, 3 design skips. Desktop 11 passed, 212 design skips |
| Affected Chromium checks after that refinement | 28 other cases passed in the affected run, then all 3 header-mark cases and all 3 whole-page keyboard walks passed in focused reruns. One case from the affected selection is desktop-only |
| Topic draft recovery (`composer-phase3-drafts.spec.ts`) and Undo (`thread-member-safety.spec.ts`, D2) | 30 passed and 31 passed respectively, with one D2 design skip. The latter includes the interrupted-response and independent same-word revision checks |
| Related header marks, member board switching and archived-topic behavior | 9 passed, 1 design skip. The changed disclosure geometry and keyboard assertions also passed in the final header-mark rerun |
| Focused phone-layout WebKit checks on final assets | 15 passed, including both new-topic forms during editor load and without scripts, the photo flow at 320px and 390px, and keyboard disclosure activation |
| Separate real HTTP publication and feature-flag probes on final assets across Chromium, WebKit and Firefox | 12 passed, covering actual valid drafts on selectable and fixed boards with scripts off, native board updates retaining both fields, explicit creation after Return, ready-editor creation and three-link layouts using operator feature flags |
| `composer check:forum`, `composer check:icon-catalogue`, `npm run check:assets`, `npm run test:assets` | All current, all 35 Worker checks passed |

The original broad browser evidence above is retained as a record of the submission. The 2026-12-23 follow-up reran the affected and related cases, including regressions the original run missed; its earlier asset names were superseded by the rebuilds in `19c1f2d3` and `4dcc45c5`. The current generated assets are recorded in the 2026-12-24 follow-up below.

### Captures after review

- [99+ counts at 320px in Chromium](review-130/header-counts-320-chromium.png)
- [Engagement off, three links at 320px and doubled text in Chromium](review-130/header-three-links-engagement-off-chromium.png)
- [Messages off, three links at 320px and doubled text in Firefox](review-130/header-three-links-dms-off-firefox.png)
- [Selected photo on the 320px settings page in WebKit](review-130/photo-selected-320-webkit.png)
- [Status history reached and opened by keyboard in Chromium at 390px](review-130/status-history-keyboard-390-chromium.png)

## PR #130 review follow-up (2026-12-24)

Review against `4dcc45c5` found that the evidence README still named assets from before `19c1f2d3`, and that the two time forms on a conversation row could read the clock separately across a unit boundary.

- `templates/partials/dm_list.php` reads the clock once for the list and passes that instant through `dm_time.php` to both `DmTime::label()` calls; `public/assets/app.js` passes one `Date` from `localiseDmTimes()` to `dmTimeLabel()`.
- `post_short_datetime()` resolves `$now` once, and `templates/partials/post.php` passes one instant to both `post_datetime()` and `post_short_datetime()`, so the wide and phone forms share a year boundary.
- Unit tests pin the DM time forms at explicit `$now` unit boundaries, the partial's forwarding of `$now`, and the post forms on both sides of New Year.

### Verification

This run used Linux PHP 8.5.4, MariaDB 11.8.10, PHPUnit 11.5.56 and Playwright 1.61.1 (Chromium 149.0.7827.55, WebKit 26.5, Firefox 151.0). Browser runs used the seeded `retroboards_e2e` database and disposable evidence directories. On this Linux host `system-ui` resolves to DejaVu Sans; a few layout assertions that wrap text at 320–360px failed with those wider metrics, and passed when `FONTCONFIG_FILE` mapped `system-ui` to the Arial-metric Liberation Sans used for the focused reruns below.

| Check | Result |
| --- | --- |
| Full Linux `vendor/bin/phpunit --display-skipped` on the final application files | 4,206 tests, 77,832 assertions, two errors in untouched `ContentAccountingRaceTest` under MariaDB 11.8.10 (`ER_CHECKREAD` 1020), one deliberate skip, eight pre-existing PHP 8.5 deprecations |
| Unit suite (`vendor/bin/phpunit --testsuite unit`) | 917 tests, 46,272 assertions, no failures (eight pre-existing PHP 8.5 deprecations) |
| `phone-layout-writing.spec.ts` in Chromium | 43 passed and 41 design skips on default fonts; the two Linux font-metric failures passed when rerun with Liberation Sans |
| `phone-layout-messages.spec.ts` in Chromium | 18 passed on default fonts; the two Linux font-metric failures passed when rerun with Liberation Sans |
| Affected Chromium checks in `phone-layout.spec.ts` (reader's place in Inbox; post byline/time) and `composer-taxonomy-release-b.spec.ts` (refused-tags panel) | Passed (the post byline/time case passed with Liberation Sans after its default-font failure) |
| Focused WebKit checks (new-topic Return/panel, slash list, timezone pair, refused-tags panel, Inbox place, post byline/time) | 11 passed, 10 design skips |
| Focused Firefox probe (DM time pair in New York, post time label, key code 229 Return in title) | 2 probes passed |
| `composer check:forum`, `composer check:icon-catalogue`, `npm run check:assets`, `npm run test:assets` | All current; all 35 Worker checks passed |

The generated application assets under test are `app-8b5f1cf1cd39d40a.js`, `composer-cdf08f01d879e64d.js` and `forum-theme-style-BXh11Nbz.css`.

## A longer forum name (2026-12-27)

A visitor's header holds **Sign up** and **Log in**, which leave the forum's name 80px on a phone 320px wide, 120px at 360px and 150px at 390px. "WordPress AI Forums" needs more than that on one line, so it ended in "…". It now takes a second line there.

[Before and after](before-after-forum-name.png): `main` at `90cb55d3` is on the left, with the same data on both sides. The rows are a visitor at 390 and 360px, a member at 360px, and the dark theme.

At every width from 320 to 860px the name is whole now and the header is 93px high, as before. The name was cut, and now has two lines, at these widths:

| Font | A visitor | A member |
| --- | --- | --- |
| Inter, as in these pictures | 320–394px | 320–383px |
| Roboto, which Android phones use | 320–376px | 320–372px |

- **Longer names and larger text.** The second line is given while the 48px row holds two, up to text about a third larger. A name that needs a third line, a single long word, and larger text than that end in "…", and the side menu gives the whole name.
- **Browsers.** Chromium, Firefox and WebKit draw the same lines. One difference: WebKit draws no "…" where a word inside a longer name is itself wider than the room, which takes a word of about 13 letters at 320 to 344px. The side menu gives the whole name there as well.
- **Checks.** Two new ones in `phone-layout.spec.ts` and a longer one in `phone-layout-menu.spec.ts` failed before the change.

An iPhone's own font isn't available here, so its widths are not measured.

## Not verified

- A physical iPhone or the installed Safari browser. The follow-up ran automated WebKit and Firefox checks.
- A real on-screen keyboard. The checks shrink the window's visible part as a keyboard does.
- The order in which a screen reader's swipes move through a row. The Tab order was checked.
