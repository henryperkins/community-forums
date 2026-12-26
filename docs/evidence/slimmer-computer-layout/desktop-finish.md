# Finishing the desktop layout

The browser screenshots compare the [first local pass](desktop-refinement.md) on the left with the refined page on the right. Both use PR #131 at `9989244a`, the same sample community and the same viewport. Relative times advance between captures. The 11 supplied concepts guided the hierarchy, spacing and interaction states. The forum keeps its own name, data, preferences and available actions.

The first pass used asset manifest `72c1ca5484e4ac88`. The visual pass used `fff7bfc1fe46ec77`. The final build `4b481509475fd98f` changes editor synchronization and its generated assets. The Markdown, reload and resting reply dock comparisons use the unmodified PR head `3b7503f7a74c8437` as their starting manifest and the final build on the right. We reused earlier captures where the changes did not affect the view. The two Undo pairs isolate the change from `3deb9c70afc9b9e7` to `9c02c53d575c0908`. The plain New topic pair compares that latter build with the visual pass.

## Browsing and reading

| Compare | What to check |
| --- | --- |
| [Discussions](finish/discussions.png) and [a board by keyboard](finish/board.png) | Read titles use weight 600, unread titles 700 and a dot. Tags, author, board, reply count and time have separate places. The focused link has its own ring. The shortcut and category share a count, with one current-page marker. |
| [Boards](finish/boards.png) | Category, linked board and previews have distinct levels. The preview titles and empty states start 16px inside the board. Author names share a column and times stay at the end. This directory has no per-reader topic state, so it makes no unread claim. |
| [An open topic](finish/topic.png) and [actions in dark mode](finish/actions.png) | The continuation by the same writer keeps its time and actions on one line. The next unread link clears the reply dock. Prose stays at 17px with 1.55 line height and a 65ch limit at standard size. |
| [Search](finish/search.png) | Literal matches stand out. **Topic** and **Reply** follow the title, so two hits with similar excerpts are easier to tell apart. The service returns these two types. The board, attribution and date give context. |
| [Notifications](finish/notifications.png) and [at twice the text size](finish/notifications-200.png) | The icon, actor, event and topic lead into an aligned time. A two-digit time pushed a word onto the next line in both builds with a fixed 1,000px column. Letting the list grow to 40rem at large sizes restored the seventh event at 1280px and above. |
| [A member](finish/profile.png) and [Messages](finish/messages.png) | Six pairs of colors distinguish initials in both themes. Uploaded avatars take precedence. Masked authors have no member-specific color. Community rank, reputation, badges and staff roles convey different facts. |

[Long names](finish/long-names.png) can wrap, and [forced colors](finish/forced-colors.png) retain the current and focused destinations. The default sidebar stays flat and white in light mode. Saved backgrounds still apply. **Primary tags** are shortcuts. **Browse all tags** opens the catalogue. **Filter by tag** starts at **Any tag**. Search applies a choice directly. Discussions keeps **Apply filter** for its form.

## Making space to read

[Inbox in dark mode](finish/inbox.png) · [125%](finish/inbox-125.png) · [200%](finish/inbox-200.png) · [Messages at 150%](finish/messages-150.png) · [Profile settings](finish/settings.png) · [Settings at 200%](finish/settings-200.png) · [Without scripts](finish/settings-native.png)

These are widths in CSS pixels inside the window, measured on the same member’s topic and settings form. The reply control and the text beside an avatar have different measures.

| Window | Inbox reply at 100% | At 125% | At 150% | At 200% | Profile fields at 200% |
| --- | --- | --- | --- | --- | --- |
| 861 | 545 → 561 | 777 → 780 | 777 → 780 | 777 → 780 | 476 → 803 |
| 1024 | 708 → 724 | 674 → 780 | 674 → 780 | 780 → 780 | 630 → 966 |
| 1280 | 555 → 780 | 444 → 734 | 401 → 780 | 401 → 780 | 515 → 848 |
| 1440 | 673 → 673 | 555 → 780 | 489 → 780 | 462 → 780 | 588 → 963 |
| 1920 | 683 → 683 | 565 → 780 | 499 → 780 | 472 → 780 | 525 → 899 |

