# Icons in place of repeated words: design

Short design, 2026-12-12. Baseline `main` @ `683d3ed`. The owner asked how the
forum could carry "less text when icons could easily make the UI more
enjoyable to use and understand". He was shown a proposal with before-and-after
pictures of the main screens and three scopes, and chose scope B, "Lists,
navigation and menus". Choices marked **my call** were not put to him.

## Intent

The forum says the same few words on every row and in every menu: "replies",
"minutes ago", "by", "Pinned", "Locked", "Solved". Each is short. Together they
are most of what a list page prints, and they push the titles apart. A mark
says the same thing in less room and is found faster by eye, as long as it
always means one thing.

The Fluent cleanup that merged on 2026-12-12 changed almost nothing a member
can see. This work is the visible half: fewer words, more marks, the same
facts.

## Goals

1. **One mark per idea.** An idea (replies, pinned, solved, a board, watching)
   has one mark, and that mark is drawn wherever the idea appears: rows,
   chips, menus, headers.
2. **Fewer words on every topic row, and shorter rows on a phone.** Measured
   on mock-ups of real pages at 390 px: Discussions rows 157 to 143 px, Inbox
   rows 180 to 127 px, board rows 157 to 136 px, with 19 to 22 percent fewer
   words in the page's main area.
3. **Nothing is lost to a screen reader.** Every word a sighted reader stops
   seeing stays in the accessibility tree, once.
4. **Wide-screen rows keep their geometry**, except where this document says
   otherwise.

## Non-goals

- The top bar's route labels. ADR 0071 (accepted 2026-12-12) keeps them as
  labelled routes.
- Words on primary and destructive buttons, errors, settings forms and rare
  moderation actions.
- Sort choices. They stay words.
- Search results. Their rows carry no count, time or state, so there is no
  repeated word to replace (**my call**; the proposal listed search with the
  rows).
- Profile activity rows. They can follow with the profile tabs.
- The member's icon size setting. Row marks and chip marks keep fixed sizes,
  as ADR 0060 item 6 has it.

## Anti-goals

- An icon whose word appears nowhere. Every icon-only mark is shown with its
  word on the topic's own page or in the Inbox view menu.
- Colour as the only carrier of a state.
- One fact read twice by a screen reader.
- The same content printed twice in the markup so each breakpoint can show
  its own copy. ADR 0027 decision 7 objected to exactly that.
- A meaning that lives only in a tooltip. Tooltips repeat what a mark and its
  hidden word already say; they never carry a fact alone.

## Constraints

- Icons come from the registry (ADR 0060): pinned Fluent artwork in
  `resources/icons/fluent/`, a name per job in `icons.json`, a line in
  `catalogue.json`, and `IconsTest` failing on anything drawn by hand or
  carried unused.
- Strict CSP: no inline style or script. Styles are edited in
  `resources/forum/` and built.
- The type floor is `.875rem`. Controls on a phone keep 44 px targets
  (Discussions through 860 px, the Inbox at every width), except a
  Discussions row's board, tag and **Unread →** links below 768 px, which take
  the 24 px floor of WCAG 2.2 (ADR 0072). That exception was added on
  2026-12-13, when the owner asked for shorter Discussions rows and chose
  smaller links; from 768 px to 860 px those links keep 44 px.
- Board rows state status once, in its own column on a wide screen (ADR 0027,
  `AppBoardIdentityDesignTest`).
- UI-visible work needs browser evidence (PRODUCT_DESIGN §13) and follows the
  release contract (ADR 0051).

## Approaches

**Scope.** Three were shown. A: topic lists only. B: A, plus an icon beside
each label in the rail, menus and tabs, and the same marks on topic and board
headers; no label leaves navigation. C: B, plus icon-only controls. The owner
chose **B**. It removes only the words a mark already says and keeps every
label that names a place or an action.

**The phone's closing line.** On a phone each row ends with one line: who
opened the topic on the left, how busy and how recent on the right. The author
lives inside the row's copy block and the counts live beside it, so they are
not siblings.

1. *Regroup on a phone with `display: contents`.* The copy block's wrappers
   drop out of layout below the breakpoint and its lines become cells of the
   row's grid. Wide screens are untouched. The Inbox already does this beside
   an open reading pane.
2. *Print the author twice*, one copy per breakpoint. Simple CSS, but two
   sources for one fact.
3. *Move the author out of the copy block.* Then a wide row needs a second
   grid row to put the author back under the title, which changes the layout
   this work promised to leave alone.

**Picked: 1** (**my call**). It adds two wrapper elements on Discussions rows
and none elsewhere.

## Design

### The rule

1. **A repeated count or time is a mark and a number.** `2 replies` becomes
   the replies mark and `2`; `15 minutes ago` becomes `15m`. The noun and the
   long form stay for screen readers, and the full date stays on the element.
