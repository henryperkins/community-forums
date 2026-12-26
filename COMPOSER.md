# RetroBoards — Composer (Unified Input) Design

**Status:** v0.22 · **Owner:** Henry (lakefrontdigital.io) · **Last updated:** 2026-12-23
**Companion to [PRODUCT_DESIGN.md](PRODUCT_DESIGN.md), [ADMIN.md](ADMIN.md), [USER.md](USER.md).** This doc owns **the composer** — the single text-input component used to write content. Same conventions (P0/P1/P2; PHP/MySQL, server-rendered + progressive enhancement).

## Scope

The shared Markdown editor has four mounts. Members create a topic at `/compose`, write replies and quotes in the topic, write direct messages in Messages, and correct their own posts at the post. Each mount supplies its destination, permitted tools, limits and primary action.

> **Editing model decision:** **WYSIWYG over canonical Markdown** — the enhanced surface is Milkdown, mounted only when `rich_composer` and `wysiwyg_composer` are both enabled. The server-rendered `<textarea>` remains the submit source, source-mode editor, and no-JS/kill-switch fallback. This implements the Markdown decision in DECISIONS §3 #2 and is recorded in ADR 0013.

## Contents

1. Overview & Principles
2. The Composer Contexts (one component, four mounts)
3. Editing Model — WYSIWYG over Canonical Markdown
4. Toolbar & Formatting Controls
5. Keyboard Shortcuts
6. Mentions, Emoji & References
7. Attachments, Images & Media
8. Drafts & Autosave
9. Submission & Feedback
10. Preview
11. Validation, Limits & Safety
12. Accessibility & i18n
13. Responsive & Mobile
14. Architecture & Implementation
15. Unified Feature-Surface Matrix
16. Cross-Doc Deltas & Schema
17. Phasing & decision records
18. Changelog

---

## 1. Overview & Principles

The composer is the most-used surface in the product — every thread, reply, and DM passes through it. Each writing surface uses the same Markdown and shared input controls. Its form identifies the destination and the action that publishes it.

**Principles**

1. **Shared writing controls.** Topics, replies, direct messages and ordinary corrections use the same Markdown editor. Each form exposes the actions available for its destination.
2. **Rich for the eye, Markdown for the record.** Formatting appears live as you type; what's stored is portable Markdown (PRODUCT_DESIGN.md §9.5 render/sanitise pipeline).
3. **Fast for keyboards, discoverable for mice.** Every action has a shortcut *and* a visible control; the toolbar shows active state.
4. **Describe the recoverable copy.** The editor reports which store has confirmed the current draft. An ordinary correction lives in its tab until the member saves. A completed discussion write clears only the submitted snapshot whose fingerprint matches its receipt.
5. **Safe by construction.** Stored Markdown is rendered through an allowlist sanitiser; no raw HTML or scripts; new-user and per-board limits curb spam.
6. **Resilient / progressively enhanced.** Without JS it degrades to a plain `<textarea>` that accepts Markdown and renders server-side; with JS it upgrades to the rich surface.
7. **Accessible.** Fully keyboard-operable, screen-reader labelled, motion-respecting.

## 2. The Composer Contexts (one component, four mounts)

Each form mounts the shared composer with a context, a target, a submission action and its supported tools. Discussion, direct messages and wiki edits retain their own recovery and submission rules.

| Aspect | New Thread | Reply | Message User (DM) |
|---|---|---|---|
| Wrapper adds | Title and destination, with optional tags and identity. A hint under the board states who can see it and who can post there. Tags offer up to eight Primary quick-picks, a removable chip per chosen tag, a live count (`2 of 5 tags selected.`), and a search that matches names, slugs, descriptions and aliases and says when nothing matches | Inline reply, Expand and quotes from this thread | Recipient and conversation header |
| New composition placeholder | “Open with the strongest version of your question…” | “Reply to this topic…” | “Message @recipient…”, or “Write a message…” on the New message page until someone is named |
| Submit target | `POST /threads` (creates thread; first post = OP) | `POST /t/{id}/reply` | `POST /messages` (new conversation) · `POST /messages/{conversationId}` (reply) |
| On success | Navigate to the new thread. A topic published from a tag filter it does not match says which board it went to | Full navigation (optimistic insert **deferred** — ADR 0020) | Full navigation (optimistic insert **deferred** — ADR 0020) |
| Who can use it | Members (board `post_min_role`); guests see join-bar | Members who can reply. Guests see “Log in to reply” after the posts on writable topics | Members; gated by recipient's "Allow DMs" + block list (USER.md §4.7) |
| Context-scoped limits | Title required; board-level image/limit settings | Locked thread disables it | DM length cap; no thread-only affordances |

**New** in the top bar, the **New topic** button of a board without topics, and the legacy `#new-topic` target link to the dedicated topic page. **New** starts in the board being read, and another board can be chosen; an empty board's button fixes its destination, as **New** does in an unlisted board, which no list of boards names (ADRs 0077 and 0078). When an unfinished topic for another board is waiting, **New** in a board opens that board's own form, which asks about it first. Both bring along the tag the board is filtered by and carry the return path through sign-in and validation. Return in the title never submits or changes the board. With JavaScript, it moves focus into the body, even while the rich editor is loading or the phone preview is open; a Return that accepts an input method's suggestion stays in the title. Without JavaScript, focus stays on the title and Tab reaches the body. The global page supports board selection and slug preselection. With no board chosen, it starts on the administrator's **Default topic board** when the member can post there, then on the first open board that takes tags, the first open board, a private board the member belongs to (one that takes tags first), and finally any board the member can post in. An open board is public and lets every member post. A tag prefill first tries the Default topic board and then the first open board, each only where the member can use tags (ADR 0070). Changing the board keeps the address's tag prefill. The board's line and **Update board** submit the existing fields on a native board change. A cross-board draft offers resume, return and revision-matched discard. A draft without a destination needs a board choice. On a phone a tap outside **Topic details** closes it, except while a board is missing, a refused choice is unchanged or more than five tags are chosen.

A topic and its Inbox preview each mount a reply with the thread action. With JavaScript, the resting writer shows a labelled input and a decorative reply mark. Focusing the input reveals **Format**, **Insert** and a **Reply** button at least 44px high. **Insert** includes **Emoji**. On phones the box rests on one line, a tap opens it, and **Minimize reply** folds the writer and preserves the draft for reopening. A box with nothing in it also folds after a tap or click outside it, once that press has reached what it was aimed at.

**Expand** and **Back to topic** change the presentation of the same editor. Quote inserts the selected passage or bounded excerpt using the post’s displayed author and permalink. Ordinary owner edits remain at their post.

## 3. Editing Model — WYSIWYG over Canonical Markdown

### 3.1 How it behaves

