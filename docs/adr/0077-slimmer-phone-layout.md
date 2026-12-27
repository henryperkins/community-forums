# ADR 0077 · A slimmer phone layout

Proposed on December 22, 2026; accepted when it merges. On December 21, 2026 the owner wrote: "The forums design and layout seem crowded and awkward, and a bit too large on mobile." Three directions were drawn over the real pages: one slim header, the four sections along the bottom of the screen, and the same layout made smaller. On December 22 the owner chose **one slim header**, then asked for pictures of every other page and whether every feature was accounted for. This record covers phones and small tablets, 860px and narrower. The computer layout follows as its own change. [Plan](../superpowers/plans/2026-12-22-slimmer-phone-layout.md) · [Evidence](../evidence/slimmer-phone-layout/README.md)

## What was crowded

On a 390 × 664 phone the first topic on Discussions started 491px down the page, and one whole topic fit under it. Four things took the room:

- **Bars.** A 116px header stayed on screen on every page. Under it came a title row, a row of tools and, on Discussions, a box of subjects.
- **Boxes.** Filters, tags, states, cards and fields each had a frame or a ground of their own. The first screen of Discussions held ten, a topic's fourteen.
- **Rows that said everything.** A topic's row held a picture, a star, its state, every tag, its board, its author, its counts and a jump link, on five or six lines.
- **A computer's sizes.** Headings, reading text and gaps were those of a wide screen.

| Page, same data | First item starts at | Whole items on the first screen |
| --- | --- | --- |
| Discussions | 491 → 148px | 1 → 4 |
| A board | 492 → 213px | 1 → 4 |
| A topic's first words | 571 → 317px | |
| The Inbox | 255 → 148px | 2 → 3 |
| Boards, the first topic | 530 → 223px | 1 → 6 |
| Notifications | 274 → 141px | 2 → 7 |
| Search results | 626 → 253px | 0 → 3 |
| Top contributors | 268 → 141px | 4 → 10 |
| A tag | 607 → 220px | 0 → 3 |
| A profile's activity | 1016 → 455px | 0 → 2 |

What stays on screen while you scroll went from 116px to 45px. The phone rules were also spread over the computer's at 680, 760, 767, 768 and 860px, so a tablet held upright and a phone on its side got a mixture.

## One layout at 860px and narrower

`resources/forum/phone.css` holds the whole phone layout. It is the last source of `forum-theme.css` and unlayered, so it decides without heavier selectors, and 861px and wider keeps the computer's. These rules hold on every page:

- Nothing is written smaller than 14px, the floor there was already. Page names and a topic's title are 22px, a tag's name 19px, a row's title 16px and reading text 17px on 1.5 lines. Body text and labels keep their sizes.
- Every control has a 44px target. What is drawn inside it can be lower: buttons, choices and reactions are 30 to 32px. A link inside a row's second line keeps ADR 0072's 24px floor, now up to 860px.
- Text starts 16px from the edge, or 5% of a very narrow window. Lists, tables of settings and posts run from margin to margin with a hairline between them, and an unread dot sits in the margin.
- One thing stays at the top while a page scrolls: the 45px row of sections. At a height of 480px or less that scrolls away too, and only the Inbox's selection bar and a confirmation stay there. A topic's reply line stays at the foot.
- A page scrolls as a whole, and its list has no scroller of its own. A conversation and the writing pages are the exceptions: they are one screen, the messages or the words scroll in it, and the line that names them stays.
- At twice the text size and at 320px no word is broken, nothing is drawn over anything else, and nothing is wider than the screen.
- Every flow works without JavaScript, in both themes, in high contrast and with a keyboard. The Tab key reaches every control.
- Paper is narrower than 861px, so a page printed from a computer has this layout too. Its times are written out there.
- A member's icon size (ADR 0060) still sets the icons in rows. The header's marks, a topic's three marks and Board details stand without a frame, so they are 20px at both settings.

