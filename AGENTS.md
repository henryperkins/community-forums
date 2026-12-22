# AGENTS.md

This file is the **canonical agent guidance** for this repository — every tool (Claude Code, Codex, Copilot, opencode, Cursor, …) reads it. The other rule files are pointers or scoped addenda to it, never a second source: `CLAUDE.md` imports this file; `database/CLAUDE.md` and `tests/CLAUDE.md` are directory-scoped addenda; `.github/copilot-instructions.md` points here.

## What this is

**RetroBoards** — self-hostable "Community Inbox" forum software: durable forum topics presented through a Slack/email-style three-pane shell. Hand-rolled **vanilla PHP 8.2+ + MySQL/MariaDB**, server-rendered with progressive-enhancement JavaScript, no application framework, designed to run on a single VPS. Namespace `App\` → `src/` (PSR-4); tests `Tests\` → `tests/`.

## Ground truth lives in the spec docs, not the code or the README

This repo is spec-driven. Before changing behavior, find the authoritative doc — and respect the precedence chain (conflicts resolve top-down):

1. **`DECISIONS.md`** — locked decisions; **wins on any conflict**. Owns the replaceable-interface seams (§2) and the priority-tier-vs-delivery-phase rule.
2. **`PRODUCT_DESIGN.md`** — product/technical source of truth; the roadmap and the **completion-evidence policy (§13)**.
3. **`SCHEMA.md`** — final consolidated table shapes + the per-phase build cut (§6). *Hand-maintained and can lag the migrations — a column documented here may not yet exist in the DB. Verify against `database/migrations/`.*
4. **`USER.md` / `ADMIN.md` / `COMMUNITY.md` / `COMPOSER.md`** — the member / operator / community-layer / composer surface specs.

**Two files, one word.** `PRODUCT_DESIGN.md` (renamed from `DESIGN.md` on 2026-08-27) owns product and technical truth and is cited as `PRODUCT_DESIGN §N`. Root **`DESIGN.md`** is a separate, narrower document — the **Forum visual design system** (tokens, type, components, visual guardrails) in the portable DESIGN.md format, with its machine-readable extensions in `.impeccable/design.json`. It is authoritative on *visual* decisions only and sits below `PRODUCT_DESIGN.md` on everything else. `PRODUCT.md` holds durable product context (users, positioning, constraints, brand commitments) for design tooling.

`README.md` is an orientation pointer, **not** authoritative.

Two process rules that are easy to violate:
- **"Done" requires evidence (PRODUCT_DESIGN §13).** Adding a column/table is *not* shipping a feature — behavior must be enforced and tested. UI-visible work needs Playwright/browser evidence *in addition* to PHPUnit. "Inert schema is not evidence."
- **`P0`–`P3` are MoSCoW priority tiers, not phase numbers** (DECISIONS §2). A `P3` item can ship in any later phase. Only when a doc clearly writes `P1…P7` as a sequence does it mean Phase 1…7.

Delivery was planned as seven **phases**, each a "release train" split into **Gate A** (minimum release) and **Gate B** (extended slice) with entry/exit gates and a carryover ledger. Phases 1–4 are complete and Phase 5 Gate A is accepted and default-on; Phase 5 Gate B and Phases 6–7 have not started. The original plans and status ledgers are **archived, unmaintained history** in `docs/history/` (`PHASE_1_PLAN.md` … `PHASE_7_PLAN.md`, `PHASE_5_STATUS.md`, `PHASE_1-4_HISTORY.md`) — cite them for scope history and gate definitions, never for current state. **There is no single status ledger:** a subsystem's availability is its `FeatureFlags::DEFAULTS` entry plus its runbook in `docs/runbooks/`; decisions, deferrals and open carryovers are ADRs in `docs/adr/` (never silently dropped); what shipped is recorded in `CHANGELOG.md`; proof artifacts live in `docs/evidence/`. Design-decision archives for shipped work live in `docs/superpowers/` (indexed by its `README.md`).

## Commands

```bash
# Setup
composer install
cp .env.example .env && php bin/console key:generate   # paste APP_KEY into .env
php bin/console migrate
php -S 127.0.0.1:8000 -t public public/index.php        # http://127.0.0.1:8000 → /setup on first run

