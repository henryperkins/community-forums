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
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.25
  headline:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1.625rem"
    fontWeight: 700
    lineHeight: 1.25
  heading:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1.0625rem"
    fontWeight: 700
    lineHeight: 1.3
  list-title:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.27
  body:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
  prose:
    fontFamily: 'sans-serif'
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: ".9375rem"
    fontWeight: 600
    lineHeight: 1.35
  control:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: ".9375rem"
    fontWeight: 400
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
    padding: "0 14px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.brand-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.action}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "36px"
  button-secondary-hover:
    backgroundColor: "{colors.brand-hover}"
    textColor: "{colors.surface}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "36px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "36px"
  rail-item-active:
    backgroundColor: "{colors.brand-subtle}"
    textColor: "{colors.on-brand-subtle}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "4px 10px"
    height: "34px"
  status-pill:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.text-muted}"
    typography: "{typography.meta}"
    rounded: "{rounded.pill}"
    padding: "3px 10px"
  role-badge:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.text-muted}"
    typography: "{typography.meta}"
    rounded: "{rounded.sm}"
    padding: "0 6px"
  monogram:
    backgroundColor: "{colors.brand-subtle}"
    textColor: "{colors.on-brand-subtle}"
    rounded: "{rounded.pill}"
    size: "40px"
  composer-box:
    backgroundColor: "{colors.surface}"
    typography: "{typography.prose}"
    rounded: "{rounded.xl}"
---

# Forum visual system

Active direction since 2026-11-07, refreshed against the shipped forum on
2026-12-09. Paths in code spans are relative to the repository root.

## Overview

**Creative North Star: "Make reading and participating familiar, clear and accessible."**

Forum is the built-in presentation of the Community Inbox: durable topics in a
three-pane shell of side list, list and reading column. ADR 0056 made it the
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
moderate and adjustable, but never at the cost of legible text or of 44px
targets by touch. With a mouse a control may be as small as it is drawn, 28 to
40px (ADR 0078), and the links in a topic row's second line take a 24px floor at
every width (ADRs 0072, 0077).

Character comes from precise details rather than ornament: a firm 3px focus
outline, explicit field boundaries, a colored square for each subject and a
composer whose tools stay out of the way until they are wanted. Decorative fantasy stars,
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
  secondary-button labels, and the active top-bar surface with its underline.
  It is also the information color.
  Primary and secondary buttons fill with `#1e40af` (dark `#bfdbfe`) on hover.
- **Selected wash** (`#e8efff` with `#1e3a8a` text; dark `#243c60` with
  `#dbeafe`): the selected rail row, the choice in use in a menu and the
  fallback for monograms on older browsers.
- **Focus blue** (`#0b57d0`; dark `#bfdbfe`): the keyboard focus outline and
  nothing else, always with a `#ffffff` (dark `#111827`) surround.

### Neutral

- **Page white** (`#ffffff`; dark page `#111827`, dark raised `#1f2937`): the
  page and raised content. In light mode both are white and borders do the
  separating; dark mode lifts raised content one step above the page.
- **Soft slate** (`#f8fafc`; dark `#182234`): soft grounds, such as
  blockquotes. The side list stands on the page's own ground.
- **Sunken slate** (`#eef2f6`; dark `#263445`): the search field at rest, the
  choice in use of a pair, status and role badges, wells, tool highlights and
  edit-conflict cards.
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
- **Hairline** (`#cbd5e1`; dark `#475569`): card, pill and field-group borders.
  The lines between rows, under the header and beside the side list take the
  softer `#e2e8f0` (dark `#334155`).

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

- **Title** (700, 1.5rem, 1.25): a page's name. Operator pages keep 1.875rem.
- **Headline** (700, 1.625rem, 1.25): a topic's title. A phone writes it and a
  page's name at 1.375rem, and a tag's name at 1.1875rem.
- **Heading** (700, 1.0625rem, 1.3): the parts of a page, such as a group of
  settings or **Recent activity**. Operator pages use 1.5rem and 1.25rem.
- **List titles** on Discussions and board pages use 1.0625rem on a 1.35rem
  line at computer widths. The Inbox keeps 1rem. Use weight 600 for read
  titles on a computer, 500 on a phone and 700 for unread titles. Hover
  turns a title blue and underlines it.
