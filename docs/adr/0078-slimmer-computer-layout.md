# ADR 0078 · A slimmer computer layout

Proposed on December 23, 2026; accepted when it merges. On December 21, 2026 the owner wrote: "The forums design and layout seem crowded and awkward, and a bit too large on mobile." [ADR 0077](0077-slimmer-phone-layout.md) answered that for phones and small tablets. This record does the same at 861px and wider, so that the forum has one layout. The owner was shown drawings of eight computer pages first, asked whether the sidebar, the header and a topic's controls were part of it (they are) and whether every feature was accounted for. The answer was a list of where each control goes and what leaves, and this change keeps to it. [Plan](../superpowers/plans/2026-12-23-slimmer-computer-layout.md) · [Evidence](../evidence/slimmer-computer-layout/README.md)

## What was crowded

In a window of 1280 × 800 the first topic on Discussions started 359px down the page, and five fit under it. The causes were the phone's:

- **Bars.** Under a 72px header came a row with the page's name and a second **New topic**, a row of tools, a box of subjects, a row of column headings and a line about row size.
- **Boxes.** The first screen of Discussions held 21 parts with a frame or a ground of their own, a topic's 26.
- **The same thing twice.** Discussions and Boards stood in the header and in the side list, a board's name in the path and in the heading, and each settings group's name above fields that said it again.
- **A column beside every post.** It held a picture, a rank and a reputation, so a reply of one line was 187px tall (100px now).

| Page, same data, 1280 × 800 | First item starts at | Whole items on the first screen |
| --- | --- | --- |
| Discussions | 359 → 121px | 5 → 9 |
| A board | 467 → 147px | 3 → 6, which is all of them |
| A topic's first words | 453 → 258px | 0 → 2 above the reply box |
| A solved topic's first words | 435 → 226px | 1 → 4, which is all of them |
| The Inbox | 213 → 121px | 3 → 6, which is all of them |
| Boards, the first topic | 469 → 160px | 5 → 6, which is all of them |
| A conversation | | 2 → 6 above the message box, which is all of them |
| Search results | 530 → 168px | 2 → 4 |
| Following | 233 → 124px | 3 → 7 |
| Top contributors | 230 → 124px | 8 → 10 |
| A tag | 521 → 165px | 3 → 3 |
| A profile's activity | 623 → 331px | |
| Profile settings, the first field | 644 → 269px | 1 → 7 |

## One layout

`resources/forum/layout.css` holds the forum's layout. It was `phone.css`; most of its rules lost their condition and now hold at every width, and what only a computer or only a phone does stands beside the rule it belongs to. The class names that serve both widths lost their `phone-` (`.plain-choices`, `.plain-menu`, `.list-search`, `.page-back`, `.row-fold`). The older rules that these replace were deleted where they stood, about 2,900 lines.

- **The header** is one 56px line: the side list's switch, the forum's mark and name, the sections, search, **New**, the bell and your picture. New is filled when browsing and outlined while writing. The current form owns the primary submission action. The counts beside Inbox, Messages and the bell each have room for 99+ without shifting the controls. Search becomes an icon when the header has less than 62rem inside its padding. When enlarged text no longer fits, the sections take a second line and the header is 101px high.
- **The side list** holds what the header doesn't: Primary tags, the tags you follow, **Browse all tags**, folders, saved feeds, boards, Connections and who is online. It has no Discussions and Boards, no ground of its own and no roster: one line says how many are online, with as many of their faces as fit, and leads to Members online. On the sample forum it was 1,100px tall and is now under 500px, so it needs no scrolling.
- **The page's line** comes next, 56px high and in the same place on every page, for visitors too. It has the page's name, the choice that changes what the list shows beside it, and every other tool at its end. A page says what its list means once, after the list.
- **Widths.** Lists use up to 1000px at standard size. At enlarged sizes, discussion and board lists can use up to 40rem when that is wider. A topic, conversation or writing page stays within 780px. A post keeps its lines of at most 65ch, about 80 characters, and what you write on a page breaks where the post will; code and tables have the whole column. Text starts 32px from the side list (24px below 1024px), and an unread dot sits in that margin.
- **Sizes.** Nothing is written smaller than 14px. A page's name is 24px (a topic's 26px), a discussion title 17px, an Inbox title 16px, a post 17px on 1.55 lines, the words you write 17px too, and a message 16px on 1.5. A menu's choices are as large as the words that open it, 15px, and so are the words on every button.
- **Targets.** Touch controls have a 44px target, including at 1024px on a tablet held sideways. Links inside a line of words are at least 24px high. The board's read toggle is 44px tall and as wide as its margin, 24px from 861 through 1023px and 32px from 1024px. With a mouse the tools on a page's line keep their height. A row of the side list is 34px, fields and a form's buttons are 36px, a post's tools 32px, and a topic's star and ⋯ in the Inbox 28 by 32px. WCAG 2.2 asks for 24.
- **Pointing at something** says the rest: the exact time, the number of replies in words, why a topic is pinned. Those words are read out, and paper prints the times whole.
- **While the scripts load** nothing moves, as on a phone (ADR 0077): what they fold into a menu stands folded from the first paint, and New topic waits up to a second for them. On `main` they moved a topic's posts up 16px on a computer, and 60px for staff.
- Every flow works without JavaScript, in both themes, in high contrast, at twice the text size and with a keyboard, from 861px up. Nothing is pinned in a window 480px high or less.

