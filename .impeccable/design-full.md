---
name: Forum
description: A conventional, accessible interface for reading and participating in a community.
colors:
  surface: "#ffffff"
  surface-muted: "#f8fafc"
  surface-sunken: "#eef2f6"
  text: "#172b4d"
  text-body: "#243247"
  text-muted: "#475569"
  text-faint: "#526175"
  action: "#1d4ed8"
  brand-hover: "#1e40af"
  brand-subtle: "#e8efff"
  on-brand-subtle: "#1e3a8a"
  focus-ring: "#0b57d0"
  control-border: "#64748b"
  border: "#cbd5e1"
  border-soft: "#e2e8f0"
  success: "#18723c"
  surface-done: "#ecfdf3"
  on-done: "#14532d"
  warning: "#925700"
  surface-review: "#fff7e6"
  on-review: "#744400"
  danger: "#b42318"
  surface-danger: "#fff1f0"
  on-danger: "#912018"
typography:
  title:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.25
  headline:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.25
  heading:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.25
  list-title:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.5
  body:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
  prose:
    fontFamily: 'sans-serif'
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.65
  label:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.35
  meta:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: ".875rem"
    fontWeight: 400
    lineHeight: 1.5
  code:
    fontFamily: 'ui-monospace, "SFMono-Regular", Consolas, "Liberation Mono", monospace'
    fontSize: ".875rem"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  pill: "999px"
spacing:
  "1": ".25rem"
  "2": ".5rem"
  "3": ".75rem"
  "4": "1rem"
  "5": "1.5rem"
  "6": "2rem"
  "8": "3rem"
  "12": "4rem"
components:
  button-primary:
    backgroundColor: "{colors.action}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "9px 17px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.brand-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.action}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "9px 17px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.brand-hover}"
    textColor: "{colors.surface}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "9px 17px"
    height: "44px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
    height: "44px"
  rail-item-active:
    backgroundColor: "{colors.brand-subtle}"
    textColor: "{colors.on-brand-subtle}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
    height: "44px"
  status-pill:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.text-muted}"
    typography: "{typography.meta}"
    rounded: "{rounded.pill}"
    padding: "3px 10px"
  monogram:
    backgroundColor: "{colors.brand-subtle}"
    textColor: "{colors.on-brand-subtle}"
    rounded: "{rounded.pill}"
    size: "44px"
  composer-box:
    backgroundColor: "{colors.surface}"
    typography: "{typography.prose}"
    rounded: "{rounded.lg}"
---

# Forum visual system

Active direction since 2026-11-07, refreshed against the shipped forum on
2026-12-09. Paths in code spans are relative to the repository root.

## Overview

**Creative North Star: "Make reading and participating familiar, clear and accessible."**

Forum is the built-in presentation of the Community Inbox: durable topics in a
three-pane shell of board rail, list and reading column. ADR 0056 made it the
default in place of Imladris, and ADR 0057 retired Imladris's remaining
typography, marks and build pipeline; the previous guide is kept in
`docs/history/DESIGN-imladris.md`. This document governs visual decisions
beneath `PRODUCT_DESIGN.md`. It does not change forum behavior, authorization
or content.

The system is deliberately conventional. White and slate surfaces, dark slate
text and one blue for action read like the forums and inboxes people already
know, so attention goes to the conversation rather than the chrome. Interface
text uses the platform's own face; discussion prose uses the reader's own
default sans-serif at a larger size within a bounded measure. Density is
moderate and adjustable, but never at the cost of legible text or 44px targets.
The one exception is the links in a topic row's second line at 860px and
narrower, which take the 24px floor so the row stays short (ADRs 0072, 0077).

Character comes from precise details rather than ornament: a firm 3px focus
outline, explicit field boundaries, tinted subject pills and a composer whose
tools stay out of the way until they are wanted. Decorative fantasy stars,
textures and photograph backgrounds do not belong behind reading or
authentication content.

**Key Characteristics:**
- System interface fonts and relative text sizes
- Discussion prose in the reader's default sans-serif
- Independent light and dark palettes
- One blue for action; status and subject colors carry meaning only
- Flat reading surfaces; shadows only on what floats
- Visible focus and control boundaries
- Responsive rows and bounded reading measure

## Colors

A cool slate field with a single blue voice. Status and subject colors are
reserved for meaning.

The full source of truth is `resources/forum/tokens.css`. Light mode uses white
and slate-neutral surfaces with dark slate text and blue actions. Dark mode
uses dark slate surfaces, light text and pale blue actions. System mode follows
the operating system in CSS before paint. Each entry gives the light value
first, then the dark one.

### Primary

