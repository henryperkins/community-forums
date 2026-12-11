# Subject discovery parity and composer taxonomy (Releases A & B)

Proposed scope for RetroBoards, December 10, 2026. Baseline `main` @ `6c805768` (migrations `0001`–`0089`, incorporating ADRs 0061–0068 and PRs #104–#109). Revised after review the same day. Local `main` @ `bad83609` adds the composer writing views (`14910505`) and PR #110's design guide refresh; the [Release A plan](../plans/2026-12-10-subject-discovery-release-a.md) cites that commit. Part II was revised again after a Release B scoping review: it now records three settled decisions, the corrections a check against the code required, and Release B's dependency on Release A.

This specification turns Releases A and B of the December 2026 forum tag review into an implementable, two-release engineering contract. The review is local working material at `output/forum-tag-design-review-2026-12-08/design-review.md`, and `.gitignore` excludes `output/`, so it is not in the repository. It adopts a **Subject-Forward Hybrid ("Spaces + Subjects")** information architecture executed through **Targeted Refinements** on top of the active Forum visual system (ADRs 0056, 0057, 0060, 0065, 0066):

- **Tags** organize cross-board topical discovery (`Primary` subjects + `Secondary` facets).
- **Boards** remain coarse-grained spaces owning all ten database and security contracts (`visibility`, `board_members`, `board_moderators`, `post_min_role`, `allow_anonymous`, `require_approval`, `is_archived`, `tags_enabled`, `link_previews_enabled`, and board `subscriptions` in `src/Security/BoardPolicy.php` and `src/Security/BoardAuthority.php`).
- **Schema impact:** **Zero database migrations** across both releases. Release A introduces no new settings; Release B adds one optional setting key (`default_compose_board_id`) inside the existing `settings` store.
- **Release split:** Ship **Release A (Discovery & Catch-Up Parity)** and **Release B (Composer Taxonomy & Tag Governance)** as separate, additive, independently qualified releases under [ADR 0051](../../adr/0051-simpler-release-contract.md) so header/discovery changes are never entangled with composer draft-recovery, fingerprint, or capability-gate changes.

Authoritative precedence remains `DECISIONS.md` → `PRODUCT_DESIGN.md` (including §13 evidence policy) → `SCHEMA.md` → `USER.md` / `ADMIN.md` / `COMMUNITY.md` / `COMPOSER.md`, with root `DESIGN.md` governing Forum visual tokens and presentation.

---

## Part I · Release A — Discovery & Catch-Up Parity

*Scope: zero migrations, zero new settings, zero changes to `PostingService` or `AuthorityGate`.*

### A1. Top-bar route ownership, rail links & single mobile create control

| Surface                                    | Release A contract                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Files                                                                                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Global top bar (`.forum-bar-surfaces`)     | Add **Discussions** (`/discussions`, `data-primary-route="discussions"`) ahead of **Boards** (`/?pane=boards`, `data-primary-route="boards"`). Make active route ownership mutually exclusive when `$hasBoardRail` is true:<br>• `$isDiscussions`: `$path === '/discussions' \|\| $path === '/tags' \|\| str_starts_with($path, '/tags/') \|\| ($path === '/' && ($home_pane ?? null) === 'tags')`.<br>• `$isBoards`: `($path === '/' && !in_array($home_pane ?? null, ['notices', 'tags'], true)) \|\| str_starts_with($path, '/c/') \|\| (int) ($active_thread_board_id ?? 0) > 0`.<br>Boards must no longer announce `aria-current="page"` on `/discussions`, `/tags`, `/tags/{slug}`, or `/?pane=tags`.                                                                                                                                                                                                                                                                                                                                             | `templates/partials/topbar.php`                                                                                                                 |
| Responsive header budgets                  | Preserve complete, readable route labels without overlap or broken `--topbar-h` sticky offsets:<br>• **Signed-in phone (`≤860px`):** `Discussions · Boards · Inbox [99+] · Messages [99+]` keeps complete labels at or above `--text-floor`, never abbreviated. At `390px` with default text, the routes stay on one secondary row if they fit at the floor; the Release A plan's measurement decides. At `390px` with Large text (`112.5%`), and at `320px` with either text size, they need more than the row's width: about `350px` at the floor against `296px` at `320px`. There they wrap to another line without clipping or covering main content, with JS on and off. Without JS, `--topbar-h` may over-estimate the bar's height but never under-estimate it.<br>• **Guest phone (`≤860px`):** Adding `Discussions` gives guests two surface links (`Discussions · Boards`), activating `:has(.forum-bar-surface + .forum-bar-surface)` (`116px` two-row phone bar) so signed-out visitors can switch directly between `Discussions` and `Boards` with the drawer closed and JS off. Verify Boards' **Browse by subject** link and Discussions' first topic title stay clear of the sticky bar.<br>• **Desktop (`1024px`, `1280px`, `1440px`):** All four surface pills, search entry, create menu, pane toggles, bell, and account menu fit on one row with zero horizontal overflow or label truncation. | `resources/forum/application/shell-and-features.css`, `resources/forum/theme.css`                                                               |
| ADR 0066 branding-palette regression       | Because A1 modifies `.forum-bar-surfaces`, close ADR 0066's open active-header comparison fix in `tests/browser/branding-palettes.spec.ts` (compare the preview's filled selected state against a public filled-selected control and verify the active `.forum-bar-surface.is-active` accent ink and underline separately across light/dark/package/extreme/cleared palettes on Chromium and WebKit).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `tests/browser/branding-palettes.spec.ts`                                                                                                       |
| Rail **Followed tags**                     | Change `Followed tags` rail entries from `/discussions?tag={slug}` to `/tags/{slug}` (matching **Primary tags** on line 80) so members always reach the canonical subject heading, description, and **Unfollow tag** control. Retain the existing rule that exactly one rail link carries `aria-current="page"` (with a followed Primary tag rendered once under **Primary tags**).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `templates/partials/sidebar.php`                                                                                                                |
| Signed-in mobile create control (ADR 0063) | Keep `.forum-subheader`'s `.create-menu` (`+` trigger carrying `$compose_href` and **New message** when DMs are enabled) as the **sole** signed-in create trigger at `≤860px`. Hide the redundant in-body `.discussion-create` (`New topic`) button for **signed-in** viewers at `≤860px`. Collapse any wrapper it would leave empty, so no blank margin or border remains. That means the `.discussion-heading` on `templates/discussions.php`, and the `.board-header` on `templates/tags/show.php` when it shows neither the tag description nor the follow help. Keep `.discussion-create` visible on desktop (`>860px`) for members and at all widths for guests (who do not receive `.create-menu`). The hiding rule belongs in the unlayered `resources/forum/discovery.css`, which already sets `display` on `.discussion-heading` and `.discussion-create`. In the `application` layer it would lose whatever its specificity.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `templates/discussions.php`, `templates/tags/show.php`, `templates/partials/discussion_create.php`, `resources/forum/discovery.css` |

---

### A2. Unread-aware `/discussions` and `/tags/{slug}`

#### Data & query contract