- With `wysiwyg_composer` enabled, you type in a **Milkdown WYSIWYG surface**. Markdown shortcuts still work (`## ` for headings, `- ` for lists, `> ` for quotes), but the visible editor is rich text rather than a raw Markdown textarea.
- The underlying `<textarea name="body">` stays in the form. Source exposes it directly. Switching to rich text and back without editing preserves the original Markdown, including list markers. Submitting an untouched correction also preserves that source. After a rich edit, Milkdown writes the updated Markdown back before submission or a switch to Source. An immediate switch after formatting still triggers the usual draft save even if the writer types nothing else.
- With no JavaScript, an unsupported adapter, `wysiwyg_composer=false`, or `rich_composer=false`, the same form remains a plain Markdown `<textarea>`. No post, draft, or upload path depends on the WYSIWYG bundle.
- On submit we store Markdown (`posts.body`) and a cached sanitised HTML render (`posts.body_html`). Editing later re-hydrates from stored Markdown. A no-op edit must not rewrite legacy Markdown solely because an editor serializer would normalize it.
- The round-trip contract is semantic parity against the server-rendered sanitized HTML. Byte-stable Markdown is required only for fixtures intentionally authored in the editor's canonical output form.

### 3.2 Supported syntax (the canonical Markdown set)

| Element | Markdown | Live trigger | Phase |
|---|---|---|---|
| Bold / Italic / Strikethrough | `**`, `*`, `~~` | inline + toolbar + shortcut | P0 |
| Inline code | `` `code` `` | inline | P0 |
| Code block (+ language) | ```` ```lang ```` | ``` at line start | P1 |
| Blockquote | `> ` | `> ` at line start | P0 |
| Bulleted / numbered list | `- ` / `1. ` | at line start; auto-continue | P0 |
| Task list | `- [ ] ` | at line start | P2 |
| Link | `[text](url)` | toolbar / `Cmd/Ctrl+K`; auto-link on paste | P0 |
| Image | `![alt](url)` | upload / paste / drag (§7) | P1 |
| Headings (limited) | `## `, `### ` | at line start | P1 |
| Horizontal rule | `---` | at line start | P2 |
| Spoiler | `||spoiler||` | toolbar | P1 |
| Mention | `@username` | `@` picker (§6) | P1 |
| Emoji | `:shortcode:` | `:` picker (§6) | P1 |
| Table | pipes | toolbar / paste | P2 |

> Heading levels are intentionally limited in posts (e.g. only `##`/`###`) so a post can't impersonate page chrome. Configurable per ADMIN settings.

### 3.3 Paste handling

- **Rich text / HTML paste** → converted to Markdown (so pasting from a doc or webpage yields clean Markdown, not raw HTML).
- **Plain-text paste** → read as **Markdown**, because Markdown *is* the canonical stored format: pasting a Markdown document into rich mode yields headings/lists/quotes/marks, not literal `##` and `**`. Without this the serializer backslash-escapes every construct the author pasted and the published post renders as literal syntax. Two escapes stay literal: a paste landing inside a fence or an inline-code run, and `Cmd/Ctrl+Shift+V` (§12).
- **Image paste** (clipboard) → uploaded and inserted as an image (§7).
- **URL paste over a selection** → wraps the selection in a link.
- **Plain URL paste** → auto-links; optional unfurl/embed at render time (§7). A same-origin board/tag/topic URL is normalized to its canonical reference chip and keeps that path ahead of Markdown parsing.
- **Code paste** (multi-line, looks like code) → offered as a fenced code block.

### 3.4 Smart typing

Auto-continue lists and blockquotes on Enter (empty item exits the list); auto-close code fences; never apply "smart quotes"/typographic substitutions inside code; `Tab`/`Shift+Tab` indent/outdent list items (and never traps focus — `Esc` then `Tab` to leave). Undo/redo is grouped sensibly (per word / per transform).

## 4. Toolbar & Formatting Controls

Discussion writers group marks and blocks under **Format**. **Insert** offers Link, references, emoji, available commands and images when the form supports them. The larger writing view has a formatting row. The Link dialog pre-fills the selection or current link, accepts a label and destination, and applies the link on confirmation. Cancel returns to the saved selection.

| Group | Controls |
|---|---|
| Text | **Bold**, *Italic*, ~~Strikethrough~~, `Inline code` |
| Blocks | Code block, Blockquote, Bulleted list, Numbered list, Heading, Spoiler |
| Insert formatting | Link (Table remains P2) |
| Inline reply tools | Format, Insert, Preview, Reply |
| Dedicated writer on a computer | The way back, the page’s name, Preview and the publish action on the first line; where it goes and who is writing on the second; a new topic’s title and tags; then the tools on one line above the words, with **Source** last (ADR 0078) |
| Dedicated phone writer | Back, the page’s name and the publish action on the first line; where it goes and who is writing on the second; the words; then Format, Insert and Preview along the foot. **Source** is in the Format menu (ADR 0077) |

- The posting identity appears above the words on a page to write on, and under a reply box that is open in its topic. On an eligible board the member can open their name to read the moderator disclosure and select **Anonymous**. The control then reads **Posting anonymously** and hides the identifying avatar. Replies and new topics use the same rule, including after validation or draft recovery. The server retains the text and asks the member to review their identity if the board stops allowing anonymity while the form is open. It enforces the selected board’s policy when the form posts.
- **Active-state reflection:** toggling is idempotent (B on bold text un-bolds it).
- Controls are real buttons (keyboard-focusable, labelled), not icon-only without `aria-label`.

## 5. Keyboard Shortcuts

These shortcuts operate on the active editor. Use `Cmd` on macOS and `Ctrl` on Windows or Linux.

| Action | Shortcut |
|---|---|
| **Send** | With desktop Enter-to-send enabled, `Enter` sends outside lists, blockquotes and code. `Cmd/Ctrl+Enter` requests submission under either preference. The active suggestion or dialog owns its keystroke, and every send checks validation and pending images. |
| New line | `Shift+Enter`; touch soft-`Enter` remains a newline. |
| Leave the editor | `Esc` folds a topic reply away like **Minimize**, including in an Inbox preview. In desktop New topic it moves focus to the draft status when visible. Otherwise it blurs the editor. The draft stays intact until explicitly discarded. |
| Bold / Italic / Strikethrough | `Cmd/Ctrl+B` · `Cmd/Ctrl+I` · `Cmd/Ctrl+Shift+X` |
| Inline code / Code block | `Cmd/Ctrl+Shift+C` · `Cmd/Ctrl+Alt+C` |
| Link (insert/edit) | `Cmd/Ctrl+K` |
| Bulleted / Numbered list | `Cmd/Ctrl+Shift+8` · `Cmd/Ctrl+Shift+7` |
| Blockquote | `Cmd/Ctrl+Shift+9` |
| Indent / outdent list item | `Tab` / `Shift+Tab` |
| Mention / Emoji pickers | type `@` / `:` |
| Preview toggle | Named **Preview** button. `Cmd/Ctrl+Shift+P` is intentionally unbound because it collides with Firefox's private-window shortcut. |
| Undo / Redo | `Cmd/Ctrl+Z` · `Cmd/Ctrl+Shift+Z` |
| Edit your last post (when composer empty, in a thread) | `↑` |

