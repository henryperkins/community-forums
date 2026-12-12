# Composer default board: tag prefills and private boards

**Date:** 2026-12-12 (UTC) · **Base:** `3f3723c` (main after #116) · [ADR 0070](../../adr/0070-composer-taxonomy-and-tag-governance.md#where-a-new-topic-starts)

## The defects

1. A saved **Default topic board** that takes no tags overrode a tag prefill. A topic started from a tag page or tag filter opened on that board, which said `Tags are unavailable on this board.`, and was published untagged with the placement notice.
2. The automatic choice counted any board with posting floor `user` as open. A private board listed ahead of the first public one became the starting board for its members and for administrators, although the admin card and ADMIN.md promise "the first board every member can post in".

## The fix

`PostController::defaultComposeBoard()`:

- An open board is now public with posting floor `user`. After the open tiers, two new tiers take a private board with posting floor `user`, one that takes tags first, before any board, so a staff-only room still comes last.
- A tag prefill that resolves to at least one tag adds two tiers in front: the Default topic board, then the first open board, each only where the member can use tags (`can_tag`). Otherwise the order above applies, so a prefill never moves a topic to a private or staff-only board.

## Checks

| Check | Result |
|---|---|
| `AppComposeDefaultBoardTest`, five new tests, before the fix | 2 failed as intended: the prefill stayed on the saved board, and the automatic choice took the private room. The 3 guard tests passed. |
| `AppComposeDefaultBoardTest` after the fix | 11 passed |
| The 28 PHP test files that request `/compose` | 396 passed |
| Full PHPUnit suite on Linux, PHP 8.3.6, MariaDB 10.11.14 | 4,004 tests, 1 skipped, no failures (2 min 54 s) |
| `composer-taxonomy-release-b.spec.ts`, Chromium desktop and mobile | 52 passed (1.2 min), Playwright 1.61.1 driving Chrome for Testing 158 |
| The extended default-board browser test with the fix reverted, desktop | Failed as intended: the board stayed `Bench Quiet` |

The browser test saves `Bench Quiet`, which takes no tags, as the default, then opens `/compose?tag=…` as a member. In the browser seed the first open board that takes tags is Announcements, which any member can post in, so the composer starts there with the tag chosen.

| Capture | Files |
|---|---|
| Tag prefill with a saved board that takes no tags | [`default-board-tag-prefill-desktop.png`](chromium/default-board-tag-prefill-desktop.png) · [`default-board-tag-prefill-mobile.png`](chromium/default-board-tag-prefill-mobile.png) |

The run's other captures repeat Release B's and were not kept.
