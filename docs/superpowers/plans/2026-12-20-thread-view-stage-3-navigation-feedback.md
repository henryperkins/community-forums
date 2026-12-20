# Thread view Stage 3 navigation, feedback and structure (U4–U10, U15–U16) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a member find their place in a long topic, hear what their actions did, reach the reply box quickly, put the reply box away at any width, and read a locked topic that explains itself, as Stage 3 of the 9 December 2026 member audit asks.

**Architecture:** Server-rendered PHP templates stay the source of every control and state; `app.js` and `composer.js` only enhance them. The pager's window is a pure function (`App\Support\PageWindow`) so its edges are unit-tested. Results are reported through the scoped flash slots Stage 1 and Stage 2 already use. "Mark unread from here" is a plain form post that moves the reader's existing read position (`thread_user.last_read_post_id`) back. Styles live in `resources/forum/application/shell-and-features.css` (and `resources/forum/theme.css` where the theme outranks a layered rule), rebuilt with `composer build:forum` then `npm run build`.

**Tech Stack:** PHP 8.2+ (no framework), MariaDB, vanilla JS (progressive enhancement), PHPUnit, Playwright.

**Spec:** `retroboards-thread-view-audit.md` (audit of `main` at `03c75eb`, 9 Dec 2026; the owner's private document, not committed): findings U4–U10, U15 and U16, the hierarchy table's topic rows, mock-up M6 and "Stage 3 · Navigation, feedback and structure". Rechecked on the Stage 2 branch (`claude/project-thread-bbkv08` at `9313096`) on 20 Dec 2026, see "Measured before building". Constraints from `AGENTS.md`, ADR 0044, ADR 0050, ADR 0051, ADR 0067, ADR 0072 and ADR 0074. Decisions and deferrals: ADR 0075.

## Measured before building (Stage 2 branch, seeded database)

- **U4:** the reply box's Minimize is hidden above 860px (`composer.js` `wireExpansion`), and Escape blurs the editor but leaves a box with a draft open. Expanded with a short draft at 1440 × 900 the dock is 381px, 42% of the window; its only limit is the space under the bar.
- **U5:** topics use the default pager, which lists every page; nothing in the head says where the reader is.
- **U6:** the first heading is the board rail's "Online" (`h2.presence-title`), before the topic's H1; posts have no headings; the first post is 32 Tab presses in and the reply box 41 on a two-post topic. There is no "Skip to reply".
- **U7:** reactions without JavaScript, saved edits and posted replies redirect to `#p{id}` with no message. Star already reports beside itself (Stage 2), and deletes beside the gap they leave (Stage 1).
- **U8:** at 390 × 664 a signed-in member sees three lines of a one-line-titled opening post and two of a two-line-titled one above the reply box. A tag row (about 39px) costs a two-line title its second line.
- **U9, U10, U15, U16:** as the audit describes, except that "Thread starred." is gone (Stage 2) and the Watch panel says "Snooze until tomorrow" where ADR 0044 chose "Til tomorrow" for the Inbox and for Topic tools.

## Global Constraints

- Every flow works without JavaScript; scripts enhance server-rendered forms only. No GET mutates state; every new POST carries `_token`.
- Strict CSP: no inline `<script>`, `<style>` or `style=` attributes.
- Generated CSS is never hand-edited: edit `resources/forum/`, run `composer build:forum`, then `npm run build`. New rules are token-first.
- Touch targets stay at `--control-min-size` (44px); small text stays at `max(var(--text-floor), …)`; labels are sentence case.
- Copy: "Topic pages" / "Page {n} of {N}" / "Previous page" / "Next page" / "Jump to first unread" / "Opening post by {author}, {time}" / "Reply by {author}, {time}" / "Skip to reply" / "Reaction added." / "Reaction removed." / "Changes saved." / "Reply posted." / "Mark unread from here" / "Topic marked unread." / "Topic marked unread from {author}’s reply." / "Topic marked unread from that reply." / "This topic is locked. It is not accepting replies." / "This topic has no visible posts." / "Til tomorrow" / "5 MB" / "First {k} of {n} new replies" / "{n} new reply" / "{n} new replies" / "Start at the first new reply".
- Two items wait on owner answers and ship on the recommended option, each in its own commit so it can be dropped: a locked topic allows reactions only (decision 2) and the first rank is "Newcomer" (decision 7).
- Browser evidence: both Playwright projects (desktop 1280×800, mobile 390×844), light and dark, plus 1440×900 and 390×664 where the audit measured; a no-JavaScript pass for each new control.

## Review Focus

- "Mark unread from here" on a post the reader cannot see (pending, deleted, another topic, a private board) changes nothing and reveals nothing (404) — `AppThreadNavigationTest`.
- From a reply it makes exactly that reply the first unread, also when posts share a `created_at` (the `(created_at, id)` order the rest of the read model uses); from the opening post the whole topic reads as unread — `AppThreadNavigationTest`.
- With decision 2's commit a crafted edit or delete POST from a member in a locked topic changes nothing, while the board's moderators still can and reactions still work — `AppThreadNavigationTest`.
- The pager window at 1, 2, 3 and 7 pages and at its edges (current 1, 2, 3, N−2, N−1, N) never shows "…" for one missing page, and a phone never loses a gap's "…" when the near pages hide — `PageWindowTest`.
- "Skip to reply" focuses the reply box with scripting off and opens the dock and its editor with scripting on; it is absent when the reader cannot reply — `thread-navigation.spec.ts`.

---

### Task 1: U5 — a windowed pager, the reader's position and a jump to the first unread reply

**Files:** Create `src/Support/PageWindow.php`, `tests/Unit/Support/PageWindowTest.php`, `tests/Integration/Core/AppThreadNavigationTest.php`, `tests/browser/thread-navigation.spec.ts`; Modify `templates/partials/pagination.php`, `templates/thread.php`, `src/Controller/ThreadController.php`, CSS.

**Interfaces:** Produces `PageWindow::items(int $page, int $pages): list<array{kind:'page'|'gap', number?:int, current?:bool, wide:bool, phone:bool}>`. The wide set is pages 1, N and current ± 1; the phone set is 1, N and current; in either set a gap of exactly one page shows that page instead of "…". Items are the union in order; a page in the wide set only has `phone: false`; one gap item stands between two consecutive shown pages more than one apart, visible where its set has a gap, and a phone-only gap is inserted after the phone set's left page where the wide set has no gap there. `partials/pagination` gains `variant => 'topic'`: `nav.pagination.pagination-topic[aria-label="Topic pages"]` holding `span.pagination-count` ("Page n of N"), `a.page.page-step[rel=prev]` / `[rel=next]` (chevron marks with visually hidden "Previous page" / "Next page"), number links with a visually hidden "Page " prefix, `span.page.current[aria-current=page]`, `span.page-gap[aria-hidden=true]` ("…"), and `.is-wide-only` / `.is-phone-only` on items one set lacks. View data `jump_to_unread` (`?string`): `#first-unread` when the first unread reply (resolved before this page marks itself read) is on this page, the topic URL with `?unread=1` and the reading origin when it is on a later page, otherwise null. The head's `p.thread-position` shows "Page n of N" and, when set, the jump link (`a.thread-position-jump`), only when the topic has more than one page and either this is not page 1 or a jump applies.

- [x] `PageWindowTest`: 1 page → one current item; 2 → both; 7 pages at 1, 2, 3, 4, 5, 6, 7; 22 pages at 1, 2, 3, 4, 12, 19, 20, 21, 22 — exact sequences, set flags and gap flags, and no "…" standing for one page.
- [x] `AppThreadNavigationTest`: a 3-page topic shows the topic pager with "Page 2 of 3", rel prev/next and no link on the current page; page 1 of a topic read up to reply 25 of 45 (20 posts a page) has `p.thread-position` with "Page 1 of 3" and a jump to `?unread=1` with the reading origin; on the page holding the first unread reply the jump is `#first-unread`; a fully read topic's page 1 has no position line; a one-page topic has no pager.
- [x] Browser: at 390 × 844 the pager of a 22-page topic is one row inside the viewport reading "‹ 1 … 12 … 22 ›" (by visible text), at 1280 × 800 "‹ 1 … 11 12 13 … 22 ›"; the jump lands with the divider in view.
- [x] Implement, run, commit.

**Style rules (stated before editing; `application` layer, tokens only):**
- `.pagination-topic` is a centred wrapping row, `gap: var(--space-1)`, `margin-block: var(--space-6)`. Its count takes a line of its own (`flex-basis: 100%`, centred) in `--text-muted`, `--font-meta` at `max(var(--text-floor), var(--text-meta))` like the head's byline, so the links keep one row.
- Its page links and current page keep the theme's 44px minimum box (`inline-flex`, centred, `padding-inline: var(--space-2)`, no underline) and the default pager's border and current-page fill. `.page-step` holds a chevron mark at the member's `--icon-size`. `.page-gap` is 24px wide, centred, `--text-muted`, and not interactive.
- Below 480px `.is-wide-only` is not displayed; from 480px `.is-phone-only` is not displayed.
- `.thread-position` is a wrapping row under the head's facts, `gap: var(--space-2)`, `margin-block-start: var(--space-2)`, `--text-muted`, `--font-meta` at `max(var(--text-floor), var(--text-meta))`. `.thread-position-jump` is a link with the 44px minimum height (`inline-flex`, centred) in the link colour, as "View answer" is.

### Task 2: U6 — one heading per post, the title first, and "Skip to reply"

**Files:** Modify `templates/partials/post.php`, `templates/partials/sidebar.php`, `templates/layout.php`, `templates/thread.php`, `public/assets/composer.js`, CSS; Test `AppThreadNavigationTest`, `thread-navigation.spec.ts`.

**Interfaces:** Each live post renders `h2.sr-only.post-heading#post-heading-{id}` ("Opening post by {author}, {time}" or "Reply by {author}, {time}", the masked author and `post_datetime`), and the article takes `aria-labelledby` to it. The board rail's presence label becomes `p.presence-title#presence-title` and its section `aria-labelledby="presence-title"`, so no heading precedes the page's H1. `thread.php` sets the section `skip_to_reply` to `composer-body-reply-thread-{id}` when the reader can reply, and `layout.php` renders `a.skip-link[data-skip-to-reply]` "Skip to reply" right after "Skip to content". `composer.js` handles a click on it: when the reply form is enhanced it prevents the jump, opens the dock and focuses the editor.

- [x] PHPUnit: each post's heading names its author and kind, an anonymous post's says "Anonymous"; the page's first heading element is the H1; the skip link is present for a member who can reply and absent for a guest and in a locked topic.
- [x] Browser: from the top of the page, Tab, Tab and Enter put focus in the reply editor (dock open) in both projects, and with JavaScript off in the textarea.
- [x] Implement, run, commit.

**Style rules:** `.presence-title` keeps the look `h2.presence-title` had. Measured: as a paragraph only its line height changes (the heading's 1.25 became the body's 1.6), so the `h2.presence-title` block, whose `revert-layer` values no longer reached it inside the application layer, becomes `.presence-title { line-height: 1.25 }`. No other visual change.

### Task 3: U7 — say what a reaction, an edit and a reply did

**Files:** Modify `src/Controller/EngagementController.php`, `src/Controller/PostController.php`, `public/assets/app.js`; Test `AppThreadNavigationTest`; update tests that pin the old redirects.

**Interfaces:** A reaction posted without JavaScript, a saved edit and a posted reply redirect to the post (`#p{id}`, unchanged) with a scoped flash at `post-feedback-{id}`: "Reaction added." / "Reaction removed.", "Changes saved.", "Reply posted." (a replayed edit keeps "This correction was accepted earlier."; a held reply keeps its moderation notice). `app.js` already moves focus to a scoped message on load. A scripted reaction writes "Reaction added." or "Reaction removed." to `[data-reaction-announcer]`.

- [x] PHPUnit: each of the three redirects, then the page shows the message inside that post as `role="status"`.
- [x] Browser: after a reaction, a reply and an edit the message shows inside that post, in view. With JavaScript the reply's and the edit's message takes focus and a scripted reaction's announcer reads "Reaction added." then "Reaction removed."; without it the page returns to the post's own `#p{id}` anchor, where browsers skip `autofocus`, so the message is shown rather than focused (kept: the anchor is what Stage 1's links and the composer already use).
- [x] Implement, run, commit.

### Task 4: U4 — put the reply box away at any width

**Files:** Modify `public/assets/composer.js`, CSS; Test `thread-navigation.spec.ts` (and the composer specs that pin Minimize's width gate).

**Interfaces:** Minimize shows wherever the reply dock does, the Inbox reading pane's reply box included. Escape in the reply box's editor folds it (`_rbExpansion.minimize()`), keeping the draft; Escape inside a popover keeps closing only that popover, and Messages, which offers no Minimize, keeps Escape as leaving the editor. From 861px the dock's height is capped at `max(40dvh, 23rem)`, its input scrolling inside. (Measured while building: the dock's own controls take about 216px with the textarea and 260px with the rich editor, so a plain `max(40dvh, 18rem)` left the rich editor two lines at 1280 × 800 and the textarea under one; 23rem keeps about four.)

- [x] Browser: at 1440 × 900 the expanded dock is at most 40% of the window with a 30-line draft and keeps the draft; Minimize folds it at 1280 and 390 wide; Escape folds it and a click reopens it with the draft.
- [x] Implement, run, commit.

**Style rules:** From 861px, while the expanded writing view is closed, `.thread-dock` takes `max-block-size: min(<its current limit>, max(40dvh, 23rem))` and becomes a column, as does `.reply-composer-stage`, so `#reply.is-expanded` (no `max-block-size` of its own there) shrinks under the stage's "Your reply" bar; subtracting paddings alone left the form 38px past the dock's edge. The live preview (`[data-composer-after-box]`) gives way first (`flex-shrink: 100`), down to `3.5rem` while it shows a preview. The resting dock is unchanged (measured at 1440, 1280 and 900 wide). Minimize keeps its existing look.

### Task 5: U8 — the opening post's first lines on a phone

**Files:** Modify `templates/thread.php`, CSS; Test `AppThreadNavigationTest`, `thread-navigation.spec.ts`.

**Interfaces:** The tag row (`div.thread-study-tags`, unchanged inside) leaves the head and follows the opening post, before its poll and brief, at every width; a page without the opening post shows it at the head of its stream with them.

- [x] PHPUnit: the tag links follow the opening post's article and are not in the head; on page 2 they lead the stream.
- [x] Browser: at 390 × 664 a member sees at least two lines of a tagged, two-line-titled topic's opening post above the reply box. (Measured: three lines end above the dock; with the tags in the head the first line already crosses it.)
- [x] Implement, run, commit.

**Style rules:** `.thread-study-tags` keeps the row's look and lines up with what the posts hold: `padding-inline: var(--space-4)`, `var(--space-3)` at the phone breakpoint (within a pixel of the post's own 14px and 10px insets plus its 1px edge). `margin-block: var(--space-2) var(--space-5)`, with no top margin right after a post, which already ends in its own padding. The reply after the row keeps the hairline a reply draws above itself, so the row reads as closing the opening post.

### Task 6: U9 — "Mark unread from here"

**Files:** Modify `src/Repository/ThreadUserRepository.php`, `src/Controller/EngagementController.php`, `src/Core/App.php`, `templates/partials/post_toolbar.php`, `templates/partials/post.php`, `templates/thread.php`, `templates/partials/thread_row.php`, `public/assets/app.js`, CSS; Test `AppThreadNavigationTest`, `AppThreadControlHierarchyTest`, `thread-navigation.spec.ts`, `thread-control-hierarchy.spec.ts`.

**Interfaces:** `ThreadUserRepository::markUnreadFrom(int $userId, int $threadId, int $postId): void` sets the read position to the live post just before `$postId` in `(created_at, id)` order, or to none when `$postId` is the topic's first live post. Route `POST /posts/{id}/unread` → `EngagementController::markUnreadFrom`: engagement on, a signed-in reader who can read the post's topic (not behind the write gate, as `readState` is not), a live post; posts `return` (the topic's "back" place: the Discussions or tag return when present, otherwise the board page with the topic's row anchor). It redirects there with "Topic marked unread." (opening post), "Topic marked unread from {author}’s reply." or, for an anonymous reply, "Topic marked unread from that reply.", scoped to the topic's row (`topic-row-{id}`): a board or Discussions row prints it under its text (`#topic-row-feedback-{id}`, focused by the enhanced page once the return's fragment has focused the title), and any page without the row prints it at the top. The ⋯ menu offers "Mark unread from here" after Copy link to signed-in readers when engagement is on.