- **Body** (400, 1rem, 1.6): interface text and help.
- **Prose** (400, 1.0625rem, 1.55): posts, and the words you write at 1.5. A
  message is 1rem on 1.5. Lines hold at most 65ch, about 80 characters.
- **Label** (600, .9375rem, 1.35): buttons, the active top-bar surface and the
  selected rail row. Buttons are 1rem on a phone.
- **Control** (400, .9375rem, 1.35): menu choices, the side list, the words on a
  page's line and what you type in a form. Fields are 16px at least on touch
  screens.
- **Meta** (400, .875rem, 1.5): timestamps, counts, help and chips. The side
  list's group names and a list's small headings use it at 600.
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
three-pane behavior of Boards, Inbox and Messages. The forum has one layout for
every width (ADRs 0077, 0078), and `resources/forum/layout.css` holds it. Its
frame is at most 1440px wide: a slim header, the side list and the page.

### Every width

- **The first item leads.** A page starts with one line, 56px high and 48px on a
  phone: its name, the choice that changes what the list shows, and its tools at
  the end. The list begins under it. What a list means is said once, after it.
- **One of each.** The header's **New** is the only way to start a topic from a
  list. A page doesn't repeat the header, the path or its own name, and a group
  isn't boxed when a line and a heading already say where it starts.
- **Rows.** Topics, conversations, notifications, results and people are plain
  rows with a hairline between them, without frames, shadows or grounds of their
  own. An unread dot sits in the page's margin.
- **Text** starts at the page's margin: 32px beside the side list, 24px below
  1024px, and 16px or 5% of the window on a phone.
- **Targets** are 44px by touch, whatever is drawn inside them. With a mouse the
  tools on a page's line keep 44px. A row of the side list is 34px, fields and a
  form's buttons are 36px, a post's tools 32px, and a topic's star and ⋯ in the
  Inbox 28 by 32px.
- **Pointing** at a short time, a count or a mark says the rest in a tooltip.
  The same words are read out, and paper prints times whole. What appears on
  pointing also appears on keyboard focus and stands still by touch.
- **Scrolling.** The page scrolls, never a list inside it. The exceptions are
  the Inbox's list beside its reading pane, the panes of Messages and the words
  of a page to write on.
- **At 480px tall or less,** including high browser zoom, nothing is pinned: the
  header and the reply box scroll with the page.
- **Enlarged text:** at twice the size, and at 320px, no word breaks, nothing is
  drawn over anything else and nothing is wider than the window. Code blocks and
  genuinely two-dimensional tables may scroll locally.

Keep density settings, but do not make text illegible to fit more rows. Spacing
follows the `--space-*` steps in the frontmatter, a quarter-rem scale from 4px to
64px. Settings help and descriptions hold 60ch, and prose 65ch.

### Computers

From 861px:

- **Header:** one 56px line, for visitors too: the side list's switch, the
  forum's mark and name, the sections, search, **New**, the bell and the member's
  picture. Outline **New** while writing so the submit action stands out.
  Otherwise **New** is the only filled action. Search is a 36px field when
  the header has 62rem inside its padding and an icon below that. The bell
  keeps its count beside it, with the same 2rem reserved as Inbox and Messages.
  When enlarged text no longer fits, the sections take a second line.
- **Side list:** 232px, wider with larger text, on the page's own ground. It
  lists Primary tags, followed tags, **Browse all tags**, folders, saved feeds, boards,
  **Connections** and who is online. Use the drawer below 52rem of workspace
  or when the header stacks. Allow 74rem for Settings and Messages and 88rem
  for a wide Inbox before keeping the global list beside them. Settings and
  Messages also use the drawer through 1199px.
- **Widths.** Lists normally use up to 1000px. At enlarged sizes let Discussions
  and boards use up to 40rem when that is wider. Keep topics, conversations
  and writing pages within 780px, with 65ch for prose. Code and tables can
  fill the column.
- **Topic rows** put replies and time in columns at the end. A short vertical
  line separates tags from the byline. A dot separates author and board.
- **Inbox.** From 1280px and 59rem of workspace, use a split view when
  enabled. At normal size the list grows from 408px to 450px. At narrower
  widths the topic replaces the list.
- **Messages.** Show the list beside the conversation from 901px when
  more than 55rem remain. Details open over the conversation if less
  than 74rem remain or the window is too narrow to place them beside it.
