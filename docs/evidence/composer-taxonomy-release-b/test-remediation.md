# PHPUnit release-gate remediation

**Date:** 2026-12-11 · **Branch:** `composer/mobile-followup` · **Parent revision:** `caa9b2f0901b47693f26a6f9cf44808753ba332f` · **Assets:** `b9f79c1f38936211`

The maintenance candidate is the uncommitted working tree on that parent. No test was deleted and no production security control was relaxed. Five tests that require POSIX-only facilities skip explicitly on native Windows; every one executes in the authoritative Linux run.

## Baseline and diagnosis

The initial native-Windows full suite ran 3,973 tests with 40,611 assertions: **23 failures, two warnings and two skips** ([complete log](logs/phpunit-windows-initial-full.log)). The same ten test files then ran against a detached worktree of parent `caa9b2f0`, using the same local configuration: **20 failures and two warnings** ([parent log](logs/phpunit-parent-caa9b2f0-targeted.log)).

Only these three failures were new with the maintenance patch:

- `AppThreadTagGovernanceTest::test_more_than_five_tags_reopen_the_tags_section_with_every_choice_kept`
- `AppThreadTagGovernanceTest::test_topic_tools_lists_primary_tags_first_with_their_tone`
- `AppTopicComposerTagsTest::test_fixed_and_global_composer_resolve_alias_and_disabled_board_ignores_tags`

Their behavior remained intact; exact-markup assertions did not admit the new accessibility attributes. DOM assertions now verify the original checked state, primary-tag ordering, alias/prefill behavior and the new `aria-describedby` / `aria-invalid` associations.

| Cluster | Tests | Classification | Remediation |
| --- | ---: | --- | --- |
| Cloud Run browser CI | 7 | `package.py` used host separators in archive names (three tests); a Windows path entered a Python literal (one); POSIX paths, shell stubs, symlinks and `O_NOFOLLOW` were required on Windows (three) | Artifact names now use `Path.as_posix()`. Scratch paths use forward slashes. POSIX-only cases skip by name on Windows and all pass on Linux. Shell stubs are explicitly LF. |
| Cloud Run deployment | 4 | Three CRLF parsing defects in test expectations; one POSIX shell requirement | Contract file reads normalize CRLF/CR to LF. The console-batch case skips on Windows and passes on Linux. |
| Application key validation | 1 | Developer `.env` replaced an empty child-process `APP_KEY` on Windows | The child initializes `Env` against a missing file before `bin/console`, so only the test environment can supply keys. Empty and whitespace keys still must fail. |
| Registry form errors | 5 | `DOMDocument` retained CRLF while browser textarea values normalize it | The test now reproduces HTML textarea newline semantics before comparing exact retained drafts. Action/target isolation, escaping and password non-retention assertions remain. |
| Composer and tag governance | 3 | Exact-markup expectations after accessibility attributes were added | DOM-based behavioral and accessibility assertions, described above. |
| Account email change | 1 | The local default sendmail transport had no sender or MTA | The HTTP test kernel uses the configured in-memory mailer; it still exercises the real send path. |
| Icon consistency | 2 | Generated line endings and Windows path separators | The generator emits LF explicitly, `IconSet.php` is pinned to LF, and template paths are normalized before comparison. |
| PHP warnings | 2 | Windows symlink permission and missing POSIX `sh` | The affected cases now skip explicitly on Windows with the same Linux coverage; neither warning remains. |

## Verification

| Check | Result | Log |
| --- | --- | --- |
| Native Windows, same ten files as the baseline | **78 tests, 2,168 assertions, zero failures or warnings; five named POSIX skips** | [log](logs/phpunit-windows-remediated-targeted.log) |
| Linux, same ten files | **78 tests, 2,205 assertions, zero failures, warnings or skips** | [log](logs/phpunit-linux-remediated-targeted.log) |
| Linux evidence/source completeness follow-up | **42 tests, 458 assertions passed** | included in the final full run |
| **Full authoritative Linux suite** | **3,973 tests, 41,542 assertions, zero failures or warnings; two documented environment skips** | [complete log](logs/phpunit-linux-release-gate.log) |
| Generated icons, Forum CSS and asset manifest | `composer check:icons`, `composer check:forum` and `npm run check:assets` all current | asset version above |

