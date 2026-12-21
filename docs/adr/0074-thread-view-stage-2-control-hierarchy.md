# ADR 0074 · Thread view Stage 2: one home for each control

Accepted for Stage 2 of the December 9, 2026 thread-view audit of `main` at `03c75eb`, rechecked against `main` at `595908a` on December 20, 2026, where every Stage 2 finding still reproduced. Stage 2 is the audit's control hierarchy: U1–U3 and U11–U14. This record keeps the choices the work made where the audit allowed more than one, and the earlier decisions it revises. Three of the choices are the owner's (the audit's decisions 3 and 6, and the visible unit U11 asks for). Each ships on the recommended option in a commit of its own, so any one can be dropped without touching the rest. [Plan](../superpowers/plans/2026-12-20-thread-view-stage-2-control-hierarchy.md) · [Evidence](../evidence/thread-view-stage2-2026-12-20/README.md)

## Star and Watch in the topic head (U1)

A topic's head holds **Star**, **Watch** and **Topic tools** in that order at every width. **Watch** is one native disclosure whose summary states the reader's setting in words: "Watching · every reply", "Watching · daily digest" or "Not watching", with a bell or a bell with a line through it. Where notifications are off but topic workflow is on, it says "Shown in Inbox" or "Hidden from Inbox" instead. The panel holds the three frequencies as one-click forms (**Every reply**, **Daily digest**, **Off**), a line stating the channels ("In-app on · Email off"), **Edit delivery channels**, and, where workflow is on and the account can write, **Snooze until tomorrow** and the **Show in Inbox** switch. The panel is a popover with scripting on or off, stays inside the controls row at any text size and closes on Escape or an outside click, returning focus to the control.

Frequency is set in one place. The channel editor carries the frequency as a hidden field, so the second frequency select the drawer had is gone, and so are the drawer's **Star** and its **Your watch** section. Topic tools keeps status, tags, the brief and author management. On phones its label reads **Tools**; its accessible name stays "Topic tools".

**Star** toggles in place with scripting: the same POST goes by `fetch`, the control flips from the answer and the head announces "Topic starred." or "Star removed.". A failed request falls back to the form post. Every form in the head (Star, the three frequencies, the channel editor, snooze and the Inbox switch) reports beside the head, in a focusable scoped slot, and a page loaded before this change that still returns to the drawer lands there too. The messages state the setting and promise no delivery, because which notices arrive also depends on the channels. Daily digest only batches email: in-app notices still arrive with each reply. When Email is off for the topic, the panel says "The daily digest is sent by email, and Email is off for this topic.", and so does the confirmation of a choice or channel save that leaves the watch on Daily with Email off, because the panel is closed after the redirect. The snooze confirmation now reads "until", not "til".

This supersedes the watch tail release 3 of [ADR 0072](0072-icons-in-place-of-repeated-words.md#release-3-topic-and-board-headers) gave **Topic tools** (a bell before Instant or Daily, a crossed bell for Off): the Watch control carries the bell and the words now. It also removes the theme's phone rule that hid the star form and the watch tail, so the phone head shows the reader's star and watch state.

### Phone widths

At 768px and below the controls take a row of their own, and the participants disclosure moves to the end of the byline's line. The three controls share that row at 360px wide ("Starred", "Not watching" and "Tools": 331 of 332px with Larger icons). From 360px up the phone head is one 22px line taller than `main`'s. Stage 3's U8 (participants folded into the byline) can win that line back.

Below 360px the labelled row cannot share a line with anything, and at 320 × 667 it took two lines of its own. The head grew 100px and pushed the opening post's first paragraph under the collapsed reply dock, which the mobile boards plan of December 6 promises it clears (`mobile-board-topic.spec.ts` pins it, and `main` had 7px to spare). There Star and Watch show their marks without their words. Each word is clipped, not removed, so the controls keep their names ("Star" or "Starred", "Not watching" or "Watching every reply"), and the marks already carry the state in their shape: an outline or filled star, a bell or a crossed bell. Each is a 44px square, and **Tools** keeps its word. The head is then `main`'s height at 320px.

## Accepting an answer once, changing it on purpose (U3)

A labelled **Accept answer** is offered only while the topic has no accepted answer. Afterwards the topic author's or a moderator's ⋯ menu on another eligible reply offers **Change accepted answer**, which opens a confirmation in the menu, as Delete does: **Make this the accepted answer?** It replaces the current one. **Change answer** and **Keep current answer**. Only **Change answer** sends `replace=1`, and the server refuses a change without it before writing anything: a page rendered before the first accept, a double submit or a crafted POST leaves the answer and its reputation bonus where they were, and says "Nothing changed. This topic already has an accepted answer. To replace it, choose Change accepted answer in this reply’s menu." beside that reply.

The outcome stands beside the reply: "Marked as the answer." or "Accepted answer changed.", with **Undo** for the member who made the change, for ten minutes. Undo of a first accept clears it ("Cleared the accepted answer.", the wording Topic tools already used); Undo of a change restores the answer it replaced ("Previous answer restored.") and reports beside the reply the member was reading. Undo is one step, never a chain.

Undo means what the server recorded. It is offered only when the topic's newest solved or unsolved audit row is the viewer's own accept, is under ten minutes old, set the current answer, and replaced an answer that could still be accepted. The same rule is checked again when Undo is sent. The form names that audit row (`undo_of`), and `SolvedAnswerService` refuses it, under the topic lock, unless the row is still the newest, the member's own and inside the window, its answer is the current one and the Undo restores what it replaced. A tab left open, a second click, or a change someone else made since leaves the answer as it stands and says "Nothing changed. Undo works for ten minutes, and only until the answer changes again." beside the reply the Undo came from. With scripting, **Change answer** and **Undo** also post once.

Known limits, not changed here:

- Undo does not take back the notice the accept sent. The answer's author keeps "marked as the answer" in their Inbox, and the instant email if one was queued; undoing a change notifies the earlier answer's author again. Clearing an answer has always behaved this way, but Undo makes accept-then-retract a designed path. A follow-up can withdraw the unread notice and an unsent email when an Undo succeeds.
- The Problem Solver badge stays after an Undo. Recognition is permanent by design (`SolvedAnswerService::unmark`).
- The delete confirmation keeps its own `data-post-delete` and `data-post-delete-keep` hooks rather than also taking the new `data-post-confirm` pair; `app.js` reads both sets.

## Reporting a post (U13)

The report form names its post: "Report Glorfindel’s reply", "Report Erestor’s opening post", or "Report this reply" when the author is anonymous, so a masked author is never named. It quotes the post's own first words (quoted passages dropped, spoilers masked, 160 characters) and says who receives it: "Your report goes to the people who moderate this board. It is never shown on the topic." That sentence also describes the submit button. "The people who moderate this board" includes site administrators, who moderate every board. The audit asked whether the author is told; nothing tells them, and the form does not promise otherwise.

While the member's own report on a post is open or claimed, the post's menu reads **Reported** where **Report** stood and the form is not offered again. That is the window `ReportRepository` already deduplicates on. A handled report brings the form back.

## One ordered post menu, quiet at rest (U2, U12, U14)

The audit's decision 4, that on touch screens a post's actions live in its ⋯ menu, was never written down. This record keeps it and gives the menu one order: a **React** group first (a named group, no second disclosure, so reacting takes two taps), then **Quote**, **Copy link**, **Edit** and the accept items, then, after a separator, **Report** or **Reported**, **Remove** and **Delete**. Delete no longer sits beside the reactions. On the member's own post the pill offers **Edit** in Quote's place, and Quote becomes a menu row. The audit's mock-up also showed **Mark unread**; it arrives with Stage 3's read-state work (U9).

With a mouse and scripting, the resting pill draws no border, fill or shadow, so ⋯ reads as a muted glyph. Hovering the post, focusing inside it or opening its menu brings the pill back. Touch screens and pages without JavaScript keep the pill as it was.

Reaction chips rest on a `--border-strong` edge (4.76:1 on white, about 5.9:1 on the dark surface), up from 1.49:1. The reader's own reaction keeps its tint and `--accent-2` border and adds an inset 1px ring, a 2px edge that does not change the chip's size, plus semibold text, also while the chip has focus. The audit suggested a filled icon or a check. A filled mark would mark the nine built-in reactions but not a custom emoji's image, so the chosen state would look different from chip to chip, and a check would give the check another meaning where U11 asks to keep it for the answered state. The edge and the weight read the same on every chip and do not rely on colour.

## Owner decision 3: reaction names on the phone

In the phone's ⋯ menu each reaction is a tile with its name under its mark: three tiles to a row at default text, fewer as text grows, never a sideways scroll, each at least 44px both ways. That restores what [ADR 0050](0050-thread-mobile-recovery-and-reading.md) says a picker shows, which `03c75eb` had reduced to names for assistive technology only. Chips under a post keep their phone look (mark and count, the name in the button's accessible name).

This is the recommended option, shipped in its own commit. Dropping it brings back the icon grid with clipped names, and then ADR 0050 needs amending to match.

## Owner decision 6: plain reaction names

Three reactions get familiar names: 🔥 **Kindled** becomes **Fire**, 💯 **Seconded** becomes **Agree** and 👀 **Illuminating** becomes **Insightful**. Only the names shown change. Stored emoji, `reaction_events`, counts and every past reaction are untouched, and the artwork is unchanged (U11's note that 👀 is drawn as a light bulb is not addressed here). This is the recommended option, shipped in its own commit.

## The word "reputation" (U11)

The number under each post author's avatar now says what it counts: the word **reputation** sits under it in the label face, `--text-faint` (6.3:1 on white, about 8:1 on the dark surface), at `max(var(--text-floor), .5rem)` with `line-height: 1.2`. Its tooltip and accessible name read "4,242 reputation"; the hidden label used to say "commends". This revises row 10 of [ADR 0030](0030-imladris-thread-view-remediation.md), which dropped the printed caption and kept the unit to the accessible name. That row's reasons were a word repeated on every post and a 48px rail that could not hold it. The rail and grouped-reply spacer now use `max(48px, 8ch)` to allow for differences in system fonts. The star beside the number means three things on one screen (U11), which a phone reader cannot settle by hovering. It does not reopen decision 5: the reputation figure keeps [ADR 0036](0036-one-topic-row-and-one-star.md)'s commend star.

Below 360px the word is not drawn. At 320 × 667 it made the opening post's author column one line taller and put the first paragraph 11px under the collapsed reply dock, which the mobile boards plan of December 6 keeps it above. The tooltip and accessible name still say "{n} reputation" there.

The original browser measurements with a 7ch rail showed the 71px column held the 67px label, and at 200% text its 141px held the 134px label. Review in Windows Chromium found the label extended past the rail by 2.05px at default text and 4.09px at 200% text. The shared 8ch rail and spacer allow more room while keeping the grouped replies aligned. On a 390px phone each post with a number grows 17.7px; from 320 to 359px posts keep `main`'s height. At 200% text the word is wider than 35% of a phone's post, so the phone post grid's first track remains `fit-content(max(35%, 5rem))`, which gives the label room to stay whole.

This is the recommended option, shipped in its own commit. If the owner keeps the star and number alone, the visible word goes and the tooltip and accessible name keep "{n} reputation".

## Copy

New or changed member-facing strings: **Accept answer**, **Change accepted answer**, "Make this the accepted answer? It replaces the current one.", **Change answer**, **Keep current answer**, "Marked as the answer.", "Accepted answer changed.", "Previous answer restored.", "Cleared the accepted answer.", **Undo**, the two "Nothing changed." refusals above, **Watching**, **Not watching**, **Every reply**, **Daily digest**, **Off**, "Watching this topic: every reply.", "Watching this topic: daily digest.", "Not watching this topic.", "Delivery channels saved.", "Both channels are off, so you’re not watching this topic.", "The daily digest is sent by email, and Email is off for this topic.", "Topic starred.", "Star removed.", "Topic snoozed until tomorrow.", **Tools**, **React**, **Reported**, the three report headings and the report audience sentence, and the reaction names **Fire**, **Agree** and **Insightful**.

## Deferred and noted

- **Time zones (U15).** Post times stay in UTC. The member time zone preference USER.md describes is a feature of its own and is not part of this stage. Stage 3's wording pass takes the rest of U15, including one snooze label: the Inbox still says **Til tomorrow** where the Watch panel says **Snooze until tomorrow**.
- **Settings wording.** `/settings/notifications` still names the frequencies Instant, Daily and Off, and the frequency error still says "Choose Instant, Daily, or Off." A follow-up can bring them to **Every reply**, **Daily digest** and **Off**.
- **Hover fills in the head.** The three head pills show no hover fill: the theme's unlayered pill background outranks hover rules in the `application` layer. That was already true of Star and Topic tools, and of `.btn-secondary` across the product. Changing it is a visual change beyond this stage.
- **Locked topics and the "New" rank** are Stage 3, after the owner's decisions 2 and 7.
- Browser specs that also fail on `main` in this container are listed in the evidence README, beside the comparison that shows nothing failing only on this branch.