**Global (when not typing in the composer):** `c` / `n` starts a New Thread; `r` focuses the Reply composer on the open thread; `Cmd/Ctrl+K` opens **search** (command palette).

> **Reconciliation:** PRODUCT_DESIGN.md §6.1/§6.5 earlier listed `Cmd/Ctrl+K` as "focus the composer/search." This doc makes it precise: **inside** the composer `Cmd/Ctrl+K` inserts a link (editor standard); **outside** it, `Cmd/Ctrl+K` is search and `r`/`c` focus the composer. PRODUCT_DESIGN.md is updated to match (§17 of this doc).

## 6. Mentions, Emoji & References

### 6.1 @mentions

- **Trigger `@`** → an autocomplete popover. Fuzzy-matches username and display name; **ranked**: participants in this thread/board first, then recent contacts, then everyone. Keyboard: `↑/↓` move, `Enter`/`Tab` accept, `Esc` dismiss.
- Inserts a **mention token** that renders as a link to `/u/{username}`. On submit, mentions are parsed server-side and create a **notification** for each mentioned user — respecting their notification prefs and **block list** (a blocked user is not notifiable; USER.md §4.7).
- **Visibility-gated:** you can only mention users who can see the context (e.g. not someone outside a private board).
- **Anti-spam:** a per-post mention cap (e.g. ≤10); excess mentions are stripped or flagged (ADMIN.md §3.8).
- *Priority:* **P1**; *delivery:* **Phase 2** (PRODUCT_DESIGN.md had @mentions deferred; the composer is where they live — autocomplete + parse-on-submit notifications land in Phase 2, then ride the unified rich composer in Phase 3). _(P1 is a priority tier, not Phase 1 — DECISIONS §2.)_

### 6.2 Emoji

- **Trigger `:`** → shortcode autocomplete (`:smile:`), plus a full **emoji picker** button. Shows recent/frequent first. Inserts a unicode emoji (canonical) or shortcode.
- **Custom/server emoji** (admin-managed) are **P2**, via the plugin/integration system (ADMIN.md §8).

### 6.3 References (P2)

- **`@`** opens the user suggestion picker and inserts canonical `@username` text. Server rendering links mentions when the `mentions` flag is enabled, respecting the cached HTML model.
- **`#`** opens the reference picker for readable boards, visible tags, topics, and posts. Accepted suggestions insert canonical Markdown links such as `[#general](/c/general)`, `[#release-notes](/tags/release-notes)`, topic links, or post anchors.
- In WYSIWYG mode, accepted `@`/`#` suggestions display as inline chips while still serializing to canonical Markdown/text in the textarea. The textarea adapter uses the same suggestion API and insertion contract.
- Pasting a same-origin board/tag/topic/post URL into the WYSIWYG surface rewrites it to the same canonical Markdown link when it can be resolved; otherwise it remains a normal URL.
- The `#` trigger intentionally ignores Markdown heading starts such as `# `.

The conversation-interactions handoff adds a bounded enhancement to this picker:
bare `@` lists active, named participants only in a readable topic/reply context;
other contexts need a query. That bare list omits the viewer and participants
blocked in either direction, since mention notifications skip both; typed
queries keep ordinary matches (only the DM recipient picker filters blocks).
Results put participant matches before other handle or display-name word-prefix
matches, then sort by handle, with a 20-item cap.
Person rows show the existing avatar/monogram preference, display name and
"in this topic" metadata. Accepting a mention adds a space unless the following
character is whitespace, `. , ; : ! ? ) ]`, or a closing `* _ ~ |` formatting
delimiter. A following rich paragraph already supplies a separator. Intraword
handle underscores remain literal and a single final typing space stays
whitespace, never an encoded entity. Source and rich editing preserve canonical
text and caret position; accepting a suggestion stays dismissed until the query
or caret changes.

The source editor may highlight handles returned by its own suggestion endpoint
using an `aria-hidden` mirror behind the textarea. It excludes email addresses,
inline code and fenced code, follows the textarea's exact content box (fractional
under zoom or fluid widths) and scroll, and never changes submitted text.
Accepted rich mentions and posted mention links use the same
semantic evergreen wash; posted links keep their underline. Suggestion/chip
enhancement belongs to `rich_composer`; the `mentions` flag still controls new
server-rendered links and notifications, not previously stored HTML.

## 7. Attachments, Images & Media

Identical across all four contexts (DMs can attach too); a board may tighten limits.

| Capability | Behaviour | Phase |
|---|---|---|
| **Image upload** | Drag-drop onto the composer, paste from clipboard, or file-picker. Multiple images; per-image **upload progress**, thumbnail, **alt-text** field, remove/reorder. Inserts `![alt](url)`. | P1 |
| Limits | Allowed types (png/jpg/webp/gif); max file size; **max images per post** (board-level + new-user gate, ADMIN.md §3.8 / §4.2). | P1 |
| Storage & processing | Auto-resize + thumbnails; stored via the media/CDN integration (ADMIN.md §8.7); served from a non-executable path. | P1 |
| Moderation | Uploaded media is content — reportable and mod-removable (ADMIN.md §3). | P1 |
| **File attachments** (non-image) | pdf/zip/etc. with type/size validation, served safely. | P2 |
| **Link unfurl / embeds** | Shipped 2026-08-09 (ADR 0025, `link_previews` default-ON). A posted URL is unfurled **server-side** into a link card under the post — never by the reader's browser. Gated three ways: the feature flag, the per-board opt-in (`boards.link_previews_enabled`, ADMIN.md §4.2), and an SSRF host allowlist that is empty by default; public boards only, and **never** direct messages. The author can remove the card from their own post, and that removal is sticky across edits. `image_url` is captured but deliberately not rendered — see ADR 0025. | P2 |

All media references live in the Markdown as standard image/link syntax; an `attachments` table (§16) tracks the uploaded files for ownership, limits, and moderation.

### 7.1 Upload readiness and recovery

The image policy defaults to **5 MB (5,242,880 bytes)** per JPEG, PNG, GIF, or WebP image. The composer shows the configured limit. Empty browser MIME metadata is permitted for a supported filename; the server always sniffs and re-encodes the contents. Unsupported formats, oversized inputs, and processing failures produce a visible failed attachment.

Each selected image progresses through upload, preview verification, and canonical Markdown insertion. The pending marker stays in the draft until verification succeeds, so reloading during a failed or unfinished preview cannot lose the recovery state. Only a committed `/media/{id}` reference with a loaded preview is ready. Send, keyboard shortcuts, and enhanced form submission stay blocked while any selected image is unfinished, failed, or being removed. Completion never sends automatically. Blocking preserves text, wrapper fields, drafts, and the idempotency key.