### Refinement at computer widths

Compare the space inside the 1440px shell with the member's effective text size. In the enhanced layout, move the board list into a drawer below 52rem or when the header wraps. Reserve 74rem before showing it beside Settings or Messages, and 88rem beside a wide Inbox. At 1280px the queue can reappear alongside a topic before the board list returns. If 59rem would still be too wide at that point, keep the board list in the drawer on the way up to 1280px too. This avoids a brief change of navigation around 1250px with text at 150%. At 861–1199px Settings and Messages always use the drawer. This leaves 595px for account fields at 861px and standard text, up from 337px.

Open the drawer from the header or with Ctrl+B (⌘B on a Mac). Close it without changing the saved sidebar choice. Before scripts load a fragment opens the navigation. With scripts off, use a full-width list with a return link below 52rem, or below 74rem for Settings and Messages. The usual sidebar switch remains on wider layouts. The routes can move to a second line as the text grows.

At normal size a read title uses weight 600, an unread title 700 and a dot. Keep reply counts and times aligned. Separate tags from the author, and the author from the board. Use **Primary tags** for shortcuts and **Browse all tags** for the catalogue. **Filter by tag** starts at **Any tag**. Keep the default sidebar flush and the saved background choices intact. Let members fold their folders. A shortcut shows the board's count while the category entry, when available, holds the current-page mark. [Desktop refinement evidence](../evidence/slimmer-computer-layout/desktop-refinement.md)

## Pages

| Page | How it starts, and what is particular |
| --- | --- |
| Discussions | The name with **All** and **Unread**, then the order (with the row size) and **Tags**. A topic is two lines: its title with the replies and the time in columns at the end, then its state, tags, author and board |
| A board | The name with **Follow** and **Board details**; under it what the board is for, how many topics and unread, and **Mark all read**. Pointing at a topic shows the ring that marks it read or unread |
| A tag | The same line, then the tools of Discussions. **Tags** lets a reader remove the tag and return to Discussions with the same order and Unread choice |
| A topic | The way back with **Star**, **Watch** and **Tools** on one line; the title; one line with the state, tags, author, day, replies and who took part. A post is a picture beside its words, and rank and reputation follow the author's name. The post menu stays available. Hover, keyboard focus and touch expose quick actions for eligible readers. Rank and reputation convey community standing. Staff labels identify actual roles. What a curator can do with a published Living Brief is one line under it. The reply box rests on one 44px line. Opened, it scrolls only when a reply is longer than its room |
| Inbox | Show the selected reading pane from 1280px when at least 59rem fit inside the shell. The list grows from 408 to 450px at standard size. Otherwise the topic replaces the list and offers **Back to topics**. The view, its order, **Select**, the page's menu and the reading pane's switch share a line that wraps above the list when needed. A row gives the title, why the topic is there and its state, then who and where with the replies, the star and ⋯ |
| Boards | The order and how many topics to show are two menus. A board shares a line with its description and counts when they fit. Inset previews and the empty state under each board. Align authors nearer the titles and keep times at the edge. The directory has no personal read state. What Boards is for comes before the list for a visitor and after it for a member |
| Messages | From 901px show the list beside the conversation when more than 55rem remain. Show details over the conversation where fewer than 74rem remain. When only the list is shown, it carries the first-post requirement and the link to write that post. A conversation starts with one line saying who it is with. The message box is one line until you use it. Report opens just below the ⋯ button, even on a long message |
| Notifications, Following, Top contributors, Tags, Members online, Connections | The line, then plain rows. Tags and people stand in two columns, and a tag is its colored square and its name |
| Search | The field, result count and up to three menus share the line. Mark literal matches in the escaped title and excerpt. Put Topic or Reply beside the title and show the board, eligible author and date below the excerpt. The page scrolls like any other |
| A profile | Who they are on the page's own ground, what you can do beside the name, the numbers on one line, five tabs in words, then activity with **Most active in** beside it |
| Settings | Below 39rem the list of sections becomes **All settings** beside the page name. Otherwise it stands beside the fields. A group is its name, its fields and its button between hairlines. Labels stand over their fields, two to a line where they fit. What changes a session, a passkey or a subscription opens under its row |

