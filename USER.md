# RetroBoards — User Account, Preferences & Profile Design

**Status:** v0.16 · **Owner:** Henry (lakefrontdigital.io) · **Last updated:** 2026-12-23
**Companion to [PRODUCT_DESIGN.md](PRODUCT_DESIGN.md) and [ADMIN.md](ADMIN.md).** PRODUCT_DESIGN.md is the source of truth; ADMIN.md owns the operator surface; **this doc owns the member's own surface** — how a person signs in, configures their account, tailors their experience, and presents themselves. Same conventions (P0/P1/P2/P3; InnoDB / `utf8mb4`).

> Older phase assignments in this design are scope history, not a live status ledger. Current shipped capability is in `PRODUCT.md`, `FeatureFlags::DEFAULTS`, and the relevant runbook; open member carryovers are recorded in ADRs 0014 and 0035.

## Scope

In scope: **third-party login**, **account settings** (security, email/password, sessions, data), **user preferences** (theme, reading options, board organization, bookmarks, notifications, privacy), and **user profiles** (avatars, signatures, bio, title).

The community layer (reputation, marks of esteem, follows, feeds, and leaderboards) is owned by `COMMUNITY.md`; those features are no longer a future pass. This doc owns the member's individual account, preference, identity, and profile surfaces.

> **Naming:** **Resolved (v0.4): the role is "User"** across all docs (PRODUCT_DESIGN.md updated to match); "member" appears only casually in prose.

## Contents

1. Overview
2. Authentication & Third-Party Login
3. Account Settings
4. User Preferences
5. User Profiles
6. Key Flows
7. Data-Model Additions (delta to PRODUCT_DESIGN.md §8)
8. Roadmap Delta (user/account phasing)
9. Decision records
10. Changelog

---

## 1. Overview

The member surface has three jobs: **get you in** (low-friction, trustworthy authentication), **let you tune it** (settings and preferences that make the forum *yours*), and **let you show up** (a profile that builds identity). The guiding principle from PRODUCT_DESIGN.md applies throughout: familiar patterns, low friction, progressive disclosure. Account and profile changes are self-serve wherever safe; anything sensitive (email, password, deletion) is gated and verified.

## 2. Authentication & Third-Party Login

### 2.1 Methods

| Method | Priority | Status | Notes |
|---|---|---|---|
| Email + password | P0 | Live | Baseline; Argon2id hashing. |
| **Sign in with Google** | P1 | Live | OIDC. Email provided + verified. |
| **Sign in with Apple** | P1 | Live | OIDC. Private-relay email; name/email returned **only on first authorization**. |
| **Sign in with GitHub** | P1 | Live | OAuth2. Email may be private/unverified — must request `user:email` and check. |
| Passkeys / WebAuthn | P2 | Live | Modern passwordless; operator-reversible through the `passkeys` feature flag. |

Email/password remains available even when OAuth exists, so no member is locked to a provider.

### 2.2 OAuth architecture — pluggable providers

Third-party login is built as a **provider abstraction** (and slots into the auth-provider extension point in ADMIN.md §8.3, so new providers ship as config/plugins, not core forks). Each provider implements a small interface:

```
interface OAuthProvider {
  redirectUrl(state, pkceChallenge): string      // begin
  exchange(code, pkceVerifier): TokenSet          // code → tokens
  identity(TokenSet): {                            // normalised identity
    provider, provider_user_id, email, email_verified, display_name, avatar_url
  }
}
```

The core handles the shared mechanics (the `state` anti-CSRF param, **PKCE**, nonce, redirect/callback routing, identity normalisation, account resolution). Providers only map their quirks into the normalised identity. We store **identities**, never provider passwords; provider access/refresh tokens are **not** persisted unless a feature needs them (then encrypted at rest).

### 2.3 Account resolution (the core decision tree)

On a successful provider callback, resolve to a local account:

```
identity = provider.identity(tokens)

1. If an oauth_identity row exists for (provider, provider_user_id):
      → log in that user.                                  # returning user
2. Else if a logged-in user is linking accounts:
      → attach identity to the current user (§2.4).         # explicit link
3. Else if identity.email is present AND email_verified
      AND a local user has that verified email:
      → DO NOT auto-merge silently. Prompt:                 # collision
        "An account with this email exists — log in to link it,"
        protecting against provider-email spoofing.
4. Else:
      → create a new user from the identity (§2.5).         # new signup
```

Auto-linking by email is only ever *offered*, never done without the user proving control of the existing account — an unverified or attacker-controlled provider email must not take over an account.

### 2.4 Linking & multiple identities

- A user may link **several** providers plus email/password; all are rows in `oauth_identities` (§7) tied to one account.
- **Unlink** is allowed only while **at least one login method remains** (another provider or a set password). Removing the last method is blocked with a prompt to set a password first.
- OAuth-only accounts can **"set a password"** at any time to add the email/password method.

### 2.5 New-account creation from a provider