- **Action blue** (`#1d4ed8`; dark `#93c5fd`): links, primary buttons,
  secondary-button labels, the active top-bar surface and its underline, and
  the start edge of the selected rail row. It is also the information color.
  Primary and secondary buttons fill with `#1e40af` (dark `#bfdbfe`) on hover.
- **Selected wash** (`#e8efff` with `#1e3a8a` text; dark `#243c60` with
  `#dbeafe`): the selected rail row, member monograms, and staff and
  original-poster badges.
- **Focus blue** (`#0b57d0`; dark `#bfdbfe`): the keyboard focus outline and
  nothing else, always with a `#ffffff` (dark `#111827`) surround.

### Neutral

- **Page white** (`#ffffff`; dark page `#111827`, dark raised `#1f2937`): the
  page and raised content. In light mode both are white and borders do the
  separating; dark mode lifts raised content one step above the page.
- **Rail mist** (`#f8fafc`; dark `#182234`): the board rail and other soft
  grounds, such as blockquotes.
- **Sunken slate** (`#eef2f6`; dark `#263445`): status pills, wells, tool
  highlights and edit-conflict cards.
- **Ink** (`#172b4d`; dark `#f8fafc`): headings, titles and primary interface
  text.
- **Body ink** (`#243247`; dark `#e5e7eb`): discussion prose, rail labels and
  notice text.
- **Slate** (`#475569`; dark `#cbd5e1`): secondary text, metadata, help and
  placeholders.
- **Faint slate** (`#526175`; dark `#b6c2d1`): the quietest text tone. It
  still clears 4.5:1 on white and on sunken slate.
- **Field slate** (`#64748b`; dark `#94a3b8`): field, search, composer and
  secondary-button borders, the boundaries a person has to find.
- **Hairline** (`#cbd5e1`; dark `#475569`): card, pill, rail and divider
  borders. Purely decorative dividers may use the softer `#e2e8f0` (dark
  `#334155`).

### Status

- **Success green** (`#18723c`, surface `#ecfdf3`, text `#14532d`; dark
  `#86efac`, `#173d2d`, `#bbf7d0`): saved and done states, online presence and
  confirmation flashes.
- **Caution amber** (`#925700`, surface `#fff7e6`, text `#744400`; dark
  `#fcd34d`, `#44351b`, `#fde68a`): content held for review, away presence and
  the start bar of cautionary notices.
- **Danger red** (`#b42318`, surface `#fff1f0`, text `#912018`; dark `#fda29b`
  with a `#111827` label, `#472b30`, `#fecaca`): destructive buttons, invalid
  fields and failures.

The Messages surface tints its own grounds from the information blue
(`color-mix(in srgb, var(--info) 11%, var(--surface-page))`, with 6% for raised
and 14% for sunken surfaces), so a conversation reads as a separate room
without a second hue. Primary tags have eight private subject tones, described
with the tags under Components.

### Named Rules

**The One Blue Rule.** Blue is the only interface accent. Links, actions, selection and focus are all blue, and the legacy `gold`, `star` and `river` token families resolve to these blues and inks. Status hues mean status and tag tones mean subjects; neither is decoration, and no screen adds a second accent.

**The Contrast Floor Rule.** Ordinary text, including metadata, help and placeholders, needs at least 4.5:1 against its actual background. Meaningful control boundaries, states and graphics need at least 3:1 against adjacent colors where WCAG 1.4.11 applies. Decorative dividers may be lighter.

**The Not-by-Color-Alone Rule.** Never communicate an error, selection, presence or unread state through color alone.

## Typography

**Interface Font:** system-ui (with -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif)
**Prose Font:** the reader's default sans-serif
**Mono Font:** ui-monospace (with SFMono-Regular, Consolas, Liberation Mono, monospace)

**Character:** Familiar and unbranded. Use the platform's interface face
(`system-ui`, token `--font-ui`) for interface text and metadata
(`--font-meta`). Set discussion prose, messages and the composer in the
generic `sans-serif` family (`--font-prose`): it is the reader's own browser
default, which they can change, whereas `system-ui` is meant for interface text
and cannot be customised on some systems. Use system monospace (`--font-mono`)
only for code and exact identifiers such as keys, hashes, hex values, slugs,
ids, shortcodes, paths, hosts and versions. The optional stored `book` heading
preference uses a system serif; legacy preference keys remain readable without
loading the old web fonts.

### Hierarchy

- **Title** (700, 1.875rem, 1.25): page titles, such as a topic, board or
  directory heading.
- **Headline** (700, 1.5rem, 1.25): section headings, and the "Write a reply"
  heading of the expanded writing view.
