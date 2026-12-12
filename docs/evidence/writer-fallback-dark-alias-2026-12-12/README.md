# Writer fallback keeps a package's dark-only colours

**Date:** 2026-12-12 (UTC) · **Base:** `8a60fbd1` (main after #114) · [ADR 0070](../../adr/0070-composer-taxonomy-and-tag-governance.md)

## The defect

For an active theme package that omits some writer colours, `BrandPalette::writerFallbackCss()` emits a light rule, `.writing-form{…}`, and dark rules for dark mode and system dark. The light rule has no mode in its selector, so it also matches in dark mode. When a package set a colour only in `dark_tokens`, the dark rules left it out, and the light fallback won inside the writer: the composer showed the fallback shade instead of the package's dark colour.

## The fix

The dark rules now set `inherit` for every alias the light rule falls back on but the package supplies in dark mode. Package colours are declared on the root element (`ThemeBuildService::emitCss()`), and the Forum declares its writer aliases only at the root, so inheritance hands the writer the package's own dark value. `BrandPalette::CSS_VERSION` moves to 6 so cached `/brand.css` responses are replaced.

## Browser check

[`probe/emit.php`](probe/emit.php) builds a package that sets `--text-body` only in dark mode (`#fafafa`, with dark `--text` `#eeeeee` and light `--text` `#1a1a1a`) and prints the package CSS and the writer fallback CSS. [`probe/cascade.mjs`](probe/cascade.mjs) loads them with the Forum's own alias values and reads the resolved `--text-body` outside and inside `.writing-form`, with Playwright 1.61.1.

Main, before the fix, in the writer form: light `#1a1a1a`, dark `#eeeeee`, system with OS dark `#eeeeee`, system with OS light `#1a1a1a`. The same in Chromium and WebKit.

This branch:

| Engine | Mode | Page | Writer form |
|---|---|---|---|
| Chromium | light | `#243247` | `#1a1a1a` |
| Chromium | dark | `#fafafa` | `#fafafa` |
| Chromium | system, OS dark | `#fafafa` | `#fafafa` |
| Chromium | system, OS light | `#243247` | `#1a1a1a` |
| WebKit | light | `#243247` | `#1a1a1a` |
| WebKit | dark | `#fafafa` | `#fafafa` |
| WebKit | system, OS dark | `#fafafa` | `#fafafa` |
| WebKit | system, OS light | `#243247` | `#1a1a1a` |

In dark mode the writer now matches the package (`#fafafa`). Light mode keeps its paired fallback (`#1a1a1a`, the package's light `--text`); the page outside the writer is unchanged in every mode.

This is a cascade check on the emitted CSS, not a full composer journey: the Release B contrast spec's package sets no dark-only writer colour, so it does not reach this case.

To reproduce from the repository root, with `tests/browser` dependencies installed:

```
php docs/evidence/writer-fallback-dark-alias-2026-12-12/probe/emit.php > emit.json
node docs/evidence/writer-fallback-dark-alias-2026-12-12/probe/cascade.mjs emit.json
```

Pass a path to another revision's `BrandPalette.php` as `emit.php`'s argument to compare.

## PHP tests

`BrandPaletteTest::test_writer_fallback_restores_an_alias_the_package_supplies_only_in_dark_mode` and the dark-only `--text-faint` in `AppThemePackageTest::test_incomplete_package_receives_writer_fallback_without_operator_colours` failed before the fix and pass with it.