Transient failures offer **Retry** while the browser still has the file. Retrying an accepted image reuses its attachment ID for insertion or preview recovery. Policy failures and restored drafts offer **Choose image**. **Remove** cancels that image's work and removes its Markdown before unblocking; failed cleanup remains visible and retryable. Concurrent images, mode switches, navigation, and late callbacks must not restore a removed image or change another form. Alt changes and reordering preserve canonical Markdown.

Drafts retain unfinished attachment intent, without storing binary files. Reload reconstructs an interrupted-image card requiring reselection or removal. Pending rich-editor placeholders do not fetch temporary URLs. Final server writes reject unfinished image destinations using the Markdown AST, including reference-style syntax; literal text and code examples remain valid. The shared contract includes new topics, replies, post/wiki edits, and existing DM/group-DM creation/reply routes. Wiki validation returns 422 with the body and reason preserved and finalizes new images transactionally.

The file picker, paste, and drop are JavaScript enhancements. Without JavaScript or with a failed rich-editor load, the ordinary Markdown form and existing media references remain usable. No-JS file selection is not implemented. ADR 0020's unrelated deferrals remain unchanged. Runtime limits and the failure taxonomy are documented in the [deployment runbook](docs/runbooks/deployment-cloudflare.md#image-upload-runtime-and-diagnostics); verification and external gaps are recorded in [upload evidence](docs/evidence/image-upload-reliability/README.md).

## 8. Drafts & Autosave

- **Continuous autosave** to `localStorage`, keyed `rb-draft:{username}:{form action}` (`anon` when signed out) so multiple drafts coexist:
  - Reply → `rb-draft:{username}:/t/{threadId}/reply`
  - New thread → `rb-draft:{username}:/threads` (one topic draft across entry points)
  - DM → `rb-draft:{username}:/messages` (new conversation) · `rb-draft:{username}:/messages/{conversationId}` (reply)
  - Edit → no local draft: post and wiki edit forms opt out with `data-no-draft`, since they are pre-filled from the stored body
- A board-specific New topic link fixes its destination. For **New** pressed in a board (`/compose?board=…`), the server also checks for a draft on another eligible board. Even without scripts or the rich editor, the writer can resume that draft, go back or discard the displayed revision before starting here. A draft without an eligible destination needs a board choice (ADR 0078).
- Check the device copy before loading the rich editor and again when it is ready. Another tab can save in between. Use the same copy for the board check and restoration. If the writer has already changed the title, body, destination or other fields, keep those changes on the page while offering the other draft. This also applies when the account or board check finishes after typing begins.
- A reply that arrives after the first tap should keep the writer in the editor. Leave focus elsewhere if the writer has moved on. Preserve the selection and Undo history of a live edit. Record paste, cut and drop in the submitted Markdown even when the rich editor consumes the event.
- An unlisted board can still accept posts. Check the saved board ID for the current member. **Resume** opens a writable hidden board on its own form and keeps it out of the board picker. An unavailable destination requires a new choice before posting.
- **Compare copies.** Identify the device and account drafts separately. When the member can still post to the destination, show its name, the saved title, a short plain-text passage and the last save time when known. Compare only eligible copies. Share one summary only when the recorded body and topic settings match exactly. Keep both save times and Resume choices with independent revision and discard checks.
- **Resume and autosave.** A device copy can differ from the account even when it records the current account revision as its base. After an explicit Resume, show both versions for review in that case. Keep the decision pending across a failed lookup and reload. Typing during that check or discarding just the displayed device copy must preserve the other account copy. Never store draft text in browser history.
- After the writer discards the previous device copy, save the new text without waiting for another keystroke. Once a conflict is settled, changing boards must still save and submit the new destination. Where Undo is available it restores the original board with a fresh save identity. An older discard or posting receipt must leave the restored draft available.
- **Undo across boards.** Keep the Undo button focused through a background account check. Pause editing during restoration and return keyboard focus to Resume. An older check must leave the restored choices intact. Preserve a newer device or account save made in another tab.
- Discard with Undo keeps the same device and account copies until the window closes. A save acknowledgement can update the account revision recorded on the same device write, including when another tab opens it. Committing the discard clears that device write if its content and write identity still match. Account removal still uses the checked row and revision. A subsequent edit creates a fresh device write that an older discard must preserve, even if the words are identical.
- **Complete form recovery.** The plain-body key remains readable by older tabs. Its `rb-draft-state:{username}:{form action}` companion stores version 1, the matching body, and the enabled wrapper fields (`title`, `board_id`, `is_anonymous`, `to`). Title-only work is a draft. Explicit empty/false values remain meaningful; absent, disabled and unavailable fields are not restored as active controls. Existing body-only drafts remain readable. Wrapper edits autosave independently of body edits, including board-rail and recipient-picker changes (ADR 0052).
- **Checking draft…** covers initial restoration. Input entered during restoration wins field by field, including a deliberate clear or uncheck. **Saved on this device** requires the matching body and state records to read back together. **Saved to your account** identifies an acknowledgement for the current account, context, row, revision and snapshot. **Unsaved in this tab** offers **Retry** and **Copy text**. A change from another tab triggers a fresh check.
- The **Drafts** page (`/drafts`, under Account settings and the identity menu) lists server and browser-local drafts with readable destinations and a preview. Resume opens the appropriate composer; owned server copies also prefill through ordinary GET forms without JavaScript. Missing board information requires an explicit choice. Inaccessible, closed or merged destinations do not silently move a draft into another conversation; the saved copy remains available.
- **Completing a resumed copy.** Resume keeps the new form's submission identity and binds cleanup to the exact saved row and revision. The owner, context, body and every recorded wrapper field must still match; a newer revision or recreated row survives. A list label is not a message's group title. After permitted server prefill, enhancement removes the one-use `draft` query from the current history entry while retaining other query values, the reply anchor and submission history. This lets reload/Back recover an uncertain local attempt even if the send committed and removed its server draft.
- **Signed-out** users' drafts still save locally; after sign-in they are moved to the member's key automatically and restore into the composer.
- **Server-side draft sync** complements local recovery for authenticated members through the `server_drafts` table and is default-on. Saves carry row identity and revision, and coalesce while an earlier save is pending. A conflict shows named browser/server copies, the body and applicable wrapper fields, and identifies differing fields before offering **Keep device copy**, **Use account copy** or **Overwrite account copy**. Each choice uses the latest displayed server copy and current local edits. Disabling `server_drafts` leaves local recovery available. See `docs/runbooks/server_drafts.md`.

## 9. Submission & Feedback

### 9.1 Pre-submit validation

