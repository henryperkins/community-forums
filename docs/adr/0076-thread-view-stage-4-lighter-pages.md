# ADR 0076 · Thread view Stage 4: lighter topic pages and small fixes

Accepted for Stage 4 of the December 9, 2026 thread-view audit of `main` at `03c75eb`, rechecked on the Stage 3 branch on December 20, 2026, where every Stage 4 finding still reproduced. Stage 4 is the audit's page weight (U17), its smaller items (U18) and the optional enhancements O1–O5. The owner was offered three ways to take the optional ones: the two small extras (O3, a next step at the end of a topic, and O5, lighter repeated chrome), all five, or none, and on December 20, 2026 chose the two small extras. This stage ships them, each in a commit of its own, so either can be dropped without touching the rest. [Plan](../superpowers/plans/2026-12-20-thread-view-stage-4-lighter-pages.md) · [Evidence](../evidence/thread-view-stage4-2026-12-20/README.md)

## One reaction palette per page (U17)

The audit measured a 20-post page at about 630 KB of HTML with 391 forms, each carrying a CSRF token, and 567 inline SVG icons, because every post printed its reaction picker twice: nine forms in the desktop picker and nine in the phone menu.

The topic page now prints the reactions once, in a `<template data-reaction-palette>` after the stream: one form per reaction, with no action, each with the reader's CSRF token. A post's desktop picker and its phone menu hold only a link, **Choose a reaction**, to the post's reaction page (below), and carry the post's id in `data-reaction-post`. When the picker or the menu opens, `app.js` copies the palette in, points each form at the post, and marks the reactions the reader already gave, or has on its way, from the chips under the post. The copy stays for later openings. Copying happens before the browser opens the disclosure, so focus and keyboard order are what they were: Enter on the picker opens it with the reactions in place, and Escape closes it and returns focus. A post's chips under its text are unchanged, and so is how a reaction is sent and shown.

The template appears only where a picker would: for a signed-in member who can write, on a board that is not archived, with engagement on and reactions shown. A page without it holds no reaction link either.

Measured on page 2 of the browser fixture's long topic (20 posts), signed in as a member, on the Stage 3 branch and on this one:

| A 20-post topic page | Before (Stage 3) | After |
|---|---|---|
| HTML | 648 KB | 269 KB |
| HTML, gzip | 24.0 KB | 18.4 KB |
| Forms, each with a CSRF token | 410 | 59, nine of them in the palette |
| Most forms in one post | 20 | 2 |
| Inline SVG icons | 587 | 236 |

The repeated forms compressed well, so the saving on the wire is about a quarter; the browser now parses less than half the markup and builds a seventh of the forms.

