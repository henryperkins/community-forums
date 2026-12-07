---
name: create-menu-subheader
description: Maintain the RetroBoards member create menu, its shared row, and the native and enhanced New topic and New message journeys.
---

# Member create menu

The shared row is rendered by `templates/partials/subheader.php`. Keep board and topic breadcrumbs there. On directory pages the row carries the current context or heading. The shared create partial appears in the global bar above 860 CSS pixels and in this row at smaller widths. Boards, Tags and Connections belong in the side rail’s Explore group, including the phone drawer. [Responsive creation decision](../../../docs/adr/0063-responsive-create-control.md) · [Directory navigation decision](../../../docs/adr/0046-directory-navigation-in-the-rail.md)

Keep New topic and New message usable as native links. On an authorized board or topic, both the menu and the direct New topic link used when `dms` is off carry the board and local return destination. Guests get a row only when there is leading content. On Messages, check dialog focus and draft recovery if the enhanced New message action changes. [Repository guidance](../../../AGENTS.md) · [Create-menu integration tests](../../../tests/Integration/Core/AppCreateMenuTest.php)

## Browser evidence

Use a seeded, disposable `retroboards_e2e_*` database. For a focused check, create a fresh capture directory for each invocation. From `tests/browser`, this Bash example runs the 320 px member journey and keeps named screenshots, result JSON and Playwright artifacts together. [Browser fixture setup](../../../tests/browser/README.md)

```bash
mkdir -p test-results
run_dir=$(mktemp -d test-results/create-menu.XXXXXX)
RB_EVIDENCE_DIR="tests/browser/${run_dir:?}" npx playwright test create-menu-subheader.spec.ts --project=mobile -g 'member route matrix 320px'
```

Choose the spec, project and case for the change. `RB_EVIDENCE_DIR` resolves from the repository root. The two create-menu specs also honor Playwright’s output directory for their captures when the variable is unset. Copy selected evidence from the new run when updating a dated record. [Release verification contract](../../../docs/adr/0051-simpler-release-contract.md)
