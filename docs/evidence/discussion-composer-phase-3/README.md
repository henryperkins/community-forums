# Phase 3 discussion composer qualification

This candidate covers dedicated topic entry, an inline reply that can expand, and in-place owner corrections. The acceptance criteria are the 9 December Phase 3 specification and implementation plan. The comparison revision is `98fc43cdfc9854f2517d9584a8438b61f4dfb4c1`. Application commit `f7b473d866e107cab9926ec6c29442393eaec2ce` contains the qualified runtime. The final report commit adds evidence, documentation and browser-test maintenance.

## Execution

| Check | Passed | Failed | Skipped | Execution |
| --- | ---: | ---: | ---: | --- |
| Full Composer suite | 3,894 | 0 | 2 | 40,663 assertions. Zero risky cases or reportable warnings. Two environment-dependent skips. |
| Focused D5/D7 and persistence checks | 155 | 0 | 0 | 1,523 assertions. 31 committed concurrency cases plus three durable binary-key observations. |
| Migration 0089 | 12 | 0 | 0 | Fresh 89-migration installation and upgrade with populated legacy rows. Counts are observations. |
| Standard composer families, desktop | 87 | 0 | 32 | desktop Chromium 1280 × 800 |
| Standard composer families, mobile | 92 | 0 | 27 | touch Chromium 390 × 844 |
| Discussion and tools | 52 | 0 | 6 | Chromium and WebKit. 390 × 844 default, plus 320 × 568 and 844 × 390 geometry. |
| Closed correction preview regression | 2 | 0 | 0 | Chromium and WebKit, 390 × 844. One reply POST plus one POST when its separate correction is opened. |
| Recovery and fingerprint parity | 50 | 0 | 0 | 25 cases per touch engine, 390 × 844. The eight shared fingerprint vectors agreed with PHP. |
| Plan draft families, Chromium | 63 | 0 | 0 | touch Chromium 390 × 844 |
| Plan draft families, WebKit | 59 | 0 | 4 | touch WebKit 390 × 844. Four conditional Chromium-only cases. |
| Mobile board geometry and navigation | 24 | 0 | 0 | Both touch engines at the suite’s seeded widths. The native identity checks capture hit targets. |
| Board pagination with previously published test topics | 8 | 0 | 0 | Both touch engines. Geometry at 320 × 667 and native/enhanced guest login and identity. |
| Complete upload reliability family | 117 | 0 | 0 | Desktop Chromium 1280 × 800 and touch Chromium/WebKit 390 × 844. Earlier composer assets, as identified in the report. |
| Upload, isolation and no-JavaScript recheck | 12 | 0 | 0 | Both Chromium projects and touch WebKit on the qualified runtime. |
| Fluent, Gate A and thread-study regressions | 6 | 0 | 0 | Standard desktop and touch Chromium. The saved upload and its alt text were checked by fresh GET. |
| Additional accessibility, Inbox and board callers | 6 | 0 | 0 | desktop Chromium 1280 × 800 |
| Non-default body/title limits | 3 | 0 | 0 | 64/37 code points. Native, source and rich. The tests exercise N−1, N and N+1. |
| Icons, Forum styles and generated asset checks | 3 | 0 | 0 | Manifest 803fe988bcbc1673 matches all 33 committed delivery file hashes. |

The isolated Windows checkout served PHP with private seeded MariaDB browser databases. The full PHPUnit run used the same tracked application revision in a Linux PHP 8.3.37 Docker runtime, MariaDB 10.11.19, PHPUnit 11.5.56 and the private `retroboards_composer_test` database. The test used ArrayMailer. The first Windows full run stopped before completion. Its crypto and runtime CSS selection later passed. The two full-run skips require the migration 0077 rehearsal schema and MariaDB snapshot isolation. PHPUnit recorded 16 explicitly suppressed PHP warning events. The browser engines were Playwright Chromium 149.0.7827.55 and WebKit 26.5. Runs overlap by design. Project skips refer to conditions such as a clipboard grant available on desktop Chromium, a touch-only layout, or a Chromium-only history fixture.

## T01–T11

