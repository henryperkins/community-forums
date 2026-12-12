# Fluent icon gaps and the icon catalogue

Short design, 2026-12-12. Baseline `main` @ `5ac42a37`. Approved by the owner in
conversation the same day; the choices marked **my call** were made while
writing this up and are his to overturn.

## Intent

One icon family everywhere, with nothing drawn by hand or typed. ADR 0060
already delivers that: every icon the forum draws is a Fluent System Icon, and
`IconsTest` passes on the baseline. A comparison of the forum with its icon-set
page found a few places where the forum breaks its own rule, a few characters
still doing an icon's job, and a page that describes the forum as it was on
2026-11-08. This closes those gaps and replaces the page with a catalogue
generated from the registry.

## Goals

1. The single **New topic** trigger draws Comment Add again.
2. The search page's two state marks draw artwork made for their size.
3. All nine reactions draw 20px artwork.
4. No typed character does an icon's job.
5. The guard fails if any of the above drifts back.
6. A catalogue of every icon, generated from `resources/icons/`, checked the
   way the icon set is, and published over the old icon-set page.

## Non-goals

- No new icon library, package, sprite or CDN.
- No new control, label or behaviour. Accessible names do not change.
- The 9px row marks keep their artwork. Fluent has 12px artwork for Pin, Lock
  Closed, Checkmark and Star; ADR 0060 accepted the current look, and that
  change needs eyes on a screen first.
- Arrows in link text, `#`, `·` and `/` stay as type.
- The new-topic composer's submit keeps Add
  (`AppImladrisFidelityHighImpactTest` pins it).
- No recorded asset release. That follows a deployment.

## Anti-goals

- A catalogue that has to be edited by hand to stay true.
- Rebuilding the set from the old page. It predates the set the forum ships.
- An icon that changes what a screen reader announces.

## Constraints

- **ADR 0060.** Names keep their jobs. Artwork comes from the pinned
  `@fluentui/svg-icons` 1.1.341 sources through `bin/build-icons.php`.
  `IconsTest` holds the set to exactly the icons drawn.
- **Strict CSP.** Templates draw through `partials/icon`; the composer through
  `actionIcon()`. No inline style or script in an application page.
- **CSS is regression-sensitive** (ADRs 0033, 0036, 0037). Rules are stated
  before they are edited, stay token-first and are pinned with browser
  evidence (PRODUCT_DESIGN §13).
- **Generated files.** Edit `resources/forum/` and `resources/icons/`, then run
  `composer build:icons`, `composer build:forum` and `npm run build`, in that
  order.
- **ADR 0024.** The Members console's disclosures carry a `+`/`−` glyph with
  empty alt text, approved by the owner and pinned by
  `members-console.spec.ts`.
- **ADR 0051.** One full `composer test` on the final candidate, generated
  asset checks, and focused browser evidence at the affected viewports.
  GitHub Actions is unavailable; evidence is local.

## Approaches

1. **Fix the forum; the registry stays the only source.** Chosen. The gaps are
   small and each has a precedent in the set.
2. **Rebuild from the icon-set page.** Rejected. The page is older than the
   forum's set; the comparison found seventeen discrepancies.
3. **Adopt an icon package or sprite.** Rejected. The inline partial is
   CSP-safe and already complete; a dependency would buy nothing.

Three smaller choices:

- **Seconded.** Its own name, `seconded`, on the 20px Checkmark, as
  `board-empty` took its own name on the 28px Comment Multiple. The
  alternative, passing a fixed scale from the template, hides a set decision
  in a call site. **My call.**
- **Members console disclosures.** Keep ADR 0024's `+`/`−` anatomy and draw it
  with Fluent Add and Subtract. The alternative, a chevron like other
  disclosures, would overturn an approved anatomy to settle a consistency
  question nobody asked. **My call.**
- **The catalogue.** A generated file in the repository, published to the
  page. A hand-kept page drifted once already.

## Design

### The three rule breaks

