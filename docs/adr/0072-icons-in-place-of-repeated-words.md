# ADR 0072 · Marks in place of repeated words

Accepted on 2026-12-13, when release 1 (the topic rows) merged. The owner chose the scope, "Lists, navigation and menus", on 2026-12-12; the rules below are the design's. Releases 2 to 4 (navigation and menus, topic and board headers, the operator console) add to this record as they land. [Design](../superpowers/specs/2026-12-12-icons-in-place-of-text-design.md) · [Release 1 plan](../superpowers/plans/2026-12-12-icons-in-place-of-text-release-1.md) · [Release 1 evidence](../evidence/icons-in-place-of-text-release-1/README.md) · [Release 2 plan](../superpowers/plans/2026-12-13-icons-in-place-of-text-release-2.md) · [Release 2 evidence](../evidence/icons-in-place-of-text-release-2/README.md) · [Release 3 plan](../superpowers/plans/2026-12-13-icons-in-place-of-text-release-3.md) · [Release 3 evidence](../evidence/icons-in-place-of-text-release-3/README.md) · [Release 3 follow-up plan](../superpowers/plans/2026-12-13-icons-release-3-follow-ups.md) · [Release 3 follow-up evidence](../evidence/icons-in-place-of-text-release-3/README.md#follow-up) · [Release 4 plan](../superpowers/plans/2026-12-13-icons-in-place-of-text-release-4.md) · [Release 4 evidence](../evidence/icons-in-place-of-text-release-4/README.md) · [Follow-ups (ADR 0073)](0073-icons-work-follow-ups.md)

## The rule

1. **One mark per idea.** An idea has one mark, drawn the same wherever it appears. Marks come from the registry under a name for their job ([ADR 0060](0060-fluent-system-icons-and-icon-size.md) item 3).
2. **A repeated count or time is a mark and a number.** `2 replies` becomes the replies mark and `2`; `15 minutes ago` becomes `15m`. The noun and the long time stay in the markup for a screen reader, once. The full date stays in the time's `title`.
3. **A workflow state keeps its word and gains its mark** inside its pill. Colour never carries a state alone.
4. **A mark everyone knows may stand alone in a list**: pin, lock, star. It is named for a screen reader (`role="img"`, `aria-label`, `title`), and the topic's own page prints its word.
5. **Nothing is printed twice for a breakpoint.** A phone regroups the same elements with `display: contents` and a grid.
6. **A navigation or menu item keeps its label and gains its mark** beside it, first in the item (release 2). Where a word was only a visibility tag beside a name, a named mark replaces it, as rule 4 allows.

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

Unchanged until a later release says otherwise: the topic header's state, "a word and a colour, no glyph" (`templates/thread.php`); the operator console; search results, whose rows carry no count, time or state; profile activity rows, which the design leaves out; and the unused `default` row presentation. Release 2 below takes up ADR 0060's `boards` name and the rail, menus and tabs, release 3 the topic header's state, and release 4 the operator console.

## Consequences

- Each idea is drawn in one place: `partials/row_count`, `partials/row_time`, `partials/topic_status_chip` and `partials/inbox_reason`, with the pin and lock built once in `partials/thread_row`. The icon set gains `replies`, `needs-answer`, `decision`, `archived` and `assigned`.
- A screen reader hears the same facts as before in nearly the same words: "Pinned", "2 replies", "by Alice Avery", "15 minutes ago".
- On a phone Inbox and Discussions rows got shorter. At 390 px, Inbox rows average 131 px against 174 and Discussions rows 117 px against 157 on the seed's topics and 130 against 162 on the design's dataset; board rows are 125 against 127. The design's mock-ups showed 143 px for Discussions and 136 px for board rows. A Discussions row keeps its three lines (the headline; the board and tags; the closing line); it is shorter because two of them no longer hold 44 px boxes. A board or tag link is harder to hit on a phone than before, though no smaller than the 24 px WCAG floor and never touching another target. Every list shows fewer words.
- PHPUnit pins the markup. `tests/browser/row-marks.spec.ts` measures the phone's closing line, a board byline beside a status pill, an Inbox note beside the author, the board's `#` on Discussions, the count's baseline, the marks after the title (thirteen title lengths at every width from 320 to 1440 px), the targets (24 px Discussions row links, 44 px Inbox controls), the mark sizes, the Inbox row menu without JavaScript and the marks' contrast. The specs that pinned the old words, and the 44 px Discussions row targets in `subject-discovery-release-a` and `release-4-discovery`, were changed to the new contract, not skipped; the evidence lists each change.