The full suite's two skips are unchanged environment-specific cases, not exclusions introduced by this remediation:

1. `AppThreadIntelligenceMigrationTest::test_0077_down_and_up_rehearsal_on_fixture_free_schema` requires its own fixture-free database; the log includes its dedicated invocation.
2. `ThreadIntelligenceQueueTest::test_a_nested_resume_with_a_stale_read_view_surfaces_the_transient_busy_error` requires MariaDB `innodb_snapshot_isolation=ON` to force the stale-view abort.

## Reproduce

### Focused Windows comparison

Use a new empty database, not `RB_TEST_FRESH=1`. Direct PHPUnit does not use Composer's timeout.

```powershell
$env:DB_TEST_DATABASE='retroboards_test_remediation'
php vendor/bin/phpunit `
  tests/Unit/Core/CloudRunBrowserCiContractTest.php `
  tests/Unit/Core/CloudRunBrowserCiPackageContractTest.php `
  tests/Unit/Core/CloudRunBrowserCiUploaderContractTest.php `
  tests/Unit/Core/CloudRunDeploymentContractTest.php `
  tests/Unit/Security/KeyCheckCommandTest.php `
  tests/Unit/Support/IconsTest.php `
  tests/Integration/Core/AppEmailChangeTest.php `
  tests/Integration/Core/AppRegistryFormErrorsTest.php `
  tests/Integration/Core/AppThreadTagGovernanceTest.php `
  tests/Integration/Core/AppTopicComposerTagsTest.php
```

### Full Linux gate

The recorded run used Docker's Linux engine, PHP 8.2.36, PHPUnit 11.5.56, MariaDB 10.11.19, Python 3 and Bash. The container was `retroboards-qualification-tests:local`. PHP dependencies came from the same candidate; the source copy excluded `.env`, `.git`, browser `node_modules` and runtime storage. Copy the complete tracked source and `vendor` into the container so evidence-map tests retain their linked files. The dummy key below is test-only.

```powershell
docker create --name rb-linux-gate --add-host=host.docker.internal:host-gateway `
  -w /app retroboards-qualification-tests:local sleep infinity
docker cp <clean-candidate-source-with-vendor>/. rb-linux-gate:/app
docker start rb-linux-gate
docker exec rb-linux-gate bash -lc 'printf "memory_limit=512M\n" > /usr/local/etc/php/conf.d/retroboards-tests-memory.ini'
docker exec rb-mariadb mariadb -uroot -prootpw -e "CREATE DATABASE retroboards_test_linux_gate CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL PRIVILEGES ON retroboards_test_linux_gate.* TO 'retro'@'%';"
docker exec rb-linux-gate bash -lc 'env -i PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin HOME=/tmp COMPOSER_PROCESS_TIMEOUT=0 APP_ENV=test APP_DEBUG=false APP_KEY=0000000000000000000000000000000000000000000000000000000000000000 OPENAI_API_KEY=test-dummy DB_HOST=host.docker.internal DB_PORT=3306 DB_SOCKET= DB_USERNAME=retro DB_PASSWORD=retropw DB_SSL=false DB_TEST_DATABASE=retroboards_test_linux_gate MAIL_DRIVER=array MAIL_FROM= SESSION_SECURE=false APP_URL=http://127.0.0.1:8000 php composer.phar test -- --colors=never --display-skipped'
```

`COMPOSER_PROCESS_TIMEOUT=0` is required for every full-suite Composer invocation. Do not add `RB_TEST_FRESH=1`: `RecoveryEmailChangeRaceTest`'s child bootstrap would inherit it and deadlock its schema rebuild against the parent's open transaction. A new empty `DB_TEST_DATABASE` supplies the fresh schema without that deadlock. Native Windows bind mounts were not used for this run; `docker cp` avoids that Docker Desktop host-integration failure mode.
