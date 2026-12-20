# ADR 0073 · Follow-ups to the icons work

Proposed on 2026-12-20; accepted when it merges. The owner asked on 2026-12-20 for five defects left over from the icons work ([ADR 0072](0072-icons-in-place-of-repeated-words.md)) or seen beside it to be fixed. Each was reproduced on `main` @ `595908a` before it was fixed. Item 4 follows the option recommended on the owner's decision card; the other option is recorded under it. [Evidence](../evidence/icons-follow-ups/README.md)

## 1. A lone console area keeps its mark

A board moderator's console tier holds one area, Moderation. Release 4's width rule hid every area's mark wherever the tier was narrower than the full eleven-area row needs, so the moderator's shield disappeared below about 1,294 px although one mark always fits. The hiding rule now applies only to an area that has company in the tier (`.admin-tier-item:not(:only-child)`), under both the standard and the Larger icons threshold. A lone area keeps its mark at every width; a tier of two or more areas is unchanged.

## 2. Status history words the forum's own reasons

A topic's Status history printed the reason stored with each change verbatim, so the forum's own changes read as codes in quotes: `“accepted_answer”`, `“accepted_answer_cleared”`, and `“phase4_backfill”` on the entry written when status history began. `ThreadWorkflowService::SYSTEM_REASONS` maps those three codes to words, and the entry prints the words after who and when, as `Open ← Solved · Site Admin · 1 hour ago · Cleared the accepted answer`. A reason a member typed stays in quotes, as typed. The stored codes, which the moderation log shares, are unchanged. Both copies of the list, a guest's in the topic header and Topic tools', use the one partial. The actor now follows a `·` too, where it used to run on from the previous state.

The same code can occur in free text and in a real event. Migration `0090` adds a nullable `reason_source` to `thread_status_history`. The service marks a status form submission as `member` and an automatic answer change as `system`. The form cannot set this field. Older answer codes stay quoted because a member could have supplied exactly the same text, actor and status transition. Only the original `phase4_backfill` entry can be identified without a source. It has neither an actor nor a previous status. Account deletion alone can explain a missing actor.

## 3. The Messages heading stays whole on a phone

At 390 px the Messages heading broke inside the word, and at 320 px it took three lines. The unlayered theme heading sizes overrode the smaller size for a narrow row. The heading also shared a line with the filters and search, which do not shrink. The narrow size now sits alongside the theme's other subheader sizes. The row keeps the heading whole and moves the filters and search below it when needed. The row packs from its end and stacks its wrapped line above (`row-reverse`, `wrap-reverse`). The `order` rules keep the visual and reading order aligned. At default text the row stays on one line from 360 px. At 320 px or with larger text, the controls can move below the heading.

At heights up to 480 px the compact heading keeps the privacy label available to assistive technology and leaves more room for conversations. A populated list and the standalone New message form have the same 8rem minimum height as a conversation, including without JavaScript. When the headers leave less room, readers can scroll the page to the list and scroll through the list independently.

New message shares the `.reading` class with an open conversation. Only a conversation has a message stream with its own minimum height. The layout uses `data-dm-conversation` to distinguish the two, so the first conversation row and the To field on New message can each scroll fully into view.

## 4. The phone's floating New topic hands over to the compact bar

On a phone a board's round New topic button floats over the list's bottom-right corner, so wherever the reader scrolls it covers some row's reply count. Moving it cannot fix that. Once the reader scrolls, the condensed board bar shows its own New topic, so the floating button now slides out of sight while that bar shows (`.board-view.is-condensed`) and returns when it goes. It stays focusable and keyboard focus brings it back, so it is still the keyboard path the condensed bar's `aria-hidden` relies on ([ADR 0027](0027-imladris-board-page-adoption.md) table, item 14). At heights of 480 px or less the condensed bar is hidden ([ADR 0071](0071-responsive-forum-header.md)), so there the button stays. Under reduced motion it goes and returns without sliding.

At enlarged text sizes a long breadcrumb can fill the screen before the board heading appears. The floating button stays until the bottom of the board heading passes above the sticky top bar's lower edge. One observer watches both the board heading and the compact bar's zero-height wrapper. The wrapper changes visibility even when a jump skips the entire heading in either direction.

The compact bar reserves a single line for New topic. Its height and the Topics heading's offset grow together with the text. Below 10rem of available width, a bar with New topic uses the thread title size and omits the decorative hash to keep the start of the board name visible.

On a narrow phone, Mark all read can move below the unread count. The script measures the Topics heading when it or the top bar resizes and when the viewport changes. It accounts for the space after pagination, where the heading reaches the end of its section. If pinning Topics would leave less than one 44px control visible there, Topics scrolls with the list. Focus offsets reserve space only for the headings that stay pinned. The compact New topic bar still works in either case.

At the top of a board the button can still cover part of the last row on screen. Moving New topic into the board header would push the first topic down 52 px at every phone width and remove the floating button planned in [PRODUCT_DESIGN](../../PRODUCT_DESIGN.md) §6.

