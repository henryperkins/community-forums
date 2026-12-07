# ADR 0061 · Tag-first Discussions

Accepted on December 7, 2026.

Discussions is the first link under Explore. It gives guests and members one place to browse topics across their listed boards. Boards stays the public home at `/`, and successful sign-in defaults to `/inbox`. A public landing-page setting is deferred until the guest journey has been tested on phones.

A new topic can have zero to five distinct, enabled public tags. The limit applies in both topic composers and on the server. A sixth selection returns a field error and preserves the draft. Existing topic assignments and the topic-tools editor retain their current behavior.

The shared create menu follows [ADR 0043](0043-create-menu-subheader.md). On a tag page or a filtered Discussions list, its New topic link and the page action carry the selected subject into the composer. Tag discovery uses the same listed-board policy for directory counts, search matches and topic rows. The tag page and Discussions share a row that identifies the topic by title, board and subject tags. Board and Inbox rows continue to show the starter’s avatar.
