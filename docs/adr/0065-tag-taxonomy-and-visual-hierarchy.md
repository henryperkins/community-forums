# ADR 0065 · Tag taxonomy, visual hierarchy, and two-drop rollout

Accepted on December 7, 2026.

This decision adopts the [tag taxonomy and visual hierarchy scope](../superpowers/specs/2026-12-07-tag-taxonomy-and-visual-hierarchy.md) in two sequential drops starting from the verified Release 3 asset pin (`5040b05c`).

## Delivery sequence

1. **Drop 1 · Schema, admin curation, Primary rail, and visual hierarchy.** Ship migration `0088_tag_taxonomy`, admin curation at `/admin/tags`, Primary tags in the rail and phone drawer, Primary-first ordering across discovery and topics, and the eight-tone accessible Forum palette.
2. **Drop 2 · Optional Public home setting.** After guests can navigate from the new Primary rail to a matching topic and back at 320 px and 390 px in Chromium and WebKit, ship Admin → General’s **Public home** setting (`Boards` default vs `Discussions`) as a separate change.

## Locked details

1. **Boards links (Drop 2).** When Public home ships, update the topbar **Boards** link, both **Forum index** breadcrumbs (`templates/thread.php` and `templates/board.php`), the login prompt’s **read the boards** link (`templates/auth/login.php`), and their tests to use `/?pane=boards`. Brand lockups and general home links keep `/`.
2. **Rail deduplication and current state (Drop 1).** Primary tags appear immediately below Explore and before Followed tags, personal shortcuts, and boards for both guests and members, ordered by `position, name, id` and linking to `/tags/{slug}`. Deduplicate Primary and Followed tags by tag ID so a followed Primary tag appears once in Primary tags. Omit an empty Followed tags section and omit the “adds it to Followed tags in your navigation” helper line for Primary tags. A single-tag view (`/tags/{slug}` or `/discussions?tag={slug}`) announces exactly one current rail link; a multi-tag intersection marks Discussions current.
3. **Topic and catalogue ordering (Drop 1).** Apply the same subject order on discussion rows, board rows, topic headers, and catalogue browse: Primary tags first ordered by `position, name, id`, then Secondary tags alphabetically by `name, id`. Apply `position` only to Primary tags so a demoted tag retains its stored `position` (and `tone`) for later promotion while sorting alphabetically among Secondary tags.
4. **Accessible palette and contrast (Drop 1).** Define the eight allowlisted tones (`neutral`, `blue`, `indigo`, `violet`, `teal`, `emerald`, `amber`, `rose`) privately across light, explicit dark (`[data-theme="dark"]`), and system dark (`@media (prefers-color-scheme: dark)`), outside `ThemeTokenPolicy::TOKENS`. Drop 1 defined all three palettes in `resources/forum/tokens.css`. Release 4 keeps light values there and sources both dark palettes from `resources/forum/tag-tones-dark.css`. Escape `data-tag-kind` and `data-tag-tone` with safe fallbacks (`secondary` / `neutral`). Verify rendered text contrast ≥ 4.5:1 across modes and hover/current states, verify rail dot/outline contrast ≥ 3:1 against the actual rail surface (including the current row and active package themes), and keep visible system borders/focus in forced colours. [Release 4 decision](0066-release-4-discovery-and-css-ownership.md)
5. **Admin curation (Drop 1).** Extend `/admin/tags` with **Kind**, **Tone**, **Display order** (`0` to `2,147,483,647`), and a **Primary / Order** sort applied before pagination. On edit, omitted `kind`, `tone`, or `position` preserves the stored value; an explicit blank `position` returns 422 with the input preserved; `"0"` is valid. Promotion, demotion, and reordering preserve tag IDs and assignments, and merges keep the destination tag’s own kind, tone, and position.

[Multi-tag discovery](0062-multi-tag-discovery.md) · [Saved feeds and digests](0064-tag-saved-feeds-and-digests.md)