1. **Feature & viewer gate:** Unread indicators, the `All | Unread` filter, `Unread →` jump links, and `New topic` badges activate **only** when `$user !== null && $flags->enabled('engagement')`. For guests or when `engagement` is disabled, `?unread=1` is ignored (treated as `All`, omitted from canonical/pagination URLs) and no `thread_user` join runs.
2. **One shared unread predicate:** Extract `ThreadUserRepository::unreadStatePredicateSql(string $cutoverPlaceholder = '?'): string` (used by `unreadStateSql()`, `unreadCountForBoard()`, `unreadFlags()`, and `ThreadRepository::discussions()`). Just like `BoardController::show()` and `unreadCountForBoard()`, cross-board `/discussions` and `/tags/{slug}` use the per-thread unread predicate directly (not excluding muted boards or snoozed threads) so `.unread-dot` markers in `All` view and row membership in `Unread` (`?unread=1`) agree 1:1.
3. **Cutover & `New topic` rule:** Load `$cutover = $settings->getString('engagement_cutover_at', ThreadUserRepository::NO_CUTOVER)` once in `DiscussionController::listing()`. Inside `ThreadRepository::discussions()`, when `$user !== null && $engagementOn`:
   - `LEFT JOIN thread_user tu ON tu.thread_id = t.id AND tu.user_id = ?`
   - `LEFT JOIN posts read_post ON read_post.id = tu.last_read_post_id AND read_post.thread_id = t.id AND read_post.is_deleted = 0 AND read_post.is_pending = 0`
   - Compute two booleans on each returned row:
     - `is_unread`: `unreadStatePredicateSql('?')` (`0` or `1`).
     - `is_unopened_new`: `(tu.thread_id IS NULL AND t.created_at > ?)` (`0` or `1`, displayed **only** when `is_unread` is also `1`).
   - **Invariant (mark-unread / star / snooze safety):** `is_unopened_new` **must** test `tu.thread_id IS NULL`, **never** `tu.last_read_post_id IS NULL`. `ThreadUserRepository::markUnread()`, `setStar()`, and `setSnooze()` all create/update a `thread_user` row with `last_read_post_id = NULL` on previously existing threads; testing `tu.thread_id IS NULL AND t.created_at > $cutover` guarantees manually marked-unread threads and pre-cutover threads with new replies never display a false `New topic` pill.
   - When `unread=1` is requested (`$onlyUnread === true`), append `AND (` . `unreadStatePredicateSql('?')` . `)` to the shared `$where` used by `COUNT(*)`, the paged row query, and `related_tags` so totals, pagination, and related-tag counts stay consistent with the filtered unread set.
   - Keep query count bounded (no per-row subqueries, no unread-reply counts, no participant aggregates, and no per-viewer unread counts on globally request-memoized `TagRepository::primaryRail()`).
4. **Starter attribution & board visibility:** In `ThreadRepository::discussions()`, join `users u ON u.id = t.user_id` and `LEFT JOIN posts op ON op.thread_id = t.id AND op.is_op = 1`, exactly as `ThreadRepository::listBoardRows()` does, with **no** deleted or pending filter. A filtered join returns `op_is_anonymous = 0` for a soft-deleted anonymous opening post, and the row would unmask the starter. Select `b.visibility AS board_visibility`, `u.username AS author_username`, `u.display_name AS author_display_name`, `u.role AS author_role`, `u.avatar_path AS author_avatar_path`, and `COALESCE(op.is_anonymous, 0) AS op_is_anonymous`.
5. **URL & canonicalization contract:**
   - Support `?unread=1` on both `/discussions` (with 0–5 tags) and `/tags/{slug}`, alongside existing `sort` and `page`.
   - Any non-`'1'` value for `unread` (e.g. `unread=0`, `unread=foo`) is omitted from `$query` and canonical links.
   - Canonical tag-slug/alias 301 redirects (`DiscussionController.php:56-60`) preserve `unread=1` when valid for the current viewer (`Cache-Control: no-store`).
   - Include `unread=1` in `$origin` so **Back to Discussions** / **Back to tag**, pagination, sort switcher links, and active-tag removal chips preserve the `Unread` lens until the user explicitly switches back to `All`.
   - On `/discussions` at `≤860px`, hide the 3-item `Browse by subject` mobile shortcuts when `unread=1` is active (matching the existing rule for non-default sort, active tags, or page > 1 so results take the space).

#### Row presentation, filters & accessibility

| Element | Specification |
| --- | --- |
| **View filter (`All \| Unread`)** | Rendered inside `.discussion-controls` (before Sort) only for signed-in members with `engagement` enabled. Two native `<a>` links inside a segmented control (`role="group" aria-label="Read filter"` or compact links with `aria-current="page"` on the active state), `≥44px` tall on touch, preserving active tag(s) and `sort` while resetting `page` to 1. Works with JS off. |
| **Filter by tag / Add a tag `<select>`** | Order `$filter_tags` Primary-first (`TagRepository::allEnabledOrdered()` using `TagTaxonomy::subjectOrderSql`) with `<optgroup label="Primary tags">` and `<optgroup label="More tags">` when both kinds are present. |
| **Unread gutter & weight** | When signed in + `engagement` enabled, reserve a `20px` left gutter on `.discussion-row` (`has-unread-gutter`) so read and unread titles align vertically; omit the gutter for guests / `engagement` off. Unread rows receive `.is-unread`, a filled `8px` `--accent` `.unread-dot` (`aria-hidden="true"` when paired with explicit text cues), and `font-weight: var(--weight-bold)` (`700`) + `var(--text-strong)` on `.discussion-title`. Read and guest titles use `font-weight: var(--weight-semibold)` (`600`). |
| **Unread jump & `New topic` cues** | On unread rows (`is_unread = 1`), the `.discussion-title` href carries `unread=1` alongside `return` (matching `board` rows at `thread_row.php:137`), AND render an explicit `Unread` jump link (`Unread →`, `href="/t/{id}-{slug}?unread=1&return=..."`, `aria-label="Jump to first unread in {title}"`) in the Replies meta area (`≥44px` tap height on mobile). When `is_unopened_new = 1`, render a quiet `<span class="chip chip-new">New topic</span>` beside status chips. Note: `PostRepository::firstUnreadLocationForUser()` lands on `#first-unread` when a prior read cursor exists and cleanly renders page 1 (starting from the OP) when `tu.thread_id IS NULL` or `tu.last_read_post_id IS NULL`. |
| **Starter attribution & anonymity** | Render `by <?= $e($a['label']) ?>` in `.discussion-meta` using `mask_author()` (already computed at `thread_row.php:33`) as plain text (not an extra tab stop per row). Anonymous OPs always render `by Anonymous`. |
| **Board room badge** | Keep `.discussion-board` ahead of tags when `$show_board` is true (`ThreadRepository.php:64`). When `($t['board_visibility'] ?? 'public') === 'private'`, prepend the Fluent `lock` icon (`partials/icon`, `name => 'lock'`) and `<span class="sr-only">Private board </span>`. |
| **Tag pills & overflow** | Retain the ADR 0065/0066 contract: up to 2 links ordered Primary-first + `+N` overflow (`Primary` = rounded-square `.primary-tag-dot` + tinted bordered `.subject-pill`; `Secondary` = quiet tag icon + underlined link). Keep `.discussion-title` as a normal link (never a stretched `::after` overlay) so adjacent `44px` board, tag, and `Unread →` targets never collide on `320px` viewports. |
| **Replies & `sort=newest` timestamp** | Pass `'sort' => $sort` to `thread_row`. When `$sort === 'newest'`, render `$t['created_at']` with `Opened` prefix (`<span class="sr-only">Opened </span>` + visible `opened <relative>` or column header `Opened` at `≥768px`) instead of `$activityAt`. Otherwise render `$activityAt` (`last_post_at ?: created_at`) with `Last activity`. When `$replyCount === 0`, show `0 replies` (or quiet `unanswered` cue) with `font-variant-numeric: tabular-nums`. |
| **Density & keyboard stepping** | Respect existing `[data-density="compact"] .discussion-row` (`padding-block: var(--space-2)`) and surface the quiet density link on desktop `/discussions` and `/tags/{slug}`. It reads `Comfortable rows` or `Compact rows`, followed by a `Change` link to `/settings/appearance`, matching `templates/home.php:164`. In `public/assets/app.js`, add `j`/`k` stepping across `.discussion-list .discussion-title` links when focus is inside `.discussion-list`. Use the Inbox key handler's guards: ignore Ctrl, Meta and Alt, and never intercept inside inputs, textareas, selects, `[contenteditable]` or `details[open], [role="dialog"], dialog[open]`. |
| **Non-color & forced-colors** | Every state (`Unread`, `New topic`, `Solved`, `Needs answer`, `Decision`, `Locked`, `Pinned`, `Primary` vs `Secondary`) pairs color with a word, shape, or icon. Under `@media (forced-colors: active)`, `.unread-dot` uses `background: Highlight; border: 1px solid Highlight`, `.chip-new` uses `1px solid ButtonText`, and `.discussion-title` focus rings retain `3px solid Highlight`. |

---

### A3. Complete `$readingOrigin` (`return` + `from_board`/`board_page`) propagation

Currently, `ThreadController::discussionReturn()` only reads `GET` query parameters (`ThreadController.php:46`), and `?unread=1` redirects, reply POSTs, inline edit POSTs, delete POSTs, and tag update POSTs all drop `return`.