- **Heading** (700, 1.25rem, 1.25): subsection headings.
- **List title** (600, 1.0625rem, 1.5): discussion titles in rows. They turn
  blue and underline on hover.
- **Body** (400, 1rem, 1.6): interface text, rail items, menus and settings.
- **Prose** (400, 1.125rem, 1.65): posts, messages and the composer, held to a
  `65ch` measure.
- **Label** (600, 1rem, 1.35): buttons and other commands. The active top-bar
  surface and the selected rail row use the same weight.
- **Meta** (400, .875rem, 1.5): timestamps, counts, help and chips. Rail
  category labels use it at 600.
- **Code** (400, .875rem, 1.6): code blocks, which scroll locally inside prose.

The root stays at `100%` of the browser's chosen default, and the member's
small, medium and large text preferences (87.5%, 100% and 112.5%) stay
proportional to it. These values are project design choices, not
WCAG-prescribed font sizes.

Use sentence case, explicit page headings and descriptive links. Keep
paragraphs left-aligned; let titles, descriptions, long names and URLs wrap.
Underline links within prose and help text.

### Named Rules

**The Sentence Case Rule.** Functional text is sentence case with normal letter spacing. Do not set capitals or tracking for labels, chips, tabs, table headers or headings; the Forum layer resets both for the retained layers (ADR 0057), so write labels in sentence case at the source, including labels built from stored values (`label_text()`). Counts, tables and times use tabular numerals.

**The Text Floor Rule.** Secondary text starts at `.875rem` (`--text-floor`): any smaller size in the retained layers is written `max(var(--text-floor), <size>)`, so it also scales with the member's text-size preference. Decorative monogram initials and icon glyphs are exempt.

**The 16px Field Rule.** On touch screens (`any-pointer: coarse`), text in fields and the composer never drops below 16px, even with the small text preference, so Safari does not zoom the page when a field takes focus. The `--text-field-min` token carries the floor.

## Layout

Preserve the existing Discussions, Boards, Inbox and Messages routes, and the
three-pane behavior of Boards, Inbox and Messages. Desktop chrome has a quiet 72px header, a clearly separated 240px
board rail and a readable content column, within a 1440px maximum width. Use
explicit list rows, filters, timestamps and reply counts. Keep density
settings, but do not make text illegible to fit more rows.

- **At 860px and below,** one slimmer layout holds on every page; its rules are
  under Phones and small tablets. The rail becomes the existing accessible
  drawer, composer tools grow to 44px targets, and operator areas fold into a
  disclosure headed by the current area.
- **From 861px to 1023px,** a member's four routes use the text floor with
  6px side padding. Expand search at 1180px and the account name at 1280px.
  Keep the avatar target at least 44px in both directions.
- **On Boards,** signed-in members see the optional tagline and directory
  title once: in the context row from 861px, and beside the order on a phone.
  Guests see the title with the introduction. Keep the active route visible in
  both cases.
- **At 900px and below,** Messages becomes a single pane that moves between the
  list and the conversation.
- **From 861px,** discussion rows align replies and activity in columns beside
  the title (`minmax(0, 1fr) 5.5rem 6rem`). Below that width the time ends the
  title's line and the replies end the row.
- **From 1280px,** with the Inbox reading pane open, the queue keeps the
  upstream 410px width and the topic fills the remaining frame. The compact
  reply field must fit a full line, including padding, at the member's chosen
  text size.
- **From 1400px,** with the board rail closed, Messages shows its details
  column.
- **At 480px tall or less,** including high browser zoom, the header and the
  topic's reply dock scroll with the page instead of sticking, so they do not
  cover the posts that keyboard focus moves to.
- **At 320px wide,** the page must not overflow. Code blocks and genuinely
  two-dimensional tables may scroll locally.

The topic header keeps its facts in two rows at every width: identity first,
then actions. Spacing follows the `--space-*` steps in the frontmatter, a
quarter-rem scale from 4px to 64px; controls keep fixed padding where a 44px
target must hold (9px 17px for buttons, 10px 12px for fields and rail items).
Prose holds a 65ch measure, and settings help and descriptions hold 60ch.

**Writing views.** A topic ends in a sticky reply dock with a compact one-line
field. Expand opens the reply as a full writing view: fixed, on the page
ground, sized to the visual viewport, with a 64rem content column, a "Write a
reply" heading and a Back to topic control. New topics are written on the
dedicated compose page, whose optional details are native disclosures. On
phones both, and an expanded correction, are one page as tall as what is
visible above the keyboard: its name and its action on the first line, where it
goes and who is writing on the second, the words, and the tools along the foot.
The words scroll between them, and Preview takes their place.

### Phones and small tablets

