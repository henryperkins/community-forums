# Recorded live release `2cdc48d7dc9cdcec`

**Date:** 2026-12-10 (UTC) · **Base:** `bad83609` (`main` and `origin/main`, clean worktree) ·
**Node:** 24.15.0

`forum.candidary.online` serves asset release `2cdc48d7dc9cdcec`, built by
`14910505` (responsive discussion composer) and published with `bad83609`. It
was the committed build candidate but was not pinned in `config/assets.json`
`deployedReleases` (`2df53fb1a8c81d16`, `852f2ea177adf252`, `525328f6189a0f31`).
The builder drops an unpinned candidate as soon as a build produces a different
version. Release A's first local build did exactly that: it removed
`app-2ae5e0e4fd6f3001.js` and `forum-theme-style-DsUGd_dG.css`, which every live
page references.

## Live check (`live-check.json`, 21:13:22Z)

GET-only, with
[`asset-retention-check-2026-11-08/live-check.py`](../asset-retention-check-2026-11-08/live-check.py)
against the manifest at `bad83609`:

- `/` returned 200. Its HTML and its `Link: rel=preload` header reference only
  `app-2ae5e0e4fd6f3001.js`, `app-style-9cig0Z_C.css`,
  `forum-base-style-DCQOne0Q.css` and `forum-theme-style-DsUGd_dG.css`, all in
  the release.
- All 11 release files and all 11 other retained immutable files returned 200
  with their manifest SHA-256, `X-RetroBoards-Cache: STATIC` and `immutable`
  caching.
- An unlisted path returned 404 `no-store`, and `/healthz/` returned
  `{"status":"ok","database":"ok"}`.

Not established: which Cloud Run revision or commit rendered the HTML.

## Record

In a clean worktree of `main` at `bad83609`:

1. `npm run check:assets` reported the committed outputs current
   (`asset-check-before-record.log`).
2. `npm run assets:record-release -- 2cdc48d7dc9cdcec` recorded the release
   (`asset-record-release-2cdc48d7dc9cdcec.log`).
3. `npm run check:assets` passed again (`asset-check-after-record.log`), and
   `npm run test:assets` passed 35/35 (`test-assets-after-record.log`).

`deployedReleases` is now `2cdc48d7dc9cdcec`, `2df53fb1a8c81d16` and
`852f2ea177adf252`. Recording retires `525328f6189a0f31` and its 4 exclusive
files: `app-d408afe95449b1fd.js`, `app-style-BaT3mEHE.css`,
`composer-b9beb9e6b80a6722.js` and `forum-theme-style-CFhdPa5I.css`. They leave
the Worker allowlist and `public/assets/dist`.

The record is carried into the Release A branch (`release-a/subject-discovery`)
ahead of its first build, so that build keeps the live files. Terminal colour
codes were stripped from the logs.