A phone regroups the elements a computer prints. Where one element can't serve both, the page prints a copy for each (`.phone-only` and `.wide-only`), and only one is ever shown or read out. The menu that a phone shows as two plain choices is the common case, because no style can open a closed `<details>` in every browser.

## The header

Two rows: the menu, the forum's name, search, New, the bell and your picture (48px), then Discussions, Boards, Inbox and Messages (45px). The first row scrolls away and the sections stay.

- **New** is in the header at every width, once. On a phone it was in each page's title row. In a board it starts a topic there, with the tag the board is filtered by, and another board can still be chosen. An unlisted board is the exception: no list of boards names it, so the topic is fixed there, as it is for the board's own button on a computer. The floating button and the bar that took over from it are gone.
- A forum's name of several words takes a second line where one is too short, so "WordPress AI Forums" is whole from 320px up and the header is no higher. A name that needs more, a single long word, and text enlarged by more than about a third keep what the 48px row holds and end in "…". The side menu then gives the whole name.
- The page's name has a line of its own only where nothing else says it. The lit section already names Discussions, the Inbox and Messages, and a board, a tag or a topic starts with its own way back.
- Unread counts are plain blue figures after the labels, in room their targets keep, so an update moves no label. Below about 22.5rem they go under the labels. Three or four sections pair up or wrap whole where enlarged text leaves too little room.
- The whole header stands while the menu, a conversation's details, one of its own menus or the product tour uses it, and while a keyboard reader is on its first row.
- The page still scrolls behind the open menu. When a tap closes the menu and its button has gone with the first row, the focus goes to the lit section, or to the first one where none is lit. It's on screen, and the next Tab leaves the page where it is.
- Before scripts run and without them its height is stated in the styles: 93px, or 137px where the sections pair up.

## Rows

Discussions, a tag, a board and the Inbox print one row. The title comes first with the time at its end. Under it are the topic's state, its first subject, who opened it and where, and the replies at the end.

- A title you haven't finished is bold with a blue dot in the margin; a read one is medium weight. Choosing the title opens the topic at its first new reply, so the separate **Unread →** link is gone.
- A state is its mark and its word in its own color, without a box. A subject keeps its color as a square before its name (ADR 0065). The topic lists every tag.
- The whole row opens the topic. In the Inbox a ⋯ menu at the row's end holds **Mark read**, **Star**, **Til tomorrow** and **Show in Inbox**, and checkboxes appear after **Select**.
- On a board the unread dot is also the control that marks the topic read. To mark a read topic unread, open it and use a post's ⋯.

## Pages

| Page | How it starts, and what is particular |
| --- | --- |
| Discussions | All and Unread, then the order (with the row size) and **Subjects**, which lists every Primary subject, the page's own actions, related tags and the tag filter |
| A board | The way back, the name and Follow on one line; the description; how many topics and unread, **Mark all read**, and an info mark for the board's access, posts and what following does. A private or archived board says so under its name |
| A tag | The same line; what the tag is for; the tools of Discussions. Where followed tags turn up is said after the list |
| A topic | The way back with Star, Watch and Topic tools as marks, then the title, state and answer, and who opened it. The participants and guest status-history disclosures reserve their full target height when focused or open, with a focus ring inside the target. Posts have no frame. Rank and reputation are one line under the name |
| Inbox | Which topics and how many, Select, and the page's menu. A topic opened in place is read on the page itself, and the list keeps its place. So does the topic when the browser's Back is refused because its reply isn't saved |
| Boards | The name and the order; each board with the one fact its order is about, and its latest topics on one line each. A visitor still meets the introduction first |
| Messages | Conversations as rows. A conversation shows one line saying who it is with, the messages, and a box that rests on one line. **New message** is a page, not a window |
| Notifications | All and Unread beside the name; two lines each |
| Search | The field, how many results, and up to three choices: where to look, which subject, which order |
| Following, Top contributors, Tags, Members online | The name with its two or three choices or its search field, then one or two lines each |
| A profile | Who they are on the page's own ground instead of a dark card, what you can do, five tabs on one line from 360px, then rows |
| Settings | Each page is named after its section, and **All settings** opens the others. A group is its name, its fields from margin to margin and its button |

