# Topic tools verification

12 December 2026 · RetroBoards · Integrated with `b9adc2e6`

The desktop drawer and phone bottom sheet keep their existing entry points. The
checks below use seeded topics, test accounts and isolated databases. No live
site, user records or deployment settings were changed.

## Review findings

| Finding | Verified behavior | Browser evidence or test |
| --- | --- | --- |
| 01 · Archived boards | Shared actions disappear. Saved forms fail even for admins. Readers keep personal tools and the poll's normal visibility rules. | [Read-only topic](desktop/archive-poll.png) · [Personal tools](mobile/archive-reader.png) |
| 02 · Accepted answers | Moving the accepted reply or merging away its topic requires an explicit clear. The destination answer and staff decisions survive. The original matching award reverses once. | [Protected reply](mobile/protected-split.png) · [Integrity tests](../../../tests/Integration/Core/AppTopicToolsIntegrityTest.php) |
| 03 · Pin and lock | Two moderators requesting the same state leave one change and one audit entry. Missing or invalid values prompt a refresh. | [Controls](desktop/moderator-management.png) · [Committed requests](../../../tests/Integration/Core/AppComposerCommittedRaceTest.php) |
| 04 · Merge review | Review discloses the destination, audience, post count and absence of automatic undo. Cancellation changes nothing. A stale confirmation fails. Old links check read access at the final destination. | [Desktop](desktop/merge-review.png) · [Without JavaScript](mobile/native-merge-review.png) |
| 05 · Split eligibility | The opening post, held, deleted and accepted replies are excluded. A stale selection stops the operation, preserves the title and keeps eligible checks. Split titles use the database limit of 160 characters. | [Recovered selection](mobile/protected-split.png) · [Split and merge tests](../../../tests/Integration/Core/AppThreadSplitMergeTest.php) |
| 06 · Poll drafts | The server checks 2–10 distinct choices, blank lines, per-field limits, voting mode and deadline. A failed submission keeps the original choices. Two simultaneous creates produce one poll and a copyable draft. | [Dark mode](mobile/poll-recovery-dark.png) · [Late startup](mobile/delayed-poll.png) · [Poll tests](../../../tests/Integration/Core/AppPollTest.php) |
| 07 · Watch | Choosing Instant with both channels off opens the editor. The attempt is retained and the saved frequency stays Off until a valid save. | [Native form](mobile/native-watch.png) |
| 08 · Move | A vanished destination focuses the refreshed selector or shows a way back if none remain. The topic stays put. | [Refreshed list](desktop/move-refreshed.png) · [No destinations](mobile/move-unavailable.png) |
| 09 · Feature and permission checks | Disabled split/merge hides both entry points and blocks the routes. A moderator limited to splitting sees the restriction and cannot clear another user's answer. | [Feature tests](../../../tests/Integration/Core/AppFeatureFlagTest.php) · [Role tests](../../../tests/Integration/Core/AppEnforcementCutoverTest.php) |
| 10 · Layout and navigation | The Star icon reflects saved state. Inbox visibility has its own group. Status is static without edits or history. Phone controls wrap and keep the submit action reachable. | [Member sheet](mobile/member-watch.png) · [320 px check](mobile/poll-keyboard-320.png) |

## Concurrent writes and existing records

The committed request tests use separate PHP processes, sessions and database
connections. They cover pin, unpin, lock and unlock, both commit orders for
accepting and splitting the same reply, two poll creators and a board archived
while poll creation waits. The observer checks committed rows. The fixture
removes its queued email jobs so later worker tests stay isolated.

The [webhook tests](../../../tests/Integration/Service/FirstPartyHookPrivateContentTest.php)
confirm that accepting an answer on a hidden or private board enqueues no
`thread.solved` event. An acceptance on a public board enqueues one. The
committed request test also moves a topic between two public boards after
acceptance and before the event check. The answer remains accepted and no
event names the previous board.

On a disposable copy of the original reproduction, the read-only
`php bin/console audit:accepted-answers` command found one unmatched bonus.
The stale pointer had already been cleared. A ledger rebuild on that copy
retired that bonus, retained a valid award on another topic and reconciled
seven test users, including other seeded differences. Both audit lists then
came back empty. A second rebuild reported zero changes in every category.

