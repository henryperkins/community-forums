# Runbook - Tags, Expanded Feeds, and Reputation Ledger

Release/operations runbook for three Phase 4 Gate A features that graduated to
default-on availability on 2026-07-01:

- `tags` - public tag directory, tag detail pages, thread tag editing, and the
  admin tag catalogue.
- `expanded_feeds` - board/tag follows, expanded Following composition, and the
  Latest feed tab.
- `reputation_ledger` - idempotent `reputation_events`, week/month/all-time
  leaderboard windows, and board-scoped leaderboard filtering.

All three remain reversible through the `features` setting. The Forum visual
system defines the appearance of tag links, pills and rail dots. [Forum visual system](../../DESIGN.md#primary-and-secondary-tags)

> Golden rule: for a logic defect, disable the smallest affected flag first,
> confirm the rest of the forum still serves, then investigate. These rollbacks
> are non-destructive: tag rows, follow rows, and reputation events are retained.

## What the flags gate

`tags` gates:

- `GET /tags`
- `GET /tags/{slug}`
- Subject links on board rows, intersections and related counts on `GET /discussions`, tag-scoped full-text search, and the Primary and Followed tags in the rail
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
destination. The five-tag limit applies when creating a topic and when editing
a topic's tags. Only the topic's author and the board's assigned moderators and
administrators can edit its tags; a staff edit to someone else's topic is
audited as `update_thread_tags`. See
[ADR 0061](../adr/0061-tag-first-discussions.md) and
[ADR 0070](../adr/0070-composer-taxonomy-and-tag-governance.md).

The **All** and **Unread** lens, the unread row cues and the **New topic** chip
on Discussions and subject pages need `engagement` as well; without it they are
absent and `?unread=1` is ignored. The empty-intersection panel's keyword search
link needs `search`; its per-tag counts and other links do not. See
[ADR 0069](../adr/0069-subject-discovery-release-a.md).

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

## Curate and seed Primary subjects

Each new Cloud Run service revision applies migrations before taking traffic.
Migration `0088_tag_taxonomy` gives existing tags and new Release 3 inserts the
defaults **Secondary**, **Neutral** and **0**. The existing `tags` flag controls
the hierarchy. When it is on, members and guests see the Secondary styling as
soon as Drop 1 serves traffic. The Primary group appears when the first
enabled, public Primary tag exists. [Rollout decision](../adr/0065-tag-taxonomy-and-visual-hierarchy.md) · [Migration rehearsal](../evidence/tag-taxonomy-r4/migration-0088.json)

1. After the revision is verified, use the approved list of production subjects,
   tones and display orders. Open **Admin → Tags** at `/admin/tags` and choose
   **Primary / Order**. Find the existing tag by name or slug. Use **Add tag**
   only for a new subject.
2. Set **Kind** to **Primary**, choose its **Tone**, enter **Display order** and
   save. A subject must be enabled and public to appear in guest navigation.
   Zero is valid. A blank or a number outside 0–2,147,483,647 returns HTTP 422
   and preserves the submitted form. Repeat for each approved subject.
3. Check the order across the admin catalogue and the signed-out rail. Lower
   positions come first, with ties resolved by name and then ID. A public
   Primary with zero visible topics can still appear. Open its link and check
   the topic list as a guest. On a member account that follows the subject, it
   should appear once, under **Primary tags**.

To move a subject, edit its display order. To remove it from Primary
navigation, set **Kind** to **Secondary** and save. It resumes alphabetical
order and retains its tone and position for later promotion. These edits keep
tag IDs, assignments and follows. A merge keeps the destination tag's own
kind, tone and position. [Admin behavior](../adr/0065-tag-taxonomy-and-visual-hierarchy.md) · [Phone and desktop evidence](../evidence/tag-taxonomy-r4/README.md)

To check curation on a phone, open Boards signed out with the side menu closed.
Follow **Browse by subject**, open the first Primary tag, open a topic, then
use the link above its title, which names the tag, to return to its row. In
Discussions, open **Subjects** and check that it lists every Primary subject in
the order of **Primary / Order**. Changing the display order updates both
entries. Demoting the last public Primary removes them. The catalogue itself
still opens from a bookmarked fragment.

## Choose the public home

In **Admin → Settings → General & registration** (`/admin/settings`), set **Guest landing page** under **Public home** and select **Save public home**. Boards is the default. With Discussions selected, open `/` in a signed-out window and check that it lands on `/discussions`. Follow **Boards** to reach `/?pane=boards`. The unfiltered Discussions page also works with the `tags` flag off.

To switch back, choose **Boards** and save. The next signed-out visit to `/` serves the directory. Each save records the operator and both values under `update_setting` with reason `public_home`. The setting uses the existing settings table. [Decision](../adr/0065-tag-taxonomy-and-visual-hierarchy.md) · [Browser evidence](../evidence/public-home/README.md)

## Choose the default topic board

In the same page, set **Board for new topics** under **Default topic board** and select **Save default board**. **Automatic**, the default, starts a new topic on the first board every member can post in that takes tags, so the automatic choice never lands an administrator in a staff-only board. A private board is the automatic choice only when no board is open to every member. A topic started from a tag page or tag filter skips a saved board where the member cannot use tags. The list offers every board that is neither archived nor hidden. A private board applies only to its members; everyone else gets the automatic choice.

To verify, open `/compose` in a fresh window as a member who can post on the chosen board, and check that the board picker starts on it. Then sign in as a member who cannot post there and check that `/compose` starts on the automatic choice. If the saved board takes no tags, open `/compose?tag=` followed by a tag's slug and check that the picker starts on the first open board that takes tags. To switch back, choose **Automatic** and save. A board that is later archived, hidden or deleted falls back the same way, and the card then shows Automatic. A board made staff-only keeps applying to administrators, who can still post there. Each save records the operator and both values under `update_setting` with reason `default_compose_board_id`. [Decision](../adr/0070-composer-taxonomy-and-tag-governance.md)

## Roll back / re-enable

The Release 4 presentation uses the existing schema and home setting. To
roll it back, restore the prior application revision, matching Worker assets
and job images using the ordinary release procedure. [Release verification](../evidence/release-4-discovery/README.md) · [Cloud Run runbook](deployment-cloud-run.md)

For an application rollback to Release 3, switch traffic to its known-good
revision, pin all four cron jobs to that image and leave migration 0088 in
place. Release 3 can read and create tags with the extra columns present.
The database keeps any existing curation, and
tags created during rollback receive the defaults. When Drop 1 returns, check
**Primary / Order** and the guest rail again. [Cloud Run recovery](deployment-cloud-run.md#10-recovery-after-container-retirement) · [Old-writer and replay results](../evidence/tag-taxonomy-r4/migration-0088.json)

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
- Tag-edit authority: on a topic by another member, a member who can post sees
  no **Edit tags** in **Topic tools** and `POST /t/{id}/tags` returns `403`; the
  board's moderator sees it, and their save writes one `update_thread_tags` row
  to the moderation log. A topic the actor cannot read returns `404`, and more
  than five eligible tags return `422` with all visible choices still checked,
  including with `app.js` blocked. Hidden and disabled associations are retained
  on ordinary saves; the audit compares the actual links
  (`AppThreadTagGovernanceTest`).

For a release candidate, run `composer test` and the focused browser checks
for the affected surfaces. The Drop 1 evidence includes the two-engine tag
taxonomy command, viewports and results. [Release contract](../adr/0051-simpler-release-contract.md) · [Taxonomy checks](../evidence/tag-taxonomy-r4/README.md)

Run `php bin/console repair:reputation-ledger` or `php bin/console repair` after
manual reputation-event manipulation or if `users.reputation` and
`reputation_events` drift.
