# Changelog

All notable changes to RetroBoards are recorded here. Dates are UTC.

## [Unreleased] - A slimmer computer layout

- On a computer, from 861px, pages start with what you came for. In a window of 1280 × 800 the first topic on Discussions starts 121px down the page instead of 359px and nine fit where five did. A topic's first words start at 258px instead of 453px, and a solved topic of four posts fits whole. The header and page tools keep their 44px touch targets. [Decision](docs/adr/0078-slimmer-computer-layout.md) · [Evidence](docs/evidence/slimmer-computer-layout/README.md)
- The header is one 56px line for everyone, and **New** is the only filled button in it. It starts a topic in the board or with the tag you are in. An empty board keeps its button. On a board, **New** asks about unfinished topics saved to your account on another board, even without JavaScript. Words typed while the editor loads stay on the page during recovery. [Decision](docs/adr/0078-slimmer-computer-layout.md#one-layout)
- The side list is less than half as tall: subjects, the tags you follow, **All tags**, folders, saved feeds, boards, **Connections**, and one line that says who is online. Discussions and Boards are in the header.
- Each page's name, choices and tools share one line when space permits. On a tag page, **Subjects** lets you remove the tag while keeping your order and Unread choice. The order menu also holds your row size. Boards has two menus where nine buttons stood.
- Topics, notifications, search results and people are plain rows with a line between them. A topic is two lines, with its replies and time in columns, and choosing the title opens the first new reply. Point at a time, a count or a pin to see the rest. In a board, pointing at a topic shows the ring that marks it read or unread.
- A topic has one way back, with **Star**, **Watch** and **Tools** beside it, and one line under its title. Pictures stand beside the words instead of in a column of their own, and rank and reputation follow the name, so words have a wider column and a short reply takes half the room. The reply box rests on one line, and so do a curator's tools under a published Living Brief. Opened, the box scrolls only when your reply is longer than its room; it used to show a scroll bar with one line in it. [Decision](docs/adr/0078-slimmer-computer-layout.md#pages)
- The Inbox shows twice as many topics on one screen, with the open one beside them from 1280px. Star and ⋯ are in every row, and checkboxes appear after you choose **Select**. The selection controls disappear when the view empties.
- On a board, clicking the first letter of a title opens the topic. The reply box leaves every reaction available, including those on the last post.
- A draft saved in another tab while the editor loads stays separate from what you have started typing. You can resume a draft from a hidden board and change boards after resolving a draft conflict.
- In Messages the conversations, the conversation and its details stand side by side, and the box is one line until you use it. **New message** is a smaller window, and Escape closes it from its message box too. With larger text a conversation no longer scrolls sideways.
- New topic, a full-screen reply and a full-screen correction are one column read straight down: what you are doing, the board, the title, the tags, the tools and your words. **Preview** opens under your words and follows them; its button then says **Hide preview**. The Write, Preview and Source tabs are gone, and **Source** is the last of the tools. [Decision](docs/adr/0078-slimmer-computer-layout.md#pages-to-write-on)
- A profile starts with the person on the page's own ground, and activity begins at 288px instead of 576px. Links from profiles and feeds open the page containing the post, even when you change the number of posts per page.
- Settings have the list of sections beside them at every computer width, two fields to a line where they fit, and no boxes around groups. A session, a passkey or a subscription opens under its row. The photo's upload button appears once you have chosen a file.
- What leaves a computer's page, and where each control is now, is one table. [Decision](docs/adr/0078-slimmer-computer-layout.md#what-leaves-a-computers-page)
- At every width: the choice in use is marked in every menu, a list filtered by tags leaves those tags out of its rows, "Because you follow Plugins" reads "You follow Plugins", a list of one page no longer counts itself, and your **Compact** setting draws a topic's posts closer again. A theme's background picture no longer runs under topic lists or the words you are typing. [Decision](docs/adr/0078-slimmer-computer-layout.md#also-changed-on-phones)
- An iPad or a large phone that you turn sideways gets the right layout at once. Safari before 26.5 kept the old one until the next page.
- For operators: the sidebar's default style is **Flush with the page**. **Sunken** and **Raised panel** are still choices in Branding.

## [Unreleased] - A slimmer phone layout

- On phones and small tablets, 860px and narrower, pages start with what you came for. The first topic on Discussions starts 148px down the screen instead of 491px and four fit where one did; a topic's first words start at 317px instead of 571px. Headings and reading text are a step smaller, nothing is under 14px, and every control keeps a full-size target. [Decision](docs/adr/0077-slimmer-phone-layout.md) · [Evidence](docs/evidence/slimmer-phone-layout/README.md)
- One slim header: the menu, the forum's name, search, **New**, the bell and your picture on one line that scrolls away, and Discussions, Boards, Inbox and Messages under it, which stay. **New** starts a topic or a message from anywhere. In a board it starts a topic there, and you can still choose another. The floating **New topic** button is gone. [Decision](docs/adr/0077-slimmer-phone-layout.md#the-header)
- A forum name of several words takes a second line on a phone too narrow for it. It used to end in "…", most often for visitors, whose header also holds **Sign up** and **Log in**. [Decision](docs/adr/0077-slimmer-phone-layout.md#the-header) · [Evidence](docs/evidence/slimmer-phone-layout/README.md#a-longer-forum-name-2026-12-27)
- Topics, boards, conversations, notifications and people are plain rows with a line between them. A topic's row says its title and time, then its state, first subject, author, board and replies, and choosing the title opens the first new reply. In the Inbox, **Star** is in the row's ⋯ menu, and checkboxes appear after you choose **Select**. [Decision](docs/adr/0077-slimmer-phone-layout.md#rows)
- **Subjects** beside the order lists every Primary subject on Discussions and on each subject's page. The order menu also holds your row size. [Decision](docs/adr/0077-slimmer-phone-layout.md#pages)
- **Star**, **Watch** and **Topic tools** are marks on the line that leads back to the list, and **Follow** stands beside a board's or a tag's name. An info mark opens a board's details. To mark a read topic unread from a board, open it and choose **Mark unread from here** in a post's ⋯. [Decision](docs/adr/0077-slimmer-phone-layout.md#what-leaves-a-phones-page)
- New topic, a reply opened with **Expand** and an expanded correction are one page: the action at the top, the tools along the bottom, and your words between. **Preview** takes the place of the words, and the list of people or boards to choose from no longer covers the line you are typing. The welcome tour of a new member who starts there waits for the next page. [Decision](docs/adr/0077-slimmer-phone-layout.md#writing-pages)
- **New message** is a page on a phone and starts in **To**. The box in a conversation rests on one line, which leaves more of the conversation in view.
- The side menu is little more than half as tall. It lists subjects, boards, folders, saved feeds, **Connections** and who is online, and leaves Discussions and Boards to the header above it. [Decision](docs/adr/0077-slimmer-phone-layout.md#the-side-menu)
- The Inbox scrolls with the page on a phone, and coming back from a topic opened in place returns you to the same row.
- Topics, profile settings and New topic no longer jump while they load on a phone. Posts used to move up by 44 or 88px as you opened a topic. [Decision](docs/adr/0077-slimmer-phone-layout.md#while-the-scripts-load)
- Settings pages are about a third shorter on a phone. Each is named after its section, **All settings** opens the others, and rarely used controls open under their row.
- Fields stay at 16px or more on touch screens at every text size, so an iPhone does not zoom in when you tap one. [Decision](docs/adr/0077-slimmer-phone-layout.md#fields-stay-at-16px)
- Pressing Return in a new topic's title can no longer publish a draft or change its board. With scripts enabled it moves focus into the body, even while the editor is starting. A Return that accepts a word suggested by an input method, as for Japanese, stays in the title. [Decision](docs/adr/0077-slimmer-phone-layout.md#also-changed-at-every-width)
- Three or four phone navigation links wrap with enlarged text, unread counts keep their space, and the photo input stays within the settings page in WebKit. The participants and guest status-history disclosures remain reachable by keyboard.
- A pending discard still clears its browser draft if an autosave acknowledgement updates only the account metadata during Undo. A newer device write and a newer account revision remain protected.
- At every width: posts, messages, quotes and bios no longer end with an empty line; unread and presence dots show in your own high-contrast colors; a refused change to a passkey keeps the name you typed; a disabled button no longer fills with color under the pointer; long topic names wrap in the Inbox's reading pane; the reply box keeps its height when its script starts; and New topic says once that a draft's board was not saved, until you choose one. [Decision](docs/adr/0077-slimmer-phone-layout.md#also-changed-at-every-width)
- Typing in a topic, a message or a new topic asks less of a phone or a computer: each letter restyles about half as much of the page as before. [Decision](docs/adr/0077-slimmer-phone-layout.md#consequences)
- On phones, choosing an order on Boards no longer locks the page, long search results keep the header to their end, and a tap on **Expand** above an empty reply box opens it in full: the box could fold away under your finger before the tap arrived.
- You can choose where Search looks, a subject or the order before you type. At every width the choice is kept; it used to answer "Enter a search phrase." [Decision](docs/adr/0077-slimmer-phone-layout.md#also-changed-at-every-width)
- Messages says "16 hours ago" for a conversation that last moved the day before but less than 24 hours ago. It said "yesterday". A conversation's short and long times, and a post's wide and phone times, now read one clock so they cannot name different units across a boundary.
- Following and Notifications say "started a topic", a tag you follow says **Following**, a conversation has members, and Members online speaks of a dot. Profile settings say **Photo** and **About you**, and a person's points are called reputation everywhere.

## [Unreleased] - Lighter topic pages

- The reaction picker opens with your choices marked. Each topic page shares one set of reaction buttons and one protected form. The measured 20-post page uses 267 KB of HTML, 51 forms and 236 icons. [Decision](docs/adr/0076-thread-view-stage-4-lighter-pages.md#one-reaction-palette-per-page-u17) · [Evidence](docs/evidence/thread-view-stage4-2026-12-20/README.md)
- Without JavaScript, **Choose a reaction** opens a page with a short excerpt, named buttons and a **Back to the post** link. Long words wrap on phones. The link and the confirmation after reacting follow your page size and the deleted posts visible to you.
- Unavailable reactions show counts only. This includes archived boards, private boards where a moderator can read without membership, and retired custom emoji. Both the page and the toggle answer "Post not found." for inaccessible posts.
- A topic's breadcrumb on wider screens and the Living Brief's links are 44px targets, and nothing on the page moves for it; only the brief's list of sources, when opened, grows. Without JavaScript, Topic tools stay closed until you open them at every width. Every page of a topic says who opened it, and post paragraphs avoid ending on a single word.
- A topic's last page ends with **Next unread: {title} ({n} new)**, the first topic in your Inbox's Unread view, and **Back to Inbox**. The title and count wrap together at large text sizes. [Decision](docs/adr/0076-thread-view-stage-4-lighter-pages.md#a-next-step-at-the-end-of-a-topic-o3)
- A signature shows once per author on each page, each post's time links to the post itself, and on phones a reply that continues the post above it starts closer to it. [Decision](docs/adr/0076-thread-view-stage-4-lighter-pages.md#lighter-repeated-chrome-o5)

## [Unreleased] - Finding your place on the topic page

- A long topic's pager shows the pages near yours and both ends, in one row on a phone, and the topic's head says where you are ("Page 12 of 22") with **Jump to first unread** when unread replies are on this page or a later one. [Decision](docs/adr/0075-thread-view-stage-3-navigation-and-feedback.md#where-the-reader-is-in-a-long-topic-u5) · [Evidence](docs/evidence/thread-view-stage3-2026-12-20/README.md)
- Each post has a heading for screen readers ("Reply by Arwen, Dec 20 at 14:47"), the topic's title is the page's first heading, and **Skip to reply**, the second stop from the top of the page, opens the reply box with the cursor in it.
- A reaction sent without JavaScript, a saved edit and a posted reply say what they did inside the post: "Reaction added.", "Changes saved." or "Reply posted.".
- **Minimize** folds the reply box away at every width, and so does Escape; the draft is kept. On a wide screen a long draft scrolls inside a box about 40% of the window tall.
- A topic's tags follow its opening post, so a phone's first screen reaches the post's first lines.
- A post's ⋯ menu offers **Mark unread from here**, which takes you back to the board or Discussions with the topic unread from that post and says so in its row.
- A locked topic shows one **Locked** chip, no longer beside **Open** or **Needs answer**, and says it is locked under its title and where the reply box would be. Members can still react in a locked topic but can no longer edit or delete their posts there; moderators can. [Decision](docs/adr/0075-thread-view-stage-3-navigation-and-feedback.md#owner-decision-2-reactions-only-in-a-locked-topic)
- The page says topic where it said thread, the Watch panel's snooze reads **Til tomorrow** as the Inbox's does, and upload limits read **5 MB**.
- The first member rank is **Newcomer** instead of **New**, which read like the "New since you last read" divider. [Decision](docs/adr/0075-thread-view-stage-3-navigation-and-feedback.md#owner-decision-7-the-first-rank-is-newcomer)
- **Catch me up** says how many of the new replies it lists ("First 6 of 220 new replies — …"), lets its summary run to a second line instead of cutting it after one, and starts with **Start at the first new reply** when those replies are on another page. Its excerpts keep paragraphs apart and show "&" as typed. [Decision](docs/adr/0075-thread-view-stage-3-navigation-and-feedback.md#catch-me-up-says-what-it-holds-u16)

## [Unreleased] - One home for each control on the topic page

- A topic's head holds **Star**, **Watch** and **Topic tools** at every width, phones included. **Watch** says your setting in words ("Watching · every reply", "Watching · daily digest" or "Not watching") and opens a panel with **Every reply**, **Daily digest** and **Off**, your delivery channels, **Snooze until tomorrow** and **Show in Inbox**. Topic tools no longer repeats any of it and loses its second **Star**. **Star** changes in place, and every choice in the head is confirmed beside it. When Email is off for a topic, choosing **Daily digest** says the digest is sent by email. Below 360px wide, Star and Watch show their marks only. [Decision](docs/adr/0074-thread-view-stage-2-control-hierarchy.md#star-and-watch-in-the-topic-head-u1) · [Evidence](docs/evidence/thread-view-stage2-2026-12-20/README.md)
- **Accept answer** is labelled and offered only until a topic has an answer. Replacing it takes **Change accepted answer** in a reply's ⋯ menu and a confirmation, and the server refuses a change that was not confirmed. The confirmation beside the answer offers **Undo** for ten minutes to the member who made the change, and an Undo that no longer matches the topic's answer changes nothing. [Decision](docs/adr/0074-thread-view-stage-2-control-hierarchy.md#accepting-an-answer-once-changing-it-on-purpose-u3)
- The report form says whose reply or opening post it reports, quotes its first words and says the report goes to the board's moderators and is never shown on the topic. While your report waits, the post's menu says **Reported**.
- On phones a post's ⋯ menu leads with its reactions, each named under its mark, then **Quote**, **Copy link** and **Edit**, with **Report** and **Delete** last after a separator. With a mouse, the resting ⋯ is a quiet glyph until you point at or focus the post. Your own reaction shows a 2px edge and bold text, and every chip's edge is easier to see.
- Three reactions have plain names: **Kindled** is now **Fire**, **Seconded** is **Agree** and **Illuminating** is **Insightful**. Past reactions keep counting.
- The number under each author's picture is labelled **reputation** on screens 360px wide and wider; on narrower phones the label is left out so the opening post stays above the reply box, and screen readers still hear it.

## [Unreleased] - Follow-ups to the icons work

- A board moderator's operator console keeps the shield beside **Moderation** at every width. It used to drop below about 1,294 px, the width the full row of eleven areas needs, though a lone area always has room for its mark. [Decision](docs/adr/0073-icons-work-follow-ups.md#1-a-lone-console-area-keeps-its-mark) · [Evidence](docs/evidence/icons-follow-ups/README.md)
- A topic's **Status history** now labels answer changes and the entry recorded when history began. Migration `0090` records the source of new reasons. A member's words stay quoted even if they match an internal code. Older answer codes of uncertain origin also stay quoted. [Decision](docs/adr/0073-icons-work-follow-ups.md#2-status-history-words-the-forums-own-reasons) · [Evidence](docs/evidence/icons-follow-ups/README.md)
- On a phone the **Messages** heading stays whole. Filters and search move below it when space is tight. On short screens with enlarged text, you can scroll a full conversation row and the **New message** recipient field into view, including with JavaScript off. [Decision](docs/adr/0073-icons-work-follow-ups.md#3-the-messages-heading-stays-whole-on-a-phone) · [Evidence](docs/evidence/icons-follow-ups/README.md)
- On a phone the floating **New topic** button stays available even when a long board name fills the screen. It steps aside once the compact board bar takes over and returns when you scroll back or focus it with the keyboard. With enlarged text, **Mark all read** wraps below the unread count when needed and the Topics heading leaves room for the list and page links. [Decision](docs/adr/0073-icons-work-follow-ups.md#4-the-phones-floating-new-topic-hands-over-to-the-compact-bar) · [Evidence](docs/evidence/icons-follow-ups/README.md)
- With enlarged text, the **Inbox** toolbar gives **For You** and **Needs Answer** more room on narrow screens. Its view and sort words no longer break inside a word: where one cannot fit beside **Inbox**, the title moves to a line of its own above the controls. On short screens, previews leave room to read the title and body below **Back to topics**. The queue and preview still scroll independently. [Decision](docs/adr/0073-icons-work-follow-ups.md#5-a-desktop-top-bar-that-runs-out-of-room-stacks-its-routes) · [Evidence](docs/evidence/icons-follow-ups/README.md)
- With JavaScript enabled, the signed-in desktop top bar moves **Discussions**, **Boards**, **Inbox** and **Messages** to a second row when enlarged text needs more space. Long display names truncate so search and account controls stay together on the first row. The bar returns to one row when there is room. [Decision](docs/adr/0073-icons-work-follow-ups.md#5-a-desktop-top-bar-that-runs-out-of-room-stacks-its-routes) · [Evidence](docs/evidence/icons-follow-ups/README.md)

## [Unreleased] - Topic tools at large text and the archived board header

- In **Topic tools**, **Your watch** and **Status** give their value a line of its own under the label when the two no longer fit side by side, as at 200% text, rather than break a word such as "Instant" in two. The chevron stays at the end of the first line, and a value never overlaps its label. [Decision](docs/adr/0072-icons-in-place-of-repeated-words.md#release-3-follow-up) · [Evidence](docs/evidence/icons-in-place-of-text-release-3/README.md#follow-up)
- A wrapped **Snooze until tomorrow** label starts every line in the label column instead of centring its lines, and a hidden topic's "Until …" note starts under the **Show in Inbox** label instead of at the row's edge. [Decision](docs/adr/0072-icons-in-place-of-repeated-words.md#release-3-follow-up) · [Evidence](docs/evidence/icons-in-place-of-text-release-3/README.md#follow-up)
- On a phone an archived board keeps **Follow board** beside its two facts on narrower screens than before (from 360 px wide where it needed 392 px, measured with Windows' fonts), so **Board details** opens on a row of its own and moves nothing above it. At 430 px and below, a board's facts, **Follow board** and **Board details** sit closer together. [Decision](docs/adr/0072-icons-in-place-of-repeated-words.md#release-3-follow-up) · [Evidence](docs/evidence/icons-in-place-of-text-release-3/README.md#follow-up)

## [Unreleased] - Marks beside the operator console's areas

- Each of the operator console's eleven areas now leads with a mark beside its label, in the area row and in the phone's **Admin areas** menu: a grid for **Overview**, a shield for **Moderation**, the number symbol for **Content**, a person with a key for **People**, people for **Members**, the sun for **Appearance**, the bell for **Notifications**, a plug for **Integrations**, a box for **Packages**, a switch for **Features** and the gear for **Settings**. The labels and the section tabs keep their words. A switched-off area keeps its mark, faded with its label. On a wide screen the area row draws the marks only where they fit at the reader's text size, the forum's or the browser's (from 1,294 px wide at default text), so it never has to scroll where it fits today.
- The branding page's preview draws what members see: its sample board leads with the number symbol and its sample **Decision** pill with the gavel.
- A guest's **Status history** in a topic's header shows only its chevron, turned down when open; on a wide screen it also showed the browser's triangle. The icon set gains `overview`, `roles`, `integrations`, `packages` and `features`. [Decision](docs/adr/0072-icons-in-place-of-repeated-words.md#release-4-the-operator-console) · [Evidence](docs/evidence/icons-in-place-of-text-release-4/README.md)

## [Unreleased] - Marks in the topic and board headers

- A topic's state pills now lead with their marks: **Pinned** with the pin, **Locked** with the lock, and **Open**, **Needs answer**, **Solved**, **Decision made** and **Archived** with the marks their rows draw, an open topic's with a circle. Topic tools states the status with the same word and mark. The byline's reply count and the participants summary are a mark and a number; the nouns stay for assistive technology.
- The **Topic tools** button shows your watch as a bell before its word (Instant or Daily), or a bell with a line through it (Off). In Topic tools, **Your watch**, **Status**, **Snooze until tomorrow** and **Show in Inbox** lead with their marks.
- A board's **Access** fact leads with a globe (Public), a lock (Private) or an eye with a line through it (Hidden), and an archived board's **Status** with the archive mark. The participants and **Board details** disclosures end with a chevron that turns down when open, in place of the browser's triangle. The icon set gains `open` and `public`. [Decision](docs/adr/0072-icons-in-place-of-repeated-words.md#release-3-topic-and-board-headers) · [Evidence](docs/evidence/icons-in-place-of-text-release-3/README.md)

## [Unreleased] - Marks beside the labels of navigation and menus

- Every item in the board rail and its phone drawer, the **New** menu, the Inbox's view, row, **Actions** and **More** menus and the profile tabs now leads with a mark beside its label; the labels stay. A board draws the number symbol, and so does **Boards** in the rail and in Settings, where it used to draw speech bubbles; those now mark **Discussions**. Each Inbox view draws its own mark (For You a mail tray, Snoozed a clock, Unread a closed envelope), and a saved feed draws a filter. The marks follow the **Icon size** setting.
- A private board in the rail shows a lock and a hidden board an eye with a line through it, in place of the word pill after its name. Each is named Private or Hidden for assistive technology and in its tooltip.
- A long board name in the rail now makes its row taller instead of running over the rows beside it. [Decision](docs/adr/0072-icons-in-place-of-repeated-words.md#release-2-navigation-and-menus) · [Evidence](docs/evidence/icons-in-place-of-text-release-2/README.md)

## [Unreleased] - Marks in place of repeated words on topic rows

- Topic rows on Discussions, tag pages, board pages and the Inbox say less in words. A reply count is a replies mark and a number, a time is a short stamp such as `15m` or `3d` with the full date as its tooltip, and the author is shown without "by". On Discussions and tag pages the board name wears its `#`, as it does everywhere else, so it is not taken for the author. Pinned and Locked are a pin and a lock after the title's last word in every list. Status pills keep their word and gain a mark, and the Inbox reason pill gains the reason's mark. A starred topic in the Inbox no longer carries a "Starred by you" pill; the filled star says it. Screen readers still hear "2 replies", "by" and "15 minutes ago".
- On a phone each row closes with one line: the author on the left, the replies and the time on the right. An Inbox row's commends, assignment or snooze follow on a line of their own, so they never narrow the author's name. Inbox rows are about a quarter shorter on a phone and a tenth shorter on a wide screen, since the star and the menu sit beside the details. Discussions rows are a fifth to a quarter shorter on a phone, since a row's board, tag and **Unread →** links take the 24 px floor of WCAG 2.2 instead of 44 px boxes (other phone controls keep 44 px). A board row without a status loses a line. Each list shows 6 to 19% fewer words, counting the board's `#` on Discussions as one.
- The icon set gains `replies`, `needs-answer`, `decision`, `archived` and `assigned`. Row marks are drawn at 16 px and pill marks at the pill's own size, whatever the icon size setting. [Decision](docs/adr/0072-icons-in-place-of-repeated-words.md) · [Evidence](docs/evidence/icons-in-place-of-text-release-1/README.md)

## [Unreleased] - Fluent icon gaps and the icon catalogue

- The single **New topic** button, shown when Messages is off, draws the New topic icon again. The search page's starting and empty states draw a search mark made for their size, and the **Seconded** reaction matches the weight of the reactions beside it.
- Tag chips on the search page and in the topic composer draw a Dismiss icon where they printed ×, and a related tag draws an Add icon where it printed +. The Members console's **More filters** and **Suspend or ban** disclosures draw Add and Subtract icons. The names assistive technology reads are unchanged. A long tag name now wraps inside the composer's chip; it used to run past the chip's edge.
- `composer build:icon-catalogue` generates the [icon catalogue](docs/design-system/icon-catalogue.html) from the icon registry: every icon at each size and style, with its Fluent name, its job and the files that draw it. The test suite fails when the page is stale. [Decision](docs/adr/0060-fluent-system-icons-and-icon-size.md#follow-up-2026-12-12) · [Evidence](docs/evidence/fluent-icon-gaps-2026-12-12/README.md)

## [Unreleased] - Topic tools and composer taxonomy

- Topic tools now keep poll drafts, watch choices, split selections and move errors on the originating page. Phone controls have larger touch targets. Native forms work with JavaScript disabled or delayed.
- Moderators review the destination, audience and post count before merging. Accepted answers stay protected during splits and merges. Repeating Pin or Lock preserves the requested state and logs each change once.
- Archived boards keep personal controls and readable history while blocking shared topic changes. Operators can [audit accepted answers](docs/runbooks/topic_workflow.md#accepted-answer-audit) before reconciling reputation. [Browser and database evidence](docs/evidence/topic-tools-2026-12-12/README.md)
- A new topic starts on the administrator's **Default topic board** when the member can post there. Automatic selection prefers open boards that take tags. The composer says who can see the board and who can post there. Primary tags come first, with one-tap choices, a live five-tag count and a search that matches older tag names and says when nothing matches. A topic published outside its starting tag filter says where it went.
- A topic started from a tag page or tag filter no longer starts on a **Default topic board** where the member cannot use tags; it starts on the first open board that takes them. Automatic selection counts a board as open only when it is public, so it no longer picks a private board while an open one exists, and still prefers a private board to a staff-only room. [Decision](docs/adr/0070-composer-taxonomy-and-tag-governance.md#where-a-new-topic-starts) · [Evidence](docs/evidence/composer-default-board-2026-12-12/README.md)
- Only a topic's author, its board's moderators and administrators can edit its tags. Saving changes the enabled public choices and preserves hidden and disabled associations. Staff edits are audited. A save over the five-tag limit keeps the choices and error on screen, including when the drawer script fails to load. A move that hides a topic's tags says so. [Decision](docs/adr/0070-composer-taxonomy-and-tag-governance.md) · [Evidence](docs/evidence/composer-taxonomy-release-b/README.md)
- Tag hints, the tag count and a rejected tag set are announced with the tag choices, and a rejected set takes focus once the phone's Topic details opens. Topic details opens on a phone for a tag prefill only when the selected board takes tags. A search whose matches are all chosen says so. Composer text stays readable under a theme package that omits some surface and text colours, and keeps any colour the package sets for dark mode. [Maintenance evidence](docs/evidence/composer-taxonomy-release-b/README.md#maintenance-qualification-on-composermobile-followup)

## [2026-12-11] - Composer Format and Insert menus

- **Format** and **Insert** use start-aligned icon rows. On phones they widen to fit more choices; on short screens they can scroll. Format uses two columns, highlights the formats at the caret, and shows a check when **Show formatting row** is on. When the menu repositions, its lower edge stays between rows even after scrolling. Menus can open below their buttons when there is more room there, and **Source** and **Discard** become full-width Format rows when moved into the menu on narrow phones.
- Format distinguishes bold-only text from italic in the plain-text editor, and task items from bullet items in both editors. [Composer menu evidence](docs/evidence/composer-menu-polish-2026-12-10/README.md)

## [2026-12-10] - Subject discovery Release A

- The top bar offers **Discussions** ahead of **Boards** for guests and members, and each route owns its own pages. **Followed tags** in the rail open the subject page. On a phone, signed-in members create from the **+** beside the page title, and the routes keep full labels at or above the text floor, moving to another line when they do not fit. [Decision](docs/adr/0069-subject-discovery-release-a.md#route-ownership) · [Header measurements](docs/evidence/subject-discovery-release-a/README.md)
- Discussions and subject pages offer an **All** and **Unread** lens to signed-in members. Unread rows show a dot, a bolder title and an **Unread →** link to the first unread post, and a topic never opened shows **New topic**. Rows name their starter, mark private boards, show when a topic opened under Newest, and step with `j` and `k`. [Decision](docs/adr/0069-subject-discovery-release-a.md#the-unread-lens) · [Evidence](docs/evidence/subject-discovery-release-a/README.md)
- **Back to Discussions** and **Back to tag** now survive the unread jump, replies, edits, deletes and tag changes, and returning focuses the row when it is still listed. [Decision](docs/adr/0069-subject-discovery-release-a.md#the-return-contract) · [Evidence](docs/evidence/subject-discovery-release-a/README.md)
- An empty Unread view offers **Show all topics**. An empty combination of tags lists each tag with the topics the reader can see, plus **Clear all filters**, **Start a topic with these tags** and, where useful, a keyword search. [Decision](docs/adr/0069-subject-discovery-release-a.md#empty-state-recovery) · [Evidence](docs/evidence/subject-discovery-release-a/README.md)

## [2026-12-10] - Release 4 phone discovery and CSS modernization

- Board actions open a dedicated topic form. Replies expand in place, drafts identify their confirmed copy, and an ordinary edit that encounters newer published text asks its author to review both versions before saving. [Composer decision](docs/adr/0068-discussion-composer-edits.md)
- On phones, a topic reply's **Format** and **Insert** menus open just above their own buttons and stay on screen. Before, the writing view pinned them a fixed distance above the keyboard, but the reply's notes, draft status and preview sit below the action row, so an open menu covered the menu buttons, the preview toggle and **Reply**, and a second tap could not close or switch a menu. Opening a menu while writing, choosing an item or pinning the formatting row now keeps the keyboard up and the caret in the editor. [Phone reply menu evidence](docs/evidence/phone-reply-menus-2026-12-10/README.md)
- Removing a reply as a moderator keeps the reader on the same page. Deleted reply stubs show whether the author deleted the reply or a moderator removed it, and the notices explain who can restore it. Repeat removals leave counters and audit history unchanged, and approval-held content stays out of public accounting until approval.
- Thread view Stage 1 confirms member deletes and returns readers to their page. Discard gives drafts ten seconds of Undo, paused while Undo has focus or the pointer. Quotes keep the original author’s words, up to 600 characters for a selection. The desktop picker adds reactions in place, and unread jumps land at the divider. Inline edit uses the post column, the byline wraps, the Star pill reflects its state, and grouped post controls clear the text. [Decision and evidence](docs/adr/0067-thread-view-stage-1-member-safety.md)
- At 860 px and below, **Browse by subject** on Boards opens the tag catalogue with the first Primary tag focused. Press Enter to open that subject. The first page of unfiltered Latest activity in Discussions offers direct links to as many as three curated subjects, plus **All tags**. These links work with JavaScript off. Boards remains the default public home.
- Primary subject pages show a tone dot. Discussion rows pair compact subject pills with full-size touch targets and keep replies and activity aligned as the viewport grows. [Candidate evidence](docs/evidence/release-4-discovery/README.md)
- The Forum build now generates `app.css` from ordered layout sources in `resources/forum/application/`. Discovery presentation has its own stylesheet source, and both dark modes share one tag palette. The initial extraction reproduced the previous assets byte for byte before the visual changes. [CSS ownership](DESIGN.md#runtime-ownership) · [Extraction receipt](docs/evidence/release-4-discovery/extraction.json)

## [2026-12-08] - Optional public home

- Operators can choose Boards or Discussions as the signed-out landing page in General settings. Boards is the default, and the Boards links always open the directory. Sign-in still returns members to the requested page or their Inbox. [Operator steps](docs/runbooks/phase4-tags-feeds-reputation.md#choose-the-public-home) · [Browser evidence](docs/evidence/public-home/README.md)

## [2026-12-08] - Tag taxonomy and visual hierarchy

- Add migration `0088_tag_taxonomy` (`kind`, `tone`, `position` on `tags` with separate `information_schema` guards and Secondary/neutral/0 defaults) and extend `/admin/tags` with **Kind**, **Tone**, **Display order**, and **Primary / Order** sorting before pagination.
- Promote enabled public Primary tags immediately below Explore in the rail and phone drawer for guests and members, deduplicating followed Primary tags by ID and keeping one active rail destination.
- With the existing `tags` flag enabled, Secondary links take their new styling on deploy. The Primary group appears after an operator promotes an enabled, public tag. [Curation and rollback](docs/runbooks/phase4-tags-feeds-reputation.md#curate-and-seed-primary-subjects)
- Order Primary subjects ahead of alphabetical Secondary subjects across the tag catalogue, discussion rows, board rows, and topic headers with an eight-tone WCAG-AA Forum palette across light, explicit dark, system dark, forced colours, and active package themes. [Decisions](docs/adr/0065-tag-taxonomy-and-visual-hierarchy.md) · [Browser evidence](docs/evidence/tag-taxonomy-r4/README.md)

## [2026-12-07] - Tag-powered saved feeds and daily digests

- Save up to five tags from Discussions or a tag page. Boards settings lets members edit the intersection, limit it to selected boards and include it in their daily digest.
- Tagged digest sources remember which posts qualified when scheduled. Delivery rechecks access and current filters, excludes anonymous posts and counts overlapping sources once. [Release 3 decisions](docs/adr/0064-tag-saved-feeds-and-digests.md) · [Verification and screenshots](docs/evidence/tag-saved-feeds-r3/README.md)

## [2026-12-07] - Multi-tag discovery and the compact desktop header

- Follow subject links from a board, narrow Discussions by up to five tags, and search topic titles and replies within that intersection. Related tags show how many matching topics the viewer can see. New topic carries the chosen tags into the composer.
- Operators can add and remove tag aliases in the catalogue. Tag merges record the operator, source, destination and number of assignments in the moderation log. [Release 2 decisions](docs/adr/0062-multi-tag-discovery.md) · [Verification and screenshots](docs/evidence/tag-discovery-r2/README.md)
- On desktop, open New in the global header. On phones, use the plus beside the page heading or breadcrumb. Messages keeps Send in view at 320 px with Large text and JavaScript disabled. [Header decision](docs/adr/0063-responsive-create-control.md) · [Combined release checks](docs/evidence/release-2/README.md)

## [2026-12-07] - Usable emoji sheet on phones

- On phones, the composer's emoji sheet rests on the software keyboard that its
  search field raises and fits the space still visible above it. The title,
  search and emoji grid stay on screen and can be tapped. Before, the sheet stayed
  fixed to the bottom of the screen, behind the keyboard, and ran past the
  visible area.
- The open sheet is shown in the browser's top layer. The New Topic modal no
  longer pushes it off the top of the screen, and the sticky top bar no longer
  covers its header and search in a topic's reply dock.
- Inline mention, reference, emoji and slash-command suggestions also fit above
  the keyboard. Reference options clear when the query changes. Late responses
  stay dismissed after focus leaves the editor and picker.
- Verification: [phone emoji sheet evidence](docs/evidence/phone-emoji-sheet-2026-12-07/README.md).

## [2026-12-07] - Tag-first Discussions

- Browse discussions across listed boards from Explore, filter by a tag, and return to that list from a topic. The tag directory and search show counts for the current viewer. Former tag URLs redirect to the canonical subject.
- Follow a tag to see its name in For You. Start a topic with up to five optional tags and recover selections through validation, drafts and retries. [Decisions](docs/adr/0061-tag-first-discussions.md) · [Browser evidence](docs/evidence/tag-first/README.md)

## [2026-11-10] - Consistent directory viewing controls

- Recover the mobile directory's bordered 44px order and topic-preview controls,
  filled selected states, label styling, settings-link underline and forced-color
  boundaries. Use the current Forum text tokens for the heading and settings link.
- Recover four file-scoped design-check exceptions for the existing intermediate
  font sizes and danger-hover color mix.
- Record verified live asset release `276fd01648589411` before rebuilding;
  retain its files and retire the oldest release's one exclusive stylesheet.
- Verification: [directory recovery evidence](docs/evidence/directory-viewbar-recovery-2026-11-10/README.md).

## [2026-11-10] - Asset-evidence failure reporting

- Recover the asset live check's explicit pass/fail status, network-error handling,
  complete preload-header inspection and assertions for live and retained files,
  cache headers, the unlisted control and public health.
- Make the historical retention reproduction select its reviewed revision and
  propagate build failures and unexpected scenario outcomes to its exit status.
- Verification: [diagnostic recovery evidence](docs/evidence/asset-evidence-recovery-2026-11-10/README.md).

## [2026-11-09] - Every icon from the Fluent set

- Draw the remaining hand-made icons with Fluent System Icons (ADR 0060's
  carryover): notification type icons, the composer's formatting, attach,
  emoji and More buttons, the email-verification emblems, the search fields,
  breadcrumb and admin chevrons, the reorder arrows, the private-board lock,
  the admin callouts, bell and flash marks, and the rail and reading-pane
  toggles (Panel Regular while hidden, Filled while shown).
- Notification type icons and composer buttons follow Appearance → Icon size.
  The composer carries a generated copy of its icons, written and checked by
  `composer build:icons` and `composer check:icons`.
- Remove every rule that stroked an icon. `IconsTest` now fails on a
  hand-drawn icon, a script-built one outside the composer's `actionIcon()`,
  or a stroke rule.
- Admin console selects show an arrow again. Their drawn chevron never
  rendered under the Forum theme, so most had none; they now use the
  browser's own, as the settings pane does.
- Record live release `23ca787930a7a0a7` as deployed before this asset
  change, retiring `5dc1b40f3b23d46d` and its 4 exclusive files; receipts are
  in `docs/evidence/asset-record-23ca787930a7a0a7/`.
- Verification: [local evidence](docs/evidence/fluent-icons-complete-2026-11-09/README.md).

## [2026-11-08] - Fluent System Icons and an icon size choice

- Draw every icon in the forum's icon partial with Microsoft's Fluent UI
  System Icons (`@fluentui/svg-icons` 1.1.341, MIT), generated from pinned
  sources by `composer build:icons` and checked by `composer check:icons`
  (ADR 0060). Icons are Regular, and Filled for a selected state: the set
  star and the current settings section.
- Give borrowed jobs their own marks: Comment icons for new topics, the
  Boards setting, a post's Copy link and an empty board; Emoji Add for
  reactions; a bin for Delete; a gavel for Appeals; Alert Off for muting a
  conversation, which had drawn a muted speaker. The accepted-answer star is
  now solid; an older rule had drawn it as a hairline outline.
- Add Appearance → Icon size: Standard (16px, the default) or Larger (20px)
  for menus, toolbars, the settings rail and buttons. Row marks, reactions
  and empty-state marks keep their sizes. Preference schema version 5.
- Verification: [local evidence](docs/evidence/fluent-icons-2026-11-08/README.md).

## [2026-11-08] - Living Brief citation anchors and subset-citation rendering

- Fix ADR 0026 Finding F1: an AI generation citing a subset of its evidence
  window published but never rendered, because the view gate required the
  citation union to equal the evidence-pack union. The gate now compares the
  stored citations against the currently safe cited sources (ADR 0058).
- Add ADR 0026 §4 claim citations: the validator composes plain-text `[^n]`
  markers from the structured citations, and the thread page upgrades them to
  superscript anchors resolving to the cited posts, in source-list order.
  Model prose that already contains `[^n]` is rejected. Only `kind = ai`
  briefs are rewritten, and an ordinal with no listed source is removed.
  Cite presentation is in the unlayered Forum theme.
- Verified on the public site after publication (`11b63fb564c36ce9`, all 11
  delivery files byte-identical) and recorded as deployed, retiring
  `c66e3b55dba6da68` and its 18 exclusive files; receipts are in
  `docs/evidence/asset-record-11b63fb564c36ce9/`.

## [2026-11-08] - Readable registry blocklist rows

- Keep blocked package identifiers and reasons readable on narrow screens;
  move password/removal controls below the text when space is tight, with
  a 44px password target. Other package lists keep their existing layout.
- Retain native-form regressions at 320px, 390px and desktop in both themes
  and JavaScript modes. Verification:
  [local evidence](docs/evidence/registry-blocklist-layout-2026-11-08/README.md).
- Depend on the live-release retention correction before this asset-changing
  release; keep the live Forum stylesheet and use runtime credentials for the
  evidence runner. Fresh checks and the shared-credential response are in the
  [retention follow-up](docs/evidence/registry-blocklist-retention-2026-11-08/README.md).

## [2026-11-08] - Registry form error isolation

- Keep registry validation errors and nonsecret drafts with the submitted action
  and registry/key target. Failed pin, rotation and advisory forms reopen; a
  rejected key revocation retains its reason on that key only.
- Associate field errors and focus with the originating controls, leave password
  fields empty, and preserve rotation/advisory JSON including leading newlines.
  Other forms and registry cards receive none of the submission's errors or values.
- Derive form context from the server action and route target; existing authority,
  CSRF, reauthentication and target checks remain in force. Missing targets show
  one page alert. Evidence:
  [registry form errors](docs/evidence/registry-form-errors-2026-11-08/README.md).

## [2026-11-08] - Signed-in email resubscription authorization

- Apply the existing notification delivery-increase policy to signed-in
  resubscription. Recheck the current account and contact under an account lock;
  restricted members receive the established denial while retaining their unsubscribe.
- Remove only a suppression still marked `unsubscribe` at the write. Concurrent
  bounce/complaint changes, another member's suppression, independent email pauses,
  digest settings and subscription preferences remain intact. Feedback states
  whether the unsubscribe was removed; other delivery controls still apply.
- This correction depends on the signed-in resubscription route introduced by
  the APP_KEY key ring in `402e8127`. Regression and browser evidence:
  [email resubscription evidence](docs/evidence/email-resubscription-2026-11-08/README.md).

## [2026-11-08] - APP_KEY key ring

- Add a key ring for rotating `APP_KEY` (ADR 0059).
  - `APP_PREVIOUS_KEY_1` to `_3` hold earlier keys byte for byte. Each may
    decrypt TOTP secrets and vault versions.
  - A previous key may also verify recovery codes, email-change links, the OAuth
    state cookie and unsubscribe opt-outs only when its HMAC key id is listed in
    `APP_PREVIOUS_KEY_VERIFY_IDS`, so a compromised key can be kept decrypt-only.
  - The encryption and HMAC derivations are unchanged, including historical
    spellings of a hex key (case, extra digits, whitespace).
- Add `php bin/console key:check`, which prints each key's ids and permissions,
  never the key. It exits 1 on a configuration error or a missing `APP_KEY`. At
  runtime invalid entries are ignored and reported once.
- Migration `0087` records the key behind each TOTP secret, vault version,
  recovery-code batch, email-change confirmation and sent message's unsubscribe
  link. Rows written before it stay "unknown". A legacy recovery-code batch is
  attributed only after one of its codes verifies.
- A link signed with a previous key still opts out but no longer offers
  Re-subscribe, which needs the active key. Signed-in members whose own
  unsubscribe is in effect can turn notification emails back on from
  notification settings. Bounces and complaints stay with the operator.
- Unsubscribe links are signed when a message is actually sent, and the signing
  key is recorded then, so queued or retried mail carries the key active at
  send time.
- Derived identifiers stay on the active key. A key change alters passkey
  sign-in decoys, the provider safety identifier, and the Thread Intelligence
  latch, which then allows one provider request. These effects are documented
  and pinned by tests. Evidence:
  [key ring evidence](docs/evidence/app-key-keyring-2026-11-08/README.md).

## [2026-11-08] - Two-factor sign-in with an unreadable authenticator secret

- When a member's stored authenticator (TOTP) secret cannot be opened with the
  configured `APP_KEY`, two-factor sign-in no longer fails with a server error.
  The authenticator check is skipped and never satisfies sign-in. A valid
  recovery code still signs in, with the existing challenge, account,
  attempt-limit and one-time-use checks. An authenticator code is refused with
  a 422 that points the member to their recovery codes.
- In that state a recovery code can also disable two-factor authentication, so
  the member can enroll again. A pending setup that cannot be opened now asks
  the member to restart setup instead of failing.
- Each occurrence logs an operator line and marks the sign-in or disable audit
  row with `totp_unavailable`. A missing `APP_KEY` still fails as a server
  error.
- This does not recover secrets or recovery codes whose `APP_KEY` is no longer
  configured. Runbook: `docs/runbooks/two_factor.md`. Evidence:
  [unreadable-secret evidence](docs/evidence/mfa-unreadable-secret-2026-11-08/README.md).

## [2026-11-08] - Runtime configuration controls

- Show the effective anti-abuse mode in admin settings and record that mode in
  the audit's before value, including an inherited environment setting.
- Commit package-theme safe-mode changes and their audit entry together, so a
  rejected audit write preserves the prior setting.
- Serialize the manual feature-override recipes with console writes, preserve
  other overrides and refuse malformed or unencodable maps before editing.
- Document the existing anti-abuse posture and package/theme emergency controls
  in `.env.example`. Verification:
  [local evidence](docs/evidence/feature-flags-runtime-config-2026-11-08/README.md).

## [2026-11-08] - Forum theme refinement and Imladris retirement

- Set metadata, labels, chips, tabs and table headers in the interface face
  at 14px or larger (at the default text size), in sentence case with normal
  letter spacing, across member, operator and moderation screens. Labels built
  from stored values, such as report statuses, roles, board access and ban
  periods, are now cased where they are rendered. New tokens `--font-meta` and
  `--text-floor`; `--font-mono` is reserved for code and exact identifiers
  such as slugs, ids, shortcodes, paths and versions.
- Set posts, messages and the composer in the reader's own `sans-serif`
  face instead of `system-ui`, which is meant for interface text.
- Centre labels on link-styled controls, including the phone order sheet;
  keep the Online list's You and Staff tags whole beside long names, also in
  rows the presence poll redraws; stop the composer's board picker breaking a
  name mid-word; colour the Online heading as a link.
- Keep the topic's reply or guest dock in the page flow on viewports at most
  480px high, such as 400% zoom, and drop the scroll padding reserved for it
  there, so it no longer covers focused posts.
- Replace Imladris marks: a five-point star for Star and commends, a settings
  mark for Topic tools, a sparkle only for Living Briefs, and neutral
  empty-state marks.
- Make the admin bar a banner landmark, give labelled draft and queue
  sections a group role, promote branding section headings to h2, and append
  the community name to page titles.
- Retire the Imladris build: remove its builder, source bundle, generated
  `imladris.css`, design digest, web fonts and star asset, and stop publishing
  the fonts and star. Stored compatibility keys, infrastructure names and the
  retained releases' fingerprinted files are unchanged.
- Re-review UI libraries and platform primitives and withdraw the Bootstrap
  5.3 fallback; add reading research, contrast-method status and standards
  context to the accessibility baseline. Qualification:
  `docs/evidence/forum-refinement/README.md`; ADR 0057.
- Verified on the public site after publication (`0ab71f5ca65e7fa0`, all 11
  delivery files byte-identical) and recorded as deployed, retiring
  `3630440af0d45598` and its four exclusive files; receipts are in
  `docs/evidence/asset-retention-check-2026-11-08/`.

## [2026-11-07] - Database portability and reaction identity

- Select the shared `SKIP LOCKED` spelling supported by MySQL or MariaDB for
  Thread Intelligence enqueues, preserving concurrent work on the same board.
- Add migration `0086` to give `reactions.emoji` binary Unicode identity while
  preserving existing values, indexes and custom-shortcode capacity. Distinct
  emoji now toggle independently on MariaDB 10.11.
- Make audit and budget JSON assertions portable across storage formats while
  retaining corrupt-spend protection. Add HTTP and desktop/mobile browser
  regressions for independent reaction toggles and reputation accounting.
  Validation:
  [database portability evidence](docs/evidence/database-portability-2026-11-07/README.md).
- Delegate `RepairService::repairInstalledPackageStates()` to
  `PackageHealthService::enforcePolicy('repair reconcile: ')` and wire
  `PackageIntegrationService` into `bin/console` health and repair commands so
  suspended/revoked publisher disables and package credential teardown stay in
  sync.

## [2026-11-07] - Conventional Forum theme

- Replace the active Imladris presentation with neutral light/dark surfaces,
  system fonts, blue actions and familiar forum labels. Preserve routes,
  saved appearance keys, feature behavior and operator branding.
- Introduce generated Forum foundation/theme assets, remove the legacy font
  preload, and separate structural application rules into a cascade layer.
- Improve reading size and measure, focus visibility, control targets,
  responsive wrapping, reduced motion and forced-color styling.
- Preserve native multiline textbox semantics in composer suggestions, name
  formatting controls as a group, and retain keyboard selection and focus.
- Fit the compact reply field to normal and Large reading text; correct
  revealed-spoiler, search-highlight and urgent/error-state contrast.
- Update branding previews and package contrast baselines to the active palette;
  archive the previous visual rules and document accessibility/library decisions.
- Retain the verified `c66e3b55dba6da68` inbox-hardening asset release alongside
  the two preceding deployed releases (`3630440af0d45598`, `67ba8434286ff7e6`).
  Qualification: `docs/evidence/forum-theme/README.md`; ADR 0056.
- Verified on the public site after publication (`5dc1b40f3b23d46d`, all 11
  delivery files byte-identical) and recorded as deployed, retiring
  `67ba8434286ff7e6`; receipts are in `docs/evidence/forum-theme/production/`.

## [2026-11-07] - Inbox reading pane and triage hardening

- Fix the Inbox reading pane at every width. An open pane no longer clips its
  topic and pins it to the pane's height, so the wheel or a swipe scrolls the
  pane instead of dragging the whole shell off the page, and later replies and
  the reply box stay reachable. On phones the reply box's live region no longer
  stretches the page behind the pane.
- Give the topic being read the room. From 1280px the queue is the 410px list
  rail (DESIGN.md) and the pane takes the rest: about 600px with the board rail
  open, where it was about 340px. Beside the pane the queue row drops its
  monogram, gives its title the row's width and carries its star and menu on
  the meta line.
- Rest the pane's reply box on one line, as the topic dock does, with a 44px
  Reply; Minimize on phones now folds it. "Open full topic" is a 44px target and
  "Add your counsel" takes the eyebrow size.
- Print every Show and Sort menu label in the menu's own type and every count at
  the chip size. A positional rule had set every count, and every unselected
  Sort label in the compact menu, in faint 10.56px mono. The compact menu lists
  the views before Sort, the order its trigger reads (Snoozed stays second), and
  a view holding no topics recedes in faint ink.
- Keep the gold reason cue in For You for a direct call: Assigned to you,
  Mentioned you and Replies to your topic. Watched, followed and starred topics
  state their reason in the quiet tag (owner decision).
- Draw twilight queue checkboxes in the dark colour scheme, and the composer's
  Emoji control as a stroked glyph rather than a printed emoji. The whole queue
  row opens its preview while its controls keep their own clicks. Queue meta
  lines wrap 2px apart, so phone rows are shorter, and the Inbox pager has 44px
  targets.
- Stand the welcome tour's card beside what it describes instead of at the foot
  of the screen. Its first step names the community's name or mark and where it
  leads, and the Boards step lights the board rail rather than the whole page.
- Tell a guest sent to sign in by an Inbox link why, with a link to the boards
  (owner decision), and space the passkey sign-in apart from Log in.
- Carry the verified `3630440af0d45598` asset release record. Qualification:
  `docs/evidence/inbox-critique-2026-11-07/README.md`; ADR 0029 follow-up.
- Verified in production after publication (`c66e3b55dba6da68`, Cloud Run
  `retroboards-00074-dzr`, Workers build `ef88c102`); receipts are in
  `docs/evidence/inbox-critique-2026-11-07/production/`.

## [2026-11-07] - Inbox shares the member shell

- Remove the inbox's full-bleed exception so `/inbox` uses the same centred
  1280px (`--maxw`) shell as every other member page. Above 1280px the board
  rail, panes, subheader and New no longer jump sideways on the way to and from
  the inbox, and the rail stays under the top bar's lockup. At any width the
  inbox now renders as it already did at 1280px.
- Fix the reply box at narrow widths. In the inbox reading pane the formatting
  row keeps Bold, Italic, Bullet list and Link beside "More formatting" instead
  of clipping Spoiler and Link. There and on phones the action bar wraps instead
  of cutting the identity to "a…" and Anonymous to a bare checkbox. The
  anonymity notice takes its own line at every width instead of covering Discard.
- Replace the stylesheet assertion that pinned the exception with a contract
  that no route-scoped rule may size `.app-shell`, and add Chromium and WebKit
  coverage of nine routes at 1280, 1440 and 1920px (ADR 0029 follow-up).

## [2026-11-01] - Verified email changes default-on

- Enable `email_change` by default after owner approval. Fresh installations and
  sites without an explicit override get the Change email address entry under
  Account settings; existing explicit-off overrides still hide the flow.
- Preserve the guarded rollback control, authentication, token and delivery
  protections. Update the flag inventories and operator/member docs; no migration
  or new asset version is required.
- Carry the verified email-change release's asset-retention pin and deployment
  records (`ad4d7ae6`). Qualification:
  `docs/evidence/email-change-default-on-2026-11-01/README.md`.

## [2026-11-01] - Verified email changes

- Add a separate email-change form under Account settings, available through the
  default-off `email_change` flag and its guarded admin control. Require a current
  password, passkey or exact connected-provider identity, then verify the new
  inbox before switching the contact. Pending changes show their expiry and can
  be replaced or cancelled; opening a confirmation link is read-only.
- Keep the current session, revoke other sessions and old recovery links, queue
  an old-address security notice, suppress ordinary queued mail to the previous
  contact and record a privacy-preserving audit event on confirmation. Apply
  account and shared-destination limits; preserve address suppression and mail
  readiness checks.
- Preserve strict CSP and Lax member cookies with native provider continuation
  and same-origin POST return steps, including Apple's cross-site POST. Provider
  confirmation cannot link or provision an identity.
- Serialize password recovery and registration verification with contact changes
  under the same account-first lock. Recheck live contact and token state before
  consuming proof, preserving existing null-address links until expiry or normal
  invalidation. This closes old-inbox recovery races introduced by mutable email.
- Qualification: `docs/evidence/email-change-2026-11-01/README.md`.

## [2026-11-01] - Dependency security and composer qualification

- Update Wrangler to 4.153.0 and its pinned Miniflare/Undici dependencies
  (Undici 7.30.1), and resolve Zod to 4.6.7 within the existing parent ranges.
  The root npm audit reports zero vulnerabilities.
- Correct the composer destination test to account for the saved draft restoring
  its original board. Verify fresh-board anonymity separately after discarding
  the draft, including disabled and cleared choices when changing destinations,
  and server-rendered forms without JavaScript in Chromium and WebKit.
- Align the abandoned-request concurrency fixture's budget reservation with its
  recorded request date, so qualification respects UTC budget rollover just
  after midnight. Application behavior is unchanged by both test corrections.
- Carry the verified curated-styles release's asset retention pin and production
  receipts (`a75eee98`) with this maintenance release. Local qualification:
  `docs/evidence/maintenance-2026-11-01/README.md`.

## [2026-10-31] - Curated style presets

- Add style presets that set surfaces, sidebar treatment, heading type and
  corners together for both modes: Classic and Retro unchanged, plus Ledger
  (cool mist and slate, flush sidebar, EB Garamond headings, crisp corners) and
  Vellum (bright vellum and warm charcoal, raised sidebar, Marcellus headings,
  soft corners). Every face is self-hosted and every corner scale stays within
  12px for content.
- Let operators override the sidebar, the heading/body pairing or the corners
  on their own. An active package owns the base; only overridden parts apply
  over it, and the preset resumes in theme safe mode.
- Add a default density for visitors and members who have not chosen one;
  members' own density choices always win.
- Verify coverage before exposure: stylesheet contracts for every value, contrast
  for every text role on every ground and sidebar of every preset, and browser
  checks across navigation, reading, forms and messaging.
- Fix the full branding reset, which left the per-mode colours from the previous
  release in place; it now clears every resettable group.
- Record the verified light/dark colours release (`545bd84edf0dc37c`, Cloud Run
  `retroboards-00068-w58`, Worker `d1be4d50`) as deployed; receipts are in
  `docs/evidence/branding-palettes-2026-10-31/production/`. Evidence:
  `docs/evidence/branding-styles-2026-10-31/README.md`. Secondary surfaces
  (social imagery, icons, email wrappers, board identity, profiles) wait for
  demonstrated need, and custom CSS stays blocked (ADR 0054).
- Verified in production after publication (`0abd713b0ebf7bca`, Cloud Run
  `retroboards-00069-qmr`, Worker `f93b7ef7`); receipts are in
  `docs/evidence/branding-styles-2026-10-31/production/`.

## [2026-10-31] - Independent light and dark brand colours

- Add optional light and dark primary/accent colours that override the shared
  colours in one mode only; blank inherits. Each mode resolves mode-specific →
  shared → active package → built-in preset, and the public stylesheet, the
  sample, member thumbnails and the contrast review share that resolution.
  Shared colours keep applying to both modes exactly as before.
- Review each mode's colours on its own surfaces, naming the field to change,
  and suggest the nearest tone that passes; **Use suggestion** fills it with
  JavaScript, and the value is shown to type without.
- Preview both palettes with their action, hover, pressed, focus, selected,
  unread and link states.
- Let theme packages set the Imladris semantic surfaces and rules from one
  baseline shared with branding; the package contrast gate also checks body
  and faint text on those surfaces. The colours reset, history and restore
  include the per-mode colours.
- Record the verified drafts release (`7524b5996f1124b2`, Cloud Run
  `retroboards-00067-ms5`, Worker `fa345174`) as deployed; receipts are in
  `docs/evidence/branding-drafts-2026-10-31/production/`. Evidence:
  `docs/evidence/branding-palettes-2026-10-31/README.md`.

## [2026-10-31] - Private branding drafts and whole-site preview

- Add **Save draft**: one private draft per administrator (migration `0085`),
  shown in the branding form until published or discarded. Draft images stay
  private media until the draft is published.
- Preview a draft across the whole community, including the sign-in screen,
  under a preview bar only its author sees. The draft stylesheet and pages are
  never shared-cacheable; visitors stay on the published branding.
- Rename the save action **Publish branding**. Publishing a draft runs the same
  contrast review, stale-revision conflict, revision and audit as any save, and
  ends the preview. Discarding asks for confirmation and removes the draft's
  private images.
- Record the verified versioned-branding release (`a66a8552cc181031`, Cloud Run
  `retroboards-00066-dhb`, Worker `ffc3e540`) as deployed; receipts are in
  `docs/evidence/branding-revisions-2026-10-31/production/`. Evidence:
  `docs/evidence/branding-drafts-2026-10-31/README.md`.

## [2026-10-31] - Versioned branding, history and restore

- Record every published branding change — branding saves, the community name
  in Settings, restores and resets — as an append-only revision with its logos,
  starting with the configuration the first change replaced (migration `0084`).
- Add Appearance → History: review any revision against the live branding and
  restore it as a new, undoable revision, with missing images named and the
  contrast review repeated against the active theme.
- Refuse a stale branding form with its draft intact, naming the newer changes;
  publishing over them takes an explicit confirmation.
- Add independent resets for colours, logos and favicon, and appearance
  defaults, and make the full reset restorable. Branding pages no longer apply
  the saved colours to themselves, so their recovery controls stay readable.
- Record the verified identity release (`46a2224ad48df63e`, Cloud Run
  `retroboards-00065-p5f`, Worker `892e06da`) as deployed; receipts are in
  `docs/evidence/branding-identity-2026-10-31/production/`. Evidence:
  `docs/evidence/branding-revisions-2026-10-31/README.md`.

## [2026-10-31] - Complete community identity

- Show the community logo on every sign-in screen — log in, registration and
  invitation landing, password recovery, verification and MFA — on a raised
  plate over the constant twilight stage, with the house mark as the fallback
  for missing, removed or disabled logos.
- Let System mode choose the logo from the device colour preference without
  JavaScript or a first-paint swap; each mode falls back to the base logo, and
  a mode without any image keeps the house mark.
- Add plain-text community text with limits and defaults: an optional tagline,
  a search/link-preview description, and the board directory's welcome heading
  and introduction. Clearing a field restores its default; invalid text returns
  the whole draft unsaved. Branding reset keeps community text with the name.
- Replace the fixed Parchment/Twilight swatches with Light, Dark and System
  thumbnails painted from the resolved package/preset and operator colours.
- Keep the branding preview column within the viewport on desktop so the reset
  controls beneath it stay reachable by scrolling and keyboard focus.
- Document the expanded branding contract, settings ownership and colour
  precedence in ADR 0054. Evidence:
  `docs/evidence/branding-identity-2026-10-31/README.md`.

## [2026-10-31] - Branding propagation, preview and recovery

- Make Enter in the reset confirmation reset branding without publishing pending
  edits or uploading selected files. Keep invalid confirmation on the page and
  retain the server-side confirmation and write gates.
- Restore meaningful System/Classic saved previews after reset, including
  without JavaScript and with a different personal admin appearance.
- Add mobile preview/return links, explain inherited colours with resolved
  defaults and enhanced swatches, and state the Custom CSS recovery restriction.
- Apply primary colours to selected navigation, menus, hover/pressed actions and
  focus, and accent colours to highlights, unread counts and selection rules.
  Derive readable state pairs while preserving independent status/presence roles.
- Keep the built-in Retro dark selected-menu text readable after clearing custom
  colours, including System mode on a dark device.
- Retain the three most recent verified production asset releases, including
  the preceding branding CSS/JS bundles, for cached pages and deployment overlap.
- Expand the preview to public components and verify admin save to fresh guest
  and member pages. Explain next-page-load timing and package/member precedence;
  clearing overrides restores the base palette.
- Combined local qualification is recorded in
  `docs/evidence/branding-public-theme-coverage-2026-10-31/README.md`; the earlier
  keyboard/guidance evidence remains in `admin-branding-recovery-2026-10-31`.

## [2026-10-31] - Admin appearance follow-up

- Reject PHP upload-intake failures before saving any branding; retain typed
  values, pending removals and saved assets, with errors beside the affected file.
  Explain discarded oversized requests without bypassing CSRF or saving changes.
- Strengthen branding field boundaries in light/dark Classic and Retro, keep
  package actions together on narrow screens, and wrap long theme digests.
- Show native filenames, saved thumbnails, pending logo/favicon previews,
  selection clearing and configured upload requirements.
- Clarify and cross-link branding reset and package safe mode so recovery
  messages describe exactly what is retained. Local qualification is linked from
  `docs/evidence/admin-appearance-followup-2026-10-31/README.md`.

## [2026-10-31] - Complete draft recovery and mobile account actions

- Preserve complete composer drafts, including title, destination, anonymity,
  recipients and enabled message fields. Retain early edits during editor
  startup, show both conflicting copies, and resume the correct composer with
  ordinary HTML forms as well as JavaScript enhancement.
- Clear only the exact successfully submitted draft. Keep newer revisions and
  recreated copies, and preserve a usable retry path when a committed send's
  response is lost. Legacy draft formats remain readable.
- Enforce account-state restrictions on server-draft saves and discards while
  preserving read access and saved content for suspended or banned accounts.
- Keep account actions reachable in short viewports, correct WebKit keyboard
  entry after avatar clicks, and provide a 44px Create topic target on narrow
  or coarse-pointer layouts. Correct the Messages design-context target.
- Integrate with the released branding/theme fixes, rebuild the combined assets,
  and retain the verified previous release for open-page compatibility.
  Qualification is in `docs/evidence/draft-mobile-release-2026-10-31/README.md`.

## [2026-10-31] - Admin branding and theme recovery

- Keep package assets scoped to their eligible build so a private preview cannot
  break an active theme's shared textures. Preview-only assets remain private to
  the admin session and are never stored in a shared cache.
- Keep last-known-good rollback available during safe mode, retain password
  confirmation, and clear the operator's preview after a successful rollback.
- Give Retro complete light and dark palettes, including system-dark mode.
  Review custom colour contrast against content surfaces in both modes before
  saving; require an explicit acknowledgement tied to the reviewed values and
  record that override with the branding change in the audit log.
- Preview visitor modes, presets, colours, and unsaved logo variants inside an
  isolated sample. Refresh branding stylesheet identity when the active or
  previewed package changes. Local proof is recorded in
  `docs/evidence/theming-remediation-2026-10-31/README.md`.
- Remove each saved logo variant or favicon independently through the branding
  form. Keep pending removal choices through validation, preview logo fallbacks,
  and audit the cleared assets without resetting the remaining branding.
- Enforce account-state write restrictions on branding saves and resets while
  allowing suspended or banned admins to read the settings.
- Store light and dark logo uploads under the supported logo attachment type,
  correcting a server error while retaining each variant's separate setting.

## [Unreleased] - Subscription action polish

- Keep subscription Save labels on one line at enlarged text sizes while
  retaining target-specific accessible names, native forms and privacy masking.
- Focused browser evidence and full-suite Windows limitations are recorded in
  `docs/evidence/settings-polish-2026-10-25/`.

## [Unreleased] - Admin safeguards and readable audit

- Simplified release qualification (ADR 0051): removed the blanket Imladris application digest and separate hosted verifier, deduplicated browser scheduling, and separated test outcome from diagnostic delivery. Ordinary releases use one final PHP suite, affected asset checks, focused UI evidence and exact production verification.

- Review Block mode and Closed registration before their audited save, with draft-preserving editing and no-JavaScript confirmation forms.
- Offer native UTC suspension dates and 24-hour, 7-day and 30-day presets; reject impossible dates while preserving invalid drafts and the legacy timestamp request format.
- Show current member identities and readable audit changes with escaped, bounded raw disclosures and explicit unavailable/deleted-actor fallbacks.
- Local implementation evidence is recorded in `docs/evidence/admin-safeguards-2026-10-23/`; publication and production verification are separate.

## [Unreleased] - Project setup examples

- Add an optional Neon Functions hello endpoint and project configuration with
  its locked dependencies. The PHP application and automatic deployment path
  are unchanged; the example has been type-checked locally, not deployed.
- Keep the Cloud Run service snapshot explicitly dated as historical. Normal
  releases continue to use `deploy/cloudrun/cloudbuild.yaml`.
- Publication checks for the combined settings changes below are recorded in
  `docs/evidence/settings-publication-2026-10-22/`.

## [Unreleased] - Settings audit remediation

- Keep subscription controls full-width in narrow panes and move account-row
  state/actions below readable provider and session details, including enlarged text.
- Reuse engraved boundaries for Security and password-creation inputs and wrap
  long settings headings inside their panels.
- Reveal Replay tour only after its JavaScript handler is ready; describe email
  and password sign-in only when the account has a password.
- Local verification and retained suite limitations are recorded in
  `docs/evidence/settings-audit-remediation-2026-10-22/`; no deployment is claimed.

## [Unreleased] - Settings clarity, typography and polish

- Use a concise shared settings introduction, explicit creation labels and
  notification opt-out names, and a short digest-time label with associated
  timezone help. Keep privacy masking, validation and native form behavior.
- Use the existing type-role scale and delivered label weight; align settings
  actions on 44px targets and correct the organization text-size token.
- Update the two stale lifecycle/stylesheet test assumptions without changing
  the behavior they protect. Local results and retained limitations are in
  `docs/evidence/settings-copy-type-2026-10-22/`; no deployment is claimed.

## [Unreleased] - Settings layout and distillation

- Remove phantom grid rows below the settings rail, nested profile-field
  frames, decorative organization tiles and boxed empty states.
- Group profile fields and settings tasks with the existing spacing scale;
  keep switch tracks aligned with their labels in stacked forms.
- Present organization tools as linear ruled sections. Native folder/feed
  management disclosures preserve existing actions and reopen on validation
  errors; shortcuts, creation and digest opt-out remain directly available.
- Local verification and retained failures are recorded in
  `docs/evidence/settings-layout-2026-10-22/`; no deployment is claimed.

## [Unreleased] - Settings hardening, theme contrast and narrow-pane adaptation

- Give custom profile pairs persistent labels and individual keyboard focus;
  expose board preference state and named passkey actions, and identify Appeals
  as the current settings section on desktop and in the native chooser.
- Reuse semantic danger/review callouts for account and organisation errors,
  wire digest validation to its controls, and preserve existing draft handling.
- Use native member select arrows, theme-aware field boundaries and board hashes,
  the correct Twilight preview accent, and 44px labelled settings toggles.
- Adapt account navigation and form columns to their available pane width,
  including enlarged text and long names. Local evidence is in
  `docs/evidence/settings-hardening-2026-10-22/`; no deployment is claimed.

## [Unreleased] - Thread contrast, preview access and rich-draft follow-up

- Use theme-aware gold text for active Starred and reaction counts, and make
  the open reply preview a named keyboard-scrollable region with visible focus.
- Save the latest local edits when resolving a server-draft conflict. Recover
  the matching unconfirmed draft before rich-editor initialization when Back
  restores an older native textarea, while preserving typing during loading.
- Local regression results, retained failures and outstanding physical checks
  are recorded in `docs/evidence/thread-mobile-followup-2026-10-22/`.
- Publish the fixes with verified asset version `1c24a3765cdd43f9`; automatic
  Worker/Cloud Run deployment, workload images and public-byte receipts are in
  that evidence folder's `production/` directory.

## [Unreleased] - Thread mobile recovery and reading

- Preserve unconfirmed replies through failed navigation, Back and reload;
  confirm draft cleanup from a signed successful submission and preserve newer
  local/remote edits. Restore Send and submission identity safely in Markdown
  and rich-editor history entries (ADR 0050).
- Keep View answer available with reader-specific pagination, wrap enlarged
  topic controls, and bound the expanded reply dock below the member header.
- Use a compact mobile byline with full-width prose and visible reaction names.
  Local browser evidence and outstanding physical-device checks are recorded in
  `docs/evidence/thread-mobile-ux-2026-10-22/`.
- Deploy the fixes to production and pin canonical verified asset version
  `cd261fb5782f8107`; Worker, Cloud Run, cron-image and public-read receipts
  are recorded in that evidence folder's `production/` directory.

## [Unreleased] - Guarded feature-flag toggles

- Turn a feature flag off or back on from its row on `/admin/features`. An
  inline confirmation names what the change does, any side effect to weigh and
  the exact `settings.features` write; confirming writes the runbook's override
  and a `feature_flag.enable`/`feature_flag.disable` audit entry in one locked
  transaction and returns to the row with its cells updated (ADR 0049).
- Repeated or stale submits change nothing and name the earlier change. Flags
  that have not shipped can be turned off but never on, and an unreadable
  `settings.features` or a restricted admin locks every row, with the reason
  shown. Refusals re-render as an alert without losing filters.
- Works without JavaScript and at 390px. Evidence is recorded in
  `docs/evidence/features-guarded-toggles-2026-10-18/`.
- Deploy the toggles to production and pin their asset version
  (`adc1494dbfa0cd3d`). Worker, Cloud Run, cron-image and live-asset receipts
  are recorded in `docs/evidence/features-guarded-toggles-2026-10-18/production/`.

## [Unreleased] - Messages critique fixes: layout, confirmations, phone header, type weights

- Re-anchor the conversation list's All/Unread filters and search to the list
  pane, hide them on single-pane phone reading views, drop the duplicated
  "Private counsel" eyebrow there, and keep `?filter=unread` / `?q=` across
  conversation and compose navigation.
- Put Leave group, Remove member, Make owner and Block behind two-step inline
  confirmation disclosures; an owner with members is told to transfer
  ownership instead of being offered a Leave submit. Failed Add member /
  Rename submissions re-render at 422 with the details rail open and the typed
  value kept; the Add member field gains the single-recipient picker.
  Re-adding an existing member no longer moves their join boundary, and
  leaving or transferring twice leaves one history line. Blocking the
  counterpart replaces the composer with the blocked state.
- Fix the 320–430px conversation header (163→107px group, 145→88px direct at
  320px; evidence in `docs/evidence/dm-adapt-mobile-2026-10-19/`) and stop
  requesting font weights the self-hosted families do not ship.
- Driven by `.impeccable/critique/2026-10-19T00-01-01Z__templates-dm.md`;
  the 1400px three-column rail, the rail/handle type sizes and Bruinen-ground
  contrast items remain open.
- Deploy the Messages fixes to production and pin their live asset version
  (`ef40d97306cc2167`). Worker, Cloud Run, cron-image and live-asset receipts
  are recorded in `docs/evidence/dm-adapt-mobile-2026-10-19/production/`.

## [Unreleased] - Member record restrictions disclosure

- Read the member record before acting on it: History now follows Status and
  Contact, and Suspend and Permanent ban sit behind a "Suspend or ban"
  disclosure at the end of the record. It opens itself for suspended or banned
  accounts and after a failed suspend/ban submit; Lift and the self/administrator
  explanations are never hidden. It works without JavaScript.
- Recorded as a `feature-changed` deviation in ADR 0024; evidence is recorded in
  `docs/evidence/admin-record-restrict-2026-10-18/`.

## [Unreleased] - Members select contrast

- Keep Members directory filters on the shared styled-select treatment so WebKit
  paints readable values in both themes, while retaining native keyboard and
  no-JavaScript filtering. Restore visible keyboard focus in forced-colors mode.
- Add rendered-pixel contrast and focus regressions across Chromium and WebKit,
  desktop/mobile, light/dark and JavaScript on/off; evidence is recorded in
  `docs/evidence/members-webkit-select-contrast-2026-10-18/`.

## [Unreleased] - Features console safety and navigation

- Require impact review and typed confirmation before badge-rule Backfill or
  Revoke; reject changed batches before applying awards. Explain the manual
  workflow and disclose preview/processing limits.
- Audit custom emoji creation, replacement and availability changes in the same
  transaction, and reject built-in shortcode collisions with preserved input.
- Paginate link preview history while preserving status and page through actions;
  keep board state and controls visible at desktop and narrow widths.
- Add no-JavaScript flag-name, effective-state and readiness filters; preserve
  inventory-wide totals and enlarge Operations links to 44px targets.
- Local regression and browser evidence is recorded in
  `docs/evidence/admin-features-remediation-2026-10-18/`.
- Deploy the Features fixes to production and verify all four authenticated
  pages at desktop and narrow widths, including no-JavaScript filters. Worker,
  Cloud Run, cron-image, live-asset and sanitized browser receipts are recorded
  in that evidence directory's `production/` folder.

## [Unreleased] - Members and People reliability

- Make bulk warnings skip the operator consistently, show eligible counts before
  confirmation, and validate shared input before any member action. Preserve
  selected member IDs through invalid-filter recovery.
- Include the whole final UTC day in join-date filters and reject invalid date
  ranges and impossible permission-simulator timestamps without losing input.
- Use named board/category targets, including without JavaScript; link role
  capability errors to focused choices, explain the live effect of permission
  changes, and put available human-readable capabilities before the unavailable
  reference catalogue.
- Keep role actions visible on phones, enlarge member selection targets, hide
  JavaScript-only select-all controls until ready, and let narrow records and
  enlarged text reflow. Local regression evidence is recorded in
  `docs/evidence/members-people-remediation-2026-10-18/`.

## [Unreleased] - Email DKIM selector

- Configure the domain checker's DKIM selector through `MAIL_DKIM_SELECTOR` and
  pin Cloud Run to the observed production selector, `cf2024-1`. Ignore cached
  results from a different selector until the operator refreshes SPF/DKIM status,
  preventing both stale failure badges and stale passes through domain blocking.
  Local PHPUnit and browser evidence is in
  `docs/evidence/email-dkim-selector-2026-10-18/`.
- Release the fix to production, apply the selector to the service and all four
  scheduled jobs, and verify the authenticated live email page reports SPF and
  DKIM passing after its native refresh. Sanitized deployment and admin-page
  receipts are in that evidence directory's `production/` folder.

## [Unreleased] - Legacy health redirect and reaction-test isolation

- Restore `boards.hperkins.blog`'s WordPress.com CNAME to the existing Cloudflare
  attachment after Google address records sent the legacy health URL to a 404.
  Preserve the other 19 DNS records and document propagation checks.
- Isolate the nine built-in reaction-icon browser contract from custom emoji
  created by earlier journeys. Restore the original feature map in `finally`,
  preserving the custom catalogue and the original count, icon, label, touch-grid
  and reaction-toggle assertions. Evidence is in
  `docs/evidence/legacy-health-and-reaction-fixture-2026-10-18/`.

## [Unreleased] - Inbox accessibility and polish

- Match System dark mode's board-reference ink to explicit Dark. Keep Inbox
  character shortcuts on the focused topic or preview heading, target that
  topic's forms, and retain navigation focus without overriding a member who
  moved to another control while a preview loaded.
- Let enlarged text reach the compact Inbox toolbar sooner, bound its gutters,
  and wrap queue metadata while retaining named choices and 44px controls.
  Hide inactive shortcut help without JavaScript. Local verification and
  coverage boundaries are in `docs/evidence/inbox-accessibility-hardening/README.md`.
- Verify the automatic Worker and Cloud Run deployments of `c392ea84`, public
  health and all 56 published asset hashes. Record the deployed asset version
  with its two predecessors and retire one expired stylesheet. Production
  receipts in `docs/evidence/inbox-accessibility-hardening/production/` also
  record the legacy hostname's unexpected health-route 404.

## [Unreleased] - Boards layout and typography

- Refine the Boards directory's introduction, viewing controls and type hierarchy
  with the existing Imladris roles. Remove repeated category-order prose and
  totals, let descriptions and topic previews wrap, and retain every ordering,
  Peek choice, compact preference and native phone disclosure. Rebuild delivery
  assets without advancing deployment pins. Local evidence and verification
  limits are in docs/evidence/boards-layout-typeset-2026-10-12/README.md.
- Verify all 55 Worker asset hashes and stylesheet GET/HEAD/304 behavior, then
  record the deployed asset version under the three-release policy. Cloud Run's
  origin deployment is queued; static asset proof is recorded separately from
  production UI proof in the integration evidence.
- Make the asset-retention fixtures use native Windows paths and directory
  junctions, and normalize failure-injection paths so rollback assertions actually
  exercise the publisher on Windows.

## [Unreleased] - Member accessibility follow-up

- Lift the audited small labels to the named type scale, keeping Inbox reason
  cues larger than adjacent status pills. Reserve separate 44px recipient
  removal targets on touch screens, accommodate profile disclosures in their
  rows, and enlarge upload and empty-board controls. Name the removal and report
  fields for assistive technology. Rebuild and explicitly track the delivered
  stylesheet, refresh the runtime baseline, and record local PHP and browser
  evidence in `docs/evidence/accessibility-followup-2026-10-12/README.md`.
- Verify the automatic Worker and Cloud Run deployments of `c86a8356`, public
  health, the login stylesheet and all 56 published asset hashes. Record the
  deployed asset version, retaining it and its two predecessors while retiring
  two expired delivery files. Archive the production receipts with the evidence.

## [Unreleased] - Dependency delivery

- Patch ProseMirror paste handling, Sharp/librsvg, Source Map JS and Undici
  dependencies. Both npm audits report zero vulnerabilities, and all ten prior
  Dependabot alerts close after the merge. Normalize Milkdown's list/image
  parser attributes for ProseMirror's stricter validation while retaining its
  security checks; clipboard-context, paste, task-list and image regressions
  pass in focused Chromium/WebKit coverage. Verify the production release and
  record its asset version under the three-deploy policy. Evidence is in
  `docs/evidence/dependency-security-2026-10-11/README.md`.
- Record the owner's permanent GitHub Actions billing constraint. Remove
  automatic workflow push triggers; local PHP/asset/focused-browser checks and
  exact production verification are the release path, with the independent
  full hosted browser matrix available for explicit regression coverage.
- Refresh the npm dependency group, rebuild six JavaScript delivery files, and
  adapt the Miniflare fixture to its native workers/config API. The PHP suite,
  asset tests and focused Chromium/WebKit regressions pass. Verify the automatic
  production deployment and all 67 published hashes, then pin the deployed asset
  version and retire eight expired files under the three-release policy.
  Results and coverage boundaries are in
  `docs/evidence/dependency-refresh-2026-10-11/README.md`.
- Preserve the historical 2026-09-23 image-upload production receipts in
  `docs/evidence/image-upload-reliability/production-release-2026-09-23/`, with
  the retired Cloudflare/R2 deployment distinguished from current Cloud Run.

## [Unreleased] - Hosting on Google Cloud

- Move production's database from PlanetScale, asleep since 2026-09-30, to
  Cloud SQL for MySQL 8.4 in us-east4 (2026-10-09). This ended the 1101 outage.
  Existing rows were not carried over.
- Serve the app from Cloud Run behind the existing Cloudflare Worker (ADR 0047,
  `docs/runbooks/deployment-cloud-run.md`). The Worker forwards with an ID
  token, so only it can reach the service.
  - The database link goes through Cloud Run's Cloud SQL connector, which is
    authenticated, unlike the container's unverified TLS.
  - Uploads live on a Cloud Storage volume.
  - The cron workers run as Cloud Run jobs on the same UTC schedules.
  - A failed boot migration now leaves the previous revision serving.
- Add an email-only Cloudflare Email Sending token to Google Secret Manager
  with runtime read access, restoring the mail configuration path for Cloud
  Run. The runbook documents safe token rotation through new secret versions
  and separate provider acceptance/recipient verification.
- Use the existing Cloudflare REST mailer in production after the SMTP relay
  accepted authentication but rejected the sender envelope. A native operator
  test using permanent configuration was accepted and received in the intended
  inbox with SPF, DKIM and DMARC passing.
- Make the SMTP transport compatible with production's PHP 8.2 runtime while
  retaining TLS verification and provider message IDs. Capture server replies
  without collecting verbose transport traces.
- Retire the unused Cloudflare container origin: remove its Worker class,
  binding, dependency and app configuration, and append the Durable Object
  deletion migration. Recovery now uses Cloud Run revisions; pre-retirement
  Worker versions are no longer supported rollback targets. The retired
  hosted container, six unused Worker secrets and pre-move R2 bucket were
  deleted after the successful deploy; current Google storage was retained.
  Production routes, all 64 published asset hashes, guest browser rendering
  and a scheduled 5-minute tick are verified in the Cloud Run runbook §9 and
  linked evidence.
- Add operational Monitoring alerts with a 15-minute aggregate collector,
  including missed scheduled ticks, due outbox age and backup health. The actual
  mail-failure policy fired and its notification reached the owner inbox.
- Rehearse an isolated Cloud SQL backup restore, current storage copy and APP_KEY
  recovery, then remove all scratch resources. Retain the successful backup;
  current upload content was empty, so nonempty byte coverage used a synthetic
  scratch fixture.
- Add a restricted Cloud Build browser evidence fallback while GitHub Actions
  cannot start jobs because of an account billing lock. It runs the existing
  capture, unified settings and production-Docker upload suites, with private
  expiring synthetic artifacts and no production credentials. Hosted receipts
  are tracked separately from local source checks.
- Fix an existing Messages submission bug found by hosted browser investigation:
  focusing Send could scroll the composer between pointer press and release,
  losing the native click. Defer that reveal until pointers release, preserving
  keyboard and initial positioning. Isolated baseline/fix regressions pass in
  all three browser projects; the complete hosted B lane passed 726 cases
  with zero failures and 92 existing exclusions.
- Pin the hash-verified active asset release before building its replacement,
  retaining its published bundles under the existing three-deploy policy.
  Live baseline delivery and generated-source checks passed, and the merge's
  automatic deployment delivered all 64 assets with matching hashes. Record
  that verified release on main and retire three expired immutable files
  under the existing retention policy.
- Close the database's public authorized network (`0.0.0.0/0`) and move it
  to `db-f1-micro`. Page latency did not change.
- `DB_SOCKET` connects over a Unix socket in place of host and port. The
  entrypoint no longer `chown`s FUSE mounts, which a platform-mounted bucket
  refuses.

## [Unreleased] - Consistent headers and navigation

- Keep the compact desktop reaction picker inside the viewport and retain visible
  gesture names on guest/read-only aggregate chips without identifying reactors.
  Pin the phone drawer, reply frame and reaction controls with Chromium/WebKit
  regressions, including both themes, native submission and account-state gates.
  Evidence is in `docs/evidence/mobile-controls-2026-10-12/review-fixes/README.md`.
  Verify both automatic production deployments and live asset hashes, then
  record the deployed asset version with its two predecessors.
- Add calm reaction count motion, member reactor-name tips with privacy filters,
  and immediate touch-picker updates. Keep chip focus, synchronize picker state,
  prevent overlapping toggles and offer reload after an uncertain response.
- Complete mention person rows, bare-`@` topic participant suggestions, accepted
  mention spacing and evergreen highlights in source/rich editors and posts.
  The source mirror follows draft wrapping and scroll without altering text.
- Harden conversation interactions after review: anonymous self-reactions never
  disclose their author, refusals retain the server reason, and uncertain-toggle
  recovery uses a real topic GET. Hidden tips cannot widen the page; keyboard
  focus stays in place or returns to the visible menu without scrolling. Preserve
  mention handles, line-final whitespace and closing formatting delimiters;
  share block-aware Source completion/highlighting and bound email scanning.
  Keep accent-insensitive name suggestions, assigned private-board moderators,
  and the design layer's 28px person-row avatars.
- Load the Messages entry script only on conversations, skip reaction reads a
  response never shows (native-post summaries, names for viewers who cannot see
  them, a duplicate membership lookup), and keep the source mention mirror empty
  when it has nothing to highlight, restoring pre-handoff typing cost.
- Omit yourself and people blocked either way from the bare `@` participant list,
  honor Show avatars in Inbox rows, previews and their mention rows, and keep source
  highlights on their handles at fractional widths such as 90% and 110% zoom.
- Bound stalled reaction requests at 15 seconds so every chip copy unlocks and
  offers Reload, announce reaction failures through a status region that exists
  before them, and name reactors again once a timed suspension has elapsed.
- Fade conversation identity and gently reveal letters after a Messages row
  switch. Keep newest-letter positioning and native navigation; reloads, history
  restoration and both reduced-motion settings do not replay the transition.
- Move Boards, Tags and Connections from the directory's horizontal strip into
  an Explore group at the top of the shared rail and phone drawer. Remove that
  group's Notifications entry while retaining the bell and embedded deep links.
  Tags and Connections headings share creation for signed-in members; guest
  headings, feature gates, board privacy and composer selection remain intact.
  Extreme phone text enlargement wraps primary routes and Connections list
  choices, with drawer offsets following the header height (ADR 0046).
- Recover from failed or stalled Inbox previews with announced loading, a
  15-second deadline, retry and a canonical topic link, preserving the queue and
  existing reply text. Return directly to the retained editor after a failure,
  including topics removed from Unread, and keep pane toggles from cancelling
  previews or recovery controls. Align restored previews with failed history
  navigation without adding entries. Restore useful empty Unread states and rejected bulk
  selections. Validate action intent, apply canonical held-topic privacy to
  read/star actions, and make repeated star forms idempotent. Bound creation
  menus on short screens and keep switch markers visible in forced colors
  (ADR 0045).
- Add calm motion to shared control menus, Inbox view carets and the selection
  action bar. Reveals preserve menu placement and immediate keyboard access;
  both account and operating-system reduced-motion settings keep state feedback
  instant. Native forms and disclosure dismissal retain their existing timing.
  Keep delayed Help dismissal from pulling focus away from a newly opened menu.
- Give Inbox controls readable captions, consistent 44px targets, quiet menu
  borders and straight topic dividers. At narrow available widths, one view/sort
  disclosure keeps both current values beside creation. Put phone row actions
  below topic text, selection commands in Actions, and enhanced Help in a bounded
  nonmodal dialog while preserving native forms and disclosures (ADR 0044).
- Replace the four snooze durations with Til tomorrow and a Show in Inbox switch.
  Timed hiding retains 24 hours; turning the switch off hides until restoration.
  Snoozed recovers both states, bulk actions name their intent, and the shortcut
  and topic tools match. Migration 0083 adds explicit manual hiding; invalid
  choices preserve prior state and workflow rollback ignores hiding (ADR 0044).
- Move creation into one shared row beneath the member header: New topic and
  New message share a quiet create menu, with a named 44px plus on phones.
  Keep board-aware topic links, native navigation, Messages dialog draft
  recovery and docked room geometry (ADR 0043). Keep the dialog outside hidden
  reading-room panes, cancel recipient suggestions when focus leaves the field,
  and wrap long board breadcrumbs within the shared row.
- Put the Inbox heading, unread information, Show/topic count, Sort and actions
  on the same row as creation. Fill other simple member-page rows with their
  headings and applicable controls; keep content, profile and conversation
  identity in place. Compact captions retain 44px targets and named choices,
  with native menus and live counts preserved (ADR 0043, owner correction).
- Use document scrolling on topics with a bottom-sticky reply dock and
  theme-aware scrollbar ink. Keep native fragments and keyboard focus visible
  between the header and dock (ADR 0030, document-scrolling follow-up).
- Exclude nested controls inside closed disclosures from modal focus cycles.
  Keep pressed post actions in place until their click settles when leaving an
  empty expanded reply dock.
- Keep both header rows inside narrow desktop viewports with classic scrollbar
  gutters, and keep Large-text route labels and capped unread counts inside
  320px phone viewports. Spacing and inner padding yield before the 44px targets.
- Resolve numeric board slugs before legacy IDs in composer links. Explicit
  board IDs and validation-error replays keep their intended posting destination.
- Keep focus inside the open mobile board drawer, restore it on dismissal, and
  release covered content on resize. Desktop board rails stay below the header.
- Omit pane controls on error pages that have no panes. Tags and authorized
  topics mark Boards current; personal folder shortcuts share standard board
  active state, unread counts and visibility labels without widening access.
- Keep the current admin area visible in a native narrow-screen disclosure,
  with the same role and feature gates and no JavaScript requirement.
- Preserve admin controls and the brand mark when long community names shorten
  in the header, including at the 900px transition.
- Restore saved Messages details only after styles can identify a desktop
  column. WebKit overlays stay closed on arrival; explicit details links and
  resize behavior retain the desktop preference.
- Give subscription titles their full row before the delivery controls in
  narrow settings panels, and wrap long names. Align navigation documentation
  with the rendered chrome (ADR 0032, 2026-10-06 follow-up).
- Show the link cursor on the current Boards pill and the current rail board,
  which stay links to their surface. The design mirror takes the shared-chrome
  handoff; production keeps its route contract where that handoff differs
  (ADR 0032, shared-chrome handoff).
- Keep the member header above page content. On phones the directory bar and
  post toolbars no longer paint over the header or its account menu, so Log out
  receives its own taps (ADR 0032, header hardening).
- Shorten long community names with an ellipsis and scale wide operator logos
  inside the header, instead of pushing the account menu off-screen or starting
  a third phone row.
- Open the composer on the board being read from the header's New topic. Show
  the reading-pane toggle only from 1280px, where the pane is a column. Give
  both pane toggles fixed names, with their state in `aria-pressed`; ⌘B and ⌘J
  act only while their toggle is shown.
- Make the Inbox count the header's leading unread mark: the thread row's gold
  dot beside its numerals. Messages, the bell and the account menu share one
  quiet count chip with tabular figures. The bell's count sits beside the bell
  instead of covering it.
- Mark the current header surface with a rule that survives forced colours.
  Draw each pane toggle's band filled while its pane is shown and outlined
  while it is hidden.
- Give every phone header control a 44px target with 8px between targets, and
  the route labels the desktop's 13px. Tab and screen readers now move through
  the phone header row by row (ADR 0032 and ADR 0042, phone rows).
- Keep a guest's phone header to one row, since a lone Boards row only repeated
  the logo's link. Show the community's name at narrow widths instead of hiding
  it, and keep it whole at 1180px. Draw the header divider only beside a pane
  toggle.
- Add a close control inside the mobile board drawer. Without JavaScript, the
  phone board rail now scrolls away with the page instead of covering it.
  Touch screens above 860px get the same 44px header targets.
- Keep each control's own corner shape when it has keyboard focus, everywhere
  (pills and buttons used to square off). Every header control now shows the
  gold focus halo (ADR 0032, header polish).
- Show keyboard shortcut hints only when JavaScript can act on them, with the
  platform's own modifier: ⌘ on Apple devices, Ctrl elsewhere. Screen readers
  hear header counts as part of each link's name, for example "Inbox, 4 unread
  topics", with the correct singular.
- Mark the notification bell as the current page on Notifications. Group the
  account menu with dividers, and give Settings its own icon. Add a hover
  state to Log in. Correct the onboarding tour's first two steps for phones.

## [Unreleased] - A simpler forum inbox

- Put topics directly after a compact Inbox heading and labelled Show and Sort
  disclosures. Topic counts name their unit; introductory copy, appearance
  preferences, and the permanent keyboard legend leave the reading path.
- Keep page actions and Help in the inbox action menu. “Mark this page read”
  names its existing page-limited behavior. Filters, sorting, and page actions
  remain usable without JavaScript; density remains in Appearance settings.
- Give Boards, Inbox, and Messages a full second navigation row at the mobile
  drawer breakpoint, preserving complete labels and the shared shell offsets
  (ADR 0042).

## [Unreleased] - Uploaded avatars everywhere a member is drawn

- An uploaded avatar now replaces the member's monogram on every surface that
  draws the member, not only the profile header. That covers posts and the
  topic's council stack, topic rows (board, tag, and inbox), the inbox preview,
  the top bar and admin bar, composer identities, and the presence rail. It
  also covers Messages (list, letter head, letters, and details rail), the
  leaderboard, follower lists, blocks, and the admin member pages (USER §5.2).
- An anonymous post never shows its author's avatar: `mask_author()` clears the
  avatar with the rest of the identity (ADMIN §1.3). "Show avatars" hides
  uploaded avatars wherever it already hid monograms.
- The presence poll payload carries each member's `avatar_path`. A rail row
  rebuilt by `app.js` keeps its picture, and it now honours "Show avatars" with
  a bare dot, as the server-rendered row always did.
- Uploading or removing an avatar redraws the top bar in the same response
  instead of on the next page.

## [Unreleased] - Preserve layout across deployments

- Preserve fingerprinted CSS, scripts, editor chunks, and fonts from three
  deployed asset versions across local rebuilds. Advance that window only
  after a successful deployment is explicitly recorded, keeping pages received
  before deployment styled and their deferred editor dependencies available
  (ADR 0041).

## [Unreleased] - Profile components and Recent activity

- Profile tabs, order and connection switches, searches, pagers, actions, and
  cards adopt the shared Imladris classes. Current order and connection links
  now announce their selection to assistive technology.
- Overview combines recent topics and replies into six chronological entries,
  with GET filters and optional excerpt disclosures. Opening posts appear once
  as topics; public-content and anonymity guards remain enforced (ADR 0040).
- Applied the four supplied component CSS changes selectively and regenerated
  delivery assets, preserving held-back mirror differences and the full lists'
  existing 20-item pagination.
- Profile review corrections (ADR 0040). Recent activity titles wrap on phones
  and touch tablets instead of hiding behind a tooltip. Counts, pager numbers,
  and list timestamps use the mono face, and Topics and Posts show relative
  times with the exact instant kept. Follower-removal buttons name the member,
  and badge descriptions open as native disclosures.
- The cover explains a block to the member who made it, and offers guests a
  Log in link only for actions they could take, with a 44px touch target on
  phones. The moderator strip uses the shared info callout, and website links
  show the host without the scheme.
- Opening a badge no longer shifts the badge row. "Most active in" counts say
  "1 post" to a screen reader.

## [Unreleased] - Imladris board page

- Adopted the Imladris `board-page` template on `/c/{slug}` (ADR 0027). The
  identity band's eyebrow now names the board's **category** instead of the
  constant word "Board", and its facts become a labelled register — `Topics /
  24`, `Posts / 1,204`, `Access / Public` — ruled apart in the band's right
  column above the actions, rather than one interpunct-separated sentence in
  which a number could be read against the wrong noun.
- **Rebuilt the topic row on six columns**: gutter · monogram · copy · status ·
  activity · star. Status is now a pill in a **reserved column after the
  title** — stated once, and the column is emitted whether or not a topic has
  one, so the activity column never shifts between rows. The 3px status
  left-rule is dropped on this presentation; it existed only because status had
  nowhere else to live. Pinned and Locked leave the meta line and become bare
  marks on the title line, as siblings of the link so the title alone stays its
  accessible name.
- **Board rows now carry the viewer's own state — starred, assigned, snoozed.**
  All three were already rendered by `partials/thread_row.php` and had never
  been selected by the board query, so they were dead on every board page. A
  topic you starred now reads as starred on its own board, not only in your
  inbox.
- **Unread is something you can set, not only something that happens to you.**
  The row's gutter marker became a real control (`POST /t/{id}/read`) and the
  topics header gained `{N} unread` + `Mark all read` (`POST /c/{slug}/read`).
  Both are ordinary CSRF-bearing form POSTs that work with no JavaScript, and
  both go dark with the existing `engagement` flag. `markUnread()` is a new
  write rather than a reuse: `markRead()` is monotonic (`GREATEST`) and would
  have silently no-opped.
- The topics header became a **sticky column ruler** carrying the row's own
  track list, so its labels rule the columns beneath them. It sticks *below*
  the condensed masthead, never at the same offset.
- Added the full empty state (the eight-point mark, the headline, and a
  first-topic invitation gated on posting authority) and two-move pagination
  with `Showing N of M topics`. An unavailable move renders as a
  `<span aria-disabled>`, not a dead anchor, so it is neither focusable nor
  announced as a link. Every other caller keeps the numbered strip.
- Fixed `.chip-decision_made`, which was **invisible in twilight**: it painted
  the numbered `--green-800` — which never flips — on the dark brand wash. Now
  `--on-brand-subtle`; unchanged in the day register.
- Fixed the same class of bug in the four `.tier-*` pills, three of which broke
  in twilight for painting from numbered primitives that the dark register never
  remaps. Measured before: **Loremaster 1.23:1** — the pill effectively vanished;
  **Legend 3.55:1**, below AA, on a chip glaring at 14.27:1 against the page;
  **Veteran** legible but a pale-blue slab in the wrong register. `.tier-member`
  was already built from semantic tokens and is the model the other three now
  follow. All four measure 5.5–10.1 in parchment and 6.2–9.3 in twilight.
  Legend's day-register ink moves gold-700 → gold-800, which is why `--on-staff`
  exists. These classes have no consumer in the app today, so the fix is
  design-system CSS verified by computed-style measurement rather than a
  screenshot.
- Fixed FT-08: `can_follow_board` now consults `WriteGate::canWrite`, so a
  suspended member is no longer offered a Follow control whose POST the write
  gate refuses. State beats role.
- Added `relative_datetime()`. The activity column is read by comparing its
  rows, and `human_datetime()`'s ~24 unwrappable characters overflowed any
  column narrow enough to leave the title its measure — visibly, over the new
  status pill. The exact instant stays on the element's `datetime`/`title`.
- Kept, against the design and now recorded in ADR 0027 rather than only in a
  commit message: the band's three approved hex literals, the condensed sticky
  masthead, the mobile FAB, the "Latest activity" eyebrow, the visible follow
  note, and the composer-as-modal.

## [Unreleased] - Link previews completed and default-on

- Completed the `link_previews` carryover and graduated it to default-on
  (ADR 0025). The fetch/render pipeline already existed; the three things the
  2026-07-13 readiness audit said had to be **built** now exist: an operator
  console at `GET /admin/link-previews`, the DECISIONS §6 #5 per-board opt-in,
  and author removal of a card from one's own post.
- **Default-on means available, not fetching.** Three gates must all be open
  before a URL is requested, and a fresh or upgraded install opens only the
  flag: the per-board opt-in (`boards.link_previews_enabled`) defaults off and
  the SSRF host allowlist ships empty. The flip is a no-op until an operator
  makes both choices; `/admin/features` reports that dormancy live and clears
  the badge once they are done.
- Added the link-previews console: queue-health tiles, the host allowlist
  editor (rejects non-hostname entries rather than silently normalising them),
  the kill switch, a per-board opt-in roll-up, and a filterable recent-previews
  table with per-row refresh/purge. Every operator write is audited — the
  allowlist and kill switch against `setting`, board opt-in against `board`,
  and per-row actions against the **post** the row belongs to.
- Added author removal: a member (or a board moderator) can take a preview off
  a post with one no-JS POST. The new sticky `removed` status survives the
  queue upsert that deliberately revives `purged` rows on edit, and operator
  refresh refuses to override it — the console is not a way around a member's
  decision about their own post. Removed rows are returned only to viewers who
  could act on them.
- Source eligibility is re-checked in the worker against the *thread* as well as
  the post: `ThreadRepository::softDelete()` only sets `threads.is_deleted`, so
  posts under a deleted topic keep `is_deleted = 0` and the post flag alone
  would not have stopped their queued URLs being fetched.
- The per-board opt-in is re-checked in the worker, not just at queue time, so
  a backlog queued while a board was on cannot still reach the network after an
  operator switches it off. Those rows are *held* (`queued`, reported as
  `skipped`) rather than retired, so re-enabling the board drains the backlog by
  itself; only a permanently ineligible source is marked `blocked`.
- The flag is enforced inside the service, so `worker:previews` also stops
  fetching when an operator rolls `link_previews` back — the cron worker builds
  the service directly and was not covered by the route gates.
- Migration `0081_link_preview_enablement` adds `boards.link_previews_enabled`
  and the `removed` status plus `removed_by`/`removed_at` (SCHEMA.md v1.42).
  Extracted `LinkPreviewRepository` from the service's inline SQL.
- Default-dark flags drop from seven to six. The `link_previews` row also
  emptied and retired the "Missing admin operations" readiness category on
  `/admin/features`, the way `group_dms` retired "Ready for acceptance".
- Added `docs/runbooks/link_previews.md` (enable, allowlist, kill switch,
  incident response, data-preserving rollback) and reconciled ADMIN.md,
  COMPOSER.md, SCHEMA.md, CLAUDE.md/AGENTS.md, PHASE_5_STATUS.md and the
  deploy-dark inventory.
- Evidence: `AppLinkPreviewTest` (16 tests),
  `AppFeatureFlagTest::test_link_previews_defaults_on_and_is_operator_reversible`,
  `AppPhase4CarryoverFoundationTest`, `AppAdminFeaturesTest`, and
  `tests/browser/link-previews.spec.ts` desktop + mobile (**8 passed**),
  including the author remove/restore journey with JavaScript disabled and
  `.admin-pane` / `.link-preview-cards` axe passes.

## [Unreleased] - Thread Intelligence default-on graduation

- Graduated the public-only, evidence-bound Living Brief pipeline by changing
  only `community_memory` and `automated_context` to default-on: durable
  leased jobs/attempt metadata, locally validated and moderated publication,
  source/visibility rechecks, curator lineage, redacted admin operations, UTC
  cost budgets, board-visibility sweeps, and bounded evidence retention.
- Recorded the Task 12 live evaluation's selected production contract as
  reasoning effort `low` with a `16000` output-token ceiling: 46/46 runs
  completed, 149/149 material claims supported, and zero incomplete responses,
  private-sentinel transmissions, or fabricated decisions.
- Added `docs/runbooks/thread_intelligence.md` with all environment defaults,
  minutely worker/heartbeat operations, status/retry/reconcile/prune/live-eval
  commands, canonical global pause/resume writes, merge-preserving independent
  rollback pins, failure/budget/source recovery, retention, board-sweep resume,
  processor boundaries, and data-preserving rollback order.
- Reconciled member, curator, operator, design, Phase 4 history/ledger, Imladris,
  and ADR documentation for the 2026-07-12 default-on posture. Explicit
  `features.community_memory=false` and `features.automated_context=false`
  remain independent data-preserving rollback pins.
- Completed the pre-flip graduation evidence index: all twelve gates run and
  recorded on 2026-07-12 (live eval + rubric, browser/no-JS/axe, adversarial
  security, worker concurrency, clean-install/upgrade and the dedicated `0077`
  rehearsal, backup/restore, runtime rollback, runbook). Browser fixtures moved
  to the dedicated public `ti-briefs` board so the gate-a `/c/general` journeys
  stay stable. Task 14 converted the dark assumptions to rollback tests and
  established the 57-declared / 49-on / 8-dark posture.
- Completed the post-flip release gate: upgrade **17/17**, backup/restore **116
  tables / 744 rows**, browser **83 passed / 1 intentionally skipped**, a11y
  **28 + 4 passed**, and identical fresh/reused PHPUnit runs at **2177 tests /
  12564 assertions / 1 skipped**.

## [Unreleased] - Phase 5 Gate A defaults on

Accepted Phase 5 Gate A and B2 support flags now default on:
`package_registry`, `package_themes`, `capabilities`, `passkeys`,
`provider_registry`, `invitations`, `service_secrets`, `api_tokens`, `webhooks`,
and `first_party_hooks`. The new defaults apply to any install without an
explicit `features.<flag>` override — fresh and upgraded alike. Each remains
reversible through the `features` setting; Gate B and unfinished Phase 3/4
carryovers stay default-off.

**Upgrade notes** (details in ADR 0018):

- Upgrading operators get these ten surfaces live on upgrade; to keep any dark,
  set `features.<flag>=false` using the merge-preserving recipe in
  `docs/runbooks/operations.md` §2 (a fresh full-object write clobbers other
  overrides).
- A lingering `CAPABILITIES_MODE=enforce` env value — inert while the flag
  defaulted dark — becomes live resolver enforcement; unset it or roll
  `capabilities` back until the shadow soak has run.
- Passkeys need a canonical HTTPS `APP_URL` in production; the login affordance
  hides itself where the ceremony policy is unsatisfiable, but correct a stale
  `http://` `APP_URL` (or roll `passkeys` back) before advertising passkeys.

## [Unreleased] — Phase 5 P5-16 Gate A closeout evidence

P5-16 closeout evidence is collected and indexed at `docs/evidence/phase5/gate-a-closeout.md`; ADR 0017 records product-owner acceptance for Gate A on 2026-07-09, and Gate B workstreams remain reserved.

- Browser/a11y/no-JS evidence: `npm run evidence` -> 71 passed / 1 skipped; `npm run evidence:passkeys` -> 6 passed; `npm run evidence:integrations` -> 16 passed; `npm run evidence:packages` -> 2 passed; `npm run a11y` -> 26 passed / 2 skipped.
- Runbook and migration rehearsal evidence: clean install, full rollback/reapply, and `verify:upgrade --force` passed through `0076_phase5_invitation_audit`; backup/restore rehearsal passed with 114 tables / 310 rows restored and verified; resolver parity was 1551/1551 with 0 mismatches.
- Regression and route evidence: full PHPUnit passed at 1831 tests / 9396 assertions across fresh schema and two reused-schema runs; focused route-permission matrix passed at 240 tests / 2139 assertions; all-flags-off and package-execution-disabled pins passed.
- Defect sweep evidence: no open critical/high Gate A defects remain; security-focused regression passed at 330 tests / 2150 assertions.

## Documentation consolidation (2026-09-25)

Reconciled the spec chain with the shipped code and retired the root phase records, with **no code-behavior change**.

- **Phase plans and the Phase 5 status ledger archived.** `PHASE_1_PLAN.md` … `PHASE_7_PLAN.md` and `PHASE_5_STATUS.md` moved from the root to `docs/history/`, their text unchanged apart from an archive banner and re-relativized links. There is no longer a single status ledger: availability is `FeatureFlags::DEFAULTS` plus the runbooks, open carryovers are ADRs, what shipped is this changelog, and proof lives in `docs/evidence/`. `AGENTS.md`, `README.md`, `PRODUCT.md`, `DECISIONS.md`, `PRODUCT_DESIGN.md`, `SCHEMA.md`, the four surface specs, the evidence/phase5/superpowers indexes and two runbooks now say so. Every link to a moved file resolves except inside `docs/superpowers/`, whose archived entries are deliberately not repointed. Bare citations such as "PHASE_3_PLAN §8.5" in code, ADRs, evidence and older entries here still resolve by name.
- **`SCHEMA.md` v1.45** — checked against a database migrated through `0082`: the `users.status` six-state ENUM (`0059`), the `oauth_identities` provider shape (`0052`), `email_deliveries.payload` (`0061`), `posts.deleted_at` (`0047`) and three missing indexes are folded in. `submission_idempotency` joins the table index, `plugins` is marked never built, and `appeals`/`custom_profile_fields` are recorded as graduated default-on.
- **`PRODUCT_DESIGN.md` v0.20** — sessions have a fixed 30-day lifetime and no idle timeout; unread compares `(created_at, id)` tuples; the global moderator role grants no board powers and ban/suspend is Admin-only; email verification does not gate posting; search, notification polling and DM routes match the router; P3 is defined.
- **`ADMIN.md` v0.18** — suspend and ban are Admin/site-only, with board scope, mute and ban types as ADR 0021 #4 carryovers. Private boards are member-gated, board delete is hard-delete-with-forced-move (ADR 0021 #10), and the API is read-only. The staff alert matrix, staff inbox and template editing are ADR 0021 #1–#2 carryovers, and domain send-blocking is opt-in (ADR 0008).
- **`USER.md` v0.14**, **`COMPOSER.md` v0.13**, **`COMMUNITY.md` v0.6** — username/email change and the notification preview/test-send/re-enable are marked unshipped (ADRs 0035/0014). The composer contract now matches `/messages` DM endpoints, `rb-draft:{username}:{form action}` draft keys and the `new_thread` mount context, and cites SCHEMA.md for `attachments` (the `COMPOSER.md v0.8` label pinned by the Imladris baseline is a separate contract label and is unchanged). `reputation_events` is documented as the canonical ledger. Shipped P2 items — folders, group DMs, badge rules, windowed leaderboards — are noted where they were still listed as future.
- **`DESIGN.md` + `.impeccable/design.json`** — the breakpoint rule is restated against the real stylesheet: nineteen distinct max-widths, with 860/900/760 carrying 39 of 64 width queries. The lexicon rule now says where the lexicon has shipped and points to the open ADR 0024 decision; `PRODUCT.md` carries the same note. `PRODUCT.md` also stops describing the project as already open source, since the license remains an open decision.

## Documentation consolidation (2026-09-23)

Deduplicated and de-staled the documentation tree with **no code-behavior change**.

- **`AGENTS.md` is the single canonical agent guidance.** It absorbed the fresher corrections that had drifted into `CLAUDE.md` only (test-schema fingerprint reuse + `RB_TEST_FRESH=1`; the `php bin/console` inventory in place of the drifting worker list; the `DEFAULTS`/runbook pointer in place of the flag-graduation chronicle; the `DESIGN.md` vs `PRODUCT_DESIGN.md` vs `PRODUCT.md` distinction; the member-chrome `revert-layer` note, ADR 0032) and kept the kernel pipeline, DI, routing, migration, and testing detail. `CLAUDE.md` is now a pointer importing `AGENTS.md` (the `database/` and `tests/` scoped addenda are intact and now cite `AGENTS.md`); `.github/copilot-instructions.md` points there too, replacing a digest whose `EMULATE_PREPARES=false` claim was wrong for this codebase (emulated prepares are the default).
- **`README.md` status banners collapsed to pointers.** The Phase 5 Gate A and Thread Intelligence evidence figures duplicated `docs/evidence/phase5/gate-a-closeout.md`, ADRs 0017–0019, and the runbook, and had drifted behind `PHASE_5_STATUS.md`. The quick-start section no longer claims "the 10 Phase-1 migrations".
- **Root `design-qa.md` relocated** to `docs/evidence/imladris-forum-surfaces-production/design-qa.md` — the completed QA sign-off record now sits beside the captures it certifies (links made directory-relative); nothing referenced it at the root.
- **`docs/superpowers/README.md` index completed** — 21 missing entries (2026-07-19 → 2026-09-23, the two design-only specs, and the `imladris-admin-account-stage1/` working suite) added, and the 2026-07-09 consolidation note now records that post-07-09 entries pair a plan with a sibling spec in `specs/`.
- **`docs/tech-debt/2026-07-frontend.md` re-checked** in a dated addendum: items 1 and 5 resolved; 2 largely addressed (CI evidence set widened); 3 partially (the JS counter single-sources the textarea's own `maxlength`; template literals remain); 4 resolved at the code level (lazy WYSIWYG load); 6–12 not re-verified, open as recorded.
- **Mirror tidy:** `docs/design-system/imladris/_scratch/production-inventory-notes.md` — a Stage-1 execution plan the mirror changelog already records as "fully carried out" — moved into `_archive/` (noted in `LOCAL_RECONCILIATION.md`). Retired kits, `RUNTIME_CONTRACT.md`/`PRODUCTION_PARITY.md`, `_archive/` handoffs, and `uploads/` are deliberately retained per the sync-drift doctrine in `LOCAL_RECONCILIATION.md` (`uploads/` is pinned by `ImladrisRuntimeAssetTest`).
- **Operational docs consolidated:** the 2026-09-20 lifecycle restriction diagnostics, precedence, and race rehearsal now live with the `account_lifecycle` runbook; its separate restrictions file was removed. The general operations runbook points to that runbook and to the current notification/email runbook instead of repeating older purge, retry, and delivery instructions. Its obsolete Phase 2 new-install rollout steps were removed (the historical order remains in `PHASE_2_PLAN.md` §12), and Fly first-run setup now points to the actual default-on inventory and current runbooks. The upgrade rehearsal is correctly documented as a destructive synthetic-fixture check, not a test against a production-data copy. Dated Phase 5 and Phase 6 records are explicitly labelled as snapshots so their historical flag states and readiness claims do not read as current instructions.
- **Canonical status and decision records reduced to one owner.** `PRODUCT_DESIGN.md`, `ADMIN.md`, `USER.md`, `COMMUNITY.md`, `COMPOSER.md`, and `SCHEMA.md` now distinguish their behavioral contract from original phase snapshots, point live delivery state to the phase/ADR/runbook records, and no longer repeat resolved question tables. Composer drafts name the shipped, reversible `server_drafts` contract. New `docs/evidence/README.md` and `docs/phase5/README.md` explain how to read dated proof and Gate A artifacts without treating them as live status.
- **Removed four superseded working trackers.** The stale Forum Index checklist and the three sequential Imladris admin/account handoffs had no remaining inbound references; their accepted decisions, implementation plan, history, and evidence remain in the ADR, Stage 1 ledger, remediation history, and dated evidence packages. Phase 5 threat-model records now show the Gate A acceptance rather than pending review.

## Documentation consolidation (2026-07-09)

Consolidated the documentation tree with **no code-behavior change** (comment-only source edits). A full grep sweep repointed every **path- and link-form** citation on the live/authoritative surface (spec chain, ADRs, evidence, tests, code) to the new locations:

- **Phase 1–4 history merged** — `docs/PHASE_1_COMPLETION.md`, `docs/PHASE_2_STATUS.md`, `docs/PHASE_3_STATUS.md`, and `PHASE_4_STATUS.md` folded into a single `docs/history/PHASE_1-4_HISTORY.md` (anchored `#phase-1-completion` … `#phase-4-status`); every citation across the spec chain, ADRs, evidence, tests, and code repointed to the anchors.
- **Phase 1 migration manifest relocated** standalone to `docs/history/PHASE_1_MIGRATIONS.md` — kept intact, as it remains SCHEMA's authoritative Phase‑1 column-cut reference with its `§1–§7` numbering. Path/link-form references were repointed; **bare in-prose mentions** of `PHASE_1_MIGRATIONS` (in the phase plans, `PRODUCT_DESIGN.md`, and two code comments) were left as-is — the filename is unchanged, so they still resolve by name.
- **Design archive consolidated** — `docs/superpowers/specs/` removed, each spec folded into its paired implementation plan (now an *Archived design record*); the five WYSIWYG docs merged into one; added a `docs/superpowers/README.md` index. 38 → 27 files.
- **Relocated** `docs/PHASE_2_RUNBOOK.md` → `docs/runbooks/operations.md` (live ops runbook) and `admin_ui_review.md` → `docs/history/admin-ux-review-2026-07.md`.
- **Removed** the unreferenced `docs/design-system/imladris/_scratch/` (a byte-for-byte duplicate of `PRODUCT_DESIGN.md` plus scratch PNGs).
- Net: root `.md` 21 → 18. The `docs/superpowers/` archive and frozen backup-restore logs intentionally retain their historical internal references.

## [Unreleased] — Phase 4 engineering closeout

Suite green at **456 tests / 1635 assertions** after the Gate A blocker/high-gap fix pass and closeout hardening. Phase 4 is closed in-repo with explicit deferrals; see `docs/history/PHASE_1-4_HISTORY.md#phase-4-status`, `docs/evidence/phase4-gate-a.md`, and `docs/adr/0003-phase-4-closeout-deferrals.md`.

### Fixed

- Windowed/board leaderboards no longer crash on `user_preferences.namespace`.
- Advanced Markdown sanitizer tests now assert the intended safe table rendering.
- Group-DM reports include the reported message context in the admin report queue and notify admins.
- Group-DM adds reject inactive accounts; personal mute no longer appears in shared group history; unread counts respect join boundaries.
- Board `tags_enabled` and `wiki_enabled` are server-enforced; permitted members can apply approved tags.
- Profile owners can remove followers.
- Topic authors cannot reopen or downgrade staff-set `decision_made` / `archived` statuses.
- DM reporting is route-rate-limited separately from sending.
- Hidden tags are excluded from public tag pages, thread tag display, tag application, and tag-follow feed matching; admin tag routes are gated by the `tags` flag.
- Tag merge moves thread associations and tag follows, records the old slug as an alias, and disables the source tag.
- Topic summaries can be retired/restored and show source-post links through the read gate; wiki posts can revert to an attributed revision.
- Summary source lists mask the author of anonymously-posted sources ("Anonymous"), preserving the masked-anonymous invariant on the public memory panel.
- The wiki-revert control is shown to the full curator set (admins and board moderators, including owner-admins) alongside the other wiki tools, instead of only to non-owner admins.
- Post delete/restore paths reverse/reapply reputation ledger events; `repair:reputation`, `repair:reputation-ledger`, and `reputation:reconcile` rebuild the ledger from canonical state.
- Reputation ledger apply/reverse avoids `FOR UPDATE` gap-lock hot paths.
- Phase 4 Gate A flags deploy dark by default.

### Schema / Docs

- Reconciled migration `0048_phase4_gate_a.php` into `SCHEMA.md` v1.14.
- Added the Phase 4 closeout carryover ledger in `docs/adr/0003-phase-4-closeout-deferrals.md`.
- Updated `docs/history/PHASE_1-4_HISTORY.md#phase-4-status`, `docs/evidence/phase4-gate-a.md`, and `README.md` for closeout.

## [Unreleased] — Phase 3 Gate A (polish, trust & scale)

Implements the Phase 3 Gate A core slice on top of Phase 2. Suite green at **405 tests / 1390 assertions**. See `docs/history/PHASE_1-4_HISTORY.md#phase-3-status` for the full evidence index, the acceptance-bar audit (§11), and carryover ledger. All migrations additive; every subsystem is behind an independent feature flag.

### Gate A gap closure (post-audit)

- **Reading preferences are now server-enforced** (P3-01) — `show_avatars`,
  `show_signatures`, `show_reactions`, and `thread_sort` previously persisted but
  were never read by any render path. Avatars now hide in the post stream and the
  board listing; author signatures render under posts (never for an anonymous
  post — the masked byline must not be deanonymised); the reaction bar hides; and
  the board list honours last-activity / newest / reply-count ordering (validated
  enum → whitelisted `ORDER BY`, never raw SQL). New coverage:
  `tests/Integration/Core/AppReadingPreferencesTest.php` (5 tests).
- **Preferences can be exported** (P3-01) — `GET /settings/preferences/export`
  returns the user's appearance/reading/composing preferences as a
  self-describing JSON download (grouped by section, schema-versioned; non-schema
  blob keys excluded). Owner-scoped and read-only.
- **Preference schema upgrade path + corrupt-blob recovery** (P3-01) —
  `PreferenceSchema::upgrade()` brings a stored blob to the current schema
  version (version-stepped transform hook for future renames, drops values that
  no longer validate, preserves other subsystems' keys, never downgrades a blob
  written by a newer deploy), wired into `resolve()`. A corrupt/non-object stored
  JSON value already recovered to defaults via the repository guard; both are now
  covered by tests.
- **Composing preferences now drive the composer** (P3-01) — `enter_to_send`,
  `show_preview`, and `smart_lists` were persisted but never applied. The layout
  stamps them on `<body>` for signed-in users and `composer.js` reads them:
  Enter-to-send submits on Enter (Shift+Enter newlines); the live preview pane is
  built only when enabled; smart lists continue/renumber a Markdown list on Enter
  and exit it on an empty item. All progressive enhancement — the textarea still
  posts with no JS. Server exposure is tested (`AppUserPreferencesTest`); the
  runtime JS behaviour is pending the cross-cutting browser/Playwright evidence.
  **This closes the last functional P3-01 gap.**
- **Operator trust & safety controls** (P3-05) — the admin console gained a
  "Trust & safety" panel that actually drives enforcement:
  - **Registration mode** (open / closed). `registration_mode` was a dead
    setting written once at install and never read; `AuthController` now enforces
    it — a closed site shows a notice and rejects sign-ups (403). (An approval
    queue would need a `users.status='pending'` migration and is left as a
    follow-up.)
  - **Anti-abuse posture** — the enforced mode (observe / flag / hold / block,
    read by `AntiAbuseService`) and the admin-managed **blocked-word list** are
    now editable in the UI instead of by raw setting edits; words are de-duped,
    trimmed, and length-capped.
  - **Board "Require approval"** — `boards.require_approval` (mig 0046) was
    enforced in `PostingService` but had no UI; the board editor now has the
    toggle, so a board's new threads/replies are held for moderator release.
  All changes are audited. Tests: `AppAdminModerationTest` (persistence,
  end-to-end hold, registration open/closed, invalid-mode fallback, non-admin
  rejection).
- **Spam-scoring provider seam** (P3-05) — a pluggable `App\Service\Spam\SpamScorer`
  contract with a no-op `NullSpamScorer` default. `AntiAbuseService` consults the
  bound scorer as one reviewable rule among the word/link/duplicate/flood checks:
  its `[0,1]` score maps to a severity (≥ flag / ≥ hold thresholds, configurable;
  capped at hold — automated scoring never auto-blocks), clamped to the operator
  mode like every other rule, and audited. Calls are fail-safe (a throwing
  provider abstains, never blocking posting). The default abstains, so Gate A
  behaviour is unchanged; a first-party/external scorer (Gate B / P3-13) is
  enabled by rebinding the interface in the container — no engine changes. Tests:
  `AppSpamSeamTest`. Still open for P3-05: routing auth/DM/password-reset through
  the central proxy-aware limiter, and the optional first-post hold.

### Hardening (post adversarial review)

- **Held content no longer leaks** into FULLTEXT search, the Following feed, the
  daily digest, or a direct thread URL — every read surface now filters
  `is_pending = 0` (matching the listing/sitemap/profile gates).
- **Idempotent submit is concurrency-safe** — the idempotency key is claimed
  inside the transaction before side effects, so a true double-submit rolls back
  and replays instead of leaving a duplicate (`DuplicateSubmissionException`).
- **Attachment retention** — media of a soft-deleted post is reclaimed only after
  a configurable grace window (`uploads.deleted_grace_days`, default 30; new
  `posts.deleted_at`), so a restored/appealed post keeps its images.
- Re-encoded upload output is re-checked against the size cap; the onboarding
  `next` redirect is constrained to same-origin paths.

### Hardening (second review pass)

- **Held content no longer leaks into the Inbox** — `inbox`/`countInbox`/
  `unreadCount`/`unreadFlags` now filter `is_pending = 0`, so a held thread's
  title/author/existence and the unread badge stay hidden until approval.
- **Editing a post to add an image no longer destroys it** — `editOwnPost` now
  finalizes newly referenced `/media/{id}` uploads in its transaction, so the
  attachment is bound (not left `temp` and swept by the orphan cleaner).
- **Access-restricted media is never publicly cached** — the `/media/{id}`
  `Cache-Control` is derived from the live authorization (held-post or
  private-board media → `private, no-store`), not the stored columns.
- **Held posts never become cached "last activity"** — `recomputeLastPost`
  (thread + board) and every `RepairService` counter exclude `is_pending = 1`,
  matching the runtime that defers counters until approval.
- New-user anti-abuse throttle treats an account as established only once it
  clears **both** the post-count and account-age thresholds (per config).
- Feature-flag gating completed for SEO (`/sitemap.xml`, `/robots.txt`),
  branding (`/admin/branding`, `/brand.css`), and the onboarding tour; the
  sitemap also excludes archived public boards' threads.
- Smaller fixes: idempotency replay tolerates lock-wait/deadlock and is
  result-type-scoped; per-post image cap enforced; CIDR prefix bounds-checked;
  composer upload placeholders are unique per file.

### Added

- **Preferences & settings IA (P3-01)** — versioned, validated preference schema
  (`PreferenceSchema`) with separate Appearance / Reading / Composing forms, a
  reset, and theme/density/font-size/reduced-motion stamped on `<html>` (no flash,
  no-JS themed). Dark theme + brand colors via CSS variables.
- **Shared composer (P3-02)** — one server render+sanitize pipeline for new
  thread / reply / DM / edit; live preview endpoint `/composer/preview`; `||spoiler||`
  Markdown extension; same-origin `/media/{id}` images allowed in the sanitizer;
  `composer.js` progressive enhancement (toolbar, counter, preview, paste/drop
  upload, local draft autosave). ADR `docs/adr/0001-composer-engine.md`.
- **Submission idempotency (P3-03)** — `submission_idempotency` table; double-click /
  retry / resend creates one logical thread/reply/DM.
- **Image uploads (P3-04)** — `attachments` lifecycle table; content-sniffed +
  GD-re-encoded uploads (strips metadata/polyglots), dimension/size/decompression
  guards; authorization-gated `/media/{id}` delivery (private boards + DMs);
  finalize-on-publish; `worker:attachments` orphan sweep.
- **Anti-abuse + holds (P3-05)** — central `RateLimitService` (named policies,
  trusted-proxy-aware client IP); `AntiAbuseService` word/link/duplicate/flood rules
  with observe→flag→hold→block modes; board approval holds; `/mod/approvals` queue;
  immutable system-actor audit; `worker:purge-ips` 90-day IP-retention purge.
- **Branding (P3-07)** — `/admin/branding` for name/logo/favicon/colors + signed-out
  default theme; dynamic `/brand.css` (CSP-safe); placeholder retirement; reset + audit.
- **SEO (P3-10)** — `/sitemap.xml` (public-only, excludes private/hidden/deleted/held),
  `/robots.txt`, canonical/OpenGraph/description meta, noindex on private surfaces.
- **Onboarding tour (P3-11)** — `users.onboarded_at`; `/onboarding/complete`·`/replay`;
  skippable/replayable `tour.js` (missing-target tolerant, no-JS safe).

### Schema

- Migrations `0042`–`0047`: `users.avatar_path`/`onboarded_at`; `attachments`;
  `submission_idempotency`; `threads.is_pending`/`posts.is_pending`;
  `boards.require_approval`; `posts.deleted_at`. Reconciled in `SCHEMA.md`.

## [Unreleased] — Phase 2 review follow-ups

Post-merge fixes from the PR #2 review (no schema changes; suite green at 221 tests / 726 assertions).

### Fixed

- **Engagement on private boards (ENG-1)** — `BoardPolicy::canRead/isListed/canPost`
  now require an explicit `$isMember`, and the engagement, star, subscription,
  notification deep-link, home index and post-target gates resolve board
  membership before calling them. A private-board member can now react/star/
  subscribe (previously every such action 404'd); non-members are still blocked.
- **OAuth email squatting (OAUTH-1)** — a new account from an **unverified**
  provider email no longer occupies the globally-unique `users.email`; the
  address is parked on a synthetic placeholder and preserved on the
  `oauth_identities` row, so an attacker can't deny a victim registration.
- **Outbox double-send (EMAIL-1)** — the instant email worker takes a
  connection-scoped advisory lock (`rb_email_outbox`) so concurrent/overlapping
  runs can't send the same queued row twice.
- **Sessions survive a password change (SESS-1)** — changing or first-setting a
  password now revokes all other sessions, keeping only the current one.
- **DM read state (DM-1)** — a conversation opens on its newest page and is
  marked read up to the latest message, so the unread badge clears for
  conversations longer than one page.
- **Destructive `verify:upgrade` (CONSOLE-1)** — the rehearsal command refuses
  when `APP_ENV=production` and otherwise requires an interactive `yes` (or
  `--force`) before dropping tables, instead of wiping the configured database
  on sight.

## [Unreleased] — Phase 2 (M5): community identity & account completion

Milestone 5 of the Phase 2 release train. Builds on M0–M4 (engagement,
notifications/email, mentions, search, DMs, scoped moderation). Additive
migrations only; with the M6 hardening below the full suite is green at 215 tests / 694 assertions.

### Added

- **Community identity (P2-09)** — user→user **follows** with a new-follower
  notification (block-aware), a paginated, query-time **Following feed** (`/feed`)
  gated to accessible content, the fixed **badge** catalogue (migration `0040`,
  seeded idempotently) with automatic milestone awards + admin manual grants,
  accepted/**"solved" answers** (OP or board moderator; +5 reputation to the
  answerer with self-answer exclusion, the Problem Solver badge, an in-app + email
  notification, and an audit row — all transactional), an all-time
  **Top Contributors** leaderboard (`/leaderboard`, opt-out + banned excluded),
  and cosmetic **titles** derived from reputation with an admin override. The
  public profile gains follower/following counts, a badge row, title, presence
  pill, activity, and Follow / Message / Block actions; renamed handles 301-redirect.
- **Member controls (P2-10)** — `/settings/privacy` (profile visibility, DM policy,
  presence, leaderboard opt-out, email discoverability), `/settings/preferences`
  (server-enforced pagination + reading/appearance prefs in a JSON blob),
  `/settings/notifications` (timezone-aware digest hour + subscription management),
  `/settings/blocks`, `/settings/boards` (favorite / mute, muted boards leave the
  sidebar), and **active sessions/devices** (`/settings/sessions`: list, revoke one,
  log out everywhere else). Extended profile fields — website and pronouns (shown
  on the profile) plus a stored signature (rendering under posts is a follow-up).
- **OAuth (P2-10)** — a pluggable provider abstraction (Google/GitHub/Apple) with
  `state` + **PKCE** + nonce, strict callback verification via a signed state
  cookie, and the security-critical account-resolution tree: returning login,
  new signup with **avatar import**, **verified-email collision that never
  auto-merges**, banned-account refusal, explicit linking, and
  **last-login-method protection** on unlink. OAuth-only accounts can set a
  password. Tokens are never persisted.
- **Presence (P2-11)** — a throttled `last_seen_at` heartbeat and a short-poll
  roster endpoint (`/presence`) that never exposes a hidden user, a stale user,
  the viewer, or a blocked member; a sidebar "who's online" widget.
- **CLI** — `community:backfill-badges` (idempotent auto-award incl. Anniversary,
  cron-safe) and `repair:reputation` now layers the solved-answer bonus onto the
  reaction base.
- **UI/accessibility** — community/settings/presence component styles, `:focus-visible`
  outlines, ≥44px mobile tap targets, and a `prefers-reduced-motion` guard.

### Hardening & closeout (M6 / P2-12)

- **Upgrade rehearsal** — `bin/console verify:upgrade` (`App\Support\UpgradeRehearsal`)
  builds the Phase 1 schema, seeds data, applies the Phase 2 migrations, and
  asserts no data loss: 17/17 checks (row counts + sample values preserved, 23 new
  tables + 11 new columns present, every Phase 1 column retained (full 90-column
  before/after diff), 11 badges seeded).
- **Feature-flag rollback** — `AppFeatureFlagTest`: each Phase 2 flag disables its
  routes (404) with the core forum still serving, no data change.
- **Queue backlog** — bounded oldest-first drain that resumes without loss
  (`NotificationEmailWorkerTest`).
- **Index review** — migration `0041` adds `idx_users_reputation`; the leaderboard
  goes from a full scan + filesort (`type=ALL`) to a **filesort-free** index range
  scan — the `reputation DESC, id DESC` order is served directly by the index
  (InnoDB appends the PK), verified by EXPLAIN (`Using where`, no `Using filesort`).
- **Docs** — `docs/history/PHASE_1-4_HISTORY.md#phase-2-status` evidence index + Gate A/B checklist;
  `docs/runbooks/operations.md` operations (pause email, flags, drain/replay queue,
  repair counters, rebuild search, restore).

### Tests

- New integration suites: follows/feed, badges + solved answers, leaderboard,
  community profile, member preferences, session management, OAuth resolution,
  presence, and feature-flag rollback (+58 tests over the Phase 1 baseline →
  215 total / 694 assertions).

## [0.1.0] — 2026-06-26 — Phase 1: MVP backend

First implemented release. Ships a secure, server-rendered forum core that works
fully without JavaScript. See `PHASE_1_PLAN.md` for the delivery baseline and
`docs/history/PHASE_1-4_HISTORY.md#phase-1-completion` for the acceptance-evidence index.

### Added

- **Foundation** — vanilla-PHP front controller (`public/index.php`), micro-router,
  PSR-4 service container, PDO database layer (prepared statements only),
  environment/config loader, plain-PHP template engine, and a `/healthz` endpoint
  that reports database status.
- **Migrations** — the 10 Phase-1 tables (`users`, `categories`, `settings`,
  `boards`, `sessions`, `verifications`, `board_slug_history`, `threads`, `posts`,
  `moderation_log`) as the lean cut from `docs/history/PHASE_1_MIGRATIONS.md`, runnable via
  `bin/console` (`migrate`, `migrate:fresh`, `migrate:rollback`, `migrate:status`).
- **Read path & shell** — three-pane "Community Inbox" layout, category/board
  index, paginated board thread lists and thread views, monogram avatars, public
  profiles (`/u/{username}`), guest read access with a join bar.
- **Authentication & request security** — registration, login, logout, Argon2id
  password hashing, DB-backed sessions (opaque cookie token, SHA-256 at rest),
  per-session/guest CSRF protection enforced on every state change, baseline
  login/registration rate limiting + posting throttle (file/array store behind a
  limiter interface), and security headers (CSP, `X-Content-Type-Options`,
  `Referrer-Policy`, `X-Frame-Options`, optional HSTS).
- **Posting** — create thread, reply, edit own post, soft-delete own post, with
  transactional denormalized counters and PRG redirects. Canonical Markdown is
  stored in `posts.body` and rendered to sanitised HTML (`posts.body_html`) via
  `league/commonmark` + a DOM allowlist sanitizer (no raw HTML/scripts, no images
  or tables, headings clamped to `##`/`###`, links forced to `rel="nofollow ugc
  noopener noreferrer"`).
- **Account & profile** — edit display name, bio, and location; change password
  (current password required); public profile with post count and reputation.
- **First-run setup** — `/setup` wizard creates the first admin, community name,
  and starter categories/boards, then signs the admin in; it locks once an admin
  exists.
- **Minimal admin console** — `/admin` site naming, category/board create/edit and
  delete-when-empty, board slug-change 301 redirects via `board_slug_history`, and
  a baseline audit feed.
- **Moderation & write gates** — inline pin/unpin, lock/unlock, and soft-delete
  any post, each written to `moderation_log`; locked threads reject replies; a
  centralized account-state write gate blocks suspended/banned accounts on every
  write path, including via stale sessions.
- **Tests** — PHPUnit unit + integration suites (79 tests, 274 assertions) driving
  the real kernel in-process, plus an HTTP smoke matrix.

### Hardened (post adversarial review)

- Public profiles list only public-board activity (no hidden/private leak).
- `/healthz` reports `503` when the database is unreachable (dispatched ahead of
  the DB-querying setup gate).
- Post soft-delete is idempotent under concurrent/duplicate deletes (counters no
  longer double-decrement); board last-activity is recomputed on delete.
- `next`-param redirect and link sanitizer reject protocol-relative URLs in every
  slash/backslash form; login timing is equalized against account enumeration;
  `HEAD` requests are served by the matching `GET` route.

### Deferred (per `PHASE_1_PLAN.md` / `DECISIONS.md`)

Reactions, stars, subscriptions, unread tracking, notifications/email, search,
DMs, reports queue, per-board moderators, OAuth, the rich composer/uploads, the
in-app warn/suspend/ban tooling and `bans` table, IP capture, and the configurable
anti-spam limiter — all land in later phases.
