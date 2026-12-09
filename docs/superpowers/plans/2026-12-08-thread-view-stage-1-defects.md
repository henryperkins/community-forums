# Thread view Stage 1 defects (D1–D10) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the ten confirmed thread-view defects from the 9 December 2026 member audit (Stage 1) without changing any recorded decision as a side effect.

**Architecture:** Server-rendered PHP templates stay the source of every control; `app.js` and `composer.js` only enhance them. Destructive actions gain a native two-step disclosure (and a server-side `confirm` gate); the composer defers its discard behind an Undo window; layout fixes live in `resources/forum/application/shell-and-features.css` and are rebuilt with `composer build:forum` then `npm run build`.

**Tech Stack:** PHP 8.2+ (no framework), MariaDB, vanilla JS (progressive enhancement), PHPUnit, Playwright.

**Spec:** `retroboards-thread-view-audit.md` (audit of `main` at `03c75eb`, 9 Dec 2026; supplied to the session, not committed) — sections D1–D10 and "Stage 1 · Safety and correctness". Constraints from `AGENTS.md`, ADR 0030, ADR 0036, ADR 0050, ADR 0051 and `docs/superpowers/specs/2026-07-12-thread-view-study-design.md`.

## Global Constraints

- Every flow works without JavaScript; scripts enhance server-rendered forms only.
- Strict CSP: no inline `<script>`, `<style>` or `style=` attributes.
- Generated CSS is never hand-edited: edit `resources/forum/`, run `composer build:forum`, then `npm run build`.
- Copy: "Delete this reply? You can't undo this." / "Delete reply" / "Delete topic" / "Keep it" / "Reply deleted." / "Save changes".
- Keep ADR 0036's single commend-star glyph; keep ADR 0050's phone reaction names; a desktop picker keeps visible names.
- Browser evidence: both Playwright projects (desktop 1280×800, mobile 390×844), light and dark; composer work in both editors.

## Review Focus

- A stale page (or crafted POST) that posts the old one-click delete form must delete nothing — pinned by the PHPUnit "no confirm" test.
- Navigating away inside the Undo window must still discard the draft (both copies) — pinned in `thread-member-safety.spec.ts`.
- A selection that lies inside a nested blockquote must not be quoted under the outer author — pinned in `composer-shell.spec.ts`.
- Deleting the only reply on the last page must land on the new last page, not a 404 or page 1 — pinned in `AppPostingTest`.
- Toggling a reaction off from the desktop picker removes its chip in place and returns focus to Add a reaction — pinned in `thread-view-study.spec.ts`.

---

### Task 1: D1 + D8 — confirmed delete that returns to the reader's place

**Files:** Modify `templates/partials/post_toolbar.php`, `templates/thread.php`, `src/Controller/PostController.php`, `src/Service/PostingService.php`, `public/assets/app.js`, `resources/forum/application/shell-and-features.css`; Create `tests/browser/thread-member-safety-fixture.php`, `tests/browser/thread-member-safety.spec.ts`; Test `tests/Integration/Core/AppPostingTest.php`, `tests/Integration/Core/AppThreadViewStudyTest.php` (+ owner-delete callers that now pass `confirm=1`).

**Interfaces:** Produces `PostingService::deleteOwnPost(User $user, int $postId, bool $confirmed): array` (throws `ValidationException` keyed `confirm` when unconfirmed, after the write-gate/ownership/archive checks); scoped flash target `post-gap-{nextPostId}` or `post-gap-end`, anchor `#post-delete-feedback`; markup `details.post-delete-confirm[data-post-delete]` inside `[data-post-menu]` with `button[name=confirm][value=1]` and `[data-post-delete-keep]`.

- [ ] PHPUnit: owner delete without `confirm` leaves the post and redirects to its page; with `confirm=1` on page 3 redirects to `?page=3#post-delete-feedback` and renders "Reply deleted." in the scoped slot; deleting the last post of the last page lands on the new last page; menu renders the confirmation copy.
- [ ] Playwright: Delete opens the confirmation and submits nothing; Keep it and Escape close it and focus ⋯; Delete reply on page 3 lands on page 3 with the focused message.
- [ ] Implement, rebuild CSS, run both, commit.

### Task 2: D2 — Discard with Undo

