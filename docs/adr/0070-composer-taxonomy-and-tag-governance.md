# ADR 0070 · Composer taxonomy Release B: the default board, the Primary-first picker and tag governance

Accepted for Release B on 2026-12-11. Release B adds no migration and one optional setting, `default_compose_board_id`. It changes neither `CapabilityRules`, `EnforcedCapabilities`, `ResolverParityService`, `SubmissionFingerprint`, the draft format nor `PostingService::createThread()`. [Scope](../superpowers/specs/2026-12-10-subject-discovery-and-composer-taxonomy.md) (Part II) · [Implementation plan](../superpowers/plans/2026-12-10-composer-taxonomy-release-b.md) · [Evidence](../evidence/composer-taxonomy-release-b/README.md)

## Where a new topic starts

With no board requested, `/compose` starts on the first board in this order that the member can post in: the administrator's **Default topic board**; the first open board that takes tags; the first open board; the first private board with posting floor `user` that takes tags; the first such private board; any board. An open board is public with posting floor `user`, so every member can see it and post there, and a private board the member belongs to is chosen only when no open board is available. Boards keep `allOrdered()`'s order. The automatic tiers therefore put staff-only rooms such as Announcements last, so an administrator who has not chosen a default is never dropped there. A configured default is kept for anyone who can still post there, including an administrator on a staff-only board. A slug, a legacy board ID, a fixed-board link, a resumed draft and its destination keep their meaning.

A tag prefill, which Discussions and tag pages send as `tag` or `tags`, adds two tiers in front: the Default topic board, then the first open board, each only where the member can use tags (`can_tag`). Otherwise the order above applies and the prefill goes unused, so a prefill never moves a topic to a private or staff-only board. The 2026-12-12 follow-up added both rules: before it, a Default topic board that takes no tags overrode a prefill, and a private board with posting floor `user` counted as open ([evidence](../evidence/composer-default-board-2026-12-12/README.md)).

The setting lives in `settings`, stored as an integer or JSON `null` (**Automatic**). The **Default topic board** card in `/admin/settings` offers Automatic and every board that is neither archived nor hidden. Its save is audited as `update_setting` with reason `default_compose_board_id`. A private default applies only to its members; everyone else gets the automatic choice. A saved board that is later archived, hidden or deleted is skipped for everyone, and one the reader can no longer post on is skipped for that reader. The card keeps offering a saved board that is staff-only, because administrators can still post there. A malformed stored value reads as Automatic.

## What the composer says

- **The board hint.** Under the board, one sentence states who can see the board and who can post there, for example `Private · Moderators and administrators can post`. `App\Support\BoardAccessHint` builds it from `visibility` and `post_min_role`, which `BoardPolicy::canPost()` reads, so a private, staff-only board never reads as open to every member. The select points at the hint with `aria-describedby`.
- **The tag prefill.** When the board changes, the address keeps the canonical `tag` or `tags` prefill the server resolved, so a reload keeps it.
- **Primary first.** Tags are listed Primary first. Without JavaScript, Secondary tags fold behind a closed **More tags (N)**, which opens when one of them is chosen or rejected.
- **The enhanced picker.** Up to eight Primary quick-picks, a removable chip for each chosen tag, a live count (`2 of 5 tags selected.`), and a search that matches names, slugs, descriptions and aliases and says when nothing matches. Every control changes a native checkbox, so drafts, the 10-second Undo and ADR 0068's fingerprint see what they saw before.
- **The placement notice.** A topic published from a Discussions or tag-page filter it does not match says `Topic published in #{Board}. It does not match your previous tag filter.`

## Who may change a topic's tags

`TagService::canEditThreadTags()` decides both the **Edit tags** control and `POST /t/{id}/tags`. Nobody may on a board that takes no tags or is archived, or without write rights. Then:

- the topic's author may, through `Cap::THREAD_TAG`, which is posting rights on the board;
- the board's assigned moderators, including plain-user deputies, and administrators may, through `Cap::THREAD_MANAGE_WORKFLOW` and `BoardAuthority::canModerate()`.

Both arms go through `AuthorityGate`, and a parity test over the seven actors of spec B3.1 finds no shadow mismatch.

**Behaviour changes.** A board's moderators and administrators can now edit any topic's tags on that board, and each change they make to someone else's tags is audited as `update_thread_tags` with the tag IDs before and after. Members can no longer edit tags on other members' topics. An actor who cannot read a topic gets 404 before any 403.

