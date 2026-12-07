# Runbook - Tags, Expanded Feeds, and Reputation Ledger

Release/operations runbook for three Phase 4 Gate A features that graduated to
default-on availability on 2026-07-01:

- `tags` - public tag directory, tag detail pages, thread tag editing, and the
  admin tag catalogue.
- `expanded_feeds` - board/tag follows, expanded Following composition, and the
  Latest feed tab.
- `reputation_ledger` - idempotent `reputation_events`, week/month/all-time
  leaderboard windows, and board-scoped leaderboard filtering.

All three remain reversible through the `features` setting. Current Imladris
surface ownership is mapped in `docs/design-system/imladris/github.md`; the
runtime/design ownership contract is `docs/design-system/imladris/PRODUCTION.md`.

> Golden rule: for a logic defect, disable the smallest affected flag first,
> confirm the rest of the forum still serves, then investigate. These rollbacks
> are non-destructive: tag rows, follow rows, and reputation events are retained.

## What the flags gate

`tags` gates:

- `GET /tags`
- `GET /tags/{slug}`
- Subject links on board rows, intersections and related counts on `GET /discussions`, tag-scoped full-text search, and the Followed tags rail
- Optional tags when creating a topic and named tag reasons in For You
- `POST /tags/{slug}/follow` (also requires `expanded_feeds`)
- `POST /t/{id}/tags`
- `GET|POST /admin/tags`
- `POST /admin/tags/{id}`
- `POST /admin/tags/{id}/merge`
- `POST /admin/tags/{id}/aliases` and `POST /admin/tags/{id}/aliases/remove`

When disabled, the routes return `404`, thread tag controls disappear, and the
admin catalogue is unreachable. Existing `tags`, `thread_tags`, `tag_aliases`,
and tag-follow rows remain stored.

Discussions stays available without tags. The directory, tag search matches,
and filtered topic lists count approved, undeleted topics on tag-enabled boards
listed for the current viewer. An unfiltered list also includes topics on boards
with tagging switched off. Former public slugs redirect to their enabled public
destination. The five-tag limit applies when creating a topic. See
[ADR 0061](../adr/0061-tag-first-discussions.md).

A single subject uses `?tag=slug`. Two to five use `?tags=first,second` in sorted canonical order. A related count includes every matching topic across all pages under the current sort filter. Tag-scoped search applies the same board and subject checks to topic titles and replies. In the admin tag catalogue, expand **Aliases** on the destination row to add or remove a spelling. Each merge writes a `tag.merge` moderation event with both tags and the number of assignments moved. [ADR 0062](../adr/0062-multi-tag-discovery.md)

`expanded_feeds` gates:

- board follow writes (`POST /b/{id}/follow`)
- tag follow writes (`POST /tags/{slug}/follow`, with `tags` also on)
- Following feed expansion to people, boards, and tags
- the Latest feed view (`GET /feed?view=latest`)

When disabled, the base `/feed` page remains available under the broader
`community` flag, but it falls back to people-only Following semantics and hides
the Latest tab.

`reputation_ledger` gates:

- ledger-backed leaderboard windows (`week`, `month`)
- board-scoped leaderboard filtering (`?board_id=...`)
- the leaderboard window tabs

When disabled, `/leaderboard` remains available under `community`, but it uses
the legacy all-time `users.reputation` ranking and ignores `window`/`board_id`.
The ledger rows remain available for repair/re-enable.

## Roll back / re-enable

The flags live in the `features` setting (JSON `flag => bool`). Always merge
with the existing object; do not clobber unrelated flags.

Disable `tags`:

```bash
php -r 'require "vendor/autoload.php"; use App\Core\{Config,Database,Env};
Env::load(".env"); $c=Config::fromFile("config/config.php");
$r=new App\Repository\SettingRepository(new Database($c->get("db")));
$f=$r->get("features",[]); $f["tags"]=false; $r->set("features",$f);'
```

Disable `expanded_feeds`:

```bash
php -r 'require "vendor/autoload.php"; use App\Core\{Config,Database,Env};
Env::load(".env"); $c=Config::fromFile("config/config.php");
$r=new App\Repository\SettingRepository(new Database($c->get("db")));
$f=$r->get("features",[]); $f["expanded_feeds"]=false; $r->set("features",$f);'
```

Disable `reputation_ledger`:

```bash
php -r 'require "vendor/autoload.php"; use App\Core\{Config,Database,Env};
Env::load(".env"); $c=Config::fromFile("config/config.php");
$r=new App\Repository\SettingRepository(new Database($c->get("db")));
$f=$r->get("features",[]); $f["reputation_ledger"]=false; $r->set("features",$f);'
```

Re-enable by setting the affected key back to `true` or by removing the key from
the `features` JSON object; the defaults are now `true`.

## Verification

Focused regression commands:

```bash
./vendor/bin/phpunit tests/Integration/Core/AppFeatureFlagTest.php
./vendor/bin/phpunit tests/Integration/Core/AppPhase4GateATest.php
./vendor/bin/phpunit tests/Integration/Core/AppFollowFeedTest.php
./vendor/bin/phpunit tests/Integration/Core/AppLeaderboardTest.php
```

Expected behavior checks:

- `tags` on: `/tags` and `/admin/tags` return `200`; `tags` off: those routes
  and tag writes return `404`.
- `expanded_feeds` on: `/feed?view=latest` renders Latest and board/tag follow
  writes redirect; off: Latest is hidden and board/tag follow writes return
  `404`.
- `reputation_ledger` on: `/leaderboard?window=week` renders Week/Month/All time
  tabs; off: the route still returns `200` but the window tabs are absent.

Full release checks:

```bash
composer test
cd tests/browser && npm run evidence
cd tests/browser && npm run a11y
```

Run `php bin/console repair:reputation-ledger` or `php bin/console repair` after
manual reputation-event manipulation or if `users.reputation` and
`reputation_events` drift.