## Release 2: navigation and menus

Every item in the board rail and its phone drawer, the New menu, the Inbox's four menus (the view menu, a row's menu, the selection's Actions and the page's More) and the profile tabs leads with one mark beside its label (rule 6). The label stays. A mark beside a label is muted and hidden from assistive technology, and follows the member's icon size (16 or 20 px), as navigation icons do under ADR 0060 item 6. A current, selected, receding or locked item gives its mark the item's own ink.

| Where | Mark |
|---|---|
| Rail: Discussions. Profile: Topics | Comment Multiple, `discussions` (new name) |
| Rail: Boards. Settings rail: Boards | Number Symbol, `boards`; Filled for the settings rail's current section |
| Rail: a public board, in a category or a personal folder | Number Symbol, `number-symbol` |
| Rail: a private board | Lock Closed, `lock`, named "Private", in place of the word pill |
| Rail: a hidden board | Eye Off, `hidden` (new name), named "Hidden", in place of the word pill |
| Rail: Tags and a followed tag | Tag; a primary tag keeps its tone dot |
| Rail: Connections. Profile: Connections | People, `users` |
| Rail: a saved feed | Filter, `saved-feed` (new name) |
| New menu | Comment Add (`new-topic`) and Chat Add (`new-message`, new name) |
| Inbox views | Each view's mark, kept beside its label in `InboxView::ICONS`: Mail Inbox for For You (`for-you`), Mail Unread for Unread (`unread`), Clock for Snoozed (`snooze`), and the marks release 1 gave Mentions, Replies, Watching, Assigned, Starred, Mine, Needs answer, Decisions and Solved |
| Inbox actions | Mail Read for Mark read (`mark-read`), Mail Unread for Mark unread, Star, Clock for Til tomorrow, Eye for Show in Inbox, Eye Off for Hide from Inbox, Info for Help |
| Profile tabs | Person for Overview, Comment Multiple for Topics, Comment for Posts, Star for Commends, People for Connections |

A private or hidden board's mark stands for the word it replaces, so it is named (`role="img"`, with `aria-label` and `title` from `label_text()`): `partials/board_mark` draws it for the rail, its personal folders and the compose picker. Both reach 3:1 against the rail and against their own selected row, in light and dark. The compose picker keeps the trailing lock on a board you cannot post to, and the row keeps the reason as its title.

The read toggle in a row's menu carries both states' marks and shows one. When a preview marks the topic read, the script switches the label and the mark together.

Words stay on the sort choices, the view menu's trigger, the selection toolbar's Mark read button, the profile's activity filters, the drawer's heading, the rail's category headings and the presence widget. The top bar's route labels stay as ADR 0071 has them.

One defect on `main` was fixed on the way. A long board name now grows its rail row: the rail is capped at the viewport, and its flex column had shrunk every row to the row's 44 px minimum, so a wrapped name spilled over the rows beside it.

### What release 2 amends

- **[ADR 0032](0032-unified-member-chrome.md) decision 1.** A rail row no longer prints `.board-rail-tag`, the word pill after a private or hidden board's name. Every `.board-rail-item` leads with its mark, and a private or hidden board's mark is named.
- **[ADR 0060](0060-fluent-system-icons-and-icon-size.md) item 3.** `boards` draws Number Symbol, so the rail's Boards and the settings rail's Boards share the mark of a board, Filled for the current settings section. Comment Multiple keeps its job on Discussions under a new name, `discussions`. The set also gains `hidden`, `saved-feed`, `new-message`, `for-you`, `unread`, `mark-read` and `snooze`.

### Consequences of release 2

- Labels keep their words; only the rail's Private and Hidden pills leave. Without its pill a private board's name fits on one line in the wide rail, where on `main` it wrapped. A name that nearly filled its row now wraps, since the mark takes the start of the row: on the seed, "capability-disclosure" breaks at its hyphen. On balance the seed's wide rail is 21 px shorter.
- On a phone the profile tabs still wrap onto two rows, three and two where `main` has four and one, at the same 92 px.
- PHPUnit pins the markup (`AppNavMarksTest`, `InboxViewMarksTest`, `IconsTest`). `tests/browser/nav-marks.spec.ts` measures the rail and the drawer at both icon sizes, a long board name beside its mark, the named marks' contrast, where each menu's labels start, the Inbox menus with and without JavaScript, the read toggle after a preview, the profile strip on a phone and the settings rail's Boards.