`TagService::updateThreadTags()` saves in one transaction that locks the thread, board, membership, requested tags and topic associations. It replaces only enabled public choices. Hidden and disabled associations are preserved, with their attribution, and do not use a slot in the five-choice form. The audit records the actual associations before and after the save; a save with no change produces no entry.

A save of more than five eligible tags is refused with `Remove one tag to save tags.` or `Remove {N} tags to save tags.`. Topic Tools reopens on its tags section with the visible choices still checked. The server-rendered error stays available inline when `app.js` does not load, including on phones with scripting enabled.

A move that hides a topic's visible tags, because the destination takes none, says so: `Thread moved. Tags are hidden on #{Board} because tagging is disabled there.`

## Decisions

From the spec:

1. **Topic details follows the composer writing views whenever JavaScript runs.** Wider than 860 px it is the sidebar and stays open. At 860 px and narrower it is the `#Board ▾` disclosure and starts closed, opening on load only for an error, a missing board, or a tag prefill the board can take. The server-rendered state, which readers without JavaScript see, opens in general mode, on a fixed board that takes tags and has some, and on an error or missing board.
2. **The board hint always states both visibility and who can post.**
3. **The mobile browse sheet is deferred.** Focusing **Search tags** lists every tag, and the quick-picks cover Primary tags.

From the plan:

1. **The tag controller checks only the read gate.** The service runs the remaining checks once, on locked rows, in `PostingService::withReadableThread()`'s order: it refreshes the gate from the locked membership before the read gate.
2. **One row shape for the authority method,** a `findWithBoard()` row; the locked save overlays the locked board's values.
3. **The admin card's copy, and Automatic stored as `null`,** so the audit reads `None`.
4. **`BoardAccessHint` reads unknown values as `BoardPolicy` does:** an unknown visibility as public, an unknown floor as members.
5. **Picker styles live in the unlayered `theme.css`,** beside the existing composer tag rules, so one component stays in one tier.
6. **Once the picker is enhanced, the static `Choose up to five tags.` line is hidden;** the live count replaces it.
7. **A closed Topic details section keeps its destination and chevron** wider than 860 px; the rule that hides them applies only while it is open.
8. **The listbox takes `tabindex="-1"`,** so touching or scrolling it keeps the list open. A press that starts on a chip or quick-pick also keeps it open until the pointer is released: closing it there shrank a page the arrow keys had scrolled, so the click missed its chip. WebKit does not focus a pressed button, so the press itself is tracked.
9. **The Release B browser spec copies its small helpers** from the Release A spec rather than refactoring a shipped spec.

## Qualification

Follow [ADR 0051](0051-simpler-release-contract.md). Browser evidence is one Chromium run of `tests/browser/composer-taxonomy-release-b.spec.ts`. The two-engine baseline matrix in the spec and this plan is not a release hold. The owner rejected it on 2026-12-11: it is slow, and it does not help.

## Follow-ups

| Follow-up | Why it waits |
| --- | --- |
| A mobile **Browse all tags** sheet (spec Part III) | The inline search and the quick-picks already reach every tag. |
| Fold the Release A and B browser specs' helpers onto one module | Changing a shipped spec was out of scope for this release. |

The 2026-12-11 maintenance follow-up closed the two composer issues originally listed here. The prefill marker remains available to draft reconciliation, but the phone disclosure opens only when the selected board can use that prefill. For an incomplete active package, `BrandPalette` emits paired fallbacks scoped to `.writing-form` and only for omitted aliases; complete built-in and package palettes keep their explicit semantic tokens. An alias the package sets only for dark mode is handed back by inheritance in the dark rules, so the writer shows the package's dark value ([2026-12-12 evidence](../evidence/writer-fallback-dark-alias-2026-12-12/README.md)). Topic details uses an opaque surface, and unpressed Primary dots inherit the quick-pick text colour. The contrast check samples a uniform image-backed colour when one is present and fails on an unresolved texture instead of excluding the pair. [Evidence](../evidence/composer-taxonomy-release-b/README.md#contrast)

Physical-device checks also remain: the iOS Safari and Android Chrome software keyboards over the picker and the phone `#Board ▾` disclosure, and NVDA and VoiceOver reading the count line, the no-match line and the pressed quick-picks.