## Writing pages

New topic, a reply opened with **Expand** and a correction opened with **Expand** are one page: its name and what it does on one line, where it goes and who is writing, the words, and the tools along the foot. The words scroll between them, so the action never leaves the screen, also above a phone's keyboard. New topic's text area grew from 246 to 474px.

- **Preview** takes the words' place. It opens only when asked and is not remembered there.
- People, boards and commands to choose from stand at the foot, over the tools, and the words end above them. The line being typed stays in view each time the list opens, also when a tap or an arrow key opens it again.
- **Topic details**, who is writing and the topic's context close after a tap outside, as menus do. Topic details stays open while it says what Create topic waits for: a board that isn't chosen, a choice the forum refused, or more than five tags. Its own line and Escape always close it, and sending from a keyboard without a board opens it again.
- With scripts enabled, Return in New topic's title moves focus to the body, including while the editor starts and while the phone preview is open. A Return that accepts a word suggested by an input method, as for Japanese, stays in the title. With scripts off, it leaves focus on the title. The explicit Create topic and board-change buttons still work.
- A new member's welcome tour doesn't start on New topic there. The page has no header for the tour to point at, and its card would lie over the tools at the foot. It starts on the next page.
- The reply box in a topic and the message box rest on one line and open when used. **Source** is in the Format menu.

## The side menu

The header above it already has Discussions and Boards, so the menu holds what only it can: Primary tags, the tags you follow, **All tags**, folders, saved feeds, boards, **Connections** and who is online. The five people's names went to Members online, one tap away behind "4 online" and their pictures. On the sample forum the menu is 571px tall instead of 962 to 1,014px, so it needs no scrolling on a 664px screen.

## While the scripts load

A page is painted before its scripts have run, even when they are in the cache. The scripts then move Split or merge, Remove and Report into menus, so on `main` every post moves up by 44 or 88px under the reader's thumb. On a phone whose browser runs scripts they are now hidden from the first paint, by a style that shows them after 4 seconds without a script. New topic's form, which its script lays out, is not drawn until then, for a second at most, and is drawn at once when something in it needs correcting.

Browsers that don't know `@media (scripting)` (Safari before 17, Chrome before 120) keep the jump. A first visit that takes over a second to load New topic's scripts sees one.

## Fields stay at 16px

Safari on an iPhone zooms in when a field whose text is under 16px takes the focus, and stays zoomed in. The forum has kept its fields at 16px or more on touch screens since December 9, 2026. A style that sets a field's text size uses `var(--text-field)` or `max(…, var(--text-field-min))`, because Small text would otherwise make 1rem 14px. A check reads every field on every page. The viewport tag stays as it is: `maximum-scale=1` would stop the zoom too, and would also stop people on Android from pinching to zoom.

## What leaves a phone's page

A comparison of every button, link, menu and field on every page, for an administrator, a member and a visitor, is part of this change. Nothing is lost beyond this list.