**Files:** Modify `public/assets/composer.js` (`buildDiscard`, `wireDrafts`), `templates/partials/composer_shell.php` (discard slot), CSS; Test `tests/browser/thread-member-safety.spec.ts`, update `server-drafts.spec.ts`, `composer-shell.spec.ts`, `member-surfaces.spec.ts`, `community-inbox-theme.spec.ts`.

**Interfaces:** `[data-composer-discard-slot]` holds the Discard button apart from the `[data-composer-draft-slot]` status; the status reads "Draft discarded" with an Undo button for 10 s; `form._rbDiscardWindow.commit()` ends it early.

- [ ] Playwright (both editors): Discard empties the editor, server and local copies survive; Undo restores text and fields; after the window both copies are gone; leaving the page inside the window discards both.
- [ ] Implement (commit on expiry, new input, `pagehide` with `keepalive`, composer destroy; pause while Undo is hovered or focused), update the old "immediately removes" assertions, commit.

### Task 3: D3 — attributed quote excerpt

**Files:** Modify `public/assets/app.js` (quote handler); Test `tests/browser/composer-shell.spec.ts`.

**Interfaces:** `quoteExcerpt(post: Element, selection: Selection|null): string` — the post's own text with `blockquote` removed, the selection when it lies inside that post's `.post-body`, cut at a sentence end or word boundary (≤ 240 characters by default, ≤ 600 for a selection), paragraphs kept as quoted lines, escaping only what changes Markdown meaning.

- [ ] Playwright (both editors): quoting Glorfindel never inserts Erestor's sentence; a selection inside Arwen's post is quoted; the cut ends on a whole word; no `\.` in the plain editor.
- [ ] Implement, run, commit.

### Task 4: D4 — desktop reaction picker

**Files:** Modify `public/assets/app.js`, CSS; Test `tests/browser/thread-view-study.spec.ts`.

- [ ] Playwright (desktop, 1280/1440/1920): all nine options visible without scrolling; Escape and outside click close and restore focus; a pick updates in place (no navigation), closes the picker and focuses the new chip.
- [ ] Implement (labelled 3×3 grid; route `.reaction-add` through the fetch handler), run, commit.

### Task 5: D5 — unread landing

**Files:** Modify `src/Controller/ThreadController.php` (redirect anchor), `templates/partials/post.php`, `templates/thread.php` (Catch me up at the divider), CSS; Create `tests/browser/thread-unread-landing.spec.ts`; Test `AppThreadViewStudyTest`.

- [ ] PHPUnit: `?unread=1` redirects to `#first-unread`; Catch me up renders after the divider when the first unread post is on the page.
- [ ] Playwright (both projects): divider wholly below the sticky header with ≥ 8px gap; Catch me up directly under it.
- [ ] Implement, run, commit.

### Task 6: D6, D9, D10 — thread chrome

**Files:** Modify `templates/partials/star_toggle.php`, CSS; Test `thread-view-remediation.spec.ts`, `AppThreadViewStudyTest`.

- [ ] Run the existing byline test and record the failure; extend it to 1024/1280/1366/1440/1600/1920 (byline unelided).
- [ ] PHPUnit: unstarred pill icon carries `is-outline`; starred does not.
- [ ] Playwright: the resting and hovered toolbar never intersects post text, grouped posts included, at 1024–1920.
- [ ] Implement (actions on their own row; outline star; space reserved under the toolbar on grouped posts), run, commit.

### Task 7: D7 — inline edit

**Files:** Modify `templates/partials/post_toolbar.php`, `templates/partials/composer_shell.php` (label always shown for edit), CSS; Test `tests/browser/composer-expansion.spec.ts`.

- [ ] Playwright (both editors, both projects): edit form ≥ 95% of the post column; reply dock hidden while editing and back after Cancel; "Save changes" visible text beside Cancel.
- [ ] Implement, run, commit.

### Task 8: Evidence and release contract

- [ ] Both Playwright projects, light and dark, both editors for composer specs; before/after screenshots under `docs/evidence/thread-view-stage1-2026-12-08/`; ADR recording the D2/D4/D6 choices; `CHANGELOG.md` entry; `composer test` once (Integration then Unit, sequentially); push; draft PR.