Before a send is allowed: non-empty after trim (or has an attachment); within length limits (§11); required wrapper fields present (title + board for New Thread; recipient for DM); passes content filters; the user is authed, not banned/suspended, allowed to post here (board `post_min_role`, thread not locked, DM permitted), and not rate-limited.

### 9.2 States

`empty` (Send disabled) → `typing` → `sending` (disabled + spinner, **double-submit guarded** via a transient idempotency key) → `success` (clear input, clear draft) or `error` (keep text, surface the reason, offer retry).

### 9.3 Optimistic flow *(target design — deferred; ADR 0020)*

- **Reply / DM (target):** the message inserts immediately as "sending", reconciles on server ack, and on failure **rolls back with a toast** and restores the text (nothing lost). **Shipped behavior is a full navigation** — optimistic insert/reconcile remains a deferred follow-up per ADR 0020.
- **New Thread:** show progress, then **navigate to the created thread** on success (its first post is the OP).

### 9.4 Error taxonomy

| Error | What the user sees |
|---|---|
| Network | Inline "couldn't send — retry"; text preserved. |
| Not authed | The **join-bar** / sign-in CTA (no redirect). |
| Banned / suspended | Read-only state with a clear message (ADMIN.md §1.2). |
| No permission | "You can't post in this board/thread." |
| Rate-limited | "You're posting too fast — try again in {n}s." |
| Content blocked (word/link filter) | Inline explanation of what's blocked (ADMIN.md §3.8). |
| Held for approval | "Your post will appear after a moderator approves it." |
| Too large | Length/attachment-size message with the limit. |
| Thread locked mid-compose | Composer disables with a notice; the draft is kept. |

### 9.5 Signed-out

The composer slot renders the **join-bar** ("Sign in to reply/post") for New Thread & Reply — no redirect, draft preserved. DMs require auth to open at all.

### 9.6 Edit mode (same composer, reused)

**Editing your post** opens the published Markdown with a tab-lifetime notice. Cancel closes a clean correction. A dirty correction offers **Keep editing**, **Discard changes** and **Copy my correction**. Explicit discard returns the field and its pending upload state to the published version.

Each ordinary edit carries a content-bound `edit_base`. A readable target with a missing, invalid or stale base returns 409 with **Current published post** and **Your correction**. **Resume my correction** opens the proposed text for review. **Save changes** explicitly submits it against the displayed version. A 422 keeps the submitted correction and original base. A completed exact retry can report **This correction was accepted earlier** after a later change. Current read access, ownership and the edit policy govern each outcome. Wiki editing keeps its own revision and reason. [Decision record](docs/adr/0068-discussion-composer-edits.md)

## 10. Preview

**Preview** sends the current Markdown to the server renderer used for published content. Changes withdraw the previous render. A failed request shows **Preview unavailable** and **Retry**. On a computer the preview opens under the words, which stay in use, and follows them; **Hide preview** closes it. On a phone **Write** brings the words back. Both restore writing focus and selection. Each result belongs to a mounted form, editor mode and content generation.

On a phone’s writing page Preview takes the words’ place. There it opens only when asked: **Start with the preview pane open (source mode)** (Settings → Composing) applies everywhere else, and a choice made on the page isn’t remembered (ADR 0077).

## 11. Validation, Limits & Safety

| Control | Default | Configured in |
|---|---|---|
| Min length | non-empty (or has attachment) | core |
| Discussion body and topic title | 20,000 and 160 Unicode code points | LIMIT_POST_BODY_MAX and LIMIT_THREAD_TITLE_MAX |
| Live character counter | appears near the limit | core |
| Max images / attachments per post | board-level + new-user gate | ADMIN.md §4.2 / §3.8 |
| Link limit for new accounts | capped/blocked until a threshold | ADMIN.md §3.8 |
| Word & link filters | block / flag / hold per rule | ADMIN.md §3.8 |
| Rate limit / new-user throttle | posting-frequency caps | ADMIN.md §3.8 |
| Sanitisation | allowlist render; no raw HTML/scripts | PRODUCT_DESIGN.md §9.5 |
| Banned / suspended | composer read-only / replaced | ADMIN.md §2.4 |
| Idempotency | one logical submit = one post (short-lived/transient dedupe; §14.3) | core (§14) |

The discussion counter follows the native form encoding. CRLF costs two code points. The body counts all submitted text, and the title counts after PHP trim. Paste preserves the complete input. The server enforces the configured limits.

Safety notes: the rich surface **never** stores HTML — Markdown only, rendered server-side through the allowlist; pasted content is sanitised on the way in; spoilers/mentions/embeds are resolved at render time, not stored as live markup.

## 12. Accessibility & i18n

- **Fully keyboard-operable:** every toolbar action has a shortcut and is tab-reachable; the rich surface never traps focus (`Esc` then `Tab` leaves).
- **Screen readers:** the editor exposes a labelled multiline textbox role; formatting changes and upload progress/errors announce via polite live regions; the mention/emoji popovers are ARIA comboboxes (`aria-expanded`, `aria-activedescendant`). A **plain-`<textarea>` fallback** mode is always available (and is what no-JS users get).
- **Focus management:** opening a picker preserves the caret; closing returns focus; toolbar buttons don't steal the selection.
- **Visible focus, AA contrast** (theme tokens), and **`prefers-reduced-motion`** respected (no animated inserts).
- **Paste as plain text:** `Cmd/Ctrl+Shift+V`.
- **i18n / RTL:** placeholders and labels localisable; right-to-left text supported; shortcuts adapt to the platform modifier.

## 13. Responsive & Mobile

- On a full topic the one-line reply dock opens on input. **Expand** opens the same draft in a dedicated writer, with topic context and posting identity above the body and **Reply** in the first line, where a keyboard doesn’t cover it. On a computer, choosing the topic’s name there shows excerpts from the discussion, beside the column from 1152px (ADR 0078). **Back** returns to the inline reply with its contents intact. A correction opened with **Expand** is the same page (ADR 0077). At widths up to 860 CSS pixels Source is in Format; up to 360, an attributed opening quote can fold and Discard moves into Format too. Minimize preserves text and identity.
- On phones **Insert** exposes the image action and its per-image limit. Selected files, upload errors, validation errors, and draft recovery can expand the form. In viewports 480 CSS px high or shorter, and on phones with scripting off, the reply form stays in document flow.
- A new topic opens a dedicated page with **Create topic** in its first line. On a phone the destination disclosure contains board and tag details. On a computer the board, the title and the tags are lines above the words, in one column.
  - At 860 px and narrower the disclosure starts closed, because it floats over the title and body when open. It opens on load only for an error, a missing board, or a tag prefill the board can take. Wider than 860 px it is always open, and its parts are lines of the page. Without JavaScript it opens in general mode, on a fixed board that takes tags, and on an error (ADR 0070).
