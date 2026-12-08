# Merge Release 4 and the phone composer into main

**Goal** — Publish mobile subject discovery and the phone composer keyboard fixes in one update to `main`. Give every remaining local change a recorded disposition.

**Approach** — Assemble both histories in a fresh worktree, regenerate assets from their maintained sources, and use the existing draft PR #102 for the combined review. Merging to `main` starts the Cloudflare and Cloud Run deployments independently. [PR #102](https://github.com/henryperkins/community-forums/pull/102) · [Ordinary release contract](../../adr/0051-simpler-release-contract.md)

**Execution** — The steps are ordered for one executor using Git, PHP/Composer, npm, Playwright and the GitHub CLI. An agent can follow them with `superpowers:executing-plans`. The product contracts are the approved Release 4 scope, ADR 0066 and the composer's responsive behavior. [Release 4 scope](https://github.com/henryperkins/community-forums/blob/5ba52face4bab228e31397523c439279561ca6b1/docs/superpowers/specs/2026-12-07-release-4-discovery-and-css-modernization.md) · [ADR 0066](https://github.com/henryperkins/community-forums/blob/5ba52face4bab228e31397523c439279561ca6b1/docs/adr/0066-release-4-discovery-and-css-ownership.md) · [Composer specification](https://github.com/henryperkins/community-forums/blob/620834d83a0bf72458c76bbc964fcdb0588c01c4/COMPOSER.md)

## Starting position on December 8, 2026

| Source | Verified state | Disposition |
|---|---|---|
| Local and GitHub `main` | `5044c328` | Integration base. The public-home setting and Primary tag curation have landed. |
| `codex/release-4` | `5ba52fac`, pushed, five commits ahead | Include all five. They contain `codex/release-4-scope` at `33c91a82`. |
| `codex/mobile-suggestion-popovers` | `01381caa`, local only, four commits ahead including merge `c5946576` | Include the whole tip. It reconciles the emoji sheet with current `main` and adds mention, emoji and slash-command suggestions. |
| Draft PR #102 | `claude/pensive-galileo-0ap3vk` at `620834d8` | Its tip is an ancestor of `01381caa`. Advancing the existing PR carries both original commits and keeps the review discussion. |
| `codex/tag-taxonomy-scope` | `21664358` has the same patch as `440c9df3` on `main` | Count the patch as delivered. Other named branch tips are already covered by these histories or by `main`. |

The original PR conflicts with current `main` in `CHANGELOG.md` and `config/assets.json`. The local composer branch already reconciles that history. A merge preview of the **two candidate tips** found one conflict, in `config/assets.json`. Git auto-merged the generated `public/assets/app.css`. A read-only reconstruction confirmed that porting the phone CSS hunk to Release 4's source reproduces those combined bytes.

## 1. Account for local work and freeze the inputs

- [ ] Fetch with `git fetch --no-prune origin`. Record the full base, both source SHAs and the PR head. Check `git ls-remote --heads origin`, `git worktree list --porcelain`, status in each worktree and `git stash list`. If a tip has advanced, inspect the incoming commits and refresh the merge preview. Use the local composer ref explicitly.
- [ ] Review local-only material against the refreshed branches. Record each group as included, already delivered, superseded or preserved locally. Identify unique source, tests and documents to port in step 2. Keep original files, stashes and tool checkpoints available for recovery.

| Local material | Proposed treatment |
|---|---|
| Primary checkout | The untracked `.agents/skills/visual-design-session/SKILL.md` is a project-tooling candidate. Its CSS instructions predate Release 4. Carry its skill entry point into review as a short pointer to the updated `.github/prompts/visual-design-session.prompt.md`. Keep session transcripts, Copilot memory and `output/` captures local. Compare the saved mobile audit with the existing mobile plan before promoting any unique finding. |
| Detached Boards and thread worktrees | Compare `boards-layout-typeset` with `fef118d5`, and `thread-mobile-fixes` with `e5dd37c5` and `a72d2331`. Their features and touch-toolbar coverage landed. The `boards-main-integration` diff disappears with `--ignore-space-at-eol`. Review residual source hunks separately from generated bundles and historical screenshots. |
| October stashes | Inspect by stable IDs. `e9f41418` contains the Neon package and ignore changes already in `36f7da40`, plus local Impeccable configuration. `cf6918d3` contains old prompt deletions, Impeccable configuration and profile captures. Preserve the stashes and current prompt files. Extract an item only when its current purpose and destination are clear. |