| What | Where it is now |
| --- | --- |
| The title row, the floating **New topic** button and the bar that replaced it | New in the header; the lit section, or the way back, names the page |
| **Browse by subject** on Discussions | The Subjects menu, on every list |
| A row's other tags, its author's picture, the Inbox's opening words, the star's own column | In the topic; a small star follows a starred title, and the button is in the Inbox row's ⋯ menu |
| Marking a read topic unread from its board | A post's ⋯ menu: **Mark unread from here** |
| A board's access, post count and what following does | The info mark |
| A topic's **Open** label, **Opened by** and the time of day | An open topic is the ordinary case; the name and the short time stay, and the full time is read out and in the title |
| The **Locked** label | The sentence under the title, and again where the reply box would be |
| A curator's empty Living Brief | One line that opens |
| On Boards, who opened each topic and each board's posts | Read out; in the topic and behind the board's info mark |
| **Back to topics** in the Inbox, once you scroll | At the top of the topic, and the browser's Back |
| On Members online and Connections, the sentences before the list | After the list, or read out |
| On Top contributors, the handle and title of the first three | On their profile |
| A profile's arrows that opened a preview, its "0" counts, its second reputation figure, the marks beside its tabs, the day someone joined | The row opens the post or topic; the figures are in the line of numbers; the month and year they joined stay |
| On settings, repeated group names, "Connected", "IP", "last active", theme descriptions | Read out |
| Subscriptions' and passkeys' controls | Under their row, one tap away |
| In the side menu, Discussions, Boards and five people's names | The header; Members online |
| **Back** as a word, "Body", and the reply's path on writing pages | A mark; read out |
| Preview beside the words, and starting with it open | **Preview** takes the words' place when asked |

Four targets fall short of 44px. The dot that marks a topic read is 28px wide and 44px high. **Discard** on a draft's line is 32px high while a phone's keyboard is open. An author's name and the time on a post are as high as their line, 27 and 24px, as they were. The links to a profile's followers and following may overlap by about 12px where they wrap.

## Also changed at every width

These were faults, or one word for two things, and are fixed for computers too:

- Enter in a topic title could activate a board-change button or publish a valid draft. Both the selectable and fixed-board forms now have a disabled default submitter. An explicit board choice or Create topic remains available.
- Every post, message, quote and bio ended with an empty line.
- New topic said twice that a draft's board was not saved, and went on saying it after a board was chosen.
- In a member's own high-contrast colors the unread and presence dots were gone. They are drawn there now, and "away" is a ring.
- A change to a passkey that was refused lost the name that was typed.
- A disabled button filled with color under the pointer.
- On touch screens the ⋯ on a post got a white disc with a shadow after a tap.
- A long topic name was cut in the Inbox's reading pane.
- The reply box changed height when its script ran.
- On touch screens a tap on **Expand** with nothing written could fold the box instead. An empty box folds when someone taps outside it, and it did so as soon as the finger lifted, before the tap itself arrived: what stood behind the box got the tap. It waits for the tap now. A mouse's click arrives before that moment, so nothing changes there.
- Each letter typed in a topic, a message or a new topic restyled about twice as much of the page as it does now.
- Search answered a choice of where to look, or of the order, with "Enter a search phrase." when nothing had been typed yet. It keeps the choice now, and **Search** with nothing typed shows the page as it starts.
- Messages said "yesterday" for a conversation that last moved the day before but less than 24 hours ago. It says "16 hours ago", the same time as the "16h" a phone draws beside it.
- The **New message** page, which phones now open instead of the window, began with the cursor nowhere. It begins in **To**, unless a name or words are already there.
- Notifications and Following say "started a topic" (they said "thread"), a tag you follow says "Following", a conversation has members, Members online speaks of a dot (it said "leaf"), and the hint in the tag search is "Find a tag".
- Profile settings say "Photo" (they said "Avatar") and "About you" ("Identity"). A person's points are "reputation" wherever they stand (Connections and a profile's connections said "regard"), with a comma in the thousands. New message says "Separate usernames with commas to start a group."

On phones only, two more faults are gone: choosing an order on Boards left the page locked, and long search results lost the header near their end.

## What this amends