At 1279 and 1280px the standard reply now measures 780px. The 408px queue returns first. The global sidebar returns at 88rem of usable shell width, 1418px in Chromium with a 10px scrollbar gutter. At that step, the reply narrows from 780 to 658px and the paragraph from 615 to 604px. Keeping both lists then is useful for triage. At doubled text the reader stays in one pane even on a large monitor. Its sample paragraph has 710px and the heading takes two lines. Messages keeps a 770px input. Settings moves section links into a menu when needed.

The smallest reply across the sweep at 112.5% was 632px, at 946px just as the sidebar returned. At 125% it was 709px at 1050px. From 150% through 200% it stayed at 780px. The heading took at most two lines and the Messages field measured 770px throughout those larger sizes.

The enhanced layout can fold navigation without changing the saved sidebar choice. Without scripts, the board list still has a way back to the page. The header is 56px at normal desktop size. A second line keeps the routes accessible where enlarged text needs it.

## Writing and recovery

- [New topic](finish/new-topic.png) keeps **New** accessible. **Create topic** leads when enabled. The toolbar and editor share a focus boundary. The shortcuts follow the member's send preference. [At 861px with 200% text](finish/format-200.png), the sample title fits, the editor starts at 459px instead of 549px and the previous 19px of horizontal overflow is gone.
- [New topic without scripts](finish/native-topic.png) uses the same title weight and adapts to the width of the writing column. A plain form with missing fields keeps an outlined submit action. Using it takes the writer to the missing field. A complete form has a filled action. With the editor running, an unavailable action stays muted and disabled.
- [A reply by touch](finish/inline-reply.png), [a full reply](finish/full-reply.png) and [a correction](finish/correction.png) use the same tools. Escape from desktop New topic moves to visible draft status. Escape from a topic reply minimizes it.
- [Different drafts](finish/two-drafts.png) show the source, known save time, permitted destination and a short passage near the first difference. [Different draft settings](finish/changed-tags.png) also count as a difference. [Matching copies](finish/selector.png) share a summary. Each source still has its own **Resume** because choosing it identifies a particular saved version. Destructive actions stay separate. The external board picker distinguishes **Posting paused** from **No new topics**.

## First screen

