# ADR 0071 · Responsive Forum header and Boards title

Accepted on 2026-12-12 for the [six header changes](../superpowers/plans/2026-12-11-forum-header.md). This updates the header sizing guidance in [ADR 0069](0069-subject-discovery-release-a.md) and the signed-in Boards context label in [ADR 0046](0046-directory-navigation-in-the-rail.md). Route order, permissions, pane preferences and [creation behavior](0063-responsive-create-control.md) stay in force.

[Local verification and limits](../evidence/forum-header/README.md)

## Reading and focus

Document-scrolling pages grow with their content so the sticky header stays with the reader. Panes that own scrolling retain bounded heights. When enlarged headers leave too little room for Inbox or Messages, the page can scroll to expose the pane's minimum height ([ADR 0073](0073-icons-work-follow-ups.md), items 3 and 5).

The board observes its full identity against the current sticky inset and watches the compact bar's wrapper for scroll jumps. A change of inset replaces the observer. The compact bar takes over only after the full heading passes above the inset. Focused topic titles, unread actions and pagination links need clearance for the headers that remain pinned.

At heights of 480 CSS px or less the bar and topic headings scroll away together and the condensed copy is hidden. Above that height, the compact bar stays available. If pinning Topics below it would leave less than 44px for the list at the bottom of the page, Topics scrolls away with the list ([ADR 0073](0073-icons-work-follow-ups.md), item 4).

Closing the phone drawer restores focus without scrolling to the opener's original document position. A switch to the account menu hands focus to that control. Crossing the drawer breakpoint must leave focus on a visible control or main content.

## Spend space in this order

- Keep the labeled routes in source order and each action at least 44 × 44 CSS px. Desktop uses a single row at least 72 px high from 861 px; where enlarged text would make it run past the window, the primary routes take a second row, as on a phone ([ADR 0073](0073-icons-work-follow-ups.md) item 5). Keep search compact below 1180 px and the identity as an avatar below 1280 px. Reserve the avatar's full target even with a long name and all three counts at 99+.
- Through 860 px the first row carries the drawer, home, search and viewer actions. The labeled routes follow. A 116 px minimum accommodates a default-size phone at 320 px even as the first unread message arrives. The bell and counted routes reserve space at zero.
- Use the **inner bar width**. Below 27.5rem stack the numbers below the labels inside their targets. Below 17.75rem put four links in two pairs with inline numbers. This costs about 39 px at 320 px with Large text. Below 14rem place numbers under the second pair so doubled text can fit. The underline stays on the active target.
- The script measures the rendered bar for sticky offsets, panes and drawer geometry. Keep the conservative Release A allowances of 163, 171 and 175 px and corresponding menu limits before enhancement and without JavaScript. Their original [measurements](../evidence/subject-discovery-release-a/header-widths.json) describe the previous layout.
- Preserve uploaded logos and the full accessible home name. For a text identity, drop the generic bubble when space is tight. Below 3.5rem of available brand space show the bubble alone. Include the full name beside Close in the drawer.

## One directory title

For members on Boards, put the optional tagline and the configured directory H1 in the existing context row beside phone creation. The active Boards link identifies the route. The introduction, subject link, totals, sort and preview controls stay in the replaceable pane. Guests retain their welcome heading there. The default title is **Community boards**. No new branding setting is needed.
