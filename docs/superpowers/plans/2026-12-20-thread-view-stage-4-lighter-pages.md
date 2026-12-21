# Thread View Stage 4: Lighter Pages and Small Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish the thread view audit's Stage 4: one reaction palette per topic page instead of two per post (U17), the smaller items (U18), and the two small optional items the owner chose (O3 next unread at a topic's end, O5 lighter repeated chrome).

**Architecture:** The server stops printing a reaction picker into every post. Each post's desktop picker and phone menu hold one link to a new per-post reaction page (`GET /posts/{id}/react`), which is the no-JavaScript path. `thread.php` prints the palette once, in a `<template>`; `app.js` clones it into a post's picker or phone menu when that control is opened. The reaction rules move into one `ReactionService` guard that the page and the toggle share. U18, O3 and O5 are template, controller and CSS changes in the same files.

**Tech Stack:** PHP 8.2 templates and controllers, `public/assets/app.js` (progressive enhancement, no framework), Forum CSS built by `php bin/build-forum-css.php` then `npm run build`, PHPUnit 11 integration tests through `Tests\Support\TestCase`, Playwright specs in `tests/browser`.

**Spec:** the thread view audit (owner's artifact "RetroBoards thread view audit", sections U17, U18, O3, O5 and "Stage 4"), ADR 0074 and ADR 0075 for the controls this stage must keep.

## Global Constraints

- Acceptance (audit, Stage 4): "a 20-post page renders one picker and no more than 3 forms per post, with the no-JavaScript reaction path still working."
- Strict CSP: no inline `<script>` or `<style>`; a `<template>` element is inert markup and allowed.
- Every flow works as server-rendered HTML and forms first (AGENTS.md).
- A post route refuses a post the reader cannot read with `NotFoundException('Post not found.')`, never "Thread not found." (ADR 0075, U9 review fix).
- At 320 x 667 the opening post's first short paragraph still ends above the collapsed reply dock (mobile-board-topic.spec, ADR 0074).
- Navigation links are at least 44px tall (DESIGN.md); the change must not add height to the topic head on phones.
- CSS: edit `resources/forum/application/shell-and-features.css` (layered) or `resources/forum/theme.css` (unlayered), state the rule before editing, then `php bin/build-forum-css.php` and `npm run build`, and commit `public/assets`, `public/assets/dist` and `config/assets.json` with the change.
- ADR 0060 keeps one inline SVG per icon call ("no package, sprite or CDN"). This stage measures what is left after U17 and records it; it does not add a sprite.
- ADR number for this stage: 0076 (0073 is draft PR #124's, 0074 Stage 2's, 0075 Stage 3's).

## Review Focus

1. A reader who reacted from a chip, then opens the picker: the palette shows that reaction pressed (state is read from the post's chips when the palette is filled). Pinned in Task 2's browser test.
2. A palette opened while a reaction request is still pending: the new copies are marked pending too, so a second submit is refused like today. Pinned in Task 2's browser test.
3. Custom emoji reactions (image faces) appear in the template and on the reaction page. Pinned in Task 1 and Task 2's PHPUnit tests.
4. Reactions hidden (the reader's "show reactions" off, `engagement` off, an archived board, a suspended reader): no template and no fallback link; the reaction page refuses all but the first, a display preference that only hides reactions. Pinned in Task 1 and Task 2's PHPUnit tests (the archived case was added after the whole-branch review).
5. Keyboard: Enter or Space on the picker's summary opens a filled palette (the fill runs in the summary's click handler, before the browser opens the disclosure); Escape still closes and returns focus (Stage 1, D4). Pinned in Task 2's browser test.

---

### Task 1: The reaction page and one reaction guard

**Files:**
- Modify: `src/Service/ReactionService.php`, `src/Controller/EngagementController.php`, `src/Core/App.php` (route)
- Create: `templates/post_react.php`
- Test: `tests/Integration/Core/AppReactionTest.php`

**Interfaces:**
- Produces: `ReactionService::assertCanReact(User $user, int $postId): array` (the `findWithContext` row). Throws `NotFoundException('Post not found.')` for a missing, deleted, held or unreadable post (the read gate's refusal is caught and re-thrown with this message), `ForbiddenException('This board is archived and is read-only.')` for an archived board; runs `WriteGate::assertCanWrite` first. `toggle()` calls it.
- Produces: route `GET /posts/{id}/react` to `EngagementController::reactPage`, registered next to the POST route. Template variables: `post`, `author_label`, `excerpt`, `allowed`, `mine`, `reaction_images`, `back_url`.

- [x] **Step 1: Write the failing tests** in `AppReactionTest`:
  - `test_reaction_page_offers_every_allowed_reaction_with_your_own_pressed`: a member who reacted 🔥 gets 200; the page has one form per allowed reaction posting to `/posts/{id}/react`, the 🔥 button has `aria-pressed="true"`, the heading names the author ("React to {name}'s reply"), and a "Back to the post" link points at the post's page and `#p{id}`.
  - `test_reaction_page_masks_an_anonymous_author`: heading is "React to this reply".
  - `test_reaction_page_refuses_like_the_toggle`: guest gets a 302 to `/login?next=`; a post on an unreadable board, a held post and a deleted post each get 404 with "Post not found." and never "Thread not found."; an archived board gets 403; `engagement` off gets 404.
  - `test_reacting_to_a_post_in_an_unreadable_topic_says_post_not_found`: POST `/posts/{id}/react` for an unreadable board's post answers 404 without "Thread not found." (today it leaks the topic).
- [x] **Step 2: Run** `vendor/bin/phpunit tests/Integration/Core/AppReactionTest.php`; expect the new tests to fail (route 405, then the message).
- [x] **Step 3: Implement** the guard, the controller action (requireEngagement, requireUser, guard, my reactions via `ReactionRepository::userReactionsForPosts`, allowed list and images as `ThreadController` builds them, excerpt via `Str::discussionExcerpt`, back URL via `postLocation`), and the template (plain layout card: heading, excerpt, named reaction buttons in one row that wraps, a line "Choosing a reaction you have added removes it.", Back to the post).
- [x] **Step 4: Run** the file; expect PASS.
- [x] **Step 5: Commit.**

### Task 2: One reaction palette per page (U17)

**Files:**
- Modify: `templates/thread.php`, `templates/partials/post_toolbar.php`, `public/assets/app.js`, `resources/forum/application/shell-and-features.css`
- Test: `tests/Integration/Core/AppThreadViewStudyTest.php` (new test), `tests/Integration/Core/AppThreadControlHierarchyTest.php` (grid assertions move to the template), `tests/browser/thread-view-study.spec.ts`, `tests/browser/thread-control-hierarchy.spec.ts`, plus every spec that reads picker buttons before opening a picker (find with `grep -rn "reaction-menu\|post-menu-reactions" tests/browser`).

**Interfaces:**
- Consumes: Task 1's route for the fallback link.
- Produces: `<template data-reaction-palette>` once per page, holding one `form.reaction-form` per allowed reaction with `action=""` and the same button markup the toolbar prints today; each picker container (`.reaction-menu`, `.post-menu-reactions`) carries `data-reaction-post="{id}"` and holds only `<a class="reaction-menu-fallback" href="/posts/{id}/react">Choose a reaction</a>`. In `app.js`, `fillReactionPalette(container)` clones the template, sets each form's action, copies pending and pressed state from the post's other reaction forms, and replaces the fallback; it runs on click of `[data-reaction-picker] > summary` and `[data-post-menu] > summary`, and on `toggle` when a disclosure opens without a click.

- [x] **Step 1: Write the failing PHPUnit test** `test_a_twenty_post_page_prints_one_reaction_palette`: a member reads a 20-reply topic where each reply has one reaction from someone else; the page has exactly one `template[data-reaction-palette]` with one form per allowed reaction (custom emoji included); no `form` inside any `.reaction-menu` or `.post-menu-reactions`; every post's two containers hold a fallback link to `/posts/{id}/react`; forms inside `.post-stream` number no more than 3 per post. Second case: reactions hidden or `engagement` off prints no template and no fallback link. Update the Stage 2 grid assertions in `AppThreadControlHierarchyTest` to read the template and the menu's fallback link.
- [x] **Step 2: Run** both files; expect the new test to fail on the form count.
- [x] **Step 3: Implement** the template, the toolbar change and `fillReactionPalette`. CSS rule (state before editing): the fallback link is a 44px row in either container, shown only without JavaScript or before a fill; the filled palette keeps today's layout.
- [x] **Step 4: Run** PHPUnit; expect PASS. Rebuild CSS and assets.
- [x] **Step 5: Browser tests** in `thread-view-study.spec.ts`: the desktop picker opens with nine reactions in one row (Enter on the summary too), a reaction added from a chip shows pressed in the palette, a palette opened during a pending request refuses a second submit, Escape closes and returns focus; in `thread-control-hierarchy.spec.ts`: the phone menu opens with the named grid first; without JavaScript, both containers link to the reaction page, reacting there returns to the post with "Reaction added.". Fix every related spec that read picker buttons before opening. (Written as the U17 tests in `thread-lighter-pages.spec.ts`. `thread-view-study`, `thread-control-hierarchy`, `conversation-reactions`, `mobile-controls`, `imladris-forum-surfaces` and `thread-navigation` now open a picker or the menu before reading its reactions.)
- [x] **Step 6: Measure** a 20-post page before and after (bytes, forms, SVGs) for ADR 0076.
- [x] **Step 7: Commit.**

### Task 3: Smaller items (U18)

**Files:**
- Modify: `src/Controller/ThreadController.php`, `templates/thread.php`, `resources/forum/application/shell-and-features.css`
- Test: `tests/Integration/Core/AppThreadNavigationTest.php`, `tests/browser/thread-navigation.spec.ts`

**Interfaces:**
- Produces: view variable `op_is_anonymous` (`?bool`: null when the topic has no live opening post), read by the byline in place of the scan over `$posts`.

- [x] **Step 1: Failing tests.** PHPUnit: page 2 of a long topic says "Opened by {name}"; when the opening post was anonymous, page 2 says "Opened by Anonymous" and never the name. Browser (desktop and mobile): the breadcrumb's links and "Back to Discussions" are at least 44px tall and the subheader's height is unchanged; the Living Brief's label link, "Where this came from" and its source links are at least 44px tall; without JavaScript, Topic tools are not on the page until "Topic tools" is followed, the drawer's close link hides them again, and a rejected tag save still shows them; post paragraphs compute `text-wrap-style: pretty`.
- [x] **Step 2: Run;** expect failures.
- [x] **Step 3: Implement.** Controller: one `SELECT is_anonymous FROM posts WHERE thread_id = ? AND is_op = 1 AND is_deleted = 0 LIMIT 1` through a new `PostRepository::openingPostAnonymity(int $threadId): ?bool`, used only when the opening post is not on the page. CSS rules (state before editing): `.forum-subheader .breadcrumb a, .discussion-return` become inline-flex with `min-block-size: 44px` (the subheader is already 44px plus padding, so nothing grows); the brief's three link kinds the same; `html:not(.has-js) .topic-tools-open[data-topic-tools-fallback]` and the drawer's fallback close are shown, and `html:not(.has-js) .topic-tools:not(:target):not([data-topic-tools-error])` is hidden; `.post-body :is(p, li) { text-wrap: pretty; }`. After the whole-branch review the crumbs were kept to one row (`flex-wrap: nowrap`) so that a long board name would not start a second 44px row. The first full evidence run then measured what the plan assumed: with Back to Discussions under them the 44px crumbs made the topic's subheader 22px taller above 760px, the rule reached a tag page's subheader (22px taller at every width), and the brief's fixed -14px margins left its card 6px shorter. Final rules: above 760px and on the topic page only, each crumb gets block padding up to 44px (plus half a pixel against rounding) and an equal negative margin, so the crumbs wrap as before and nothing moves; the brief's label link and Where this came from do the same at every width; the one-row rules are gone. The browser test compares each height with the padding switched off and checks the tag page.
- [x] **Step 4: Run;** expect PASS. Check mobile-board-topic's 320 x 667 test still passes. (It passes alone on a freshly seeded database, as on Stage 3; late in a long batch it fails on both at the same height.)
- [x] **Step 5: Commit.**

### Task 4: A next step at the end of a topic (O3)

Build unless the owner picks "No extras" on the Stage 4 card. (On December 20 the owner chose the two small extras.)

**Files:**
- Modify: `src/Controller/ThreadController.php`, `templates/thread.php`, `resources/forum/application/shell-and-features.css`
- Modify: `src/Repository/PostRepository.php` (`unreadCountForUser(int $userId, int $threadId): int`)
- Test: `tests/Integration/Core/AppThreadNavigationTest.php`, `tests/browser/thread-lighter-pages.spec.ts`

**Interfaces:**
- Produces: view variable `next_step` (`?array{unread:?array{title:string,url:string,new:int}}`), set only on a topic's last page for a signed-in member with `engagement` on; `unread` is null when nothing else is unread. (Built as `next_step` rather than the planned `next_unread`, because "Back to Inbox" shows without an unread topic.)

- [x] **Step 1: Failing tests.** On the last page, after the last post and before Related: "Next unread: {title} ({n} new)" linking to that topic's `?unread=1`, and "Back to Inbox"; the next topic is the newest unread one in the member's Inbox other than this one, and never one the member cannot read; with nothing unread elsewhere only "Back to Inbox" shows; guests and earlier pages show neither.
- [x] **Step 2: Run;** expect failures.
- [x] **Step 3: Implement** with `ThreadUserRepository::inbox($uid, 'unread', 'active', …, 2, 0)` (two rows, so the current topic can be skipped) and a count of live posts after the member's read position for the chosen topic. After the whole-branch review: `ThreadUserRepository::nextUnread()` replaces the Inbox call with the same visibility gate, unread rule and order, selecting only id, title and slug and leaving out the open topic in SQL, since most topic views run it; a test pins muted boards and snoozed topics.
- [x] **Step 4: Run;** expect PASS.
- [x] **Step 5: Commit.**

### Task 5: Lighter repeated chrome (O5)

Build unless the owner picks "No extras". (The owner chose the two small extras.)

**Files:**
- Modify: `templates/thread.php`, `templates/partials/post.php`, `templates/partials/post_toolbar.php` (takes `permalink` from the post), `resources/forum/application/shell-and-features.css`, `tests/browser/thread-navigation-fixture.php` (a grouped topic on Feedback)
- Test: `tests/Integration/Core/AppThreadViewStudyTest.php`, `tests/browser/thread-lighter-pages.spec.ts`

- [x] **Step 1: Failing tests.** A signature shows under the first post by its author on a page and under none of their later posts on that page; each post's time is a link to the post's own address (`/t/{id}-{slug}?page=n#p{id}`); on phones a grouped reply sits closer to the post above it than an ungrouped one (measured gap).
- [x] **Step 2: Run;** expect failures.
- [x] **Step 3: Implement** (signature: `thread.php` tracks authors already signed on this page and passes `show_signature`, and an anonymous post does not use it up; time: wrap `<time>` in `a.post-time-link`, a 24px link to the same address as the menu's Open post link; phones: a grouped reply directly after a post gets a 32px head with the time at its top and its ⋯ rises 12px into the post above's bottom padding; rules stated in the CSS before editing).
- [x] **Step 4: Run;** expect PASS. (PHPUnit passed; the phone measurement passes with the browser evidence in Task 6.)
- [x] **Step 5: Commit.**

### Task 6: Records and checks

- [x] ADR 0076 (what changed, the measurements, the sprite left to ADR 0060 with the numbers, what is deferred), CHANGELOG under [Unreleased], this plan's boxes.
- [x] Evidence: `docs/evidence/thread-view-stage4-2026-12-20/` with pictures from the new browser tests at both projects in light and dark, and a README with the measurements.
- [x] Whole-branch review, then the related browser specs beside Stage 3 and the full PHP suite once on the final candidate. (The related run brought four older specs up to date, `f0f9f5b`; the full suite's two request budgets now allow O3's one query, `fc5159a`.)