1. **Shared base-controller helpers (`src/Controller/Controller.php`):**
   - Promote `discussionReturn(Request $request): string` to `Controller`, reading from `$source = $request->isPost() ? $request->post(...) : $request->query(...)` (matching `Controller::boardOrigin()` at line 175). Validate with `self::localPath()` and restrict the path portion (before `?`/`#`) strictly to `/discussions` or `~^/tags/[a-z0-9-]+$~D` (preventing open redirects or arbitrary return injection).
   - Add `protected function readingOrigin(Request $request, int $boardId): array`: returns `$this->boardOrigin($request, $boardId) + (($ret = $this->discussionReturn($request)) !== '' ? ['return' => $ret] : [])`.
2. **Propagation across every thread entry and write path:**

| Action / Surface | Required behavior | Files |
| --- | --- | --- |
| `?unread=1` redirect | Build redirect query with `['page' => $firstUnread['page']] + $readingOrigin` and fragment `#first-unread` (preserving `return`, `from_board`, `board_page`). | `src/Controller/ThreadController.php` |
| Slug canonicalization 301 | Continue preserving both `boardOrigin` and `discussionReturn` via `$readingOrigin`. | `src/Controller/ThreadController.php` |
| Reply form (`POST /t/{id}/reply`) | Pass `'reading_origin' => $readingOrigin` into `partials/composer`; include `$reading_origin` in `hidden_fields`. Both 303 redirects (live post and approval-held pending reply) and 422 re-renders preserve `$readingOrigin`. | `templates/thread.php`, `templates/partials/composer.php`, `src/Controller/PostController.php` |
| Inline edit (`POST /posts/{id}/edit`) | Pass `'reading_origin' => $readingOrigin` into `partials/post_toolbar` and merge into `editShellHtml`'s `hidden_fields` (alongside `edit_base`). Preserve `$readingOrigin` on 303 redirect (including idempotent replay) and on 409 conflict / 422 validation re-renders via `ThreadController::renderThread()`. | `templates/thread.php`, `templates/partials/post_toolbar.php`, `src/Controller/PostController.php` |
| Member delete & moderator remove (`POST /posts/{id}/delete`) | Emit `$reading_origin` hidden inputs inside both the member `post-delete-actions` form (`post_toolbar.php:87`) and the moderator remove form (`post_toolbar.php:276`). Preserve `$readingOrigin` across reply deletion (ordinary member gap anchor, staff stub redirect via `redirectToStaffPost`, repeat-delete notice, and unconfirmed-delete validation redirect). When deleting/removing the opening post (`topic_retracted` or `is_op === 1`), redirect to `discussionReturn` when present, otherwise `/c/{board_slug}`. | `templates/partials/post_toolbar.php`, `src/Controller/PostController.php` |
| Tag update (`POST /t/{id}/tags`) | Emit `$reading_origin` (and `page`) hidden inputs in `templates/partials/thread_tools.php:126` and preserve `$readingOrigin` (+ `page` when > 1) on redirect (and on 422 re-render in Release B). | `templates/partials/thread_tools.php`, `src/Controller/TagController.php` |

---

### A4. Actionable empty-intersection & empty-unread recovery

Replace the dead-end `<p class="empty">` on `/discussions` and `/tags/{slug}` (`templates/partials/discussion_list.php:61-66`). The two cases below are independent. An empty `Unread` view of two or more tags shows both. The plain `<p class="empty">` remains only when neither applies (`!$onlyUnread && count($active_tags) < 2`).

1. **Empty `Unread` view (`$onlyUnread === true && $threads === []`):**
   - Show a clear status message (e.g., *"You’re caught up — no unread topics match this view."*) and a prominent native link **Show all topics** pointing to the exact same tag(s) and `sort` with `unread` cleared.
2. **Empty multi-tag intersection (`count($active_tags) >= 2 && $threads === []`):**
   - Run **one** batched viewer-scoped query in `ThreadRepository::tagCountsForViewer(int $viewerId, bool $isAdmin, array $tagIds, string $sort, bool $workflow, ?string $unreadCutover)` returning `array<int,int>` (`tag_id => visible_topic_count`) for the active tag IDs (max 5).
   - **Security invariant:** The query **must** reuse `BoardRepository::listedPredicate($viewerId, $isAdmin)` + `b.tags_enabled = 1` + `t.is_deleted = 0 AND t.is_pending = 0` (plus the active `sort` / `unread` predicates when applicable) and **never** cache counts across viewer roles. Private-board threads remain completely invisible to guests and non-members.
   - Render a structured `.discussion-empty-recovery` panel inside `templates/partials/discussion_list.php`:
     - Heading/copy: *"No visible topics use all of these tags yet."*
     - **Relax to one subject:** For each active tag, a native link (`≥44px` tall) to `/tags/{slug}` (carrying active `sort` / `unread` if non-default), showing its Primary tone dot (if Primary), tag name, and exact viewer-scoped count (`N topic` / `N topics`).
     - **Primary recovery actions:** **Clear all filters** (`/discussions`, preserving `sort` only if needed or resetting cleanly to `/discussions`) and, when signed in (or guest CTA), **Start a topic with these tags** (`$compose_href`).
     - **Secondary keyword search fallback (MySQL FULLTEXT safe):** Show it only when `$flags->enabled('search')` is true **and** the combined tag names yield at least one searchable token. A searchable token has at least 3 letters or digits, counted with `mb_strlen`, and is not one of InnoDB's default full-text stopwords. Every table is InnoDB, `innodb_ft_min_token_size` defaults to 3, and `SearchQuery` accepts 3-character searches. Render *"Or search posts mentioning these terms"* linking to `/search?q={tokens}` **without** `tag`/`tags` AND constraints. Omit the link if every tag word is shorter than 3 characters (e.g. `AI`, `UI`) or a stopword, so the user is never sent to a guaranteed-empty FULLTEXT query. Tags such as `PHP`, `CSS` and `API` keep the link.

---

## Part II · Release B — Composer Taxonomy & Tag Governance

*Scope: zero database migrations; one optional audited setting (`default_compose_board_id`) in `settings`; preserves PR #107–#109 draft recovery, 10-second Undo, ADR 0068 `submissionFingerprint`, cross-board draft gate, and `ResolverParityService` zero-mismatch parity.*

**Release B builds on Release A.** It reuses Release A's `TagRepository::allEnabledOrdered()`, `Controller::readingOrigin()` and the Topic Tools origin fields. It also changes files Release A changes: `Controller.php`, `PostController.php`, `TagController.php`, `ThreadController.php`, `templates/thread.php`, `templates/partials/thread_tools.php`, `public/assets/app.js`, `resources/forum/theme.css` and `tests/browser/tag-first.spec.ts`. Branch it from Release A once Release A lands. Line numbers in Part II are those at `bad83609`; they move on that branch, so the plan should cite functions.

### Release B decisions

1. **Topic details follows the composer writing views (`14910505`) whenever JavaScript runs.**
   - Wider than 860px, the section is the right-hand sidebar, and `wireWritingLayout()` keeps it open in both modes, whether or not the board takes tags.
   - At 860px and narrower, it is the `#Board ▾` disclosure in the context line. It starts closed because its body floats over the title and the body field when open. `wireWritingLayout()` opens it on load only for an error, a missing board, or a tag prefill the board can take.
   - B2.2's open and closed rules set the server-rendered state. That is what readers without JavaScript see, and what phones show until the script runs.
2. **The board helper always states both visibility and who can post** (table in B1.3), so a private, staff-only board never reads as open to every member.
3. **The mobile browse sheet is deferred** (B2.5 and Part III). Focusing the inline **Search tags** box lists every tag, and the quick-picks cover Primary tags, so no tag is out of reach without it.

### B1. Smart default compose board, room helper, URL sync & copy cleanup