- **Settings.** Keep the sections beside the fields until the workspace
  falls below 39rem. Then offer **All settings** beside the heading.
  Keep the labels above the fields.
- **Lists of people and of tags** stand in two columns.

### Phones and small tablets

At 860px and narrower (ADR 0077):

- **Header:** a 48px row with the menu, the forum's name, search, New, the bell
  and the member's picture scrolls away. A 45px row of sections stays. Unread
  counts are plain blue figures after the labels, in room their targets keep at
  zero too. Below about 22.5rem they go under the labels. Below 17.75rem the
  sections pair up. Keep complete labels at the text floor or larger.
- **Page names:** a page says its name once. The lit section names Discussions,
  the Inbox and Messages. A board, a tag and a topic start with their way back.
- **Sizes:** 22px for a page's name and a topic's title, 19px for a tag's name,
  16px for a row's title and 17px on 1.5 lines for reading text.
- **Controls** are drawn 30 to 32px tall in their 44px target. Search, New, Star,
  Watch, Topic tools and Board details are 20px marks without a frame, with a
  name that is read out.
- **Topic rows** end the title's line with the time and the row with the replies.
- **Side list:** a drawer. It leaves out what the header over it holds.
- **Operator areas** fold into a disclosure headed by the current area.

### Pages to write on

A topic ends in a reply box that rests on one line and stays at the foot of the
window. **Expand** opens it as a page of its own, like New topic and an expanded
correction. All three are one column read straight down: what it is and what it
does on the first line, then where it goes and who is writing, the title, the
tags, the tools and the words. The page is as tall as what is visible above the
keyboard, and only the words scroll. On a computer the column is 780px, the tools
stand above the words and **Preview** opens below them, and both break their lines
where the post will. A full-screen reply can show its topic beside the column
from 1152px with at least 64rem available. On a phone the tools stand along
the foot, and **Preview** takes the words' place.

On a computer the New topic title stays bold while editing. It uses 1.25rem
at normal size. In a column narrower than 30rem, the size follows the writing
width with a floor of 1.0625rem. Plain and enhanced forms share this rule.
Keep the plain submit button active so the browser can identify missing fields.
Use an outline or a blue icon until the required text is present. A disabled
action uses a muted label. A soft toolbar marks the start of the writing area. Focus highlights the title or the edges of the
editor. When a previous draft needs a decision, show **Writing paused** and
hide the send shortcut. **Resume** is the primary action, **Go back** is
secondary and destructive actions use quiet danger text. Compare the origin,
destination, saved time and differing text where permitted. Disable the board
list as well as the form, with a separate reason for boards that prohibit posting.

### Named Rules

**The Three-Pane Rule.** Keep the board list, local list and reading pane available on their existing routes. Give the board list a temporary drawer before asking a member to read in a narrow column. Measure the bounded space at the current text size. When the remaining panes cannot fit, show one with a way back to the list. Keep the member's saved sidebar choice.

**The Short-Viewport Rule.** On viewports 480px tall or less, nothing sticks: the header and the reply box scroll with the page. Only the Inbox's selection bar and its messages stay, at the top, because they answer what the member just did.

## Elevation & Depth

Flat by default. Reading surfaces (rows, posts in a topic, the side list, the
composer and panels) separate by borders and tonal grounds. Shadows mark what
floats above the page or answers the pointer; discussion rows answer the
pointer with a sunken ground instead. Dark mode keeps the same shadow values,
where they barely register, and shows depth through its lighter raised ground
(`#1f2937` on a `#111827` page).

### Shadow Vocabulary

- **Resting** (`--shadow-xs`, `box-shadow: 0 1px 2px rgb(15 23 42 / .06)`):
  primary buttons, and cards on operator pages.
- **Raised** (`--shadow-sm`, `box-shadow: 0 2px 6px rgb(15 23 42 / .1)`): menu
  panels for **New**, a list's order and row actions, admin cards and the switch
  knob.
- **Lift** (`--shadow-md`, `box-shadow: 0 4px 16px rgb(15 23 42 / .12)`):
  tooltips, the account menu, the **Board details** panel and the note over a
  list that is on its way.
- **Float** (`--shadow-lg`, `box-shadow: 0 12px 32px rgb(15 23 42 / .16)`):
  popovers, including the post menu, composer tool panels, suggestions, the
  emoji dialog, the reaction picker and toasts. Drawers and dialogs use
  `--shadow-xl`, currently the same value.