- Discussion writers put formatting under **Format** and links, references, emoji and uploads under **Insert**. On phones, tool buttons have at least 44 px tap targets. When a member pins the full formatting row, it scrolls horizontally within the editor.
- **Send vs Enter on mobile:** soft-keyboard `Enter` inserts a newline; sending is the explicit button (override of the desktop Enter-to-send default).
- **Attachments:** camera / photo-library picker; clipboard image paste supported.
- At 640 CSS px and below, the emoji picker and inline suggestions for mentions, references, emoji, and slash commands open as bottom sheets. Both sheets sit above the software keyboard and fit within the visible viewport as it resizes. The emoji picker's search field can raise the keyboard when it receives focus. On a phone’s writing page the suggestions stand over the tools at the foot and the words end above them, so the line being typed stays in view (ADR 0077).
- When available, the browser's top layer keeps the sheets clear of the composer mount and sticky header. Browsers without the Popover API use the keyboard-aware positioning inside the mount. At wider widths, the menus open beside their editor or toolbar control.
- Changing the reference query clears its old options before the next result arrives. Moving focus outside the editor and reference sheet dismisses both visible options and pending results. A replaced Inbox form releases its pickers and outstanding requests.

## 14. Architecture & Implementation

### 14.1 One component, four mount configs

One client component takes a small config and nothing else changes. The block below is the logical config, not a JavaScript factory: `composer_shell.php` carries it on each server-rendered `form.composer` as `data-composer-context` / `data-composer-target-id` / `data-composer-instance` / `data-upload-max-bytes` (plus optional `data-no-draft`, `data-no-wysiwyg`, `data-thread-composer`), and `composer.js` enhances every such form:

```js
Composer({
  context:    'new_thread' | 'reply' | 'dm' | 'edit',
  targetId,                 // boardId | threadId | conversationId | postId
  hasTitle:   boolean,      // New Thread only
  recipient,                // DM only
  placeholder,
  submitUrl,                // the context's endpoint (§2)
  permissions,              // canPost, locked, allowImages, allowAnonymous…
  limits                    // maxLen, maxImages, linkPolicy…
})
```

All feature logic (editing, toolbar, shortcuts, mentions, media, drafts, validation) lives **in the component** — contexts differ only by config. The component is also what powers **edit mode**.

### 14.2 The WYSIWYG editor — engine decision

ADR 0013 selects **Milkdown** for the optional WYSIWYG layer because it is Markdown-native while still providing a rich ProseMirror editing surface. The fallback ladder remains Tiptap/ProseMirror, then a CodeMirror/ink-mde-style live-Markdown surface, but those are no longer active implementation paths unless Milkdown fails future acceptance gates.

Avoid heavy block-document editors — **the composer is an input system, not a mini document editor.**

**Non-negotiables:**

- **Markdown is the canonical document.** Serialize editor state → Markdown on every change (drafts) and on submit. **Reject editor-specific canonical storage** (never persist ProseMirror/Tiptap JSON as the source of truth) — storage stays portable.
- **Semantic round-trip fixtures** are part of the acceptance tests: authored Markdown loads in the editor, preview renders through the server pipeline, and submitted output matches final rendered HTML. No-op edit tests protect legacy Markdown from accidental serializer rewrites.
- The shared component, the no-JS `<textarea>` fallback, the source-mode textarea, the server-side render/sanitise path, and idempotent submit (§14.1, §14.3) hold regardless of engine.
- The committed `/assets/wysiwyg-composer.js` and `/assets/wysiwyg-composer.css` bundles are built from `src/client/wysiwyg/*` by `npm run build:wysiwyg`; deployment serves static files only.

### 14.3 Progressive enhancement & the submit path

- Server renders a `<form>` with a `<textarea>` holding the Markdown. `public/assets/composer.js` builds the shared bridge for toolbar, preview, drafts, uploads, slash inserts, and `@`/`#` suggestions. When both `rich_composer` and `wysiwyg_composer` are enabled, the committed Milkdown bundle registers a bridge adapter and hides the textarea behind the WYSIWYG surface.
- **No JS, `wysiwyg_composer=false`, or adapter failure → the textarea posts the form**; the server renders Markdown → sanitised HTML. **`rich_composer=false`** is the broad emergency kill switch and prevents all enhanced composer assets from loading.
- **Server submit:** validate → run content filters → persist `body` (Markdown) + cached `body_html` (sanitised) → update counters → fan out notifications (PRODUCT_DESIGN.md §9.6) → parse mentions → notify. Wrapped in a transaction; returns the rendered post for the client to reconcile.
- **Idempotency:** every shared shell server-renders a fresh idempotency key. The first successful topic, reply, DM start/reply, post edit, or wiki edit records `(user, hashed key, context) → result` in the existing `submission_idempotency` ledger inside the write transaction; retries replay the matching result and cross-context key reuse is rejected. JavaScript's in-flight guard is immediate feedback, not the consistency guarantee.

### 14.4 The payoff

All four contexts share the Markdown renderer and editor. Each form keeps its own permissions, destination, validation and recovery rules.

## 15. Unified Feature-Surface Matrix

A check marks an available shared capability. Each mount also applies its own feature flags and permissions.

| Feature | New Thread | Reply | DM | Edit |
|---|:--:|:--:|:--:|:--:|
| WYSIWYG/source-mode Markdown editing | ✓ | ✓ | ✓ | ✓ |
| Formatting controls and active states | Format and Insert | Format and Insert | DM toolbar | Format and Insert for ordinary edits |
| All keyboard shortcuts | ✓ | ✓ | ✓ | ✓ |
| @mentions / emoji | ✓ | ✓ | ✓ | ✓ |
| Image upload / paste / drag | ✓ | ✓ | ✓ | ✓ |
| Drafts & autosave | ✓ | ✓ | ✓ | Tab-only correction |
| Preview toggle | ✓ | ✓ | ✓ | ✓ |
| Validation / limits / filters | ✓ | ✓ | ✓ | ✓ |
| Optimistic send + rollback *(deferred — ADR 0020; shipped: full navigation)* | n/a (navigates) | ✓ (target) | ✓ (target) | ✓ (target) |
| Accessibility surface | ✓ | ✓ | ✓ | ✓ |
| Form-specific controls | Title and destination | Expand and quote | Recipient | Save changes and conflict review |

Discussion-specific controls belong to topic, reply and ordinary edit forms. Direct messages and wiki edits retain their own submission and recovery contracts.

## 16. Cross-Doc Deltas & Schema

### 16.1 Changes to the other docs