- [x] PHPUnit: from reply 23 of 45, `?unread=1` lands on page 2 with the divider at reply 23; from the opening post the topic row reads unread and has no divider; a pending, deleted or other-topic post or an unreadable board is 404 and changes nothing; a guest is sent to sign in; the menu item is present for members and absent for guests; the message stands in the board's and the Discussions row, and at the top of a page without the row.
- [x] Implement, run, commit. Browser: the journey with JavaScript on and off in both projects, and the menu's rows in order.

**Style rules:** the row's message keeps the flash's plate with `margin: var(--space-2) 0 0`; on a phone board row it takes its own line from the byline's start to the row's end (`grid-column: byline-start / -1`); on a phone Discussions row it spans the row after the closing line (`grid-column: 1 / -1; order: 1`); on a board it shares the title's scroll margin under the sticky headings.

### Task 7: U10 — a locked topic says so once, at the top

**Files:** Modify `templates/thread.php`, `src/Service/PostingService.php`, CSS; Test `AppThreadNavigationTest`.

**Interfaces:** While locked the head shows the Locked chip and drops a status that asks for replies ("Open", "Needs answer"); a settled status (Solved, Decision made, Archived) stays beside it, as ADR 0072's header shows it, and so does the "View answer" link. This narrows the audit's "hide the workflow status while locked" to the contradiction it describes (ADR 0075). `p.thread-lock-notice` (lock mark and "This topic is locked. It is not accepting replies.") follows the head's facts, and the same sentence replaces the reply box. The reply refusal reads the same.