1. **Optional setting `default_compose_board_id`:**
   - Add `SettingRepository::defaultComposeBoardId(): ?int` returning a positive board ID or `null` when unset/invalid.
   - Add a **Default topic board** card to `/admin/settings` (`templates/admin/settings.php`) with dedicated `POST /admin/settings/default-compose-board` (`AdminSettingsController::updateDefaultComposeBoard()` → `AdminSettingsService::updateDefaultComposeBoard()`), following `updatePublicHome()`: admin gate, CSRF, `WriteGate::assertCanWrite()`, validation, `lockForUpdate()`, 422 recovery preserving submitted input, and `moderation_log` audit entry (`default_compose_board_id` registered in `AuditEntryPresenter::FIELDS`).
   - **Validation** accepts existing, non-archived boards whose visibility is not `hidden`, plus empty or `0` for **Automatic**. `BoardPolicy::isListed()` never lists a hidden board, even for administrators, so `composeBoards()` can never return one, and Tier 1 below could never select it.
   - **Validation order:** check the value's shape first: empty, `0` or a positive integer. Inside the transaction, lock the board with `BoardRepository::findForUpdate()` and reject a missing, archived or hidden board. Only then call `SettingRepository::lockForUpdate()`, `set()` and the audit. `lockForUpdate()` inserts a seed row, and integration tests share one outer transaction with no savepoints, so a seed written before a 422 would outlive the rejection inside that test.
   - **Form:** the **Automatic** option has `value=""`, so the select is not `required`. A 422 repaints only this card: its old input holds just `default_compose_board_id`. If the saved board is later archived, hidden or deleted, the card shows **Automatic** selected, which is what `/compose` then does.
   - The card's help text says that a private default board applies only to its members, and that everyone else falls back automatically to Tier 2.
   - **Wiring:** inject `BoardRepository` into `AdminSettingsService` and its binding (`src/Core/App.php:2489-2497`). Add the parameter before the optional `?BrandingRevisionService $branding = null`, because PHP deprecates a required parameter after an optional one. The fourth card changes the three-card counts in `tests/Integration/Core/AppAdminDashboardRemediationTest.php:220-223` and `tests/browser/admin-remediation.spec.ts:417,423-424`.
2. **Smart default resolution in `PostController::resolveComposeBoard()`:**
   - Preserve exact explicit `?board=<slug>` / `board_id` behavior (including numeric-slug protection and `resolveFixedComposeBoard()` for `origin=board`).
   - When no explicit board was requested (or the requested slug was not postable in general mode), select the first matching board from `$boards` (already ordered by `category_id, position, id`) in this precedence order:
     1. Configured `default_compose_board_id`, if present in `$boards` and `!empty($board['can_post'])`.
     2. First board with `!empty($board['can_post'])` AND `(string) ($board['post_min_role'] ?? 'user') === 'user'` AND `!empty($board['tags_enabled'])`.
     3. First board with `!empty($board['can_post'])` AND `(string) ($board['post_min_role'] ?? 'user') === 'user'`.
     4. First board with `!empty($board['can_post'])` (installs with only staff-only boards).
   - **Result:** Clicking `+ New → New topic` from `/inbox` or `/discussions` never silently drops admins into `#Announcements` (`post_min_role='admin'`) when `#General Discussion` (`post_min_role='user'`, `tags_enabled=1`) exists. If an operator archives, deletes, or restricts the configured default board later, `/compose` degrades gracefully to tier 2 without erroring.
