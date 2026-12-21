# ADR 0076 · Thread view Stage 4: lighter topic pages and small fixes

Accepted for Stage 4 of the December 9, 2026 thread-view audit of `main` at `03c75eb`, rechecked on the Stage 3 branch on December 20, 2026, where every Stage 4 finding still reproduced. Stage 4 is the audit's page weight (U17), its smaller items (U18) and the optional enhancements O1–O5. The owner was offered three ways to take the optional ones: the two small extras (O3, a next step at the end of a topic, and O5, lighter repeated chrome), all five, or none, and on December 20, 2026 chose the two small extras. This stage ships them, each in a commit of its own, so either can be dropped without touching the rest. [Plan](../superpowers/plans/2026-12-20-thread-view-stage-4-lighter-pages.md) · [Evidence](../evidence/thread-view-stage4-2026-12-20/README.md)

## One reaction palette per page (U17)

The audit measured a 20-post page at about 630 KB of HTML with 391 forms, each carrying a CSRF token, and 567 inline SVG icons, because every post printed its reaction picker twice: nine forms in the desktop picker and nine in the phone menu.

The topic prints one inert `<template data-reaction-palette>` and one hidden POST form with the reader's CSRF token. Each existing chip is a submit button whose `form` points at that shared form, whose `formaction` identifies the post, and whose name and value supply the emoji. Only the chosen button contributes its value. The desktop and touch **Accept answer** controls likewise share their own form per eligible reply.

Each unopened picker holds a **Choose a reaction** link. When it opens, `app.js` copies the template, sets the post-specific targets, and copies pressed and pending state from that post. The enhanced submit handler takes the action and value from the submitter and sends the shared token. A pending toggle locks only that post and emoji, including copies opened during the request. The native path remains usable with JavaScript off.

A signed-in reader needs engagement enabled, reactions visible, write access, an unarchived board and the board access required by `ReactionService::assertCanReact`. An assigned moderator can read a private board without qualifying for reactions. A topic lock alone still permits them. Readers who can see counts but cannot react get static counts without reactor names. Retired custom emoji also keep their counts without a submit button. The picker still shows at most 50 custom choices. Its lookup also returns any other enabled custom reactions visible on the page so their existing buttons work even when they fall outside the picker.

On page 2 of the long-topic fixture, the Paging Reader saw 51 forms, including one reaction form, and 236 inline icons across 20 posts. A separate kernel test gives all 20 posts three distinct reactions including a custom emoji. Each ordinary reader's article stays within the three-form budget. Staff, editing and other contextual controls can add unrelated forms. The [measurements](../evidence/thread-view-stage4-2026-12-20/README.md#measurements) separate the original PR from the follow-up.

**The reaction page.** `GET /posts/{id}/react` offers the same reactions as named 44px submit buttons in a single native form. It masks anonymous authors, shows the reader's choices and quotes the opening words. If cached HTML is blank, Markdown is rendered in memory before extracting the spoiler-safe excerpt. A zero-minimum grid track and wrapping text keep long tokens inside the viewport.

The page and toggle share `ReactionService::assertCanReact` and return "Post not found." for inaccessible posts. **Back to the post** and the native POST redirect use the same location calculation, including the reader's page size. A live target on the first page even with deleted stubs must still be on page one without them. Only later targets need the moderation check to choose the correct stream. Feedback appears beside the target post ([ADR 0075](0075-thread-view-stage-3-navigation-and-feedback.md#saying-what-an-action-did-u7)).

**No icon sprite.** The audit also suggested drawing repeated icons from one SVG sprite. [ADR 0060](0060-fluent-system-icons-and-icon-size.md) chose one inline SVG per icon and no sprite, so a sprite would supersede it. Most of the repeated icons were the pickers' own, which are gone (see the table), so the sprite is left out of this stage.

## Smaller items (U18)

