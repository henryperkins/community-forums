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

<!-- impeccable:design-map -->
Name: Forum
Colors: primary: action #1d4ed8; neutral: surface #ffffff; status: success #18723c; primary: brand-hover #1e40af; primary: brand-subtle #e8efff; primary: on-brand-subtle #1e3a8a (+18 more in the sidecar)
Fonts: system-ui (title, headline, heading, list-title, body, label, control, meta); sans-serif (prose); ui-monospace (code)
Spacing: 1 .25rem, 2 .5rem, 3 .75rem, 4 1rem, 5 1.5rem, 6 2rem, 8 3rem, 12 4rem
Radius: sm 4px, md 6px, lg 8px, xl 12px, pill 999px
North Star: "Make reading and participating familiar, clear and accessible."
Rules:
- The One Blue Rule. Blue is the only interface accent.
- The Contrast Floor Rule. Ordinary text, including metadata, help and placeholders, needs at least 4.5:1 against its actual background.
- The Not-by-Color-Alone Rule. Never communicate an error, selection, presence or unread state through color alone.
- The Sentence Case Rule. Functional text is sentence case with normal letter spacing.
- (+8 more)
Elevation:
- Resting: --shadow-xs
- Raised: --shadow-sm
- Lift: --shadow-md
- Float: --shadow-lg
Don't:
- Don't restore legacy font preloads, Imladris marks or fantasy-only UI labels.
- Don't set tracked capitals or sub-floor sizes for labels, chips or headers.
- Don't claim conformance from automated scans alone.
- Don't rewrite authored content as part of theme migration.
- Don't add a second accent, or use status hues and tag tones as decoration.
- Don't restyle focus inside a cascade layer: the Forum theme's unlayered `:focus-visible` rule (in `theme.css`) overrides any outline set in the `application` layer.
- Don't stroke, redraw or hand-draw icons, or type a character in an icon's place.
- Don't put decorative stars, textures or photograph backgrounds behind reading or authentication content.
- Don't let the header or the reply box stick on viewports 480px tall or less.
- Don't edit generated CSS in `public/assets/`; edit `resources/forum/` and rebuild.
- Don't add inline styles or scripts; the strict Content Security Policy blocks them.
Map: docs/history/DESIGN-imladris.md
Map: PRODUCT_DESIGN.md
Map: resources/forum/tokens.css
Map: templates/partials/icon.php
Map: public/assets/
Map: resources/forum/
Map: resources/forum/components.css
Map: resources/forum/application/
Full: .impeccable/design-full.md (read a section when you need its detail)

[Full Forum visual system](.impeccable/design-full.md)

## Overview

[Direction, north star and key characteristics](.impeccable/design-full.md#overview)

## Colors

[Palette roles, dark values and color rules](.impeccable/design-full.md#colors)

## Typography

[Faces, hierarchy and text rules](.impeccable/design-full.md#typography)

## Layout

[Shell, breakpoints, spacing and writing views](.impeccable/design-full.md#layout)

## Elevation & Depth

[Shadows, layers and motion](.impeccable/design-full.md#elevation--depth)

## Shapes

[Corners, borders and edge bars](.impeccable/design-full.md#shapes)

## Components

[Component and control guidance](.impeccable/design-full.md#components)

### Primary and Secondary tags

[Tag appearance and interaction](.impeccable/design-full.md#primary-and-secondary-tags)

## Do's and Don'ts

[Guardrails](.impeccable/design-full.md#dos-and-donts)

## Runtime ownership

[Stylesheet sources and build order](.impeccable/design-full.md#runtime-ownership)

## Accessibility and validation

[Targets, test matrix and evidence](.impeccable/design-full.md#accessibility-and-validation)
