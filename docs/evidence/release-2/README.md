# Release 2 combined candidate

Application commit `c1671e4c` integrates discovery at `da4777d6` and the header at `0125baea`. The generated asset manifest was the sole merge conflict. Rebuilding against the verified Release 1 pin produced `4ec0a2b1fb9003c1`. The release uses the existing database schema and dependency locks. [Discovery decision](../../adr/0062-multi-tag-discovery.md) · [Header decision](../../adr/0063-responsive-create-control.md)

| Check | Result |
| --- | --- |
| Full Linux PHPUnit | 3,713 tests, 37,063 assertions, zero failures. The migration 0077 rehearsal requires its own empty database. The stale-read queue test requires MariaDB with `innodb_snapshot_isolation=ON`. Those two tests skipped. |
| Chromium and WebKit | 13 focused cases passed in each engine. Five covered discovery and aliases, four covered desktop creation and Messages, and four covered long phone contexts and returning from the composer. |
| Generated assets and Worker | `composer check:forum` and `npm run check:assets` reproduced the build. All 35 Worker and asset tests passed. |

At 390 px with JavaScript disabled, a guest opened a board subject, narrowed Discussions to two tags, searched, signed in, recovered a six-tag validation error and published a topic with the original two subjects. Both engines also opened the shared New topic control at 390 and 1024 px, checked the two selected tags and cancelled back to the intersection. [Combined journey](../../../tests/browser/tag-discovery.spec.ts) · [Discovery captures](../tag-discovery-r2/README.md)

In the admin alias disclosure, Add alias is filled and Remove uses the secondary button. At 1280 px, the search icon ends 11 CSS pixels before the typed query. The browser tests wait for the server's save confirmation before navigating away from appearance or catalogue forms. [Updated admin capture](admin-aliases.png) · [Keyboard and layout test](../../../tests/browser/tag-synonyms.spec.ts)

The header's 16-route, seven-width matrix and its native conversation geometry remain in the [prototype evidence](../compact-header-r2/README.md). Production build identifiers, service and job readiness, live behavior and byte comparisons are recorded with the deployment.