3. **1-line board access helper (`templates/compose.php` + `public/assets/app.js`):**
   - Render a quiet hint giving the board's visibility and who can post, as `{visibility} · {who can post}`. One helper builds it from `visibility` and `post_min_role`, the facts `BoardPolicy::canPost()` uses:

     | `post_min_role` | `public` | `private` | `hidden` |
     | --- | --- | --- | --- |
     | `user` | Public · Any signed-in member can post | Private · Space members can post | Hidden · Members with the link can post |
     | `moderator` | Public · Moderators and administrators can post | Private · Moderators and administrators can post | Hidden · Moderators and administrators can post |
     | `admin` | Public · Only administrators can post | Private · Only administrators can post | Hidden · Only administrators can post |

   - **Markup:** in general mode, put the hint after the board's `</label>` as `<p class="field-hint compose-board-helper" id="compose-board-helper" data-compose-board-helper>`, and point the select's `aria-describedby` at it, together with the error's ID when an error shows. Inside the `<label>` it would become part of the select's accessible name. In fixed-board mode, put it under the board name in `.compose-details-body`.
   - **Style:** `components.css` styles only `.field > .field-hint` and `.dm-form > .field-hint`, so add a `.compose-board-helper` rule beside `.compose-board-field` in `application/shell-and-features.css`.
   - Hide the hint while the **Choose a board** placeholder (`value=""`, shown when a draft's board is missing) is selected.
   - **Options:** add `data-board-helper` to each `<option>` so `syncCompose` in `public/assets/app.js` updates the hint when the board changes. Keep the existing attribute order (`data-board-slug`, then `data-board-anonymous`, then `selected`), which `AppMemberShellTest` and `AppComposeMemberSurfaceTest` match with regular expressions.
4. **URL prefill sync parity (`syncCompose` in `public/assets/app.js`):**
   - When the board changes, `syncCompose` rewrites the URL to `/compose?board=…&return=…` and drops `tag` and `tags`, so a reload loses the prefill. Keep them, read from a `data-compose-tag-query` attribute that the server stamps from `compose_tag_query`. That query is canonical and alias-resolved, so the URL matches what the server resolved.
   - The no-JavaScript switch (`POST /compose/switch-board`) needs no change. `Controller::composerTags()` skips the URL prefill on POST, so `compose_tag_query` is always empty there, and the query loop in `PostController::switchComposeBoard()` never adds anything. A checked tag counts as typed input, though, so the switch re-renders the form with the tags still checked instead of redirecting.
5. **Retire Imladris copy leak (`PostController::composeBoards()`, line 574 at `bad83609`):**
   - The string is the `post_block_reason` for `post_min_role = 'admin'` boards, shown as the `title` of their disabled board options. Replace `'Only wardens may open a topic here'` with `'Only administrators can open a topic here.'` (ADR 0056/0057 sentence-case compliance), and update the assertion at `tests/Integration/Core/AppComposeMemberSurfaceTest.php:61`.
   - Also reword the code comment in `templates/thread.php` that mentions "a warden", so `src/` and `templates/` contain no `warden` at all.

---

### B2. Primary-first composer tag picker wired cleanly into PR #107–#109

#### Server data & HTML floor (`TagRepository`, `Controller::composerTags()`, `templates/compose.php`, `templates/partials/composer_tags.php`)

1. **Primary-first ordering & alias metadata:**
   - In `Controller::composerTags()`, list options with `TagRepository::allEnabledOrdered()`, which Release A adds: enabled public tags ordered by `TagTaxonomy::subjectOrderSql('t')` (Primary by `position, name, id`, then Secondary alphabetically by `name, id`).
   - In `Controller::composerTags()`, batch-load aliases for all enabled tags in one query via `TagRepository::aliasesForTags(array_column($options, 'id'))` and attach each tag's alias slug list to its option row.
   - `BoardController::show()` calls `composerTags()` only for its `query`, which `templates/board.php` adds to the board's **New topic** link. Give it a query-only path, so signed-in board pages don't start loading every tag and its aliases.
2. **Fixed-board (`origin=board`) tag visibility without breaking the cross-board draft gate:**
   - In `templates/compose.php`:
     - When `$composeFixedBoard` is true and `empty($composeSelectedBoard['can_tag'])` (tags disabled or unauthorized on that board), keep `<details class="compose-details-section">` **closed** by default showing `Topic details · #<Board>` with `'Tags are unavailable on this board.'` inside.
     - When `$composeFixedBoard` is true and `!empty($composeSelectedBoard['can_tag'])` and `$composer_tags['options'] !== []`, open `<details class="compose-details-section">` by default (`$composeDetailsOpen = true`) so board-origin authors immediately see Primary quick-pick subjects without discovering a collapsed disclosure.
     - Keep all tag controls inside `<fieldset class="compose-draft-gate">` so PR #107's cross-board draft gate (`disabled` + `form.inert = true`) continues to block every tag button, combobox, and checkbox cleanly when an off-board draft is active.
     - Gate the `selected` and `query` clauses of `$composeDetailsOpen` (`templates/compose.php:39`) on `!empty($composeSelectedBoard['can_tag'])`. Today a `?tag=` prefill opens the section on a fixed board that cannot take tags.
   - **With JavaScript, the writing views win (decision 1).** The rules above set only the server-rendered state. `wireWritingLayout()` (`public/assets/composer.js`, line 4985) keeps the section open wider than 860px and closed at 860px and narrower, and `tests/browser/composer-phase3-journeys.spec.ts:50-61` pins both on a fixed board. Two fixes go with it:
     - `wireWritingLayout()` opens the phone disclosure for `[aria-invalid="true"]`, but a tag error has none: `field_error()` renders a `.field-error` paragraph, and the checkboxes carry no `aria-invalid`. Open it for `.field-error` too. Today a 422 for too many tags leaves its message inside the closed disclosure.
     - Wider than 860px, `writing.css` hides the summary's chevron and destination whether or not scripts run, so a closed section shows a bare **Topic details** label. Readers without JavaScript see that on a fixed board that can't take tags, and anyone sees it after clicking the summary. Show the chevron and destination while the section is closed (`:not([open])`), in `writing.css` beside the rule that hides them.
   - `tests/browser/tag-first.spec.ts:236-241` (at `bad83609`) clicks **Topic details** to open the section. On the desktop project the section is already open, so the click closes it, and the test has probably failed there since `14910505`. Use `openTopicDetails()` from `composer-discussion-helpers.ts`, which clicks only when the section is closed.
3. **No-JS HTML floor (`templates/partials/composer_tags.php`):**
   - Keep `[data-tag-checkboxes]` containing `<input type="checkbox" name="tag_ids[]" value="{id}">` as the **sole** DOM source of truth for native form submission, PR #107–#108 local/server draft persistence (`draftFieldNames`), 10-second Discard/Undo (`applyDraftSnapshot`), and ADR 0068's PHP/JS `submissionFingerprint`.
   - Keep every `tag_ids[]` checkbox inside that one wrapper, including the ones in the **More tags** disclosure. Draft restore looks for them inside it, and `enhanceComposerTags()` hides it as one unit.
   - Keep each choice's `<label><strong>{Name}</strong>…</label>`: the server-draft conflict note and the enhanced picker read the tag name from the `strong`.
   - Keep `data-composer-tags data-compose-prefilled-tag` adjacent on the fieldset, because `AppTopicComposerTagsTest` matches that literal string.
   - Stamp `data-tag-kind`, `data-tag-tone`, `data-tag-slug`, `data-tag-name`, and `data-tag-aliases` (space-delimited lowercase alias slugs) on each `<label class="composer-tag-choice">`.
   - Partition checkboxes for no-JS usability:
     - When Primary tags exist: render **Primary tags** visibly first (each with `.primary-tag-dot`), and wrap **Secondary tags** inside `<details class="composer-tags-secondary">` (`<summary>More tags (N)</summary>`), **closed by default** unless at least one Secondary tag is checked or an error occurred on `tag_ids`. This eliminates the `~1,760px` vertical wall of checkboxes on phones without JavaScript.
     - When zero Primary tags exist (all-Secondary install): render the checkbox list directly without an empty Primary group.
   - **Browser tests:** `tag-first.spec.ts`'s no-JavaScript six-tag test checks five Secondary tags by role. If the browser database holds any enabled Primary tag, those boxes sit inside the closed **More tags** disclosure and can't be checked. Which tags are Primary depends on what ran before: `tag-taxonomy.spec.ts` makes `accessibility` and `keyboards` Primary while it runs, then restores them. Make the test open **More tags** when it is present.

#### Progressive enhancement (`enhanceComposerTags()` in `public/assets/composer.js`)

1. **Single-source-of-truth synchronization:**
   - Every UI interaction (quick-pick chip toggle, combobox option selection or chip removal) mutates the corresponding native checkbox inside `[data-tag-checkboxes]` and dispatches `new Event('change', { bubbles: true })`.
   - Re-render all enhanced controls on `native` `change`, `board` `change`/`input`, and `form` `rb:draft-fields-restored` so server/local draft restore, 10-second Undo, and board switching stay exact.
   - The enhanced search input keeps having no `name`, so it never submits. Register new listeners with `listenWithCleanup(form, …)`, as the rest of `composer.js` does.
2. **Primary quick-pick chips:**
   - When enabled Primary tags exist, render a compact row of one-tap toggle buttons (`.composer-tag-quickpicks`, up to 8 Primary tags) showing `.primary-tag-dot` + tag name with `aria-pressed="true|false"` and `data-tag-kind="primary" data-tag-tone="..."`.
   - Allows most mobile topics to be tagged in one tap without opening the virtual keyboard.
3. **Selected chips (`.composer-tag-chips`) & live `N of 5` limit:**
   - Render all checked tags as removable `<button type="button" class="chip" aria-label="Remove {Name}">` elements (Primary-toned with `.primary-tag-dot` for Primaries, plain chip for Secondaries; `≥44px` hit height on touch).
   - Add a polite status line (`.composer-tag-limit`, `role="status" aria-live="polite"`):
     - `0` selected: `Optional · choose up to 5 tags.`
     - `1`–`4` selected: `{N} of 5 tags selected.`
     - `5` selected: `5 of 5 tags selected — remove a tag to choose another.` Disable **unchecked** quick-pick buttons and unchecked options in the combobox (keeping checked items enabled and removable). Disable only these enhanced controls, never the native checkboxes in `[data-tag-checkboxes]`. `selectedTags()` (`composer.js:1216`) skips `:disabled` boxes, and `boardChanged()` owns their `disabled` state for boards that cannot take tags.
     - **`> 5` selected (server 422 recovery invariant):** Never silently uncheck or hide excess tags on reload! Render **all** `N` checked tags as removable `.composer-tag-chips button` chips (preserving `tests/browser/tag-first.spec.ts:340-367`), disable unchecked options, and announce `{N} of 5 tags selected — remove {N - 5} to create this topic.`
4. **Inline `Search tags` combobox preserved across all viewports:**
   - Keep `<input type="search" role="combobox" aria-label="Search tags" aria-autocomplete="list" aria-controls="..." aria-activedescendant="...">` and its `<div role="listbox">` inline at **every** viewport width (preserving keyboard-only workflows and `tests/browser/tag-first.spec.ts:370-393`).
   - Match queries (case-insensitive substring) against tag `name`, `slug`, `description`, and `data-tag-aliases`. Order matches Primary-first, displaying `.primary-tag-dot` on Primary options and `(matches “<alias>”)` when matched via an alias.
   - **Touch-scroll safe dismissal:** Replace raw `search.addEventListener('blur', () => open(false))` in `enhanceComposerTags()` (`composer.js:5316` at `bad83609`) with `focusout` checking `relatedTarget` + document `pointerdown` outside the picker container so touch-scrolling the listbox never collapses it prematurely.
   - **Truthful zero-match state:** When `query !== ''` and `matches.length === 0`, keep the picker open with a status message (never claiming a fake "closest match" and never vanishing silently). Render the message in a sibling status element (`role="status"`) and hide the empty `role="listbox"`, because a listbox may own only options (ARIA `aria-required-children`). The message reads: *"No existing tag matches “{query}”. Tags are curated by staff — pick a broad subject above or continue without another tag."* Pressing `Enter` when no selectable option exists remains a no-op (`preventDefault()`).
5. **Mobile browse sheet: deferred (decision 3).**
   - The proposal was a **Browse all tags** button at 680px and narrower, shown when the catalogue has Secondary tags or more than 8 enabled tags. It would open a `<dialog class="composer-tag-dialog">` with Primary subjects, Secondary tags, the live `N of 5` count and a **Done** button, using PR #109's visual-viewport and keyboard conventions.
   - Release B ships without it: focusing the inline **Search tags** box lists every tag, and the quick-picks cover Primary tags. Part III records the follow-up.
6. **Truthful post-publish placement flash (`PostController::submitTopic()`):**
   - When `$return` is a `/discussions` or `/tags/{slug}` URL carrying tag filter(s) and the newly created live thread does **not** satisfy those filter tags (either because the board has `tags_enabled = 0` or because the thread's saved tag IDs do not include every filtered tag), flash an informational notice on the new thread page: *"Topic published in #{BoardName}. It does not match your previous tag filter."*
   - `PostingService::createThread()` returns no tag IDs. Read the saved tags with `TagRepository::forThread()`, or return them from the service. Resolve the filter tags from both the `/tags/{slug}` path and `?tag=`/`?tags=`, using `TagFilter::resolve()`, so aliases and single-tag returns compare by canonical ID.
   - `return` comes from the request, and `TagFilter::resolve()` throws `HttpException(400)` for more than five tags even with `ignoreMissing: true`. Catch it and skip the notice, so a crafted `return` can't turn a published topic into an error page. Read the saved tags inside `withReadableThread()`, so a fresh topic and an idempotent replay get the same notice.

---

### B3. Tag-edit governance (`POST /t/{id}/tags`) & thread-move tag warning

#### Closing `POST /t/{id}/tags` cleanly with `AuthorityGate` (zero shadow/enforce mismatch)

Today, `TagController::updateThread()` (`TagController.php:213-262`) lets any logged-in member with board `canPost` (`Cap::THREAD_TAG`) overwrite tags on **anyone's** thread, checks `board_tags_enabled` before verifying thread read access (403-vs-404 oracle on private boards), allows unlimited tags, and writes no audit row.

1. **Single shared authority method (`TagService::canEditThreadTags(User $actor, array $thread, bool $isMember): bool`):**
   - Used by **both** `ThreadController::renderThread()` (`$canEditTags`) and `TagController::updateThread()` so UI display and write enforcement cannot diverge.
   - The method itself returns `false` when board tagging is disabled, when the board is archived, or when `WriteGate::canWrite($actor)` fails. It checks these before either arm runs.
     - Without the write check, a suspended topic author would get a legacy `true` and a resolver `false`, a parity mismatch, in `renderThread()`.
     - Without the archive check, Arm B (`Cap::THREAD_MANAGE_WORKFLOW`, which is not in `CAN_POST_GATED`) would allow staff on archived boards and render a phantom **Edit tags** form.
     - Arm B goes through `BoardAuthority::canModerate()`, which already includes the write check, never a bare `isAdmin() || isModerator()` closure.
   - **Strict check order on `POST /t/{id}/tags`** (the controller's preflight; `updateThreadTags()` repeats steps 3–7 on locked rows, as B3.2 describes):
     1. `tags` feature flag enabled (`requireTags()` → else `404`).
     2. Authenticated user (`requireUser()`).
     3. **Read gate first:** Load thread via `ThreadReadService::loadForUser($user, $threadId)` (returns `404` for deleted, unreadable private/hidden, or unauthorized pending threads **before** any `403`, closing the existence oracle).
     4. Board tagging enabled: `(int) ($thread['board_tags_enabled'] ?? 1) === 1` (else `403`).
     5. Account write state: `WriteGate::assertCanWrite($user)` (state beats role).
     6. Board archive freeze: `(int) ($thread['board_is_archived'] ?? 0) === 0` (else `403`, no admin/mod carve-out).
     7. **Two-arm authority gate (preserving `CapabilityRules` and `ResolverParityService` zero-mismatch parity):**
        - **Arm A (Topic author / OP):** If `$user->owns((int) $thread['user_id'])`, evaluate `$gate->allows(fn () => $policy->canPost($board, $user, $isMember), $user, Cap::THREAD_TAG, ['board_id' => $boardId], 'TagService::canEditThreadTags')`.
        - **Arm B (Scoped board moderator or admin):** If Arm A did not allow, evaluate `BoardAuthority::canModerate($user, $boardId, Cap::THREAD_MANAGE_WORKFLOW)`, which runs `$gate->allows(fn () => $writeGate->canWrite($user) && ($user->isAdmin() || $boardModerators->isModerator($boardId, $user->id())), $user, Cap::THREAD_MANAGE_WORKFLOW, ['board_id' => $boardId], ...)` without `owner_id`, matching `ThreadWorkflowService::canStaffAssign`. Inject `BoardAuthority` into `TagService` directly. `ModerationService::canModerate()` delegates to it, but would bring a much larger set of dependencies into `TagService`.
        - Allow iff `Arm A || Arm B`; else throw `ForbiddenException('Only the topic author or a moderator can edit tags on this topic.')`.
   - **Why two arms instead of moving `Cap::THREAD_TAG` to `DUAL_PATH`:** `Cap::THREAD_TAG` remains in `CAN_POST_GATED` for topic creation (`PostingService::topicTagIds()`, `PostController::composeBoards()`, `BoardController::show()`) where no `owner_id` exists yet. Routing Arm A through `Cap::THREAD_TAG` (`canPost`) and Arm B through `Cap::THREAD_MANAGE_WORKFLOW` (`canModerate`) keeps **zero** schema/role changes, **zero** `ResolverParityService` mismatches, and aligns legacy + resolver decisions identically across every actor/board combination (including a plain-user board moderator assigned via `board_moderators` on a `post_min_role = 'moderator'` board).
   - **Intended behaviour change:** `AppThreadTagDisplayTest::test_staff_without_posting_rights_get_no_phantom_tag_control` asserts that a plain-user board moderator on a `post_min_role = 'moderator'` board gets `403` and no control. Under Arm B that moderator sees **Edit tags**, can save, and the save is audited, so the test is rewritten and renamed. The comment above `$canEditTags` in `ThreadController::renderThread()` ("posting rights are the single tagging gate — no staff carve-out") is rewritten to describe both arms.
2. **5-tag validation cap, atomic transaction & `moderation_log` (`TagService::updateThreadTags()`):**
   - Everything runs inside one `Database::transaction()`. Locks follow `ModerationService::moveThread()`'s order, thread then board, and take tags before their associations, as `TagRepository::setForThread()` and `TagService::merge()` do. Two concurrent saves with different tag sets, or a save racing a move, an archive or a board settings change, then serialize, and the audit's `before` and `after` stay true.
     1. `ThreadRepository::findForUpdate($threadId)`, else `404`.
     2. `BoardRepository::findForUpdate((int) $thread['board_id'])`, else `404`. A move, an archive and a board settings change all write this row.
     3. `ThreadReadService::assertReadableRows($user, $thread, $board, lockAccess: true)`, so a `404` comes before any `403`.
     4. From the locked board, in order: tagging enabled, `WriteGate::assertCanWrite($user)`, not archived. Each failure is a `403`.
     5. `$isMember = BoardMemberRepository::isMember($boardId, $user->id(), true)`. Call `AuthorityGate::invalidate()`, then `primeBoard($user, $board, $isMember)`, as `PostingService` does for locked writes, so the gate decides from the locked rows. Then `canEditThreadTags()`, else `403`.
     6. Resolve the submitted `tag_ids[]` with `TagRepository::enabledPublicIds($requestedIds, forUpdate: true)`, serializing with tag merges and disablement. If `count($resolvedIds) > 5`, throw `ValidationException(['tag_ids' => "Remove $remove to save tags."], ['tag_ids' => $requestedIds])` (matching `PostingService::topicTagIds()` wording).
     7. Read `$beforeIds` with `SELECT tag_id FROM thread_tags WHERE thread_id = ? ORDER BY tag_id FOR UPDATE`, casting each ID to `int`. With emulated prepares the IDs come back as strings, and a list of strings never equals the `int` list that `enabledPublicIds()` returns.
     8. Save with the existing `TagRepository::setForThread($threadId, $resolvedIds, $user->id())`. Inside an open transaction `Database::transaction()` just runs its callback, so the call joins this one. There is no `setForThreadLocked()`.
     9. When `!$user->owns((int) $thread['user_id'])` and `$beforeIds !== $resolvedIds`, insert a `moderation_log` row:
        - `actor_id => $user->id()`, `action => 'update_thread_tags'`, `target_type => 'thread'`, `target_id => $threadId`, `before => ['tag_ids' => $beforeIds]`, `after => ['tag_ids' => $resolvedIds]`.
   - Register `'update_thread_tags' => 'Updated topic tags'` and `'tag_ids' => 'Tag IDs'` in `src/Support/AuditEntryPresenter.php`.
   - `TagService`'s constructor gains the collaborators these steps use, and its binding in `src/Core/App.php` changes with it.
3. **Anti-draft-loss 422 & Topic Tools tag UI (`TagController::updateThread()`, `templates/partials/thread_tools.php`):**
   - Catch `ValidationException` in `TagController::updateThread()` and re-render `ThreadController::renderThread($request, $thread, ['tags_error' => $e->first(), 'tags_old' => $requestedIds, 'render_page' => max(1, $request->int('page', 1))])->withStatus(422)` (matching `ModerationController::move()`). Load `$thread` with `ThreadReadService::loadForUser()`, as `ModerationController::rerenderThread()` does: it returns the `findWithBoard()` row that `renderThread()` reads.
   - Add `'tags_error' => ''` and `'tags_old' => null` to `renderThread()`'s view data beside `'move_error'`, and pass both through `templates/thread.php` to `thread_tools.php`.
   - In `renderThread()`, fill `$allTags` with `TagRepository::allEnabledOrdered()` instead of `allEnabled()`, so the list is Primary-first.
   - In `templates/partials/thread_tools.php:120-136`:
     - Display `.primary-tag-dot` on Primary tags.
     - Show `Choose up to five tags.`, render `$tags_error`, preserve `$tags_old` checked states on 422, and keep Release A's `$reading_origin` and `page` hidden inputs.
     - **Open sections:** the `watch` section is always rendered `open` (line 31). When `$tags_error` is set, render `tags` open and `watch` closed. With JavaScript, the drawer opens without choosing a section (`setTopicTools(root, true, '', …)`), so the server's open states stand. If both were open, `app.js`'s toggle handler, which closes the other sections whenever one opens, would decide which stayed open.
     - Stamp `data-topic-tools-error` on `<aside data-topic-tools>` when `$tags_error` is non-empty. Today only `$subscription_errors` stamps it (`thread_tools.php:18`). Without it, `app.js` (lines 972–985 at `bad83609`) hides the drawer on load, and the 422 message is out of sight when JavaScript runs.
     - **Without JavaScript on phones:** at 768px and narrower, `theme.css` hides `.topic-tools:not(:target)` until the page is enhanced, and the 422 response's URL has no `#topic-tools-…` fragment, so the error and the kept boxes are hidden. Add `:not([data-topic-tools-error])` to that selector; it also fixes subscription errors, which stamp the same attribute. The matching rule in `application/shell-and-features.css` sits inside `@media (scripting: enabled)` and covers only the moment before enhancement, after which the attribute opens the drawer, so leave it.
     - Stamp `data-tag-kind` and `data-tag-tone` on each tag choice so `.primary-tag-dot` receives its tone variables (`resources/forum/discovery.css`).
4. **Move-board tag visibility warning (`ModerationService::moveThread()` & `ModerationController::move()`):**
   - Inside `ModerationService::moveThread()`'s existing transaction, when `$dest['tags_enabled'] == 0`, check for a visible tag: `SELECT 1 FROM thread_tags tt JOIN tags tg ON tg.id = tt.tag_id AND tg.is_enabled = 1 AND tg.visibility = 'public' WHERE tt.thread_id = ? LIMIT 1`. A disabled or hidden tag was never shown, so it isn't hidden by the move. Return `'tags_hidden' => $hasTags` and `'dest_board_name' => (string) $dest['name']` in the result array. The check is one query in the existing transaction, so `ModerationService`'s constructor doesn't change and its direct callers in tests keep working.
   - The same-board early return (`ModerationService.php:341-343`) returns `'tags_hidden' => false, 'dest_board_name' => ''` too, so every result has the same keys.
   - In `ModerationController::move()`, keep `'Thread moved.'` unless the `tags` flag is on, `$result['moved']` is true and `$result['tags_hidden']` is true. In that case, flash `'Thread moved. Tags are hidden on #' . $result['dest_board_name'] . ' because tagging is disabled there.'`.

---

## Part III · CSS Ownership, Feature Flags & Explicit Deferrals

### Stylesheet ownership & strict CSP

- All CSS changes edit only the Forum sources under `resources/forum/`:
  - Structural/layout rules (header mobile bar, `.discussion-row` unread gutter, empty-recovery layout, composer tag quick-picks, board access hint): `resources/forum/application/discovery.css` and `resources/forum/application/shell-and-features.css`.
  - Unlayered presentation & token usage (read vs. unread title weight, `.unread-dot`, `.chip-new`, Primary quick-pick pills, forced-colors rules): `resources/forum/discovery.css` and `resources/forum/theme.css`. The composer writing views' rules, including the closed **Topic details** chevron (B2.2), live in the unlayered `resources/forum/writing.css`.
  - **Cascade rule:** unlayered declarations beat the `application` layer whatever their specificity. A rule that overrides an existing unlayered declaration therefore goes in the unlayered file that holds it, even when it is layout. Examples are the phone `--topbar-h` and route sizing in `theme.css`, and the `display` of `.discussion-heading` and `.discussion-create` in `discovery.css`.
- Keep the eight Primary tag tones private in `resources/forum/tokens.css` and `resources/forum/tag-tones-dark.css` (outside `ThemeTokenPolicy`'s package token allowlist).
- Zero inline `<script>` or `<style>` attributes anywhere (`script-src 'self'; style-src 'self'`).
- Rebuild generated assets via `composer build:forum` before `npm run build`, and verify zero generated-asset drift (`ForumRuntimeAssetTest`).

### Feature-flag degradation matrix

| Flag off | Required behavior across Releases A & B |
| --- | --- |
| `tags = false` | Topbar `Discussions` still works as the unfiltered cross-board stream; all `/tags*` and `?tag=`/`?tags=` routes stay 404; composer omits `partials/composer_tags`; Topic Tools omits tags; `POST /t/{id}/tags` stays 404. |
| `engagement = false` | `/discussions` and `/tags/{slug}` omit `All \| Unread`, `.unread-dot`, `Unread →`, `New topic`, and the unread gutter; `?unread=1` is ignored cleanly; `ThreadRepository::discussions()` skips `thread_user` joins. |
| `search = false` | Empty-intersection recovery omits the secondary keyword search link. |
| `saved_feeds = false` | `Save as feed` link remains omitted. |
| `dms = false` | `.forum-subheader`'s create control remains a direct `New topic` link (ADR 0063); hiding `.discussion-create` on signed-in mobile still leaves one clear create trigger. |
| `server_drafts = false` | Composer tag quick-picks, combobox, `N of 5`, and local drafts (if `drafts=true`) continue working through `[data-tag-checkboxes]`. |

### Explicitly deferred (out of scope for Releases A & B)

1. **Flipping `SettingRepository::publicHome()` factory default from `'boards'` to `'discussions'` on existing upgraded installs:** Validate `'discussions'` first via the shipped `Admin → General → Public home` toggle on live traffic (`forum.candidary.online`) before changing any fresh-install default.
2. **Tag pills and tag filtering inside `/inbox`** (tracked as a dedicated follow-up slice once Release A unread parity is live).
3. **Per-row unread reply counts (`3 unread →`), participant counts (`6 people`), per-subject rail unread dots, and global announcement pinning** (require query/index budget benchmarking on populated forums first).
4. **Tag-level instant notification `subscriptions` and `/tags/{slug}` `Following ▾` dropdown** (keep `Follow tag` + ADR 0064 Saved Feed daily digests).
5. **Split reading-pane preview (`/inbox/preview/{id}`) inside `/discussions`.**
6. **Member-submitted "Suggest a new tag" queue** and **curated per-subject pinned reading guides** (deferred in ADR 0066).
7. **Composer mobile browse sheet** (Release B decision 3): the **Browse all tags** `<dialog>` at 680px and narrower that B2.5 describes. Revisit it with phone virtual-keyboard evidence in Chromium and WebKit.

---

## Part IV · Acceptance Criteria, Evidence & Rollout

Both releases follow [PRODUCT_DESIGN §13](../../../PRODUCT_DESIGN.md) ("done requires evidence") and [ADR 0051](../../adr/0051-simpler-release-contract.md) (one final `composer test` run, generated-asset/Worker checks when inputs change, focused browser evidence at affected viewports/modes, publish once, and post-deploy verification).

### Release A acceptance checks

1. **PHPUnit (unit + integration):**
   - `topbar.php`: `Discussions` has `aria-current="page"` on `/discussions`, `/tags`, `/tags/{slug}`, `/?pane=tags`; `Boards` does **not**; `Boards` retains `aria-current="page"` on `/?pane=boards`, `/c/{slug}`, and canonical `/t/{id}-{slug}`.
   - `sidebar.php`: `Followed tags` links point to `/tags/{slug}` and retain single-current-item invariant.
   - `DiscussionController` / `ThreadRepository`:
     - Unread parity: signed-in member with `engagement=true` sees accurate `is_unread` matching `ThreadUserRepository::unreadFlags()` across read, unread-reply, pre-cutover, post-cutover, and `markUnread()` threads.
     - `New topic` cue appears **only** when `tu.thread_id IS NULL AND t.created_at > $cutover`; manually marked-unread (`markUnread()`), starred (`setStar()`), and pre-cutover threads with new replies **never** render `New topic`.
     - `?unread=1` filters rows, totals, pagination, and `related_tags` identically to `.unread-dot` markers; ignored cleanly for guests and when `engagement=false`.
     - `sort=newest` renders `created_at` (`Opened`); anonymous OP renders `by Anonymous` (`mask_author()`); private board renders lock indicator for members and remains invisible to guests/non-members across rows, related tags, and empty-intersection relaxation counts.
   - `$readingOrigin` propagation: `?unread=1` redirect (to `#first-unread`), reply POST (303 + 422), inline edit POST (303 + 409 + 422), member/moderator delete POST (reply, staff stub, unconfirmed 422, OP retraction), and `POST /t/{id}/tags` all preserve `return` and `from_board`/`board_page`.
   - Empty recovery: `count($active_tags) >= 2` with 0 matches returns viewer-scoped per-tag counts (excluding private-board threads from guests/non-members), `Clear all filters`, and omits keyword `/search?q=...` when all active tag terms are stopwords or `< 3` characters.
2. **Playwright browser evidence (Chromium & WebKit):**
   - Header geometry: `320 × 844` and `390 × 844` (default & Large text, JS on & JS off, guest & signed-in with `99+` Inbox/Messages counts) plus `1024 × 800`, `1280 × 800`, and `1440 × 900` desktop — zero horizontal overflow, zero label clipping, valid `--topbar-h` sticky scroll offsets, and `≥44 × 44px` touch targets.
   - Mobile create hygiene: on signed-in `/discussions` and `/tags/{slug}` at `390px` and `320px`, `.discussion-create` is hidden while `.forum-subheader` `+` menu carries `$compose_href` and `New message`; update `tests/browser/tag-first.spec.ts` (`fromSubject`) to exercise the visible create trigger on phone and `.discussion-create` on desktop/guest.
   - Unread catching-up loop: member opens `/tags/{slug}?unread=1`, clicks `Unread →` landing on `#first-unread`, posts a reply (or edits a post), clicks **Back to tag**, and returns to `/tags/{slug}?unread=1#discussion-{id}` with focus restored.
   - Contrast & forced-colors: verify ≥4.5:1 text contrast and ≥3:1 UI/indicator contrast across light, explicit dark, system dark, forced-colors, and active package + branding; close ADR 0066's `tests/browser/branding-palettes.spec.ts` regression on Chromium and WebKit.
3. **Candidate evidence & docs:** Save Release A captures/receipt under `docs/evidence/subject-discovery-release-a/`, update `USER.md` and the Forum design guide if chrome/row contracts changed. Edit `.impeccable/design-full.md` and its `design.json` sidecar, and rebuild the `DESIGN.md` map only when a line it extracts changes. Run `composer build:forum`, `npm run build`, generated-asset/Worker checks, and one full `composer test`.

### Release B acceptance checks

1. **PHPUnit (unit + integration):**
   - `default_compose_board_id`: admin CRUD at `POST /admin/settings/default-compose-board` (CSRF, admin gate, write gate, archived/hidden/missing board 422, `moderation_log` audit + `AuditEntryPresenter`), plus `PostController::resolveComposeBoard()` 4-tier fallback verifying admins never land on `#Announcements` (`post_min_role='admin'`) when `#General Discussion` exists and graceful fallback if the configured board is later archived/deleted.
   - Copy hygiene: no `warden`, in any case, across `src/` and `templates/`.
   - `POST /t/{id}/tags` & `$canEditTags`: update `tests/Integration/Core/AppThreadTagDisplayTest.php` and verify:
     - OP can see `Edit tags` and save `0–5` tags (when `Cap::THREAD_TAG` / `canPost` holds).
     - Non-OP ordinary member who can post in the board does **not** see `Edit tags` and receives `403` on `POST /t/{id}/tags`.
     - Scoped board moderator (including a plain-user deputy on a `post_min_role='moderator'` board) and global admin see `Edit tags`, can save `0–5` tags, and non-OP staff edits write `moderation_log` (`action = 'update_thread_tags'`).
     - Unreadable private/hidden thread returns `404` before any `403` (existence oracle closed).
     - Archived board hides control and returns `403` even for admins; suspended actor blocked by `WriteGate`.
     - Submitting `> 5` enabled public tags returns `422` re-rendering the thread with Topic Tools tags section open and submitted checkboxes preserved.
     - Run `ResolverParityService` / `CapabilityRulesTest` / `EnforcedCapabilitiesTest` asserting zero shadow or enforce mismatches.
   - `ModerationService::moveThread()`: moving a tagged thread to a `tags_enabled = 0` board appends the hidden-tags notice; moving an untagged thread or moving to a `tags_enabled = 1` board keeps the ordinary flash.
   - Post-publish flash: creating a topic from a filtered `?return=/discussions?tags=a,b` view without matching tags flashes the board-placement notice.
2. **Playwright browser evidence:** One Chromium run of `tests/browser/composer-taxonomy-release-b.spec.ts`, desktop and mobile projects, is the release evidence. It already covers the checks below. A second engine is not required. Rerunning `tag-first`, `tag-taxonomy`, `composer-phase3-journeys`, `composer-phase3-drafts`, `draft-recovery`, `compose-destination`, `composer-shell`, `member-surfaces`, `thread-view-study`, `thread-view-remediation`, `mobile-board-topic`, `admin-remediation` or `a11y` is not a release hold. That matrix is slow and does not catch Release B defects the focused spec misses. ADR 0051 already treats a broad browser matrix as optional. Owner instruction, 2026-12-11: do not run it to qualify this release.
   - The focused spec checks general `/compose` and fixed-board `/compose?board=<slug>&origin=board` at `320 × 844`, `390 × 844` (including Large text and dark mode), and `1440 × 900`, JS on and JS off:
     - No-JS Secondary tags start collapsed behind `<details>` when Primary tags exist (expanding automatically if a Secondary tag is preselected/errored).
     - **Topic details** follows decision 1. With JavaScript it is the open sidebar wider than 860px, and the closed `#Board ▾` disclosure at 860px and narrower, which opens on load for a tag error, a missing board or a prefill. Without JavaScript, a fixed board that takes tags renders it open, and one that can't renders it closed with its chevron and destination showing. The draft gate (`<fieldset class="compose-draft-gate">`, `form.inert = true`) still holds when an off-board draft is present.
     - Primary quick-picks, inline `Search tags` combobox (`role="combobox"`), `tag_aliases` search, live `N of 5` cap (disabling unchecked options at 5) and zero-match truthful guidance all sync through `[data-tag-checkboxes]`.
     - The board access hint matches B1.3's table and updates when the board changes.
   - Topic Tools: saving six tags returns 422 with the tags section open, its error visible and the six boxes still checked, with and without JavaScript, at 390 × 844 and 1280 × 800.
   - Contrast is measured in that same Chromium run. A pair on a background image is recorded and not scored.
   - Physical iOS Safari, Android Chrome, NVDA and VoiceOver stay in the outstanding device ledger. They are not a reason to rerun local engines.
3. **Candidate evidence & docs:** Save Release B captures/receipt under `docs/evidence/composer-taxonomy-release-b/`, update `COMPOSER.md`, `ADMIN.md`, `USER.md`, `docs/runbooks/phase4-tags-feeds-reputation.md` and `CHANGELOG.md`, and add an ADR recording decisions 1–3. Rebuild and check assets with `composer build:forum`, `composer check:forum`, `npm run build`, `npm run check:assets` and `npm run test:assets`, and run one full `composer test`.

### Post-publication verification & rollback

For each release, follow [Deployment runbook](../../runbooks/deployment-cloud-run.md) §3 and §5a: publish once, verify the exact automatic Worker and Cloud Run deployments, readiness, scheduled job image parity, `/healthz`, live asset bytes (including retained prior-release assets per [ADR 0041](../../adr/0041-asset-release-retention.md)), and the affected live routes. Because neither release alters database schema, rollback is a clean application + matching-asset revert; an optional `default_compose_board_id` setting row in `settings` is inert to older revisions.

### Measuring success (existing telemetry only)

Using `Telemetry::emit('http.request', ...)` (`src/Core/App.php:456`) and existing database tables (no third-party analytics per `PRODUCT.md`):

1. **Discovery (Release A):** Increase in guest landing-to-thread opens; drop in immediate exits from empty multi-tag `/discussions?tags=...` pages in favor of single-tag relaxation clicks.
2. **Catch-up (Release A):** Share of signed-in `/discussions` and `/tags/{slug}` opens using `?unread=1` and returning via **Back to Discussions** / **Back to tag** after replying or editing; growth in `follows` (`target_type = 'tag'`) and `saved_feeds`.
3. **Participation & governance (Release B):** Share of new threads on `tags_enabled = 1` boards carrying `1–5` tags (especially ≥1 Primary tag) rising above 70% without mandatory tagging; drop in `POST /threads` `422` tag-limit rejections and accidental `#Announcements` → `#General Discussion` `move_thread` log entries.
