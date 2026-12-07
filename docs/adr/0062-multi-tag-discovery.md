# ADR 0062 · Multi-tag discovery

Accepted on December 7, 2026.

Discovery and the compact-header prototype were developed and verified independently. After the prototype passed its browser matrix, the combined Release 2 rollout adopted the responsive header. [Header promotion decision](0063-responsive-create-control.md)

Discussions and full-text search can intersect up to five public tags. One subject keeps its existing `?tag=slug` link. Two to five use `?tags=a,b` in canonical slug order. The tag detail page remains the destination for following a single subject. Counts, related links and scoped search share the viewer’s listed-board boundary. An intersection carries its subjects and return URL into New topic.

Each board row can show up to two subject links below the title when tagging is enabled globally and on that board. The starter avatar respects the reader’s preference and the existing activity column remains in place.

Release 2 uses the existing schema. Primary tags, tones and ordering are a separate delivery. A public-home setting can be revisited after a guest has navigated a populated tag catalogue on a phone. Boards remains the public home. [Release 1 decisions](0061-tag-first-discussions.md)