## Release 3: topic and board headers

A topic's header states its standing, its counts and the reader's watch with the marks the lists and menus already use, and a board's header marks its access and its archive.

| Where | Mark |
|---|---|
| Header pills: Pinned, Locked | Pin (Filled), Lock Closed |
| Header pill and Topic tools' Status: Open | Circle, `open` (new name) |
| Header pill and Topic tools' Status: Needs answer, Solved, Decision made, Archived | Question Circle, Checkmark Circle, Gavel, Archive, as the row pills draw them |
| Byline: replies; the participants summary | Comment (`replies`) and People (`users`), as a mark and a number |
| Topic tools button and Your watch: Instant, Daily; Off | Alert (`bell`); Alert Off (`bell-off`) |
| Topic tools: Snooze until tomorrow, Show in Inbox | Clock (`snooze`), Eye (`eye`), as release 2 draws them in the Inbox |
| A board's Access: Public, Private, Hidden | Globe, `public` (new name); Lock Closed; Eye Off (`hidden`) |
| A board's Status: Archived | Archive (`archived`) |
| The participants and Board details disclosures | Chevron Right after the words, turned down when open |

A state pill leads its word with its mark at `1em`, in the pill's own ink (rule 3). An open topic's pill gains a circle, so every state the header prints carries a mark; rows still print nothing for an open topic. One partial, `partials/topic_status_mark`, maps a status to its mark for the row pill, the header pill and Topic tools, so the three cannot drift, and the header and the drawer state one status with one word and one mark.

The byline's reply count and the participants summary are marks and numbers (rule 2), drawn by release 1's `partials/row_count`: the noun stays in the markup for a screen reader, once. The Topic tools button's tail carries the reader's watch as the bell before its word, at the word's size; a phone still hides the tail. In Topic tools, Your watch and Status lead their values with the same marks, and Snooze until tomorrow and the Show in Inbox switch take the marks release 2 gave them in the Inbox. A mark beside a word in Topic tools or in a board's facts is muted, hidden from assistive technology and follows the member's icon size, as release 2's label marks are.

A board's Access fact leads its word with the globe, the lock or the eye-off, the marks the rail gives the same boards, and an archived board's Status leads with the archive mark. Each is decorative, since its word stays. The participants and Board details disclosures drop the browser's triangle for the set's chevron after their words, turned down when open, as Topic tools' rows turn theirs. Both keep their 44 px target; the wide topic page still opens the roster by script and hides its summary.

Words stay on the typed `#` in board headings, breadcrumbs and rows (it is a character of the name and is read with it, and the rail already draws the Number Symbol before every board); on View answer, Follow board and Following, Mark all read, the three watch choices (each would draw the same bell) and Status history; on the board's post and topic counts; and on the byline's "Opened by", its date and its Inbox note ("Until …"), which the Inbox row's note also prints without a mark.

### What release 3 amends

- **This record's list of what release 1 left unchanged.** The topic header's state was "a word and a colour, no glyph" (`templates/thread.php`). Each pill now leads with its mark. What the note guarded against, two labels for one status, stays out: the pill and Topic tools draw the same word and the same mark.
- **Release 2's planning ruling 4.** Topic tools drew the Show in Inbox switch without its eye, which belonged to this release. It now draws the eye, and Snooze until tomorrow draws the clock.
- **[ADR 0060](0060-fluent-system-icons-and-icon-size.md) item 3.** The set gains `open` (Circle) and `public` (Globe), and `chevron-right`'s job takes in the two header disclosures.

### Consequences of release 3

