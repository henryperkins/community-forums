# Recorded live release `2cdc48d7dc9cdcec`

**Date:** 2026-12-10 (UTC) · **Base:** `bad8360` (`main`, clean worktree) ·
**Node:** 22.23.5

`forum.candidary.online` serves asset release `2cdc48d7dc9cdcec`, built by
`1491050` (*Refine responsive discussion composer*) and current on `main`. It
was the committed build candidate but was not pinned in `config/assets.json`
`deployedReleases` (`2df53fb1a8c81d16`, `852f2ea177adf252`,
`525328f6189a0f31`). The builder drops an unpinned candidate as soon as a
build produces a different version. Merging `main` into
`claude/magical-meitner-o1k5yx` (PR #111) rebuilds the assets, so without this
record the Worker would stop serving `app-2ae5e0e4fd6f3001.js` and
`forum-theme-style-DsUGd_dG.css`, which every live page references, and
`composer-346a0ac9649c36a2.js`, which live topic pages load.

## Live check (`live-check.json`, 17:38:51Z)

GET-only, with
[`asset-retention-check-2026-11-08/live-check.py`](../asset-retention-check-2026-11-08/live-check.py)
against the manifest at `bad8360`:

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

In a clean worktree of `main` at `bad8360`:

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
the Worker allowlist and `public/assets/dist`. The candidate, its URLs and
every remaining digest are unchanged.

The proxy warning in the `test:assets` log comes from this machine's outbound
proxy settings; terminal colour codes were stripped from the logs.