The [original PR comparison](README.md#the-first-screen) fits all nine of its sample topics. This comparison uses 17. At 1280 × 800 both local builds show ten whole rows in Discussions. The first row starts at y=112 and is 63.6px high. This measures the row box. The original comparison measured the top of its first words.

| List | Whole rows before → after | First row | Matched views | With more rows |
| --- | --- | --- | --- | --- |
| Discussions | 10 → 10 | 64px | 35 | 4 |
| One board | 10 → 10 | 64px | 35 | 8 |
| Boards previews | 8 → 8 | 34px | 35 | 1 |
| Inbox | 7 → 7 | 105px | 35 | 5 |
| Conversations | 5 → 5 | 62px | 21 | 0 |
| Search | 3 → 3 | 91px | 35 | 0 |
| Notifications | 7 → 7 | 45px | 35 | 1 |
| Profile activity | 6 → 6 | 64px | 35 | 0 |

The last two columns span five widths and seven modes. Of 266 pairs with both lists visible and the same sample count, 247 were unchanged, 19 gained rows and none lost rows. A whole row has its entire rectangle inside the 800px viewport. Fourteen Messages pairs were excluded because at least one showed the reader alone. At 861px and doubled text, the larger profile badges wrapped and moved the first activity row from y=719 to y=764. Both views have a partial row and zero whole rows.

## Functional corrections

The three earlier draft fixes in `381304db` remain in place. Additional regressions exercise the following independently of the visual comparisons.

- **Editor and drafts.** Late loading must respect input already typed, pasted, cut or dropped and preserve focus and Undo. Different copies with the same base revision still require review, including after a failed lookup or reload. Discarding a displayed device copy must leave the other account copy available. Recovery never infers equality from a title. See [the composer contract](../../../COMPOSER.md).
- **Source and formatting.** [Switching editor modes without editing](finish/source.png) used to rewrite hyphen lists with asterisks. The original Markdown now survives that round trip and an untouched correction. A quick switch to Source could also show new formatting while both saved drafts still held the previous text. A regression test pauses the editor clock, applies Bold, switches immediately and checks both stores and the [reloaded result](finish/reload.png) with no more typing.
- **Undo across boards.** An older account check could replace a focused Undo button or hide a restored account draft even though its record survived. [While restoring](finish/restoring.png), the form pauses and names the operation. [When it finishes](finish/undo.png), Resume gets focus. A superseded response cannot replace these choices. Tests delay that exact response, exercise keyboard activation and check newer saves on the device and account separately.
- **Inbox.** Removing the opener used to undercount replies. The preview uses the maintained reply count and calculates the number of additional visible posts separately.
- **Navigation.** A late stylesheet could place the wrong Inbox pane first. Focus follows the selected reader, settings section or return control across layout changes. Search menus account for a stable scrollbar gutter.
- **Attribution.** Tests cover anonymous posts, a missing or mismatched topic opening, escaped search hits and literal punctuation. A missing opening cannot establish attribution for a topic.

## Verification

The local run used disposable MariaDB databases and Playwright. The 2,308 paired Chromium views include long names, empty and populated lists, selected and unread rows, menu and recovery states, light and dark themes, enlarged text, touch, forced colors, script-free visits and [phone checks](finish/phone.png) at 320, 390 and 430px. WebKit and Firefox each supplied 465 more views in light, dark and doubled text. The visual pass refreshed 860 of the Chromium comparisons. The list counts, header and pane measurements in those captures matched the preceding pass. We also checked the plain and enhanced title field in all three engines at four text sizes. The sample title fit before, during and after interaction across 360 cases. Longer titles remain editable on one line.

A separate scan used 16, 18, 20, 24, 28 and 32px root type across five pages at 850px high. The enhanced set used 120 widths and the script-free set used 64, from 861 to 2560px. No measured header controls overlapped by more than two pixels on both axes. No page exceeded the viewport by more than one pixel in those 5,520 layouts.

The Linux suite ran on PHP 8.2.36, MariaDB 10.11.19 and PHPUnit 11.5.56. Of 4,242 tests, 4,241 passed with 78,060 assertions. The one skipped test, the migration 0077 down and up rehearsal, passed separately with 26 assertions on its required empty database. The icon, catalogue, Forum CSS and asset checks passed. All 35 Worker tests passed. The 34 staged and 26 delivery files matched the manifest.

The full layout runs passed 322 desktop and 237 phone cases in Chromium, 322 desktop cases in Linux WebKit and 32 shell cases in Firefox. The final editor change received separate writing, switching and draft runs. The 64 draft recovery and 19 mobile recovery cases passed. The following differences remain visible in the results.

- Windows WebKit passed 312 of 322. Nine failures involve Tab skipping ordinary links, reproduced in plain HTML with scripts on and off. These checks passed on Linux WebKit. The other test checked the page before sign-in finished. It passed four reruns with the test waiting for the redirect.
- The Chromium rich editor set passed 57, skipped 11 and failed two assertions about the [resting reply dock](finish/dock.png). Both also failed on the unmodified PR. The desktop prompt uses a 34px line height and the phone prompt uses 16px text. The test expects reading typography there. The expanded editor uses 17px text. The assertions are unchanged.
- Standalone TypeScript 6.0.3 still reports the same CSS import and Milkdown plugin errors as the unmodified PR. The production build passed.

The 62 automated accessibility scans over 31 pages and two themes reported no violations and left color contrast incomplete. A separate check sampled 320 foreground and background combinations in 31 groups. The lowest ratio was 5.7 to 1. The composer checks included 60 pixel samples behind the send icon in Messages. The painted area is 32px inside a 44px target. The checks used browser touch emulation. Physical touchscreens, installed Safari and screen readers remain untested.