# Tests  (the test DB must be reachable — `docker start rb-mariadb` if using the dev container)
# IMPORTANT: the full suite takes longer than Composer's 300-second script timeout.
# Always disable that timeout when invoking `composer test`, or the run is killed
# near the end. Use one of these forms every time:
#   PowerShell:  $env:COMPOSER_PROCESS_TIMEOUT='0'; composer test
#   bash:        COMPOSER_PROCESS_TIMEOUT=0 composer test
# Direct `vendor/bin/phpunit` invocations do not go through Composer's timeout.
composer test                                            # full suite (alias for phpunit)
vendor/bin/phpunit --testsuite unit                      # or: integration
vendor/bin/phpunit tests/Integration/Core/AppFeatureFlagTest.php          # one file
vendor/bin/phpunit --filter test_tags_flag_gates_public_and_admin_tag_routes   # one method
# Tests run against DB_TEST_DATABASE (default retroboards_test); bootstrap.php reuses the schema via a
# migration fingerprint and only rebuilds when migrations changed. Do NOT set RB_TEST_FRESH=1 for the
# full suite: RecoveryEmailChangeRaceTest spawns a child PHP process that boots tests/bootstrap.php,
# the child inherits the flag and runs migrator->fresh(), and that DROP TABLE blocks forever behind the
# parent test's open transaction — the suite deadlocks, it does not fail.
# For a guaranteed fresh schema point DB_TEST_DATABASE at a new empty database (the missing stamp
# rebuilds it once at suite start, and child processes then reuse it). Keep RB_TEST_FRESH=1 for scoped
# runs that spawn no subprocesses, and for recovering an interrupted run's committed rows.
# Parallel sessions: use a private DB_TEST_DATABASE.
# Release qualification requires the full suite on Linux. Native Windows skips the
# POSIX-only Cloud Run contracts by name; the Linux run must execute every one of
# them and is authoritative for deployment, symlink and O_NOFOLLOW behavior.

# Everything else (migrate:*, repair*, verify:*, every worker:* cron job) is listed with descriptions by
# `php bin/console`. migrate:fresh drops all tables; verify:upgrade is destructive and refuses APP_ENV=production.

# Browser evidence + backup rehearsal (separate throwaway DBs)
cd tests/browser && npm install && npx playwright install --with-deps chromium && npm run evidence
tests/backup/rehearse.sh
```

There is **no PHPUnit CI**. GitHub Actions is **permanently unavailable** by owner decision (2026-10-11); never propose or wait for billing recovery. `.github/workflows/browser-evidence.yml` is a manual-only reference.

**Ordinary release contract (ADR 0051):** preserve unrelated work and review the final diff; run `composer test` once for the final application candidate; run generated-asset/Worker checks when their inputs change; and obtain focused browser evidence for UI changes at the affected viewports and browser modes. An unchanged passing full suite already covers its focused PHP/Forum/CI subsets. Docs-only changes need appropriate document review. Repeat checks only for changed inputs, failures or unresolved concerns. The optional broad Cloud Build browser run is explicit regression coverage, not a merge/publication hold. Prototype builds, upload-container tests and recovery rehearsals apply when their inputs or risks change. There is no application-wide design digest or per-merge baseline commit. Publish once, then verify the exact automatic Worker and Cloud Run deployments, readiness/job parity, health and affected behavior; verify live asset bytes when assets changed. Keep deployment receipts as linked run/release artifacts so recording proof does not itself require another publication. See the Cloud Run runbook §3, §5a.

## Architecture

### The HTTP kernel (`src/Core/App.php`)
`App::handle(Request): Response` is the whole kernel and is **pure** (no superglobals, no `echo`) so the entire stack runs in-process under test. `App`'s constructor takes optional `Database` + `RateLimiter` so tests inject fakes. Per-request pipeline:

```
buildContainer → beginRequestCache → Session::start → presence heartbeat → Flash::load
  → process() [ setup gate → CSRF gate → route dispatch → exception mapping ]
    → first HTML render loads shareViewGlobals (JSON/redirects skip it)
  → preload headers → SecurityHeaders::apply → Session::commit → Flash::commit
  → endRequestCache (finally)