**The reaction page.** `GET /posts/{id}/react` is the no-JavaScript path and the target of every picker's link. Its heading says whose post it is ("React to Arwen’s reply", "React to this reply" where the author is anonymous, "React to your reply" on the reader's own), it quotes the post's first words, and it offers the same reactions as named 44px buttons, with the reader's own pressed, a note that choosing one again removes it, and **Back to the post**. A choice posts to the existing toggle, which returns to the post and says "Reaction added." or "Reaction removed." there (U7, [ADR 0075](0075-thread-view-stage-3-navigation-and-feedback.md#saying-what-an-action-did-u7)).

The page and the toggle share one guard, `ReactionService::assertCanReact`: the account must be able to write, the post must be live (not deleted or held), the reader must be able to read its board, and the board must not be archived. A post the reader cannot read is "Post not found." from both. The toggle used to answer "Thread not found." there, which confirmed the post existed; it now follows the rule Mark unread follows.

**Archived boards.** An archived board refuses every reaction with "This board is archived and is read-only.", yet before this stage it still offered the picker, and every choice in it failed. It now offers no picker, no palette and no link (`can_react` in `ThreadController`, the reader's write gate on a board that is not archived). Reactions already given still show under each post, as before.

**No icon sprite.** The audit also suggested drawing repeated icons from one SVG sprite. [ADR 0060](0060-fluent-system-icons-and-icon-size.md) chose one inline SVG per icon and no sprite, so a sprite would supersede it. Most of the repeated icons were the pickers' own, which are gone (see the table), so the sprite is left out of this stage.

## Smaller items (U18)

- **44px links that keep their rows.** On a screen wider than 760px a topic's crumbs, **Forum index** and the board, are 45px targets; on a phone the board's crumb, the only one shown, was already a 44px row, and **Back to Discussions** was already 44px tall. The Living Brief's label link and **Where this came from** are 45px targets at every width, and its source links are 44px rows. Each crumb and the brief's two links get block padding up to 44px, and half a pixel more so that rounding never leaves 43.98px, and give exactly that back with a negative margin. Nothing moves: the topic's, a board's and a tag's subheaders and the brief's card are as tall as on Stage 3 at 390, 900, 1024 and 1280px, and a long board name wraps as before. Where **Back to Discussions** or **Back to tag** has its own row under the crumbs, its 44px box is drawn after them and keeps the part the two boxes share, so a crumb answers clicks over 30px of height there (22px before) and over its whole 45px elsewhere. The rule is the topic page's own; other pages' crumbs are as they were. The source list, which opens on request, grows with its 44px rows. The browser evidence measures the subheader, the tag page's subheader and the brief's card with the padding switched off.
- **Topic tools stay closed without JavaScript.** Without JavaScript on a screen wider than 768px, Topic tools rendered open, 568px tall above the first post. They are now closed at every width until the head's link opens them (`#topic-tools-{id}`), and the panel's own link closes them.
- **Every page names the opener.** The byline said "Opened by …" only on the page that held the opening post, because it read the opener's anonymity from that post. The controller now reads it from the opening post wherever it is (`PostRepository::openingPostAnonymity`), so page 2 says "Opened by Anonymous · " or "Opened by Arwen · " like page 1, and never names an anonymous opener.
- **Prose wraps "pretty".** Paragraphs and list items in posts use `text-wrap: pretty`, so a paragraph no longer ends on a single word where the browser can avoid it. Other formatted text (messages, previews, the Living Brief) keeps its own wrapping.

## A next step at the end of a topic (O3)

A topic's last page now ends, after its pager and before **Related**, with **Next unread: {title} ({n} new)** and **Back to Inbox**, for a signed-in member while engagement is on. The next topic is the one at the top of the member's Unread view in the Inbox, other than the open topic. `ThreadUserRepository::nextUnread` builds its query from the Inbox's own read gate, unread rule (muted boards and snoozes included) and order (pinned first, then latest activity), so the link never offers a topic the Inbox would not list, and it reads only a title and an address: a one-page topic's only page is its last, so most topic views by a member run it. That is one query, which the request budgets in `AppRequestPerformanceTest` now allow (52 for a member's topic view, from 51). It links to the topic's `?unread=1`, which lands on its first new post. The count is the live posts after the member's read position, or every live post when they have none (never opened, or marked unread from the start); a count of zero is left out.

With nothing else unread only **Back to Inbox** shows. Guests and earlier pages show neither. Both links are 44px tall, and on a narrow screen only the title shortens, so "Next unread:" and the count always read whole. The row draws the same rule above it as **Related** and shares it when **Related** follows.

## Lighter repeated chrome (O5)

- **A signature once per author on a page.** A signature shows under an author's first signed post on a page and under none of their later posts there; the next page starts again. An anonymous post shows no signature and does not use up its author's one: a missing signature under their next named post would point back at the anonymous one.
- **The time is the post's link.** Each post's time links to the post's own address (`/t/{id}-{slug}?page=n#p{id}`, without `?page` on page 1), the address the menu's **Open post link** already copies. It is a secondary link inside the byline, so it meets the 24px minimum without making the byline taller; the 44px goal stays with the post's controls. That address carries the reader's own page size, as **Open post link** always has; `/posts/{id}` resolves a post's page for any reader and could replace both later.
- **Tighter same-author runs on phones.** Below 861px a reply that continues the post right above it (the same author within ten minutes, already shown without a repeated name and picture) had a 44px row holding only its time and ⋯. That row is now 32px with the time at its top, and the ⋯ keeps its 44px by rising 12px into the bottom padding of the post above, the move D10 makes on desktop with 18px. The reply starts 12px closer to the post it continues and never overlaps it. Where a divider or notice stands between the two posts there is no padding to rise into, and an accepted answer above is a card whose edge the ⋯ would cover, so in both cases the row stays as it was.

## Not in this stage

- **O1** (shortcuts inside a topic), **O2** (marking posts read as they scroll into view) and **O4** (the preview beside the editor on wide screens) stay recorded as ideas, as the owner chose. O2 would change unread counts in the Inbox, the larger shift of the three.
- An icon sprite (above).
- Pointing each post's time and **Open post link** at `/posts/{id}`, so a copied address finds the post whatever the next reader's page size (O5, above).

## Checks

- `thread-lighter-pages.spec.ts`: 21 passed and 1 skipped (the phone-only grouped reply on desktop) in light and in dark, each on a freshly seeded database.
- 34 related spec files beside Stage 3's final run: nothing fails only on Stage 4. Four older specs read markup this stage changes on purpose (the reaction copies a post printed up front, Topic tools open without JavaScript on a wide screen) and were brought up to date in `f0f9f5b`.
- Full PHPUnit on the application candidate: 4,147 tests, one skipped by design. Its two failures were request budgets one query short for O3's lookup; `fc5159a` allows that query.
- Generated CSS, asset manifest and icon catalogue current; all 35 `npm run test:assets` checks pass.

Details are in the [evidence README](../evidence/thread-view-stage4-2026-12-20/README.md).
