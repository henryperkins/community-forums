# Slimmer computer layout implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a computer, start every page's content under one 56px header and one 56px line that holds the page's name and tools, with the same quiet rows a phone has since ADR 0077.

**Architecture:** `resources/forum/phone.css` already holds the forum's new layout, but asks for a narrow window around all of it. Rules that suit both widths lose that condition where they stand, so a phone's cascade can't change; what only a computer has goes beside them in `@media (width > 860px)`. Elements printed once per width (`.phone-only` and `.wide-only`) become one wherever one now serves both. Class names that start with `phone-` and the file itself are renamed last, in one commit.

**Tech Stack:** PHP 8.2+ templates, Forum CSS (`composer build:forum`, then `npm run build`), vanilla progressive-enhancement JavaScript, PHPUnit 11 (strict), Playwright.

**Spec:** the eight computer pages drawn for the owner on 2026-12-22, whose captions say where every control goes and what leaves. The values below are measured from them. [ADR 0078](../../adr/0078-slimmer-computer-layout.md) records the decisions; [ADR 0077](../../adr/0077-slimmer-phone-layout.md) is the phone's half.

## Global Constraints

- 860px and narrower doesn't change: every phone page is compared, pixel by pixel, with the phone branch.
- Nothing is written smaller than the 14px floor (`--text-floor`), and fields stay at 16px or more on touch screens.
- Every control keeps a 44px target on a touch screen; what is drawn is 32 to 36px high. A link inside a row's second line is at least 24px high.
- The header is 56px. The side list is 232px, its rows 34px with a mouse and 44px by touch. The page's line is 56px. Lists are at most 1000px wide and a topic's column is 780px.
- Every control on today's pages keeps a place, and what leaves is what the drawings' captions said would leave.
- Every flow works without JavaScript, under the strict CSP, in both themes, at Large and doubled text, from 861px up, and in forced colors.
- Unread counts never move a label (ADR 0071). Nothing is pinned at 480px of height or less.
- Subject colors and the tag vocabulary stay (ADR 0065); labels stay in sentence case (ADR 0057).
- No style asks `:has()` on its way to an element it doesn't name (ADR 0077).
- Leave the table, conversation-header and Minimize rules that open PR #123 edits.

## Review Focus

1. An 861px window with a long forum name, an uploaded logo and three "99+" counts: one header line, every control whole, no label moved by a count.
2. A tablet held sideways (1024px, touch): the same layout with 44px targets, and hover-only controls reachable without a pointer.
3. A closed side list, a wide screen (1920px) and a printed page: names, lines and lists still line up with each other.
4. A moderator's topic with tools, a published brief, a poll, a withdrawn post and a locked reply box: every control reachable, in the order it is drawn.
5. The Inbox at 1279 and 1280px, with and without the reading pane, with a selection: the list, the pane and the tools keep their places.

---

### Task 1: The header, the side list and the page's line

**Files:** `resources/forum/phone.css`, `templates/partials/topbar.php`, `templates/partials/sidebar.php`, `templates/partials/subheader.php`, `templates/partials/page_heading.php`, `templates/inbox.php`, `public/assets/app.js`
**Test:** `tests/browser/desk-layout.spec.ts` (new), `tests/Integration/Core/AppDeskLayoutTest.php` (new)

**Interfaces:** Produces `--topbar-h: 56px` and `--subheader-h: 56px` above 860px, `--page-inset: 32px` (24px below 1024px) and `--page-measure: 1000px`.