At 860px and narrower the screen belongs to the first item of the page
(ADR 0077). `resources/forum/phone.css` holds these rules.

- **Header:** a 48px row with the menu, the forum's name, search, New, the bell
  and the member's picture scrolls away. A 45px row of sections stays. Unread
  counts are plain blue figures after the labels, in room their targets keep at
  zero too. Below about 22.5rem they go under the labels. Below 17.75rem the
  sections pair up. Keep complete labels at the text floor or larger.
- **Page names:** a page says its name once. The lit section names Discussions,
  the Inbox and Messages. A board, a tag and a topic start with their way back.
- **Sizes:** 22px for a page's name and a topic's title, 19px for a tag's name,
  16px for a row's title and 17px on 1.5 lines for reading text. Body text and
  labels keep their sizes, and nothing is under 14px.
- **Lists:** rows, posts and groups of settings run from margin to margin with a
  hairline between them, without frames or grounds of their own. The margin is
  16px, or 5% of a very narrow window. An unread dot sits in it.
- **Controls:** a 44px target around something drawn 30 to 32px tall. Search,
  New, Star, Watch, Topic tools and Board details are 20px marks without a
  frame, with a name that is read out.
- **Subjects and states:** a 10px square in the subject's border color before its
  plain name; a state is its mark and its word in its own color.
- **Scrolling:** the page scrolls, never a list inside it. Only the sections
  stay, or the head of an open conversation. At 480px of height or less they
  scroll away as well.
- **Enlarged text:** at twice the size and at 320px no word breaks, nothing is
  drawn over anything else and nothing is wider than the screen.

### Named Rules

**The Three-Pane Rule.** Boards, Inbox and Messages keep their routes and their three panes. At 860px and below the rail becomes a drawer; it is never removed.

**The Short-Viewport Rule.** On viewports 480px tall or less, nothing sticks: the header and the reply dock scroll with the page. Only the Inbox's selection bar and its messages stay, at the top, because they answer what the member just did.

## Elevation & Depth

Flat by default. Reading surfaces (rows, posts in a topic, the rail, the
composer and panels) separate by borders and tonal grounds. Shadows mark what
floats above the page or answers the pointer; discussion rows answer the
pointer with a sunken ground instead. Dark mode keeps the same shadow values,
where they barely register, and shows depth through its lighter raised ground
(`#1f2937` on a `#111827` page).

### Shadow Vocabulary

- **Resting** (`--shadow-xs`, `box-shadow: 0 1px 2px rgb(15 23 42 / .06)`):
  primary buttons and cards at rest.
- **Raised** (`--shadow-sm`, `box-shadow: 0 2px 6px rgb(15 23 42 / .1)`): menu
  panels for create, Inbox and row actions, admin cards and the switch knob.
- **Lift** (`--shadow-md`, `box-shadow: 0 4px 16px rgb(15 23 42 / .12)`):
  hover on board rows and tag cards, the post toolbar while its post is hovered
  or holds focus, tooltips and the identity menu.
- **Float** (`--shadow-lg`, `box-shadow: 0 12px 32px rgb(15 23 42 / .16)`):
  popovers, including the post menu, composer tool panels, suggestions, the
  emoji dialog, the reaction picker and toasts. Drawers and dialogs use
  `--shadow-xl`, currently the same value.

Stacking follows three named layers: chrome (`--z-chrome`, 40), scrim (55) and
drawer (60). A popover that must cover the header sits one or two steps above
chrome, and the expanded writing view three.

Transitions are short and plain: `--dur-fast` (100ms) for interaction
feedback, `--dur-base` (160ms) for disclosures and `--dur-slow` (200ms), all on
`ease`. The operating system's reduced-motion setting and the member's own
reduced-motion preference both remove them.

### Named Rules

**The Flat Reading Rule.** Posts in a topic stream, discussion rows, the authentication card and the composer carry no shadow at rest. A shadow means something floats above the page or answers the pointer.

**The Focus-Is-Not-Elevation Rule.** Keyboard focus is an outline with a contrasting surround, never a shadow token, and it stays visible above every layer.

## Shapes

Gently rounded rectangles for controls and containers, full pills for short
labels, and circles only for people.

- **Small corners** (4px): Primary-tag pills, composer tool buttons and the
  options in the reaction picker.
- **Default corners** (6px): buttons, fields, search, rail items, menus and
  notices.
- **Large corners** (8px): cards, the composer box, the authentication card and
  posts.
- **Extra-large corners** (12px): only the top of phone sheets.
- **Pills** (999px): status pills, role badges, reactions on posts, the
  presence count and switches.
