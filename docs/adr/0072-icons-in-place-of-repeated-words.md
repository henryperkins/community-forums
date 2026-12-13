# ADR 0072 · Marks in place of repeated words

Proposed on 2026-12-13 for release 1, the topic rows, and accepted when that release merges. The owner chose the scope, "Lists, navigation and menus", on 2026-12-12; the rules below are the design's. Releases 2 to 4 (navigation and menus, topic and board headers, the operator console) add to this record as they land. [Design](../superpowers/specs/2026-12-12-icons-in-place-of-text-design.md) · [Release 1 plan](../superpowers/plans/2026-12-12-icons-in-place-of-text-release-1.md) · [Evidence](../evidence/icons-in-place-of-text-release-1/README.md)

## The rule

1. **One mark per idea.** An idea has one mark, drawn the same wherever it appears. Marks come from the registry under a name for their job ([ADR 0060](0060-fluent-system-icons-and-icon-size.md) item 3).
2. **A repeated count or time is a mark and a number.** `2 replies` becomes the replies mark and `2`; `15 minutes ago` becomes `15m`. The noun and the long time stay in the markup for a screen reader, once. The full date stays in the time's `title`.
3. **A workflow state keeps its word and gains its mark** inside its pill. Colour never carries a state alone.
4. **A mark everyone knows may stand alone in a list**: pin, lock, star. It is named for a screen reader (`role="img"`, `aria-label`, `title`), and the topic's own page prints its word.
5. **Nothing is printed twice for a breakpoint.** A phone regroups the same elements with `display: contents` and a grid.

## Release 1: topic rows

Every presentation of `partials/thread_row` that a page renders: Discussions and tag pages, board pages and the Inbox.

| Before | After |
|---|---|
| `2 replies` | The replies mark (Comment) and `2`. The noun is clipped from sight. |
| `15 minutes ago` | `now`, `{n}m`, `{n}h`, `{n}d`, `{n}w`, `{n}mo` or `{n}y`, from `short_datetime()`. The long form is read out and the full UTC date is the tooltip. |
| `by Alice Avery` | `Alice Avery`. "by" is read out. |
| A Discussions or tag-page board name, told from the author by that "by" | The board's `#` before its name, as the Inbox, the breadcrumbs and the board headers print it, so the board is not read as the author on a wide screen. |
| Pinned and Locked as words or pills | The pin and the lock after the title's last word, in every list. |
| Solved, Needs answer, Decision and Archived pills | The same word after its mark: `solved`, `needs-answer` (Question Circle), `decision` (Gavel), `archived` (Archive). |
| The Inbox reason pill | The same words and tones after the reason's mark: `mention`, `reply`, `bell`, `number-symbol`, `tag` or `assigned` (Person Arrow Right). |
| The Inbox reason "Starred by you" | No pill. The filled star at the row's end says it. |

On a phone each row closes with one line: the author on the left, the count and the time on the right. Discussions does this to 767 px, board rows to 680 px and Inbox rows to 760 px, where those layouts already broke. An Inbox row's notes (its commends, an assignment, a snooze) follow on a line of their own, so a note never narrows the author's name. The pin and the lock follow the title's last word. Each list's title line uses `text-wrap: pretty`, which brings a word down rather than leave them alone on a line; Firefox does not support it yet (Chromium and Safari 26 do). On Discussions a status pill follows the marks, and under a title that fills its last line the marks lead the pill onto the next line, as the Pinned pill did before. On a wide screen Discussions keeps its Replies column as a bare number under its heading, board rows put the count and the time on one line in the activity column, the time wrapping under the count when the two do not fit (a very large count, or large text), and Inbox rows change only in their words.

Below 768 px a Discussions row's board, tag and **Unread →** links take the 24 px floor of WCAG 2.2 (2.5.8) instead of 44 px boxes, so a row is as tall as its own lines. They still never overlap each other or the title. From 768 px to 860 px they keep their 44 px boxes, and every other phone control keeps 44 px. The owner asked for shorter Discussions rows on 2026-12-13, after the first build of this release kept them at today's height, and chose this version from three mock-ups the same day. On tagged topics at 390 px it shortens a row by 19%; a fuller last line, where the author, count and time join the board's line when they fit, shortened one by 5% and needs a markup change, and the two together by 23%.

A row mark that stands for a word is drawn at 16 px, the artwork's own size, and a mark inside a pill at `1em`. Neither follows the member's icon size. The number carries the count's baseline, so a count set in text sits on the line of the words beside it.

## What this amends

- **[ADR 0027](0027-imladris-board-page-adoption.md) decision 5.** Pinned and Locked were marks followed by their word, on board rows only; Discussions, tag pages and the Inbox printed them as pills. They are now bare, named marks in all three lists. They stay siblings of the title link, so the title alone remains its name.
- **ADR 0027 decision 7.** The reply count's noun leaves sight. The number is printed once and the noun is in the markup once, so "2 replies" is read from one source; the decision's objection, a hidden twin of a visible string, does not return. Zero still reads `0`.
- **[ADR 0029](0029-imladris-forum-inbox-remediation.md) decision 1 and its follow-up of 2026-11-07.** The reason pill keeps its words and its two tones, gold for a direct call and the quiet tag otherwise, and gains the reason's mark. A starred topic no longer carries a reason pill.
- **The design system's 44 px phone tag links** (`.impeccable/design-full.md`). Inside a Discussions row on a phone the board, tag and Unread links take the 24 px floor (`--row-link-min-size`); every other phone tag link and control keeps 44 by 44 px.
- **ADR 0060's accent sizes.** Row marks were 9 px and pill marks 11 px as accents beside a word. A mark that replaces a word is 16 px and a pill's mark `1em`. Item 6 holds: neither follows the icon size.

Unchanged until a later release says otherwise: the topic header's state, "a word and a colour, no glyph" (`templates/thread.php`); ADR 0060's `boards` name; the rail, menus and tabs; the operator console; search results, whose rows carry no count, time or state; profile activity rows, which follow with the profile tabs; and the unused `default` row presentation.

## Consequences

- Each idea is drawn in one place: `partials/row_count`, `partials/row_time`, `partials/topic_status_chip` and `partials/inbox_reason`, with the pin and lock built once in `partials/thread_row`. The icon set gains `replies`, `needs-answer`, `decision`, `archived` and `assigned`.
- A screen reader hears the same facts as before in nearly the same words: "Pinned", "2 replies", "by Alice Avery", "15 minutes ago".
- On a phone Inbox and Discussions rows got shorter. At 390 px, Inbox rows average 131 px against 174 and Discussions rows 117 px against 157 on the seed's topics and 130 against 162 on the design's dataset; board rows are 125 against 127. The design's mock-ups showed 143 px for Discussions and 136 px for board rows. A Discussions row keeps its three lines (the headline; the board and tags; the closing line); it is shorter because two of them no longer hold 44 px boxes. A board or tag link is harder to hit on a phone than before, though no smaller than the 24 px WCAG floor and never touching another target. Every list shows fewer words.
- PHPUnit pins the markup. `tests/browser/row-marks.spec.ts` measures the phone's closing line, a board byline beside a status pill, an Inbox note beside the author, the board's `#` on Discussions, the count's baseline, the marks after the title (thirteen title lengths at every width from 320 to 1440 px), the targets (24 px Discussions row links, 44 px Inbox controls), the mark sizes, the Inbox row menu without JavaScript and the marks' contrast. The specs that pinned the old words, and the 44 px Discussions row targets in `subject-discovery-release-a` and `release-4-discovery`, were changed to the new contract, not skipped; the evidence lists each change.
