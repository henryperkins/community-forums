# ADR 0069 · Subject discovery Release A: routes, the unread lens and reading origins

Accepted for Release A on 2026-12-10. Release A adds no migration, no setting, and no change to `PostingService` or `AuthorityGate`. [Scope](../superpowers/specs/2026-12-10-subject-discovery-and-composer-taxonomy.md) · [Implementation plan](../superpowers/plans/2026-12-10-subject-discovery-release-a.md) · [Evidence](../evidence/subject-discovery-release-a/README.md)

## Route ownership

The top bar shows **Discussions** ahead of **Boards** for guests and members. The two routes never claim the same page. Discussions owns `/discussions`, `/tags`, `/tags/{slug}` and the tag pane of `/`. Boards owns the rest of `/`, board pages and topics opened from a board. **Followed tags** in the rail open `/tags/{slug}`, like **Primary tags**. Exactly one rail link carries `aria-current="page"`.

At 860 px and below, a signed-in member's create control is the subheader's **+** menu (ADR 0063). The in-page **New topic** button and any wrapper it alone would fill are hidden there. Guests and desktop members keep the in-page button.

### Phone header budget

Route labels never drop below `--text-floor` (14 px, or 15.75 px with Large text) and are never abbreviated. Where the routes cannot share one line they wrap, and the bar grows. The measurement, with both counts at `99+`, is in [`header-widths.json`](../evidence/subject-discovery-release-a/header-widths.json):

- At the floor with 6 px padding, Discussions, Boards, Inbox and Messages need 362 px including gaps. Large text needs 395 px.
- A 320 px phone's route row has 296 px, so four routes wrap there at both text sizes. A 390 px phone's row has 366 px, so four routes fit in WebKit by 4 px. Chromium beside a classic scrollbar has 356 px and wraps. The release therefore does not promise one line at 390 px.
- Labels, padding and gaps grow together from the floor, 6 px and 4 px at a 366 px row to 15 px, 10 px and 8 px at a 440 px row. The routes grow by less than a pixel for each pixel of row, so routes that fit keep fitting as the phone widens.
- Without JavaScript, `--topbar-h` must cover a wrapped bar, because only `app.js` measures it. Four routes wrap below about 396 px with default text, at up to 163 px, and with Large text below about 520 px, at up to 174 px. The three-route Messages bar wraps with Large text only on the narrowest phones, at 166 px. Those widths were measured with Windows fonts, and phones use their own system font, so each rule reaches about 40 px further: 163 px for four routes up to 439 px, 175 px for four routes with Large text up to 559 px, and 171 px for three or more routes with Large text up to 379 px. They may over-estimate a bar, never under-estimate one. Where they apply, the subheader's menu panels give back the height the bar gained, so a menu opened without JavaScript still ends inside the viewport.
- On desktops from 861 to 1023 px, a member's four routes with `99+` counts, beside search, create, the rail toggle, a `99+` bell and the account menu, needed about 26 px more than the bar had, and about 54 px more with Large text. There the routes use the text floor with `.5rem` padding, and with Large text the bar's gaps also narrow to `.5rem`. The bar keeps one row with no sideways scroll from 861 px up in both engines. Guests keep the full-size routes.

## The unread lens

For a signed-in member with `engagement` on, `/discussions` and `/tags/{slug}` offer **All** and **Unread**, an unread gutter, a dot, a heavier title and an **Unread →** jump on unread rows. One predicate, `ThreadUserRepository::unreadStatePredicateSql()`, serves these rows, the Unread lens, board pages and board unread counts, so the dot and the lens always agree. Like board pages, the lens includes muted boards and snoozed topics; the Inbox does not. For guests and with `engagement` off, `?unread=1` is ignored, dropped from canonical and pagination links, and no per-viewer join runs.

**New topic** marks a row only when it is unread and the reader has no `thread_user` row for a topic created after `engagement_cutover_at`. Starring, snoozing or marking a topic unread creates that row, so they never make an old topic look new.

Rows also show the starter (`by …`, masked for an anonymous opening post) and a lock on private boards. `sort=newest` shows when each topic opened. `j` and `k` step between titles when focus is in the list, with the Inbox's guards for modifier keys, form fields and dialogs.

## The `return` contract

