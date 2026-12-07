# Forum thread page re-audit

December 4, 2026 · Local Chromium and MariaDB · Forum asset version `091b57f8f7f5946c`

The re-audit scores the thread **18/20**, up from **14/20** in the supplied audit. Both reported keyboard-focus defects are fixed. The assessment covers the built-in Forum theme and its production-default rich reply editor. The main outstanding cost is the shared application stylesheet.

| Dimension | Before | After | Evidence |
| --- | ---: | ---: | --- |
| Accessibility | 3 | 4 | All three watch buttons retain their full 3px keyboard outline. The rich editor has a visible 3px outline in normal and forced colors, a topic-specific accessible name and one exposed textbox. Axe reported zero violations in the audited thread content in light and dark. |
| Performance | 3 | 3 | Threads skip the passkey script. The shared application CSS still costs 485,359 bytes before compression. |
| Theming | 3 | 4 | Pinning the fixture topic exercised the actual light and dark chip. Its background changed and its text cleared 4.5:1 in both. The book preference changed the heading face while author names, reputation and card titles kept the interface face. |
| Responsive design | 3 | 4 | The opened date stayed together and the desktop actions stayed on one line at 1280, 1440 and 1920px. The reputation count and timestamp occupied separate space at 320 and 390px. |
| Implementation integrity | 2 | 3 | The editor and control selectors match rendered markup. Generated briefs, accepted answers, votes and reactions carry distinct marks. The active theme still shares the cascade with a large retained stylesheet. |

## Keyboard, reading and navigation

- **Watch.** The check tabs through Instant, Daily and Off and measures each outline against its clipping ancestors. Escape restores focus to Topic tools. The screenshot shows Off focused while Instant remains selected. [Watch in forced colors](watch-forced-colors.png)
- **Reply.** The rich editor and source textarea share “Reply to this topic…” and name the actual topic for assistive technology. The default editor uses the published post’s face, size and line height. Switching to source preserves typed text. Clearing it restores the prompt. [Compact mobile reply](compact-reply-mobile.png) · [Editor focus in forced colors](reply-forced-colors.png)
- **Solved topics.** “View answer” sits beside the status. In a 22-post topic, a guest followed it to the correct post on page two with JavaScript disabled at 320 and 1280px. The numeric pagination link measured 44 × 44px at both widths. [Desktop header](solved-topic-header.png) · [Mobile header and post](solved-topic-mobile.png)
- **Narrow viewports.** The reply dock stayed in normal flow at 320 × 256px. At 320px, a member opened More formatting and edited a rich reply. The page fit horizontally with increased line, paragraph, letter and word spacing.
- **Account pages.** A Chromium virtual authenticator enrolled a passkey, exposed the email-change confirmation control, signed in and revoked the credential. The thread omitted the script and the flag-disabled login hid the control.

## Asset measurements

Measurements compare the fingerprinted files against the starting Git revision. Gzip sizes come from compressing those files locally.

| Thread request | Before | After | Before gzip | After gzip |
| --- | ---: | ---: | ---: | ---: |
| Application CSS | 486,353 B | 485,359 B | 74,122 B | 73,990 B |
| Forum base CSS | 98,870 B | 98,488 B | 16,285 B | 16,267 B |
| Forum theme CSS | 25,873 B | 26,593 B | 6,257 B | 6,389 B |
| Passkey JavaScript | 5,553 B | 0 B | 1,824 B | 0 B |

Impeccable’s source detector still flags font sizes, colors, radii and side borders in the shared CSS. The reference cards now use a uniform Forum border. The adjacent “Catch me up” disclosure retains its leading rule. The browser checks above measure the rendered thread and its controls.

## Verification scope

The full `composer test` run on Linux PHP 8.3 completed with 3,581 tests, 33,949 assertions and 2 skips. The focused Playwright run passed 58 cases with 28 skips across the two browser projects. A separate browser check covered the 22-post topic and narrow rich editor. All 35 Worker tests passed. `composer check:forum` and `npm run check:assets` both verified the generated files.

The browser evidence uses desktop Chromium and its touch/mobile preset. Physical devices, screen-reader sessions, operator branding and third-party theme packages were outside this pass. The accessibility score applies to the tested states. [Thread regressions](../../../tests/browser/thread-view-remediation.spec.ts) · [Default editor regression](../../../tests/browser/wysiwyg-composer.spec.ts) · [Passkey regressions](../../../tests/browser/passkeys.spec.ts)
