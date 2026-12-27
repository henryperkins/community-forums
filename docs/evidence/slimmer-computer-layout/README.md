# A slimmer computer layout: evidence

[Decision](../../adr/0078-slimmer-computer-layout.md) · [Plan](../../superpowers/plans/2026-12-23-slimmer-computer-layout.md) · [The phone layout's evidence](../slimmer-phone-layout/README.md)

Every picture is a real page. In the pairs the left side is `main` (`22bc490f`) and the right side is this branch, on the same database, signed in as the same administrator. The window is 1280 × 800, at device scale 2. The people and topics are samples.

The [desktop refinement pass](desktop-refinement.md) compares the changes that followed the review with PR #131 at `381304db`. Its screenshots and measurements use their own matched sample.

The [finishing pass](desktop-finish.md) compares the next local revision against that first pass, including reading widths at larger text sizes, first-screen counts, writing and recovery.

The [review follow-up](review/README.md) compares the fixes for draft recovery, the title field, header fit, control contrast and typing performance with `8cb29681`.

## Pages, before and after

| Page | What to look at |
| --- | --- |
| [Discussions](before-after-discussions.png) | All nine sample topics fit. The header has the only filled button, and the side list ends above the fold |
| [A board](before-after-board.png) | One line for the board, one for what it is for, then its six topics |
| [A topic](before-after-topic.png) and [a solved one](before-after-solved.png) | One way back with Star, Watch and Tools beside it. Pictures stand beside the words, and every post of the solved topic fits |
| [Writing a reply](before-after-reply.png) and [the same, full screen](before-after-full-reply.png) | The box rests on one line and opens when it is used. Full screen is one column with Preview under the words |
| [The Inbox](before-after-inbox.png) and [with a topic open](before-after-inbox-topic.png) | Six topics instead of three, each with its star and ⋯. The topic opens beside them |
| [Boards](before-after-boards.png) | Two menus instead of nine buttons, and one line for each board and topic |
| [A conversation](before-after-conversation.png) and [New message](before-after-new-message.png) | The list, the conversation and its details on one ground, and a box of one line |
| [New topic](before-after-new-topic.png) | Read straight down: board, title, tags, tools, words |
| [Notifications](before-after-notifications.png), [Search](before-after-search.png), [Following](before-after-following.png), [Top contributors](before-after-top-contributors.png), [Members online](before-after-members-online.png) | The name, its choices and its tools on one line, then plain rows |
| [Tags](before-after-tags.png) and [one tag](before-after-tag.png) | Tags in two columns. A tag's page has the tools of Discussions |
| [A profile](before-after-profile.png) | No dark card. The numbers take one line, and activity starts on the first half of the screen |
| [Profile settings](before-after-profile-settings.png), [Composing](before-after-composing.png), [Security](before-after-security.png) | The list of sections beside the section, two fields to a line, no boxes around groups |

## This branch in other conditions

| Picture | Pages in it |
| --- | --- |
| [Dark theme](dark.png) | Discussions, a topic, a topic open in the Inbox, a conversation |
| [Text at twice its size](doubled-text.png) | Discussions, a topic, New topic, Profile settings |
| [A window 861px wide](861px.png), the narrowest with this layout | Discussions, a topic, the Inbox, Profile settings |
| [A window 1920px wide](1920px.png) | Discussions, a topic, a topic open in the Inbox, Boards |
| [A tablet held sideways, by touch](touch.png), 1024 × 768 | Discussions, a topic, the Inbox, a conversation |
| [Without JavaScript](no-javascript.png) | Discussions, a topic, New topic, the Inbox |
| [A visitor](visitor.png) | Discussions, a topic, Boards, a profile |

## Measurements

### The first screen

1280 × 800, the same data on both. "Starts at" is the top of the first item's first words, in pixels from the top of the window. "Boxed parts" counts what has a frame or a ground of its own on the first screen, people's pictures included.

| Page | Starts at | Whole items in view | Height of an item | Boxed parts | Height of the page |
| --- | --- | --- | --- | --- | --- |
| Discussions | 359 → 121 | 5 → 9 | 84 → 64 | 21 → 8 | 1,153 → 800 |
| A board | 467 → 147 | 3 → 6 | 93 → 64 | 19 → 9 | 1,141 → 800 |
| A topic | 453 → 258 | 0 → 2 | 132 → 84 | 26 → 21 | 2,149 → 1,204 |
| A solved topic | 435 → 226 | 1 → 4 | 153 → 111 | 24 → 20 | 1,622 → 807 |
| The Inbox | 213 → 121 | 3 → 6 | 190 → 105 | 15 → 8 | its own scroller |
| Boards | 469 → 160 | 5 → 6 | 44 → 24 | 17 → 8 | its own scroller → 800 |
| Messages | 151 → 121 | 5 → 5 | 65 → 62 | 27 → 19 | one screen |
| Notifications | 234 → 124 | 8 → 8 | 63 → 45 | 19 → 8 | 821 → 800 |
| Search | 530 → 168 | 2 → 4 | 143 → 91 | 12 → 8 | its own scroller → 800 |
| Following | 233 → 124 | 3 → 7 | 146 → 91 | 12 → 16 | 2,804 → 1,648 |
| Top contributors | 230 → 124 | 8 → 10 | 53 → 45 | 20 → 18 | 1,025 → 800 |
| Tags | 302 → 164 | 7 → 7 | 51 to 74 → 45 | 15 → 10 | 809 → 800 |
| A tag | 521 → 165 | 3 → 3 | 85 → 64 | 19 → 10 | 825 → 800 |
| A profile's activity | 623 → 331 | 2 → 2 | 41 → 64 | 18 → 11 | 815 → 800 |
| Members online | 316 → 122 | 4 → 5 | 53 → 62 | 20 → 17 | 800 |
| Profile settings | 644 → 269 | 1 → 7 | 46 → 36 | 15 → 20 | 1,676 → 1,077 |

An item in Profile settings is a field. A row of a profile's activity and of Members online is taller than before, because a mouse and a finger now get the same row. A page can't be shorter than the window, 800px.

**The frame.** The header is 56px high instead of 72px. The side list is 232px wide instead of 240px, its rows are 34px instead of 44px, and in the sample forum it ends at 454px, where it was 1,100px tall and scrolled.

**A topic.** The words of a post are 17px on lines of 26px, instead of 18px. A line is as long as before, 80 characters in the middle case and 85 at most, so it ends before the topic's column does. A reply of one line is 100px high instead of 187px, and the box at the foot rests at 44px instead of 54px.

**A conversation** shows six whole messages instead of two, because the box under it is 67px high instead of 314px.

**Settings pages,** in pixels: Profile 1,676 → 1,077, Security 1,369 → 927, Privacy 1,087 → 800, Appearance 1,418 → 1,002, Reading 1,175 → 800, Composing 1,087 → 800, Boards 1,829 → 1,264, Connections, Blocks and Email 1,087 → 800, Account 1,234 → 820.

### Typing

What the browser spends on styles for one letter, in milliseconds, with the number of elements it restyles in brackets. Each cell is 36 letters typed in each of three rounds on one computer, one version after another, with the quickest and the slowest round.

| Where, at 1280px | `main` | This branch |
| --- | --- | --- |
| A reply in the first sample topic | 8.7–9.5 (692) | 6.4–7.6 (279) |
| A message | 6.0–6.2 (459) | 3.9–4.0 (165) |
| New topic | 5.0–5.3 (362) | 3.7–4.3 (150) |

At 390px a letter costs what it costs on the phone layout's branch or less: 5.2–5.8 against 6.5–6.7 for a reply, 3.5–3.7 against 3.5–4.1 for a message, 2.5–2.7 on both for a new topic.

### While a page loads

The browser's own score for how far a page jumps (cumulative layout shift; 0 is none), with the scripts arriving 0.7 seconds after they are asked for:

| Page at 1280px | `main` | This branch |
| --- | --- | --- |
| A topic, as a member | 0.014 | 0.000 |
| A topic, as an administrator | 0.019 | 0.000 |
| A solved topic, as a member and as an administrator | 0.033, 0.046 | 0.000 |
| A conversation | 0.033 | 0.000 |
| The Inbox | 0.013 | 0.001 |
| New topic | 0.025 | 0.000; 0.156 when its scripts take over a second together |

Discussions, a board, Boards, a profile, Notifications, Search and Profile settings stand still on both.

### Weight

Compressed, as a member's page loads it.

| | `main` | The phone layout | This branch |
| --- | --- | --- | --- |
| Styles | 112.9 KB | 133.5 KB | 127.6 KB |
| Scripts | 77.0 KB | 79.3 KB | 78.7 KB |
| Discussions, a page of HTML | 8.7 KB | 8.9 KB | 8.1 KB |
| A topic | 23.1 KB | 23.4 KB | 22.3 KB |
| The Inbox | 14.8 KB | 14.8 KB | 13.8 KB |

The computer layout takes 5.9 KB of styles away again, because the rules it replaces are deleted.

## Every control has a place

Every button, link, menu, field and form was listed on `main` and on this branch and compared: 145 pages for four people (an administrator, two members and a visitor) and 96 less common ones for eight, such as private, archived and hidden boards, polls, held and deleted posts, a published brief, pictures, link previews, a suspended member and a group's owner. Each was compared at 1280 and at 861px, and 39 opened menus, panels and boxes at 1280px. What is no longer in the same place is in the [decision's table](../../adr/0078-slimmer-computer-layout.md#what-leaves-a-computers-page), with where it went.

On a tablet held sideways (1024 × 768, by touch) every control of 238 pages was measured. Four were smaller than a finger needs, on phones too, and now have their full area.

The phone's pages were compared picture by picture with the phone layout's branch: 91 pages at 390 and 320px and 96 less common ones at 390px. What differs is listed under [Also changed on phones](../../adr/0078-slimmer-computer-layout.md#also-changed-on-phones).


## Checks

On Linux with PHP 8.3.6, MariaDB 10.11.14, PHPUnit 11.5.56, Playwright 1.61.1 and Chrome for Testing 159.0.8154.112. Firefox is 162.0.2 and WebKit is WebKitGTK 2.52.6.

- **PHPUnit, the whole suite:** 4,238 tests with 77,975 assertions, 1 of them skipped and none failed, on the finished branch, in three parts side by side, each on a database of its own.
- **Built files:** `composer check:forum`, `composer check:icon-catalogue` and `npm run check:assets` say they are current, and the 35 checks of `npm run test:assets` pass.
- **This change's own browser checks:** `tests/browser/desk-layout*.spec.ts`, ten files, at 1280px: 262 pass, all of them on the finished branch. `tests/browser/phone-layout*.spec.ts`, seven files, at phone width: 230 pass there too.
- **In the letters of other systems:** the forum is drawn in each computer's own interface font, so the 222 checks that existed then also ran in Selawik, which Microsoft drew to the measures of Windows' Segoe UI, and the 230 in Android's Roboto. In both, 145 pages were compared row by row with Inter's at 861, 1024, 1280 and 1920px. This found two faults, now fixed: on Drafts, "New topic" slipped up beside a draft's words, and a row on a profile's Commends list was 43px high by touch. All checks pass in both. In DejaVu Sans, a wide font that some Linux desktops use, a few lines wrap earlier and nothing is cut or covered. On Linux the browser checks now always draw in Inter, or in Liberation Sans where Inter is not installed (`tests/browser/fonts.conf`), and pass in either.
- **The forum's older browser checks:** 126 files ran at phone width and at 1280px, those that change settings, drafts, uploads or the member list on data of their own. Every failure left also happens on `main`. Where this layout is meant to differ, the older check now says what the page shows.
- **After the review:** 28 of those older files, and the draft and upload files, ran again on the result at both sizes: the ones that open New topic, a list, a topic, Search, a menu of the header or a message after an action. Again only what fails on `main` is left. Two checks met the new question about another board's topic and now answer it. `member-surfaces` 129, which fails on `main` because it expects an older header, has this layout's sizes and passes. `thread-navigation` U8 fails at phone width in a database that the tag files have used, because they reorder the tags, and passes in one of its own.
- **After the fixes that Firefox and WebKit led to** (below): the 225 checks that existed then, 56 of the 230 at phone width, 17 older files that open the reply box, New topic or a list at 1280px, and the draft and upload files at both sizes. Again only what fails on `main` is left. `composer-shell` asks whether a reply box grows with its text; it now does so in a window where the box has room to grow.

### In Firefox and in Safari's engine

145 pages at 861, 1024, 1280 and 1920px, and 153 menus and folds at 861 and 1280px, were opened in Firefox and in WebKit and compared with Chromium. Nothing is wider than its window, cut off or covered. WebKit draws native menus 52px high instead of 44, breaks a few lines elsewhere and, on Linux, has no passkeys. 24 everyday steps end the same in WebKit: a reply, bold words, the menus, the Inbox, the Tab key, search, a new topic and a message.

170 of the 222 checks that existed then pass in Firefox as they are written. The other 52 need what Playwright can't do in an installed Firefox, such as touch, high contrast and a page without JavaScript, or measure more finely than Firefox places things. Each reason was read, and none is a fault of a page.

Four faults came out of it and are fixed:

- **A window that crosses a breakpoint, on `main` too.** Safari before 26.5 keeps the styles of the old width ([WebKit bug 310086](https://bugs.webkit.org/show_bug.cgi?id=310086)). Of 17 pages turned from upright to sideways, 13 kept the layout for a tablet held upright until the next page. `app.js` now asks for the layout again. Of 212 turns, 61 used to end in another layout than a new page has. 9 still differ, by the moment they were measured or the number of people online. The check for it runs in Chromium, which never had the fault.
- **The opened reply box, on `main` too.** It had a scroll bar with one line in it, in every browser, because the editor kept its usual height in a lower box. It now takes the room there is, and scrolls when a reply is longer.
- **A draft with two versions.** On New topic the buttons that settle it were under the window's edge. They stay in sight.
- **New topic's tags.** In WebKit they stood under the word "Tags". They stand beside it.

### Fail on `main` too

The list in the [phone layout's evidence](../slimmer-phone-layout/README.md#fail-on-main-too) holds here as well. `members-people-remediation` 103 (at both widths) and 321 join it; that file runs on a database of its own. `thread-mobile-recovery` 311 fails now and then on both.

`create-menu-subheader` without scripts at 861px fails on `main` and passes here.

### Review

One fresh review read the whole change against its plan before it was finished. It found nothing critical, three faults to fix and eight small ones:

- **New message** reached under the window's edge while an announcement was up.
- **New topic** waited a second for an editor that an operator had switched off, and its plain form put **Create topic** below the first screen.
- **New** on a board opened an unfinished topic for another board without asking.
- Small ones: the Subjects menu was cut at 420px, a Search result was read by key in another order than it was drawn, a post's and a conversation's name were hard to hit, Following had lost the sentence that says what it lists, a message after an action touched the header, and two passages said something untrue.

Everything that a page got wrong has a check that failed before its fix. One is left: with the Tab key, React, Quote and **Accept answer** come after a post's text although they are drawn above it, as on `main`.

### PR #131 follow-up

These checks cover local changes to `518bd237` with asset manifest `ccdf4183a7f1bd38`. The pictures and earlier measurements above describe the original branch.

- **Writing.** Hold the composer script until the title has been entered or the board changed. A draft arriving from another board leaves the native edits available for comparison. After discarding an older device copy, reload without typing again and check the new title with account sync on and off. From a populated board, check the recovery choices without scripts and with the editor switched off. Old `#new-topic` links reveal the header link.
- **Inbox and Messages.** Double the text size with both side columns open at 1920 and 2560px. Check reading width, overflow and controls. At 861 × 320 and 1280 × 320, press **Select** and the Inbox menu where they are drawn. Check first-post guidance on both sides of the 860 and 900px boundaries. Open **Report** on a message longer than the reading pane with and without scripts.
- **Lists.** Remove a tag through **Subjects** and check the destination keeps both the order and Unread. On recent activity, profile topics and posts, and both Following views, hover over the time and check the exact UTC label. Check that a click reaches the intended topic or post, using the title link when scripts are off.

On Windows with PHP 8.3.38 and Playwright 1.61.1, Chromium 149.0.7827.55 and WebKit 26.5 each passed 28 targeted desktop checks and eight phone checks. One desktop check simulates a secondary touchscreen by matching the stylesheet's `any-pointer: coarse` conditions while keeping a mouse primary. A separate check uses Playwright's touch emulation. Chromium also passed 20 draft recovery and tag selection checks from `composer-phase3-drafts.spec.ts` and `composer-taxonomy-release-b.spec.ts`.

The remaining 117 Chromium cases passed across `desk-layout-inbox`, `desk-layout-lists`, `desk-layout-messages`, `desk-layout-others` and `desk-layout-writing`. That brings this follow-up to 145 Chromium desktop layout cases and 209 browser cases in total. The Forum CSS, icons, catalogue and generated asset checks passed, along with all 35 asset and Worker tests. The three replacement files match the SHA-256 values in `config/assets.json`.

On Linux with PHP 8.2.36, MariaDB 10.11.19 and PHPUnit 11.5.56, `composer test -- --display-skipped` passed 4,221 of 4,222 tests with 77,924 assertions. The one skipped migration 0077 rehearsal passed separately with 26 assertions on its required empty `retroboards_thread_intelligence_clean` database. The final run used a temporary `APP_KEY` and a 768 MB CLI memory limit after the initial container runs exposed a missing key and an insufficient memory limit.

### PR #131 review fixes, 2026-12-26 UTC

Local changes to `dc00117a` produced manifest `62ad4eae29b1627b`. The previous assets failed seven new Chromium checks covering the draft races, reaction picker, read toggle and empty Inbox. The profile case used a separate fixture with a 22-reply conversation.

| Area | What the checks established |
| --- | --- |
| Drafts | Hold the rich editor import in one tab while a second tab saves a Feedback topic. The first tab keeps its General title and blank body, and both stored copies still hold the original Feedback draft. Resolve a separate conflict, switch boards and verify both stores and the published test topic. |
| Board eligibility | Resume a writable hidden board from a device copy and an account copy without adding it to the picker. Type before the script starts or while an account check is pending. A late hidden-board response offers the original destination. A late 404 keeps the two copies separate and requires a destination when the account copy is chosen. |
| Clicks and selection | Place the last reaction over the sticky reply box and add and remove it. Check the read toggle and the first letter separately at 861, 900, 1023 and 1024px. Select all unread rows, open each in turn and confirm the empty view has no selection controls. |
| Links to posts | Open a page-two reply from recent activity in desktop and mobile Chromium with scripts on and off. The PHP test opens the same post on page one for a guest and page two for a reader who chose ten posts per page. It checks Recent activity, Posts, Commends and Following. |

On Windows, PHP 8.3.38 served the built files to Playwright 1.61.1. Chromium 149.0.7827.55 passed all 55 desktop writing, 25 desktop Inbox layout, 13 Inbox preview, 30 Phase 3 draft and 32 draft recovery cases across the runs and focused reruns. Additional checks covered profile and feed navigation, the board margin, reactions, touch and mobile layouts. WebKit 26.5 passed the seven draft scenarios and the desktop and mobile checks for the affected controls and links. These were local browser runs with disposable databases and emulated touch.

The reruns separated a fixture with an extra solved topic, kept an administrator's opening post in chronological order with the replies, and tested horizontal overflow against the available page width with the Windows scrollbar. The profile and Inbox cases also passed together after seeding the corrected conversation.

WebKit showed a 45px offset on Following in two combined runs. The same test passed alone and in the combined reruns with tracing. With optional Playwright tracing enabled, the title field stayed hidden in two runs that deliberately withheld the composer script. Those attempts stopped before typing. All seven draft scenarios passed together with the repository's normal tracing setting of `off`. The cause of the timing differences is unconfirmed.

Linux PHP 8.2.36, MariaDB 10.11.19 and PHPUnit 11.5.56 ran `COMPOSER_PROCESS_TIMEOUT=0 composer test -- --display-skipped`. Of 4,223 tests, 4,222 passed with 77,939 assertions. Migration 0077 skipped on the shared test schema and passed separately with 26 assertions on its required empty schema. The Forum CSS, icon, catalogue and manifest checks passed, as did all 35 asset and Worker tests. The three new files matched the manifest hashes. The three previous release entries stayed unchanged.

### The last round on Linux

`dc00117a` was checked once more on Linux, in the setting that [Checks](#checks) describes: all 230 phone checks passed, and 246 of the 247 computer checks. That run, the older files and the review of the pull request led to four small changes, now joined with the fixes above:

- **A conversation at twice the text size.** "Start of the conversation" never wrapped, so the conversation scrolled sideways: by 2px at 1920px with both side columns open, which is the check that failed, and by 5px at 901px. `main` has it too, by up to 61px at 320px. The words now take a second line. A conversation scrolls by itself and doesn't widen its page, so `conversationSideways` in the helpers asks the conversation, now at 320, 390, 901, 1280, 1920 and 2560px.
- **A first visit to Messages.** What a new member has to do before a first message touched the sentence above it, on `main` too. It stands 14px under it, measured at seven widths from 390 to 1280px, with and without scripts.
- **A draft you have just discarded.** A discard reaches the account as its page is left, after the next page was made. New topic for another board, opened straight from there, asked about that draft again and went on to a page without a choice of board. `member-surfaces` 256 found it. The page now finishes that discard instead of asking.
- **The Inbox's short words.** `InboxView::needsShortOrder()` has a unit test of its own, as the review asked: the last count that leaves room for an order's full words, for 14 pairs of a scope and an order. Changing any of its three figures by one fails it.

The joined branch passed all of this layout's own checks and the whole PHP suite, as [Checks](#checks) says, then the draft and upload files at both sizes and 23 older files that open the Inbox, New topic, a reply box, a topic, a conversation or a profile. The first and the third of these changes were tried in Firefox and in WebKit. Its asset manifest is `9c5d1f867a81c44d`, and the three previous release entries are unchanged.

Before the join, the checks had also passed in Selawik's widths and at phone width in Roboto's, and 62 older files had run, 57 at each size: the ones for drafts, uploads, New topic, Messages, the Inbox, the header, tags, topics and lists. A few of their checks need data that no other file has changed, and pass on their own. In both rounds only what fails on `main` is left.

Every control was listed once more on the joined branch and compared as [above](#every-control-has-a-place): the 145 everyday and 96 less common pages at 1280 and 861px, the 39 opened menus, panels and boxes at 1280px, and the same 241 pages at 390px against `main`. Nothing is lost beyond the decision's list. On a phone, two places have controls one tap further away than on `main`, and [Also changed on phones](../../adr/0078-slimmer-computer-layout.md#also-changed-on-phones) names them now: the home page's Notices and **Edit wiki**.

One check is steadier. `create-menu-regressions` 80 pressed **New** before a conversation on a phone had settled, and the late scroll closed the menu. On a busy computer that failed in about half of its runs, with `main`'s code too. The helper now waits until the page stays where it is.

### After `381304db`

That commit decides about another board's draft once the account has answered. It matches the account's copy with the exact discard or post instead of going by the tab's memory of it, and the side list's board buttons are locked along with the form. Its checks add eight draft cases at each size and five of **New topic** at 1280px.

On Linux the joined branch passed all 262 checks at 1280px and all 230 at phone width, the draft files (82 at each size), the upload files (39 at each size) and the whole PHP suite. Of eight older files that open **New topic** or a writing box, four of them at both sizes, only `member-surfaces` 418 fails, as on `main`. A draft that was just discarded was tried again in Firefox and in WebKit. The asset manifest is `3b7503f7a74c8437`, and the three previous release entries are unchanged.

### Older checks brought up to date

`c94576e6` changed what a computer's page shows on purpose, and the older checks for it stayed as they were. On 2026-12-27, with `main` at `90cb55d3`, 36 checks in 16 older files expected an earlier look: 32 at 1280px, two at phone width and two at both. They now say what the page shows. No page was changed for them.

The numbers are lines in the files on `main`. "×2" is two checks on one line.

| What the page shows now | Checks |
| --- | --- |
| The side list and the list of conversations stand beside a page only where there is room for its text, and wait behind a button elsewhere | `auth-hardening` 80, `chrome-consistency` 90 and 112, `header-hardening` 259, `header-phone-rows` 153, `header-unread-marks` 200, `icons-follow-ups` 215 ×2 and 304, `inbox-reading-hardening` 157, `member-navigation` 313 |
| **Format** holds the formatting commands and can keep them as a row | `chrome-consistency` 165 |
| Marks are larger on a computer, and those on a row follow the icon setting too | `fluent-icon-gaps` 238 and 314, `fluent-icons` 94 and 139, `fluent-icons-complete` 122, 151 and 241, `header-marks` 307, 331 and 846, `nav-marks` 225 and 269, `row-marks` 484 |
| A count has a comma from 1,000. On a computer the header's counts have a quiet ground, and the bell's stands beside the bell | `header-marks` 348 (phone), `header-unread-marks` 84 ×2 and 153 |
| One row of the side list holds the current board, also when a folder lists it again | `chrome-consistency` 233 (both) and 340 (phone), `nav-marks` 310 |
| A dot parts author and board, a read title is semibold, a post's ⋯ has the color of the text, and an author's number stands under the name at 200% text | `row-marks` 233, `subject-discovery-release-a` 318 (both), `thread-control-hierarchy` 736 and 867 |

The 16 files ran at both sizes on `main` and on this change, and all 36 pass here. All 140 older files have now run since `c94576e6`, at 1280px and at phone width. What still fails is on the lists under [Fail on `main` too](#fail-on-main-too).

Four checks also need data that certain other files haven't used, on `main` and here. At phone width `icons-follow-ups` 274 fails after the three `fluent-icon` files, `inbox-accessibility-hardening` 96 and `inbox-controls-polish` 180 after `forum-inbox-remediation`, and `webhooks` 126 after `theming-remediation`. Each passes on data of its own.

## Seen on `main` too, and left for their own changes

- `.env.example` sets `UPLOADS_PATH=` to nothing, so a new installation writes uploads under `/2026/12` at the root of the disk (`src/Core/Env.php`, `config/config.php`).
- Marking a topic read from a board returns to the top of the board.
- The initials in the smallest pictures are 8 to 9px, and the links in a brief's list of sources can be 6 to 10px wide.
- A table in a narrow post breaks inside words, which PR #123 rebuilds.
- Paper prints the header and the side list.
- A theme package that sets `--surface` but not `--surface-page` leaves pages white.
- The date under a topic's title never says its year, and people's names in **Participants** are only in a tooltip.

## Not verified

- Installed Safari. WebKit on Linux has its engine, but not its fonts and controls or a tablet's own behavior.
- A real tablet or phone, and a real on-screen keyboard.
- What a screen reader says. The names of the controls and the Tab order were checked.
- An installed theme package.