- **Circles:** monograms and presence dots.
- **Rounded squares** (3px radius, 1.5px stroke): Primary-tag dots, so a
  subject never reads as a person or a status light.
- **Square rows:** discussion rows have no corners and no shadow; borders
  separate them.

Borders do most of the work. Containers and pills take a 1px hairline,
controls a 1px field-slate border and an invalid field a 2px danger border.
Operators can retune the corner scale in branding without leaving this
language: crisp (2, 3, 6 and 8px), the default (4, 6, 8 and 12px, stored under
the compatibility key `imladris`) or soft (6, 8, 12 and 12px). The rail ground
can be sunken, flush or raised.

### Named Rules

**The Round-Means-Person Rule.** Circles are for people: monograms and presence. Everything else is a rounded rectangle or a pill.

**The One-Edge Rule.** A colored bar on a single edge means selection, quotation or caution: the 3px underline of the active top-bar surface, the 2px start edge of the selected rail row, the 3px field-slate bar beside blockquotes and the 3px amber bar beside cautionary notices. Do not add one for decoration.

## Components

Familiar, native controls with firm boundaries. Nothing hides its affordance.

Authentication, account, moderation and administration surfaces share the same
typography, field boundaries and focus treatment. Keep native labels, inputs,
buttons, links and disclosures. An accessible library does not replace testing
the assembled interface.

### Buttons

- **Shape:** gently rounded (6px), at least 44px tall, label centred.
- **Primary:** action blue fill with a white label (dark: pale blue with a
  near-black label), 1rem semibold, 9px 17px padding and the resting shadow.
- **Hover / Focus:** on hover, primary and secondary buttons alike fill with
  the hover blue (`#1e40af` with a white label; dark `#bfdbfe` with a
  near-black label). Focus draws the standard 3px outline, offset 3px, with a
  2px contrasting surround.
- **Secondary:** raised surface, action-blue label and a 1px field-slate
  border, without a shadow. Ghost buttons, the star and Topic tools toggles and
  the create trigger share it.
- **Danger:** danger fill with a white label (dark: a near-black label on
  `#fda29b`); hover mixes in 18% black.

Primary buttons have a filled action surface and a verified contrasting label.
Secondary controls use an explicit border. A control taller than its label
centres the label. Focus uses a real 3px outline with offset and a contrasting
surround; preserve the outline in forced colors. Use a 44px target for primary
controls, navigation and icon buttons. WCAG 2.2 AA's 24px minimum and
exceptions are documented separately.

### Chips, pills and badges

- **Status pills** ("Open", "New"): sunken slate ground, slate text and a
  hairline border in a full pill, .875rem with 3px 10px padding. A topic's
  workflow state on a row (Solved, Needs answer, Decision, Archived) keeps its
  word and puts its 1em mark first.
- **Role badges** ("OP", "Staff"): the selected wash and its dark blue text
  with a hairline border, in a pill.
- **New topic chip:** the base chip's brand-subtle fill and ink, beside an
  unread title the reader has never opened. In forced colors it takes a
  `ButtonText` border.
- **Presence count:** success surface and success text, in a pill.
- **Reactions:** pills with a hairline border and a tabular count. The picker
  shows all nine reactions at once, three to a row, each with its name; an
  operator's longer custom set scrolls within a 280px cap.

### Primary and Secondary tags

A Primary tag pairs its subject name with a small rounded-square dot. In the
board rail the dot sits beside the label below **Explore**; a phone's side menu
starts with these tags. From 861px, on discussion rows, board rows, topic
headers and catalogue cards, the label uses a semibold, tinted pill with a
visible border. At 860px and narrower the dot stands before the plain name
instead, and a row names only its first subject. Primary subjects come
first. Secondary subjects use quieter links on rows, underlined labels with a
hairline border on topic headers, and the standard tag icon in the catalogue.
The group heading, label treatment and order distinguish the two kinds even
when their colors look alike.

The eight tones are **neutral, blue, indigo, violet, teal, emerald, amber and
rose**. Each has private Forum ink, fill and border tokens in light, explicit
dark and system dark. Neutral is the fallback. These tokens sit outside the
package theme API. Pill text must reach 4.5:1 against its fill, including on
hover. The pill border and the rail dot need 3:1 against the adjacent surface,
including a selected rail row under an active package theme. In forced colors,
use system colors for the pill and dot borders and keep the keyboard focus
outline visible.