Stacking follows three named layers: chrome (`--z-chrome`, 40), scrim (55) and
drawer (60). A popover that must cover the header sits one or two steps above
chrome. A page to write on sits a step under it on a computer, below the header,
and four steps above it on a phone, where it covers the header.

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

- **Small corners** (4px): role badges, composer tool buttons and the options
  in the reaction picker.
- **Default corners** (6px): buttons, fields, search, rail items, menus and
  notices.
- **Large corners** (8px): cards and the authentication card.
- **Extra-large corners** (12px): the reply box and the message box at rest on a
  computer, your own messages, and the top of phone sheets. An open box takes
  the 8px of a card, and a phone's resting box is a pill.
- **Pills** (999px): the choice in use of a pair such as **All** and **Unread**,
  reactions on posts, the tags you choose in New topic, switches, and status
  pills on operator pages.
- **Circles:** monograms and presence dots.
- **Rounded squares** (3px radius): Primary-tag dots, so a subject never reads
  as a person or a status light.
- **Square rows:** rows have no corners and no shadow; hairlines separate them.

Lines do most of the work. A hairline parts two rows or two groups, a field
takes a 1px field-slate border and an invalid field a 2px danger border.
Operators can retune the corner scale in branding without leaving this
language: crisp (2, 3, 6 and 8px), the default (4, 6, 8 and 12px, stored under
the compatibility key `imladris`) or soft (6, 8, 12 and 12px). The side list's
ground is flush with the page by default, and can be sunken or raised.

### Named Rules

**The Round-Means-Person Rule.** Circles are for people: monograms and presence. Everything else is a rounded rectangle or a pill.

**The One-Edge Rule.** A colored bar on a single edge means selection, quotation or caution: the 2px underline of the active top-bar surface, the 3px field-slate bar beside blockquotes and the 3px amber bar beside cautionary notices. Do not add one for decoration.

## Components

Familiar, native controls with firm boundaries. Nothing hides its affordance.

Authentication, account, moderation and administration surfaces share the same
typography, field boundaries and focus treatment. Keep native labels, inputs,
buttons, links and disclosures. An accessible library does not replace testing
the assembled interface.

### Buttons

- **Shape:** gently rounded (6px), label centred. By touch a button is at least
  44px tall; with a mouse a form's buttons are 36px on member pages and 44px on
  operator pages.
- **Primary:** action blue fill with a white label (dark: pale blue with a
  near-black label), semibold and .9375rem on a computer, 1rem on a phone.
- **Hover / Focus:** on hover, primary and secondary buttons alike fill with
  the hover blue (`#1e40af` with a white label; dark `#bfdbfe` with a
  near-black label). Focus draws the standard 3px outline, offset 3px, with a
  2px contrasting surround.
- **Secondary:** raised surface, action-blue label and a 1px field-slate
  border, without a shadow. The tools on a page's line, such as **Star**,
  **Watch**, **Tools**, **Follow** and a list's menus, have no frame: they are
  quiet words with their mark, and take a ground on hover.
- **Danger:** danger fill with a white label (dark: a near-black label on
  `#fda29b`); hover mixes in 18% black.

Primary buttons have a filled action surface and a verified contrasting label.
Secondary controls use an explicit border. A control taller than its label
centres the label. Focus uses a real 3px outline with offset and a contrasting
surround; preserve the outline in forced colors. Targets follow Every width
under Layout. WCAG 2.2 AA's 24px minimum and exceptions are documented
separately.

### Chips, pills and badges

- **A topic's state** (Solved, Needs answer, Decision, Archived): its 1em mark
  and its word, semibold in the state's own color, without a ground. An open
  topic says nothing. The Inbox writes why a topic is there the same way.
- **Status pills** on operator pages: sunken slate ground, slate text and a
  hairline border in a full pill, .875rem with 3px 10px padding.
- **Role badges** ("OP", "Staff"): sunken slate ground and slate text, with
  small corners and no border.
- **New topic:** in action blue after the title of a topic the reader has never
  opened. A phone only reads it out.
- **Who is online:** a success-green dot, the number in words and as many faces
  as fit.
- **Reactions:** 30px pills with a border and a tabular count. The picker
  shows all nine reactions at once, three to a row, each with its name; an
  operator's longer custom set scrolls within a 280px cap.

