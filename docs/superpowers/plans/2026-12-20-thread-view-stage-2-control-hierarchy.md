# Thread view Stage 2 control hierarchy (U1–U3, U11–U14) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every thread-view control one home at every width, as Stage 2 of the 9 December 2026 member audit asks: Star and Watch in the topic head, one ordered post menu on touch, and an accepted answer that cannot be replaced by a stray click.

**Architecture:** Server-rendered PHP templates stay the source of every control and every state; `app.js` only enhances them. New confirmations are native disclosures backed by a server-side gate (`replace=1`), as Stage 1's delete was. Feedback moves beside the control that caused it through the scoped flash slots. Styles live in `resources/forum/application/shell-and-features.css` and `resources/forum/theme.css` and are rebuilt with `composer build:forum` then `npm run build`.

**Tech Stack:** PHP 8.2+ (no framework), MariaDB, vanilla JS (progressive enhancement), PHPUnit, Playwright.

**Spec:** `retroboards-thread-view-audit.md` (audit of `main` at `03c75eb`, 9 Dec 2026; the owner's private document, not committed) — findings U1–U3 and U11–U14, the control-hierarchy table, mock-ups M1, M4 and M5, and "Stage 2 · Control hierarchy". Rechecked against `main` at `595908a` on 20 Dec 2026: every Stage 2 finding still reproduces. Constraints from `AGENTS.md`, ADR 0036, ADR 0050, ADR 0051, ADR 0067 and ADR 0072. Decisions and deferrals: [ADR 0073](../../adr/0073-thread-view-stage-2-control-hierarchy.md).

## Global Constraints

- Every flow works without JavaScript; scripts enhance server-rendered forms only. No GET mutates state.
- Strict CSP: no inline `<script>`, `<style>` or `style=` attributes.
- Generated CSS is never hand-edited: edit `resources/forum/`, run `composer build:forum`, then `npm run build`. New rules are token-first.
- Touch targets stay at `--control-min-size` (44px); small text stays at `max(var(--text-floor), …)`; labels are sentence case.
- Copy: "Accept answer" / "Change accepted answer" / "Make this the accepted answer?" / "Change answer" / "Keep current answer" / "Marked as the answer." / "Accepted answer changed." / "Undo" / "Watching" / "Not watching" / "Every reply" / "Daily digest" / "Off" / "Topic starred." / "Star removed." / "Reported".
- Keep ADR 0036's single commend-star glyph (owner decision 5 is not reopened here); stored reaction emoji, `reaction_events` and `users.reputation` are untouched.
- Three items wait on owner answers and ship on the recommended option, each in its own commit so it can be dropped: phone reaction names first in the menu (decision 3), plain names for three reactions (decision 6), and the word "reputation" (U11).
- Browser evidence: both Playwright projects (desktop 1280×800, mobile 390×844), light and dark, plus 1440×900 where the audit measured; a no-JavaScript pass for each new control.

## Review Focus

- A stale page, a double click or a crafted POST that accepts a second reply without `replace=1` must change nothing — pinned in `AppThreadControlHierarchyTest`.
- Undo must mean what the server recorded, not what a cookie or URL claims: a forged flash target shows no Undo unless the viewer's own accept is the newest solved change inside ten minutes — pinned in `AppThreadControlHierarchyTest`.
- A report excerpt must never carry another author's quoted words, a spoiler's text or markup, and an anonymous post's heading must not name its author — pinned in `AppThreadControlHierarchyTest` (the excerpt is `Str::discussionExcerpt`, already covered by its own unit tests).
- A member whose account cannot write still sees their watch state and can turn a topic watch off, as today — pinned in `AppThreadControlHierarchyTest`.
- With scripting off (or before enhancement) Star, Watch and Accept answer still work as plain forms, and a rejected channel save reopens the Watch panel with the error and the typed state — pinned in `thread-control-hierarchy.spec.ts`.

---

### Task 1: U3 — accept answer once, change it on purpose, undo it

**Files:** Modify `src/Service/SolvedAnswerService.php`, `src/Controller/SolvedController.php`, `src/Controller/ThreadController.php`, `src/Repository/ModerationLogRepository.php`, `templates/partials/flash.php`, `templates/partials/post.php`, `templates/partials/post_toolbar.php`, `templates/thread.php`, `public/assets/app.js`, CSS; Create `tests/Integration/Core/AppThreadControlHierarchyTest.php`; update callers that replace an answer (they now send `replace=1`).

**Interfaces:** Produces `SolvedAnswerService::mark(User $actor, int $threadId, int $postId, bool $replace = false): string` returning `SolvedAnswerService::ACCEPTED`, `CHANGED` or `UNCHANGED`, throwing `ValidationException` keyed `replace` when another reply is accepted and `$replace` is false (after the write gate, authority and candidate checks); `SolvedAnswerService::undoFor(User $actor, int $threadId, ?int $acceptedPostId): ?array` (`array{restore: ?int}`; `UNDO_WINDOW_SECONDS = 600`); `ModerationLogRepository::latestSolvedChange(int $threadId): ?array` (row plus `age_seconds`). Scoped flash target and anchor `post-accept-feedback-{postId}`; view data `accept_undo` (`array{post_id:int, restore:?int}|null`); `partials/flash` accepts `flash_action` (`array{action:string, label:string, fields:array<string,string|int>}`). Markup: `form.post-toolbar-accept` with a labelled button; `details.post-menu-confirm[data-post-confirm]` with `button[name=replace][value=1]` and `[data-post-confirm-keep]` (the delete confirmation gains the same two hooks and keeps its own).

- [ ] PHPUnit: first accept succeeds and lands at `#post-accept-feedback-{id}` with "Marked as the answer." and an Undo form posting `/t/{id}/unaccept`; a second reply's accept without `replace` leaves the answer and shows the refusal beside that reply; with `replace=1` it changes, lands beside the new answer and offers Undo posting `/posts/{previous}/accept` with `replace=1`; Undo restores the earlier state and shows no second Undo; another member's or an expired (older than ten minutes) accept shows no Undo; the pill shows "Accept answer" only while no answer is accepted and "Change accepted answer" only on other eligible replies afterwards.
- [ ] Implement, run the focused tests, commit.

**Style rules (stated before editing; `application` layer, tokens only):**
- `.post-toolbar-labelled` is the pill's labelled action: content width, `gap: var(--space-1)`, `padding-inline: var(--space-3)`, label type at `max(var(--text-floor), var(--text-sm))`, weight 600, no wrap; its height stays `--control-min-size`.
- Where the enhanced pill reveals its other controls as 44px squares, `.post-toolbar-accept` takes its content's width instead.
- `.post-menu-confirm` shares the delete confirmation's summary row, marker removal and widened popover; `.post-confirm-panel`, `.post-confirm-question` and `.post-confirm-actions` share `.post-delete-panel`, `.post-delete-question` and `.post-delete-actions`. The separator above Delete stays Delete's.
- A scoped message that carries an action is a wrapping flex row with no block padding of its own: `.flash-message` keeps `var(--space-2)` above and below, `.flash-action` holds the link-styled button in the message's colour, underlined, at the theme's 44px minimum height. One line stays as tall as a plain flash.
- Feedback scoped to a post (`.post-main > [data-thread-feedback]`) keeps `scroll-margin-block-start: var(--space-12)`, so landing on it leaves the post's author row in view above the message.

### Task 2: U13 — a report form that names its post

**Files:** Modify `src/Repository/ReportRepository.php`, `src/Controller/ThreadController.php`, `templates/partials/post.php`, `templates/partials/post_toolbar.php`, `templates/thread.php`, CSS; Test `AppThreadControlHierarchyTest`.

**Interfaces:** Consumes `Str::discussionExcerpt(string $html): string` (the post's own words: quotes dropped, spoilers masked, 160 characters). Produces `ReportRepository::openPostIdsFor(int $reporterId, array $postIds): array` (`list<int>` of posts with an `open` or `triaged` report by that member); view data `reported_post_ids` (`array<int,true>`); post partial param `reported` (bool). Markup: `.post-report-head` holding `strong.post-report-title#post-report-title-{id}` and Close, `blockquote.post-report-excerpt`, `p.post-report-audience#post-report-audience-{id}`, the form named by the title (`aria-labelledby`) and its submit described by the audience sentence, and `p.post-menu-note.post-menu-reported` in the menu. The title is a `strong`, as the edit form's is: the theme's unlayered `h2` size would outrank an `application` rule.

- [ ] PHPUnit: the form heads "Report {author}’s reply" (or "opening post"), an anonymous post's "Report this reply", carries the excerpt without quoted text, and states who receives it; after a report the menu shows "Reported", the form is gone and a second POST still creates nothing; a resolved report brings the form back.
- [ ] Implement, run, commit.

**Style rules (stated before editing; `application` layer, tokens only):**
- `.post-report-head` is one row: the title takes the free width and wraps, Close stays at the inline end with its 44px minimum target and drops the bottom margin it carries where it stands alone (the remove form keeps `.post-disclosure-close` as it is).
- `.post-report-title` is label type at `--text-size-body`, weight 600, `--text-strong`, with `overflow-wrap: anywhere` so a long display name cannot widen the post.
- `.post-report-excerpt` is a quotation: no browser margins, `var(--space-1)` above, `padding-inline-start: var(--space-3)` behind a `2px` inline-start rule in `--border-strong`, `--text-body` at `max(var(--text-floor), var(--text-sm))`, line height 1.45, `overflow-wrap: anywhere`.
- `.post-report-audience` is supporting text: `--text-muted` at the same small size, `var(--space-2)` above and `var(--space-3)` below, so the first field keeps its distance.
- `.post-menu-reported` is a menu row that does nothing: the rows' flex, gap and padding so its flag and word line up with the rows around it, `--text-muted`, no hover state, and on the touch layout the rows' 44px height so the list keeps its rhythm.

### Task 3: U1 — Star and Watch in the topic head

**Files:** Create `templates/partials/thread_watch.php`; Modify `templates/thread.php`, `templates/partials/thread_tools.php`, `templates/partials/star_toggle.php`, `src/Controller/SubscriptionController.php`, `src/Controller/ThreadWorkflowController.php`, `src/Controller/EngagementController.php`, `public/assets/app.js`, CSS; Create `tests/browser/thread-control-hierarchy-fixture.php`, `tests/browser/thread-control-hierarchy.spec.ts`; update `AppHeaderMarksTest`, `AppImladrisFidelityTest`, `AppNotificationPreferencesRepairTest`, `header-marks.spec.ts`, `thread-view-remediation.spec.ts`, `thread-view-study.spec.ts`, `topic-tools.spec.ts`, `mobile-board-topic.spec.ts`, `gate-a.spec.ts`, `docs/runbooks/topic_workflow.md`.

**Interfaces:** Head order Star, Watch, Topic tools at every width. `details.thread-watch[data-thread-watch]` with `summary.thread-watch-open` ("Watching" + `.thread-watch-detail` " · every reply" / " · daily digest", or "Not watching"; where notifications are off and workflow is on it states Inbox visibility) and `.thread-watch-panel` holding: the three one-click frequency forms (`intent=frequency`), the channel line while watching, a "Delivery channels" disclosure with the two switches and "Save channels" (no second frequency control: the form posts the current frequency as a hidden field), then "Snooze until tomorrow" and the Show in Inbox switch. Scoped flash target and anchor `topic-head-feedback-{threadId}`; the legacy `#topic-tools-{id}` return is still accepted. Messages: "Watching this topic. You’ll be notified of every reply." / "Watching this topic. Replies arrive in your daily digest." / "Not watching this topic." / "Delivery channels saved." The drawer loses its Star button and "Your watch" section; the Topic tools button loses its watch tail and reads "Tools" at ≤ 768px (accessible name unchanged). On phones the byline folds the participants disclosure onto its line so the three controls share one row.

- [ ] PHPUnit: head renders Star, Watch and Topic tools; the drawer has neither Star nor a frequency control; each frequency form lands on `#topic-head-feedback-{id}` with its message; a rejected channel save re-renders 422 with the Watch panel open; a read-only account sees its state and only "Off" enabled on a topic watch.
- [ ] Playwright (both projects): Watch opens and closes (outside click, Escape, focus returns), a choice updates the label, Star toggles in place with an announcement and no navigation; no-JavaScript: all three work as forms.
- [ ] Implement, rebuild CSS, run both, commit.

### Task 4: U2, U12, U14 — one ordered post menu, quiet at rest

**Files:** Modify `templates/partials/post_toolbar.php`, `templates/partials/post.php`, `public/assets/app.js`, CSS; Test `AppThreadControlHierarchyTest`, `thread-control-hierarchy.spec.ts`; update `thread-view-study.spec.ts`, `conversation-reactions.spec.ts`, `mobile-controls.spec.ts`, `thread-mobile-recovery.spec.ts`, `gate-a.spec.ts`, `fluent-icon-gaps.spec.ts`, `AppThreadViewStudyTest`.

**Interfaces:** Menu order: `.post-menu-touch.post-menu-react` (eyebrow "React", named 3-column grid, no nested disclosure), Quote, Copy link, Edit, accept items, staff items, then after a separator Report or "Reported", Remove, Delete. (The audit's "Mark unread" row arrives with Stage 3's navigation work.) Own posts: the pill carries `button.post-toolbar-button[data-post-disclosure-open="post-edit-{id}"]` (name "Edit") in Quote's place and Quote becomes a menu row. Fine pointers: the resting pill has no border, fill or shadow and returns on hover, focus or an open menu. Reaction chips: resting border `--border-strong`; `.reaction-on` adds an inset ring (a 2px border in forced colours) and semibold text.

- [ ] PHPUnit: DOM order of the menu for a member, an author and a moderator; own post has Edit in the pill and Quote in the menu.
- [ ] Playwright: phone menu shows nine named reactions first and reacting from it closes the menu and updates the chip; desktop resting pill computes a transparent border and no shadow, and shows both on hover and keyboard focus; chip borders reach 3:1 in light and dark.
- [ ] Implement, rebuild CSS, run both, commit.

### Task 5: Owner-decision items (separate commits)

**Files:** `src/Service/ReactionService.php` (labels), tests that name the three reactions; `templates/partials/post.php`, CSS for the reputation unit.

**Interfaces:** `ReactionService::LABELS` reads Fire, Agree and Insightful for 🔥, 💯 and 👀 (keys unchanged). The regard block's accessible name and tooltip read "{n} reputation"; the visible unit follows what fits the avatar rail at default and 200% text (measured in the browser, recorded in ADR 0073).

- [ ] Change, run the tests that name them, commit each separately.

### Task 6: Evidence and release contract

- [ ] `composer build:forum`, `npm run build`, `php bin/build-forum-css.php --check`, `npm run check:assets`, `npm run test:assets`; rerun `composer build:icon-catalogue` if a file starts or stops drawing an icon.
- [ ] Full `vendor/bin/phpunit` once on the final candidate; focused Playwright for the touched specs in both projects, compared with `main` where a spec already fails there.
- [ ] Screenshots and a README under `docs/evidence/thread-view-stage2-2026-12-20/`; ADR 0073; `CHANGELOG.md`; this index; an unanchored code review before the pull request.
