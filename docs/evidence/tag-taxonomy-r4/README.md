# Drop 1 · Tag taxonomy and visual hierarchy

The December 7, 2026 local release candidate uses asset manifest `1e681a122124a9bc` and retains the Release 3 pin `17de8c4c429c7bb8` from `5040b05c`. Both browsers passed the guest journey required before work on the separate **Public home** setting. The subjects, tones and positions shown here come from the browser fixture. [ADR 0065](../../adr/0065-tag-taxonomy-and-visual-hierarchy.md) · [Release 3 guest baseline](../tag-taxonomy-baseline/guest-phone.json)

## Browser results

Playwright 1.61.1 ran the six taxonomy cases on Windows against a disposable MariaDB 11.4.14 database. Chromium 149.0.7827.55 and WebKit 26.5 each passed all six with zero skips and zero retries. The 22 PNGs below were written by those runs. The receipt includes the case results and each screenshot’s SHA-256. [Browser receipt](browser-checks.json) · [Playwright spec](../../../tests/browser/tag-taxonomy.spec.ts)

| Surface and condition | Chromium | WebKit |
| --- | --- | --- |
| Guest rail, 320 × 844, dark, JavaScript off. The scrolled rail shows the Primary heading, Accessibility and Keyboards. | [Rail](chromium/guest-320-nojs-dark-rail.png) | [Rail](webkit/guest-320-nojs-dark-rail.png) |
| Guest topic from the two-tag intersection, 320 × 844, dark, JavaScript off. Both Primary tags precede the Secondary tags. | [Topic](chromium/guest-320-nojs-dark-topic.png) | [Topic](webkit/guest-320-nojs-dark-topic.png) |
| Guest drawer, 390 × 844, light, JavaScript on. The opening transition has finished and the drawer is on screen. | [Drawer](chromium/guest-390-js-light-rail.png) | [Drawer](webkit/guest-390-js-light-rail.png) |
| Guest topic from the same intersection, 390 × 844, light, JavaScript on. | [Topic](chromium/guest-390-js-light-topic.png) | [Topic](webkit/guest-390-js-light-topic.png) |
| Admin curation, 320 × 844, JavaScript off. HTTP 422 preserves the empty Display order field and shows the validation message. | [Validation](chromium/admin-curation-422-320.png) | [Validation](webkit/admin-curation-422-320.png) |
| Board rows, 320 × 844, dark, Large text. The 80-character Primary label wraps inside its pill with the pointer away. | [Board](chromium/board-dark-large-320.png) | [Board](webkit/board-dark-large-320.png) |
| Tag catalogue, 320 × 844, dark, Large text. The long Primary name fits inside its link. | [Catalogue](chromium/catalogue-dark-large-320.png) | [Catalogue](webkit/catalogue-dark-large-320.png) |
| Member tag page, 1440 × 900. A followed Primary has one rail entry, marked current. | [Member rail](chromium/member-primary-followed-1440.png) | [Member rail](webkit/member-primary-followed-1440.png) |
| All eight Primary tones, 1440 × 900, light. | [Palette](chromium/all-tones-light-1440.png) | [Palette](webkit/all-tones-light-1440.png) |
| All eight Primary tones, 1440 × 900, system dark. | [Palette](chromium/all-tones-system-dark-1440.png) | [Palette](webkit/all-tones-system-dark-1440.png) |
| Forced-colors emulation, 1440 × 900. The focused Primary rail link, dot border and topic-row pill borders remain visible. | [Focus and borders](chromium/forced-colors-1440.png) | [Focus and borders](webkit/forced-colors-1440.png) |

On all four guest phone journeys, the visitor opened **Accessibility** from Boards, narrowed to **Keyboards**, opened *Mobile layout looks great*, returned to the same intersection and followed **Boards**. The checked pages fit the viewport. The phone rail, catalogue and board subject links met the 44 × 44 CSS pixel target. At 320 px with JavaScript off, a guest must scroll inside the compact rail to see Primary tags. The 320 px rail captures show that scrolled state.