Allow long subject names to wrap within their links at Large text. On phones,
keep rail links, catalogue links, a topic's own tags and the choices of the
**Subjects** menu at least 44 by 44 CSS pixels; a row's subject takes the row
link floor. Secondary links are underlined from 861px. The title leads each
row, with replies and activity aligned in columns from 861px. Primary subject headings carry a dot in both the
guest page and member context bar. Edit the light palette in `tokens.css` and
the shared explicit-dark and system-dark palette in `tag-tones-dark.css`.
[Light palette](../resources/forum/tokens.css) · [Dark palette](../resources/forum/tag-tones-dark.css) · [Phone examples](../docs/evidence/release-4-discovery/README.md)

### Discussion rows

For a signed-in member with read tracking on, every row on Discussions and
subject pages reserves a 20px start gutter, so read and unread titles share
one left edge. An unread row puts the 8px unread dot (`--accent-2`, as on
board rows and the Inbox) in that gutter, sets its title at weight 700, and
adds an **Unread →** link to the first unread post beside the
reply count. Read titles, and every title for guests, stay at weight 600. The
dot is never the only cue: the weight, the jump link and the **All | Unread**
lens carry the state, and in forced colors the dot uses `Highlight`.

The meta line names the starter as plain text, **Anonymous** for an
anonymous opening post, with "by" read to a screen reader only, and puts a
lock icon before a private board's name. Sorted by Newest, the time column
reads **Opened**. From 861px the title stays an ordinary link, never a stretched
overlay, so the board, tag and **Unread →** links keep their own boxes.

At 860px and narrower the time ends the title's line. Under the title come the
state, the first subject, and who opened the topic in which board, with the
reply count at the end. The title's link covers the row, and the board and
subject links lie over it at 24px or more (ADRs 0072, 0077). The title opens the
first unread post, so **Unread →** is left out, and **New topic** is only read
out. A board's rows and the Inbox's follow the same order. Text must reach 4.5:1 and
the dot 3:1 in light, explicit dark, system dark and under a package with
operator branding.
[Measurements](../docs/evidence/subject-discovery-release-a/README.md)

### Cards / Containers

- **Corner Style:** 8px.
- **Background:** raised surface (`#ffffff`; dark `#1f2937`).
- **Shadow Strategy:** the resting shadow; see Elevation & Depth.
- **Border:** 1px hairline.
- **Internal Padding:** 18px. The authentication card is flat, with 28px
  padding within a 432px maximum width.

Posts in a topic stream are not cards. They sit flat on the page, and their
toolbar floats in with the lift shadow when the post is hovered or holds
focus. Flash messages use the success surface and text; toasts float.

### Inputs / Fields

- **Style:** 1px field-slate border, 6px corners and the raised surface, at
  least 44px tall with 10px 12px padding and 1rem text (16px at least on touch
  screens).
- **Focus:** the standard focus outline. The composer box takes focus as a
  whole (`:focus-within`) with the same 3px ring, so the field inside draws
  none of its own.
- **Error:** an invalid field (`aria-invalid`) takes a 2px danger border and
  always a written message.

### Navigation

- **Top bar:** 72px on the raised surface from 861px; a phone's two rows are
  under Phones and small tablets. The community name is 1.125rem bold
  with slightly tightened tracking (-.015em). Surface links are 1rem at weight
  500; the active one turns action blue at 600 with a 3px underline bar.
  Search is a bordered 44px field.
- **Board rail:** 240px on the rail mist ground with a hairline inline-end
  border. Items are 44px tall with 10px 12px padding and 6px corners, in body
  ink. The selected item takes the selected wash, weight 600 and an
  action-blue start edge. Category labels are .875rem semibold, in sentence
  case. Below **Explore**, Primary tags list with their dots.
- **Drawer:** at 860px and below, the rail opens as a drawer that owns keyboard
  focus while the page is covered and restores visible focus on dismissal or
  resize. Native fragment links keep navigation working without JavaScript. It
  leaves out what the header over it holds: Primary tags, followed tags, **All
  tags**, folders, saved feeds, boards, **Connections** and who is online.
- **Operator areas:** horizontal area links above 860px; a native disclosure
  headed by the current area at 860px and below. Both use the same ordered,
  role- and flag-gated destinations.

### Menus and popovers

- Menus and popovers use the raised surface, a 1px border, 6px corners and the
  float shadow. The post menu is at least 188px wide.
- Composer tool panels open upward from their toggle. One that doesn't fit
  above and has more room below opens 4px below it instead, as on the desktop
  New topic page and in a phone's expanded reply. On phones they are fixed and
  anchored to the toggle. Like the post and account menus, each item is a
  muted icon and a one-line label read from the start edge.
- Destructive choices confirm in place. Delete opens a short question with a
  danger button and a plain "Keep it" that closes the menu and returns focus to
  its button.

### Composer

The composer is the forum's signature component: calm at rest, with its tools
one step away.