2. **A navigation or menu item gets its mark beside its label.** The label
   stays.
3. **A workflow state keeps its word and gains its mark** inside the pill.
4. **A mark everyone knows may stand alone in a list**: pin, lock, star, bell.
   On the topic's own page it sits beside its word.

### The marks

| Idea | Fluent icon | Registry name |
|---|---|---|
| Replies (count) | Comment | `replies` (new name) |
| Pinned | Pin, filled | `pin` |
| Locked, private | Lock Closed | `lock` |
| Solved | Checkmark Circle | `solved` |
| Needs answer | Question Circle | `needs-answer` (new artwork) |
| Decision | Gavel | `decision` (new name) |
| Archived | Archive | `archived` (new name) |
| Starred | Star | `commend-star` |
| Assigned | Person Arrow Right | `assigned` (new artwork) |
| Mentioned | Mention | `mention` |
| Replies to your topic | Arrow Reply | `reply` |
| Watching, not watching | Alert, Alert Off | `bell`, `bell-off` |
| A board | Number Symbol | `number-symbol` |
| A tag | Tag | `tag` |
| Discussions | Comment Multiple | `discussions` (new name, release 2); `boards` draws Number Symbol |
| For You, New message, Connections | Mail Inbox, Chat Add, People | `for-you`, `new-message` (new names), `users` (release 2) |
| Snoozed, Unread, Mine | Clock, Mail Unread, Person | `snooze`, `unread` (new names), `user` (release 2) |
| Mark read | Mail Read | `mark-read` (new name, release 2) |
| A saved feed | Filter | `saved-feed` (new name, release 2) |
| Hidden | Eye Off | `hidden` (new name, release 2) |
| Public | Globe | `public` (new name, release 3) |
| Open | Circle | `open` (new name, release 3) |
| The console's Overview, People | Grid, Person Key | `overview`, `roles` (new names, release 4) |
| The console's Integrations, Packages, Features | Plug Connected, Box, Toggle Right | `integrations`, `packages`, `features` (new names, release 4) |

(Changed 2026-12-13, release 2: the table's row for "Inbox, Messages,
Connections" with Mail Inbox, Chat and People now names what release 2 marks.
The Inbox's For You view takes Mail Inbox and the New menu's New message takes
Chat Add, while the top bar's Inbox and Messages keep their words (ADR 0071).
Mark read, a saved feed and Hidden gained rows for the marks release 2 adds.)

(Changed 2026-12-13, release 3: Public's row names `public`, and Open gained a
row. An open topic's pill in the topic's header and its status in Topic tools
lead with a circle, so every state the header prints carries a mark; topic
rows still print nothing for an open topic.)

(Changed 2026-12-13, release 4: the console's areas gained two rows for the
five areas with no mark elsewhere. The other six take the mark the member side
gives the same idea: Moderation the shield, Content the boards mark, Members
People, Appearance the sun, Notifications the bell and Settings the gear.)

New names follow ADR 0060 item 3: a job gets its own name even when it shares
artwork. An icon is added to the set in the release that first draws it.

### Release 1: topic rows

Every row in `templates/partials/thread_row.php`: Discussions and tag pages,
board pages, the Inbox.

| Today | After |
|---|---|
| `2 replies` | The replies mark and `2`. The noun stays in the markup, hidden from sight. |
| `15 minutes ago` | `15m` (`now`, `m`, `h`, `d`, `w`, `mo`, `y`), with the long form for screen readers and the full date in the tooltip. |
| `by Alice Avery` | `Alice Avery`. "by" stays for screen readers. |
| `Pinned`, `Locked` as words or pills | The pin and the lock alone, after the title, named for screen readers. The same in all three lists. |
| `Solved`, `Needs answer`, `Decision`, `Archived` | The same pill with its mark in front. The board's Solved pill swaps its plain check for the shared mark. |
| Inbox reason pill (`Replies to your topic`) | The same words with the reason's mark in front. |
| Inbox reason `Starred by you` | No pill. The filled star at the row's end already says it. |

**On a phone** each row ends with one closing line: the author on the left,
the count and the time on the right.

- *Discussions and tag pages (to 767 px).* Title and pills; then board and
  tags; then the closing line. The Unread link stays in words beside the
  count.
- *Board pages (to 680 px).* Title and marks, with the star; then tags on the
  left and the status pill on the right; then the closing line. The proposal
  drew the pill after the title. It moves to the right of the tags line
  because the pill is printed once and owns a column on a wide screen (**my
  call**).
- *Inbox (to 760 px).* The star and the row menu stand beside the details
  instead of on a line of their own, as they already do beside an open reading
  pane.

