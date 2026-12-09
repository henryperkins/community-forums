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

## Moderator follow-up evidence

The follow-up keeps Remove and Restore on the reply's staff-stream page, distinguishes author deletion from moderator removal, and provides capability- and archive-aware restore guidance. The deleted stub's native content disclosure remains usable with JavaScript both enabled and disabled. Captures show the removed reply, focused feedback, preserved content, and Restore control:

- Desktop light: [enhanced](desktop-light/moderator-remove-enhanced.png) · [native](desktop-light/moderator-remove-native.png)
- Desktop dark: [enhanced](desktop-dark/moderator-remove-enhanced.png) · [native](desktop-dark/moderator-remove-native.png)
- Phone light: [enhanced](mobile-light/moderator-remove-enhanced.png) · [native](mobile-light/moderator-remove-native.png)
- Phone dark: [enhanced](mobile-dark/moderator-remove-enhanced.png) · [native](mobile-dark/moderator-remove-native.png)

Integration coverage also pins repeat-removal neutrality, held-content counter invariants through delete/restore/approval, and solo-topic confirmation.

## Combined candidate verification

Application revision `7d015b84` carries both pull requests and their review follow-ups: moderator Remove and Restore, staff deletion feedback in the retained stub, held-content accounting, repeat-delete neutrality, the Undo pause, discard recovery across conflicts and interrupted loads, and the 600-character selection quote. The D1, D2 and D8 captures in the project and theme folders were refreshed from it, because Delete's confirmation and feedback now say who can restore a reply. The D2 captures let the live preview's 350 ms render finish before the shot, so they show the cleared preview a member sees. Undo holds its countdown while it has focus, so advancing the test clock does not end the window.

The Stage 1 safety spec ran 44 cases in each theme across the desktop and mobile projects. In light and in dark, 40 passed and four were skipped by the spec as desktop-only or JavaScript-off cases. The spec covers the Undo pause, the conflict and interrupted-load recovery, and moderator Remove and Restore with JavaScript on and off. Thirty-six other cases that exercise Discard, Undo or Quote in the composer, Inbox, compose and thread-study specs passed 30 and skipped five by spec. The remaining case, the Inbox reading pane's Anonymous chip geometry check, fails the same way on `447ac831`. All ten server-draft cases passed. The two new regression checks each failed when their fix was reverted: the unpunctuated 600-character selection and the discarded words saved again.

Follow-ups after the browser runs change no rendered output. A test pins that a suspended board moderator gets no Restore control and that the restore route refuses them. It failed when both account-state checks were removed from moderation authority. Deletes, topic removals and approvals now decide held-content accounting from locked rows. Each delete reads `is_pending` from the row it has just locked, approval checks the reply or topic under a lock, and a topic removal takes the board's topic tally from the locked thread row. `ContentAccountingRaceTest` runs six overlaps: a removal racing a retraction, owner and moderator deletes after an approval, reply and topic approvals after a delete, and a topic removal after a reply approval. Each case commits the competing write on a second connection at the boundary its race needs, then checks the topic, board and member tallies. Each case failed when its own locked read was replaced by the unlocked read it superseded. With the changes, 184 posting, moderation, approval, deleted-stub, archive, repair and anonymous-posting tests passed.

The full `composer test` run used PHP 8.3.37, PHPUnit 11.5.55 and a disposable MariaDB database in the local Linux runner, with a throwaway 64-character hexadecimal `APP_KEY` and a placeholder OpenAI credential. The final application revision `d5e0214b` ran 3,827 tests with 39,733 assertions, and `447ac831` ran 3,798 tests with 39,569 assertions in the same image and configuration. Each run had two skips and the same single failure: `AppEmailChangeTest::test_request_keeps_the_old_contact_and_shows_pending_address`. That test sends through the configured mail transport, and the runner kept the default sendmail driver with no sender address and no sendmail binary. With `MAIL_DRIVER=array`, the setting the [APP_KEY key-ring evidence](../app-key-keyring-2026-11-08/README.md#reproduce) uses, all 12 email-change tests passed on `7d015b84`.

`composer check:forum` and `npm run check:assets` verified the generated CSS and asset manifest, and all 35 `npm run test:assets` checks passed.