Separate tests cover an intact cross-topic pointer, a scoped clear and a
mismatched recipient. The live count is unknown. Follow the
[answer audit procedure](../../runbooks/topic_workflow.md#accepted-answer-audit)
before considering any correction. The rebuild covers the entire ledger.
See also [polls](../../runbooks/polls.md) and
[split and merge recovery](../../runbooks/split_merge.md#monitoring-and-recovery).

## Verification results

Linux, PHP 8.4.27, PHPUnit 11.5.56 and a fresh database per full run. Both
runs used `composer test -- --display-skipped`. No schema, dependency or
production configuration changes are required.

| Database | Passed | Skipped | Assertions |
| --- | ---: | ---: | ---: |
| MySQL 8.4.13 | 3,996 | 3 | 42,105 |
| MariaDB 11.8.9 with `innodb_snapshot_isolation=OFF` | 3,998 | 1 | 42,130 |

- The migration rehearsal requires a fixture-free schema. It passed separately
  on each database with 26 assertions. MySQL rejects the out-of-range number
  fixture and lacks the MariaDB snapshot setting. Both cases ran on MariaDB.
- Two saved-feed assertions originally failed on MySQL on both `b9adc2e6` and
  this branch. MySQL reorders JSON keys and changes whitespace on storage.
  The separate [test-only change](../../../tests/Integration/Core/AppSavedFeedTagSettingsTest.php)
  compares JSON while preserving array order, types and the difference between
  an empty array and an empty object. All nine saved-feed settings tests
  passed on both engines. The stored value comparison for renaming a feed
  still checks identical bytes.
- **Runtime compatibility.** The 120 focused tests below also passed on
  PHP 8.2.32 with MySQL 8.4.13, including both webhook checks.
- **MariaDB compatibility.** With snapshot isolation on, 120 focused tests
  for moderation, concurrency, polls and webhooks passed. Two
  unrelated `ContentAccountingRaceTest` cases reproduce error 1020 on both
  `b9adc2e6` and this branch. They hold a snapshot while another connection
  deletes a pending reply or retracts a topic before approval. All six
  accounting cases pass on both revisions with the setting off. This
  comparison used an isolated server. Approval behavior remains unchanged.
- **Read-only audit.** A separate MySQL user with only SELECT rights ran
  `php bin/console audit:accepted-answers` twice against three tables with
  synthetic rows. Both reports matched exactly. They identified all five
  invalid pointers and four unmatched awards and excluded valid and
  reversed events. These counts describe the fixture only.
- **Assets.** Ran `composer build:forum` before `npm run build`. Forum CSS,
  icons, manifest checks, syntax checks and all 35 Worker tests passed.
  The bundle retains the previously served release `cab221ac904bfdd2`.

### Browser checks

Playwright 1.61.1 recorded 106 passes, counting each test, engine and
viewport combination once. The 20 Topic tools cases passed in both engines.
Chromium 156 passed 44 more checks for thread navigation, the forum header,
taxonomy, workflow and accessibility. WebKit 26.5 passed 22 more checks for
the header, taxonomy and workflow. Eight Chromium combinations skipped
under existing viewport conditions. The scoped axe checks found no serious
or critical violations.

Desktop uses 1280 × 800 and mobile uses 390 × 844. The mobile poll check
also simulates a reduced visual viewport, rotates to 844 × 390 and checks
keyboard navigation at 320 × 480. For the delayed poll and blocked tag
scripts, a [test helper](../../../tests/browser/topic-tools-helpers.ts)
gives the bundle a fresh URL on the WebKit 422 response. This forces the
request even when the login page has already loaded the same script.

| Mobile check | Chromium | WebKit |
| --- | --- | --- |
| Duplicate option and preserved draft | [Portrait](mobile/poll-recovery-dark.png) | [Portrait](webkit/poll-recovery-dark.png) |
| Reachable submit action after rotation | [Landscape](mobile/poll-landscape.png) | [Landscape](webkit/poll-landscape.png) |
| Focus stays on the correction when scripts load | [Delayed](mobile/delayed-poll.png) | [Delayed](webkit/delayed-poll.png) |

### Physical device checks

These runs simulate phone layouts. Physical iPhone Safari and Android Chrome
checks remain open. Use a test-only environment with synthetic accounts,
isolated storage and no production credentials. After preparing the
disposable browser database below, run from the repository root. Generate
a separate pair of topics for each phone. Keep each source URL and target ID.

```bash
export DB_DATABASE=retroboards_e2e APP_ENV=local SESSION_SECURE=false MAIL_DRIVER=array
export APP_KEY="$(php -r 'echo bin2hex(random_bytes(32));')"
export RATELIMIT_PATH="$PWD/storage/ratelimit-e2e-devices"
export PACKAGES_STORAGE_PATH="$PWD/storage/packages-e2e-devices"
mkdir -p "$RATELIMIT_PATH" "$PACKAGES_STORAGE_PATH"
php tests/browser/topic-tools-fixture.php topics
php tests/browser/topic-tools-fixture.php topics
APP_URL=http://retroboards.test:8015 php -S 127.0.0.1:8015 -t public public/index.php
```

Use the private hostname supported by the device service and match
`APP_URL` to it. For the example above, map `retroboards.test` to loopback
on the test host. Limit tunnel access to the isolated test site. Close
the session and tunnel and stop the server afterwards.

Use the seeded owner Bob and open the source URL with `?page=2`. Open
**Topic management → Add poll**, submit a repeated choice, correct it with
the on-screen keyboard open and rotate the phone. Check that the error,
input and submit button stay reachable, the draft survives, and exactly one
poll appears after saving. Check touch dismissal and focus return. As
the seeded admin, review a merge into the target topic. Check the audience
warning and cancel without moving any posts.

## Reproducing these checks

Use [the repository setup](../../../AGENTS.md#commands) and disposable
databases. Start each full run with an empty test database and set its
connection details in the test environment. Leave `RB_TEST_FRESH` unset
so child requests do not attempt to reset the schema.

```bash
export DB_TEST_DATABASE=retroboards_test
unset RB_TEST_FRESH
composer test -- --display-skipped
composer check:forum
composer check:icons
npm run check:assets
npm run test:assets

# Separate, empty database for the migration rehearsal
DB_TEST_DATABASE=retroboards_thread_intelligence_clean vendor/bin/phpunit \
  tests/Integration/Core/AppThreadIntelligenceMigrationTest.php \
  --filter test_0077_down_and_up_rehearsal_on_fixture_free_schema
```

Run this comparison on an isolated MariaDB server with the two snapshot
settings. The full run used OFF. The stale-read test enables the setting
for its own session and restores it afterwards.

```bash
vendor/bin/phpunit tests/Integration/Service/ContentAccountingRaceTest.php
vendor/bin/phpunit \
  tests/Integration/Core/{AppTopicToolsIntegrityTest,AppThreadSplitMergeTest,AppComposerCommittedRaceTest,AppPollTest,AppAdminArchiveTest}.php \
  tests/Integration/Service/{FirstPartyHookPrivateContentTest,DomainWebhookProducerTest}.php
```

The browser preparation script **resets its database**. Use a disposable
database ending in `_e2e`. Install the browser dependencies and the two
engines in `tests/browser` first. Run from the repository root. The named
screenshots come from [topic-tools.spec.ts](../../../tests/browser/topic-tools.spec.ts).

```bash
export DB_DATABASE=retroboards_e2e
evidence="$(mktemp -d)"
bash tests/browser/prepare.sh
cd tests/browser
export RB_EVIDENCE_DIR="$evidence/chromium"
npx playwright test topic-tools.spec.ts --timeout=70000
npx playwright test a11y.spec.ts thread-view-study.spec.ts startup-geometry.spec.ts \
  mobile-board-topic.spec.ts gate-a.spec.ts thread-view-remediation.spec.ts \
  composer-taxonomy-release-b.spec.ts forum-header.spec.ts --timeout=55000 \
  --grep 'phase 4 poll panel|phase 4 topic workflow tools|desktop Topic tools|split or merge closes|activating a watch|blocked app still|native drawers preserve|topic tools contain|phase 4 (split/merge|topic workflow|poll vote)|the Study reads and replies|star pill|board eligibility|the watch choices keep|the poll is a sunken panel|the drawer commits a watch|a six-tag save stays|rejected mobile tag save|only an eligible editor|H2 drawer dismissal|H2 rotation'
cd ../..
bash tests/browser/prepare.sh
cd tests/browser
E2E_LAYOUT_BROWSER=webkit RB_EVIDENCE_DIR="$evidence/webkit" \
  npx playwright test topic-tools.spec.ts --timeout=80000
E2E_LAYOUT_BROWSER=webkit RB_EVIDENCE_DIR="$evidence/webkit" \
  npx playwright test composer-taxonomy-release-b.spec.ts forum-header.spec.ts gate-a.spec.ts \
  --timeout=65000 --grep 'a six-tag save stays|rejected mobile tag save|only an eligible editor|H2 drawer dismissal|H2 rotation|phase 4 (split/merge|topic workflow|poll vote)'
```