- Create the user; mark email verified **iff** the provider asserts a verified email.
- **Username:** suggest from `display_name`/email local-part, ensure uniqueness, and let the user confirm/change on a brief post-signup step (don't silently assign an ugly handle).
- Import the provider **avatar_url** as the initial avatar (user can change it; see §5.2).
- Apply the same anti-abuse gates as email signup (new-user throttle, ADMIN.md §3.8).

### 2.6 Provider specifics

| Provider | Protocol | Email | Verified? | Key quirks to handle |
|---|---|---|---|---|
| Google | OIDC | Yes | Yes | Cleanest case. Use `sub` as `provider_user_id`. |
| Apple | OIDC (Sign in with Apple) | Maybe **private relay** | Yes | **Name & email returned only on first auth — capture immediately.** Relay address forwards email; user may hide real email. Handle the relay as the email of record. |
| GitHub | OAuth2 | Maybe private | **Maybe not** | Request `user:email`; fetch the primary email; **treat unverified GitHub email as unverified** (don't satisfy collision-merge on it). Use the numeric `id` as `provider_user_id`. |

### 2.7 Security

- **PKCE + `state` + `nonce`** on every flow; reject callbacks failing any.
- Provider email is trusted for verification **only** when the provider marks it verified; otherwise the user must verify via our own email flow before privileged actions.
- **Revocation:** unlinking a provider revokes our stored tokens (if any) and the identity row.
- **Banned/suspended** users are blocked at resolution regardless of provider (state-first, ADMIN.md §2.4) — OAuth is not a ban bypass.
- Apple relay emails and "hide my email" are respected; we never expose a user's real email obtained via a provider.
- Rate-limit callback endpoints; auth events are meant to feed the member's security activity (§3.3), which is not built yet (ADR 0035).

### 2.8 Edge cases

- **Returning after sign-in.** A local return link takes you back to the requested page. A normal sign-in opens your Inbox. On a community that opens Discussions for guests, **Boards** still opens the directory, including from the Inbox sign-in prompt. [Public home decision](docs/adr/0065-tag-taxonomy-and-visual-hierarchy.md)
- **Provider returns no email** (possible with Apple/GitHub) → proceed with identity but prompt for an email to enable notifications/recovery; mark unverified until confirmed.
- **Provider email later changes** → identity is keyed on `provider_user_id`, not email, so login still works; offer to update the contact email.
- **Provider disabled by admin** → existing linked users fall back to other methods; show a clear message if it was their only method (prompt password reset via email).
- **Last-identity removal / orphan prevention** → enforced in §2.4.

## 3. Account Settings

### 3.1 Settings information architecture

A `/settings` area with a left-nav (mirrors the admin Console pattern, ADMIN.md §9, but for one's own account). Sections:

| Section | Contains | Covered in |
|---|---|---|
| **Account** | Display name, username, email, quick links to avatar/signature/bio | §3.2 |
| **Security** | Password, 2FA, sessions/devices, security activity | §3.3 |
| **Connections** | Linked third-party logins | §3.4 / §2.4 |
| **Preferences** | Appearance, reading, board organization, composing | §4 |
| **Notifications** | Per-type × per-channel controls | §4.6 |
| **Privacy** | Profile visibility, presence, DMs, block list | §4.7 |
| **Data & Account** | Export, deactivate, delete | §3.5 |

### 3.2 Account

| Field | Behaviour |
|---|---|
| Display name | Free-text, length-capped, profanity-filtered (optional). Changeable anytime. |
| **Username** | Change **allowed but rate-limited** (e.g. once / 30 days); old handle reserved for a period and `/u/{old}` 301-redirects; change history kept for moderation. Uniqueness enforced. |
| **Email** | Change requires verifying the **new** address before it becomes active; the old address is notified of the change (security). |
| Avatar / Signature / Bio | Editable here or on the profile (§5); same data. |

**Completion boundary (2026-11-01).** Settings → Account edits display name,
pronouns, location, website, bio, signature and avatar. Username change is an
open requirement in [ADR 0035](docs/adr/0035-member-settings-completion-carryovers.md):
the `username_history` table and the `/u/{old}` 301 lookup exist, but nothing
renames an account or writes that history. Verified email changes are available
by default behind the reversible `email_change` flag. Account settings links
to a separate form requiring a current password, passkey or already-connected
provider, followed by confirmation in the new inbox. The old address remains
active until the owner submits confirmation; other sessions and outstanding
recovery links are then revoked and a security notice is queued to the old
address. Opening a link alone does not change the contact. See
[ADR 0055](docs/adr/0055-verified-email-changes.md) and the
[operator runbook](docs/runbooks/email_changes.md).

### 3.3 Security

- **Change password** (requires current password). **Set password** for OAuth-only accounts (§2.4).
- **Two-factor (TOTP)** with recovery codes — **P3 (delivered in Phase 3)** (DECISIONS §5 #12).
- **Active sessions & devices:** list each session (device, browser, IP/region, last active, current) with **revoke** per-session and **"log out everywhere else."** (Backed by the `sessions` table, PRODUCT_DESIGN.md §8.)
- **Security activity:** recent logins, new-device sign-ins, password/email changes, provider link/unlink — also surfaced as notifications.
- **Recovery:** email-based password reset; recovery codes if 2FA enabled.

**Completion boundary (2026-09-20).** Sessions provides the current device list
and revocation. The member-facing security-activity history above is still an
open product requirement. Public profile activity, operator audit history, and
selected authentication audit events do not complete this member workflow or
its event coverage. See [ADR 0035](docs/adr/0035-member-settings-completion-carryovers.md).

### 3.4 Connections

Manage linked logins (Google/Apple/GitHub + email/password): add a provider, remove a provider, see when each was linked and last used. The **keep-at-least-one-method** rule (§2.4) is enforced here.

### 3.5 Data & Account

- **Export my data** (self-serve): request → generated archive → download. Mirrors the admin export (ADMIN.md §5.5) but user-initiated.
- **Deactivate** (reversible): hides the profile and posts attribution ("Inactive user") without deleting; user can reactivate by logging in.
- **Delete account** (self-serve): confirm → soft-delete → grace period → purge. Per policy, the user's posts are **anonymised to a "Deleted user" tombstone** by default (preserving thread integrity) rather than removed, with PII purged. Consistent with ADMIN.md §5.5.

## 4. User Preferences

These make the forum *theirs*. Defaults are inherited from site settings (ADMIN.md §6/§9); the user overrides what they care about.

**User preferences are how the global community becomes a personal inbox:** what I follow, what interrupts me, what I hide, how dense the interface feels, and how I compose (the Community-Inbox thesis, PRODUCT_DESIGN.md).

### 4.1 Appearance

| Preference | Options |
|---|---|
| Theme | System · Light · Dark |
| Skin | Default (Hybrid) · Retro 2002 (when available, P2) |
| Density | Comfortable · Compact |
| Font size | Small · Default · Large |
| Icon size | Standard · Larger |
| Reduce motion | On · Off (also respects OS `prefers-reduced-motion`) |

Icon size draws icons at 16px (Standard, the default) or 20px (Larger) in menus, toolbars (the composer's included), the list of settings sections, buttons and the notification list; row marks, small marks inside fields, reactions and empty-state marks keep their own sizes (ADR 0060).

Appearance prefs are **client-applied** (instant) and override the site default for that user only. The Light, Dark and System choices show thumbnails of the community's resolved theme — the active package or style preset with operator colours (ADR 0054). Until a member saves a density, the community's default density applies; saving the appearance page records the member's own choice, which a later change to the community default never overrides.

### 4.2 Reading

| Preference | Options / notes |
|---|---|
| **Threads per page** | 20 · 25 · 50 · 100 (default 20) |
| **Posts per page** | 10 · 20 · 40 |
| Board topic order | Fixed: pinned first, then latest activity. Newest and Unanswered are Inbox filters. |
| Open threads at | Last-read position · Top |
| Timezone & time format | Auto-detect; 12h/24h; relative ("2m ago") vs absolute |
| Show signatures | On · Off |
| Show avatars | On · Off |
| Show reactions | On · Off |
| Media | Autoplay off by default; lazy-load; expand inline vs click |
| Links | Open external links in a new tab (on/off) |

Pagination and the fixed board topic order are **server-enforced** (they shape queries); the rest are display toggles.

In a topic of more than one page, the head says which page is open and offers **Jump to first unread** when unread replies are on that page or a later one. A post's ⋯ menu offers **Mark unread from here**, which moves the member's read position to just before that post and returns to the topic's row on the board or in Discussions, where the confirmation stands (ADR 0075).

### 4.3 Board organization

The member shapes their own sidebar:

- **Favorite / pin boards** → surfaced in a "Favorites" group at the top of the sidebar.
- **Mute / hide boards** → excluded from the sidebar and from unread counts (useful for boards you never read).
- **Reorder** favorites; **collapse** categories with the state remembered per user.
- **Custom groups / folders** of boards — **P2**; shipped behind `board_folders` (default-on since 2026-07-01).

Board preferences are backed by `user_board_prefs` (§7).

**Saved-feed and folder repair (2026-09-20).** Owned saved feeds can be opened,
renamed, filtered, included in the daily digest, or deleted from Boards settings.
Board folders can be renamed and deleted, and their board shortcuts appear in
the rail alongside saved feeds. A saved feed with an original All boards filter
uses Latest's normal discovery rules. Explicitly selected boards use current
read permission within those selections; removing access never turns a selected
feed into All boards. Invalid stored filters remain unavailable. Digest retries
intersect the original and current selections and honor current delivery
preferences; changing a filter cannot add previously unqueued activity.

Members can choose **Save as feed** on a filtered Discussions list or a tag
page to open Boards settings with the tags and a suggested name filled in.
A feed matches topics with every selected tag, up to five. The board picker
can narrow that selection further. At least one explicitly chosen board must
support tags. A hidden, disabled or merged tag appears as **Unavailable tag**
in the editor. Its feed stays empty until the tag is available or the owner
edits the selection. The daily digest excludes anonymous posts and limits
each tagged source to posts eligible when the digest was scheduled.
See [ADR 0064](docs/adr/0064-tag-saved-feeds-and-digests.md).

Settings and Messages give the side list's space to the page at 861–1199px.
Larger text can do the same in wider windows, including in the Inbox. Open
the list with the first button in the header or Ctrl+B (⌘B on a Mac). Escape
closes the drawer. Without scripts, use the header link and the close link
in the list. Your usual sidebar choice stays in effect when space permits.
If only one pane fits, use the back link above the topic or conversation to
return to the list. **All settings** opens the sections when they no longer
fit beside the fields (ADR 0078).

**Primary and Secondary tags (ADR 0065).** Enabled public Primary tags come
first in the side list for guests and members, and in a phone's side menu,
which is the same list. It has no Discussions and Boards, because the header
holds them (ADRs 0077 and 0078). They are ordered by display order, name and
ID and link to `/tags/{slug}`. A followed
Primary tag renders once in Primary tags rather than repeating under Followed
tags. The tag catalogue (`/tags` and `/?pane=tags`) groups ordered Primary tags
ahead of alphabetical Secondary tags on browse (keeping a simple list when all
tags are Secondary) and retains exact/prefix match priority on search.
Discussion rows, board rows and topic headers order Primary tags ahead of
alphabetical Secondary tags using an accessible eight-tone palette.

At 860 px and narrower, **Browse all tags** follows the introduction a guest
meets on Boards, and a member's boards. It opens the catalogue at the first
curated Primary tag. Press Enter on that link to open the tag. On every
list in Discussions, **Tags** beside the order lists the Primary tags
and **Browse all tags**. Choosing a tag opens its page. In Discussions and
Search, **Filter by tag** narrows the results. **Any tag** removes that
restriction. Discussions also lets you combine tags and **Apply filter**.
Open a matching topic and use the link above its title, which names the
tag, to return to its row. These links work with the side menu closed and
with JavaScript disabled.

**Discussions and catching up (Release A, ADR 0069).** The top bar offers
**Discussions** ahead of **Boards**, for guests and members. Discussions is
current on Discussions, the tag catalogue and tag pages. Boards is current
on the Boards pane, board pages and topics opened from a board. **Followed tags** in
the rail open the tag page (`/tags/{slug}`), with its description and
**Unfollow tag**. On a phone the four sections keep full labels at a readable
size in a row of their own, which stays at the top while a page scrolls; where
enlarged text leaves no room for four, they pair up. Members start a topic from
**New** in the top bar at every width. On a board, a topic or a tag page it
brings that board or tag along.

With `engagement` on, a signed-in member sees **All** and **Unread** on the line
above the list, in Discussions and on every tag page. **Unread** lists topics with posts the
member has not read, by the same rule as board pages: unlike the Inbox, it
includes muted boards and snoozed topics. The lens keeps the tags and sort,
and pagination, sort links and **Back to Discussions** or **Back to tag**
keep the lens. Without `engagement`, or for a guest, the lens is absent and
`?unread=1` is ignored.

Rows carry these cues:

- An unread topic has a dot in the margin and a bolder title, which opens its
  first unread post. Read and unread titles share one left edge.
- **New topic** marks an unread topic the member has never opened. Starring,
  snoozing or marking a topic unread does not make it new. A phone reads this
  out and does not draw it.
- Each row names its starter (**by Anonymous** for an anonymous opening post)
  and shows a lock on a private board. Sorted by **Newest**, rows show when the
  topic opened.
- Focus a topic title and press `j` or `k` to move to the next or previous
  title. Modified keys, form fields and open menus or dialogs keep their own
  behaviour.

**Back to Discussions** and **Back to tag** survive replying, editing,
deleting a post and changing a topic's tags. Deleting the opening post returns
to the list. Returning to a row that is still listed focuses its title.

An empty **Unread** view says the member is caught up and offers **Show all
topics**. A combination of two or more tags with no visible topics lists each
tag with the number of topics the reader can see, so one click relaxes the
filter. It also offers **Clear all filters**, **Start a topic with these
tags**, and, when search is on and a tag name gives a word of three or more
letters, a search for those words.

**Tagging a topic (ADR 0070).** In the composer, a line under the board says
who can see it and who can post there. Primary tags come first: up to eight
appear as one-tap buttons, each chosen tag shows as a removable chip, and a
live count reads, for example, **2 of 5 tags selected.** A topic takes at most
five tags. **Search tags** also matches a tag's older names and says when no
existing tag matches; tags are curated by staff. Without JavaScript, Secondary
tags sit behind **More tags**. A topic started from a tag filter that it does
not match says which board it went to.

A topic's author can change its tags from **Topic tools**, and so can the
board's moderators and administrators. Other members cannot. The same
five-tag limit applies to the choices shown. Hidden or disabled tags that were
already associated with the topic stay in place. A save with too many choices
keeps them on screen with a note saying how many to remove, even if the drawer
script fails to load.

**On a board page**, the member also controls their own read state directly:

- The **marker** in each row's margin toggles that topic between read and unread
  — a dot when unread, a hollow ring when read. With a mouse the ring shows on
  the row you point at or reach with the keyboard; by touch it is always there.
  It posts an explicit target state, so a repeated submit lands where the member
  clicked rather than flipping past it.
- **Mark all read** clears every unread topic on that board. It stands on the
  line of the `{N} unread` count and disappears with it, so the control is never
  offered when it would do nothing.
- At 860 px and narrower a read topic has no ring. To mark it unread, open it
  and choose **Mark unread from here** in the menu of its first post.
- Both are ordinary form POSTs and work with no JavaScript. Both require the
  `engagement` feature; without it the margin carries no control, and the rows
  keep their left edge.

The board row also shows the member's **own** state on a topic — starred,
assigned to, hidden until tomorrow or until restoration — because a topic you starred must read as starred
on its own board and not only in your inbox. A guest sees none of it.

With `topic_workflow` enabled, **Til tomorrow** hides a topic from the normal Inbox
scopes for 24 hours. Turning **Show in Inbox** off hides it until you turn it back
on. Either kind remains available in **Snoozed**, near the top of the view menu;
turning the switch on restores normal Inbox eligibility. Bulk actions offer
**Hide from Inbox**, **Show in Inbox** in Snoozed, and **Til tomorrow**. The `#`
shortcut uses tomorrow. Hiding does not change board access or notification
delivery (ADR 0044).

Enhanced Inbox previews announce loading and allow 15 seconds before offering
**Try again** or **Open full topic**. Transient errors keep the queue, selections
and existing preview/reply text intact; authentication and access errors use the
canonical topic page. **Return to previous topic** reopens the retained preview
and its reply draft without reloading, even after its row leaves Unread. Pane
toggles keep pending previews and recovery commands available. Reading the last
Unread topic shows the caught-up state,
or a **Load remaining topics** link when unread topics remain on another page.
Rejected bulk actions preserve only available selections on the current page.
Star forms submit their intended state, so repeating a submission keeps that
state (ADR 0045). Native links and forms remain complete without JavaScript.

Inbox character shortcuts are enhanced controls: focus a topic title or the
preview heading to use `j`/`k` to move, `o` to open, `e` to mark read/unread,
`s` to star, or `#` to hide until tomorrow. Actions target that topic, including
when the keyboard cursor previously visited another row. A retained Unread
preview whose row has left the queue still supports navigation; topic actions
wait until a topic with a queue row has focus. Other links, buttons and text
fields keep their own keys. Help shows shortcut instructions only when the
enhancement is available.

### 4.4 Bookmarks & saved

> **Reconciliation:** "bookmark a thread" and the **star** from PRODUCT_DESIGN.md (`thread_user.is_starred`) are the **same action** — we surface it as **Save/Star** consistently and do not create a parallel concept. "Subscribe" (get notified) stays distinct from "Save" (bookmark for later).

- **Saved threads** = starred threads (`thread_user.is_starred`).
- **Favorite boards** = `user_board_prefs.is_favorite` (§4.3).
- A unified **"Saved"** view lists saved threads and favorite boards.
- **Bookmark folders / tags** for organising saves — **P2**. Folders shipped behind `bookmark_folders` (default-on since 2026-07-01); personal tags on saves are not built.

### 4.5 Composing

- Default post format (Markdown — the site's canonical markup; PRODUCT_DESIGN.md §14, DECISIONS §3 #2).
- **Attach my signature** by default (per-post override).
- Draft auto-save behaviour; **Enter to send** vs Enter-for-newline preference (the composer default is Enter-to-send).

### 4.6 Notification preferences (member control)

The member controls *what reaches them*; ADMIN.md §7 owns templates and routing. A matrix:

| Event type | In-app | Email | Digest |
|---|:--:|:--:|:--:|
| Reply to my thread | ✓ | ✓ | — |
| Reply after my post (participating) | ✓ | opt | digest |
| @mention | ✓ | ✓ | — |
| Reaction to my post | ✓ | — | digest |
| Direct message | ✓ | ✓ | — |
| Subscribed-thread activity | ✓ | opt | digest |
| System / announcement | ✓ | ✓ | — |

Plus: **email digest cadence** (off / daily), **quiet hours**, **per-thread mute**, and a global "pause all email" switch.

**Subscriptions (v0.2).** Beyond the per-type matrix above, a member can **subscribe to a specific thread or a whole board**, each with independent **In-app** and **Email** toggles (a Bell control on the thread page and the board header — PRODUCT_DESIGN.md §6.10). A dedicated **`/settings/notifications`** page lists every active subscription with per-row toggles and one-click unsubscribe. Subscriptions are stored in `subscriptions` (PRODUCT_DESIGN.md §8.3), which **supersedes** the old per-thread `is_subscribed` flag.

**Per-subscription frequency & digests (v0.4).** Each subscription's frequency is **Instant / Daily / Off**, set per board or thread — a **thread overrides its board**, and "Off" silences that target. Daily activity rolls into a **timezone-aware daily digest** sent at the member's chosen **digest hour** (with their timezone, §4.2). `/settings/notifications` is specified to also offer a **digest preview** (what the next digest will include), a **test send** to verify deliverability, and — if an address was auto-suppressed after a bounce — a **re-enable** action once the inbox is working again; none of the three is built yet (see the boundary below). (Infra in ADMIN.md §7.6.)

On a topic, the **Watch** control in the topic head states the current setting ("Watching · every reply", "Watching · daily digest" or "Not watching") and holds the frequency buttons, the channel editor and the Inbox visibility controls (ADR 0074). Its buttons read **Every reply**, **Daily digest** and **Off** for Instant, Daily and Off. The frequency buttons preserve the configured channels, including when the watch is Off. A first topic watch inherits its board's channels when configured and otherwise starts with in-app delivery. If the saved or inherited preference has both channels off, choose a channel to activate the watch. Daily only batches email: in-app notifications still arrive with each reply, and the control and its confirmation say so when Email is off. Members can edit the channels there or in notification settings.

**Repair scope and completion boundary (2026-09-20).** The implemented control
set is subscription frequency and channel editing, global email pause, and daily
digest settings. Off subscriptions remain visible so an explicit thread override
is not lost. Owned delivery reductions remain available when an account is
restricted or the subscription target becomes inaccessible; unavailable targets
use a neutral label. Increasing delivery still requires current write and read
permission. An unset timezone means UTC, including older stored NULL values.

Both notification entry points share read/unread history and bulk actions; the
bell count is present before JavaScript runs. Saved-feed digest sources obey
the same global settings, current source choices and content permissions on
every attempt. Queued mail suppressed after an opt-out is terminal, so restoring
a preference does not replay that activity. The [repair evidence index](docs/evidence/unified-notifications-and-settings/README.md)
tracks current verification. The matrix, quiet hours, per-thread mute, digest
preview, member test-send and suppression recovery remain carryovers in [ADR 0014](docs/adr/0014-member-notifications-and-email-change-carryover.md).
Today a thread subscription set to **Off** silences subscription delivery for
that thread, but not @mentions.

### 4.7 Privacy

| Preference | Options |
|---|---|
| Profile visibility | Public · Members-only |
| Show online presence | On · Off |
| Allow DMs from | Everyone · Members · No one |
| Discoverable by email | On · Off |
| **Block list** | Blocked users can't DM or @mention you, and their notifications to you are suppressed; optionally hide their posts behind a "blocked" stub. |

**Email-discovery boundary (2026-09-20).** The preference is stored, but there is
no email-based discovery consumer. Its presence is not evidence of a working
lookup feature or permission to expose email addresses. The product contract
remains open in [ADR 0035](docs/adr/0035-member-settings-completion-carryovers.md).

**What "Show online presence" covers (ADR 0031).** Off means you appear on no
presence surface at all — not the board rail, not `/users-online`, not the
`/presence` feed, and not as a dot on your own profile or beside your own name in
the top bar. It is one switch across every surface, and it applies to you too:
turning presence off and still seeing your own dot would make the control lie to
the person who set it.

With it **on**, other members see only a state — *here now* or *stepped away* —
never a timestamp. "Here now" means seen in the last few minutes; "stepped away"
means seen within the last fifteen. Nothing publishes when you were last active.

Two interactions worth knowing:

- **Members-only profiles are respected.** If your profile visibility is
  Members-only, signed-out visitors never see you on a presence surface either,
  because they cannot open the profile the roster would link them to.
- **Presence and leaderboards are separate switches.** "Hide me from
  leaderboards" does not remove you from `/users-online`, and turning presence
  off does not hide you from the leaderboard. Set both if you want both.

You appear on your own roster, counted like anyone else, so the number you see
matches the number a signed-out visitor sees at the same moment. Blocks still
apply in both directions: someone in a block relationship with you never appears
on your roll, and you never appear on theirs.

### 4.8 Storage & application

Preferences live in `user_preferences` (§7) with defaults inherited from site settings. Client-only prefs (theme, density, font) apply immediately in the browser; server-side prefs (pagination, privacy, DMs, blocks) are enforced server-side so they hold across devices and can't be bypassed.

### 4.9 Thread Intelligence disclosure and member workflow

Thread Intelligence ships default-on behind `community_memory` and
`automated_context`, which graduated together on 2026-07-12 and remain
independently reversible. Eligible public threads may show a **Living Brief**
above the posts when provider credentials are configured:

- The brief says whether it is AI-generated or curator-edited and shows its
  version, update time, current readable source posts, and related topics.
  Claims in an AI brief carry superscript citation numbers that link to the
  cited posts; the numbers follow the same order as the source list in
  “Where this came from” (ADR 0058).
- Source and related links are rechecked against the viewer's current read
  access. A deleted, pending, private, or otherwise inaccessible cited source
  suppresses unsafe AI content rather than leaking it.
- Public post evidence may be sent to the configured processor for generation
  and output moderation. Private/hidden boards, DMs, reports, moderation notes,
  account/session data, email addresses, IP addresses, and credentials are not
  processor input. Anonymous public authors remain pseudonymous.
- The initial Responses request uses `store: false`. RetroBoards stores the
  validated brief and bounded provenance/usage metadata, not raw prompts, raw
  responses, duplicate post bodies, or unvalidated generated text. Published
  provenance follows the thread; unpublished terminal attempts are pruned after
  90 days, except unresolved review evidence is retained through resolution and
  then for 90 days.
- Missing configuration, pause, budget exhaustion, generation failure, or
  moderation leaves the last safe brief in place. If no manual or AI brief has
  ever been published, no empty Living Brief appears.

There is no member preference that sends private content to the provider and no
per-member generation. The member-specific "Since you last read" context remains
deterministic and local. Its **Catch me up** strip counts what it lists ("First 6 of 220 new
replies") and, when those replies are on another page, starts with a link to
the first of them (ADR 0075). Curators, not ordinary members, own edit/retire/restore/
refresh and explicit automation-resume controls (COMMUNITY.md §1.1; ADMIN.md
§3.10).

## 5. User Profiles

### 5.1 Profile page anatomy (`/u/{username}`)

- **Header:** avatar, display name, `@username`, title/rank, presence dot (if shown), "Joined {month and year}", location, last-seen, on the page's own ground (ADR 0078).
- **Stats (light):** post count, threads started, and **reputation** — a simple, Twitter-like count of likes/reactions received (PRODUCT_DESIGN.md §6.16). Online/offline presence shows by the name when the member allows it (§4.7). *(Badges, trust levels, and the fuller reputation system are the community pass — §5.5.)*
- **Actions:** Message · Block · Report. *(Follow is stubbed — community pass.)*
- **Tabs:** Overview · Threads started · Posts · Reactions · About.
- **Activity:** a light recent-activity list (richer feeds are a community-pass feature).
- **Signature** preview; **About** (bio/fields).

What's visible respects the profile's privacy setting (§4.7): **guests** may see a reduced public profile or none (members-only); **email is never shown** to anyone; blocked users see a limited view.

### 5.2 Avatars

| Aspect | Design |
|---|---|
| **Sources** | Generated **monogram** (the mockup default) · **uploaded image** · **Gravatar** (optional, by email hash) · **OAuth provider import** (on signup). |
| **Fallback chain** | upload → OAuth import → Gravatar → monogram (always a sensible default, never broken). |
| **Upload** | Crop-to-square UI; allowed types png/jpg/webp; max file size + dimensions; auto-resize and generate thumbnail sizes; stored via the media/CDN integration (ADMIN.md §8.7). |
| **Initials** | The same public username gives the same color across the forum. The six light and dark pairs carry no rank or staff meaning. Anonymous posts share one masked identity and never use the member's picture. |
| **Moderation** | Avatars are public content — reportable; a mod can remove one (reverts to monogram). NSFW/abuse handled like any content (ADMIN.md §3). |
| **Animated** | Not in v1 (performance + abuse); reconsider P2. |

`avatar_source` is tracked so we know whether to refresh from Gravatar/OAuth or keep the upload.

### 5.3 Signatures

- **Rich but limited:** same allowlist sanitiser as posts; **character cap** and a **rendered-height cap**; at most one small image; links are `nofollow`; never scripts.
- **Display:** under each post, honouring the viewer's "show signatures" preference (§4.2); oversized sigs collapse with a "show signature" toggle.
- **Anti-spam:** signatures are **disabled for brand-new accounts** until a threshold (post count / age) — a classic spam vector. Admin-configurable.
- **Moderation:** a mod/admin can edit or clear a signature (ADMIN.md §5).

### 5.4 Bio & fields

Short **bio** (length-capped, sanitised), **location**, **website** (`nofollow`), optional **pronouns**. Admin-defined **custom profile fields** are **P2** (ADMIN.md §9 Settings).

### 5.5 Title / rank (stub for the community pass)

A profile shows a **title/rank**, derived from **reputation/post-count thresholds** and **admin-overridable** (COMMUNITY §8, DECISIONS §8). A **simple reputation score** (likes received — PRODUCT_DESIGN.md §6.16) is folded into v0.2 and shown on the profile. The richer mechanics — **badges, trophies, trust levels, and ranks-derived-from-reputation — are designed in the community pass.** Designing the storage now (`users.title`, `users.reputation`) keeps that pass additive.

### 5.6 Editing & ownership

| Self-edit (User) | Staff-controlled (Mod/Admin) |
|---|---|
| Display name, avatar, signature, bio, location, website, pronouns | Role & per-board mod scope; account status; username-change history *(pending the username-change flow, ADR 0035)*; rank when post-count-derived |

Self-service edits are immediate (subject to sanitisation and the new-user gates); staff edits follow ADMIN.md §5 and are audited.

### 5.7 New-user onboarding (product tour)

A first-run interactive tour helps newcomers learn the Slack/email-style layout fast (PRODUCT_DESIGN.md §6.17).

- **Library:** a lightweight client-side tour (e.g. driver.js, ~6kb, no framework peer issues) run as a singleton controller.
- **Steps (6–7):** highlight the **board rail/list**, the **thread inbox**, the **search bar**, the **quick-reply composer**, the **notification bell**, and the **"New thread"** button. Each step is plain text + a one-line tip — no screenshots.
- **Targets:** real DOM nodes via `data-tour="…"` attributes added to those regions.
- **Trigger:** on first sign-in, or first visit if `localStorage.tourCompleted !== 'v1'`. For signed-in users, the server flag **`users.onboarded_at`** (§7.2) persists completion across devices. A phone's New topic has no header to point at, so a tour that is due there starts on the next page.
- **Controls:** a **"?"** button in the header replays the tour anytime; **"Skip"** is available on every step.

## 6. Key Flows

1. **Sign up with Google.** Click → Google consent → callback (verified email) → create account → confirm/choose username → land logged in. (Cleanest path.)
2. **Sign in with Apple (first time).** Apple consent → **capture name + email on this first response** (Apple won't send them again) → relay or real email stored as contact → account created/linked.
3. **Sign in with GitHub.** GitHub consent (`user:email`) → fetch primary email → if **unverified**, treat as unverified (prompt to verify before privileged actions) → log in/create.
4. **Link a second provider.** Settings → Connections → "Add Google/Apple/GitHub" → provider flow → identity attached to current account.
5. **Email collision.** A provider's verified email matches an existing local account → we **offer** to link, requiring the user to log into that account (never auto-merge) → identities joined.
6. **Change email** *(default on; independently reversible via `email_change`)*. Settings → Account → Change email address → current password/passkey/connected provider → verification sent to the **new** address → signed-in owner confirms with POST → switch; old-address security notice queued. Links expire after one hour by default and can be replaced or cancelled; recovery and other sessions are invalidated on success.
7. **Set a password (OAuth-only).** Settings → Security → "Set password" → now email/password is an available method; unlink rules updated.
8. **Upload an avatar.** Profile/Settings → upload → crop square → save → resized/stored; fallback chain updated; reportable thereafter.
9. **Edit signature.** Settings/Profile → edit (sanitised, capped) → save; **new accounts** see "available after N posts."
10. **Organize the sidebar.** Right-click/menu a board → Favorite / Mute; drag to reorder favorites; collapse a category — all remembered per user.
11. **Tune reading.** Settings → Preferences → theme = Dark, threads per page = 50 → applies immediately (theme) and on next list load (pagination).
12. **Export / delete account.** Settings → Data & Account → export (download archive) or delete (confirm → grace period → purge, posts anonymised by default).

## 7. Data-Model Additions (delta to PRODUCT_DESIGN.md §8)

Same conventions (InnoDB, `utf8mb4`, `BIGINT UNSIGNED` keys).

### 7.1 New tables

```sql
-- Linked third-party logins (a user may have several)
CREATE TABLE oauth_identities (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id          BIGINT UNSIGNED NOT NULL,
  provider         ENUM('google','apple','github') NOT NULL,
  provider_user_id VARCHAR(191)    NOT NULL,            -- stable id from provider (sub / numeric id)
  email            VARCHAR(255)    NULL,                -- may be a relay/private address
  email_verified   TINYINT(1)      NOT NULL DEFAULT 0,
  created_at       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at    DATETIME        NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_provider_identity (provider, provider_user_id),
  KEY idx_oauth_user (user_id),
  CONSTRAINT fk_oauth_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Per-user preference blob (theme, reading, notifications, composing, ...)
CREATE TABLE user_preferences (
  user_id    BIGINT UNSIGNED NOT NULL,
  prefs      JSON            NOT NULL,                  -- defaults inherited from site settings
  updated_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_prefs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Per-user board organization (favorite / mute / order) — powers the custom sidebar
CREATE TABLE user_board_prefs (
  user_id     BIGINT UNSIGNED NOT NULL,
  board_id    BIGINT UNSIGNED NOT NULL,
  is_favorite TINYINT(1)      NOT NULL DEFAULT 0,
  is_muted    TINYINT(1)      NOT NULL DEFAULT 0,
  position    INT             NULL,
  PRIMARY KEY (user_id, board_id),
  CONSTRAINT fk_ubp_user  FOREIGN KEY (user_id)  REFERENCES users(id)  ON DELETE CASCADE,
  CONSTRAINT fk_ubp_board FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Block list
CREATE TABLE blocks (
  user_id         BIGINT UNSIGNED NOT NULL,             -- the blocker
  blocked_user_id BIGINT UNSIGNED NOT NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, blocked_user_id),
  CONSTRAINT fk_block_user    FOREIGN KEY (user_id)         REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_block_blocked FOREIGN KEY (blocked_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One table for short-lived tokens: email verify, email change, password reset
CREATE TABLE verifications (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    BIGINT UNSIGNED NOT NULL,
  type       ENUM('email_verify','email_change','password_reset') NOT NULL,
  token_hash CHAR(64)        NOT NULL,                  -- store only the hash
  new_email  VARCHAR(255)    NULL,                      -- target for email_change; issuance contact for new reset/verify rows (NULL legacy)
  created_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME        NOT NULL,
  used_at    DATETIME        NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_verif_token (token_hash),
  KEY idx_verif_user (user_id, type),
  CONSTRAINT fk_verif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Optional: username change history (redirects + moderation)
CREATE TABLE username_history (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id      BIGINT UNSIGNED NOT NULL,
  old_username VARCHAR(32)     NOT NULL,
  changed_at   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_uh_user (user_id),
  KEY idx_uh_old (old_username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 7.2 Additions to existing tables

| Table | Add | Why |
|---|---|---|
| `users` | `bio TEXT NULL`, `website VARCHAR(255) NULL`, `pronouns VARCHAR(32) NULL` | Profile fields (`location`, `title`, `signature`, `avatar_path` already in PRODUCT_DESIGN.md). |
| `users` | `avatar_source ENUM('monogram','upload','gravatar','oauth') DEFAULT 'monogram'` | Drives the avatar fallback chain (§5.2). |
| `users` | `profile_visibility ENUM('public','members') DEFAULT 'public'`, `allow_dms ENUM('everyone','members','none') DEFAULT 'members'`, `show_presence TINYINT(1) DEFAULT 1` | Privacy gates checked **server-side per interaction** — promoted to columns (not JSON) for cheap enforcement. |
| `users` | `password_hash` becomes **NULLable** | OAuth-only accounts may have no password until they set one (§2.4). |
| `users` | `onboarded_at DATETIME NULL` | Product-tour completion, cross-device (§5.7). |

### 7.3 Reconciliation notes

- **Saved/bookmarked threads reuse `thread_user.is_starred`** (PRODUCT_DESIGN.md §8) — no new table. Favorite **boards** use `user_board_prefs`.
- **Active sessions/devices** (§3.3) build on the **`sessions`** table, which **ships in Phase 1** (SCHEMA §7 #7 / `0005_sessions.php`); the device list and revocation UI is `/settings/sessions`.
- **Notification preferences** (§4.6): the shipped pause-all-email switch lives in `user_preferences.prefs`, digest timezone/hour are `users` columns, and per-target frequency and channels live on `subscriptions`. The per-type matrix is specified for `user_preferences.prefs` or a documented successor (ADR 0014). ADMIN.md §7 owns the templates and routing those preferences gate.
- **Subscriptions** (thread/board, with in-app/email toggles, §4.6) live in `subscriptions` (PRODUCT_DESIGN.md §8.3) and **supersede** `thread_user.is_subscribed`.

## 8. Roadmap Delta (user/account phasing)

The original member-surface phase allocation is superseded by the seven delivery plans, now archived in `docs/history/`. Phases 1–4 are recorded as complete in `docs/history/PHASE_1-4_HISTORY.md`; Phase 5 Gate A status through 2026-09-20 is in the archived `docs/history/PHASE_5_STATUS.md`. The remaining member carryovers are ADRs 0014 and 0035. Phase 6/7 scope is defined in the archived `docs/history/PHASE_6_PLAN.md` and `docs/history/PHASE_7_PLAN.md`. Use those records rather than treating the original plan text as current implementation status.

## 9. Decision records

The original member-account question register is consolidated in
[DECISIONS.md](DECISIONS.md) §5. Current implementation and rollout decisions
are recorded by the owning ADR and runbook; proposed work belongs in a new ADR.
This surface specification has no separate decision backlog.

## 10. Changelog

| Version | Date | Notes |
|---|---|---|
| v0.16 | 2026-12-23 | The slimmer computer layout (ADR 0078): the side list starts with Primary tags, **New** brings the board or tag along, an unread topic's title opens its first unread post at every width, and when a board's read marker shows. |
| v0.15 | 2026-12-22 | The slimmer phone layout (ADR 0077): where Primary tags, **Browse by subject**, **Subjects**, **New** and the way back to a list stand at 860px and narrower, the cues a topic’s row keeps there, how a read topic is marked unread, and where a due tour starts (§5.7). |
| v0.14 | 2026-09-25 | Marked the username and email changes in §3.2 and the §6 email-change flow as unshipped target behaviour (ADRs 0035/0014). The digest preview, test send and re-enable in §4.6 are specified-not-built, and per-thread mute joins the ADR 0014 carryovers. §4.2 threads-per-page adds the default 20 option, and the §4.3/§4.4 folder P2 items note that board and bookmark folders shipped. §7.3 cites `0005_sessions.php` and the real notification-preference storage. Status pointers now name the `docs/history/` archive. |
| v0.13 | 2026-09-23 | Replaced the obsolete member-account phase roadmap and original-question register with the phase, ADR, and runbook records that now own status and decisions. |
| v0.12 | 2026-08-02 | Removed the Default thread sort/Most replies preference. Board topic lists are fixed to pinned then latest activity; Newest and Unanswered are Inbox filters. |
| v0.11 | 2026-07-12 | Added §4.9 with Living Brief reading, processor disclosure, access-gated provenance, retention, and last-good behavior; reconciled the joint default-on graduation of both Thread Intelligence flags and their independent rollback pins. |
| v0.10 | 2026-06-26 | Wording/citation pass: dropped digest **"weekly"** cadence (§4.6 — daily-only per SCHEMA `subscriptions.frequency`); dropped **"optional"** from the Phase-1 `sessions` table (§3.3); fixed SCHEMA citations **§7.7 → §7 #7** (§7.3, §9 row 9); settled §4.5 default post format to **Markdown-canonical** (DECISIONS §3 #2, dropped the BBCode either/or); §5.5 title/rank now **reputation/post-count thresholds, admin-overridable** (COMMUNITY §8, DECISIONS §8). |
| v0.9 | 2026-06-26 | **Status-truth pass (nothing is built yet):** reworded §8 Phase 1 from "auth is live / now live" to planned, and "monogram shipped Phase 1" → "monogram in Phase 1"; reworded the v0.5 entry below from "Shipped" to "Specified (design only — not built)". No scope changes. |
| v0.8 | 2026-06-26 | Consistency pass: mapped §8's "Later (P2)" account items (passkeys, more providers, verified links, richer custom fields) to **delivery Phase 5** and noted PRODUCT_DESIGN §13 now subdivides into Phases 3–7 (they previously had no home phase past Phase 3); added **P3** to the header conventions legend; bumped the stale header (was v0.6, behind its own v0.7 row). |
| v0.7 | 2026-06-26 | Consistency pass: set `allow_dms` default to `'members'` (§7.2) per DECISIONS §5 #8; corrected 2FA from "P2" to **P3 / Phase 3** (§3.3 and §9 row 12); gave avatar uploads a definite owner — **Phase 3** on the attachments pipeline (§8, §9 row 4); replaced the blocking-phase that read like an answer with the actual decided value in §9 rows 4/6/7/8/12. |
| v0.6 | 2026-06-25 | Consistency pass: scheduled password-reset and email-verification *flows* to Phase 2 (storage already ships Phase 1); clarified that the `sessions` table is Phase 1 (per SCHEMA §7.7) and only the device-management UI is Phase 2 (§7.3, §8, §9). |
| v0.1 | 2026-06-19 | Initial user/account/profile design. Third-party login (Google/Apple/GitHub) with pluggable providers, account resolution & linking, provider edge cases; account settings (security, sessions, data); preferences (appearance, reading, board organization, bookmarks, notifications, privacy/block list); profiles (avatars, signatures, bio, rank stub); key flows; data-model delta; roadmap delta; open questions. Community features (reputation, badges, following, feeds) deferred to the community pass. |
| v0.2 | 2026-06-19 | Folded-in features: subscription-based **notification preferences** + `/settings/notifications` (§4.6); **new-user onboarding product tour** (§5.7, `users.onboarded_at`); **simple reputation** + presence surfaced on profiles (§5.1, §5.5). A simple slice of reputation is now in v0.2; badges/trust levels remain the community pass. |
| v0.3 | 2026-06-19 | Framework integration: preferences framed as the **personal inbox** (§4); role naming **standardised on "User"**. |
| v0.4 | 2026-06-19 | Notification-completeness pass (§4.6): per-subscription **Instant/Daily/Off** frequency (thread overrides board), timezone-aware **daily digest** at a chosen hour, **digest preview**, **test send**, and **suppression recovery** (re-enable a bounced address). |
| v0.5 | 2026-06-22 | **Specified** the first self-serve account/profile slice (design only — not built): `/settings/account` updates display name, bio, and location; `/settings/security` changes password; `/u/{username}` renders a basic public profile. Email-change verification, password reset, avatars, signatures, privacy, and preferences remain deferred. |