- [x] PHPUnit: a locked topic has one Locked chip and no Open or Needs answer chip, keeps Solved and Decision made, shows the notice in the head and at the foot, and says "thread" in neither. Browser: `thread-navigation.spec.ts` U10, JavaScript on and off, both projects.
- [x] Implement, run, commit.

**Style rules:** the head's `.thread-lock-notice` is the position line's row (`display: flex`, `gap: var(--space-2)`, `margin: var(--space-2) 0 0`, `--text-muted`, `--font-meta` at `max(var(--text-floor), var(--text-meta))`); the lock mark keeps `--icon-size`, takes `--text-faint` (there is no `--text-subtle` token) and sits centred on the sentence's first line (`align-items: flex-start`, `margin-block-start: max(0px, calc((1lh - var(--icon-size)) / 2))`). At the foot the notice keeps the joinbar's well with `justify-content: flex-start` and `flex-wrap: nowrap`, so the words wrap beside the mark.

**Decision 2 commit (reactions only):** `PostingService::lockedTopicError(User, int $boardId, bool $topicLocked): ?string` exempts whom `editWindowError()` exempts (global moderators and anyone who can moderate the board). `editOwnPost` checks it beside the edit window (so an edit accepted before the lock still replays) and `deleteOwnPost` before the confirmation and again under the topic lock, refusing with `ValidationException` "This topic is locked. Ask a moderator to change or remove a post."; the menu shows that one note in place of Edit and Delete; `ThreadController` passes `lock_notice` "This topic is locked. You can still react, but replies, edits and deletions are closed." to members it refuses ("…Replies, edits and deletions are closed." when they cannot react), while moderators and guests read the plain sentence. An opening post's retraction is checked before `purgeThread`, not again inside it.

