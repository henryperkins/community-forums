# ADR 0063 · Create in the desktop header and phone context row

Accepted on December 7, 2026 for the combined Release 2 rollout.

Above 860 CSS pixels, signed-in members open **New** in the global bar, after Search and before the pane controls and bell. A breadcrumb, page heading or toolbar keeps its context row. A row whose sole purpose was creation takes up zero height on desktop.

At 860 pixels and below, the 44 px create control stays in the context row. The phone header keeps its primary routes and drawer layout. With JavaScript off, the board rail is visible directly. Both placements use the same native topic and message links. With Messages disabled, the control links directly to New topic. Board context, selected subjects and the local return URL carry through to the composer.

This supersedes the desktop placement in ADR 0043 and retires its native conversation overflow caveat at 320, 390 and 860 px. At an 844 px viewport height with Large text, the room accounts for the rendered heading and the full Send button remains in view. [Previous decision](0043-create-menu-subheader.md) · [Measured layouts and keyboard checks](../evidence/compact-header-r2/README.md)

Discovery and header development used independent branches. Release 2 publishes them together with one rebuilt asset manifest. [Discovery decision](0062-multi-tag-discovery.md) · [Release verification contract](0051-simpler-release-contract.md)
