# Thread view Stage 4 evidence

Stage 4 of the December 9, 2026 thread-view audit: U17 (page weight) and U18 (smaller items), with the two optional extras the owner's card recommended, O3 (a next step at a topic's end) and O5 (lighter repeated chrome). The captures come from `tests/browser/thread-lighter-pages.spec.ts` on the final candidate, using RetroBoards' seeded content, Stage 3's navigation fixture (`tests/browser/thread-navigation-fixture.php`, which this stage extends with "A reply in two parts", a reply grouped with the one before it), the Living Brief fixture of `thread-intelligence-fixture.php` and the Paging Reader member account. Playwright's desktop project uses 1280 × 800 and its mobile Chromium project uses 390 × 844 with touch, at device scale 2. Each project ran once in light and once in dark (`RB_COLOR_SCHEME`). Names ending in `-native`, and the reaction page, were taken with JavaScript off. [Decision](../../adr/0076-thread-view-stage-4-lighter-pages.md) · [Plan](../../superpowers/plans/2026-12-20-thread-view-stage-4-lighter-pages.md)

| Finding | Desktop | Phone |
| --- | --- | --- |
| U17 one reaction palette per page | [The picker, filled when opened](desktop-light/u17-palette-filled.png) · [Its link, no JavaScript](desktop-dark/u17-picker-link-native.png) | [The ⋯ menu, filled when opened](mobile-light/u17-palette-filled.png) · [Its link, no JavaScript](mobile-dark/u17-picker-link-native.png) |
| U17 the reaction page | [Every reaction named](desktop-light/u17-reaction-page.png) · [Heart pressed after choosing it](desktop-dark/u17-reaction-page-pressed.png) | [Every reaction named](mobile-dark/u17-reaction-page.png) · [Heart pressed after choosing it](mobile-light/u17-reaction-page-pressed.png) |
| U18 the crumbs | [With Back to Discussions](desktop-light/u18-breadcrumb.png) · [An 80-character board name at 900px](desktop-dark/u18-breadcrumb-long-board-name.png) | [With Back to Discussions](mobile-dark/u18-breadcrumb.png) · [An 80-character board name](mobile-light/u18-breadcrumb-long-board-name.png) |
| U18 the Living Brief's links | [Where this came from, open](desktop-light/u18-brief-targets.png) | [Where this came from, open](mobile-dark/u18-brief-targets.png) |
| U18 Topic tools without JavaScript | [Opened from the head's link](desktop-dark/u18-topic-tools-native.png) | [Opened from the head's link](mobile-light/u18-topic-tools-native.png) |
| O3 the next unread topic | [The last page's end](desktop-light/o3-next-step.png) | [The last page's end](mobile-dark/o3-next-step.png) |
| O5 a grouped reply on a phone | Not pictured: desktop keeps its layout | [Closer to the reply it continues](mobile-light/o5-grouped-reply.png) |

Every capture exists in each project and theme folder where the spec takes it; the table links one of each. The opener named on page 2, post paragraphs that wrap "pretty", a signature once per author per page and each post's time as its link are checked by the spec and by PHPUnit, not pictured.

## Measurements

**Page weight (U17).** Page 2 of the fixture's long topic, 20 posts, signed in as the Paging Reader, measured on Stage 3's head and on this branch with the same fixture:

| A 20-post topic page | Stage 3 | Stage 4 |
| --- | ---: | ---: |
| HTML | 647,902 bytes | 268,548 bytes |
| HTML, gzip | 24,025 bytes | 18,392 bytes |
| Forms, each with a CSRF token | 410 | 59, nine of them in the palette |
| Most forms in one post | 20 | 2 |
| Inline SVG icons | 587 | 236 |

Page 1 of the same topic measured 647,258 and 267,739 bytes, 410 and 59 forms, 586 and 235 icons.

**Heights that must not change (U18).** The topic's crumbs and the brief's two links take block padding up to 44px and give it back with a negative margin. Measured on Stage 3 and on this branch, signed in, the subheader's height in pixels (and the height of each crumb's box):

| Page | Width | Stage 3 | Stage 4 |
| --- | --- | ---: | ---: |
| A topic, from a board or the Inbox | 1280, 1024 with touch, 900 | 61 (crumbs 22.4) | 61 (crumbs 45) |
| A topic, from a board or the Inbox | 390 phone | 61 (crumb 44) | 61 (crumb 44) |
| A topic, from Discussions or a tag | 1280, 1024 with touch, 900 | 83.4 (crumbs 22.4) | 83.4 (crumbs 45) |
| A topic, from Discussions or a tag | 390 phone | 105 (crumb 44) | 105 (crumb 44) |
| A board | every width above | 61 | 61 |
| A tag | 1280 and 1024 / 900 / 390 | 76.9 / 73.1 / 64.4 | 76.9 / 73.1 / 64.4 |

The Living Brief's card is 387.7px on desktop and 536.2px on a phone on both. A crumb answers clicks over its whole 45px box on a topic opened from a board or the Inbox; opened from Discussions, where **Back to Discussions** has its own 44px row under the crumbs and is drawn after them, a crumb answers over 30px of height (22px on Stage 3).

The first evidence run on this branch found that the earlier rules moved things, which the spec had not been able to measure: it switched rules off with an inline `<style>`, which the page's `style-src 'self'` refuses. With 44px minimum heights the topic's subheader was 105px from Discussions above 760px, a tag page's subheader was 21.6px taller at every width, and the brief's card was 6.4px shorter. The spec now switches rules off through a constructed style sheet, and the rules above replaced those.

O5_PLACEHOLDER

## Browser results

`thread-lighter-pages.spec.ts` on the final candidate, each run on a freshly seeded database:

| Project and theme | Passed | Skipped by the spec |
| --- | ---: | ---: |
| Desktop and phone, light | 21 | 1 |
| Desktop and phone, dark | 21 | 1 |

The skip in each run is the grouped reply, a phone layout, on desktop.

### Related specs beside Stage 3

RELATED_PLACEHOLDER

## PHP and asset results

PHP_PLACEHOLDER