### Primary and Secondary tags

A Primary tag is a small rounded square in its own tone and its name, with no
pill around them. The square is 10px in the side list, on rows and under a
topic's title, 12px in the catalogue, and grows with the name at the head of the
tag's own page. A name is medium weight in body ink on rows. A Secondary tag is
the tag icon, or nothing under a topic's title, and its name in the quieter ink
of the line it stands on. The side list starts with the Primary tags; the
catalogue lists the two kinds under their own headings. Heading, mark and order
distinguish them even when their colors look alike.

A row names up to two tags and shows how many more the topic has. A phone
shows the first Primary tag. A list filtered to a single tag omits that tag
from its rows. In New topic the tags you can choose are pills with a border,
and a chosen one takes its tone's fill.

The eight tones are **neutral, blue, indigo, violet, teal, emerald, amber and
rose**. Each has private Forum ink, fill and border tokens in light, explicit
dark and system dark. Neutral is the fallback. These tokens sit outside the
package theme API. The square needs 3:1 against what it stands on, including a
selected rail row under an active package theme, and a pill's text 4.5:1 against
its fill, including on hover. In forced colors, use system colors for the square
and pill borders and keep the keyboard focus outline visible.

Allow long tag names to wrap within their links at Large text. By touch,
keep rail links, catalogue links, a topic's own tags and the choices of the
**Tags** menu at least 44 by 44 CSS pixels. Tag links in a row have a 24px
minimum. Primary tag headings carry the square in both the guest page
and the member's. Edit the light palette in `tokens.css` and the shared
explicit-dark and system-dark palette in `tag-tones-dark.css`.
[Light palette](../resources/forum/tokens.css) · [Dark palette](../resources/forum/tag-tones-dark.css) · [Phone examples](../docs/evidence/release-4-discovery/README.md)

### Discussion rows

Discussions, tag pages, boards and the Inbox draw the same row: the title; then
the state, the tags, and who opened the topic in which board. On a computer
the replies and the time stand in columns at the end of the title's line, in the
Inbox at the end of the last line. On a phone the time ends the title's line and
the replies end the row.

The title's link covers the row, so all of it opens the topic. Everything else
that can be used lies over that link: the board and tag links at 24px or more
(ADRs 0072, 0077), the read mark, the star and ⋯. With a mouse a time, a count
and a mark lie over it too, for their tooltips, and hand a click on to it. The
title of an unread topic opens its first new reply, so a row has no **Unread →**.

For a signed-in member with read tracking on, an unread row has an 8px dot
(`--accent-2`) in the page's margin and its title at weight 700, so read and
unread titles share one left edge. Read titles, and every title for guests, are
600 on a computer and 500 on a phone. The dot has an accessible name. The
**All | Unread** choice also indicates state. In forced colors the dot has a border. On
a board the dot is a button that marks the topic read, and pointing at a read
topic shows the ring that marks it unread.

The author is plain text, **Anonymous** for an anonymous opening post, with "by"
read to a screen reader only. A private board's name has a lock icon before it.
Sorted by Newest, the time reads **Opened**. Text must reach 4.5:1 and the dot
3:1 in light, explicit dark, system dark and under a package with operator
branding.
[Measurements](../docs/evidence/subject-discovery-release-a/README.md)

### Cards / Containers

- **Corner Style:** 8px.
- **Background:** raised surface (`#ffffff`; dark `#1f2937`).
- **Shadow Strategy:** the resting shadow; see Elevation & Depth.
- **Border:** 1px hairline.
- **Internal Padding:** 18px. The authentication card is flat, with 28px
  padding within a 432px maximum width.

Cards are for operator pages and signing in. Member pages set their content on
the page: posts, rows, settings groups and profiles are parted by hairlines. A
post's tools appear beside its time, without a box, when the post is pointed at
or holds focus. Flash messages use the success surface and text; toasts float.

### Inputs / Fields

- **Style:** 1px field-slate border, 6px corners and the raised surface. By touch
  and on operator pages a field is at least 44px tall with 10px 12px padding and
  1rem text (16px at least on touch screens); with a mouse on member pages it is
  36px with .9375rem text. Its label stands over it, semibold.
- **Focus:** the standard focus outline. The composer box takes focus as a
  whole (`:focus-within`) with the same 3px ring, so the field inside draws
  none of its own.
