# ADR 0064 · Tag-powered saved feeds and daily digests

Accepted on December 7, 2026.

1. **Keep the chosen tag IDs after a merge.** A feed that referred to the retired tag becomes empty. Board settings shows “Unavailable tag” until its owner removes or replaces it. This preserves the meaning of a two-tag intersection when one tag merges into the other.
2. **Offer Save as feed from discovery.** Signed-in members can carry one to five tags from Discussions or a tag page into the native Boards settings form. The form suggests a name and checks the matching tags. Saving requires an explicit submission.
3. **Reject a selection where every chosen board has tagging turned off.** Creating or changing such a filter returns 422 with the choices intact. All boards and mixed selections remain available. Turning tagging off after a feed is saved suppresses activity from that board.

Saved feeds use the existing JSON column and match every selected tag. Writers omit an empty tag list, preserving the existing board-only encoding. Older applications reject the unfamiliar filter key and leave the tagged source unavailable.

Each tagged source in a version 1 daily digest records its own eligible post IDs at scheduling time. Anonymous posts are excluded across all digest sources. Every delivery attempt intersects those IDs with the original and current filters and rechecks board access, blocks, subscriptions, tag visibility and thread assignments. A later grant of access or tag assignment cannot add a previously ineligible post to that source. The same eligible post contributes once when several sources overlap. [Multi-tag discovery](0062-multi-tag-discovery.md)