- **ADR 0063:** the create control is in the header at every width, not in a phone's context row.
- **ADR 0069 and 0071:** a phone's header is 93px, not 116px, and 45px of it stays. Counts go under the labels below about 22.5rem, not 27.5rem. The heights stated for pages without scripts are 93 and 137px, not 163, 171 and 175px. No compact bar follows a board on a phone, and the directory's tagline and name are no longer beside a phone's create control.
- **ADR 0066:** every list has every Primary subject in its Subjects menu, instead of up to three above the first page of Discussions.
- **ADR 0072:** rule 5, "Nothing is printed twice for a breakpoint", gives way where one element can't serve both layouts. Links in a row's second line take the 24px floor to 860px instead of 767px. A closing line holds the author and board on the left and the replies on the right, with the time beside the title. Profile tabs are words on one row. The column headings on Discussions start at 861px instead of 768px.
- **ADR 0073:** items 3 to 5 on Messages' heading, the floating button's handover and the phone Inbox's toolbar no longer apply. The Inbox's list and its preview scroll with the page, so the 8rem minimum heights apply to computers only.
- **ADR 0074:** Star, Watch and Topic tools are marks on phones, with their words read out, on the line of the way back. Reputation is one line under the name at every phone width.
- **ADR 0075:** the phone header's second row was to fold away on scroll; the first one scrolls away instead. A locked topic has its sentence and no chip.
- **ADR 0076:** a phone shows one way back instead of the crumbs. A reply that continues the post above it stands 44px under it instead of 53px, also after an accepted answer, which has no frame on a phone. Its ⋯ still covers neither post.
- **ADR 0027, 0043:** the condensed board bar, the phone's floating button and the create control in the context row.
- **ADR 0030, 0036, 0040, 0044, 0046:** a curator's empty brief is one line; a phone's row shows the star only when it is on, after the title, and the control is in the Inbox row's ⋯ menu; a profile's rows have no preview arrows; the Inbox's tools wrap when enlarged; and the side menu has no Explore group.

ADR 0060 (icons and their size), 0065 (subject colors), 0068 (what an edit may change) and 0070 (choosing a board and tags) stand as they are.

## Not in this change

- **Computers.** 861px and wider keeps its layout, apart from the fixes above. It gets the same rules next: header, side list, topic controls and each page.
- Administration, moderation, log in and sign up weren't redrawn. On a phone only their headings are smaller.
- Tables whose cells break inside words on a phone, which PR #123 rebuilds.
- Physical iPhone and installed Safari checks. The original checks ran in Chromium, with focused WebKit and Firefox automation added after review.

## Consequences

- A new feature on a phone starts in `phone.css`, under its page's heading, and uses the tokens at its top. A style there with a literal size or a new breakpoint is a sign something is wrong.
- A member who used a control in a row may need one more tap. The table above says which.
- `reading-flow` puts the Tab order of a Discussions row, a Search result and a topic's head in the order they are drawn. A browser without it moves through them in the order they are printed: every stop is reached, but inside such a row the focus can step back. A `<details>` must never be an item of such a box: Chromium leaves its summary out of the Tab order.
- A page that is one screen tall must not cut its `body`, or the header leaves with it.
- A style that asks `:has()` on its way to something else names what it ends in, and `phone.css` never asks it of `html` or `body` on the way to something in them. A style of the page itself may ask, as the header's height does before scripts run (`:root:has(…)`): typing costs the same with those styles as without them. A browser restyles everything inside the element that is asked with each letter typed, once one such style, anywhere in the forum's styles, ends in "anything" (`*`, `:not(.x)`, `:first-child`). In a long topic that is every post. Written that way, a letter costs a phone and a computer less work than before this change, although the phone layout adds about 1,250 rules. `ForumRuntimeAssetTest` holds it.

## Checks

`tests/Integration/Core/AppPhoneLayoutTest.php` holds what the pages print. `tests/browser/phone-layout*.spec.ts` hold the layout: each page at 390 and 320px, every page at doubled text, on a tablet and on its side, without scripts, with a keyboard and while its scripts load, and every field's size. The older specs' phone expectations follow this record. Details, pictures and what fails on `main` too are in the [evidence](../evidence/slimmer-phone-layout/README.md).