| Where | Now | Change |
|---|---|---|
| `templates/partials/create_control.php:14`, the single New topic trigger shown when Messages is off | `plus` (Add). It drew `new-topic` until `7a558c50`. | `new-topic` (Comment Add), as ADR 0060 §3 says. The New menu keeps Add. |
| `templates/search.php:117,124`, the empty and initial state marks, drawn at 30px | `search`: 16px artwork, or 20px with larger icons | New name `search-empty`: Search, 28px artwork only. Pin `search_28_regular.svg`. |
| `templates/partials/reaction_face.php`, Seconded, drawn at 18px | `check`: 16px artwork at the standard size | New name `seconded`: Checkmark, 20px artwork only. |

### Characters doing an icon's job

| Where | Now | Change |
|---|---|---|
| `templates/search.php:63`, a chosen tag's remove chip | typed `×` after the name | `x` (Dismiss), as `discussion_list.php:71` does |
| `public/assets/composer.js`, a chosen tag's remove chip | `label + ' ×'` | the label, then `actionIcon('x')` |
| `templates/partials/discussion_list.php:88`, a related tag's add link | `<span aria-hidden="true">+</span>` | `plus` (Add) |
| `admin/users.php` More filters and `admin/user_record.php` Suspend or ban | `summary::after { content: "+" / "" }`, `"-"` when open | `plus` and a new `minus` (Subtract) in the summary; CSS shows one by `[open]` |
| `.compose-details-summary::before` | `content: "▸"` / `"▾"`, switched off inside the writing form, so never drawn | Remove the dead rules and the line in the design guide that describes them |

The partial marks every icon `aria-hidden`, so the chips keep their
`aria-label` and the disclosures keep the names ADR 0024 pinned.

### Intended style rules

Stated before editing, per the constraint above. Values that depend on how the
result looks are settled in the browser and recorded in the evidence.

- **Members console disclosures.** Remove the two `summary::after` rules.
  `summary > .icon` takes `flex: none`, `margin-inline-start: auto` and
  `color: var(--text-faint)`, at the shared `--icon-size`. `.icon-minus` is
  hidden while closed and `.icon-plus` while open.
- **Related tags.** `.discussion-related-tag > .icon` aligns to the text and
  keeps a `var(--space-1)` gap before the name. The link's display, wrapping
  and 44px target do not change.
- **Remove chips.** No new rule expected: `.chip svg` already sizes an icon in
  a chip at 11px. If the search chip needs a gap it takes `var(--space-1)`.
- **Compose details.** Delete `.compose-details-summary::before`, its `[open]`
  twin and the `.writing-form` rule that hid them.

### The guard

`IconsTest` gains:

- `search-empty` and `seconded` in the single-size artwork case;
- a case that the single trigger draws `new-topic` and the New menu `plus`;
- a case that no typed character does an icon's job: no `×`, `✕`, `+`, `−`
  or disclosure triangle as a control's glyph in a template, no `×` in a
  script, and no such character in a stylesheet's `content`.

Integration tests pin the rendered markup. One browser spec,
`tests/browser/fluent-icon-gaps.spec.ts`, pins sizes, artwork and accessible
names, and `members-console.spec.ts` checks the icon in place of the glyph.

### The catalogue

- `resources/icons/catalogue.json` groups the icons and gives each a one-line
  job. The build fails if a registry name is missing from it, or it names an
  icon the registry lacks.
- `bin/build-icon-catalogue.php` writes
  `docs/design-system/icon-catalogue.html`: one self-contained page listing
  every icon by group, at each size and style it is drawn from, with its
  Fluent name, its job and the files that draw it. It embeds no date or
  commit, so `--check` is stable.
- `composer build:icon-catalogue` and `composer check:icon-catalogue`, and a
  unit test that runs the check.
- The page is documentation. It is not served by the application, so its
  inline style and script do not touch the CSP rule.
- The built file is published over the "RetroBoards Fluent Icon Set" page.

### Records

- ADR 0060 gains a dated follow-up section. It records the three fixes, the
  typed-character rule, and that the Members console glyph is now Fluent
  artwork under ADR 0024's anatomy.
- The design guide (`.impeccable/design-full.md`, `.impeccable/design.json`)
  gains the typed-character rule and loses the stale compose-page line.
- `resources/icons/README.md`, `CHANGELOG.md` and this archive's index are
  updated. Evidence goes in `docs/evidence/fluent-icon-gaps-2026-12-12/`.

## Left to the builder

- Exact alignment values for the related-tag icon and any chip gap.
- Catalogue layout and grouping detail.
- The wording of test names and evidence captions.