- The header's pills keep their 25 px height and grow by their mark: Pinned from 68 to 86 px wide at 1440 px. The byline is shorter by its nouns. The Topic tools button keeps its 44 px and its tail's word keeps its baseline. Under 200% text the button still fits one line; under 400% text at 769 and 800 px it wraps, and the tail keeps the bell and its word whole on one line inside the facts row (the tail sets `overflow-wrap: normal` against the button's `anywhere`).
- In Topic tools, Snooze's label starts one pixel to the right of the switch's: Snooze is a bordered button and the switch is not.
- PHPUnit pins the markup (`AppHeaderMarksTest`; `AppNavMarksTest` and `AppBoardIdentityDesignTest` changed with it). `tests/browser/header-marks.spec.ts` measures the pills' marks against their font and ink, a four-digit byline on a 320 px phone, the watch tail at 1440 and 800 px, under 200% text, and under 400% text at 769 and 800 px, where the button wraps, Topic tools' marks and label offsets, the board facts, both disclosures with and without JavaScript, and Larger icons.

### Release 3 follow-up

The follow-up keeps Topic tools' words whole at large text, starts a wrapped Snooze label and the Until note in the label column, and keeps an archived board's Follow board beside its facts on a phone. Its visible changes are styles only: no template, accessible name or role changes.

- **Topic tools' value rows.** Your watch, and Status as a summary or a static row, keep the value beside the label while both fit. When they do not, the value takes a line of its own under the label, at the row's end, and a word breaks only when it alone is wider than the row. The chevron is placed at the end of the first line; rows without a value, such as Status history, are unchanged. At small text a value summary's padding makes up its 44 px around a first line as tall as its text or its mark, so the chevron and the row's height equal `main`'s at 12, 14 and 16 px roots with both icon sizes. The summaries' wrapping (`flex-wrap: wrap; row-gap: 0`) stands in a rule of their own: the build's minifier dropped it from a selector list that mixed `:has()` with a plain selector. Against `main`, every row keeps its height up to 175% text wherever `main` kept its words whole; at 187.5% and 200% a row is at most 5.61 px shorter, and a row is taller only where `main` broke a word instead. No word breaks below 400% text in the 392 px drawer, and at 400% only "Instant" and "Decision" break, each wider than the row. On phones no word breaks up to 400%, though the topic page itself scrolls sideways, from 200% text on a 320 px phone (by 4 px) and from 300% at 390 px, and widens the sheet. Label and value never overlap; on `main` Your watch's "Off" ran 4.16 px under its label at 400% text under Larger icons.
- **Snooze and the Until note.** A wrapped Snooze until tomorrow label starts every line in the switch label's column, where `main` centred its lines, and a hidden topic's "Until …" note starts with the switch's own note, where `main` started it 36 px to the left at 100% text. Both start in that column at every size measured, from 100% to 200% text. Snooze's label still starts 1 px right of the switch's, the width of its border, as release 3 records.
- **A board's facts at 430 px and below.** The rule between two facts has `--space-2` on either side (22 px above that width), and the column gap between the facts, Follow board and Board details is `--space-2` (`--space-3` from 431 to 680 px); the first fact keeps no start padding and the last no end padding. With Windows' Segoe UI an archived board's two facts and Follow board now share a row from 360 px wide (368 px under Larger icons), where Follow board dropped below 392 (400) px. Under DejaVu Sans they share it from 392 (400) px, where they needed 424 (432) px, so at 390 px Follow board still drops there. Where it stays, Board details opens on its own row and moves nothing above it. The column gap applies to every board: on a board with one fact a closed Board details now joins Follow board's row 8 px narrower than before (the general board from 392 px, not 400, standard icons), and opening it there moves its summary 53 px down, as it already did at wider widths.
- PHPUnit pins the watch bell's exact mark and the mark of every workflow status (`AppHeaderMarksTest`, `RowPartialsTest`). `tests/browser/header-marks.spec.ts` measures the value rows at 1440, 390 and 320 px and at seven text sizes from 75% to 400%, at both icon sizes and for a moderator, and without JavaScript at 1440 px; Snooze and the Until note at 1440 and 390 px at 100%, 175% and 200% text; and the archived board at both icon sizes: its spacing at 390 px from computed styles, which do not depend on the fonts, and its rows at 414 px and, wherever Follow board fits beside the facts, at 390 px. It fits there with Segoe UI; with DejaVu Sans the case records the widths instead of failing. Release 3's Topic tools button wraps under 400% text at 769 and 800 px with the Linux fonts release 3 measured with, not with Windows' Segoe UI, where it keeps one line (W1 in the evidence).

## Release 4: the operator console

Each of the console's eleven areas leads its link with a mark beside its label (rule 6), in the wide area tier and in the phone's Admin areas menu. Both menus draw their links from one partial, `admin/_area_links`, so they cannot drift. Six areas take the mark the member side already gives their idea; five ideas had no mark and take new names.

| Area | Mark |
|---|---|
| Overview | Grid, `overview` (new name) |
| Moderation | Shield, `shield`, as the account menu's Administration and Moderation |
| Content | Number Symbol, `boards`, as the rail's Boards: the area's heading is "Boards & tags" |
| People | Person Key, `roles` (new name): the area holds roles and capabilities, not the member list |
| Members | People, `users`, as Connections and a group's members |
| Appearance | Weather Sunny, `sun`, as the settings rail's Appearance |
| Notifications | Alert, `bell`, as the top bar and the settings rail |
| Integrations | Plug Connected, `integrations` (new name) |
| Packages | Box, `packages` (new name) |
| Features | Toggle Right, `features` (new name), for its feature flags |
| Settings | Settings, `settings`, as the account menu's Settings |

A mark beside an area's label is muted, hidden from assistive technology and follows the member's icon size, as release 2's label marks are. The current area's mark keeps its Regular artwork and takes the item's ink, as the rail's current row does. An area whose every entry is switched off stays a span that links nowhere, keeps its note for a screen reader, and draws its mark in its own faded ink.

The wide tier draws its marks only where they fit. With every area enabled its labels end at about 1,003 px; the marks add about 220 px, so drawn at every width they would make the tier scroll from about 1,260 px down, where today it fits down to about 1,040 px, and put Features, Packages and Settings past the edge at common laptop widths. So the tier measures itself. It is a size container, and it leaves the marks out when its content box is narrower than the marked row needs: 436 px of item padding, gaps and marks (480 px under Larger icons) and 49.75 rem of labels and the gaps beside the marks. The labels' share is in rem because they grow with the forum's text size and with the browser's own; thresholds on the window in px would miss the browser's, and under a 20 px browser default the marked tier would scroll from 1,280 to 1,449 px. The 49.75 rem allows for DejaVu Sans, the widest interface font measured, whose labels take 47 rem (Inter's take 44.8 rem). At the browser's 16 px default, in a window with a 10 px scrollbar, the marks show from 1,294 px, from 1,338 px under Larger icons, from 1,394 px under large text and from 1,438 px under both. Wherever the marks show, the tier fits, and where they do not it is today's tier, which scrolls only where it does today. The phone menu, at 860 px and below, always draws them; its rows keep 44 px, and its trigger keeps its words and its chevron, as release 2 kept the Inbox view menu's trigger.

Words stay on each area's section tabs. The design marks the area links only, and most tabs (Permission simulator, Registry trust, General & registration) name a task with no settled mark.

Two leftovers close with this release. The branding page's preview draws what members see: its sample board row leads with the Number Symbol through `partials/board_mark`, which release 2 left out, and its sample Decision pill draws the gavel at `1em` through `partials/topic_status_chip`. And a guest's Status history in a topic's header, a list item above 860 px, drew the browser's triangle before its words while the set's chevron followed them, older than release 3. The header's copy now draws the chevron alone and turns it down when open, as the header's other disclosures do. Topic tools' copy is unchanged.

### What release 4 amends

- **[ADMIN.md](../../ADMIN.md) §9.2 item 2, as [ADR 0024](0024-imladris-admin-account-adoption.md) amended it.** Each area in the tier leads with its mark, which the desktop row leaves out where it would scroll. The tier's pill register, its 34 px items, `aria-current` on the current area and a disabled area's span are unchanged.
- **[ADR 0060](0060-fluent-system-icons-and-icon-size.md) item 3.** The set gains `overview` (Grid), `roles` (Person Key), `integrations` (Plug Connected), `packages` (Box) and `features` (Toggle Right), and the jobs of `shield`, `boards`, `users`, `sun`, `bell` and `settings` take in the console's areas.

### Consequences of release 4

- An operator sees the bell twice in the console bar, in the identity row and on Notifications, as the member settings page shows it in the top bar and the settings rail.
- Narrower than its marked row needs, from about 1,040 px to 1,293 px at the browser's default text, the tier shows labels alone, as today; larger text, the forum's or the browser's, or Larger icons raise that width. A label font wider than DejaVu Sans, which a theme package may name, or a browser minimum font size larger than the labels' text could still make the marked tier scroll just above it, as today's tier scrolls below 1,040 px.
- PHPUnit pins the markup (`AppConsoleMarksTest`; `AppAdminNavIaTest`, `AppAdminDashboardRemediationTest`, `AppImladrisFidelityTest` and `AppThemePackageTest` changed with it, as their tier labels now follow a mark). `tests/browser/console-marks.spec.ts` measures the marks, their ink and size, the tier's room at fourteen pairs of width and register and at eight under a 20 or 24 px browser default, a disabled area in both menus, the phone menu at 390 and 320 px with and without JavaScript, and the branding preview. `tests/browser/header-marks.spec.ts` measures a guest's Status history at 1,440 and 390 px and Topic tools' copy.