- **Error:** an invalid field (`aria-invalid`) takes a 2px danger border and
  always a written message.

### Navigation

- **Top bar:** one 56px line on the raised surface from 861px, with a soft
  hairline under it; a phone's two rows are under Phones and small tablets. The
  community name is 1.0625rem bold, 1rem in tight quarters, with -.015em tracking.
  Section links are .9375rem at weight 500; the current one turns action blue at
  700 with a 2px line under it. Search is a 36px field on sunken slate with a
  hairline border.
- **Side list:** 232px on the page's own ground, with a soft hairline at its end
  edge. A row is 34px, 44px by touch, with 4px 10px padding and 6px corners, in
  body ink at .9375rem. The selected row uses the selected wash and weight 700.
  A 3px line marks the selected row. The focus ring sits inside each link.
  Folders open and close independently. A shortcut shares its board's count.
  Mark the category entry as current when both links appear.
  Group names are 1rem bold in strong ink, in sentence case. Primary tags
  come first, with their squares. The last row says how many are online, with
  their faces.
- **A page's line:** 56px, 48px on a phone, with a soft hairline under it. The
  page's name, then plain choices, of which the one in use has a pill of sunken
  slate, then the tools at the end: quiet words with a mark, and menus with a
  chevron.
- **Drawer** follows the Three-Pane Rule above. It keeps keyboard focus inside
  while it covers the page and returns focus on dismissal or resize. On a
  computer, Ctrl+B (⌘B on Mac) opens it without changing the saved sidebar
  preference. While scripts load, a fragment link opens the same board list.
  Without scripts, use a full-width list with a return link where space is
  constrained. The regular sidebar switch remains available on wide pages.
- **Operator areas:** horizontal area links above 860px; a native disclosure
  headed by the current area at 860px and below. Both use the same ordered,
  role- and flag-gated destinations.

### Menus and popovers

- Menus and popovers use the raised surface, a 1px border, 6px corners and the
  float shadow. A choice is as large as the words that open the menu, .9375rem on
  a computer and 1rem on a phone, and a sentence inside a menu .875rem. The choice
  in use has the selected wash and its dark blue text. The post menu is at least
  188px wide.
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
one step away. One box writes a reply, a correction, a new topic and a message.

- **At rest:** a reply and a message wait on one 44px line with a field-slate
  border, and nothing else is drawn. On a computer the reply's line starts with
  the writer's own picture and spans the topic's column.
- **Box:** raised surface, 1px field-slate border and 8px corners, without a
  shadow; focus rings the whole box. The words are as large as they will be once
  they are posted, 1.0625rem on 1.5 lines, and never below 16px on a touch
  screen. The field grows with its content, then scrolls.
- **Tools:** **Format**, **Insert** and **Preview** stand on one line under the
  words, on a soft ground, with the action at its end. They are quiet words with
  their mark, without a border, in a 44px target; pointing at one or opening it
  gives it the selected wash. Under the box stand who is posting, what Enter
  does and, on a computer, **Source**; a phone has Source in the Format menu.
- **Panels** float with the float shadow, above the toggle or below it as Menus
  and popovers describes, as wide as their labels. Items are a muted icon and a
  one-line label in 32px rows with a mouse and 44px rows on a phone,
  highlighting on sunken slate; a format already applied at the caret takes the
  selected wash and semibold. Format sets its eleven formats in two columns
  above a hairline and **Show formatting row**, whose check shows while the row
  is on. Insert is one column, with the image limit as a muted caption under
  **Attach images**. On a phone a panel spans the screen less 8px gutters, at
  most 24rem. Short viewports can require scrolling; opening or repositioning a
  scrolling panel aligns its lower edge between rows.
- **Pages to write on:** New topic, a full-screen reply and a full-screen
  correction are the one column described under Layout. On a computer the tools
  stand over the words: Bold, Italic, Bullet list and Link as marks, then
  Format and Insert, and Source at the end of the line. On a phone they stand
  along the foot, above the keyboard.
- **Link dialog:** a native dialog over the scrim.
- **Notices:** the cross-board notice, the edit conflict and the
  unsaved-changes prompt are raised, bordered panels with 6px corners and an
  amber start bar. Conflicting versions sit side by side on sunken cards in an
  auto-fit grid.

### Icons