- [ ] Capture the serving Worker version, Ready Cloud Run revision, image digest and cron/monitor job images for recovery. From the refreshed main checkout, run the existing public asset probe with its manifest version. At planning time `1e681a122124a9bc` matched **11 current and 2 additional retained immutable files**. The control URL returned 404 and application/database health were both `ok`. Refresh this receipt before rebuilding. [Public asset probe](../../evidence/asset-retention-check-2026-11-08/live-check.py) · [Asset retention policy](../../adr/0041-asset-release-retention.md)

~~~powershell
$version = (Get-Content -Raw config/assets.json | ConvertFrom-Json).version
python -I docs/evidence/asset-retention-check-2026-11-08/live-check.py config/assets.json https://forum.candidary.online $version
~~~

## 2. Build one candidate from both histories

- [ ] Create a fresh integration branch and worktree. At the recorded refs, run the following from the primary checkout. The composer merge should report one conflict, and the final command should print `config/assets.json`. If a newer `main` prevents the Release 4 fast-forward, integrate Release 4 with a normal merge in this worktree before adding the composer tip.

~~~powershell
git worktree add -b integrate/release-4-phone-composer ../rb-merge-r4-composer origin/main
Set-Location ../rb-merge-r4-composer
git merge --ff-only origin/codex/release-4
git merge --no-ff --no-commit codex/mobile-suggestion-popovers
git diff --name-only --diff-filter=U
~~~

- [ ] Read the aggregate phone CSS change with `git diff 5044c328 01381caa -- public/assets/app.css`. Apply that hunk to the existing `@media (max-width: 640px)` rules for `.composer-suggestion-popover` and `.composer-emoji-dialog` in `resources/forum/application/shell-and-features.css`. Retain the phone branch's companion rules in `resources/forum/components.css`, viewport updates in `public/assets/app.js`, and popover lifecycle in `public/assets/composer.js`. Retain Release 4's discovery CSS, templates, source order and palette.
- [ ] Seed `config/assets.json` from the verified serving baseline and ensure its pinned files exist in `public/assets/dist/`. At these heads the pins are `1e681a122124a9bc`, `17de8c4c429c7bb8` and `4ec0a2b1fb9003c1`. If the live version is missing from the pins, run `npm run assets:record-release -- <verified-live-version>` in its matching deployed-source checkout after live proof. Bring that recorded manifest and its immutable files into the integration worktree before building.
- [ ] Install locked dependencies with `composer install` and `npm ci`. Run `composer build:forum` followed by `npm run build`. With the recorded heads, the regenerated `public/assets/app.css` must have SHA-256 `c029dda268d3e971e5d846fe44ed2201c80c5f3685b9ab78e3f3960de56bde65`. If inputs change, derive the expected combined rules again. Verify the combined release and all three deployed pins with their original immutable file hashes.
- [ ] Stage the resolved sources and generated outputs by path, including additions and removals under `public/assets/dist/`. Keep `.build/static/` as local output. Preserve both changelog entries and describe the suggestion picker in `COMPOSER.md` §13. Check `git ls-files -u` is empty, review the staged diff, and commit the merge. Verify that both source tips and the PR head are ancestors.
- [ ] Port the reviewed local items in a separate, path-scoped commit. Copy this plan from the primary checkout and add its row beside Release 4 in the candidate's `docs/superpowers/README.md`. Check the original worktrees and both stash IDs against the starting inventory.

## 3. Qualify the combined Git tree

- [ ] Review `git diff --stat origin/main...HEAD` and the full source diff. Check the migration and dependency paths explicitly. Neither input branch changes a migration or lockfile at the recorded SHAs. Record `git rev-parse HEAD 'HEAD^{tree}'` and use that tree for the release evidence.
- [ ] On the final application candidate run `composer check:forum`, `npm run check:assets`, `npm run test:assets` and one full `composer test` against a private `DB_TEST_DATABASE`. Check each exit code and record failures, warnings and skips. Use a clean test environment so the missing-key test can exercise an absent `APP_KEY`. The old PR's browser failures and local key-test result are recorded against its historical base. Investigate any recurrence on the actual candidate.
- [ ] From `tests/browser`, run `npm ci` and `npx playwright install chromium webkit`. Point `DB_DATABASE` at a dedicated disposable `retroboards_e2e_*` database **before** running `npm run prepare-db`, which resets it. Keep fixture and server DB/package settings identical, use a dedicated server port and select a fresh `RB_EVIDENCE_DIR` per invocation. Run the browser checks serially.
- [ ] Run the discovery command below once with `E2E_LAYOUT_BROWSER=chromium` and once with `E2E_LAYOUT_BROWSER=webkit`. The spec sets its own viewports. Verify Boards → subject → topic → **Back to tag** at 320 px without JS and 390 px with JS, direct Discussions links, keyboard focus and the desktop rail.
- [ ] Run the two composer commands below with the default Chromium projects. For WebKit, repeat them with a temporary config extending `playwright.config.ts`, retaining the project names `mobile` and `desktop` and setting their `use.browserName` to `webkit`. Verify both editor modes and mounts, tappable options above the keyboard, submitted Markdown, focus, dismissal, stale responses and the Popover API fallback. Check the native form and the anchored desktop behavior. Record the actual projects, engines and executed case counts.