- **PRODUCT_DESIGN.md** — this doc is the authoritative composer spec referenced by §6.5. Open question **#2 (post markup) is resolved: WYSIWYG/source-mode editing over canonical Markdown.** **@mentions** are promoted from "deferred" to **P1** (they live in the composer). The `Cmd/Ctrl+K` shortcut is reconciled (link inside the composer; search / `r` / `c` outside).
- **ADMIN.md** — the composer consumes ADMIN-owned controls: word/link **filters**, **attachment limits**, **edit window**, **approval hold**, and **new-user gates**; board settings (`allow images`, `post_min_role`, `allow_anonymous`, `edit_window`) gate it.
- **USER.md** — composing preferences (§4.5: **Enter-to-send vs Cmd/Ctrl+Enter**, attach-signature default, draft behaviour) drive the composer's per-user defaults. The **Anonymous** posting mode (USER.md §2 / ADMIN.md §1.3) is a composer affordance where the board allows it.

### 16.2 Schema additions

- **`attachments`** — uploaded files referenced from Markdown, with ownership, limits and moderation. The canonical shape is SCHEMA.md §4: built by `0043_attachments`, with `0058_phase4_carryover_foundation` adding the scan/quarantine/download-name columns and `idx_attach_scan`. Files are addressed by an unguessable `storage_key` (there is no `path` column), carry a `sha256`, move `temp → finalized → deleted`, take their `visibility` from the parent at finalize, and a `purpose` separates post/DM media from brand and avatar uploads.

- **`posts.body` already stores Markdown** (canonical) and **`posts.body_html`** the cached sanitised render (PRODUCT_DESIGN.md §8) — no change needed; this doc just fixes the markup *flavour* as Markdown.
- **Drafts** keep a local `localStorage` recovery copy for new-topic, reply and DM composers (edit forms opt out, §8). Authenticated cross-device sync uses `server_drafts` (`user_id`, `context_key`, `revision`, `title`, `body`, `metadata`, `updated_at`, `expires_at`), default-on and independently reversible through the feature flag.
- **Mentions** are parsed at submit; an optional `post_mentions` lookup table can speed "who was mentioned" queries if needed (P2).
- **Content references** use `content_references.target_type ENUM('board','thread','post','tag')`; migration `0071_content_reference_tags` added `tag` so WYSIWYG `#` tag suggestions and `/tags/{slug}` links can resolve through the same read-gated reference-card path.

## 17. Phasing & decision records

### 17.1 Original priority allocation

> **Priority tier ≠ delivery phase (DECISIONS §2).** The P0/P1/P2 labels below preserve the original priority rationale; current feature availability is owned by `FeatureFlags::DEFAULTS` and the feature runbooks. In delivery terms, Phase 1 shipped the no-JS `<textarea>` Markdown baseline; Phase 2 added @mentions and the DM mount; and Phase 3 delivered the unified rich Composer plus server-side draft sync. The Milkdown WYSIWYG adapter (ADR 0013) and `server_drafts` graduated to default-on on 2026-07-02. Optimistic send/reconcile remains deferred in ADR 0020.

- **P0** — the shared `Composer` + Markdown editing core (bold/italic/strike/inline-code/quote/lists/links), Enter-to-send + core shortcuts, **drafts** (localStorage), validation, signed-out join-bar, **edit reuse**, the no-JS/source-mode `<textarea>` fallback, and the accessibility baseline. **Optimistic send + rollback remains a P0-priority follow-up, not a shipped behavior** (ADR 0020).
- **P1** — @mentions + emoji picker, **image upload/paste/drag**, code blocks (+language), limited headings, spoilers, **preview toggle**, toolbar overflow, board-aware limits, character counter, content-filter integration.
- **P2** — file attachments, link unfurl/embeds, tables, task lists, `#board` references, custom emoji, a slash-command (`/`) menu, GIFs/polls.

### 17.2 Decision records

The original composer question register is consolidated in
[DECISIONS.md](DECISIONS.md) §6. Current implementation and rollout decisions
are recorded by the owning ADR and runbook; proposed work belongs in a new ADR.
This surface specification has no separate decision backlog.

## 18. Changelog

