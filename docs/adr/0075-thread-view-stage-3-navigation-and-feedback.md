# ADR 0075 · Thread view Stage 3: finding your place and hearing what happened

Accepted for Stage 3 of the December 9, 2026 thread-view audit of `main` at `03c75eb`, rechecked on the Stage 2 branch (`claude/project-thread-bbkv08` at `9313096`) on December 20, 2026, where every Stage 3 finding still reproduced. Stage 3 is the audit's navigation, feedback and structure: U4–U10, U15 and U16. This record keeps the choices the work made where the audit allowed more than one, and what it leaves for later. Two of the choices are the owner's (the audit's decisions 2 and 7). Each ships on the recommended option in a commit of its own, so either can be dropped without touching the rest. [Plan](../superpowers/plans/2026-12-20-thread-view-stage-3-navigation-feedback.md) · [Evidence](../evidence/thread-view-stage3-2026-12-20/README.md)

## Where the reader is in a long topic (U5)

A topic's pager shows a window instead of every page: pages 1 and N and the open page with its neighbours on a wide screen, pages 1 and N and the open page on a phone, and a page in place of a "…" that would stand for that one page. It stays one row at 390px, opens with "Page n of N", names its chevrons "Previous page" and "Next page" for assistive technology, and is a navigation landmark named "Topic pages". The window is a pure function (`App\Support\PageWindow`) so its edges are unit-tested. Board and list pagers are unchanged.

Under the head's facts, "Page n of N" says where the reader is, with **Jump to first unread** when the first unread reply is on this page (the divider) or a later one (`?unread=1`, which keeps the reading origin and lands on the divider). An earlier page is not offered: drawing this page moves the read position past it. The line shows only in a topic of more than one page, and on page 1 only when it has a jump to offer.

## Headings and Skip to reply (U6)

Each post opens with a visually hidden heading, "Opening post by {author}, {time}" or "Reply by {author}, {time}", with the author masked as everywhere else, and the post is labelled by it, so a screen reader's heading list is the topic. The board rail's "Online" label is a paragraph now, so the topic's title is the page's first heading.

The post's heading is an `h2`, and so is a heading written in a post, which the sanitiser clamps to `h2` or `h3`. A post's own headings therefore stand beside its author heading in the heading list instead of under it. Nesting them would mean changing how stored posts render, so it is left for the screen-reader pass below.

**Skip to reply** follows **Skip to content** when the reader can reply, so the reply box is the second stop from the top of the page instead of 41 Tab presses in. With scripting it opens the reply dock and puts the caret in the editor; without it, it focuses the textarea. It is absent for guests and in a locked topic.

## Saying what an action did (U7)

A reaction sent without scripting, a saved edit and a posted reply return to the post's anchor (`#p{id}`, unchanged) and say what happened inside that post: "Reaction added." or "Reaction removed.", "Changes saved." and "Reply posted.". A replayed edit keeps "This correction was accepted earlier." and a held reply its moderation notice. A scripted reaction tells assistive technology the same words.

With scripting the message takes focus. Without it the browser lands on the post's anchor, and browsers do not run `autofocus` on a page reached by a fragment, so the message is in view but not focused. The anchor is kept because Stage 1's links and the composer already return there.

## The reply box folds away at any width (U4)

**Minimize** shows wherever the reply dock does, at every width and in the Inbox reading pane. Escape in the reply editor folds the box and keeps the draft, as Minimize does. Escape inside a popover still closes only the popover, and Messages, which has no Minimize, keeps Escape as leaving the editor.

From 861px an expanded dock is capped at `max(40dvh, 23rem)`, with the draft scrolling inside it: 368px of a 1440 × 900 window, where it was 381px with a short draft and unbounded with a long one. 40dvh alone left the rich editor two lines at 1280 × 800 beside its controls; 23rem keeps about four. The live preview gives way first. A draft notice (an account copy that differs from this tab's, or a sync message) asks the writer to choose, so it keeps its own scroll box and the draft gives way to it; squeezed to nothing, its buttons sat under the dock's controls. **Expand** still gives a draft the whole window.

## The opening post's first lines on a phone (U8)

A topic's tags follow its opening post at every width, before its poll and brief, and lead the stream on later pages. At 390 × 664 a two-line title with tags left no line of the opening post above the reply box; now three lines show.

The audit's other two ideas for that screen are deferred. Folding the header's second row away on scroll touches the phone header, which open pull requests #123 and #124 are changing. Folding the participants into the byline saves no height: Stage 2 already put them on the byline's row.

## Mark unread from here (U9)

A post's ⋯ menu offers **Mark unread from here** after **Copy link** to signed-in readers when engagement is on. It moves the reader's existing read position to the live post just before this one, in the `(created_at, id)` order the rest of the read model uses; from the opening post the whole topic reads as unread. It is a plain form post, so it works without scripting, and it is not behind the write gate, because reading state is not.

It returns to where the topic was opened from: the Discussions or tag view, or the board page at the topic's row. The message stands in that row ("Topic marked unread from Arwen’s reply.", "Topic marked unread from that reply." when the author is anonymous, or "Topic marked unread." from the opening post), and at the top of any page that does not list the topic. A post the reader cannot see (pending, deleted, in another topic or on a board they cannot read) is a 404 that changes nothing and says "Post not found." every time, so the answer never tells the reader which topic a hidden post is in. The topic, board and target post are locked for the read gate and cursor update so concurrent removals or moves cannot invalidate that decision. The audit's mock-up said **Mark unread**; "from here" says which posts become unread.

## A locked topic says so once (U10)

A locked topic's head shows the **Locked** chip and drops a status that asks for replies (**Open**, **Needs answer**), which is the contradiction the audit captured (A10). A settled status (**Solved**, **Decision made**, **Archived**) stays beside it, as [ADR 0072](0072-icons-in-place-of-repeated-words.md)'s header shows it, and so does **View answer**. This narrows the audit's "hide the workflow status while locked" to that contradiction: a locked, solved topic still says it is solved. Topic lists and Topic tools keep the stored status: a locked topic that needs an answer still shows **Needs answer** in its row, beside its lock mark.

Under the head's facts a lock mark and one sentence say what the lock means, and the same sentence stands where the reply box would be. Guests and moderators read "This topic is locked. It is not accepting replies."; the reply refusal reads the same.

## Owner decision 2: reactions only in a locked topic

The audit found that a lock stopped only replies: members could still react, edit and delete, including deleting their own locked topic when nobody else had replied. Its recommendation was edits and deletions inside the board's edit window. The owner's card recommended reactions only, because boards have no edit window by default, so that rule would have left most locked topics fully editable, and a lock should keep the record as the moderators left it.

In a locked topic a member may react. Their edits and deletions are refused with "This topic is locked. Ask a moderator to change or remove a post.", beside the post with the typed text kept. A reply's deletion or whole-topic retraction is checked again under the topic and board locks. A retraction must also find the same opening post and no other member's live or held posts among the locked rows. Global moderators and the board's own moderators can still edit and delete. The post's menu shows that sentence where **Edit** and **Delete** stood, and members who are refused read "This topic is locked. You can still react, but replies, edits and deletions are closed." in the notices ("…Replies, edits and deletions are closed." where they cannot react). An edit accepted before the lock still replays as accepted.

The decision covers posts, which is what the owner's card asked about. What can be done to the topic itself in a locked topic is unchanged: its opener and moderators can still change its tags and status and accept or clear an answer, polls can still be added and closed, and members can still vote. Whether a lock should also freeze those is a question for the owner, not part of this stage.

This is the recommended option, shipped in its own commit. Dropping it restores editing and deleting in locked topics, and the notices return to the plain sentence.

## The same words for the same things (U15)

The page says topic where it said thread: "This topic has no visible posts.", and Topic tools' "Topic moved.", "Topic already in that board.", "Topic split." and "Topic merged.". The Watch panel's snooze is **Til tomorrow**, the label [ADR 0044](0044-inbox-control-and-snooze-polish.md) chose for the Inbox and that Topic tools uses, which supersedes the **Snooze until tomorrow** of [ADR 0074](0074-thread-view-stage-2-control-hierarchy.md); its confirmation still reads "Topic snoozed until tomorrow.". Upload limits read "5 MB" and "512 KB" instead of "5 MiB" and "512 KiB"; the byte values are unchanged.

Post times stay in UTC. Members already choose a time zone for the daily digest, but showing every time on every page in it is a feature of its own and is not part of this stage.

## Owner decision 7: the first rank is Newcomer

The first cosmetic rank is **Newcomer** where it was **New**, which sat beside the "New since you last read" divider and could read as a new post. The ladder is Newcomer, Member, Regular, Veteran and Legend (COMMUNITY.md §8). A title an administrator set by hand, "New" included, is left alone.

Below 360px a post's rank chip is clipped, not removed, so assistive technology still reads it. At 320 × 667 "Newcomer" no longer fitted beside an author's name, the post's head took a third line and the opening paragraph ended 1.5px under the collapsed reply dock, which the mobile boards plan of December 6 keeps it above. With the chip clipped it ends 7px above, as on Stage 2.

This is the recommended option, shipped in its own commit. Dropping it restores "New" and the chip below 360px.

## Catch me up says what it holds (U16)

The summary counts what it lists: "First 6 of 220 new replies — Glorfindel, Lindir, Arwen, Elrond, then Erestor" when the list stops short, so the names read as the first six rather than the latest, and "3 new replies — …" or "1 new reply — …" otherwise. Excerpts keep a space where a paragraph, list item, heading, quote, code block or line break ended (the sanitiser writes a code block flush against its neighbours, so "Lead in:" ran into the code), decode entities once so the page shows "Fish & chips" and not "Fish &amp; chips", and end a cut with one "…".

Where the strip leads the stream because the first new reply is on another page, its panel starts with **Start at the first new reply**. The audit asked for a link to the divider; the link goes to the reply itself, on its page. When that page comes before this one, drawing this page has already moved the read position past it, so it no longer draws a divider, while the reply's anchor works either way. At the divider the strip has no such link: the reader is already there.

The strip is a quiet well: a hairline border on every side and the sunken surface, in place of the 3px gold stripe down its start edge and the resting shadow. Its summary wraps to two lines instead of cutting the names off, and where the strip is narrower than 32rem the summary takes its own row under the label. The seeded ledger topic's 68-character summary is whole in two lines at 320, 360 and 390px; a longer one ends in an ellipsis on its second line. Where the strip leads the stream, the first post starts 16px below it, as at the divider since Stage 1 (D5): with 2px between them, a hovered post's toolbar covered the strip's lower edge.

## Copy

New or changed member-facing strings: "Topic pages", "Page n of N", "Previous page", "Next page", **Jump to first unread**, "Opening post by {author}, {time}", "Reply by {author}, {time}", **Skip to reply**, "Reaction added.", "Reaction removed.", "Changes saved.", "Reply posted.", **Mark unread from here**, "Topic marked unread.", "Topic marked unread from {author}’s reply.", "Topic marked unread from that reply.", "This topic is locked. It is not accepting replies.", "This topic is locked. You can still react, but replies, edits and deletions are closed.", "This topic is locked. Replies, edits and deletions are closed.", "This topic is locked. Ask a moderator to change or remove a post.", "This topic has no visible posts.", "Topic moved.", "Topic already in that board.", "Topic split.", "Topic merged.", **Til tomorrow** in the Watch panel, "5 MB", "512 KB", **Newcomer**, "First {k} of {n} new replies", "{n} new reply", "{n} new replies" and **Start at the first new reply**.

## Deferred and noted

- **Time zones (U15).** Post times stay in UTC, as above.
- **The phone header (U8).** Folding its second row away on scroll waits for #123 and #124, and the participants stay where Stage 2 put them.
- **Screen readers.** The headings, landmarks, focus moves and announcements are checked in the DOM and the browser (PHPUnit and `thread-navigation.spec.ts`). VoiceOver and NVDA, which the audit's Stage 3 acceptance names, are not available in the container this work ran in, so a pass with each is still owed. It should also judge the heading levels in posts (U6).
- **Locked topics beyond posts.** Tags, status, accepted answers and polls still change in a locked topic (owner decision 2, above).
- Browser specs that also fail on the Stage 2 branch in this container are listed in the evidence README, beside the comparison that shows what fails only on this branch.