```

- `shareViewGlobals()` runs lazily on the first HTML render, including error pages against an un-migrated/unreachable DB, so every lookup is individually wrapped in `try/catch(Throwable)` with a safe default. **Anything you add to the global shell must tolerate a missing table.** CSRF tokens are generated when a form requests one, so guest pages without forms do not issue an `rb_csrf` cookie.
- Selected repository reads use `Database::remember()` only within the HTTP request. Writes and transaction boundaries invalidate the cache; CLI workers do not memoize. New raw-PDO writes must explicitly invalidate cached reads or run inside `Database::transaction()`.
- `/healthz`, `/robots.txt`, `/sitemap.xml` are dispatched before the setup gate and CSRF check so they answer pre-setup / DB-down.

### Dependency injection (`src/Core/Container.php`) — hand-wired, no autowiring
`App::buildContainer()` binds ~80 services/repositories as **lazy-singleton** closures (`get()` memoizes; one shared `Database`/PDO per request). Controllers receive only the `Container` and pull collaborators via the base `Controller` helpers. **To add a service/repo, hand-write its `$c->bind(...)` in `buildContainer()`.** Some collaborators are passed **only when a feature flag is on** (e.g. `PostingService` gets `AntiAbuseService`/`AttachmentRepository` as `null` when `anti_abuse`/`uploads` are off) — consumers guard with `?->`.

### Routing (`src/Core/Router.php`)
Routes registered in `App::buildRouter()`. `{id}` compiles to `\d+`, any other `{name}` to `[^/]+`. **First registered match wins**, so register specific patterns before generic ones (`/t/{id}-{slug}` before `/t/{id}`). Path-but-method miss → 405; no match → 404.

### Write path: Controller → Service → Repository → Database
- **Controllers** are thin: marshal the `Request`, inject *server-trusted* fields (`$request->ip()`, idempotency key), call **one** service method, translate exceptions to responses.
- **Services own all business rules**: `WriteGate`/`BoardPolicy` checks, Markdown→`body_html`, anti-abuse, anonymity gating, idempotency. **Every multi-table mutation runs inside `$db->transaction(fn)`** so denormalized counters can't drift.
- **Repositories** are thin single-table SQL wrappers (constructor is always `(private Database $db)`), built only from prepared statements, returning **associative arrays, not objects**. `src/Domain/User.php` is the *only* domain object (via `UserRepository::findEntity()`).
- **Denormalized counters** (`boards.*_count`, `threads.reply_count`, `users.post_count`, `users.reputation`) are maintained transactionally; `RepairService` recomputes them from scratch. **Every counter you increment must have a matching recompute in `RepairService` with identical WHERE clauses** (`is_deleted=0 AND is_pending=0`, board scoping). Pending/held content (`is_pending=1`) **defers** all counters + notifications until a moderator approves it.
- **Reputation is double-booked**: append-only `reputation_events` ledger is the source of truth; `users.reputation` is a reconciled cache. **Submission idempotency**: the composer sends `idempotency_key`; a unique insert in the same transaction makes a double-submit throw `DuplicateSubmissionException`, roll back, and replay the original result.

### Exceptions — what the kernel does and does NOT catch
- Kernel catches **`HttpException`** (a non-null `redirectTo` → redirect; else error page at its status) and any other **`Throwable`** → 500.
- **`ValidationException` and `DuplicateSubmissionException` extend `RuntimeException`, not `HttpException` — the kernel does not handle them.** A controller **must catch `ValidationException` itself** and re-render the form `422` carrying `->errors` + `->old`. This is the **anti-draft-loss pattern**: on a failed write, re-render the originating page with the user's typed text preserved (`reply_old`/`edit_old`/`edit_error`) rather than redirecting and dropping it.
- `Controller::requireUser()` throws a *redirecting* `HttpException(302, …, '/login?next=…')` for guests; `requireAdmin()` throws `ForbiddenException` (403).

### Security & authorization (`src/Security/`)
Authorization is **three orthogonal axes**:
1. **Global role** — `users.role` ∈ `user|moderator|admin`, read via `User::isAdmin()/isModerator()` (cumulative: admin ⊇ moderator ⊇ user). Reputation/badges grant **no** power.
2. **Account state** — `WriteGate::assertCanWrite()` throws for banned/suspended on **every** write path. **"State beats role"**: a suspended admin can read but not write. `suspended_until` auto-expires.
3. **Per-board authority** — *not* in `users.role`; comes from `board_moderators`/`board_members` tables fed into the **pure** `BoardPolicy` (`canRead/isListed/canPost` over visibility `public|hidden|private` + `post_min_role`). `BoardPolicy` never queries the DB — resolve membership in the caller and pass `$isMember`. Moderation actions gate on `canModerate(user, boardId)` (admin-any OR assigned board mod), not a bare `isModerator()`.

Invariants to preserve:
- **CSRF** is enforced on every POST (field `_token`); the token is a stable HMAC of the session/guest `csrf_secret` (round-trips GET→POST), verified with `hash_equals`. The **only** exemption is the OAuth callback (`^/auth/[^/]+/callback$`), protected by a signed `state` cookie instead. Never add another exemption; never let a GET mutate state.
- **Sessions** are DB-backed: the cookie holds an opaque random token; the DB stores only its `sha256`. `login()` rotates id + `csrf_secret`. Call `revokeOtherSessionsFor()` after any credential change.
- **Rate limiting** (`RateLimitService`) keys per-account (`u{id}`) or per-IP, with named policies in `config/config.php` (`login`, `register`, `post`, `dm`, `upload`, …). It **fails open**; an unknown policy name silently no-ops. Pass user identifiers via `enforceSubject` (it hashes them — never put raw PII in a key). Trust `X-Forwarded-For` only through `ClientIdentifier` (inert unless `TRUSTED_PROXIES` is set).
- **Strict CSP** (`SecurityHeaders`, applied to every response): `script-src 'self'; style-src 'self'`, **no `'unsafe-inline'`**. No inline `<script>`/`<style>` anywhere — PE JS stays in the external files or pages silently break.
- `AntiAbuseService` is a separate content-scoring layer (not the auth gate): moderators are exempt, it defaults to `observe` mode (clamped per operator mode, capped at `hold` — never auto-blocks by default), and every decision writes a `moderation_log` audit row.

### Feature flags & replaceable seams (`src/Core/FeatureFlags.php`)
Every post-MVP subsystem is gated by a flag. `DEFAULTS` map + a `features` JSON override in `settings`. Each flag's current default is in `DEFAULTS`; its rollout history is in its runbook/ADR (`docs/runbooks/`, `docs/adr/`), rollback mechanics in `docs/runbooks/operations.md` §2. `link_previews` being **available** does not mean fetching: it stays inert until an operator opts a board in via `boards.link_previews_enabled` AND allowlists a host. `enabled('typo')` returns `false` (fails dark). Flags gate **availability only** — staged-rollout posture (anti-abuse mode) lives in config, not flags. New subsystems ship behind a flag defaulting dark, route-gated, with a regression test asserting they're dark (`tests/Integration/Core/AppFeatureFlagTest.php`).

**Replaceable-interface seams** (DECISIONS §2) — swap by rebinding the interface in `App.php`, never touch callers: `Mailer` (`SendmailMailer`/`ArrayMailer`), `SearchService` (`MysqlSearchService` — impls **must** apply the read gate), `FeedService`, `SpamScorer` (`NullSpamScorer` abstains). Email **fails closed**: no `From` configured ⇒ email skipped, in-app notifications still deliver.

### Database & migrations
File-based runner (`src/Core/Migrator.php`): a migration is `database/migrations/NNNN_name.php` that **`return`s an anonymous class with `up(\PDO)`/`down(\PDO)`**. Migrations are **additive-only / forward-only**; `migrate:rollback` cascades through *all* migrations and is greenfield-only. **Before writing one, read `database/CLAUDE.md`** — next-number rule, `<<<'SQL'` nowdoc DDL, information_schema-guarded Vitess-safe `ALTER`s, seed pattern, and the `SCHEMA.md` upkeep rule.

PDO is configured `ERRMODE_EXCEPTION`, `FETCH_ASSOC`, and **emulated prepares by default** to avoid a separate prepare round trip. `DB_EMULATE_PREPARES=false` restores native prepares. Keep queries compatible with either mode: **never bind `LIMIT`/`OFFSET`** (cast to int + concatenate after clamping) and **never reuse a named placeholder twice** (give it two names). Multi-statement execution is disabled. Use UTC everywhere (`UTC_TIMESTAMP()` / `gmdate()`); IPs are stored packed via `inet_pton` into `VARBINARY(16)`.

### Views & progressive enhancement (`src/Core/View.php`, `templates/`, `public/assets/`)
Plain-PHP templates rendered with `$this` bound to the `View`; globals + per-render data are `extract()`ed. **Single-level layout**: a leaf template calls `$this->layout('layout')` + `$this->section(...)`; `templates/layout.php` is the one shell (three-pane `variant=app` vs centered `variant=plain` for auth/setup/errors). The member chrome — `partials/topbar.php` and `partials/sidebar.php` — keeps the established `.forum-bar*`, `.board-rail*` and `.presence-*` class vocabulary. Active CSS loads in this order: `forum-base.css` (compatibility components in `forum.components`), `app.css` (feature/layout rules in `application`), then `forum-theme.css` (unlayered active tokens and presentation), followed by editor, package and branding overrides. Edit `resources/forum/` and run `composer build:forum`; generated CSS is not hand-edited. Icons are Fluent System Icons drawn by `partials/icon` from the generated `src/Support/IconSet.php`: edit `resources/icons/` and run `composer build:icons`, then `composer build:icon-catalogue`, which rewrites the icon catalogue in `docs/design-system/` and is also rerun when a file starts or stops drawing an icon (ADR 0060); the partial takes `filled` for a selected state, and the member's Appearance icon size (`data-icon-size`, token `--icon-size`) picks 16px or 20px artwork. Imladris is retired (ADRs 0056, 0057): its build, runtime CSS, web fonts and marks are gone; do not reintroduce them. In the retained layers, metadata uses `--font-meta`, code and identifiers `--font-mono`, small sizes are written `max(var(--text-floor), …)`, and the Forum layer resets capitals and tracking, so labels are written in sentence case at the source (`label_text()` for stored values); `ForumRuntimeAssetTest` and `tests/browser/forum-refinement.spec.ts` pin that contract. Escape output with `$this->e()` / the `$e` closure; the **only** sanctioned raw echo is pre-sanitized HTML (`$p['body_html']`, sanitized at write time by `App\Support\Markdown`). Emit CSRF with `$this->csrfField()`. Global template helpers (`mask_author`, `human_datetime`, `monogram_*`, `label_text`) are autoloaded functions in `src/Support/helpers.php`.

JS (`app.js`, `composer.js`, `tour.js`) is **strictly progressive enhancement** — every flow must work as server-rendered HTML+forms first; JS only decorates via specific JSON endpoints (`/composer/preview`, `/notifications/bell`, `/presence`, `/upload`, `/onboarding/*`) and hooks via `data-*` attributes. Live composer preview re-uses the **exact same server render pipeline** (no client Markdown engine). Theming is flash-free (server stamps `data-theme/density/...` on `<html>`); operator branding is a separate generated `/brand.css` overriding `--accent` tokens. Anonymous authorship is masked at **render** time, never stored masked. Short-polling only (DECISIONS) — no WebSockets.

**CSS/visual changes are regression-sensitive** (ADRs 0033, 0036, 0037): state the intended rules in your response before editing styles, keep new styling token-first, and pin UI-visible changes with browser evidence per PRODUCT_DESIGN §13.

The Forum builder owns all three runtime stylesheets. Edit the ordered files in `resources/forum/application/` for feature layout and the unlayered `resources/forum/discovery.css` for subject presentation. The layout at 860px and narrower is one file, `resources/forum/phone.css`, the last and unlayered source of `forum-theme.css` (ADR 0077): change a phone's layout there rather than with media queries elsewhere, keep every style that sets a field's text size at `var(--text-field)` or `max(…, var(--text-field-min))`, name what a selector ends in when it asks `:has()` on its way there (`.a:has(.b) > *` makes every typed letter restyle the page), and print a second copy of an element (`.phone-only` beside `.wide-only`) only where one can't serve both. Run `composer build:forum` before `npm run build`.

### Testing (`tests/`, `tests/Support/TestCase.php`)
Integration tests extend `Tests\Support\TestCase`, which drives the real kernel in-process via `App::handle()` as a cookie-jar HTTP client (`get`/`post`/`postFile`/`actingAs`), with seeding helpers (`makeUser`/`makeAdmin`/`makeBoard`/`makeThread`) and CSRF handled automatically. **Per-test isolation is one DB transaction rolled back in tearDown — there are no savepoints, so code that "rolls back" inside its own transaction does NOT undo rows in tests; assert observable HTTP behavior, not row counts.** Unit tests extend PHPUnit's `TestCase` directly. PHPUnit is **strict** (`failOnWarning`, `failOnRisky`, `beStrictAboutOutputDuringTests`): every test needs ≥1 assertion, no stray `echo`/`var_dump`, no PHP warnings — any of these turns a green run red. Repositories are `final`; exercise the real test DB rather than mocking. **Before writing or debugging a test, read `tests/CLAUDE.md`.**