`Controller::discussionReturn()` reads `return` from the query or the posted form and accepts only `/discussions` or `/tags/{slug}`, with their query and fragment. `Controller::readingOrigin()` joins it to the board origin. The origin survives:

- the `?unread=1` jump to `#first-unread`;
- replies, held replies and rejected replies;
- inline edits, their replays, conflicts and rejections;
- member deletes and moderator removals, including the staff stub, repeat removals, the unconfirmed-delete notice and deleting an opening post, which returns to the list when it can;
- tag changes from Topic Tools.

Status changes, accepted answers, reactions, polls, pin, lock, move, reports and wiki edits keep today's redirects. That is the first follow-up below.

## Empty-state recovery

An empty Unread view says the reader is caught up and links **Show all topics** with the same tags and sort. An empty intersection of two or more tags lists each tag with its count of topics this viewer can see, using `BoardRepository::listedPredicate()` and never a count cached across viewers. It also offers **Clear all filters** and **Start a topic with these tags**. With `search` on, it links a keyword search when the tag names give a word of 3 or more characters that is not a stopword. Both blocks can show at once.

## Decisions

1. **Unread dot colour.** Rows use the shared `.unread-dot`, 8 px in `--accent-2`, which every other unread mark already uses under operator branding. The spec named `--accent`; both are `#1d4ed8` in the Forum palette.
2. **Anonymity join.** The opening-post join copies `ThreadRepository::listBoardRows()` with no deleted or pending filter. A filtered join would read a soft-deleted anonymous opening post as not anonymous and print the real starter.
3. **Canonical link.** `<link rel="canonical">` drops `unread`, because the lens belongs to one reader. Back links, pagination, sort links and filter chips keep it.
4. **Returning to the Unread lens.** A topic just read leaves the lens, so **Back to tag** shows the topics still unread. When the returning row is still listed, in either lens, `app.js` focuses its title.
5. **Clear all filters** opens `/discussions` with no sort and no lens, so it never leads to a second empty page.
6. **New topic chip.** It keeps the base chip colours (`--brand-subtle` and `--on-brand-subtle`) and gains a `ButtonText` border in forced colours.
7. **`TagRepository::allEnabledOrdered()`** orders the tag filter Primary first, grouped when both kinds are offered. Release B's composer reuses it.
8. **Phone header budget.** See above.
9. **Search token length.** Every table is InnoDB, whose `innodb_ft_min_token_size` defaults to 3, and `SearchQuery` accepts 3-character searches. `SearchTerms` keeps tokens of 3 or more characters, counted with `mb_strlen`, so tags such as `PHP`, `CSS` and `API` keep their search link.

## Follow-ups

These stay open.

| Follow-up | Why it waits |
| --- | --- |
| Fix the primary button hover colour that the branding palette check now reaches | The classic and package cases fail at the hover against the preview sample on `bad83609` too (ADR 0066 stays open). [Evidence](../evidence/subject-discovery-release-a/README.md#adr-0066s-branding-palette-check) |
| Carry `return` through status changes, accepted answers, reactions, polls, pin, lock, move, reports and wiki edits | Each has its own redirect and response path; Release A covers the writes a reader makes while catching up. |
| Change the fresh-install public home from Boards to Discussions | Validate it on live traffic with the existing Public home setting first. |
| Tag pills and tag filters in the Inbox | A separate slice once the unread lens is live. |
| Per-row unread reply counts, participant counts, per-subject unread dots in the rail and global announcement pinning | Each needs a query and index budget measured on a populated forum. |
| Instant tag notifications and a **Following** menu on subject pages | Follow tag and the ADR 0064 daily digest remain the model. |
| A split reading pane inside Discussions | Out of scope for both releases. |
| Member-suggested tags and curated reading guides per subject | Deferred in ADR 0066. |

Physical-device checks also remain: iOS Safari and Android Chrome with their software keyboards, the phone header's route lines with each platform's system font, NVDA with a desktop browser, and VoiceOver on iOS.

## Measuring success

Release A adds no analytics. Success is read from the existing `http.request` telemetry and tables: guest opens of topics from Discussions; exits from empty intersections against clicks on a single subject; signed-in opens with `?unread=1` and returns through **Back to Discussions** or **Back to tag** after a reply or edit; and growth in tag follows and saved feeds.
