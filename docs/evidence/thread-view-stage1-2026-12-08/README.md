# Thread view Stage 1 evidence

The before captures reproduce the ten Stage 1 findings on the branch base `447ac831`. The after captures use RetroBoards’ seeded content and the Elladan member account. Playwright’s desktop project uses 1280 × 800 and its mobile Chromium project uses 390 × 844 with touch. The topic head and post controls also have wider or narrower desktop comparisons where the audit measured them. [Stage 1 decision record](../../adr/0067-thread-view-stage-1-member-safety.md)

| Defect | Before | After |
| --- | --- | --- |
| D1 | [One-step Delete](before/d1-desktop-own-post-menu.png) | [Desktop confirmation](desktop-light/d1-delete-confirmation.png) · [Phone confirmation](mobile-dark/d1-delete-confirmation.png) |
| D2 | [Discard attached to the save status](before/d2-desktop-draft-saved-discard.png) | [Desktop Undo](desktop-dark/d2-discard-undo-textarea.png) · [Phone rich-editor Undo](mobile-light/d2-discard-undo-rich.png) |
| D3 | [Quote containing another author’s text](before/d3-desktop-quote-nested.png) · [Markdown](before/d3-quote-glorfindel.txt) | [Desktop quote](after/light/d3-desktop-quote-nested.png) · [Phone quote](after/dark/d3-mobile-quote-nested.png) · [Markdown](after/light/d3-quote-glorfindel.txt) |
| D4 | [Scrolling desktop picker](before/d4-desktop-reaction-picker.png) | [All nine reactions](after/light/d4-desktop-reaction-picker.png) · [Dark](after/dark/d4-desktop-reaction-picker.png) |
| D5 | [Desktop unread jump](before/d5-desktop-unread-landing.png) · [Phone unread jump](before/d5-phone-unread-landing.png) | [Desktop divider and Catch me up](desktop-light/d5-unread-landing.png) · [Phone divider and Catch me up](mobile-dark/d5-unread-landing.png) |
| D6 | [Byline cut off at 1440px](before/d6-desktop-1440-topic-head.png) | [1280px](after/light/d6-desktop-1280-topic-head.png) · [1440px](after/light/d6-desktop-1440-topic-head.png) · [1920px](after/dark/d6-desktop-1920-topic-head.png) |
| D7 | [Narrow editor and visible reply dock](before/d7-desktop-inline-edit.png) | [Desktop edit](desktop-light/d7-inline-edit-textarea.png) · [Phone rich edit](mobile-dark/d7-inline-edit-rich.png) |
| D8 | [Landed on page 1](before/d8-desktop-after-delete.png) · [URL and focus](before/d8-landing-url.txt) | [Page 3 feedback on desktop](desktop-dark/d8-after-delete.png) · [Page 3 feedback on phone](mobile-light/d8-after-delete.png) |
| D9 | [Filled unstarred pill](before/d9-desktop-star-pill-unstarred.png) | [Outline star](after/light/d9-desktop-star-pill-unstarred.png) · [Dark](after/dark/d9-desktop-star-pill-unstarred.png) |
| D10 | [Grouped reply at 1024px](before/d10-desktop-1024-grouped-toolbar.png) · [1440px](before/d10-desktop-1440-grouped-toolbar.png) | [1024px at rest](after/light/d10-desktop-1024-grouped-toolbar.png) · [1440px on hover](after/dark/d10-desktop-1440-grouped-toolbar-hover.png) |

The four project and theme folders contain the focused Playwright captures. The `after/light` and `after/dark` folders contain the screenshot probe captures. The browser runs used separate fixture databases and cleared the local rate-limit files between batches while the application limits stayed enabled.

## Browser results

The first Playwright matrix ran 160 cases per project and theme, including the two Inbox checks touched by D2. The revised quote and draft tests passed on focused reruns after correcting an offscreen toolbar target and checking the server directly during Undo. The four additional cases in the table cover retrying a discard after a failed draft load. Each project and theme ran the quote, discard and inline edit checks in both editors.

| Project and theme | Passed | Failed on the base as well | Skipped by spec |
| --- | ---: | ---: | ---: |
| Desktop light | 117 | 8 | 36 |
| Desktop dark | 117 | 8 | 36 |
| Mobile light | 106 | 12 | 43 |
| Mobile dark | 106 | 12 | 43 |

The remaining failures cover the study’s attachment count, the existing nested touch reaction picker, Inbox fixture row lookups, composer focus and border geometry, and member-surface header and board-heading assumptions. The comparison ran against an isolated export of `447ac831`. The actual Inbox reply pane passed a separate Discard and Undo check. Desktop checks also exercised the [wiki editor](after/light/d7-wiki-edit.png), [moderator Remove](after/light/d7-moderator-remove.png), and the board delete preview that opens the member’s delete confirmation. The native inline edit checks submitted an edit with JavaScript off in both projects.

## PHP and asset results

The full `composer test` run on application revision `5363a9a7` used PHP 8.3.37, PHPUnit 11.5.55 and a disposable MariaDB database in the local Linux runner. It ran 3,806 tests with 39,264 assertions, 12 failures and two skips. Eleven failures reproduced on `447ac831` in the same image and configuration. They cover Cloud Run shell and deployment contracts, icon generation, email change and registry forms. The other failure was an icon assertion that expected Delete to submit directly. The follow-up checks the same Fluent glyph on the confirmation opener, and all six icon preference tests passed on rerun.

The focused suites passed 119 posting, thread view, draft and Forum runtime tests with 874 assertions. The follow-up shared composer contract suite passed four tests with 240 assertions. `composer check:forum` and `npm run check:assets` verified the generated CSS and asset manifest. All 35 `npm run test:assets` checks passed.

## Moderator follow-ups

- Moderator Remove returns to page 1.
- Moderators who delete their own replies see “You can’t undo this” while they still have access to a restorable stub.
- The stub reads “Removed by a moderator” after a member deletes their own reply.
