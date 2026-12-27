# RetroBoards — Product & Technical Design Document

**Status:** v0.22 · **Owner:** Henry (lakefrontdigital.io) · **Last updated:** 2026-12-23
**Stack:** PHP + MySQL (server-rendered) with progressive-enhancement JavaScript
**This document is the source of truth.** When a decision changes, update it here first. Code, tickets, and mockups defer to this file.

> **Renamed 2026-08-27: this file was `DESIGN.md`.** It is the *product and technical* design document and keeps its place in the precedence chain (below `DECISIONS.md`, above `SCHEMA.md`). The root **`DESIGN.md`** is now a different, narrower document: the **Forum visual design system** — tokens, type, components, and visual guardrails, in the portable [DESIGN.md format](https://github.com/google-labs-code/design.md). Cite this file as `PRODUCT_DESIGN §N`. On any product/technical conflict, this file wins; root `DESIGN.md` is authoritative only on visual decisions.

---

## Product Thesis — The Community Inbox

> **Outlook's productivity, Slack's conversational warmth, and Discourse's permanence.**

RetroBoards is a **Community Inbox**: a durable knowledge space with the speed and warmth of chat, the triage power of email, and the long-term structure of a forum. The default authenticated home is not a "forum homepage" — it is a **personalized forum inbox**. Three lineages combine:

- **Discourse bones** — durable topics, categories, tags, search, solved answers, moderation, canonical knowledge.
- **Slack polish** — immediacy, mentions, reactions, lightweight replies, a rich composer, conversational warmth.
- **Outlook discipline** — triage, split-pane reading, unread state, focused filters, keyboard-driven density.

The durable unit is the **topic**: the inbox is personal, the topic is durable, and the composer is immediate. This thesis is the lens for every decision below — it does not replace the spec, it explains *why* the three-pane shell, the unified composer, the triage filters, and the visible status states all belong together.

## How to use this document

- **Priorities** use MoSCoW-style tags: **P0** (must-have, MVP cannot ship without it), **P1** (should-have, fast follow), **P2** (could-have / future, design for it but don't build yet), **P3** (won't-have-this-round — deferred / later). Tiers are not delivery phases (DECISIONS §2).
- **Build status** tags in the feature catalog are the **2026-06-26 planning snapshot**, not a current release ledger. For current availability, use `PRODUCT.md`, `src/Core/FeatureFlags.php`, and the relevant runbook; for open carryovers, the ADRs in `docs/adr/`; for delivery history, the archived phase plans and status ledgers in `docs/history/`.
- Sections 1–7 are the product spec. Sections 8–11 are the technical design. Sections 12–16 are planning and reference.

---

## Table of contents

1. Overview
2. Goals & Non-Goals
3. Design Principles
4. Personas & Roles
5. Core Concepts & Information Architecture
6. Feature Catalog (with priority & status)
7. User Stories & Key Flows
8. Data Model & MySQL Schema
9. Architecture
10. Permissions Matrix
11. Non-Functional Requirements
12. Success Metrics
13. Roadmap & Phasing
14. Decision records
15. Glossary
16. Changelog

---

## 1. Overview

RetroBoards is self-hostable forum / community software. It captures the spirit of early-2000s message-board communities (the reference point is IGN's boards circa 2002 — deep, topic-organised, identity-driven discussion) but presents it through an interface people already know: a **hybrid of Slack and email**. The goal is that a brand-new user can read, find, and post within seconds, with no forum-specific learning curve.

The product maps classic forum concepts onto familiar messaging-app patterns:

- **Boards → channels** in a left sidebar, grouped into collapsible categories.
- **Threads → an email-style inbox** in the middle column (subject, author, snippet, time, reply count, unread/star).
- **Posts → a chat-style message stream** on the right, with a composer pinned to the bottom.

The original front-end explorations (`app.html` + `app.css`, and the retro tribute pages) were proposed as Phase 0 artifacts but were **not created**. Phase 1 proceeded directly as a server-rendered PHP application; the live visual system is documented in root `DESIGN.md` and `docs/design-system/forum-accessibility.md`. The working brand name **"RetroBoards"** remains a placeholder, swappable throughout.

## 2. Goals & Non-Goals

### Goals

1. **Instant learnability.** A first-time visitor understands how to navigate and post without instructions, because the layout mirrors tools they use daily. Target: complete "read a thread and post a reply" in a usability test with zero guidance.
2. **Real community depth.** Support the things that made forums sticky: persistent identity, post history, reputation, signatures, pinned/locked topics, and active moderation.
3. **Self-hostable and ownable.** Run on a standard LAMP-style host. The operator owns the data; no third-party platform lock-in.
4. **Progressive, resilient front-end.** Core reading and posting work as server-rendered HTML; JavaScript enhances (live send, reactions, filters) but is never required for the basics.
5. **Clear identity state.** It is always obvious whether you are logged in or out, and what you can do in each state.

### Non-Goals (for v1)

1. **Not a real-time chat replacement.** Conversations are threaded and durable; we are not rebuilding Slack's live presence/typing-indicator stack in v1. (Revisit "live" feel in P2.)
2. **Not a pixel-perfect IGN clone.** We borrow the *spirit and IA*, not IGN's branding or exact layout.
3. **Not multi-tenant SaaS yet.** v1 is a single community per install. Multi-community/workspace is a P2 architectural consideration, not a build target.
4. **No native mobile apps.** Responsive web only; a PWA is a later consideration.
5. **No plugin/theme marketplace yet.** A theming/plugin system is P2; we will avoid decisions that make it impossible later.
6. **No federation / external import in v1.** (e.g. importing existing forum data) — later.

## 3. Design Principles

1. **Familiarity over novelty.** When in doubt, do what Slack, Gmail, or Discord do. Borrowed patterns cost users nothing to learn.
2. **Read-first, low-friction.** Guests can read everything. Friction (login) appears only at the moment of contribution, explained in context.
3. **Progressive disclosure.** Show the common path cleanly; tuck power features (moderation, advanced formatting) behind hover actions and menus.
4. **One source of identity state.** A single notion of "logged in" drives every affordance (composer vs. join-bar, top-bar identity, permissions).
5. **Own your data.** Plain stack, exportable data, no required external services for core function.
6. **Accessible and responsive by default.** Keyboard-navigable, semantic HTML, sufficient contrast, and a layout that collapses gracefully to one column on phones.

## 4. Personas & Roles

| Persona | Who they are | Primary needs |
|---|---|---|
| **Guest** | Unauthenticated visitor, often arriving from search | Read threads, evaluate the community, understand how to join |
| **User** | A registered member | Post threads/replies, react, star, DM, build identity/reputation |
| **Moderator** | Trusted member, scoped to one or more boards | Keep boards healthy: pin, lock, move, delete, handle reports |
| **Admin / Staff** | Site operator (initially Henry) | Everything: manage boards/categories, roles, site settings, all moderation |

Roles are cumulative in capability (Admin ⊇ Moderator ⊇ User ⊇ Guest). Moderation powers are **scoped per board**: they come from a `board_moderators` assignment (a user can moderate `#playstation-2` without moderating the whole site), not from the global `moderator` role alone. See §10 for the full permissions matrix.

## 5. Core Concepts & Information Architecture

### 5.1 Concept mapping

| Forum concept | Messaging metaphor | Definition |
|---|---|---|
| Community / Workspace | The whole Slack workspace | A single RetroBoards install. One per deployment in v1. |
| Category | Sidebar section header | A named, ordered grouping of boards (e.g. "Gaming — Current Gen"). Collapsible. |
| Board | `#channel` | A topic area users post threads into (e.g. `#playstation-2`). Has a slug, description, moderators. |
| Thread (topic) | Email conversation / inbox row | A titled discussion started by a member, containing an ordered list of posts. |
| Post (reply) | Chat message | A single message in a thread. The first post is the **OP**. |
| Reaction | Emoji reaction | A lightweight emoji response to a post. |
| Star | Email star / save | A user's personal bookmark on a thread. |
| Subscription | "Get notified" | Opt-in notifications for new posts in a thread. |
| Direct Message | Slack DM | A private 1:1 (later N-person) conversation outside any board. |
| Presence | Online dot | Whether a user is currently active. |

### 5.2 Layout (the hybrid shell)

The site brand links to `/`. A signed-out visit there opens Boards by default. If an operator chooses Discussions for **Public home**, a guest visiting the bare root gets a temporary redirect to `/discussions` with `Cache-Control: private, no-store`. Root queries still open the directory, and explicit Boards links use `/?pane=boards`. Signed-in root visits open the directory. [ADR 0065](docs/adr/0065-tag-taxonomy-and-visual-hierarchy.md)

A single, full-height application screen uses one route-aware top bar and one
board rail. The centre and optional reading pane belong to the current route:

- **Top bar** — The community identity, Discussions, Boards, Inbox and Messages share one header with Search, New, notifications and the account disclosure (see §6.6). Show routes according to viewer and feature availability. On a computer the header is one 56px line that starts with the board rail's switch. Search becomes an icon when the header has less than 62rem of inner width. When enlarged labels no longer fit beside it, the routes take a second line (ADR 0078). At 860px and narrower the menu, the forum's name, search, New, notifications and the account share a 48px row above the labeled routes. That row scrolls away and the 45px row of routes stays, except at 480px of height or less (ADR 0077). Reserve space for unread counts, let enlarged labels reflow and measure the result for drawer and pane offsets. On Boards the member context row holds the configured directory title and optional tagline once. Guests retain the welcome heading with the introduction (ADR 0071).
- **Shared subheader** — The app and plain layouts place page context inside the main landmark ahead of flash messages. It is one line at every width: the page's name or its one way back, the choice that changes what the list shows, and the page's other tools at its end. At 860px and narrower it names the page only where the lit route doesn't already (ADRs 0077 and 0078). A page without a heading has no context row. Directory navigation belongs in the rail; profile and conversation identity stay in their pages. Inbox controls keep named current choices, and 44px targets by touch (ADR 0044). Signed-in members open New in the global bar at every width. New topic keeps the board or selected tags and the local return URL. New message uses its native destination. With `dms` off, the trigger links directly to New topic. Guests see applicable page context (ADR 0063).
- **Pane 1 — board rail:** lists what the top bar doesn't, in the same order at every width (ADRs 0077 and 0078). Enabled public **Primary tags** come first for guests and members, ordered by display order, name and ID, with an accessible swatch dot and links to `/tags/{slug}` (ADR 0065). Members see their followed Secondary tags below them (ADR 0061, deduplicated by tag ID; omitted when empty). Then come **Browse all tags**, personal board folders, saved feeds, the policy-filtered, operator-ordered category/board query with per-board unread pills, Connections, and one line that counts who is online in the privacy-respecting roster and leads to Members online. Tags and Connections are feature-gated. Discussions, in the top bar, lists topics across the viewer's listed boards and supports intersections of up to five tags (ADR 0062). At 860px and narrower the rail is the side menu. Notifications uses the header bell, including current state for retained embedded deep links. Inbox scopes, Messages, Drafts, Following and leaderboards retain their existing surface/identity entry points. Muted boards stay visible but contribute no attention count.
- **Pane 2 — current surface:** `/` is the non-personalized Board Index directory; `/inbox` is the member's personal queue; `/search` is scoped/ordered results; `/compose` is the focused new-topic editor; `/c/{slug}` is one board's fixed-order topic list. Each route owns its own scope/order/peek axes and server-rendered URL state.
- **Pane 3 — bounded glance:** only `/inbox` may show a third pane, and it renders a bounded, read-gated topic preview. `/t/{id}-{slug}` alone owns the full thread stream, tools, and composer.

The Inbox can show a topic beside its queue from 1280px, provided the bounded workspace is at least 59rem wide. Otherwise the topic takes the queue's place. On screens ≤860px the board rail becomes a slide-in drawer and the active surface becomes one column. The top bar places its primary route links on a second row so their labels remain visible, and every page scrolls as a whole, the Inbox and a topic opened in it included (ADR 0077). On a computer pages scroll as a whole too, except the Inbox's queue beside its preview, the panes of Messages and the words of a page to write on (ADR 0078). Canonical links and forms remain complete with JavaScript disabled.

At 860px and below, **Browse all tags** on Boards follows a visitor's introduction or a member's boards.
It opens the catalogue at `/tags#first-primary-tag` with the first Primary tag link focused.
Pressing Enter opens that tag. The **Tags** menu on Discussions and tag pages lists
**Primary tags** and **Browse all tags** (ADRs 0077 and 0078). Both shortcuts use the
rail’s ordered list of public Primary tags. A tag opens its canonical page, and the
topic’s return link restores focus to its list row. On Discussions and Search,
**Filter by tag** starts at **Any tag**. Discussions uses **Apply filter**.
Search applies the choice immediately. Boards is the default signed-out home. [Release 4 scope](docs/superpowers/specs/2026-12-07-release-4-discovery-and-css-modernization.md)

### 5.3 URL structure (server-rendered, SEO-friendly)

Even though the UI feels like a single-page app, every view has a real, shareable, crawlable URL rendered by the server. JavaScript enhances navigation but is not required.

```
/                          Forum Index directory
/inbox?scope=...&order=... Personalized thread inbox
/c/{slug}                  One board's topic list          e.g. /c/playstation-2
/c/{slug}?page=2           Pagination
/t/{id}-{slug}             Canonical conversation          e.g. /t/1042-vice-city-impressions
/u/{username}              A user profile
/messages/{id}             A direct-message conversation (auth only; /messages lists them)
/feed                      Personalized Following feed
/search?q=...&scope=...&order=...  Search results
/compose?board=...         Top-level new-topic task (auth only)
/login  /register  /logout Auth
/settings                  Account & preferences (auth only)
/mod/...                   Moderation tools (mod/admin only)
```

### 5.4 Sample information architecture

The mockup is seeded with gaming-community sample content to evoke the reference era (categories like *Gaming — Current Gen*, boards like `#playstation-2`, `#xbox`, `#the-vault`). **This is illustrative seed data, not a fixed taxonomy** — categories and boards are admin-managed at runtime (see §6.2).

## 6. Feature Catalog

Legend: **Priority** = P0 / P1 / P2 / P3 (MoSCoW tiers, not delivery phases — DECISIONS §2). The **Status** column records the original 2026-06-26 planning snapshot only; it is not current implementation status. Current availability and delivery evidence are tracked in `PRODUCT.md`, the phase records, and each feature's runbook/ADR.

### 6.1 Navigation & Layout

| Feature | Priority | Status | Notes |
|---|---|---|---|
| Route-aware hybrid shell | P0 | Planned | One board rail; route-owned centre; bounded Inbox preview only. |
| Top bar (rail switch, brand, primary routes, search, New, bell, identity) | P0 | Planned | Cross-surface travel lives here; identity owns secondary destinations. One 56px line on a computer (ADR 0078). The phone's first row is drawer opener, name, search, New, bell and seat; it scrolls away and the routes stay (ADR 0077). |
| Shared subheader and responsive creation | P0 | Shipped | A page's name or its way back leads the main landmark, on one line with the page's tools. New lives in the global bar at every width. Members get native topic and message destinations, or a direct topic link with Messages off. See ADRs 0043, 0063, 0077 and 0078. |
| Responsive single-column mode | P0 | Planned | Drawer sidebar + list/thread slide on mobile. |
| Mobile rail as drawer (swipe-to-close) | P1 | Planned | At 860px and narrower the sidebar is a drawer under the header, with a close button. Narrow desktop windows can share this drawer (ADR 0078). A header control opens it. It lists tags, boards and people, and leaves the header's routes to the header (ADR 0077). |
| Mobile "New thread" FAB | P1 | Replaced | The header's New starts a topic in the board being read. A floating button covered the rows under it, so there is none (ADR 0077). |
| Larger mobile tap targets | P1 | Planned | Inbox rows ≥44px, full-bleed list, unread dot. (Swipe-revealed row actions deferred.) |
| Deep-linkable URLs per view | P0 | Planned | Server-rendered routes per §5.3. |
| Keyboard navigation & shortcuts | P1 | Planned | j/k between threads, `c`/`n` new thread, `r` reply, `Cmd/Ctrl+K` opens search. (Inside the composer `Cmd/Ctrl+K` inserts a link — COMPOSER.md §5.) |

### 6.2 Boards & Channels (sidebar)

| Feature | Priority | Status | Notes |
|---|---|---|---|
| Categories with collapsible sections | P0 | Planned | One operator-ordered board query and partial on every app route. |
| Boards as `#channels` | P0 | Planned | Slug, name, description. |
| Unread badges per board | P1 | Planned | One bulk member-relative query; muted boards stay visible with zero attention. |
| Public presence roster | P1 | Planned | Privacy/block filtered rail furniture; Messages remain a topbar route. |
| Admin: create/edit/reorder categories & boards | P0 | Planned | Runtime management, not hard-coded. |
| Per-board permissions (who can post) | P1 | Planned | e.g. announcement boards are staff-post-only. |

The order stands on the directory's title line at every width. On a phone it opens the orders, the preview count and the row size; on a computer the preview count is a second menu beside it, and the row size is the last line of the first (ADRs 0077 and 0078). Guest sign-in and save-view guidance is inside the disclosure. On a computer a board's line holds its name, **Follow** and **Board details**, and what the board is for, its counts and **Mark all read** stand under it. Board details contains the post count, the follow explanation and the access of a public board; on a phone it is an info mark at the end of the count's line. A private or archived board says so on its page.

### 6.3 Thread Inbox

| Feature | Priority | Status | Notes |
|---|---|---|---|
| Thread rows (avatar, subject, snippet, count, time) | P0 | Planned | Email-style scannable list. |
| Filters: All / Unread / Starred / Mine | P1 | Planned | Client filter in mockup; server-backed when live. |
| Pinned / Hot / Locked indicators | P1 | Planned | Pinned & locked are mod actions; "hot" is derived from activity. |
| Star a thread | P1 | Planned | Per-user; persists when live. |
| Unread dot per thread | P1 | Planned | From `last_read_post_id` (§8). |
| New Topic (compose thread) | P0 | Planned | Button present; needs editor + persistence. Hidden for guests. |
| Pagination / infinite scroll | P0 | Planned | Threads list and posts list both paginate. |
| Board topic order and Inbox filters | P1 | Planned | Board topic lists are fixed: pinned first, then `last_post_at` descending, then `id` descending. **Newest** (`created_at` descending) and **Unanswered** (`reply_count = 0`) are Inbox filters. |

A topic’s title link covers its row in every list. On a board the unread dot is the button that marks the topic read, and with a mouse, pointing at a read topic shows the ring that marks it unread (ADRs 0077 and 0078). Following a board row preserves its page and topic anchor through first unread, pagination, and a reply. Back to the board returns to that page. Direct, Inbox, and stale cross-board links lead to the topic’s current board. Share links and post permalinks use the canonical topic path.

### 6.4 Conversation & Posts

| Feature | Priority | Status | Notes |
|---|---|---|---|
| Message stream (avatar, name, time, body) | P0 | Planned | Chat-style. |
| Consecutive-message grouping | P1 | Planned | Same author within a window hides repeated avatar/name. |
| Role badges (OP, Staff) | P1 | Planned | Derived from author + thread. |
| Quote / reply-with-context | P1 | Planned | Stored via `parent_post_id` (§8). |
| Facepile of participants | P2 | Shipped | The wide header shows participant avatars. Phones offer a disclosure listing public participants. Anonymous posts do not identify a participant. |
| Day dividers | P2 | Planned | "Today", date separators. |
| Per-post actions (react, reply, more) | P1 | Planned | Hover toolbar. |
| Edit / delete own post | P0 | Planned | With edited-at marker; soft delete. |
| Spoiler tags | P1 | Planned | `||spoiler||` per board rules. |
| Permalink to a post | P1 | Planned | `/t/{id}-{slug}#p{post_id}`. |

### 6.5 Composer & Posting

| Feature | Priority | Status | Notes |
|---|---|---|---|
| Composer with formatting toolbar | P0 | Planned | Toolbar visual; Enter-to-send, Shift+Enter newline wired. |
| Posting identity | P1 | Shipped | Replies and new topics show “Posting as {display name}” or “Posting anonymously” with a masked avatar. The selected board determines eligibility. |
| Working send (appends message) | P0 | Planned | In-memory only; server persistence Planned. |
| Post body format — **hybrid live-Markdown** | P0 | Planned | Markdown is canonical (rich surface, formats as you type); sanitised on render. Full spec: **COMPOSER.md**. |
| Sticky quick-reply composer | P0 | Planned | Pinned to the bottom of a thread (Slack-style); auto-grow textarea. **Enter** sends, **Shift+Enter** newline, **Esc** blurs, **Cmd/Ctrl+K** inserts a link (`r`/`c` focus the composer — COMPOSER.md §5). |
| Draft auto-save (per thread, per user) | P1 | Planned | Saved to `localStorage` keyed `draft:thread:{threadId}:{userId}`; restored on open, cleared on successful post. The "Drafts" quick-filter lists them. |
| Optimistic send | P1 | Planned | The new post inserts into the list immediately; rolls back with a toast on error. |
| Signed-out reply CTA | P0 | Shipped | One “Log in to reply” link follows the conversation on a writable topic. Login returns the reader to the current topic page. |
| Emoji picker | P1 | Planned | In the composer toolbar. (`@username` autocomplete **is** in scope — it lives in the composer; see the **@mentions** row below and **COMPOSER.md §6.1**.) |
| Attachments / images | P2 | Planned | Storage resolved — local-disk non-exec behind a storage interface, 5MB/image, png/jpg/webp/gif (DECISIONS §6 #6); only the **build** is deferred (Phase 3). |

### 6.6 Identity & Auth — **the logged-in vs logged-out experience**

This is a cornerstone and the most recently designed area. **Two unmistakable signals** communicate auth state:

1. **Top-bar identity.** Logged out → a "Guest" pill with **Log in / Sign up** buttons and a generic silhouette. Logged in → the user's avatar + name + green presence dot + caret, opening an account menu (Set status, Profile, Preferences, **Log out**), plus a notification dot on the bell.
2. **The composer.** Guests can log in to reply after the posts on a writable topic. Members see the identity their post will use. A topic's head holds Star, Watch and Topic tools in that order at every width (ADR 0074), at the end of the way back's line: marks with their words on a computer (ADR 0078), marks alone on phones (ADR 0077). The expanded reply editor retains its visible Reply label at every width. COMPOSER.md §13 describes the controls and saved formatting preference.

| Feature | Priority | Status | Notes |
|---|---|---|---|
| Guest (read-only) vs User states | P0 | Planned | Driven by one flag / `.app.guest` class. |
| Login / Sign-up toggle (demo) | P0 | Planned | Real auth Planned. |
| Account dropdown menu | P1 | Planned | Profile, preferences, log out. |
| Registration (email + password) | P0 | Planned | Hash with Argon2/bcrypt; email verification P1. |
| Login / logout / sessions | P0 | Planned | Secure cookie sessions; CSRF-protected forms. |
| Password reset | P1 | Planned | Email token flow. |
| Email verification | P1 | Planned | Gate posting on verified email (anti-spam). |
| OAuth / social login | P1 | Planned | Google/Apple/GitHub; ships Phase 2 (USER §2.1; locked for v1, DECISIONS §5 #1). |

> **Acceptance criteria — Auth (P0)**
> - Given a visitor with no account, when they view any board or thread, then they can read all public content and see a Log in / Sign up affordance, and no composer.
> - Given a visitor on the register form, when they submit a unique email + valid password, then an account is created (password stored only as a hash) and they are logged in.
> - Given a logged-in user, when they reload or return within the session lifetime, then they remain logged in and the UI shows their identity.
> - Given a logged-in user, when they click Log out, then the session is invalidated and the UI returns to the guest state.
> - Negative: invalid credentials show a clear error and never reveal whether the email exists.

### 6.7 Reactions & Stars

| Feature | Priority | Status | Notes |
|---|---|---|---|
| Emoji reactions on posts | P1 | Planned | Visual; persistence Planned. One per (user, post, emoji). |
| Star threads (personal bookmark) | P1 | Planned | Powers the Starred filter. |
| Subscribe to a thread | P1 | Planned | Drives reply notifications. |

### 6.8 Direct Messages

> **Confirmed in scope.** Private 1:1 messaging stays in RetroBoards' v1 community set (the adjacent plan deprioritised DMs; we keep them). Persisted via `conversations` / `conversation_participants` / `dm_messages` (§8). Group DMs remain P2 by tier and have shipped behind `group_dms`, default-on since 2026-07-18 (ADR 0022).

| Feature | Priority | Status | Notes |
|---|---|---|---|
| 1:1 DM conversations | P1 | Planned | UI present; persistence Planned. |
| Group DMs | P2 | Planned | N-participant conversations. |
| DM notifications & unread | P1 | Planned | Shares the notification system. |

### 6.9 Search

| Feature | Priority | Status | Notes |
|---|---|---|---|
| Global search bar | P1 | Planned | Always visible in the top bar on desktop; behind an icon on mobile. Debounced 200ms, min 2 chars. |
| Server search (threads + posts) | P1 | Planned | **MySQL FULLTEXT** on `threads.title` and `posts.body`. A `searchForum(q, boardId?)` query returns top **thread** matches (title + snippet) and **post** matches (thread + snippet); board-scoped when on a board. Public read. |
| Results popover | P1 | Planned | Dropdown grouped **"Threads"** / **"Posts in threads"**, each row linking to `/t/{id}`. |
| In-board search & ranking tuning | P2 | Planned | Scoped queries; relevance tuning beyond the default FULLTEXT score is out of scope for v1. |

### 6.10 Notifications & Mentions

| Feature | Priority | Status | Notes |
|---|---|---|---|
| Bell with unread badge | P1 | Planned | Live unread count (realtime via **short-polling** in v1; SSE later — §9.6, DECISIONS §3 #4). |
| Subscriptions (thread & board) | P1 | Planned | Subscribe to a thread or a whole board, each with **In-app** and **Email** toggles. Backed by `subscriptions` (§8.3). |
| Subscribe controls | P1 | Planned | A Bell / Bell-off toggle with an In-app/Email popover on both the **thread** page and the **board** header. |
| New-post / new-thread notifications | P1 | Planned | On post insert, fan out (app-layer, in the write transaction) a notification to every subscriber of the thread or its board, **excluding the author** (§8.3, §9.6). |
| Notification dropdown | P1 | Planned | The bell opens the last 20; clicking one marks it read and navigates to the thread. |
| Notification settings page | P1 | Planned | `/settings/notifications` lists every subscription with per-row In-app/Email toggles + unsubscribe (USER.md §4.6). |
| Email notifications | P1 | Planned | Transactional email per recipient (idempotent), respecting the suppression list (ADMIN.md §7). |
| Per-subscription frequency | P1 | Planned | Each board/thread subscription is **Instant / Daily / Off**; a thread setting overrides its board (ADMIN.md §7.6, USER.md §4.6). |
| Daily digest email | P1 | Planned | Timezone-aware batched digest at the user's chosen hour; watermarked against duplicates (ADMIN.md §7.6). |
| Mark all read / clear | P1 | Planned | Bulk mark-as-read and clear-all in the bell dropdown. |
| Email delivery log | P2 | Planned | Per-send statuses (sent/bounced/suppressed/failed) + CSV export + test send (ADMIN.md §7.6). |
| @mentions | P1 | Planned | Lives in the composer (autocomplete, parse-on-submit → notify, block-list aware) — **COMPOSER.md §6.1**. |
| Mentions quick-filter | P2 | Planned | Sidebar entry (wired when @mentions land). |

**2026-09-20 repair contract.** The full notification page and compatible
`/?pane=notices` pane share authorization, read/unread history and presentation.
The primary bell receives an initial, lazily computed server count and retains
short polling. Owned delivery reductions work in every authenticated account
state, including after content access is revoked. Digest scheduling must commit
a fixed-window outbox job and watermark before checking transport readiness;
every retry rechecks current recipient state, permissions and preferences.
Queue deduplication does not guarantee exactly-once SMTP delivery.

The [combined evidence index](docs/evidence/unified-notifications-and-settings/README.md)
tracks implementation and verification of this repair. The last-20 dropdown
remains an open requirement in proposed [ADR 0035](docs/adr/0035-member-settings-completion-carryovers.md).
The full event/channel matrix and other member email controls retain their
accepted carryover in [ADR 0014](docs/adr/0014-member-notifications-and-email-change-carryover.md).
Completing this repair does not mark those larger requirements complete.

### 6.11 Moderation

| Feature | Priority | Status | Notes |
|---|---|---|---|
| Pin / unpin thread | P1 | Planned | Indicator exists in inbox. |
| Lock / unlock thread | P1 | Planned | Locked threads reject new posts. Members may still react there but not edit or delete their posts; moderators can (ADR 0075). |
| Move thread between boards | P1 | Planned | Updates board counters. |
| Delete / restore post (soft) | P0 | Planned | Soft delete keeps an audit trail. |
| Reports queue | P1 | Planned | Members report posts; mods triage. |
| Per-board moderators | P1 | Planned | Scoped powers (§10). |
| Ban / suspend user | P1 | Planned | Admin + scoped mod actions. |
| Moderation audit log | P1 | Planned | Every mod action recorded (§8). |

### 6.12 Profiles & Reputation

| Feature | Priority | Status | Notes |
|---|---|---|---|
| Profile page (`/u/{username}`) | P1 | Planned | Basic public profile: display name/username, bio, location, join date, post count, reputation; richer activity/tabs follow later. |
| Avatars | P1 | Planned | Mockup uses generated monogram avatars; uploads later. |
| Signatures | P2 | Planned | Classic forum touch; shown under posts. |
| Reputation / post count | P1 | Planned | Denormalised counters (§8). |
| Ranks / titles | P2 | Planned | Derived from post count or assigned. |

### 6.13 Settings & Preferences

| Feature | Priority | Status | Notes |
|---|---|---|---|
| Account settings (profile basics + password) | P0 | Available | `/settings/account` edits profile basics; `/settings/security` changes password. Password recovery and verified email changes are available; `email_change` defaults on and is independently reversible (ADR 0055). Username changes remain deferred (ADR 0035). |
| Notification preferences | P1 | Planned | Per-type toggles, email digest opt-in. |
| Display preferences | P2 | Planned | Density, theme (incl. retro skin). |

### 6.14 Theming

**Design system: a custom tokenised productivity UI.** Inspired by Fluent/Outlook density, Slack-style conversational affordances, and the *behaviour* of accessible primitives (dialogs, menus, popovers, comboboxes, command menus) — we adopt the **ideas** (tokens, density, accessible interaction patterns), **not** any React UI kit. Everything renders from CSS variables on our server-rendered, progressively-enhanced stack. Visual language: compact density, soft neutral surfaces, 1px dividers, clear unread/mention/status states, strong hover/focus, restrained rounded cards, sticky command bars, status chips, subtle motion — beauty from clarity and rhythm, not gradients or toy-like social UI.

**Forum runtime ownership.** `composer build:forum` generates three stylesheets from `resources/forum/`, loaded in this order.

1. `/assets/forum-base.css` wraps the retained structural components from `components.css` in the `forum.components` layer.
2. `/assets/app.css` places the ordered feature and layout sources in `application/` in the intermediate `application` layer.
3. `/assets/forum-theme.css` combines the unlayered tokens and presentation from `tokens.css`, `theme.css` and `discovery.css`. Explicit and system dark share the tag palette in `tag-tones-dark.css`.

Editor CSS, theme packages and operator branding load after these stylesheets. The default theme uses system fonts and has no font preload. ADR 0057 retired the Imladris builder, generated CSS, web fonts and marks. Its authoring archive lives in `docs/design-system/imladris/`. Existing PHP templates, progressive enhancement, feature flags and package safeguards remain authoritative. `composer check:forum` detects generated drift. Focused browser evidence verifies visible behavior. [Forum cascade](docs/adr/0056-conventional-accessible-forum-theme.md) · [Release 4 source ownership](docs/adr/0066-release-4-discovery-and-css-ownership.md)

Beyond the base palette, the token system carries **forum-state families** so unread, mention, solved, moderation, and decision states read clearly without noise:

```txt
surface.{base, raised, sunken, selected, hover, unread, mention, moderation}
border.{subtle, strong, focus, unread}
text.{primary, secondary, muted, inverse}
accent.{brand, category, tag, mention, unread, solved, warning, moderation, dm}
status.{solved, needsAnswer, decision, locked, archived, assigned}
density.{comfortable, compact}
composer.{idle, focus, error}
presence.{online, away, offline}
```

| Feature | Priority | Status | Notes |
|---|---|---|---|
| Single tokenised theme (CSS variables) | P0 | Implemented; deployment tracked separately | Forum foundations generate `forum-base.css` and `forum-theme.css`; application rules and later package/branding overrides retain behavior. |
| Retro 2002 theme as optional skin | P2 | Planned | The preserved `styles.css` look as a toggle. |
| Admin branding (name, colors, logo) | P1 | Planned | Make "RetroBoards" → operator's brand. |
| Plugin / theme system | P2 | Planned | Avoid decisions that preclude it. |

### 6.15 Presence — "Who's online"

| Feature | Priority | Status | Notes |
|---|---|---|---|
| Online users count | P1 | Live | The rail badge counts **here-now** members; away members are carried separately in `total` so the badge cannot overstate who is actually about (ADR 0031). |
| Who's-online list | P1 | Live | One line in the board rail that counts who is here, with up to `presence.rail_limit` of their pictures, and leads to the `/users-online` roll (ADRs 0077 and 0078): filters (Here now / Away), member search, and pagination. |
| Presence tracking | P1 | Live | Derived from `users.last_seen_at`, refreshed by a heartbeat throttled to `presence.heartbeat_seconds`. No separate table. Validated by `PresenceConfig`, which rejects a heartbeat longer than the online window. |
| Presence dots | P1 | Live | Here-now (green) and stepped-away (gold) dots on the rail, the roll, the profile and the top bar. Offline is the absence of a dot, not a third dot. |
| Respect privacy | P1 | Live | One rule ladder in `PresenceService::state()` for every surface: flag → status → **Show online presence** (USER.md §4.7) → **profile visibility** → recency → blocks both ways. |
| Member directory | P3 | Deferred | The design's Everyone / Wardens / New this week filters would make `/users-online` a public roll of every member, presence-opted-in or not. Deferred with its reasoning in ADR 0031. |

Presence updates push via the same realtime mechanism as the bell (**short-polling** in v1; SSE later — §9.6, DECISIONS §3 #4). Both pollers share one lifecycle: paused while the tab is hidden, backing off on failure, and stopping permanently on a 404 so a viewer whose operator rolled the feature back mid-session does not poll a dead route forever.

### 6.16 Reputation (simple, Twitter-like)

A deliberately lightweight, public signal of appreciation — **not** the full reputation/badge/trust-level system (that's the community pass). Twitter-like: a simple count of the likes a member's content has earned.

| Feature | Priority | Status | Notes |
|---|---|---|---|
| Reputation score | P1 | Planned | `users.reputation` = total reactions ("likes") received across a member's posts. Denormalised; recomputed on reaction add/remove and on post delete/restore. |
| Shown on profile & posts | P1 | Planned | A small number by the username / on the profile (a karma/like count). |
| Gated nothing in v1 | P1 | Planned | Purely social for now; trust levels, badges, and ranks-from-rep are the **community pass**. |

> **Interpretation (resolved — DECISIONS §3 #15, COMMUNITY §2.1):** "Twitter-like" reputation is the **sum of reactions received** (+1 each). There is **no separate "Like" primitive** — the reactions *are* the likes. A small accepted-answer ("solved") bonus is added per COMMUNITY §2.1; self-reactions are excluded in app logic.

Because reputation is **derived from reactions**, removing a post or reaction adjusts it automatically; moderation stays the lever (no separate "edit reputation" tool in v1).

### 6.17 New-user onboarding (product tour)

| Feature | Priority | Status | Notes |
|---|---|---|---|
| Interactive product tour | P2 | Planned | A lightweight client-side tour (e.g. driver.js, ~6kb) highlighting the rail/board list, inbox, search, composer, bell, and "New thread" — 6–7 steps, plain text + one tip each. |
| Trigger | P2 | Planned | First sign-in, or first visit if a local `tourCompleted` flag is unset; the server flag `users.onboarded_at` (§8.3) persists completion across devices. |
| Replay & skip | P2 | Planned | A "?" button in the header replays it anytime; "Skip" on every step. |

Targets real DOM nodes via `data-tour="…"` attributes on those regions. Full spec in USER.md §5.7.

### 6.18 Community Inbox — triage & status

The Community-Inbox thesis makes **triage** and **status** first-class. Beyond the v1 filters (§6.3), the inbox grows email-style triage, and topics carry visible status — rendered with the `status.*` / `surface.*` tokens (§6.14) so they're obvious without clutter.

- **Expanded inbox filters (P1/P2):** For You · Unread · Mentions · Replies to You · Watching · Needs Answer · Assigned · Decisions · Solved · Drafts · Snoozed · (Moderation, for staff). Triage without opening every topic.
- **Topic status states (P1/P2):** Solved · Needs Answer · Decision Made · Staff Notice · Pinned · Locked · Archived · Assigned · Escalated · Watching · Muted · Snoozed — shown as **status chips** in the inbox row and topic header.
- **Community memory (P2/later):** solved/canonical answers, topic summaries ("what changed since you last read"), related topics, wiki-style posts, topic split/merge — how old discussions become reusable knowledge.

These deepen the thesis without changing the v1 core; most are P1/P2 and additive to the schema (status flags / a `topic_status` enum on `threads`, plus `snoozed_until` and `assigned_to` on `thread_user`). Tracked in the roadmap (§13).

Personal hiding under `topic_workflow` has two choices: **Til tomorrow** retains
the 24-hour UTC deadline, and turning **Show in Inbox** off hides until restoration.
Migration 0083 stores indefinite hiding explicitly in `snoozed_indefinitely`.
The switch is OFF for either hidden state and ON after restoration or expiry.
Snoozed contains both kinds and sits near the top of the view menu; normal Inbox
scopes and unread counts exclude hidden topics. Restoration clears both states
and returns the topic to eligibility under normal filters. Board reads and
notification delivery are unaffected; feature rollback ignores hiding. Row,
bulk, topic tools and `#` agree on these choices (ADR 0044).

Enhanced preview recovery is bounded at 15 seconds. Transient HTTP/network errors
and malformed or mismatched responses preserve the queue and prior preview or
reply text, announce the failure, and offer retry or the canonical topic link.
When a prior preview exists, **Return to previous topic** reveals the same editor
and focuses its heading, including after its Unread row disappears. A failed
history restoration replaces the current history entry only if needed to align
the URL with the retained topic. Enhanced forms that prevent navigation preserve
pending previews and recovery controls; native submissions invalidate requests.
Redirected authentication and 401/403/404 responses retain canonical navigation.
Superseded requests cannot render or reconcile state, including without
AbortController. Empty Unread pages distinguish a caught-up queue from remaining
topics on other pages. Rejected bulk actions re-render 422 with only readable,
current-page selections retained; read/star use the canonical topic privacy gate,
and rendered star forms express an idempotent target state (ADR 0045).

### 6.19 Thread Intelligence — sourced Living Briefs

Thread Intelligence is the bounded automatic-publication extension to the Phase
4 human-controlled community-memory foundation (ADR 0019). `community_memory`
and `automated_context` graduated together to default-on on 2026-07-12 after
the complete evidence package passed. Each remains independently reversible
through an explicit `features.<flag>=false` override.

- **Member workflow.** An eligible public thread may show a Living Brief above
  the posts. The brief identifies AI or curator authorship, update time, version,
  and current readable source posts; related-topic explanations link only to
  destinations the viewer may read. AI claims carry server-composed citation
  markers rendered as superscript anchors to their cited posts (ADR 0058): only
  cited sources gate rendering — an uncited evidence post changing state has no
  effect, while a cited source becoming unsafe suppresses the brief so citation
  ordinals never shift. If no manual or AI summary exists, no empty
  brief renders and deterministic related-topic context remains the fallback.
- **Curator workflow.** An admin or in-scope board moderator may publish/edit a
  sourced manual brief, refresh, retire, restore, and explicitly pause/resume
  automation. A human edit becomes the next generation baseline. Retirement
  pauses the thread, restoration does not silently resume it, and curated
  related-topic rows always outrank AI overlays.
- **Processor boundary.** Generation uses only eligible public post evidence,
  an optional curator baseline, and bounded public related candidates. Private
  or hidden content, DMs, reports, moderation notes, account/session data,
  email/IP data, and credentials never cross the provider boundary. The initial
  OpenAI Responses request sets `store: false`; output is locally validated,
  sanitized, source-checked, moderated, and rechecked for visibility before one
  atomic publication.
- **Provenance and retention.** RetroBoards stores the validated canonical brief
  and bounded ledger metadata, not raw prompts, raw responses, duplicate post
  bodies, or unvalidated generated text. Published-generation provenance follows
  its source thread. Unpublished terminal attempts expire after 90 days;
  unresolved `dead`/`review_required` evidence remains through resolution and
  then for 90 quiet days.
- **Failure and operations.** Missing credentials, global/per-thread pause,
  budget exhaustion, provider failure, source staleness, validation failure, or
  moderation never replaces the last safe publication. The minutely worker,
  budget/recovery commands, safe feature pins, and data-preserving rollback are
  specified in `docs/runbooks/thread_intelligence.md`.

## 7. User Stories & Key Flows

### 7.1 User stories (by persona, priority order)

**Guest**

- As a guest, I want to read any board and thread without an account, so that I can judge whether the community is worth joining.
- As a guest, I want it to be obvious how to join and what I'm missing, so that signing up feels worthwhile rather than like a wall.
- As a guest who clicks reply, I want a clear in-context prompt to log in or sign up, so that I'm not confused about why I can't type.

**User**

- As a member, I want to start a thread in a board, so that I can begin a discussion.
- As a member, I want to reply to a thread, so that I can participate.
- As a member, I want to quote a specific post, so that my reply has context.
- As a member, I want to react to posts, so that I can respond lightly without a full reply.
- As a member, I want to star and subscribe to threads, so that I can find them again and get notified of replies.
- As a member, I want to edit or delete my own posts, so that I can fix mistakes.
- As a member, I want to see what's unread, so that I can catch up efficiently.
- As a member, I want a profile with my history and identity, so that I build a reputation.
- As a member, I want to DM another member, so that I can talk privately.

**Moderator**

- As a moderator of a board, I want to pin, lock, and move threads, so that I can keep the board organised.
- As a moderator, I want to review reported posts in a queue, so that I can act on problems quickly.
- As a moderator, I want to delete posts and see an audit trail, so that moderation is accountable.

**Admin**

- As an admin, I want to create and reorder categories and boards, so that I can shape the community.
- As an admin, I want to assign roles and per-board moderators, so that I can delegate.
- As an admin, I want to brand the install (name, colors), so that it's *our* community, not "RetroBoards".

### 7.2 Key flows

1. **First visit (guest).** Land on a board (deep link from search or home) → read threads and posts freely → top bar shows Guest + Log in/Sign up; conversation shows a join-bar instead of a composer → clicking reply/react/New Topic prompts sign-up.
2. **Register & first post.** Sign up (email + password) → logged in immediately → identity appears top-right, composer replaces the join-bar → type a reply → Enter sends → post appears, post count increments.
3. **Reply with quote.** Choose Quote on a post to insert an attributed excerpt and a link to the source. The Markdown keeps the link in drafts. When a reply is published or edited, its first live quote source in the same topic becomes `parent_post_id`. Removing the quote clears that reference. The source link resolves the reader's current page through the ordinary topic read gate.
4. **Start a topic.** New Topic → title + body editor → choose board (defaults to current) → submit → new thread created, becomes the OP, lands in the inbox at top.
5. **Moderate a report.** Member reports a post with a reason → it enters the reports queue → a board moderator reviews → deletes the post (soft) and/or locks the thread → action recorded in the moderation log; reporter optionally notified.

## 8. Data Model & MySQL Schema

### 8.1 Entity overview

Core entities and relationships:

- A **category** has many **boards**; a **board** has many **threads**; a **thread** has many **posts**.
- A **user** authors threads and posts, owns **reactions**, **stars/subscriptions** (`thread_user`), **notifications**, and **DM** participation.
- **board_moderators** grants a user scoped moderation on a board.
- **conversations** (+ participants + messages) model DMs separately from boards.
- **reports** and **moderation_log** support accountable moderation.
- Counters (`post_count`, `reply_count`, `thread_count`, `last_post_*`) are **denormalised** for cheap reads and updated on write (in a transaction or via triggers/app logic). Unread is derived from the per-thread cursor `thread_user.last_read_post_id` (DECISIONS §3 #3) by comparing that post's `(created_at, id)` with the thread's `(last_post_at, last_post_id)`, so split/merge/import ID skew cannot move a reader backwards; a thread with no `thread_user` row is unread only if its last activity is after `settings.engagement_cutover_at`.

Conventions: InnoDB, `utf8mb4`, `BIGINT UNSIGNED` surrogate keys, UTC `DATETIME`, soft-deletes where history matters. Lengths/types below are sensible starting points, not final.

### 8.2 Schema (DDL)

```sql
-- USERS ---------------------------------------------------------------
CREATE TABLE users (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  username        VARCHAR(32)     NOT NULL,
  email           VARCHAR(255)    NOT NULL,
  password_hash   VARCHAR(255)    NULL,                -- Argon2id / bcrypt; NULLable — OAuth-only accounts may have none (SCHEMA §7 #2)
  display_name    VARCHAR(64)     NULL,
  role            ENUM('user','moderator','admin') NOT NULL DEFAULT 'user', -- value 'user' per DECISIONS §4 (was 'member'); see SCHEMA.md
  title           VARCHAR(64)     NULL,                -- rank/title, e.g. "Veteran"
  signature       TEXT            NULL,
  location        VARCHAR(64)     NULL,
  avatar_path     VARCHAR(255)    NULL,
  post_count      INT UNSIGNED    NOT NULL DEFAULT 0,  -- denormalised
  reputation      INT             NOT NULL DEFAULT 0,
  status          ENUM('active','suspended','banned') NOT NULL DEFAULT 'active',
  email_verified_at DATETIME      NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at    DATETIME        NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_last_seen (last_seen_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- CATEGORIES & BOARDS -------------------------------------------------
CREATE TABLE categories (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(64)     NOT NULL,
  position    INT             NOT NULL DEFAULT 0,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE boards (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_id   BIGINT UNSIGNED NOT NULL,
  slug          VARCHAR(64)     NOT NULL,              -- the #channel handle
  name          VARCHAR(80)     NOT NULL,
  description   VARCHAR(255)    NULL,
  position      INT             NOT NULL DEFAULT 0,
  post_min_role ENUM('user','moderator','admin') NOT NULL DEFAULT 'user', -- role vocabulary standardised on 'user' (DECISIONS §4)
  is_archived   TINYINT(1)      NOT NULL DEFAULT 0,
  thread_count  INT UNSIGNED    NOT NULL DEFAULT 0,    -- denormalised
  post_count    INT UNSIGNED    NOT NULL DEFAULT 0,    -- denormalised
  last_thread_id BIGINT UNSIGNED NULL,
  last_post_at  DATETIME        NULL,
  created_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_boards_slug (slug),
  KEY idx_boards_cat_pos (category_id, position),
  CONSTRAINT fk_boards_category FOREIGN KEY (category_id) REFERENCES categories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE board_moderators (
  board_id  BIGINT UNSIGNED NOT NULL,
  user_id   BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (board_id, user_id),
  CONSTRAINT fk_bmod_board FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE,
  CONSTRAINT fk_bmod_user  FOREIGN KEY (user_id)  REFERENCES users(id)  ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- THREADS & POSTS -----------------------------------------------------
CREATE TABLE threads (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  board_id         BIGINT UNSIGNED NOT NULL,
  user_id          BIGINT UNSIGNED NOT NULL,           -- author of the OP
  title            VARCHAR(160)    NOT NULL,
  slug             VARCHAR(180)    NOT NULL,
  is_pinned        TINYINT(1)      NOT NULL DEFAULT 0,
  is_locked        TINYINT(1)      NOT NULL DEFAULT 0,
  is_deleted       TINYINT(1)      NOT NULL DEFAULT 0,
  reply_count      INT UNSIGNED    NOT NULL DEFAULT 0, -- denormalised (excludes OP)
  view_count       INT UNSIGNED    NOT NULL DEFAULT 0,
  last_post_id     BIGINT UNSIGNED NULL,
  last_post_user_id BIGINT UNSIGNED NULL,
  last_post_at     DATETIME        NULL,
  created_at       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_threads_inbox (board_id, is_pinned DESC, last_post_at DESC),
  KEY idx_threads_author (user_id),
  CONSTRAINT fk_threads_board FOREIGN KEY (board_id) REFERENCES boards(id),
  CONSTRAINT fk_threads_user  FOREIGN KEY (user_id)  REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE posts (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  thread_id      BIGINT UNSIGNED NOT NULL,
  user_id        BIGINT UNSIGNED NOT NULL,
  parent_post_id BIGINT UNSIGNED NULL,                 -- quote/reply target
  body           MEDIUMTEXT      NOT NULL,             -- raw Markdown (canonical; DECISIONS §3 #2)
  body_html      MEDIUMTEXT      NULL,                 -- sanitised render cache
  is_op          TINYINT(1)      NOT NULL DEFAULT 0,
  is_deleted     TINYINT(1)      NOT NULL DEFAULT 0,
  created_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  edited_at      DATETIME        NULL,
  edited_by      BIGINT UNSIGNED NULL,
  deleted_by     BIGINT UNSIGNED NULL,
  ip             VARBINARY(16)   NULL,                 -- author IP (DECISIONS §4 #5; ban-evasion); built Phase 2 — SCHEMA §7 #10
  PRIMARY KEY (id),
  KEY idx_posts_thread (thread_id, created_at),
  KEY idx_posts_author (user_id),
  FULLTEXT KEY ft_posts_body (body),                   -- v1 search
  CONSTRAINT fk_posts_thread FOREIGN KEY (thread_id) REFERENCES threads(id),
  CONSTRAINT fk_posts_user   FOREIGN KEY (user_id)   REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ENGAGEMENT ----------------------------------------------------------
CREATE TABLE reactions (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  post_id    BIGINT UNSIGNED NOT NULL,
  user_id    BIGINT UNSIGNED NOT NULL,
  emoji      VARCHAR(16)     NOT NULL,
  created_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reaction (post_id, user_id, emoji),
  CONSTRAINT fk_react_post FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
  CONSTRAINT fk_react_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- per-user thread state: read position, star, subscribe
CREATE TABLE thread_user (
  user_id           BIGINT UNSIGNED NOT NULL,
  thread_id         BIGINT UNSIGNED NOT NULL,
  last_read_post_id BIGINT UNSIGNED NULL,              -- cursor identity; unread compares its post's (created_at, id) with the thread's (last_post_at, last_post_id)
  is_starred        TINYINT(1)      NOT NULL DEFAULT 0,
  -- is_subscribed dropped — superseded by the `subscriptions` table (SCHEMA §7 #4; see §8.3)
  PRIMARY KEY (user_id, thread_id),
  KEY idx_tu_starred (user_id, is_starred),
  CONSTRAINT fk_tu_user   FOREIGN KEY (user_id)   REFERENCES users(id)   ON DELETE CASCADE,
  CONSTRAINT fk_tu_thread FOREIGN KEY (thread_id) REFERENCES threads(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- DIRECT MESSAGES -----------------------------------------------------
CREATE TABLE conversations (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_message_at DATETIME        NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE conversation_participants (
  conversation_id      BIGINT UNSIGNED NOT NULL,
  user_id              BIGINT UNSIGNED NOT NULL,
  last_read_message_id BIGINT UNSIGNED NULL,
  PRIMARY KEY (conversation_id, user_id),
  CONSTRAINT fk_cp_conv FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  CONSTRAINT fk_cp_user FOREIGN KEY (user_id)         REFERENCES users(id)         ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE dm_messages (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  conversation_id BIGINT UNSIGNED NOT NULL,
  user_id         BIGINT UNSIGNED NOT NULL,
  body            TEXT            NOT NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_dm_conv (conversation_id, created_at),
  CONSTRAINT fk_dm_conv FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  CONSTRAINT fk_dm_user FOREIGN KEY (user_id)         REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- NOTIFICATIONS, REPORTS, MODERATION ----------------------------------
CREATE TABLE notifications (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id         BIGINT UNSIGNED NOT NULL,            -- recipient
  type            ENUM('reply','mention','reaction','dm','mod','new_post','new_thread','follow','badge','solved','announcement') NOT NULL, -- canonical column 'type' (not 'kind'); full union incl. 'announcement' (admin broadcast/system) — see SCHEMA.md §7 #13
  actor_id        BIGINT UNSIGNED NULL,
  thread_id       BIGINT UNSIGNED NULL,
  post_id         BIGINT UNSIGNED NULL,
  conversation_id BIGINT UNSIGNED NULL,
  is_read         TINYINT(1)      NOT NULL DEFAULT 0,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notif_user (user_id, is_read, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE reports (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  reporter_id BIGINT UNSIGNED NOT NULL,
  post_id     BIGINT UNSIGNED NOT NULL,
  reason      VARCHAR(255)    NULL,
  status      ENUM('open','triaged','resolved','dismissed') NOT NULL DEFAULT 'open', -- 'triaged' added per SCHEMA §7 #5 (+ derived reason_code)
  handled_by  BIGINT UNSIGNED NULL,
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at DATETIME        NULL,
  PRIMARY KEY (id),
  KEY idx_reports_status (status, created_at),
  CONSTRAINT fk_report_post FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE moderation_log (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor_id    BIGINT UNSIGNED NULL,                    -- NULL = system/automated action (SCHEMA §7 #6)
  action      VARCHAR(40)     NOT NULL,                -- pin, lock, delete_post, ban, ...
  target_type ENUM('thread','post','user','board','category','setting') NOT NULL, -- widened per SCHEMA §7 #8
  target_id   BIGINT UNSIGNED NOT NULL,
  reason      VARCHAR(255)    NULL,
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_modlog_target (target_type, target_id),
  KEY idx_modlog_actor (actor_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

> **Session handling.** RetroBoards uses opaque-token sessions backed by a **`sessions` table** (the hashed cookie token as the id, a per-session CSRF secret, device list, and revocation), which **ships in Phase 1** (DECISIONS §5 #9; canonical DDL in SCHEMA.md §1; migration `0005` in PHASE_1_MIGRATIONS). It powers "log out everywhere" and device management. The member security-activity view remains a separate open requirement in proposed [ADR 0035](docs/adr/0035-member-settings-completion-carryovers.md); session rows do not establish event-history coverage. Cookies are `HttpOnly`, `Secure`, `SameSite=Lax`, and login mints a fresh token and CSRF secret. A session has a fixed absolute lifetime (`SESSION_LIFETIME_DAYS`, default 30 days from sign-in) that activity does not extend, and there is **no idle timeout**; `last_seen_at` only feeds the device list. **Guests have no row anywhere** — a guest is simply a request without a valid session.

### 8.3 Additions (v0.2 — folded-in features)

```sql
-- Subscriptions: notify me about a thread or a whole board.
-- Supersedes thread_user.is_subscribed; supports per-channel (in-app / email) toggles.
CREATE TABLE subscriptions (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id        BIGINT UNSIGNED NOT NULL,
  target_type    ENUM('board','thread') NOT NULL,
  target_id      BIGINT UNSIGNED NOT NULL,
  email_enabled  TINYINT(1) NOT NULL DEFAULT 1,
  in_app_enabled TINYINT(1) NOT NULL DEFAULT 1,
  frequency      ENUM('instant','daily','off') NOT NULL DEFAULT 'instant',  -- a thread setting overrides its board
  created_at     DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sub (user_id, target_type, target_id),
  KEY idx_sub_target (target_type, target_id),
  CONSTRAINT fk_sub_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

Changes to the existing schema:

| Table | Change | Why |
|---|---|---|
| `threads` | Add `FULLTEXT KEY ft_threads_title (title)` | Global search over titles (§6.9); `posts` already has `ft_posts_body`. |
| `notifications` | Canonical column is **`type`** (not `kind`) and read-state is **`is_read`** (not `read_at`); enum reconciled to the full union `('reply','mention','reaction','dm','mod','new_post','new_thread','follow','badge','solved','announcement')` in §8.2 / **SCHEMA.md**. | Drives the notification list + unread badge (§6.10); `announcement` powers admin broadcasts (Phase 2). |
| `users` | Add `onboarded_at DATETIME NULL` | Product-tour completion, cross-device (§6.17). |
| `users` | `reputation` (already present) = denormalised count of reactions received (§6.16) | Maintained on reaction add/remove and post delete/restore. |
| `users` | `timezone VARCHAR(64) NULL`, `digest_hour TINYINT NULL` (0–23 local), `last_daily_digest_at DATETIME NULL` | Timezone-aware daily digests + watermark so a digest is never duplicated or empty (ADMIN.md §7.6). |
| `email_deliveries` | **new table** (ADMIN.md §10) | Per-send delivery log (statuses + errors) for the activity view + CSV export. |
| `thread_user` | `is_subscribed` **superseded** by `subscriptions` | Migrate existing thread subscriptions in; keep `is_starred` + `last_read_post_id`. |
| Presence | **No new table** — "online" derived from `users.last_seen_at` within a configurable window (§6.15). | |

> Notification-email **suppressions** live in `email_suppressions` (ADMIN.md §10).

## 9. Architecture

### 9.1 Stack & shape

- **PHP 8.x** application, **MySQL 8 / MariaDB** database, behind Apache or nginx. Targets a standard LAMP-style host.
- **Server-rendered first.** Every view is a real URL (§5.3) returning complete HTML. JavaScript is a progressive enhancement, never a requirement for reading or posting.
- **Data access via PDO** with prepared statements exclusively. A thin model/repository layer per entity; no ORM required for v1.
- **Framework: vanilla PHP + a micro-router** — no Slim/Laravel (resolved, DECISIONS §3 #1 [Henry]: portable, own-every-line, runs on any VPS). The design assumes a small front controller.

### 9.2 Request lifecycle

```
Request → public/index.php (front controller)
        → Router (maps method + path to a Controller action)
        → Controller (auth/permission checks, validates input)
        → Model/Repository (PDO prepared statements)
        → View (PHP template partials) → HTML response
```

State-changing requests (POST) are CSRF-protected, perform the write inside a transaction (including denormalised counter updates), then redirect (PRG pattern) or return JSON for the enhanced path.

### 9.3 The mockup *is* the view layer

The hybrid prototype (once the Phase 0 mockup is built — §13) maps one-to-one onto server templates: reuse `app.css` as-is and split `app.html` into partials:

| Mockup region | Server template/partial | Data it needs |
|---|---|---|
| Top bar + identity | `layout.php` / `partials/topbar.php` | route, current user (or guest), unread total, pane preferences |
| Board rail | `partials/sidebar.php` | directory routes, personal organization, policy-listed categories → boards, bulk unread counts, public presence |
| Board Index / Inbox / Search / Compose | `home.php` / `inbox.php` / `search.php` / `compose.php` | each route's server-owned query state and view model |
| Inbox preview | `partials/inbox_preview.php` | bounded read-gated topic sample + canonical link |
| Canonical conversation | `thread.php` + thread partials | thread + posts + authors + reactions |
| One message | `partials/post.php` | post + author + reactions |
| Composer / join-bar | `partials/composer.php` | auth state, target thread |

The current client-side JS (channel switching, opening threads, filters, send) becomes the **enhancement layer**: it calls small JSON endpoints and patches the DOM. With JS disabled, the same actions work via plain links and form POSTs.

### 9.4 Internal JSON endpoints (enhancement path)

Most routes below are ordinary HTML pages and form POSTs; react and star (like the read-state, follow and onboarding POSTs) also answer JSON when the request asks for it, and the dedicated JSON endpoints close the list (the enhancement path in §9.6).

```
GET  /c/{slug}?page=n           → thread list (HTML fragment or JSON)
GET  /t/{id}?page=n             → posts page
POST /threads                   → create thread          (auth)
POST /t/{id}/reply              → create post            (auth)
POST /posts/{id}/edit           → edit own post          (auth/owner)
POST /posts/{id}/delete         → soft delete            (owner or mod)
POST /posts/{id}/react          → toggle reaction        (auth)
POST /t/{id}/star               → toggle star            (auth)
POST /t/{id}/subscribe          → toggle subscription    (auth)
POST /posts/{id}/report         → file a report          (auth)
POST /mod/t/{id}/pin|lock|move  → moderation             (mod/admin)
GET  /notifications             → full notification page (auth)
GET  /notifications/bell        → JSON unread + DM-unread counts + recent items (auth, polled)
GET  /presence?format=json      → JSON who's-online roster (polled)
POST /messages/{id}/poll        → JSON new DM messages     (auth, polled)
POST /composer/preview          → JSON server-rendered preview (auth)
```

### 9.5 Post rendering & sanitisation

Content is stored as canonical **Markdown** in `body`; `body_html` is only a cached, **sanitised** derivative (no raw HTML or scripts). Posts, direct messages, post revisions, and living briefs use the same server renderer and allowlist. Every member-facing body and composer preview uses the shared `.formatted-content` presentation contract: long text and code stay contained, ordinary images scale within the body, custom emoji remains inline, and wide tables live in a keyboard-focusable horizontal scroll region. The allowlist retains only renderer-owned semantics needed for faithful output — ordered-list starts, fenced-code language classes, table-cell alignment, and the exact scroll-region wrapper — while stripping those attributes from unrelated markup.

Missing or blank cached HTML is rendered from canonical Markdown in memory on read so content remains available without mutating a GET request. Operators can inspect or rebuild all Markdown-derived caches in bounded, idempotent batches with `php bin/console repair:render-cache --dry-run` and `php bin/console repair:render-cache`; see `docs/runbooks/render_cache.md`. Spoilers use canonical `||spoiler||` syntax. @mention **links** render through this pipeline, but **mention notification rows are created once at submit** (inside the write transaction, §9.6) — never during a read or repair.

### 9.6 Search, notifications & realtime (v0.2)

- **Search.** `GET /search?q=&scope=&order=` calls the replaceable `SearchService::search(SearchQuery $query, ?User $viewer)` seam (DECISIONS §2; `MysqlSearchService`): one `UNION ALL` FULLTEXT `MATCH … AGAINST` over `threads.title` and non-OP `posts.body`, scope `everything|topics|replies|mine`, order `relevance|newest`, up to 20 results with escaped snippets. The read gate is applied inside the service (guests: public boards; members: also private boards they belong to; admins: all). A tag-scoped search intersects up to five enabled public tags on listed, tag-enabled boards for both titles and replies (ADR 0062). The server-rendered form needs at least 3 characters; there is no client-side search-as-you-type.
- **Notification fan-out.** On post insert, **inside the write transaction**, look up subscribers of the thread and its board (`subscriptions`), exclude the author, and insert `notifications` rows. For subscribers with `email_enabled`, enqueue one transactional email per recipient with `idempotency_key = post_id + ':' + user_id`, skipping suppressed addresses (ADMIN.md §7). App-layer fan-out is chosen over DB triggers for portability (§14).
- **Realtime delivery.** The bell's unread badge and the who's-online roster update via **short-polling** in v1 (SSE later if needed — DECISIONS §3 #4): `GET /notifications/bell` (JSON unread + DM-unread counts) and `GET /presence?format=json` every 60s, and an open DM conversation polls `POST /messages/{id}/poll` every 20s. The bell links to the full `GET /notifications` page; the last-20 dropdown is not built (proposed ADR 0035). No WebSocket dependency for v1.
- **Presence.** A cheap `last_seen_at` heartbeat on authenticated requests; "online" = within a configurable window. The who's-online list is a filtered read, gated by each user's presence-privacy setting.

## 10. Permissions Matrix

"Mod" = a moderator **on boards they are assigned to** (via `board_moderators`): moderation checks allow an admin anywhere or an assigned moderator on that board (DECISIONS §4 #9). The global `users.role='moderator'` grants no board moderation by itself — only staff exemptions (anti-abuse scoring, the edit window, new-user upload/DM limits) and `post_min_role='moderator'` boards; wider scope exists only as a custom-role grant honoured under `CAPABILITIES_MODE=enforce`. Admin can do everything; account state still beats role.

| Action | Guest | User | Mod (scoped) | Admin |
|---|:--:|:--:|:--:|:--:|
| Read public boards & threads | ✓ | ✓ | ✓ | ✓ |
| Register / log in | ✓ | — | — | — |
| Create thread / reply | — | ✓ | ✓ | ✓ |
| React / star / subscribe | — | ✓ | ✓ | ✓ |
| Edit / delete **own** post | — | ✓ | ✓ | ✓ |
| Send direct messages | — | ✓ | ✓ | ✓ |
| Report a post | — | ✓ | ✓ | ✓ |
| Pin / lock / move thread | — | — | ✓ (own boards) | ✓ |
| Delete **any** post (soft) | — | — | ✓ (own boards) | ✓ |
| Handle reports queue | — | — | ✓ (own boards) | ✓ |
| Ban / suspend user | — | — | — (warn only; board-scoped suspension deferred, ADR 0021 #4) | ✓ |
| Assign board moderators | — | — | — | ✓ |
| Create / edit boards & categories | — | — | — | ✓ |
| Site settings & branding | — | — | — | ✓ |
| Assign global roles | — | — | — | ✓ |

## 11. Non-Functional Requirements

**Security (P0).**

- All queries use **PDO prepared statements** — no string-built SQL.
- Passwords hashed with `password_hash()` (Argon2id preferred, bcrypt fallback). Never store or log plaintext.
- **CSRF tokens** on every state-changing form/endpoint.
- Output escaping with `htmlspecialchars()` by default; post HTML passes an **allowlist sanitiser**.
- Session cookies: `HttpOnly`, `Secure`, `SameSite=Lax`; rotate on login; fixed absolute lifetime (`SESSION_LIFETIME_DAYS`, default 30 days, not extended by activity); no idle timeout.
- **Rate limiting** on login, registration, and posting. Email verification is a soft signal (account recovery and the welcome badge) and does **not** gate posting; first-post spam is curbed by rate limits, anti-abuse new-user limits, and optional per-board approval. A verification-required posting gate is deferred (ADR 0021 #3).
- Security headers: HSTS, a strict **Content-Security-Policy**, `X-Content-Type-Options`, `Referrer-Policy`.
- Uploads (later) validated by type/size and served from a non-executable path.

**Performance (P0/P1).** Indexes per §8; pagination on all lists; denormalised counters updated transactionally; batch author/reaction lookups to avoid N+1; cache rendered `body_html`; static assets cacheable / CDN-friendly.

**Accessibility (P1).** Semantic HTML and ARIA landmarks for the three panes; full keyboard navigation; focus management for the drawer and account menu; WCAG AA contrast (theme tokens already chosen with this in mind); honour `prefers-reduced-motion`.

**Responsive (P0).** One-column layout ≤ 860px (drawer sidebar, one slim header, ADR 0077). From 861px, lists normally use up to 1000px. Discussion and board lists can grow to 40rem at enlarged text sizes. Topics, conversations and writing pages remain bounded at 780px. Collapse the board rail first, then switch to a single reading pane or compact settings navigation as available space requires. Settings and Messages use the drawer at 861–1199px with scripts. Use the header link to reach the board list without scripts in constrained layouts. Preserve the saved rail choice (ADR 0078).

**SEO (P1).** Server-rendered, crawlable; semantic URLs; per-thread `<title>`, meta description, and OpenGraph; `sitemap.xml`; canonical URLs; fully readable without JavaScript. (Forums live and die by search traffic — this matters.)

**Privacy (P1).** Minimal PII (email only required); self-service password reset, account export, and deletion; no third-party trackers by default.

**Observability (P1).** Structured error logging; basic request/DB metrics; a health endpoint.

## 12. Success Metrics

**Leading indicators** (days–weeks):

- **Activation:** % of new registrations that make a first post; **time-to-first-post**.
- **Guest → member conversion:** % of guest sessions that register.
- **Engagement:** weekly active posters; posts per active member; % of new threads that get a reply within 24h.
- **Learnability:** in a moderated usability test, % who complete "read a thread and post a reply" unaided, and time-on-task. (Directly measures Goal 1.)

**Lagging indicators** (weeks–months):

- **Retention:** D7 / D30 returning-member rate; returning-poster rate.
- **Health:** reports per 1,000 posts; median time to resolve reports.
- **Sentiment:** qualitative feedback / NPS.

Targets are set after a baseline (the install is new). Use a "success" and a "stretch" threshold for each, and record the measurement method when instrumentation lands.

## 13. Roadmap & Phasing

**Delivery record:** the seven phase plans (`PHASE_1_PLAN.md` … `PHASE_7_PLAN.md`) defined the release-train scope and gates. They, the Phase 1–4 history, and the retired `PHASE_5_STATUS.md` are archived, unmaintained, in `docs/history/`. There is no single current-status ledger: availability is `FeatureFlags::DEFAULTS` plus each feature's runbook, open carryovers are ADRs in `docs/adr/`, and what shipped is in `CHANGELOG.md`. The Phase 1–3 bullets and the §13.1 crosswalk in the original 2026-06 roadmap were planning snapshots and are superseded by those records.

| Delivery phase | Focus | Current status |
|---|---|---|
| 1 | MVP backend | Complete; acceptance evidence is indexed in `docs/history/PHASE_1-4_HISTORY.md`. |
| 2 | Community essentials | Complete; acceptance and carryovers are recorded in `docs/history/PHASE_1-4_HISTORY.md`. |
| 3 | Polish, trust & scale | Complete with explicit deferrals; see Phase 3 history and ADR 0002. |
| 4 | Advanced community & content | Gate A accepted; Thread Intelligence follow-on accepted; remaining carryovers are recorded in ADRs 0003/0019. |
| 5 | Ecosystem, identity & governance | Gate A accepted and default-on (ADRs 0017/0018); Gate B remains reserved. Status through 2026-09-20 is in the archived `docs/history/PHASE_5_STATUS.md`. |
| 6 | Realtime & scale | Capacity-triggered; not started. Entry gates and triggers are in the archived `docs/history/PHASE_6_PLAN.md`. |
| 7 | Platform expansion | Future strategy-gated phase; not started. Scope and decisions are in the archived `docs/history/PHASE_7_PLAN.md`. |

P0–P3 remain priority tiers, orthogonal to delivery phases (DECISIONS §2). The current completion-evidence policy remains binding: behavior must be enforced and tested; UI-visible work also needs browser evidence. Release validation follows ADR 0051: one final PHP suite for application changes, affected asset/Worker checks, focused UI evidence and exact production verification; broad hosted regression is optional.

### 13.1 Original strategic crosswalk

The initial 2026-06 crosswalk translated an adjacent project's feature sequence into RetroBoards' first three delivery phases. It is retained only as historical rationale; the seven phase plans above supersede its assignments and status. Composer-specific delivery details remain in `COMPOSER.md` §17, and the v1 boundary remains defined in DECISIONS §7.

## 14. Decision records

The original product-question register is consolidated in
[DECISIONS.md](DECISIONS.md) §§3–8, which records both the selected behavior
and the original delivery timing. New product choices belong in a dated ADR;
Phase 6 and 7 strategy decisions remain in their respective delivery plans.
This document has no separate decision backlog.

## 15. Glossary

- **Board (`#channel`)** — a topic area users post threads into.
- **Category** — an ordered, collapsible grouping of boards in the sidebar.
- **Thread / Topic** — a titled discussion; its first post is the **OP**.
- **Post / Reply / Message** — one entry in a thread.
- **OP** — original post (and, by extension, its author).
- **Reaction** — an emoji response to a post.
- **Star** — a personal bookmark on a thread (powers the Starred filter).
- **Subscription** — opt-in notifications for a thread's new posts.
- **Presence** — whether a user is currently active (online dot).
- **Postbit** — the user-info panel attached to a post (avatar, rank, join date, post count) — terminology from the retro tribute.
- **Join-bar** — the guest's read-only prompt that replaces the composer.

## 16. Changelog

| Version | Date | Notes |
|---|---|---|
| v0.22 | 2026-12-23 | The slimmer computer layout (ADR 0078): one 56px header, one line for a page's name and tools, a rail without the header's routes or a roster of its own, the directory's two menus, one link per row at every width, and the widths of lists and topics. |
| v0.21 | 2026-12-22 | The slimmer phone layout (ADR 0077): the two-row header that keeps its sections, New in it at every width, the side menu, the Subjects menu, the order on the directory's title line, one tap target per row, and no floating button. |
| v0.20 | 2026-09-25 | Corrected drift against the shipped code: sessions have a fixed 30-day absolute lifetime and no idle timeout; unread compares the cursor post's `(created_at, id)` tuple; the global `moderator` role grants no board moderation and ban/suspend is admin-only (board scope deferred, ADR 0021); email verification is a soft signal that does not gate posting; search is `SearchService::search(SearchQuery, ?User)` with a 3-character minimum and no board scope; notification polling uses `/notifications/bell`; DM conversations live at `/messages/{id}`. §2 now defines P3, and §6.8 notes that group DMs shipped (ADR 0022). Phase plans and `PHASE_5_STATUS.md` are cited at their `docs/history/` archive. |
| v0.19 | 2026-09-23 | Consolidated stale status and decision material. The feature catalogue and original roadmap are explicitly historical planning records; the delivery table now points to the seven phase records. Removed the duplicate original-question register in favor of DECISIONS and ADRs. |
| v0.18 | 2026-09-12 | §6.15 presence marked Live and corrected: the four shipped rows were still listed "Planned", the roster is split into here-now and stepped-away against two configured windows, the rail badge counts here-now only, and one rule ladder (flag → status → presence toggle → profile visibility → recency → blocks) now serves the rail, the roll, the JSON feed and the profile dot. Added the deferred member-directory row. See ADR 0031. |
| v0.17 | 2026-08-27 | Adopted the approved member-surface ownership model: `/` is place, `/inbox` is attention, Search and Compose are top-level routes, cross-surface travel moved to the topbar, and the shared rail now owns only boards plus public presence. Preserved `/feed` as a separate personalized Following surface in secondary identity navigation and bounded the Inbox preview beneath canonical topics. |
| v0.16 | 2026-08-02 | Clarified the shell and URL roles for the Forum Index, personalized Inbox, board topic list, and canonical conversation. Board topic lists now have a fixed pinned-then-activity order; Newest and Unanswered are Inbox filters. |
| v0.15 | 2026-07-14 | Adopted the imported Imladris system as a generated, allowlisted runtime foundation beneath the application compatibility layer; documented preview/runtime exclusions, cascade ownership, self-hosted fonts, and the production-baseline drift gate that prevents newer forum/composer surfaces from silently outrunning design parity. |
| v0.14 | 2026-07-14 | Unified post, DM, preview, revision, and living-brief rendering around canonical Markdown plus a shared responsive presentation contract; documented safe semantic attributes, read-time fallback for missing derived HTML, and the idempotent render-cache repair path. Corrected spoiler syntax to the shipped `||spoiler||` form. |
| v0.13 | 2026-07-12 | Added §6.19 for the Thread Intelligence member, curator, processor, provenance, retention, failure, and operator contracts; later reconciled the completed evidence package and joint default-on graduation of `community_memory` and `automated_context`, with independent rollback pins. |
| v0.12 | 2026-06-26 | **Cross-doc review fixes.** §8.2/§8.3 added `'announcement'` to the `notifications` enum (admin broadcast/system — SCHEMA §7 #13); §8.2 rewrote the session-handling note — the `sessions` table **ships in Phase 1** (canonical DDL in SCHEMA §1), not an optional "add if needed"; §1 + §9.3 stopped describing the mockup files as already existing (they are Phase 0 artifacts, not yet created — matching §6/§13); §13.1 clarified composer phasing — Phase 1 ships the no-JS Markdown box, Phase 2 adds @mentions/DM, the unified rich composer is Phase 3 (COMPOSER §17.1 / PHASE_3_PLAN). |
| v0.11 | 2026-06-26 | **Stale-decision wording pass.** Reworded settled-but-still-"open" areas to match DECISIONS: **§9.1** framework is now stated as resolved — **vanilla PHP + micro-router**, no Slim/Laravel (§3 #1) — not an open question; **§9.5 + §8.2** markup is **Markdown canonical** (hybrid live-Markdown — §3 #2, COMPOSER.md), dropping the "Markdown vs BBCode" / "raw (Markdown/BBCode)" references; **§9.5** @mention notification rows are created **once at submit** (write-transaction, §9.6), with only the link rendered at render time; **§9.6** (and the §6.10 bell / §6.15 presence echoes) realtime is **short-polling v1**, SSE later (§3 #4), not an undecided "SSE or short-polling (§14)"; **§6.5** attachment storage is **resolved** (local-disk non-exec behind a storage interface, 5MB, png/jpg/webp/gif — §6 #6) with only the build deferred to Phase 3; **§13** Phase 3 "drafts" narrowed to **server-side draft sync** (localStorage drafts are Phase 1–2). Added the missing **`posts.ip`** column (`VARBINARY(16) NULL`) to the §8.2 DDL (DECISIONS §4 #5; SCHEMA §7 #10). No scope changes. |
| v0.10 | 2026-06-26 | **Status-truth pass (nothing is built yet).** Reset every §6 Feature-Catalog status to `Planned` (35 `Done (mockup)` + 2 `Live` rows); reset the §13 Phase 1 roadmap items from **Live** to **Planned**; corrected Phase 0 from "✅ Done" to "Not started" (the `app.html`/`styles.css` mockup artifacts do not exist); reworded the "core forum flow is now live end-to-end" claim to "not yet built"; relabeled the §13 "Phase 1 completion evidence / Live slice" table as **target** evidence. No feature/scope changes. |
| v0.9 | 2026-06-26 | Consistency pass: added **P3** to the §6 priority legend (it was P0/P1/P2 only, yet P3 is used for 2FA/appeals — DECISIONS §2/§7); aligned the §6.6 **OAuth** priority to **P1** to match USER §2.1 and "locked for v1" (was P2 "optional later"; delivery stays Phase 2); bumped the stale header (was v0.7, behind its own v0.8 row). |
| v0.8 | 2026-06-26 | Cross-doc consistency pass. **§13/§13.1:** aligned Phase 2 scope with DECISIONS §7 + COMMUNITY §14.1 + the Phase 2 plan — follows, the fixed badge set, accepted/"solved" answers, cosmetic titles, and the all-time leaderboard ship in **Phase 2**; only time-windowed leaderboards/custom badges/custom roles defer (Phase 4+). Relabeled the §13 delivery list from "P1…P7" to "Phase 1…7" (P-numbers are priority tiers, not phases — DECISIONS §2). **§6.16:** replaced the "rep input open — supports either" note with the resolution (Σ reactions received, no separate Like — DECISIONS §3 #15). **§8.2:** annotated the DDL to match SCHEMA §7 reconciliations (`password_hash` NULL #2, `reports.status` +`triaged` #5, `moderation_log.actor_id` NULL #6, `target_type` +`category`/`setting` #8, `thread_user.is_subscribed` dropped #4). |
| v0.7 | 2026-06-26 | Consistency pass: corrected the §6.5 emoji-picker note that still called `@username` autocomplete "out of scope" (mentions are P1 and composer-owned since v0.3 — see §6.10 / COMPOSER.md §6.1); clarified §13 that *baseline* auth/registration rate limiting + security headers are **Phase 1** (P0, §11) while the *configurable* anti-spam service is Phase 3; bumped the stale header (was "Draft v0.1 · 2026-06-21"). |
| v0.6 | 2026-06-25 | Consistency pass: moved presence and notification preferences into the §13 Phase 2 list to match §13.1 and the Phase 2 plan; added a delivery-phasing note crosswalking the three-phase roadmap to the seven delivery phases (PHASE_1 through PHASE_7). |
| v0.1 | 2026-06-19 | Initial draft. Captures the hybrid Slack/email direction, the logged-in/out experience, full feature catalog, data model + MySQL schema, architecture, permissions, NFRs, metrics, roadmap, and open questions. |
| v0.2 | 2026-06-19 | Folded in the adjacent project's 4-phase plan — mobile polish, global search (+ `threads.title`/`posts.body` FULLTEXT), Newest/Active/Unanswered sort tabs, quick-reply composer (drafts, optimistic send, Esc/Cmd-K), notifications + subscriptions, new-user product tour — translated to PHP/MySQL. Added presence/"who's online" and a simple Twitter-like reputation; confirmed private messaging in scope. New: §6.15–6.17, §8.3, §9.6, §13.1, open questions 12–15. |
| v0.3 | 2026-06-19 | Composer pass: **COMPOSER.md** added (the unified New Thread / Reply / DM input). Resolved markup (open Q2) = **hybrid live-Markdown**; promoted **@mentions** to P1 (composer-owned); reconciled `Cmd/Ctrl+K` (link inside the composer, search outside); pointed §6.5 at COMPOSER.md. The `attachments` table is defined in COMPOSER.md §16. |
| v0.4 | 2026-06-19 | Framework integration pass: formalized RetroBoards as a **Community Inbox** — Slack/email familiarity over durable forum topics. Added productivity-design-system guidance: tokenized, accessible, dense, Outlook-like triage with Slack-style conversational affordances. Clarified that external UI-library research informs component behavior and tokens, not a required React dependency. Composer library recommendation added to COMPOSER.md as a spike order: Milkdown first, Tiptap/ProseMirror fallback, CodeMirror-style live Markdown fallback. |
| v0.5 | 2026-06-19 | Notification-completeness pass (audited against an adjacent implementation): added **per-subscription frequency** (Instant/Daily/Off, thread overrides board), **timezone-aware daily digests** (`users.timezone`/`digest_hour`/`last_daily_digest_at` + digest template), **mark-all-read/clear**, and an **email delivery log** (`email_deliveries`). Deliverability ops (bounce/complaint webhooks, suppression cascade + recovery, `/unsubscribe` token page, CSV export, test send, digest preview) specced in ADMIN.md §7.6 / USER.md §4.6. |