| Check | Execution and observation |
| --- | --- |
| T01 · Entry and return | Desktop Chromium and both touch engines at 390 × 844. Native requests passed. Native board link, fixed-destination 422, global board change with typed title/body and successful topic creation. Fresh GETs identified the submitted topic. PHP also exercised numeric slugs, sign-in return, tags, identity and conditional discard. |
| T02 · Reply continuity | Desktop Chromium and both touch engines at 390 × 844. The Inbox check ran on desktop. Source and rich retained their editor, selection, submission key and reading position through Expand. An anonymous published quote stayed in the reply while an owner correction was open. The reply preserved its pending image, identity and destination. A new GET located the accepted quote and its source permalink. A delayed Inbox navigation preserved the outgoing work. |
| T03 · Recoverable draft status | PHP and both touch engines at 390 × 844 passed. Tests used the same Unicode/tag fingerprint vectors in PHP and the shipped browser function. The draft suites checked read-back of both device records, isolated account failures, late acknowledgements, early title changes, cleared fields and divergent revisions. Storage and failed HTTP responses were injected. Successful saves, lookups and competing writes used the real application. |
| T04 · Published edit integrity | Native comparison passed on desktop and both touch engines at 390 × 844. Clipboard ran on desktop Chromium. Two open forms and a committed multi-connection fixture covered competing changes, replay before staleness and conditional rebase. Native review returned 409, kept both texts and wrote only after explicit Save changes. A desktop clipboard read checked Copy my correction. A fresh GET observed the reviewed result. |
| T05 · Edit lifetime and access | PHP and desktop/touch Chromium and WebKit at 390 × 844 passed the applicable cases. Cancel, Keep editing, Discard and reopen distinguish the correction from published text. Based tests checked the earlier base after 422, access withdrawal, movement to another board, deletion, exact replay, a locked topic and reused keys. The independent review checked both the write and the response authorization. |
| T06 · Suggestions | Both touch engines at 390 × 844 passed. Source and rich checked the focused textbox, controlled list, unique active option, Enter, arrows, reference Tab, slash Tab, pointer selection and the suffix position. Loading, empty, failure, Retry, emoji dialog errors and provider gating were exercised. |
| T07 · Writing space | Both engines passed at 390 × 844, 320 × 568 and 844 × 390. Both touch engines measured the clipped editor, first and last glyph, active line, selected option and primary action with element hit testing. Layout also covered anonymous identity, pending media, preview and the landscape menu. See the viewport ledger. |
| T08 · Link and preview | Both touch engines at 390 × 844 passed. Link tests changed the destination of selected text, cancelled an edit, restored the selection, undid/redid and read back the published canonical link. A delayed successful preview, a newer error, Retry and return to Write exercised the per-form request guard. A separate test counted every preview request for a topic with closed edits. It recorded 18 requests per engine before the last fix and one afterward. Opening a correction produced its own second render. |
| T09 · Send and limits | PHP, desktop Chromium and both touch engines at 390 × 844 passed. Exercised both desktop Enter settings, touch Enter, modifier/Shift+Enter, composition events, list/quote/code, pending media and suggestion acceptance. Native, source and rich tested default and non-default limits with ASCII, astral and combining characters and native CRLF. Stored data and 422 preserved fields were checked. |
| T10 · Attachments and outcomes | PHP and all three browser projects passed the applicable cases at 1280 × 800 or 390 × 844. Real upload plus fault-injected transport, retry, remove, restored intent, alt/order and pending submission guards ran on three projects. Real rate limiting returned 429, session expiry returned 403, the draft survived both and a fresh login recovered it. A 303 for a held reply produced one pending row with a matching claim and no guest-visible post. Lost receipts, successor edits and cross-target duplicate keys were exercised separately. |
| T11 · Access and scope | Desktop Chromium and both touch engines passed the applicable checks. The visual zoom and forced-colors case ran on desktop. Keyboard-only entry and publish, simulated 200% zoom, forced colors, reduced motion, focus return, a blocked rich bundle and JavaScript-disabled discussion writes. DM and wiki tests checked their own form targets and persisted data. Automated accessibility checks inspected the focused controls. Human speech and physical keyboards are listed below. |

## RC-01–RC-14

