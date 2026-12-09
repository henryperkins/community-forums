---
name: Forum
description: A conventional, accessible interface for reading and participating in a community.
colors:
  surface: "#ffffff"
  surface-muted: "#f8fafc"
  text: "#172b4d"
  text-muted: "#475569"
  action: "#1d4ed8"
  control-border: "#64748b"
typography:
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
  title:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.25
  meta:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: ".875rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
components:
  button-primary:
    backgroundColor: "{colors.action}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
---

# Forum visual system

<!-- impeccable:design-map -->
Name: Forum
Colors: primary: action #1d4ed8
Fonts: system-ui (body, title, meta); sans-serif (prose)
Radius: sm 4px, md 6px, lg 8px, xl 12px
Map: PRODUCT_DESIGN.md
Map: docs/history/DESIGN-imladris.md
Map: resources/forum/tokens.css
Map: resources/forum/tag-tones-dark.css
Map: docs/evidence/release-4-discovery/README.md
Map: resources/forum/components.css
Map: resources/forum/application/
Map: public/assets/app.css
Full: .impeccable/design-full.md (read a section when you need its detail)

[Full Forum visual system](.impeccable/design-full.md)

## Components

[Component and control guidance](.impeccable/design-full.md#components)

### Primary and Secondary tags

[Tag appearance and interaction](.impeccable/design-full.md#primary-and-secondary-tags)

## Runtime ownership

[Stylesheet sources and build order](.impeccable/design-full.md#runtime-ownership)
