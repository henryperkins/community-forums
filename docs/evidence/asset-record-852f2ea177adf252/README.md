# Recorded live release `852f2ea177adf252`

**Date:** 2026-12-10 (UTC) · **Base:** `64a61c0` (`main`, clean worktree) ·
**Node:** 22.23.5

`forum.candidary.online` serves asset release `852f2ea177adf252`, built by
`462f1d9` and published with the merge of PR #108. It was the committed build
candidate but was not pinned in `config/assets.json` `deployedReleases`
(`525328f6189a0f31`, `0784fa9db1a28514`, `5255ca66063732f2`). The builder drops
an unpinned candidate as soon as a build produces a different version. The
phone reply menu change (PR #109, release `2df53fb1a8c81d16`) had done exactly
that, so its Worker would have stopped serving `app-style-_t4QcrUO.css`, which
every live page references, and `composer-cd6268a44e6bf3eb.js`, which live
topic pages load.

## Live check (`live-check.json`, 03:01:34Z)

GET-only, with
[`asset-retention-check-2026-11-08/live-check.py`](../asset-retention-check-2026-11-08/live-check.py)
against the manifest at `64a61c0`:

- `/` returned 200. Its HTML and its `Link: rel=preload` header reference only
  `app-0377fdddd9b241b2.js`, `app-style-_t4QcrUO.css`,
  `forum-base-style-DCQOne0Q.css` and `forum-theme-style-3beO3jj6.css`, all in
  the release.
- All 11 release files and all 13 other retained immutable files returned 200
  with their manifest SHA-256, `X-RetroBoards-Cache: STATIC` and `immutable`
  caching.
- An unlisted path returned 404 `no-store`, and `/healthz/` returned
  `{"status":"ok","database":"ok"}`.

Not established: which Cloud Run revision or commit rendered the HTML.

## Record

In a clean worktree of `main` at `64a61c0`:

1. `npm run check:assets` reported the committed outputs current
   (`asset-check-before-record.log`).
2. `npm run assets:record-release -- 852f2ea177adf252` recorded the release
   (`asset-record-release-852f2ea177adf252.log`).
3. `npm run check:assets` passed again (`asset-check-after-record.log`), and
   `npm run test:assets` passed 35/35 (`test-assets-after-record.log`).

`deployedReleases` is now `852f2ea177adf252`, `525328f6189a0f31` and
`0784fa9db1a28514`. Recording retires `5255ca66063732f2` and its 3 exclusive
files: `app-200d85d90353e4a4.js`, `app-style-C1qz9gHi.css` and
`composer-8496f56c174e0a14.js`. They leave the Worker allowlist and
`public/assets/dist`.

## Carried into the PR #109 branch

The recorded manifest and its delivery files replaced the branch's, and
`npm run build` rebuilt the branch's candidate on top of them
(`branch-build.log`):

- The candidate is unchanged: version `2df53fb1a8c81d16` with the same URLs,
  so the phone reply menu tests and captures still describe the files that
  ship.
- `releases` is now `2df53fb1a8c81d16` plus the three pins. Compared with the
  branch before the record, the Worker allowlist gains `app-style-_t4QcrUO.css`
  and `composer-cd6268a44e6bf3eb.js` and loses the three retired files. No
  digest changed.
- `npm run check:assets` reported the outputs current
  (`branch-check-assets.log`), `npm run test:assets` passed 35/35
  (`branch-test-assets.log`), and `tests/Unit/Core/AssetManifestTest.php` with
  `tests/Integration/Core/AppTest.php` passed 15/15
  (`phpunit-manifest-tests.log`).

The proxy warning in the `test:assets` logs comes from this machine's outbound
proxy settings; terminal colour codes were stripped from those two logs.