- [x] PHPUnit: the member's edit and delete change nothing and answer beside the post; a board moderator still can; a reaction still counts; a guest reads the plain sentence; after unlocking the member can edit again (`AppThreadNavigationTest`; `AppComposerIntegrityTest`'s locked-owner case now expects the refusal). Browser: U10's second test, JavaScript on and off, both projects.

### Task 8: U15 — the same words for the same things

**Files:** Modify `templates/thread.php`, `templates/partials/thread_watch.php`, `src/Support/UploadLimits.php`, `public/assets/composer.js`, `src/Controller/ModerationController.php`, `resources/icons/catalogue.json` (then `composer build:icon-catalogue`), `COMPOSER.md` §image policy; update the tests that pin "MiB", "Snooze until tomorrow" and "Thread moved/split/merged".

**Interfaces:** "This topic has no visible posts."; the Watch panel's snooze button reads "Til tomorrow" as ADR 0044 chose for the Inbox and Topic tools; `UploadLimits::label()` and the composer's image message say "MB" and "KB" (the byte values are unchanged); Topic tools' messages read "Topic moved.", "Topic already in that board.", "Topic split." and "Topic merged.".

- [x] PHPUnit: `UploadLimits::label(5242880) === '5 MB'`; the Watch panel's button reads "Til tomorrow"; a topic whose posts are all gone says "This topic has no visible posts."; move, split and merge say "Topic". Browser: the specs that pinned the old words (thread-control-hierarchy, gate-a, header-marks, topic-tools, upload-http, admin-appearance-followup). header-marks' wrapped-label case gains a 390 px, 400% size, the only one where the shorter label still wraps.
- [x] Implement, run, commit.