- **Box:** raised surface, 1px field-slate border and 8px corners, without a
  shadow; focus rings the whole box. Text is the prose face at 1.125rem (never
  below 16px on touch screens), and the field grows with its content.
- **Tools:** Format and Insert groups of compact toggles (2rem tall, 4px
  corners, a 1px hairline border, body-ink text) that grow to 44px at 860px
  and below; the open toggle sits on sunken slate with a strong border. Their
  panels float with the float shadow, above the toggle or below it as Menus
  and popovers describes, at least 12rem wide and otherwise as wide as their
  labels. Items are a muted 16px or 20px Fluent icon and a
  one-line label, 2rem rows that grow to 44px with the toggles, highlighting
  on sunken slate; a format already applied at the caret takes the brand tint
  and semibold. Format sets its eleven formats in two columns above a hairline
  and **Show formatting row**, whose check shows while the row is on. Insert is
  one column, with the image limit as a muted caption under **Attach images**.
  On phones Format also holds **Source**, and
  a panel spans the screen less 8px gutters, at most 24rem. Short
  viewports can require scrolling; opening or repositioning a scrolling
  panel aligns its lower edge between rows.
- **Reply dock:** a topic's reply starts as a one-line field in a sticky dock.
  Expand opens the writing view described under Layout; Back to topic returns.
- **Link dialog:** a native dialog over the scrim.
- **Notices:** the cross-board notice, the edit conflict and the
  unsaved-changes prompt are raised, bordered panels with 6px corners and an
  amber start bar. Conflicting versions sit side by side on sunken cards in an
  auto-fit grid.
- **Compose page:** Topic details is a disclosure. Its summary names the
  board and draws Chevron Down.

### Icons

Uploaded community logos take precedence. The default conversation bubble
yields to the name when space runs short. Below 3.5rem of brand space use
the bubble alone; a phone shows the name alone until then. Keep the full home
link name, and show it in the drawer where the header had to cut it.
Icons are conventional Fluent System Icons (ADR 0060), Regular by
default and Filled for a selected state: one five-point star for starring and
commends, filled once set; a settings mark for Topic tools; a sparkle only for
generated Living Brief content; the Comment family for discussion and Chat for
conversations; and muted, task-relevant empty-state marks. Icons draw at 16px,
or 20px for members who choose larger icons, with artwork made for that size;
row marks, reactions and empty-state marks keep their own sizes. Icons are
filled artwork in the text color; do not stroke them, and do not draw one by
hand: templates use the icon partial (`templates/partials/icon.php`), the
composer its generated copy of the set. A control's glyph comes from the set:
do not type `×`, `+`, `−` or a triangle in an icon's place, in a template, a
script or a stylesheet's `content`. Arrows in link text, `#`, `·` and `/` are
type and stay type. The icon catalogue
(`docs/design-system/icon-catalogue.html`) lists every icon with its job.
Authored images retain their existing content and alternative-text behavior.

**Marks in place of repeated words** (ADR 0072). One idea has one mark,
drawn the same wherever it appears. On topic rows a repeated count is its
mark and its number (the replies mark and `2`) and a time is a short stamp
(`now`, `15m`, `3h`, `2d`, `1w`, `4mo`, `1y`); the noun and the long time stay
in the markup for a screen reader, and the full date is the tooltip. Pinned
and Locked are bare marks after the title's last word, named with
`role="img"` and `aria-label`. The author is shown without "by", which stays
for a screen reader, so a board name beside it keeps its `#`. A state pill keeps its word and puts its mark
first; so does the Inbox reason pill. A row mark that stands for a word is
16px and a pill's mark `1em`, whatever the icon size. The words on
navigation, menus, buttons and settings stay. Rail items, menu items and
profile tabs keep their words and lead with their mark (`.label-mark`): muted
beside the label, in the item's own ink when it is current, selected, receding
or locked, and at the member's icon size. A board leads with its number
symbol; a private or hidden board is told by its lock or eye-off, named
Private or Hidden with `role="img"`, `aria-label` and `title`, in place of a
word pill. A rail row grows to fit a long name. In a topic's header each state
pill leads its word with its mark, an open topic's with a circle, and Topic
tools states the same status with the same word and mark; the byline's reply
count and the participants summary are a mark and a number; the reader's watch
carries its bell, or the bell-off, before its word. A board's access and
archive facts lead their words with the globe, the lock, the eye-off or the
archive mark. The participants and Board details disclosures end with the
set's chevron, turned down when open, in place of the browser's triangle,
and so does a guest's Status history. The operator console's area links lead
with their marks in the wide tier and the phone's Admin areas menu; the wide
tier leaves them out where they would make it scroll, measuring its own width
against its labels at the reader's text size. A switched-off area keeps its
mark in its own faded ink. The branding preview draws the marks members see.

