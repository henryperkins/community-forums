# Recorded live release `0237ae448f49b359`

**Date:** 2026-12-11 (UTC) · **Base:** `5d9264c` (`main` and `origin/main`, clean worktree) ·
**Node:** 22.23.5

`forum.candidary.online` serves asset release `0237ae448f49b359`, built by
Release A (*subject discovery and catch-up parity*) and published with
`5d9264c`. It was the committed build candidate but was not pinned in
`config/assets.json` `deployedReleases` (`2cdc48d7dc9cdcec`, `2df53fb1a8c81d16`,
`852f2ea177adf252`). The builder drops an unpinned candidate as soon as a build
produces a different version. Merging `main` into
`claude/magical-meitner-o1k5yx` (PR #111) rebuilds the assets, and a trial
build of that merge did exactly that: it removed `app-style-kenXVjHx.css` and
`forum-theme-style-C0ZCx8fS.css`, which every live page references.

## Live check (`live-check.json`, 00:00:47Z)

GET-only, with
[`asset-retention-check-2026-11-08/live-check.py`](../asset-retention-check-2026-11-08/live-check.py)
against the manifest at `5d9264c` (`live-check.log`):

- `/` returned 200. Its HTML and its `Link: rel=preload` header reference only
  `app-4c31bc3ca9ed0673.js`, `app-style-kenXVjHx.css`,
  `forum-base-style-DCQOne0Q.css` and `forum-theme-style-C0ZCx8fS.css`, all in
  the release.
- All 11 release files and all 10 other retained immutable files returned 200
  with their manifest SHA-256, `X-RetroBoards-Cache: STATIC` and `immutable`
  caching.
- An unlisted path returned 404 `no-store`, and `/healthz/` returned
  `{"status":"ok","database":"ok"}`.

At 23:57:20Z the home page still referenced `2cdc48d7dc9cdcec`'s files. A
GET of `/` once a minute first found `app-4c31bc3ca9ed0673.js` at 00:00:18Z.

Not established: which Cloud Run revision or commit rendered the HTML.

## Record

In a clean worktree of `main` at `5d9264c`:

1. `npm run check:assets` reported the committed outputs current
   (`asset-check-before-record.log`).
2. `npm run assets:record-release -- 0237ae448f49b359` recorded the release
   (`asset-record-release-0237ae448f49b359.log`).
3. `npm run check:assets` passed again (`asset-check-after-record.log`), and
   `npm run test:assets` passed 35/35 (`test-assets-after-record.log`).

`deployedReleases` is now `0237ae448f49b359`, `2cdc48d7dc9cdcec` and
`2df53fb1a8c81d16`. Recording retires `852f2ea177adf252` and its 2 exclusive
files: `app-style-_t4QcrUO.css` and `composer-cd6268a44e6bf3eb.js`. They leave
the Worker allowlist and `public/assets/dist`.

The record is merged into the PR #111 branch ahead of its rebuild, so that
build keeps the live files. Terminal colour codes were stripped from the logs.
