# Recorded live release `2df53fb1a8c81d16`

**Date:** 2026-12-10 (UTC) · **Base:** `a1eee44` (`main`, clean worktree) ·
**Node:** 22.23.5

`forum.candidary.online` serves asset release `2df53fb1a8c81d16`, built by
`4e285b0` (the phone reply menu change, PR #109) and current on `main`. It was
the committed build candidate but was not pinned in `config/assets.json`
`deployedReleases` (`852f2ea177adf252`, `525328f6189a0f31`,
`0784fa9db1a28514`). The builder drops an unpinned candidate as soon as a build
produces a different version, so the next asset change would have stopped the
Worker serving `app-style-9cig0Z_C.css`, which every live page references, and
`composer-06cb7a1c4048db62.js`, which live topic pages load.

## Live check (`live-check.json`, 09:13:09Z)

GET-only, with
[`asset-retention-check-2026-11-08/live-check.py`](../asset-retention-check-2026-11-08/live-check.py)
against the manifest at `a1eee44`:

- `/` returned 200. Its HTML and its `Link: rel=preload` header reference only
  `app-0377fdddd9b241b2.js`, `app-style-9cig0Z_C.css`,
  `forum-base-style-DCQOne0Q.css` and `forum-theme-style-3beO3jj6.css`, all in
  the release.
- All 11 release files and all 12 other retained immutable files returned 200
  with their manifest SHA-256, `X-RetroBoards-Cache: STATIC` and `immutable`
  caching.
- An unlisted path returned 404 `no-store`, and `/healthz/` returned
  `{"status":"ok","database":"ok"}`.

Not established: which Cloud Run revision or commit rendered the HTML.

## Record

In a clean worktree of `main` at `a1eee44`:

1. `npm run check:assets` reported the committed outputs current
   (`asset-check-before-record.log`).
2. `npm run assets:record-release -- 2df53fb1a8c81d16` recorded the release
   (`asset-record-release-2df53fb1a8c81d16.log`).
3. `npm run check:assets` passed again (`asset-check-after-record.log`), and
   `npm run test:assets` passed 35/35 (`test-assets-after-record.log`).

`deployedReleases` is now `2df53fb1a8c81d16`, `852f2ea177adf252` and
`525328f6189a0f31`. Recording retires `0784fa9db1a28514` and its 6 exclusive
files: `app-065aa38d8020b59c.js`, `app-style-BtnrHEwI.css`,
`composer-27a28bc111120098.js`, `forum-theme-style-53yTasPk.css`,
`milkdown-adapter-gHKkEJEI.js` and `wysiwyg-composer-D07Zadpx.js`. They leave
the Worker allowlist and `public/assets/dist`. The candidate, its URLs and
every remaining digest are unchanged.

The proxy warning in the `test:assets` log comes from this machine's outbound
proxy settings; terminal colour codes were stripped from the logs.