~~~powershell
npx playwright test release-4-discovery.spec.ts --project=desktop --workers=1 --retries=0
npx playwright test composer-shell.spec.ts --project=mobile --grep 'phone (suggestion|reference request|slash GIPHY|emoji sheet)|native posting identity' --workers=1 --retries=0
npx playwright test composer-shell.spec.ts --project=desktop --grep 'slash and reference popovers|emoji dialog traps focus|textarea colon autocomplete' --workers=1 --retries=0
~~~

- [ ] Check the test selection against the plan-time `--list` results of seven discovery cases, 13 phone composer cases and three desktop composer cases. Save the run results from the combined candidate.
- [ ] Preserve screenshots and results for the tested tree. Record keyboard emulation as emulation and list any physical-device evidence separately. Carry forward ADR 0066's open contrast/Large-text, hidden-Primary, dark-palette and baseline branding items. Reopen a release decision if the integration changes an affected result. The broad hosted browser run is optional under ADR 0051.

## 4. Publish through PR #102

- [ ] Fetch again. Check that the live PR head is an ancestor of the candidate and the live base matches the tested base. If production's asset version changed during qualification, reconcile its pins and recheck affected inputs. Fast-forward the existing head with `git push origin HEAD:refs/heads/claude/pensive-galileo-0ap3vk`. A divergent remote tip requires integration and review in the isolated worktree.
- [ ] Retitle #102 **Merge Release 4 discovery and phone composer keyboard fixes**. Add the combined scope, tested commit/tree and verification receipts to its description, keeping the original emoji evidence identified by its SHA. Revisit the two answered threads on rich-editor serialization and popover teardown. Resolve them when supported by the candidate evidence, mark the draft ready and check the current review and required-check status.
- [ ] Immediately before merging, confirm the PR targets `main`, its head equals the full candidate SHA, and GitHub's proposed merge tree equals the tested tree. Fetch `refs/pull/102/merge` and inspect its two parents and tree. If either parent moves, re-evaluate the resulting tree and repeat affected checks. Use `gh pr merge 102 --merge --match-head-commit $candidate`, with `$candidate` set to the full qualified PR head. This creates one publication to `main` and preserves both histories.
- [ ] Fetch the result and record the PR's merge SHA. Confirm its tree equals the qualified tree, both feature tips are ancestors, and GitHub and `origin/main` agree. Fast-forward local `main` where safe. If another push raced the merge, identify the actual tree and qualify its difference before describing it as verified.

## 5. Verify production and close the inventory

- [ ] Match the merge SHA to the successful Cloudflare Workers Build and active Worker version, and to the `retroboards-main` Cloud Build, Ready Cloud Run revision and serving image digest. Confirm 100% traffic to the expected versions and digest parity for all labelled cron and monitor jobs. [Deployment runbook §§3 and 5a](../../runbooks/deployment-cloud-run.md#3-deploys)
- [ ] Run the public asset probe with the **merged** manifest and version. Verify the current and retained immutable URLs, the 404 control, and both health fields. Also hash the changed stable asset URLs against `manifest.files`. Exercise the public phone discovery route and open, select and dismiss a phone suggestion in an authorized member session. Record the browser/device used and any access-limited check.
- [ ] Attach the deployment receipts to the PR or release. Advance the deployed asset pin after live proof and carry that bookkeeping with the next planned publication. Repeat the branch/PR inventory. Both feature tips should be reachable from `main`, #102 should be merged, and each remaining local item should have its recorded disposition.

**Recovery** — Before publication, abort an in-progress merge in the isolated worktree and keep the source tips. After publication, use the captured previous Ready revision and matching job digest for an application rollback. Keep a Worker that serves the assets referenced by both revisions. If a Worker rollback is necessary, select a compatible post-retirement version or ship a forward repair retaining those bytes. Recheck public health, behavior and hashes after recovery. [Cloud Run and Worker recovery](../../runbooks/deployment-cloud-run.md#10-recovery-after-container-retirement)