## Pages to write on

New topic, a full-screen reply and a full-screen correction are one 780px column, read straight down: what it is and what it does on the first line, then where it goes and who is writing, the title, the tags, the tools and the words. They are as tall as the window, and only the words scroll. In a window that is too low for that, the page scrolls as a whole.

- The **Write**, **Preview** and **Source** tabs leave. **Preview** stands on the first line. On a computer it opens under your words, follows them as you type and is remembered, as before; its button then says **Hide preview**. A phone still swaps the two. **Source** is the last of the tools.
- Which board and which tags were a column of their own, **Topic details**. They are two lines above the words now, and the note about who can post stands beside the board.
- A full-screen reply names its topic on its second line. Choosing it shows the topic's context, beside the column from 1152px if the workspace is at least 64rem wide.
- The tag list, the emoji box and the menus open over the page, so the words never move.
- When a draft has two versions, the buttons that settle it stay in sight under the two. When changing boards would put a draft at risk, **Resume** is the filled action. Show origin, destination, saved time and a passage where permitted. When the content and topic settings match exactly, share one summary and keep the two save times and Resume choices. Explain the pause at the board list and on the form. See [draft recovery](../../COMPOSER.md) for version checks.
- Until its scripts have arranged it, for a second at most, New topic is not drawn, so nothing jumps. It waits only for a script that its page brings. With scripts or the rich editor switched off it is a plain form in the same column, drawn at once, and with a handful of tags **Create topic** is in sight in a window of 1024 × 800.
- **New** on a board asks first when an unfinished topic for another board is waiting, as the board's own button did: resume it, go back, or discard it and start here. The form under the question is that board's own. A topic that was saved without a board, or for one that can no longer be chosen, opens and asks for a board.
- In a window 480px high or less a full-screen reply or correction starts at the window's top edge, over the header.

## What leaves a computer's page

Every button, link, menu and field was compared with `main` on 145 pages for an administrator, two members and a visitor, at 1280 and 861px, on 96 less common pages for eight kinds of reader, and in 39 opened menus and boxes. Nothing is lost beyond this list.

| What | Where it is now |
| --- | --- |
| A page's own **New topic** on Discussions, a tag and a board | **New** in the header, which starts a topic in the board or with the tag you are in. An empty board keeps its button, and so does Discussions for a visitor, whose header has no **New** |
| Discussions and Boards in the side list; five people and what each is doing | The header; Members online |
| **Browse by subject**, **Search within …**, **Save as feed** and the related tags over a list of topics, and **Filter by tag** on Search | **Tags** |
| The column headings on Discussions, and the line about row size | The row size is the last line of a member's order menu |
| The path above a board or a topic, **Forum index** in it, and the second way back beside it | One way back, which names where you came from. A topic names its board on the line under its title when the way back leads elsewhere |
| The bar and the **Topics** heading that followed you down a board | **New** in the header starts a topic in that board; **Follow** is at the top of the page |
| A board's category, and **Public** on a public board | Board details. A private or archived board says so on its page |
| The author's picture in rows of topics, and the first words of a post in the Inbox | In the topic. The setting that hides pictures no longer changes a board |
| **Unread →** on a row | The title opens the first new reply |
| "Showing 6 of 6 topics" under a list of one page | The count beside the tools |
| A topic's **Open** and **Locked** labels | An open topic is the ordinary case. A locked one says so under its title, and again where the reply box would be |
| The time of day and the year in lists and on posts | The short time; point at it for the rest |
| A curator's empty Living Brief | One line that opens |
| Checkboxes in the Inbox | After **Select** |
| "Because", "Show:", "Sort:" and "unread" in the Inbox | The menus and the count say it without them, and they are read out |
| Six buttons for the order on Boards, three for how many topics to show, and the note about how it is ranked | Two menus; the order's tooltip has the note |
| "Messages", "Private conversation", who you write as, the size limit and the open row of formats in Messages | Read out, or behind **Format** |
| **Topic details**, **Posting as**, and the tabs over the words | The lines above the words |
| A profile's arrows that opened a preview, its "0" counts, its second reputation figure, the marks on its tabs, the day someone joined | The row opens the post or topic; the month and year stay |
| **All** as a menu on Notifications and **View:** on Following | The two choices themselves |
| The sentence before a list on Following, Members online and Connections | After the list, or read out |
| The first three cards and the roman numerals on Top contributors | Every row has its number, name, handle and rank |
| "Account settings" and its introduction, the **Settings:** menu in narrower windows, the red edge of deleting an account | The section's own name, with the list of sections beside it at every width. The button is still red |
| Subscriptions', passkeys' and sessions' forms | Under their row, one click away |