- **44px links that keep their rows.** On a screen wider than 760px a topic's crumbs, **Forum index** and the board, are 45px targets; on a phone the board's crumb, the only one shown, was already a 44px row, and **Back to Discussions** was already 44px tall. The Living Brief's label link and **Where this came from** are 45px targets at every width, and its source links are 44px rows. Each crumb and the brief's two links get block padding up to 44px, and half a pixel more so that rounding never leaves 43.98px, and give exactly that back with a negative margin. Nothing moves: the topic's, a board's and a tag's subheaders and the brief's card are as tall as on Stage 3 at 390, 900, 1024 and 1280px, and a long board name wraps as before. Where **Back to Discussions** or **Back to tag** has its own row under the crumbs, its 44px box is drawn after them and keeps the part the two boxes share, so a crumb answers clicks over 30px of height there (22px before) and over its whole 45px elsewhere. The rule is the topic page's own; other pages' crumbs are as they were. The source list, which opens on request, grows with its 44px rows. The browser evidence measures the subheader, the tag page's subheader and the brief's card with the padding switched off.
- **Topic tools stay closed without JavaScript.** Without JavaScript on a screen wider than 768px, Topic tools rendered open, 568px tall above the first post. They are now closed at every width until the head's link opens them (`#topic-tools-{id}`), and the panel's own link closes them.
- **Every page names the opener.** The byline said "Opened by …" only on the page that held the opening post, because it read the opener's anonymity from that post. The controller now reads it from the opening post wherever it is (`PostRepository::openingPostAnonymity`), so page 2 says "Opened by Anonymous · " or "Opened by Arwen · " like page 1, and never names an anonymous opener.
- **Prose wraps "pretty".** Paragraphs and list items in posts use `text-wrap: pretty`, so a paragraph no longer ends on a single word where the browser can avoid it. Other formatted text (messages, previews, the Living Brief) keeps its own wrapping.

## A next step at the end of a topic (O3)

The last page offers **Next unread** and **Back to Inbox** before **Related** for a signed-in member with engagement enabled. The next link opens the first new post via `?unread=1`. Only the Inbox link appears when the queue is empty.

`ThreadUserRepository::nextUnread` uses the Inbox's board visibility, mute, snooze, unread and ordering rules, excluding the open topic. The query limits the candidates to one before counting its live posts. The count follows creation time and then post ID. Missing, invalid and cleared cursors count all live posts. A zero count is omitted. The request budgets remain 52 queries on the first member visit and 56 with unread context, including when the next link appears.

Both links have a minimum height of 44px. With space for the label and count, the title can shorten. When the row is at most 20rem wide, all three parts flow together so enlarged text has room to wrap.

## Lighter repeated chrome (O5)

- **A signature once per author on a page.** A signature shows under an author's first signed post on a page and under none of their later posts there; the next page starts again. An anonymous post shows no signature and does not use up its author's one: a missing signature under their next named post would point back at the anonymous one.
- **The time is the post's link.** Each post's time links to the post's own address (`/t/{id}-{slug}?page=n#p{id}`, without `?page` on page 1), the address the menu's **Open post link** already copies. It is a secondary link inside the byline, so it meets the 24px minimum without making the byline taller; the 44px goal stays with the post's controls. That address carries the reader's own page size, as **Open post link** always has; `/posts/{id}` resolves a post's page for any reader and could replace both later.
- **Tighter same-author runs on phones.** Below 861px a reply that continues the post right above it (the same author within ten minutes, already shown without a repeated name and picture) had a 44px row holding only its time and ⋯. That row is now 32px with the time at its top, and the ⋯ keeps its 44px by rising 12px into the bottom padding of the post above, the move D10 makes on desktop with 18px. The reply starts 12px closer to the post it continues and never overlaps it. Where a divider or notice stands between the two posts there is no padding to rise into, and an accepted answer above is a card whose edge the ⋯ would cover, so in both cases the row stays as it was.

## Not in this stage

- **O1** (shortcuts inside a topic), **O2** (marking posts read as they scroll into view) and **O4** (the preview beside the editor on wide screens) stay recorded as ideas, as the owner chose. O2 would change unread counts in the Inbox, the larger shift of the three.
- An icon sprite (above).
- Pointing each post's time and **Open post link** at `/posts/{id}`, so a copied address finds the post whatever the next reader's page size (O5, above).

## Checks

The review follow-up covers both native and enhanced reactions, the ordinary reader's form budget, private and archived boards, staff pagination, missing render caches and populated unread queues. The focused browser checks include the narrow layouts at 200% text and long unbroken excerpts. The original comparison with Stage 3 is preserved separately.

Details are in the [evidence README](../evidence/thread-view-stage4-2026-12-20/README.md).