- [ ] Header, left to right: side-list button (44px target, 20px mark, no frame), mark 24px and name 17px/700, sections 15px/500 (current: accent, 600, 2px rule on the header's edge), counts as blue figures in room their link keeps, search 220 × 36px on the sunken ground with its shortcut, **New** 36px filled, the bell with its count on the corner, your picture 32px with the presence dot and no name or chevron.
- [ ] The side-list form comes first in the header's source. The Inbox's reading-pane form moves into the Inbox's own tools.
- [ ] Side list: Primary tags, Followed tags, All tags, folders, saved feeds, boards, Connections and who is online with five 24px pictures. No ground of its own, a hairline at its edge, rows of 15px text with an 8px radius, the current one on the subtle blue without a bar. The Explore group and the roster go.
- [ ] A page's name is 24px/700 with its tools at the end of the same line, and no rule under it.
- [ ] Specs: the header at 861, 1024, 1280 and 1920px, with three "99+" counts and a long name; every target by touch; the side list closed and open, without scripts too; phones unchanged.

### Task 2: Discussions, a board and a tag

**Files:** `phone.css`, `templates/discussions.php`, `templates/board.php`, `templates/tags/show.php`, `templates/partials/discussion_list.php`, `templates/partials/thread_row.php`, `templates/partials/subheader.php`

- [ ] A row is 63px: title 16px/500 (unread 700, dot in the margin) over one 14px line with state, subject square, tags, author and board; replies and time in columns of 56 and 40px at the end; a hairline between rows.
- [ ] Discussions: name, All and Unread, then the order (with the row size) and Subjects. No second New topic, no column headings.
- [ ] A board: name, Follow, Board details; the description with "6 topics, pinned first" at its end; unread and Mark all read beside it. The ring that marks a topic read or unread shows in the margin on pointing or focus. Star, pin and lock marks follow the title.
- [ ] Specs: nine whole topics at 1280 × 800 on Discussions, the row's Tab order, the ring by keyboard and touch.

### Task 3: A topic

**Files:** `phone.css`, `templates/thread.php`, `templates/partials/post.php`, `templates/partials/thread_brief.php`, `templates/partials/composer*.php`

- [ ] A 780px column: the way back with Star, Watch and Tools as quiet words with marks; the title 26px/700; one line with state, subject, tags, author, date, replies and faces.
- [ ] Posts: a 40px picture, the name's line with rank and reputation, the time and ⋯ at its end, 17px/1.55 text, reactions 30px high. An empty brief is one line.
- [ ] The reply box rests on one line. A correction and an expanded reply keep their controls.

### Task 4: The Inbox

- [ ] A 408px list and the reading pane from 1280px; one list below that. The view with its count is the name, then the order, Select, ⋯ and the pane's button. Checkboxes wait for Select.
- [ ] A row: title, reason and state, author in board, replies, star and ⋯, about 104px.

### Task 5: Boards and Messages

- [ ] Boards: name, the order's menu, the "3 topics each" menu; each board's name, description and counts on one line, then topics of 34px with author and time.
- [ ] Messages: a 336px list with All, Unread, search and new; a 56px conversation head; own messages in 520px bubbles; a one-line box.

### Task 6: New topic and the full-screen boxes

- [ ] A 780px column: way back, name, Preview, Create topic; In, Title and Tags as lines; the tools; the words.

### Task 7: Profiles and settings

- [ ] A profile without its dark card: picture 72px, name and rank, facts, numbers on one line, actions; the moderator's line; 44px tabs; two columns (1fr and 240px, 48px apart).
- [ ] Settings: the section's name, its fields in lines and its button, beside the list of sections.

### Task 8: The other lists

- [ ] Notifications, Search, Following, Top contributors, Tags, Members online, Connections, Drafts, saved feeds and visitors' pages use the same line and rows.

### Task 9: Whole-change checks

- [ ] Compare every button, link, menu and field with `main` for four viewers at 1280 and 861px; compare every phone page's pixels with the phone branch.
- [ ] Bring the older desktop checks in line; write ADR 0078, the CHANGELOG, `DESIGN.md`, `PRODUCT_DESIGN.md` and the member specs; rename the `phone-` names that serve both widths.
- [ ] Evidence at 861, 1280 and 1920px, light, dark, Large and doubled text, without scripts, by touch; the full PHP suite once.