| Version | Date | Notes |
|---|---|---|
| v0.22 | 2026-12-23 | The slimmer computer layout (ADR 0078). From 861px a new topic, an expanded reply and an expanded correction are one 780px column: the action in the first line, then where it goes and who is writing, a new topic’s title and tags, the tools and the words. The **Write**, **Preview** and **Source** tabs are gone; Preview opens under the words. A list has no **New topic** of its own, except a board without topics. |
| v0.21 | 2026-12-22 | The slimmer phone layout (ADR 0077). At 860px and narrower a new topic, an expanded reply and an expanded correction are one writing page with its action in the first line and its tools along the foot; Preview takes the words’ place there and opens only when asked; Source is in Format; suggestions no longer cover the line being typed. New message is a page there, with the message box’s one resting line. **New** in the top bar starts topics at every width. |
| v0.20 | 2026-12-20 | Thread view Stage 3 (ADR 0075): **Minimize** folds a topic's reply box at every width, the Inbox preview's included, and `Esc` in its editor folds it too, keeping the draft; Messages keeps `Esc` as leaving the editor. From 861px an expanded dock is capped at `max(40dvh, 23rem)` with the draft scrolling inside it. §7.1's image limit reads **5 MB**. |
| v0.19 | 2026-12-12 | §2: a tag prefill skips a Default topic board where the member cannot use tags, for the first open board where they can. The automatic choice counts only public boards as open, so it prefers them to private boards and still prefers a private board to a staff-only room (ADR 0070). |
| v0.18 | 2026-12-11 | Release B (ADR 0070): the four-tier default board and the admin **Default topic board** setting, the board hint, the tag prefill kept across a board change, Primary-first tags with **More tags** without JavaScript, the enhanced picker (quick-picks, live five-tag count, alias matching, a truthful no-match line), the placement notice, and when the phone destination disclosure opens. [Evidence](docs/evidence/composer-taxonomy-release-b/README.md). |
| v0.17 | 2026-12-09 | Dedicated topic entry, inline reply and Expand, confirmed draft status, ordinary edit comparison and discussion submission receipts. |
| v0.16 | 2026-12-07 | §13: the phone emoji sheet rests on the software keyboard that its search field raises (`--keyboard-inset`) and fits the space still visible (`--visual-viewport-height`). It had stayed fixed to the layout viewport's bottom, behind the keyboard, and ran past the visible area. While open, the sheet is a manual popover in the top layer: the New Topic modal's transform had made the modal its containing block, and the reply dock's stacking context had left the sticky top bar over its header and search. Without the Popover API it stays in its mount. [Evidence](docs/evidence/phone-emoji-sheet-2026-12-07/README.md). |
| v0.15 | 2026-11-07 | The Inbox reading pane's reply box is the shared resting dock: one line with a 44px Reply until someone answers, opened by focus or a draft, and folded again by Minimize at 860px and below, which had changed nothing there. Beside the 410px queue the pane is now about 600px with the board rail open, so its reply box shows the whole formatting row; the 30rem pane rule (v0.14) still applies to any narrower pane. The Emoji trigger draws a stroked glyph instead of printing a colour emoji into the chrome (PRODUCT.md, Emoji). ADR 0029 follow-up (2026-11-07, critique). |
| v0.14 | 2026-11-07 | §4 responsive overflow also applies inside the Inbox reading pane when it is narrower than 30rem — about 340px with the board rail open in the shared 1280px frame — so its reply box keeps Link and the named overflow instead of clipping Spoiler and Link. On phones and in that pane the reply box's action bar wraps instead of clipping the identity and the Anonymous label, and the anonymity notice takes its own line at every width instead of covering Discard. ADR 0029 follow-up (2026-11-07). |
| v0.13 | 2026-09-25 | Reconciled with the shipped composer. The DM submit target is `POST /messages` / `POST /messages/{id}` (§2). Local drafts use `rb-draft:{username}:{form action}` keys, edit forms keep none, drafts clear on the next loaded page, and signed-out drafts migrate automatically at sign-in (§8). The Drafts list is the `/drafts` page. The §14.1 mount context is `new_thread`, carried as `data-composer-*` attributes. §16.2 points to SCHEMA.md for the `attachments` shape instead of repeating the superseded `path`-column DDL. |
| v0.12 | 2026-09-23 | Replaced obsolete local-only-draft and Phase 3 planning language with the shipped `server_drafts` contract. Consolidated the original question register into DECISIONS and ADRs. |
| v0.11 | 2026-09-23 | Upload readiness, explicit failure recovery, interrupted drafts, cancellation, server pending-image validation, and wiki attachment finalization. Local evidence is separate from production/device verification. |
| v0.1 | 2026-06-19 | Initial composer design. One shared component across New Thread / Reply / DM (+ edit) with an identical feature surface; **hybrid live-Markdown** editing model (resolves PRODUCT_DESIGN.md markup question); toolbar; full keyboard shortcuts (Cmd/Ctrl+K reconciled); mentions/emoji/references; attachments/images/embeds; drafts & autosave; submission/feedback + edit mode + error taxonomy; preview; validation/limits/safety; accessibility & i18n; responsive/mobile; architecture (one component + mount config, hybrid editor, progressive enhancement); the unified feature-surface matrix; `attachments` schema; phasing & open questions. |
| v0.2 | 2026-06-19 | Framework integration: resolved the editor engine to a **spike ladder — Milkdown first**, then Tiptap/ProseMirror, then CodeMirror/ink-mde (§14.2). Added non-negotiables: **reject editor-specific canonical storage**, **Markdown round-trip fixtures** in acceptance tests, and "the composer is an input system, not a mini document editor." |
| v0.3 | 2026-06-26 | Wording/citation fixes: corrected the **Drafts** sidebar quick-filter cross-ref **§6.2 → §5.2/§6.5** (§8); reframed post **idempotency** as a **short-lived/transient dedupe** (double-submit + brief client retries, not durable persistence), with a durable post-idempotency column **foreshadowed in SCHEMA §8, not yet committed** (§9.2/§11/§14.3). |
| v0.4 | 2026-06-26 | Consistency fix: §17.1 now maps the P0/P1/P2 *priority* tiers to *delivery* phases — Phase 1 = no-JS Markdown baseline, Phase 2 = @mentions + DM, the unified rich `Composer` = Phase 3 Gate A, server draft sync = Phase 3 Gate B — resolving the "P0 composer vs Phase 3 delivery" ambiguity (PRODUCT_DESIGN §13.1 / PHASE_3_PLAN). §6.1 @mentions clarified as priority P1 / delivery Phase 2. |
| v0.5 | 2026-07-02 | WYSIWYG closeout: recorded ADR 0013's Milkdown selection, the `wysiwyg_composer` narrow flag under the `rich_composer` kill switch, source-mode textarea contract, adapter-based `@`/`#` pickers and chips, internal URL paste normalization, server-preview parity, no-op edit protection, committed static bundle, and `content_references.target_type='tag'` schema follow-up. |
| v0.6 | 2026-07-02 | `wysiwyg_composer` graduated to **default-ON** (GA 2026-07-02; reversible via `features` override; `rich_composer` remains the broad kill switch). §17.1 delivery note updated. Browser evidence split recorded: gate-a screenshots keep the textarea baseline via a seed pin; `wysiwyg-composer.spec.ts` proves the GA default mounts with no override. |
| v0.7 | 2026-07-13 | Slack-style shell closeout: one server-rendered shell now covers all four mount types across the eight `.composer-input` forms; the engraved icon toolbar and contained narrow overflow supersede the earlier sentence-case handoff detail. Desktop Enter-to-send is context-aware, `Cmd/Ctrl+Enter` always sends, touch soft-Enter stays editorial, and an in-flight guard prevents duplicate sends. Preview state follows the composing preference and source-mode initialization contract; every input gains a near-limit counter. Unicode and custom emoji use a server-backed autocomplete plus accessible dialog/grid picker. Image upload has a visible Attach path and compact in-box chips, with rich-mode reorder preserved in canonical Markdown. Inbox fragment replacement now destroys adapter/listener/request state before enhancing the next shell. All shared-shell writes consume the server-rendered idempotency token, and every identity-bearing mount honors `show_avatars`. Optimistic send, global navigation keys, edit-last, and a visual replying-to chip remain engineering follow-ups in ADR 0020. |
| v0.8 | 2026-07-14 | Corrected spoiler syntax to canonical `||spoiler||` and made preview parity explicitly include the shared responsive formatted-content presentation used by final post, DM, and living-brief renders. |
| v0.10 | 2026-08-09 | §7 link-unfurl row moved from "planned P2" to shipped: server-side unfurl behind three gates (flag, per-board opt-in, SSRF host allowlist), public boards only, never DMs, with author removal that survives an edit. ADR 0025; runbook `docs/runbooks/link_previews.md`. |
| v0.9 | 2026-08-03 | §3.3 gains the **plain-text paste = Markdown** rule. Rich mode previously let ProseMirror take a pasted Markdown document as literal text, one paragraph per line; the serializer then backslash-escaped every construct, so `posts.body` stored `\## Heading` and the published post rendered literal syntax (observed in production). Plain-text pastes now parse through the editor's own CommonMark parser, with fences/inline-code and `Cmd/Ctrl+Shift+V` as the literal escapes and internal-URL chip rewriting keeping priority. Covered by `wysiwyg-composer.spec.ts` (paste → rich structure → submitted post, plus both escapes). |
| v0.8 (2026-08-02 reconciliation) | 2026-08-02 | Language reconciled to shipped reality: §Scope/§2/§14.1 now say **four mounts** (edit is a first-class mount type in `composer_shell.php`, matching the v0.7 closeout); every "all three contexts" phrase updated; the §2 on-success row, §9.3, and the §15 optimistic-send row are annotated **deferred per ADR 0020** (shipped behavior: full navigation). No contract changes. |