Uploaded community logos take precedence. The default conversation bubble
yields to the name when space runs short. Below 3.5rem of brand space use
the bubble alone; a phone shows the name alone until then. Keep the full home
link name, and show it in the drawer where the header had to cut it.

Icons are conventional Fluent System Icons (ADR 0060), Regular by
default and Filled for a selected state: one five-point star for starring and
commends, filled once set; a settings mark for Topic tools; a sparkle only for
generated Living Brief content; the Comment family for discussion and Chat for
conversations, and muted, task-relevant empty-state marks. The member's
preference sets the base artwork at 16px or 20px. On a computer, grow
essential icons with enlarged text by up to 12px. Give navigation marks
2px more, centered on the first line of a wrapped label. Icons are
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
for a screen reader, and a board after it reads "Author in Board". A topic's
state keeps its word and puts its mark first; so does the reason an Inbox topic
is there. A row mark that stands for a word is 16px and a state's mark `1em`,
whatever the icon size. The words on navigation, menus, buttons and settings
stay.

Side list and menu items keep their words and lead with their mark
(`.label-mark`): muted beside the label, in the item's own ink when it is
current, selected, receding or locked, and at the member's icon size. A board
leads with its number symbol; a private or hidden board is told by its lock or
eye-off, named Private or Hidden with `role="img"`, `aria-label` and `title`, in
place of a word pill. A side list row grows to fit a long name. The parts of a
profile, the sections in the top bar and the list of settings beside a settings
page are words alone.

In a topic's header the state leads its word with its mark, and an open topic
prints none; Topic tools states the same status with the same word and mark. The
byline's reply count is a mark and a number, and a phone gives the number of
people who took part the same way. The reader's watch carries its bell, or the
bell-off, before its word. A board says who can open it only when that isn't
everyone, with the lock or the eye-off before the word, and an archived board
says so with its mark. Disclosures such as a guest's Status history end with the
set's chevron, turned down when open, in place of the browser's triangle.

The operator console's area links lead with their marks in the wide tier and
the phone's Admin areas menu; the wide tier leaves them out where they would
make it scroll, measuring its own width against its labels at the reader's text
size. A switched-off area keeps its mark in its own faded ink. The branding
preview draws the marks members see.

### Monograms

Show uploaded pictures first. Otherwise use circular initials at weight 600
on the member's consistent periwinkle, teal, sage, amber, rose or slate pair
from `--avatar-*` and `--on-avatar-*`. Only identity sets the color. Anonymous
authors share the same masked seed, without a picture, rank or reputation.
On a computer use 24px in the side list and under a topic's
title, 28px on the resting reply line, 32px in the header, 40px beside posts, 32
to 40px in lists of people and in Messages, and 72px on a profile. At 860px and
narrower: 28px in the header, 36px beside posts, 32 to 36px in lists of people
and in Messages, and 56px on a profile.

A profile has no band or card behind it: the picture, the name and the facts
stand on the page's own ground (ADRs 0077, 0078).

## Do's and Don'ts

### Do:
- **Do** test actual rendered states in both themes.
- **Do** honor browser sizing, reduced motion and forced colors.
- **Do** use semantic tokens and familiar action labels.
- **Do** write labels in sentence case at the source, using `label_text()` for stored values.
- **Do** give every control a 44px target by touch, except the links inside a topic row's second line, which take the 24px floor (ADRs 0072, 0077). With a mouse draw it 28 to 36px high and leave 44px to the tools on a page's line (ADR 0078).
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
- **Don't** let the header or the reply box stick on viewports 480px tall or less.
- **Don't** edit generated CSS in `public/assets/`; edit `resources/forum/` and rebuild.
- **Don't** add inline styles or scripts; the strict Content Security Policy blocks them.

## Runtime ownership

1. `resources/forum/components.css` retains compatible structural components.
   The generator wraps these in `forum.components` in `forum-base.css`.
2. The ordered sources in `resources/forum/application/` generate
   `public/assets/app.css`, which holds feature layout in the `application` layer.
3. The builder assembles `tokens.css`, `theme.css`, `discovery.css`,
   `writing.css` and `layout.css` from `resources/forum/` into the unlayered
   `forum-theme.css`. Both dark modes include the same private tag palette from
   `tag-tones-dark.css`. `layout.css` comes last and holds the member pages'
   layout at every width (ADRs 0077, 0078): what only a phone or only a computer
   does stands beside the rule it belongs to.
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