**Decision 7 commit (Newcomer):** `config/config.php` and `TitleService`'s floor say "Newcomer"; COMMUNITY.md §8 follows. A member's own title override is untouched. Below 360px a post's rank chip is clipped (kept for screen readers): at 320 × 667 "Newcomer" no longer fitted beside "Alice Avery", the head took a third line and the opening paragraph ended 1.5px under the collapsed dock (`mobile-board-topic.spec`, mobile boards plan of 6 December); with the clip it ends 7px above, as on Stage 2.

- [x] PHPUnit: `TitleServiceTest` (the floor and the configured ladder start at "Newcomer"; a hand-set "New" stays); a new member's post reads "Newcomer". Browser: U15 rank check (visible at the projects' widths, clipped at 320px); `mobile-board-topic.spec` at 320 and 360 × 667/800.

### Task 9: U16 — Catch me up says what it holds

**Files:** Modify `src/Service/SinceLastReadContextService.php`, `templates/partials/catch_up.php`, CSS; Test `AppThreadNavigationTest` (and the service's existing tests).

**Interfaces:** Excerpts put a space where a paragraph, list item, heading, quote or line break ended and end with "…". The summary reads "First {k} of {n} new replies — names" when it shows fewer than all, otherwise "{n} new reply|replies — names". When Catch me up leads the stream (the first unread reply is on another page) its panel starts with "Start at the first new reply", linking to that reply.

- [x] PHPUnit: an excerpt keeps a space where a block ended (the sanitiser writes a code block flush against its neighbours, so "Lead in:" ran into the code), decodes entities once ("Fish & chips", not "Fish &amp;amp; chips" on the page) and ends a cut with one "…"; 8 unread replies give "First 6 of 8 new replies", 3 give "3 new replies", 1 gives "1 new reply"; the start link appears only away from the divider and points at the first new reply on its page (`AppThreadNavigationTest`; `AppAutomatedContextTest` now reads "1 new reply — Anonymous"). Browser: `thread-navigation.spec.ts` U16, JavaScript on and off, both projects; `thread-unread-landing` and `thread-view-remediation` read the new summary.
- [x] Implement, run, commit.

**Style rules:** `.catch-up` loses its 3px inline-start stripe and its resting shadow for a 1px `--border-hair` border on every side and the `--surface-sunken` tint (a well casts no shadow). `.catch-up-line` wraps to at most two lines (`-webkit-line-clamp: 2`, `text-wrap: pretty`) instead of one cut line. Where the strip is under 32rem wide (a named `catch-up` container), the line takes its own row under the label, indented to the label's start, and Read/Hide keeps the end of the first row. `.catch-up-start` stands above the excerpts at their indent; its link is a 44px target (`--control-min-size`) at `--text-sm`, in the link colour.

### Task 10: records and evidence

- [ ] ADR 0075, CHANGELOG, USER.md where it describes these surfaces, `docs/superpowers/README.md`, evidence README with pictures; full PHPUnit once on the final candidate; related browser specs beside the Stage 2 branch; whole-branch review.

## Deferred and recorded in ADR 0075

- Post times in the member's time zone (U15): members already choose a time zone for the daily digest, but showing every time on every page in it is its own change.
- Folding the header's second row away on scroll (U8): the phone header is open work in #123 and #124.
- Participants in the byline on phones (U8): they already share the byline's row, so folding them in saves no height.
- Screen-reader checks with VoiceOver and NVDA (Stage 3's acceptance): not available in this container.