| Finding | Disposition in the candidate |
| --- | --- |
| RC-01 · Clipped writing line | Fixed in simulated viewports. T07 measures actual glyphs and accounts for clipping ancestors and the keyboard. Physical keyboards remain unobserved. |
| RC-02 · Misleading draft status | Fixed in the tested storage, revision and interrupted-submit scenarios. T03 and T10 distinguish an acknowledged account revision, a matched device pair and tab-only text. |
| RC-03 · False draft conflict during restoration | Fixed in source and rich. T03 covers delayed GET and hydration, early wrapper edits, empty fields and deliberate conflict choices. |
| RC-04 · Concurrent edit loss | Fixed. T04 and the committed race suite verify bases, earlier accepted corrections, unique side effects and the winner read through a fresh connection. |
| RC-05 · Wrong ARIA owner | Fixed for the tested DOM. T06 checks the real focused textbox during mode and provider changes. Human announcements remain unobserved. |
| RC-06 · Obsolete preview | Fixed. T08 releases an older successful response after the new request fails and checks Retry against the real endpoint. Both engines also verified closed correction forms leave the preview allowance available. |
| RC-07 · Ordinary edit lifetime | Addressed under D3. T05 exercises the lifetime notice, copy, Keep editing, discard and reopened values. |
| RC-08 · Unfinished link destination | Fixed. T08 verifies confirmation, invalid destinations, cancel, history, canonical Markdown and rendered links. |
| RC-09 · Enter could publish without a cue | Fixed. T09 checks the hint against the actual desktop and touch setting and verifies the number of POSTs. |
| RC-10 · Slash commands depend on GIPHY setup | Reproduced and retained by D2. T06 checks that configured commands work and that unavailable commands have no Insert action. |
| RC-11 · Counter/server mismatch | Fixed. T09 compares configured limits at N−1, N and N+1, including CRLF and Unicode. Pasting preserves the whole input. |
| RC-12 · Current private-board access | Fixed and independently reviewed. T05 checks responses and database effects when a post moves or the author's access changes. |
| RC-13 · Suggestion navigation and silent states | Addressed under D1. T06 preserves the two specified Tab behaviors and exercises loading, count, empty and retry states. NVDA and VoiceOver remain unobserved. |
| RC-14 · Secondary tools crowded the text | Addressed in the measured layouts. T01, T02, T07 and T11 cover the dedicated form, Format/Insert, active reply and primary action. |

## Simulated viewport ledger

| Engine | Viewport | Simulated inset | Visible editor / line height | Reply target | Selected option height | Glyph, option and Reply hit tests |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Chromium | 390 × 844 | 336 px | 288 / 29.7 px | 44 × 44 px | 65.98 px | Passed |
| Chromium | 320 × 568 | 260 px | 103 / 29.7 px | 44 × 44 px | 65.98 px | Passed |
| Chromium | 844 × 390 | 0 px | 177 / 29.7 px | 44 × 44 px | 65.98 px | Passed |
| WebKit | 390 × 844 | 336 px | 288 / 29.7 px | 44 × 44 px | 65.98 px | Passed |
| WebKit | 320 × 568 | 260 px | 103 / 29.7 px | 44 × 44 px | 65.98 px | Passed |
| WebKit | 844 × 390 | 0 px | 67.38 / 29.7 px | 44 × 44 px | 65.98 px | Passed |

The portrait keyboard insets were 336 px at 390 × 844 and 260 px at 320 × 568. The 844 × 390 landscape measurement used a zero inset. The separate landscape preview/menu case measured the actual visible hit target after closing its menu. Desktop Chromium used 1280 × 800. Its 200% case used browser visual scaling and verified focus and a fresh published result.

## Device and assistive technology ledger

| Environment | Result |
| --- | --- |
| Physical iOS Safari | Not run |
| Physical Android Chrome | Not run |
| NVDA with a desktop browser | Not run |
| VoiceOver on iOS | Not run |

## Baseline and compatibility

At the base revision, the document-scroll probe passed on desktop and mobile. Nine selected new browser cases failed there and three phone-only cases skipped on desktop. The failures included the absent Expand and dirty-cancel controls, two missing keyboard-state markers and a landscape geometry failure. The two portrait probes stopped at the missing marker before measuring a glyph. A separate run of the base revision’s wrapper-only reload test reproduced the stale account title in source Chromium and in source/rich WebKit. Rich Chromium passed on that run. All four combinations passed on the candidate. The new fingerprint implementation, schema and based-edit reconciliation are absent at that revision, so testing their new APIs on it would stop before the relevant assertions. The candidate migration was checked both on an empty database and over populated legacy rows. The old null fingerprint stays readable.

Older ordinary-edit callers that omit `edit_base` now receive recoverable 409. Ordinary edits remain tab-only. The pre-release v1 fingerprint uses the approved server-side line-terminator correction. The asset manifest and built files are checked against the committed source bytes. Device tests cover ordered cross-tab writes before submit, receipt, discard and Undo.

## Assertion migration