**On a wide screen.** Discussions keeps its Replies column as a bare number,
because the column heading names it; the Activity column shows the short
time. Board rows show the count and the short time on one line in the
activity column, the time wrapping under the count when the two do not fit.
Inbox rows change only in their words.

**Sizes** (**my call**). A row mark that stands for a word is drawn at 16 px,
the artwork's own size, beside 14 px text. A mark inside a pill is drawn at
1em. ADR 0060 left row marks at 9 px and chip marks at 11 px as accents beside
a word; a mark that replaces the word has to be readable alone.

### Intended style rules

Stated before editing styles, as the repository asks.

- `.row-count`: inline flex, the mark then the number, `gap: var(--space-1)`,
  tabular figures, no wrap. `.row-count-noun` is clipped from sight everywhere.
  `.row-count .icon` is 16 px and does not follow `--icon-size`.
- `.thread-mark` (pin, lock): inline flex, 16 px mark, `--accent` for pinned
  and `--text-muted` for locked, aligned to the title's text.
- `.chip > .icon` in rows: `1em` square, `margin-inline-end: var(--space-1)`.
- Discussions to 767 px: the row grid is `minmax(0, 1fr) auto auto`;
  `.discussion-subject` and `.discussion-meta` are `display: contents`;
  `.discussion-headline` and `.discussion-where` span the row; the author
  takes the first column of the last line and truncates with an ellipsis; the
  hairline between count and time goes.
- Discussions to 767 px (added 2026-12-13): the board and tag links in
  `.discussion-where` and `.discussion-unread-jump` take
  `--row-link-min-size` (24 px) as their minimum width and height instead of
  `--control-min-size`.
- Discussions from 768 px: `.discussion-where` is `display: contents`, so the
  meta line is the flex line it is today. The replies mark is not drawn
  there.
- Board rows to 680 px: `.thread-row-main` is `display: contents`; areas
  `title title star / tags status status / byline activity activity` after the
  gutter and the monogram.
- Board rows above 680 px: `.thread-row-activity` is one line, count then
  time.
  (Added 2026-12-13: when the two do not fit its 104 px, the time wraps under
  the count, with `flex-wrap: wrap` and a `--space-1` row gap.)
- Inbox rows to 760 px: the row takes the reading-pane grid
  (`head / snip / meta star menu`).

### The guard

- PHPUnit pins the markup: one number and one hidden noun per count, the long
  time for screen readers, named icon-only marks, one status pill per board
  row, a mark in every reason pill and none for a starred reason.
- `IconsTest` and `IconCatalogueTest` hold the set to what is drawn.
- A browser spec measures the phone's closing line (author, count and time on
  one line), target sizes, that nothing overflows at 320, 390, 768 and 1440
  px, and that marks keep their size under the Larger icon setting. Existing
  specs that pin the old words are updated to the new contract, not skipped.

### Records

- ADR 0072 records the rule and what it amends: ADR 0027 decisions 5 and 7
  (board marks with words; the visible reply noun), ADR 0029's reason pill,
  ADR 0060's row-mark sizes, the design system's 44 px phone tag links inside
  a Discussions row (added 2026-12-13), and, as later releases land, the topic
  header's "a word and a colour, no glyph" note and ADR 0060's `boards` name.
- `CHANGELOG.md`, the icon catalogue, `DESIGN.md` and its sidecar, and
  evidence under `docs/evidence/`.

### Releases 2 to 4

Each ships on its own and gets its own plan.

2. **Navigation and menus.** A mark beside each label in the board rail and
   its drawer, the create menu, the Inbox view menu and row menu, and the
   profile tabs. Boards take the number symbol; private and hidden boards
   take the lock and the eye-off in place of their word. Planned in
   [release 2](../plans/2026-12-13-icons-in-place-of-text-release-2.md), which
   also marks the Inbox's Actions and More menus; recorded in ADR 0072.
3. **Topic and board headers.** Marks in the state pills, the count and
   participants as marks in the byline, a watch bell, the board's access as a
   mark with its word, and the set's chevron on disclosures. Planned in
   [release 3](../plans/2026-12-13-icons-in-place-of-text-release-3.md), which
   also marks Topic tools' Status, Your watch and Inbox controls; recorded in
   ADR 0072.
4. **The operator console.** A mark beside each area link. Planned in
   [release 4](../plans/2026-12-13-icons-in-place-of-text-release-4.md), which
   also draws the members' marks in the branding preview and drops the
   browser's triangle from a guest's Status history; recorded in ADR 0072.

## Left to the builder

- Exact gaps and alignment of the closing line, settled in the browser at 320
  and 390 px.
- Whether the Discussions closing line needs the author's ellipsis or can
  wrap.
- The catalogue's one-line jobs for the new and changed names.
