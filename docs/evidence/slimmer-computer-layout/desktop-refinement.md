# Desktop refinements for PR #131

The left half of each picture shows [381304db](https://github.com/henryperkins/community-forums/commit/381304dbcf32add0339f0b438585d957ae6cf2fb). The right half shows the local changes on `9989244a`. Only the [earlier evidence notes](README.md) changed between those commits. Compare the same sample community, signed in as the same member. Relative times advance between captures.

The [final comparisons](desktop-finish.md) follow this first pass. They show the later changes to tag labels, the Inbox, draft recovery and the use of space at larger text sizes.

## What changed

| Before and after | Look for |
| --- | --- |
| [Discussions at 1280px](refinement/discussions.png) | Read titles use weight 600. Unread titles keep 700 and a dot. A short rule ends the tags, a middle dot separates the author and board, and the count and time stay in columns. |
| [Boards](refinement/boards.png) and [Search](refinement/search.png) | The header keeps the name and section labels as Search shrinks. **Tags** filters discussions, **Primary tags** are the community’s shortcuts, and **All tags** opens the catalogue. |
| [Three 99+ counts at 861px](refinement/counts.png) | Inbox and Messages reserve space even at zero. The notification count stays beside the bell. This comparison sets all three counters to the display limit. |
| [Profile settings at 861px](refinement/settings.png) and [Messages at 1024px](refinement/messages.png) | The board list opens on demand at 861–1199px. The current page keeps its own navigation. Profile fields gain 258px at 861px and 163px at 1024px. At 1024px the conversation list grows from 272 to 328px. |
| [Notifications at 200%](refinement/notifications.png) and [Discussions at 200% without scripts](refinement/without-scripts.png) | With scripts, a second header line also makes room by folding the board list at narrow desktop widths. Without scripts, the ordinary sidebar form remains and the routes wrap below the controls. |
| [Inbox at 1920px](refinement/inbox.png) | The list stays 408px wide at 1280px and grows to 450px at 1440px and above. The reading column remains bounded. |
| [A topic in dark mode](refinement/topic.png) and [a profile](refinement/profile.png) | Initials use a consistent shade for each member. The author leads the line, followed by role and reputation. The selected reaction has a stronger outline. Posts keep 17px prose, 1.55 line height and a 65ch limit. |
| [Writing a topic](refinement/writing.png) | A bolder title, a quiet toolbar and a focus line group the writing controls. The editor starts at the same height. |
| [Recovery by touch](refinement/recovery.png) and [the external board selector](refinement/selector.png) | **Resume** leads. Discard is separate. A paused editor and its board list show the lock. A permanently restricted board says **No new topics** beside its lock. |
| [Returning to a long reply in WebKit](refinement/long-reply.png) | After **Back to topic**, the insertion point stays on line 40 in the smaller editor. Previously the visible text stopped at line 29. |

A light neutral sidebar was compared with the existing flat surface. The flat version keeps the selected row easier to spot, especially beside a second list. Group spacing, aligned icons and counts, hover and focus do the work. The saved background options still apply. The temporary drawer respects the saved sidebar choice. Open it with the header switch or Ctrl+B (⌘B on a Mac) and close it with Escape.

## First-screen density

[ADR 0078](../../adr/0078-slimmer-computer-layout.md) and the [original measurements](README.md#the-first-screen) used a different set of topics. The middle two columns below use identical records on both builds at 1280 × 800. The PR column provides context. A short list can only show as many items as it contains.

| Surface | PR count | Matched before | Matched after | Height before and after |
| --- | ---: | ---: | ---: | ---: |
| Discussions | 9 | 10 of 17 | 10 of 17 | 64px |
| One board | 6 | 10 of 14 | 10 of 14 | 64px |
| Boards previews | 6 | 8 of 8 | 8 of 8 | 34px |
| Inbox | 6 | 7 of 13 | 7 of 13 | 105px |
| Message list | 5 | 5 of 5 | 5 of 5 | 62px |
| Notifications | 8 | 7 of 7 | 7 of 7 | 45px |
| Search | 4 | 2 of 2 | 2 of 2 | 91px |
| Profile activity | 2 | 6 of 6 | 6 of 6 | 64px |
| Profile settings | 7 | 7 fields | 7 fields | 36px |

Heights use the first row, rounded to a CSS pixel. Boards counts the whole 34px preview row around a 24px link. Profile settings excludes the visually hidden file input and stays 1,077px high. The New topic editor still starts 301px down. The topic column stays at most 780px wide.

## Browser evidence

The local comparison covers **965 Chromium pairs**, 193 per width, at 861, 1024, 1280, 1440 and 1920px by 800px. It includes light, dark, doubled root text, touch, forced colors and scripts off. Samples include unread, empty, long-name and long-message cases, keyboard focus, selections, menus, drafts and expanded replies. Images use CSS pixels. Touch and enlarged text are emulated.

- The header stayed 56px high at normal text size. Document overflow fell from ten samples to zero. All ten were at 861 or 1024px with scripts off and doubled text.
- A separate sweep with all three counts set to 99+ checked 20 widths from 861 to 1920px. It covered 420 layouts with normal text, doubled text or touch, plus 320 with 18, 20, 24 or 28px root text. The badges stayed inside their targets with 4px between the bell and its count. WebKit and Firefox each passed 48 additional cases at eight widths.
- In 333 paired list measurements, 313 retained the same number of whole rows inside the window and 20 gained rows with doubled text. None lost a row. These measurements count row rectangles, including any under an open menu.
- Five pages grew by more than 30px, all with doubled text and scripts off. Four added 45px for the second header line. New topic at 861px added 66px including the wrapped board control. The header actions stayed reachable.
- Windows Playwright also captured 165 views each in WebKit 26.5 and Firefox 151, across the same widths in light, dark and doubled text. All fit horizontally. Firefox used a saved dark appearance for the dark checks. In 48 WebKit page loads, the standard header briefly reached 101px four times before the fix and zero times after.
- Across 74 axe scans in Chromium 149 at 861 and 1280px, axe reported no violations and left color contrast incomplete. Separate checks sampled 264 foreground and background combinations in both themes. The lowest contrast in that sample was 6.57 to 1.

## Separate interaction checks

The three draft recovery fixes were already on the PR in `381304db`. The presentation changes preserve those checks. Additional browser regressions cover a late font load pulling a phone conversation back down, a header measured before its styles arrive, the first typed character moving the editor, and an empty reply losing its tools when a delayed pointer event lands after **Back to topic**.

The source editor kept all 910 characters, focus and the insertion point at the end of a 40-line reply at 861 and 1280px in Chromium, WebKit and Firefox. The three engines also opened topics from the first letter, showed Inbox selection, and returned focus on closing the board drawer. A WebKit measurement immediately after resizing to 861px put the unread control 8px over a board topic’s title. Two animation frames later the targets were separate at all five widths tested for this interaction (861, 900, 1023, 1024 and 1280px).

## Verification

The local build used asset manifest `72c1ca5484e4ac88`. Generated Forum CSS, icons, the icon catalogue and delivery assets checked clean. All 35 Worker tests passed. Linux PHP 8.2.36 with MariaDB 10.11 ran `composer test` with its timeout disabled. Of 4,238 tests, 4,237 passed with 77,975 assertions. The one skipped migration rehearsal passed separately on its dedicated empty database with 26 assertions.

Playwright ran against the local PHP server and disposable MariaDB fixtures. Chromium passed all 274 desktop and 231 phone layout tests, 64 draft recovery tests, and 59 tests for tags, discovery and saved feeds. These included long tag labels, forced colors and theme packages. Six desktop checks passed again after their last test-only changes. The drawer and topic tests sign in separately so the login page cannot warm the script cache. Header and settings checks read the relevant positions together after the viewport changes.

The WebKit desktop suite on Windows passed 201 of 262 checks on the original branch and 229 of 274 on the local interface. Of the 45 local failures, 40 tests also failed on the original branch. The focused recheck used the final tests and allowed 60 seconds per test. It included all 12 new cases and every test that failed on either build. Of 76 cases, 41 passed, including all 12 additions and the three previously passing tests. The other 35 also failed on the original branch. In 33 of those, both runs stopped at the same assertion.

Two tests failed at different assertions. One checks the **New** menu during a full-screen reply or edit, the other the alignment and expansion of the curated summary controls. Both passed two additional WebKit runs apiece when measured after layout settled. Those observations do not replace the suite failures.

Remaining WebKit concerns include Tab order and focus, menu interaction, and geometry checks that assume a 10px scroll bar. The suite is not green on that engine. There was no physical iPhone, Safari or screen-reader testing, merge or deployment in this pass.
