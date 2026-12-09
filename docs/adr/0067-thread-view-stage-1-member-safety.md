# ADR 0067 · Thread view Stage 1 member safety and layout

Accepted for Stage 1 of the December 9, 2026 thread-view audit of `main` at `03c75eb`. Stage 1 fixes the ten confirmed defects, D1–D10. This record keeps the choices the fixes made where the audit allowed more than one, and the earlier decisions they revise. The usability findings (U1–U18), the optional work (O1–O5) and the audit's decisions 2–7 are out of scope. [Plan](../superpowers/plans/2026-12-08-thread-view-stage-1-defects.md) · [Evidence](../evidence/thread-view-stage1-2026-12-08/README.md)

## Deleting asks first (D1, D8)

Delete in a post's ⋯ menu opens an inline confirmation: **Delete this reply? You can't undo this.**, with **Delete reply** and **Keep it**. The opening post of a topic nobody else has joined says **Delete this topic?** instead. The confirmation is a native `<details>`, so the two steps also hold without JavaScript, like a moderator's Remove. **Keep it** and Escape close the menu and return focus to ⋯. The server enforces the step as well. `PostingService::deleteOwnPost()` refuses a request without `confirm=1`, changes nothing and says so beside the post.

This follows the audit's decision 1: confirm now, and consider Undo later. Undo would need a delayed, cancellable delete on the server; a confirmation needs nothing new there.

After a delete, the reader returns to the page that held the reply, or to the new last page when the reply was alone on its page. The feedback stands where the reply was, in the scoped flash slot, and takes focus.

An open post menu or reaction picker now stacks at the popover tier (`--z-chrome` + 2). On the last posts of a page it runs down into the sticky reply dock (`--z-chrome` − 1), which painted over it and took the clicks meant for the confirmation, with or without JavaScript. The touch layout keeps its fixed menu above the dock.

## Discarding a draft (D2)

**Discard** sits on its own line beneath the composer’s save status. It clears the editor and moves focus to **Undo** beside **Draft discarded**. For ten seconds the browser and server still hold their saved copies. Undo restores the editor text and fields. The window gives members a way to recover from an accidental click while keeping Discard a single action.

Expiry, new input, or leaving the page commits the discard. The browser clears the saved copy when it matched the editor at the start of the window and still has the same stored bytes. The server clears by row ID and revision. A newer revision stays available through the draft conflict controls. Navigation uses a keepalive request when a revision is known. If navigation interrupts an autosave response, the same tab can retry when the composer next loads that exact save. The server-rendered `/drafts` page offers its regular discard form when JavaScript is off.

## Quoting a post (D3)

Quote puts only the quoted author's own words under their name. When the reader has selected text inside that post's body, the selection is the excerpt. Otherwise the excerpt is the post's text without the passages it quotes from others, up to 200 characters. It ends at the last sentence or paragraph inside that budget when that keeps at least two fifths of it, and otherwise at the last whole word, followed by an ellipsis. Paragraph breaks survive. Markdown is escaped only where Markdown would read it, so the plain editor shows no stray backslashes. The quote is inserted through the active editor's adapter.

## Reaction picker (D4)

The desktop picker shows all nine reactions at once in a three-by-three grid, each with its name. The audit suggested one row of icons with names in tooltips. Names stay visible here because ADR 0050 keeps them visible on the phone and a name in a tooltip can't be read on touch or at a glance. A pick now adds the reaction in place, like the chips and the phone picker: the picker closes and focus moves to the chip, or to **Add a reaction** when the pick removed the last one. Escape and a click outside close the picker. Without JavaScript the picker still posts its form.

## Landing on unread replies (D5)

`?unread=1` lands on the **New since you last read** divider (`#first-unread`), not on the post below it. The page's scroll padding then sets the divider clear of the sticky bar. When the first unread reply is on the page, **Catch me up** stands right after the divider. Otherwise it still leads the stream and links to the pages that hold the replies. Its wording and content are unchanged; U16 is deferred.

## Topic head and post toolbar (D6, D9, D10)

This revises row 4 of ADR 0030. The facts row was `flex-wrap: nowrap` on purpose, so the byline elided rather than push the controls onto a second line. It still lost the reply count at every desktop width. The row now wraps at every width: the byline and roster have the first line, and **Star** and **Topic tools** take a row of their own, so the byline is never cut short.

The **Star** pill draws the outline star until the topic is starred and the filled star once it is, as ADR 0036 records for the star and as the inbox star already did.

On hover-capable layouts a grouped reply's toolbar rises into the 18px gap the post above leaves, and the grouped reply's time row holds the rest. Neither the resting ⋯ nor the revealed toolbar covers text from 1024 to 1920px.

## Editing a post in place (D7)

An open edit form takes the width of the post column. The topic’s reply dock is hidden while the editor is open. **Save changes** is visible next to **Cancel**, which closes the edit and returns focus to the post menu. A failed save still reopens the form with its rejected text. Without JavaScript the **Edit** summary opens and closes the form and **Save changes** submits normally. The wiki editor uses its own **Save wiki edit** label. The moderator’s Remove disclosure keeps its reason and submit controls visible.

## Noted, not changed

- A moderator's Remove still returns to the first page of the topic.
- A moderator deleting their own reply sees **You can't undo this.**, although their view keeps a restorable stub.
- The deleted stub a moderator sees reads **Removed by a moderator** even when the author deleted their own reply.
- `tests/browser/thread-view-study.spec.ts` expects one attach control in the reply dock. The dock has drawn two since December 6 (`df120c11`), so that assertion fails on `main` as well.
- The nested phone reaction picker still fails the existing touch interaction tests in `conversation-reactions.spec.ts`. The Stage 1 picker work applies to the desktop control.
