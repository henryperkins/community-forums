# ADR 0066 · Release 4 discovery and Forum stylesheet ownership

Accepted for Release 4. The owner approved implementation of the December 7, 2026 scope with Boards as the default public home. [Approved scope](../superpowers/specs/2026-12-07-release-4-discovery-and-css-modernization.md)

## Discovery language and navigation

Use **Browse by subject** for the reading action on Boards and Discussions. A subject in these shortcuts is an enabled, public Primary tag chosen by an operator. The catalogue, filters and curation screens use **tag**, including **Primary tags** and **All tags**. This lets a new reader choose what to read before learning how the forum classifies topics.

At 860 px and below, the Boards link opens the catalogue with the first Primary tag link focused. Enter opens that subject. On the first page of unfiltered Latest activity, Discussions links directly to up to three subjects. The operator’s public-home setting still governs signed-out visits to `/`. [Member specification](../../USER.md) · [Candidate journeys](../evidence/release-4-discovery/README.md)

## Stylesheet ownership

Extend ADR 0056 by generating `public/assets/app.css` from ordered sources in `resources/forum/application/`. The initial extraction reproduced the baseline bytes before any presentation changes. Discovery layout belongs in that application layer. Discovery presentation belongs in `resources/forum/discovery.css` in the unlayered theme. The eight private tag tones have one light definition in `tokens.css` and one shared dark definition in `tag-tones-dark.css`, expanded into explicit and system dark. [Forum cascade](0056-conventional-accessible-forum-theme.md) · [Runtime ownership](../../DESIGN.md#runtime-ownership) · [Extraction receipt](../evidence/release-4-discovery/extraction.json)

## Curated guide

Defer a hand-picked reading guide. The current subject pages use the operator’s tag description and the topic list. Revisit the guide when a subject has several useful discussions to recommend and an editor can maintain the selection.

## Verification follow-ups

These items remain open after candidate qualification.

| Follow-up | Evidence needed to close it |
| --- | --- |
| Boards link contrast and Large text | Measure **Browse by subject** against the Boards introduction background in the five appearance combinations already sampled on Discussions, including package and operator branding. Check that the Boards link and Discussions shortcuts wrap, remain in reach and retain 44 × 44 CSS pixel targets at 320 px with Large text in Chromium and WebKit. [Current measurements and captures](../evidence/release-4-discovery/README.md#colors-and-css-ownership) |
| No eligible Primary tags | With tagging on and only hidden or disabled Primary tags present, assert that the Boards link and Discussions shortcuts are both absent. The existing rail test checks the shared filter, and the entry-point test already covers Secondary-only data and tagging switched off. [Curation and discovery tests](../../tests/Integration/Core/AppTagTaxonomyTest.php) |
| Dark palette inclusion | Make the CSS builder fail unless the palette include occurs once in explicit dark and once in system dark. Add a test for a missing or duplicated include and assert that each generated dark block contains the ink, fill and border values for all eight tones. [Builder](../../bin/build-forum-css.php) · [Token source](../../resources/forum/tokens.css) · [Shared dark values](../../resources/forum/tag-tones-dark.css) |

### Branding palette regression

**Partly addressed by Release A on 2026-12-10; still open.** The comparison now checks the preview’s selected fill and ink against the current rail row, which draws those roles, and the current route’s accent ink and underline against the link colour, so the header mismatch no longer fails the case. The classic and package cases then fail at the primary button’s hover against the preview sample (light classic off by 6 in one channel, light package off by 142), in both engines and projects, and the corrected spec fails identically on `bad83609`. That is a separate colour defect the earlier comparison hid. Close this regression when the package case passes through both the extreme and cleared palettes in Chromium and WebKit. [Release A evidence](../evidence/subject-discovery-release-a/README.md#adr-0066s-branding-palette-check)

The text below is the original record.

The October qualification recorded 13 passing palette cases per engine. On baseline `5044c328` and application candidate `ac5ea171`, Chromium and WebKit both fail the package case for extreme and cleared per-mode colours at the same selected-state comparison. The public header draws its active cue with accent text and an underline over a transparent background. The preview draws a filled selected state. [October qualification](../evidence/branding-palettes-2026-10-31/README.md#verification) · [Baseline and candidate receipt](../evidence/release-4-discovery/checks.json) · [Header presentation](../../resources/forum/theme.css)

Keep this regression open. Compare the preview’s selected fill and ink with a public control that displays those roles. Check the active header’s accent text and underline separately. Close it when the package case passes through both the extreme and cleared palettes on fresh public pages in Chromium and WebKit. [Branding palette test](../../tests/browser/branding-palettes.spec.ts)