## Also changed on phones

A phone's pages stay as [ADR 0077](0077-slimmer-phone-layout.md) describes them. Where one element now serves both widths, a few details moved there too:

- The side menu is white like the page, not pale grey. **Sunken** is still a choice in Branding.
- In the Inbox "Because you follow Plugins" reads "You follow Plugins", and a list of one page doesn't count itself.
- A menu marks the choice in use, also for the order of topics.
- A list filtered by tags leaves those tags out of its rows.
- Your **Compact** setting draws a topic's posts closer again, which ADR 0077's layout had lost.
- From 679 to 860px a topic's column is as wide as on a computer.
- Every star on Top contributors stands beside its number, a visitor's privacy page starts like a member's, and the dots on Members online are as large as elsewhere.
- The choice that is not in use is written in the page's ink. A theme package that lightens only quiet text had left it at 1.35:1.
- **Remove preview**, a post's short time and the related topics under a Living Brief answer a finger as widely as every other control. A long related topic wraps instead of being cut.
- A row whose title carries a pin or a lock is as tall as its neighbors, 4px less. The box of a removed post is 8px less, and some role labels, marks and lines moved by a pixel or two.
- Following says what it lists after its topics, as the other lists do.
- **Tags** is as tall as the room under it. It stopped at 420px, just where the choice of any other tag began.
- What was just done to a topic, such as "Thread locked.", stands clear of the header instead of touching it.
- Without scripts, a tag's description on New topic is no longer smaller than 14px.
- On a tablet held upright, Drafts says where a draft goes under its words. It had slipped up beside them.
- The home page's Notices are the same list as Notifications: **All** and **Unread** on the first line, **Mark all read** and **Clear all** in the **⋯** menu.
- **Edit wiki** opens with its formatting row put away, as the message box does. **Aa** brings it back, and it stays from then on.

And at every width:

- A theme package can lay a picture behind the page. It no longer runs under topic lists or the words you are typing: those stand on the page's own color, which `BrandPalette` now pairs with the text there.
- **New** on a board asks about an unfinished topic for another board, including an unlisted board the member can write in, unless you have just discarded it. The server offers recovery for account drafts even without scripts. The editor checks again after loading, keeps edits made while waiting and lets the writer change boards after recovery. Old links to `#new-topic` reach the header's topic link.
- In a board, the read toggle ends at the title's left edge. A reaction picker opens above the reply box. **Select** leaves the Inbox when the last row leaves the current view.
- Links to posts in profiles and feeds use the post permalink. It opens the page that contains the post for the reader's chosen number of posts per page.
- At larger text sizes, relinquish navigation space as the reading column needs it. A split Inbox retains at least 30rem of reply space up to its 780px cap. The header, side list and Inbox keep touch targets when a mouse and touchscreen are both available.
- A result on Search is printed in the order it is drawn, so the Tab key takes its title first in every browser.
- **Escape** with a menu open in the header closes that menu, not the correction behind it, and it closes the **New message** window from its message box.
- An unread dot, a pin, a reply count and a time keep their tooltips although the whole row is one link.
- With larger text the words at the top of a conversation take a second line where one has no room for them. They had made the conversation scroll sideways, on `main` too. What a new member has to do before a first message stands clear of the sentence above it.
- A tablet or a large phone that is turned gets the layout for its new width at once. Safari before 26.5 kept the old one until the next page ([WebKit bug 310086](https://bugs.webkit.org/show_bug.cgi?id=310086)), on `main` too, so `app.js` asks for the layout again after every change of width. That can go when no reader has such a Safari any more.

## What this amends

- **ADR 0027, 0043, 0063 and 0069:** the board's sticky bar, the row that existed for the create control, and a computer's in-page **New topic** are gone. The header's **New** is the one place, at every width.
- **ADR 0028 and 0048:** Boards has two menus instead of a panel of buttons, small category names, and its introduction and totals once.
- **ADR 0029, 0042 and 0044:** the Inbox's list starts at 408px, its rows have no opening words and no picture, and a list without the pane is as wide as every other list. "Controls and menu commands have a 44px minimum target" holds for touch; with a mouse a row's star and ⋯ are 28 by 32px.
- **ADR 0032 and 0046:** the side list has no Explore group and no roster.
- **ADR 0030, 0074, 0075 and 0076:** a topic has one way back and no path, rank and reputation in the author's line, no **Open** or **Locked** chip, and one line for an empty brief, as on a phone.
- **ADR 0036:** the star in a row of topics follows the title when it is on. The control is in the topic, and in the Inbox's rows.
- **ADR 0040 and 0072:** a profile has no dark card, and its tabs are words. A board is named without "#" in rows of topics, because the row says "in".
- **ADR 0054:** the sidebar's default is **Flush with the page**. The saved value is printed on the page only when it is another one. `--surface-page` joins the colors that a theme package has to pair for the writing pages.
- **ADR 0066:** Search groups tag filters under **Tags**, and Discussions keeps the shortcuts in its **Tags** menu.
- **ADR 0070:** choosing a board and tags works as decided there; the two stand above the words instead of beside them.
- **ADR 0071 and 0073:** a computer's header is 56px high instead of 72px at the least. It still stacks where enlarged text needs it.
- **ADR 0077:** `phone.css` is now `layout.css`, and the points under "Also changed on phones".

ADR 0060 (icons and their size) and 0065 (subject colors) stand as they are. The set of icons lost two that nothing draws any more, the globe and the pair of comments.

## Not in this change

- Administration, moderation, log in and sign up weren't redrawn. Their buttons, headings and menus keep their sizes.
- A theme package's picture still runs under posts, Boards and the other pages, and a package that sets `--surface` but not `--surface-page` still leaves those pages white.
- Tables whose cells break inside words in a narrow post, which PR #123 rebuilds.
- Paper still prints the header and the side list.
- Installed Safari. The checks run in Chromium, and the pages were also compared in Firefox and in WebKit on Linux.

## Consequences

- A new page starts with the page's line (`partials/page_heading`) and uses the rows, choices and menus that exist. A second button that repeats the header's **New**, a box around a list and a heading that repeats the page's name are signs that something is wrong.
- One copy of each part serves both widths. `.phone-only` and `.wide-only` remain where one can't, and only one is ever shown or read out.
- `resources/forum/layout.css` comes last and is unlayered, so it decides over the older rules. Change what a page looks like there; an older rule that it replaces should be deleted, not overridden again.
- `body` says `is-reading-open` on every page. A rule for the Inbox beside its pane names the Inbox as well.
- A control that only appears on pointing must also appear on keyboard focus, stand still by touch, and be reachable without scripts.
- Print things in the order they are drawn. The layout checks press Tab through Discussions, Boards, a topic's head, Messages, Search, a profile and settings, and compare the two. One exception stands as on `main`: React, Quote and **Accept answer** are printed after a post's text and reactions, so the Tab key comes back up to them.
- A reader who used a control in a row may need one more click. The table above says which.

## Checks

The [desktop finishing pass](../evidence/slimmer-computer-layout/desktop-finish.md) measures the transition between lists and reading, the visible row counts, and the space available for a reply at different text sizes.

`tests/Integration/Core/AppDeskLayoutTest.php` and `AppPhoneLayoutTest.php` hold what the pages print. `tests/browser/desk-layout*.spec.ts` hold the layout at 861, 1024, 1280 and 1920px, with a mouse and by touch, at doubled text, without scripts, in high contrast and on paper; `phone-layout*.spec.ts` hold the phone's. The older specs' expectations follow this record. Measurements, pictures and what fails on `main` too are in the [evidence](../evidence/slimmer-computer-layout/README.md).
