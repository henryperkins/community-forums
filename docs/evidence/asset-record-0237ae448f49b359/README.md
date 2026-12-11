# Recorded live release `0237ae448f49b359`

**Date:** 2026-12-11 (UTC) · **Base:** `5d9264c7` (Release A merge, `main` and
`origin/main`) · **Node:** 24.15.0

`forum.candidary.online` serves asset release `0237ae448f49b359`, built by the
Release A branch and published with `5d9264c7` (pushed 2026-12-10T23:54:43Z).
It was the committed build candidate but was not pinned in
`config/assets.json` `deployedReleases` (`2cdc48d7dc9cdcec`,
`2df53fb1a8c81d16`, `852f2ea177adf252`). The builder drops an unpinned
candidate as soon as a build produces a different version, so it is recorded
here, ahead of Release B's first build.

## Deployment observed

- The Worker deployment list shows version `d4bbb445-a924-45ea-afc5-e47d0c63b2da`
  at 2026-12-10T23:55:49Z, 100% of traffic.
- From 23:59:55Z the home page referenced `app-4c31bc3ca9ed0673.js`, and that
  file returned 200.

Not established: which Cloud Run revision rendered the HTML, and whether the
cron jobs run the same image. `gcloud` needed a new interactive sign-in.

## Live check (`live-check.json`, 2026-12-11T00:14:09Z)

GET-only, with
[`asset-retention-check-2026-11-08/live-check.py`](../asset-retention-check-2026-11-08/live-check.py)
against the manifest at `5d9264c7`:

- `/` returned 200. Its HTML and its `Link: rel=preload` header reference only
  `app-4c31bc3ca9ed0673.js`, `app-style-kenXVjHx.css`,
  `forum-base-style-DCQOne0Q.css` and `forum-theme-style-C0ZCx8fS.css`, all in
  the release.
- All 11 release files and all 10 other retained immutable files returned 200
  with their manifest SHA-256.
- An unlisted path returned 404, and `/healthz` returned
  `{"status":"ok","database":"ok"}`.

## Record

From the committed sources at `5d9264c7` (Release B's working edits to
`public/assets/app.js` set aside for the record):

1. `npm run check:assets` reported the committed outputs current
   (`asset-check-before-record.log`).
2. `npm run assets:record-release -- 0237ae448f49b359` recorded the release
   (`asset-record-release-0237ae448f49b359.log`).
3. `npm run check:assets` passed again (`asset-check-after-record.log`), and
   `npm run test:assets` passed 35/35 (`test-assets-after-record.log`).

`deployedReleases` is now `0237ae448f49b359`, `2cdc48d7dc9cdcec` and
`2df53fb1a8c81d16`. Recording retires `852f2ea177adf252` and its 2 exclusive
files, `app-style-_t4QcrUO.css` and `composer-cd6268a44e6bf3eb.js`, which leave
the Worker allowlist and `public/assets/dist`. Terminal colour codes were
stripped from the logs.
