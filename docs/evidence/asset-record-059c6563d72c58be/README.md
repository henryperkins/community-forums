# Recorded live release `059c6563d72c58be`

**Date:** 2026-12-07 (UTC) · **Base:** `29031ee1` (`claude/pensive-galileo-0ap3vk`,
otherwise clean worktree) · **Node:** 22.23.5

`forum.candidary.online` serves asset release `059c6563d72c58be`, built by
`498d2489` and published as tag-first Discussions Release 1
([evidence](../tag-first/README.md)). It was the committed build candidate but was
not pinned in `config/assets.json` `deployedReleases` (`82d6280ead066125`,
`67c5e0bc2eb4b9c8`, `857e839d00bf1bf2`). The builder drops an unpinned candidate
as soon as a build produces a different version, so the phone emoji sheet fix,
the next asset-changing change, would have removed the stylesheets and scripts
every live page references.

## Live check (`live-check.json`, 07:50:42Z)

GET-only, with
[`asset-retention-check-2026-11-08/live-check.py`](../asset-retention-check-2026-11-08/live-check.py)
against the manifest at `29031ee1`:

- `/` returned 200. Its HTML and its `Link: rel=preload` header reference only
  `app-a2d3e92b2f2c4575.js`, `app-style-7Zlzpt0V.css`,
  `forum-base-style-DsKiFxjv.css` and `forum-theme-style-CXD6x8Nx.css`, all in
  the release.
- All 11 release files and all 12 other retained immutable files returned 200
  with their manifest SHA-256.
- An unlisted path returned 404 `no-store`, and `/healthz/` returned
  `{"status":"ok","database":"ok"}`.

Not established: which Cloud Run revision rendered the HTML.

## Record

1. `npm run check:assets` reported the committed outputs current
   (`asset-check-before-record.log`).
2. `npm run assets:record-release -- 059c6563d72c58be` recorded the release
   (`asset-record-release-059c6563d72c58be.log`).
3. `npm run check:assets` passed again (`asset-check-after-record.log`).

`deployedReleases` is now `059c6563d72c58be`, `82d6280ead066125` and
`67c5e0bc2eb4b9c8`. Recording retires `857e839d00bf1bf2` and its 7 exclusive
files: `app-9b906acd1f6f64c8.js`, `app-style-B5K1UCji.css`,
`forum-base-style-BwRGUC0Y.css`, `forum-theme-style-1LYCuXs-.css`,
`milkdown-adapter-DXUybFX0.js`, `wysiwyg-composer-BRAFF38E.css` and
`wysiwyg-composer-XlKwRXnh.js`. They leave the Worker allowlist and
`public/assets/dist`. No allowlist entry is added, and the current version and
URLs are unchanged.