## 5. A desktop top bar that runs out of room stacks its routes

At 200% text the signed-in top bar ran 254 px past a 1,440 px window, and under the forum's Large text it ran 5 px past an 861 px one. From 861 px the bar now keeps its single row while the row fits and takes its content's height, so enlarged text grows the row instead of spilling out of it; the theme's 72 px minimum is still the standard bar's height. Where the row would still run past the window once the name and search have yielded, `app.js` marks the bar `data-bar-stacked` and the primary routes take a row of their own under the lockup, search and account controls, as the phone bar's do. On a desktop that row starts at the lockup's edge, where the routes began, rather than centring as on a phone. The routes move last in the reading and focus order, as they do on a phone, so Tab moves row by row. The script measures the taller bar for the sticky offsets (`--topbar-h`), so the rail, the board's condensed bar and the panes start under it. Each check lays the single row out first, so the bar returns to one row when the text shrinks or the window widens.

The single row draws the lockup and routes first whatever their place in the document (`order`), so the script measures the row it would show even after it has moved the routes last. Restacking waits for the next frame after a resize the observer reports, so a stacked bar never resizes what the observer is measuring.

The stacked bar uses a grid. The lockup, search and account controls stay together on the first row. A long display name truncates within its column. The routes span the second row, so a long name cannot push the account controls onto a third row.

The Inbox queue and preview share an 8rem minimum height. On a short screen the page can scroll far enough to expose the full pane below the headers. This leaves room to read the title and body beneath Back to topics. The queue and preview retain their own scroll positions. At ordinary sizes the shell still fits the viewport. The same minimum keeps the queue reachable when JavaScript is off and the topic link opens the full page.

The phone Inbox keeps its single toolbar row and 44px actions ([ADR 0044](0044-inbox-control-and-snooze-polish.md)). The general theme's 1rem gutters used to consume 72px at a 36px root. The Inbox now owns its gutters, which range from 4px to 8px per side. When the row has at most 10rem for its contents, the unread badge gives up its extra margin and the combined view and sort control uses 2px of horizontal padding per side. This leaves room for For You and Needs Answer at 320px without shrinking the text.

At default text the bar is unchanged from 861 to 1,920 px: one row, 72 px, and no inline height. Without JavaScript nothing measures the bar, so it keeps its single row at the stylesheet's height, as today.

## What this amends

- **[ADR 0071](0071-responsive-forum-header.md), "Desktop uses a single row at least 72 px high from 861 px."** Desktop uses a single row at least 72 px high while it fits. Where enlarged text would make that row run past the window, the primary routes take a second row, as on a phone, and the script measures the bar's height for the sticky offsets as it does through 860 px.
- **[ADR 0072](0072-icons-in-place-of-repeated-words.md), release 4.** The tier's width rule hides the marks of a tier with two or more areas; a lone area keeps its mark.
- **[ADMIN.md](../../ADMIN.md) §9.2 item 2.** The same: a lone area, as a board moderator's Moderation is, keeps its mark at every width.
- **[ADR 0027](0027-imladris-board-page-adoption.md) table, item 14, and [ADR 0043](0043-create-menu-subheader.md).** The phone's floating New topic stays and stays the keyboard path, but it steps aside while the condensed board bar shows its own New topic.

## Consequences

- On short screens with enlarged text the document can scroll to reach the Inbox or Messages panes. The [browser checks](../evidence/icons-follow-ups/README.md) cover keyboard and touch access, the native links and form, and jumps across a board heading that starts below the viewport.
- At the top of a phone board the floating button still covers the last row on screen until the reader scrolls (item 4).
- Without JavaScript a desktop bar at 200% text still runs past the window, as it does on `main`; the bar's stacking needs the script's measurement.
- A stacked desktop bar is taller (about 181 to 188 px at 200% text up to 1,440 px), so less of the page shows under it; the alternative was a page that scrolls sideways under its own top bar.
- PHPUnit pins Status history's words (`AppPhase4GateATest::testStatusHistoryWordsTheForumsOwnReasons`). `tests/browser/icons-follow-ups.spec.ts` measures the moderator's tier at six widths and under Larger icons, both copies of Status history, the Messages heading at four phone widths and three text sizes, the floating button at rest, scrolled, under keyboard focus and on a short screen, and the top bar at five desktop widths and four text sizes, with its focus order, a return to one row and the bar without JavaScript. `tests/browser/row-marks.spec.ts` no longer excuses the board page's sideways scroll at 200% text.
- The bar stacks or unstacks in the window's resize handler, which runs before the next frame paints, so a layout read made straight after a resize can see the previous state, which is never painted. A spec that measures the bar after resizing waits a frame first: `forum-header.spec.ts` H3 now does. `create-menu-subheader.spec.ts` holds a stacked bar to the rule it already had for a wrapped route row (taller than the standard bar, with `--topbar-h` covering it). Both tests still fail on `main`, where the bar runs past an 861 px window under Large text.