| Existing tests | Contract preserved or deliberately updated |
| --- | --- |
| AppComposerShellTest and AppComposerTest | Follow the fixed board link, keep the native form/action, avatar, anonymity, editor shell and Markdown assertions, submit real bases, and select the correct reopened disclosure. The discussion limit is now the code-point data attribute. |
| AppTopicComposerTagsTest | Resolve filters and aliases on the dedicated form. Reordered equivalent tags replay. A reused key with changed tags receives 422 and the one accepted topic retains its five tags. |
| AppPostingTest, AppMentionTest, AppImageUploadTest, AppSubmitIdempotencyTest | Use the rendered or stored edit base so the original assertions still test persistence, mention delivery, image finalization and exact replay. |
| AppPendingUploadTest, AppWriteGateTest, AppLinkPreviewTest, AdminBoardSettingsTest, FirstPartyHookPrivateContentTest, DomainWebhookProducerTest and ThreadIntelligenceEnqueueIntegrationTest | Supply a legitimate base to keep each original policy or side-effect check decisive. |
| AppComposeMemberSurfaceTest, AppBoardIdentityDesignTest, AppThreadUxAuditTest and AppAdminArchiveTest | Assert native fixed-board navigation, guest return, entry availability and ordinary-edit authorization in their real views. AppServerDraftsTest adds exact-revision discard alongside the existing Drafts page action. |
| composer-shell, composer-expansion, composer-toolbar-hardening, wysiwyg-composer and mobile-board-topic | Enter from the board into /compose. Reach actions inside Format and Insert. Preserve content, caret, keyboard or pointer behavior, geometry, identity and upload assertions. A guest follows the accepted post permalink. A rich no-op edit explicitly enters rich mode when early focus preserved source mode. |
| draft-recovery, server-drafts, resumed-draft-completion, thread-mobile-recovery and thread-member-safety | Replace the retired wording with the confirmed status or conflict action in its actual UI slot. Check the matching persisted revision, device generation, restored fields and discard/Undo result. Explicitly wait for account acknowledgement when the scenario requires a saved account copy. Board tests follow the real listing to the seeded topic when earlier test topics move it to page two. The sign-in return asserts that exact page and topic. |
| a11y, community-inbox-theme, gate-a, fluent-icons-complete, admin-remediation, role-assignments, imladris-forum-surfaces, thread-view-remediation and thread-view-study | Move shared helpers or specific legacy panel assertions to the board link/dedicated form. Keep accessibility, icon, authorization, navigation, privacy and return assertions. The revised board entry case compares the active Forum palette with its design tokens. The icon spec checks text Insert actions in the discussion composer and preserves size checks for standalone Fluent controls in direct messages. Gate A waits for the acknowledged upload snapshot and checks alt text with a fresh request before asserting the matching revision is retired. |
| composer-upload-reliability and upload-support | Supply the required title, wait for the actual adapter before selecting rich/source, and keep screenshots under the requested evidence directory. The tests still inspect pending, failed, removed and published attachment behavior. |

The local qualification bundle includes the individual shell commands and exit codes, Playwright reports, failure traces, fresh-read records, build checks and the detailed server, draft and tool notes. Browser scenarios that deliberately intercept a failure are identified in the corresponding test. Product decisions D1–D7 are settled. [Composer contract](../../../COMPOSER.md) · [ADR 0068](../../adr/0068-discussion-composer-edits.md)

## Review and open evidence

Independent review checked current board read access at write and response time, committed concurrency, stale discard and recreated Undo identities, quote ownership with an open edit, and native link Undo/Redo alongside a live title. The browser tests exercise ordered cross-tab operations and stale-clear recovery for an open tab via the cleared-token marker and `storage`-event self-heal; a simultaneous write in another process whose tab closes before receiving the `storage` event remains outside `localStorage` atomicity (account drafts are default-on and still carry that write to the server). Physical devices and assistive technology remain unobserved. No product decision remains open. In a separate 360 × 800 board run using a test database already populated by the earlier publishing journeys, the second row extended 3.4 CSS px past the top of New topic in both engines. The seeded board run and the dedicated reply-writing measurements are recorded above.

The native journeys exercised CSRF-protected topic, reply and edit actions and fresh GETs after posting. The sole added route is `POST /compose/switch-board`. The source review checked the CSP, inline markup and the generated Forum asset ownership boundary.

Fetching origin left `origin/main` at `98fc43cdfc9854f2517d9584a8438b61f4dfb4c1`, with no intervening files. Some early read-only worker commands inherited the canonical checkout as their working directory. The branch edits, commits, builds and browser runs used the isolated checkout.


[Measured geometry](viewport-measurements.json) · [Discussion journeys](../../../tests/browser/composer-phase3-journeys.spec.ts) · [Tool acceptance](../../../tests/browser/composer-phase3-tools.spec.ts) · [Draft acceptance](../../../tests/browser/composer-phase3-drafts.spec.ts) · [Committed concurrency fixture](../../../tests/Integration/Core/AppComposerCommittedRaceTest.php) · [Fingerprint vectors](../../../tests/fixtures/submission-fingerprints.json)
