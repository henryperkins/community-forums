# Mobile boards and topics

December 6, 2026. Baseline `9ba2fe45` and application candidate `84d054a4`. Local MariaDB fixtures, the built-in Forum theme, default text size and density. [Implementation plan](../../superpowers/plans/2026-12-06-mobile-boards-and-topics.md)

## What guests saw after posting

A member sent two replies to the same public topic in WebKit with JavaScript disabled. A separate guest session opened each submitted post. The named reply displayed Bob Brooks and linked to his profile. The anonymous reply displayed Anonymous, used a neutral avatar and contained zero links to that profile.

| Selection | Before sending | Published reply as a guest |
| --- | --- | --- |
| Anonymous unchecked | [Posting as Bob Brooks](identity-named-editor.png) | [Bob Brooks and his profile link](identity-named-guest.png) |
| Anonymous checked | [Posting anonymously](identity-anonymous-editor.png) | [Anonymous byline](identity-anonymous-guest.png) |

The regression cases also exercise the board new-topic form, the board selector, the signed-in Inbox reply, an invalid submission and a restored draft. The enhanced board selector clears the choice on an ineligible board. With scripts off, the selected board determines which identity appears and what the server accepts. A board that withdraws an offered anonymous option before submission returns the draft for review. [Browser checks](../../../tests/browser/composer-shell.spec.ts) · [Server checks](../../../tests/Integration/Core/AppAnonymousPostingTest.php)

## Reading space on phones

The directory was opened as a guest. A signed-in reader then opened General and “Share your favourite keyboard shortcuts.” Each browser captured the same data and four screens at each viewport. The table gives CSS pixels rounded to the nearest pixel. Chromium and WebKit agreed at that precision.

| Measurement | Before | After | Reading target |
| --- | ---: | ---: | --- |
| First directory board, 390 × 844 | y 481 | y 342 | Starts by y 390. [Before](before/chromium/390-directory.png) · [After](after/chromium/390-directory.png) |
| Bottom of second topic row, 360 × 800 | y 827 | y 716 | Both rows fit above the new-topic button at y 722. [Before](before/webkit/360-board.png) · [After](after/webkit/360-board.png) |
| End of opening paragraph, 320 × 667 | y 656 | y 545 | The collapsed member dock starts at y 590, leaving 45 px below the paragraph. [Before](before/webkit/320-reading.png) · [After](after/webkit/320-reading.png) |
| Expanded reply dock, 320 × 667 | 397 px | 292 px | Uses 44% of the viewport before the keyboard opens. [Before](before/chromium/320-reply.png) · [After](after/chromium/320-reply.png) |

The original audit measured a 420 px expanded dock. The paired comparison above uses the same seeded topic and editor state on both revisions. Each folder contains the directory, board, reading and reply screenshots plus the unrounded measurements for 320 × 667, 360 × 800, 390 × 844 and 430 × 932. [Chromium before](before/chromium/) · [Chromium after](after/chromium/) · [WebKit before](before/webkit/) · [WebKit after](after/webkit/)

## Navigation and editor behavior

- The directory options support guest sorting, member saving, native submission and keyboard focus return. A tap near a topic row’s right edge follows the title link. The read button changes only read state. [Directory tests](../../../tests/browser/board-index-hardening.spec.ts) · [Board row tests](../../../tests/browser/topic-row-consolidation.spec.ts)
- From page two of a board, Back to board restores the original page and focuses the same title. The next Tab reaches the following title. A separate tab opened directly on the topic retains its own return path. The server checks cover moved topics, invalid origin values, page clamping, first-unread redirects and reply returns, including the moderator view with deleted-post placeholders. [Mobile navigation tests](../../../tests/browser/mobile-board-topic.spec.ts) · [Server navigation tests](../../../tests/Integration/Core/AppThreadViewStudyTest.php)
- A guest followed Log in to reply from the second page of a 21-post topic, signed in and landed on the same page with the same post and board return. All four combinations of Chromium, WebKit and scripts on or off passed. On a solved topic the answer link remained visible, the participant list omitted the anonymous author, and locked topics and archived boards exposed their closed state. [Guest screenshot](page-two-guest.png) · [Four login results](page-two-login.json) · [Topic state tests](../../../tests/browser/thread-view-remediation.spec.ts)
- The full-topic reply opens with formatting collapsed by default on phones, honors saved choices and retains text and identity through minimize, reopen and failed sends. The rich and plain editors keep a labeled Reply button. The checks included touch Enter, preview, attachments, 200% root text, short landscape and the wide header. On wide screens the enhanced header opens the roster automatically. Without scripts the participant summary opens the same roster. [Mobile editor cases](../../../tests/browser/mobile-board-topic.spec.ts) · [Failed-send recovery](../../../tests/browser/thread-mobile-recovery.spec.ts)

## Verification

| Check | Result |
| --- | --- |
| Full PHP suite on Linux, PHP 8.3.37 with the in-memory mailer | 3,694 tests, 36,511 assertions, 2 skipped, 0 failures |
| Mobile board-to-topic suite | 24 passed across Chromium and WebKit |
| Directory, topic-row and composer suites | 67 passed, 13 skipped across their configured desktop and mobile projects |
| Failed-send recovery | 5 passed, 1 project-specific skip |
| Solved, masked, locked and archived states and split/merge dismissal | 4 passed across the configured projects |
| Generated assets and Worker tests | Manifest and generated files matched the build. All 35 Worker tests passed. Asset version `82d6280ead066125`. |

Native Windows PHPUnit had 19 failures and two warnings with the test mailer configured. A matched run reproduced the same failure cases on unchanged `9ba2fe45` and on this branch. The Linux run above used a dedicated database. [Verification output](verification.txt)

Chromium 149.0.7827.55 and WebKit 26.5 ran under Playwright on Windows. The phone runs emulate a touch viewport. Physical iOS keyboard behavior and screen-reader use remain unverified.
