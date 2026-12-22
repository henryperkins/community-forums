# Slimmer phone layout implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a phone, reach the first topic in about 150px instead of about 490px, by keeping one slim header and giving every page one quiet line of tools and one kind of row.

**Architecture:** One new unlayered source, `resources/forum/phone.css`, holds the whole phone layout inside `@media (max-width: 860px)`, the drawer breakpoint, and is appended last to `forum-theme.css`. Rows keep their server-rendered markup: on a phone their wrappers become `display: contents` and the facts flow in one wrapping flex line, so nothing is printed twice. Only controls that had no phone home gain markup.

**Tech Stack:** PHP 8.2+ templates, Forum CSS (`composer build:forum`, then `npm run build`), vanilla progressive-enhancement JavaScript, PHPUnit 11 (strict), Playwright.

**Spec:** the owner's request of 2026-12-21 ("The forums design and layout seem crowded and awkward, and a bit too large on mobile") and the before and after page made for it. The measured baseline and the drawn target are in the [evidence](../../evidence/slimmer-phone-layout/README.md). [ADR 0077](../../adr/0077-slimmer-phone-layout.md) records the decisions.

## Global Constraints

- 860px and narrower is one layout. 861px and wider does not change in this plan; the owner takes the desktop next, as its own change.
- Nothing is written smaller than the 14px floor (`--text-floor`), and fields stay at 16px or more.
- Every control keeps a 44px target. Its drawn box may be smaller. A link inside a row's second line is at least 24px high.
- Every feature that leaves a page's first screen stays one tap away.
- Every flow works without JavaScript, under the strict CSP, in both themes, at Large text, at 320px and in forced colors.
- Unread counts never move a label (ADR 0071). Nothing is pinned at 480px of height or less.
- Subject colors and the tag vocabulary stay (ADR 0065); labels stay in sentence case (ADR 0057).
- Leave the table, conversation-header and Minimize rules that open PR #123 edits.

## Review Focus

1. A long operator name, an uploaded logo and three "99+" counts at 320px: the header keeps its two rows and every control its target.
2. A keyboard reader who has scrolled: focus on a control in the header's first row must bring that row back, not land off screen.
3. A row whose title is one long unbroken word, or that has a status, a long subject, a long author and a private board: it wraps inside the row and never pushes the time or count off.
4. An Inbox reader without JavaScript: selecting several topics and starring one must both still work.
5. A topic opened from a subject page: the back link returns to that list and that row, not to the board.

---

### Task 1: The header

**Files:**
- Create: `resources/forum/phone.css`
- Modify: `bin/build-forum-css.php`, `resources/forum/theme.css`, `resources/forum/application/shell-and-features.css`, `templates/partials/topbar.php`, `templates/partials/subheader.php`, `public/assets/app.js`
- Test: `tests/browser/phone-layout.spec.ts`, `tests/Integration/Core/AppPhoneLayoutTest.php`

**Interfaces:**
- Produces: `--bar-row: 48px` (the row that scrolls away), `--topbar-h` (the whole bar, still measured by `app.js`), `--topbar-pinned-h` (what stays: the whole bar on a desktop, the bar less `--bar-row` on a phone, `0px` where nothing is pinned), `--gutter: 16px`.

- [ ] Write the spec's header cases: 93px with two rows, 45px pinned at scroll 600, five 44px targets in the first row, the counts' arrival moving no label, first-row focus revealing the row, and the drawer meeting the bar's lower edge at any scroll position.
- [ ] Row one is 48px: menu, name, search, New, bell, account. Row two is 44px: the four routes, starting at the text gutter. The bar's `top` is `calc(-1 * var(--bar-row))`.
- [ ] The New control is printed once, in the bar, at every width. `partials/subheader.php` prints nothing when a page gives it no heading.
- [ ] Sticky offsets that clear the bar use `--topbar-pinned-h`; rooms that fill the screen keep `--topbar-h`.
- [ ] Replace the no-JavaScript allowances of 163, 171 and 175px with 93px, and 137px where Large text needs two lines of routes.
- [ ] Build, run the spec and `ForumRuntimeAssetTest`, and commit.

### Task 2: One topic row

**Files:**
- Modify: `resources/forum/phone.css`, `templates/partials/discussion_list.php`, `templates/partials/thread_row.php`, `templates/partials/inbox_view_controls.php`, `templates/inbox.php`, `templates/discussions.php`, `templates/partials/subheader.php`
- Test: `tests/browser/phone-layout.spec.ts`, `tests/Integration/Core/AppPhoneLayoutTest.php`

**Interfaces:**
- Consumes: `--gutter` from Task 1.
- Produces: `.discussion-title-text`, a wrapper around a Discussions title and its marks.

- [ ] Every row is the title (16px, 500; 700 with an 8px dot in the gutter while unread) with the time at its right, then one line: status, subject, author in board, and the reply count at the right.
- [ ] Phones show a row's first primary subject; the topic page lists every tag.
- [ ] The title's link covers the row; the status, subject and board links stay above it.
- [ ] The Inbox row's star moves into its menu as Star or Unstar, and a starred row shows the mark after its title.
- [ ] Spec cases: six whole topics at 390 × 664 on Discussions, one wrapping order at 320px, the long-word row, and 24px links on the second line.
- [ ] Build, run, and commit.

### Task 3: The pages

**Files:**
- Modify: `resources/forum/phone.css`, `templates/discussions.php`, `templates/partials/discussion_list.php`, `templates/board.php`, `templates/thread.php`, `templates/partials/post.php`, `templates/home.php`, `templates/partials/directory_board_row.php`, `templates/tags/show.php`
- Test: `tests/browser/phone-layout.spec.ts`, `tests/Integration/Core/AppPhoneLayoutTest.php`

- [ ] Discussions: one 44px line, All and Unread at the left, the order and Subjects at the right. Subjects lists every primary subject, All tags and the filter form.
- [ ] Board: back to Boards, the name and Follow on one line, the description, then the topic count, unread count and Mark all read. Board details stays one tap away. No floating button and no compact bar.
- [ ] Topic: back, Star, Watch and Topic tools on one 44px line, a 22px title, the facts, then the first post. Back returns to the list the reader came from.
- [ ] Post: a 36px picture beside the name, badges and time, with the rank and reputation under them. The body is 17px on 1.5.
- [ ] Inbox: the view and its count, Select and the page's menu on one line. The checkboxes wait for Select.
- [ ] Boards: the title and its order on one line, then boards with one-line previews. A guest keeps the welcome.
- [ ] Messages: the filters and search lose their boxes.
- [ ] The pages drawn later that day, after the owner asked to see the rest: a conversation, New message, Notifications, Search, settings, a profile, Tags, one tag, Following, Top contributors, New topic and the side menu, with Members online, Connections, Drafts and the full-screen reply and edit in the same style. Every control on today's page keeps a place; what leaves is listed in ADR 0077.
- [ ] Build, run, and commit after each page.

### Task 4: The hard cases

- [ ] Look at every page at 320, 360, 390, 430, 768 and 860px, signed in and as a guest, light and dark, at Large text and 200% text, without JavaScript, in forced colors and at 844 × 390.
- [ ] Bring the older specs' phone expectations into line where this plan changes them on purpose, and compare what is left with `main`.

### Task 5: The record

- [ ] ADR 0077 (amends 0063, 0071, 0072, 0073 and 0074), CHANGELOG, `AGENTS.md`'s stylesheet list, the design system's phone rules, and the evidence folder with real before and after pictures and measurements.
- [ ] `composer check:forum`, `npm run check:assets`, `npm run test:assets` and the whole PHPUnit suite once on the final candidate.