The contrast checks measured all eight catalogue labels at rest and on hover, their borders, and the rail dots against the rendered backgrounds. They passed 4.5:1 for text and 3:1 for borders and dots in light, system dark, explicit dark, the active alternate light package theme and Midnight dark. Selected rail rows also cleared 3:1 in those modes. The axe scan found zero violations of the configured WCAG A/AA rules on the member intersection. In forced colors, both engines showed a keyboard focus outline of at least 2 CSS pixels.

## Migration 0088 rehearsal

The rehearsal used PHP 8.3.37 and five disposable schemas on MariaDB 11.4.14. The upgrade cases started with the migration files and tag writer from Release 3 commit `5040b05c`, two tags and one topic assignment. For interrupted cases, the connection raised an exception immediately after a real column addition committed. A new migration connection then resumed the normal runner. [Migration source](../../../database/migrations/0088_tag_taxonomy.php) · [Measured schema, defaults and replay results](migration-0088.json)

| Starting state | Migrations applied by the completing run | ALTERs for 0088 | ALTERs on direct replay |
| --- | ---: | ---: | ---: |
| Empty database | 88 | 3 | 0 |
| Populated Release 3 through 0087 | 1 | 3 | 0 |
| Only `kind` added | 1 | 2 | 0 |
| `kind` and `tone` added | 1 | 1 | 0 |
| All three columns added, ledger entry pending | 1 | 0 | 0 |

All five schemas ended with one 0088 entry and a synchronized migration ledger. A second normal run applied zero migrations. The assigned Release 3 tag kept its ID, description and topic assignment and received **Secondary / Neutral / 0**. The Release 3 writer could create and read a new tag with those defaults after each upgrade and on the fresh install. Recovery preserved values already set in partially applied columns. Directly rerunning `up()` also preserved a curated **Primary / Amber / 12** tag.

## Other candidate checks

| Check | Recorded result |
| --- | --- |
| Full Linux PHPUnit | 3,784 tests, 39,379 assertions, zero failures. Migration 0077’s fixture-free down/up case was the sole skip. It passed on its dedicated database with 26 assertions. |
| Forum and generated assets | `composer check:forum` passed. `npm run check:assets` agreed on Windows and Linux after restoring LF in `passkeys.js` and `tour.js`. All 35 Worker and asset tests passed. |
| Earlier tag regressions on this candidate | Discovery (4), tag-first (13), saved feeds (7) and synonyms (1) passed in each engine. The combined Chromium run passed all 31 cases including taxonomy. The 40 px horizontal overflow did not recur. |
| Fixture isolation | Repeated taxonomy setup and cleanup preserved a custom description, nondefault metadata and existing topic assignments. After the final browser run the two taxonomy restore keys were gone and *Mobile layout looks great* had its two original tags. [Taxonomy fixture](../../../tests/browser/tag-taxonomy-fixture.php) |

The Release 1 tag-first spec now selects the requested browser engine, waits for the filter URL and native picker focus, and checks the focused chip’s visible keyboard outline and Enter action under forced colors. Chromium also checks the return Tab sequence. WebKit checks link focus after entering keyboard modality, since its default Tab order skips ordinary links. [Release 1 regression spec](../../../tests/browser/tag-first.spec.ts)

## Reproduce the browser run

Point the app and browser fixture at the same disposable `retroboards_e2e_*` database. Use the same `PACKAGES_STORAGE_PATH` for the standard browser seed and Playwright so the package theme checks can load the seeded artifacts. Run `php bin/console migrate` followed by `php tests/browser/seed.php` from the repository root. With the pinned browsers installed, run the following from `tests/browser`. The default screenshot destination is this evidence directory, under the engine name. For routine reruns, the example sends captures and Playwright artifacts to separate temporary directories.

```sh
run_dir=$(mktemp -d)
for engine in chromium webkit; do
  E2E_LAYOUT_BROWSER="$engine" RB_EVIDENCE_DIR="$run_dir/$engine/screenshots" \
    ./node_modules/.bin/playwright test tag-taxonomy.spec.ts --project=desktop \
    --workers=1 --retries=0 --output "$run_dir/$engine/artifacts" || exit 1
done
```
