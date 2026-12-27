# Desktop review follow-up

The baseline is PR #131 at `8cb29681` (asset version `4b481509475fd98f`). The local candidate uses `f2ac497a23b5be74`. The browser captures use the same seeded community and real PHP pages. Relative times can differ. The last change from `4ed77ac9b89b1ba2` pairs a hovered tag with its text color. The tag comparison uses that last change. The other views and the editor bundle were unchanged by it.

## Writing and recovery

The editor gives headings IDs when it loads Markdown. Treating that update as typing could cancel a pending draft restore, mark a hidden correction dirty or rewrite an untouched list. The editor now follows Milkdown 7.21.2's change listener and ignores transactions explicitly excluded from history.

[Editor regressions](../../../../tests/browser/wysiwyg-composer.spec.ts) save a heading to the account, block the next save, then resume through Drafts. On the baseline the final sentence was missing in all three editors. The read-only navigation and unchanged save checks also failed. The original no-heading control passed.

With the fix, replies and messages keep the newer words and save them back to the account. New topic shows both versions and keeps the account revision unchanged until a decision. The tests also cover typing and Undo in the restored heading, leaving a topic, cancelling an unchanged edit, and saving the original link and dash list.

### Early typing in New topic

On the first arranged frame, the [browser check](../../../../tests/browser/desk-layout-writing.spec.ts) hit-tests the title, clicks its coordinates and types without waiting for a locator to become actionable. A separate check holds the script back and exercises the native fallback. Explicitly ending the pending reveal once the layout is ready keeps both paths usable.

| WebKit, 1280 × 800 | Before | After |
| --- | --- | --- |
| Immediately after typing | [Blank form](title-before.png) | [Title retained](title-after.png) |

| Width | First clickable title before | After |
| ---: | ---: | ---: |
| 861px | 1,103 ms | 303 ms |
| 1024px | 1,099 ms | 271 ms |
| 1280px | 1,198 ms | 374 ms |
| 1440px | 1,108 ms | 228 ms |
| 1920px | 1,101 ms | 409 ms |

In this five-width Linux WebKit sample the entire early title survived in 0 of 5 baseline visits and 5 of 5 revised visits. Times start at navigation. The regression assertion uses the first frame, so machine speed does not set the pass threshold.

## Scanning and contrast

| Surface | Before | After |
| --- | --- | --- |
| 861px, Inter, three maximum counts | ![Community name clipped](header-before.png) | ![Full name and counts](header-after.png) |
| 1440px, Inter, doubled text | ![Clipped enlarged name](large-before.png) | ![Full enlarged name on one line](large-after.png) |
| Dark package with operator branding | ![Hovered label nearly invisible](tags-before.png) | ![Readable hovered label](tags-after.png) |
| Unselected reaction, light | [1.42 to 1](reaction-before.png) | [4.55 to 1](reaction-after.png) |
| Unselected reaction, dark | [2.10 to 1](dark-before.png) | [6.22 to 1](dark-after.png) |

The [header check](../../../../tests/browser/desk-layout.spec.ts) covers the transition widths, long names and the Search label. The bar reserves space for counts, makes the fallback mark and plus optional earlier, and waits longer to spread out the sections. A separate Chromium sweep measured *North Ridge Walkers* and *WordPress AI Forums* on Discussions, Messages and account settings with 16, 18, 20, 24, 28 and 32px root text. Across 458 layouts each in Inter and DejaVu Sans, the sample names and Search label fit and the counts stayed inside their targets. At 16px all headers remained 56px high. At 32px DejaVu Sans used a second line even on a wide window. Longer names can still truncate with the full accessible name retained.

The [picker test](../../../../tests/browser/composer-taxonomy-release-b.spec.ts) measures the text and mark against the painted layer, including hover. The package's resting teal and indigo marks measured 2.88 and 2.51 to 1 before, then 4.17 and 3.67 to 1. The same package also exposed a light label on a light hover fill. In a separate eight-tone sweep covering native light, explicit dark, system dark and the package, the minimum hover text contrast rose from 1.01 to 6.84 to 1. The lowest dot contrast across those resting and hovered controls was 3.67 to 1 after the fix.

### First-screen density

Whole Discussions rows in an 800px-high window were identical before and after in all 30 comparisons, including both themes. The sample includes an unbroken long title. Standard rows measured 63.6px. Rows with wrapped content could grow.

| Root text | 861px | 1024px | 1280px | 1440px | 1920px |
| --- | ---: | ---: | ---: | ---: | ---: |
| 16px | 9 | 10 | 10 | 10 | 10 |
| 24px | 5 | 6 | 6 | 7 | 7 |
| 32px | 3 | 4 | 4 | 5 | 5 |

The doubled-text Inbox regression also verified a 780px reply area at those five widths and 2560px.

## Reply performance

New topic already identifies fixed-board forms. Using that attribute removes the need to look for a descendant board picker on every editor mutation. There is no new template flag or script.

In a 20-post thread at 1280 × 800, Chromium typed five 36-character lines into a warmed-up rich reply per run. The probe read the editor bounds after each keystroke and allowed autosave to settle between lines. Runs used baseline, candidate, candidate, baseline order. Values below are medians of ten per-line averages from Chromium's Performance domain, in milliseconds per character.

| Browser work | Before | After |
| --- | ---: | ---: |
| Task time | 31.66 | 15.81 |
| Style recalculation | 23.66 | 10.35 |
| Layout | 1.40 | 0.32 |

Task times ranged from 26.69 to 53.91 ms before and 14.75 to 19.25 ms after. This measures local renderer work. Input latency on other machines will vary.

## Verification

The 301 focused Playwright results below count one run per selected case, project and mode. They exclude diagnostic probes, deliberate baseline failures and repeated checks. The final tag change was checked in Chromium and WebKit. Results for unaffected views and the same editor bundle were reused.

| Environment | Passed | Coverage |
| --- | ---: | --- |
| Windows Chromium | 107 | 64 recovery, 24 server drafts and completion, 19 mobile recovery |
| Linux Chromium | 127 | 32 shell, 28 rich editor, 26 writing, 6 reading and lists, 30 phone writing, 4 reactions, 1 tag contrast |
| Linux WebKit | 28 | 7 editor, 20 shell and writing, 1 tag contrast |
| Windows Firefox | 39 | 7 editor, 32 shell |

The runs include keyboard interaction, touch emulation, reduced motion, forced colors in Chromium and script-free forms. Physical phones, installed Safari and screen readers were not exercised.

On Linux, `composer test` ran the application snapshot `3831c3c0ce0ac1db4ba95c2dec442552d02bf3e2` with PHP 8.2.36, MariaDB 10.11.19 and PHPUnit 11.5.56. Of 4,242 tests, 4,241 passed with 78,060 assertions. The one skipped migration 0077 rehearsal passed on its required empty database with 26 assertions. An earlier attempt exhausted the container's 128 MB limit. The completed runs used a 1 GB CLI limit and fresh isolated databases.

The generated Forum CSS, icons, icon catalogue and asset manifest checks passed, as did all 35 Worker tests. A standalone TypeScript check of the four changed browser specs returned the same 57 diagnostics on both revisions, including missing Node types and existing helper and indexing errors. The Playwright runs used the repository runner.