### Monograms

Circular initials on the selected wash, in its dark blue text at weight 600,
sized to their context: 24px in the composer's identity chip, 44px beside
posts and 84px on a profile. At 860px and narrower: 28px in the header, 36px
beside posts, 32 to 40px in lists of people, and 56px on a profile.

### Profile cover

From 861px the profile header is a deliberate exception: an ink band
(`#172b4d`) with white text in both themes, with focus drawn in the pale cover
accent (`#bfdbfe`). Its values stay literal so the band does not flip with the
theme. A phone has no band: the picture, the name and the facts stand on the
page's own ground (ADR 0077).

## Do's and Don'ts

### Do:
- **Do** test actual rendered states in both themes.
- **Do** honor browser sizing, reduced motion and forced colors.
- **Do** use semantic tokens and familiar action labels.
- **Do** write labels in sentence case at the source, using `label_text()` for stored values.
- **Do** give primary controls, navigation and icon buttons a 44px target, and phone tag links 44 by 44 CSS pixels, except inside a topic row, whose board and subject links take the 24px floor (ADRs 0072, 0077).
- **Do** keep posts, rows and the composer flat at rest, and let menus, popovers, drawers and dialogs carry the shadow.
- **Do** confirm destructive actions in place, with a danger button and a plain way back.
- **Do** add or change a color in `resources/forum/tokens.css` for light, explicit dark and system dark together.

### Don't:
- **Don't** restore legacy font preloads, Imladris marks or fantasy-only UI labels.
- **Don't** set tracked capitals or sub-floor sizes for labels, chips or headers.
- **Don't** claim conformance from automated scans alone.
- **Don't** rewrite authored content as part of theme migration.
- **Don't** add a second accent, or use status hues and tag tones as decoration.
- **Don't** restyle focus inside a cascade layer: the Forum theme's unlayered `:focus-visible` rule (in `theme.css`) overrides any outline set in the `application` layer.
- **Don't** stroke, redraw or hand-draw icons, or type a character in an icon's place.
- **Don't** put decorative stars, textures or photograph backgrounds behind reading or authentication content.
- **Don't** let the header or the reply dock stick on viewports 480px tall or less.
- **Don't** edit generated CSS in `public/assets/`; edit `resources/forum/` and rebuild.
- **Don't** add inline styles or scripts; the strict Content Security Policy blocks them.

## Runtime ownership

1. `resources/forum/components.css` retains compatible structural components.
   The generator wraps these in `forum.components` in `forum-base.css`.
2. The ordered sources in `resources/forum/application/` generate
   `public/assets/app.css`, which holds feature layout in the `application` layer.
3. The builder assembles `tokens.css`, `theme.css`, `discovery.css`,
   `writing.css` and `phone.css` from `resources/forum/` into the unlayered
   `forum-theme.css`. Both dark modes include the same private tag palette from
   `tag-tones-dark.css`. `phone.css` comes last and holds the whole layout at
   860px and narrower (ADR 0077); Discovery's columns for wider screens live in
   `resources/forum/application/discovery.css`.
4. Editor styles, declarative theme packages and operator branding retain their
   existing later precedence and validation rules.

Run `composer build:forum`, then `npm run build`; use `composer check:forum`
and `npm run check:assets` to verify generated inputs. Do not edit generated
Forum CSS directly. Icon artwork lives in `resources/icons/`;
`composer build:icons` regenerates `src/Support/IconSet.php`. The Imladris
build, runtime CSS and web fonts are retired (ADR 0057). Fingerprinted files of
the last three deployed releases remain published until they age out
(ADR 0041); the design archive stays in `docs/design-system/imladris/`.

Saved `classic`, `imladris` and other established values are compatibility keys,
not names for the current visual system. No database migration rewrites member
preferences, community copy, reaction names or operator package selections.

## Accessibility and validation

Target WCAG 2.2 AA, including applicable Level A requirements. Test both themes,
keyboard navigation, focus recovery, 320 CSS px reflow, text spacing, text
enlargement, reduced motion, forced colors and the no-JavaScript HTML floor.
Do not infer conformance from an axe scan or from token arithmetic alone.

Read `docs/design-system/forum-accessibility.md` for primary-source guidance,
reading research and the validation matrix, and
`docs/design-system/forum-library-evaluation.md` for the UI-library and
platform-primitive assessment. `tests/browser/forum-refinement.spec.ts` pins
the typographic contract in both themes at desktop and phone widths. Record
completed checks and remaining manual assistive-technology work in the
implementation evidence. Merge, deployment and production verification are
separate states.
