# Icons

The forum's icons are Microsoft's Fluent UI System Icons (ADR 0060), drawn
inline by `templates/partials/icon.php`.

- `icons.json` maps each forum icon name to its Fluent icon (`fluent`, the
  `@fluentui/svg-icons` file slug), the artwork sizes it is drawn from, and its
  styles. The first style listed is the one drawn by default; `filled` is
  drawn for a selected state when listed.
- `fluent/` holds the pinned sources from `@fluentui/svg-icons` 1.1.341 and
  their MIT licence. Every file is referenced by `icons.json`.
- `scripts` in `icons.json` lists the icons a script draws in the browser.
  The composer builds its toolbar there, so `public/assets/composer.js`
  carries the artwork for its names between `// BEGIN GENERATED ICONS` and
  `// END GENERATED ICONS`, and `actionIcon('name')` draws one.
- `bin/build-icons.php` validates the sources and writes
  `src/Support/IconSet.php` and each script's block. Do not edit either by
  hand; `composer check:icons` fails when one is stale.
- The admin console's flash marks are CSS masks in `public/assets/app.css`
  (`flash-success`, `flash-error`). Their data URIs carry the set's 16px path
  data, and `tests/Unit/Support/IconsTest.php` holds them to it.
- `catalogue.json` groups the icons and gives each a one-line job.
  `bin/build-icon-catalogue.php` writes
  `docs/design-system/icon-catalogue.html` from it: one self-contained page
  that shows every icon at each size and style, its Fluent name, its job and
  the files that draw it. The page lists call sites, so it goes stale when a
  file starts or stops drawing an icon as well as when the set changes;
  `composer check:icon-catalogue` and `tests/Unit/Support/IconCatalogueTest.php`
  fail until `composer build:icon-catalogue` is run again.

## Adding or changing an icon

1. Find the Fluent icon by meaning on <https://fluenticons.co> and note its
   slug, for example `comment_add`.
2. Add or change the entry in `icons.json`. Use sizes 16 and 20 for an icon
   drawn at the standard icon size, so it follows the member's icon size.
3. Add each source as `fluent/<slug>_<size>_<style>.svg` from the pinned
   release, for example
   `https://cdn.jsdelivr.net/npm/@fluentui/svg-icons@1.1.341/icons/comment_add_16_regular.svg`.
4. Run `composer build:icons`, then `composer check:icons`.
5. Draw it with `$this->partial('partials/icon', ['name' => '…'])`, or in
   the composer list it under `scripts` and call `actionIcon('…')`.
   `tests/Unit/Support/IconsTest.php` fails if a template, a notification
   type, the composer or a stylesheet draws an unmapped name, if the set
   carries an icon nothing draws, or if anything draws an icon by hand.
6. Give the icon a group and a one-line job in `catalogue.json`, written
   from the controls that draw it, then run `composer build:icon-catalogue`.
   Re-read the job whenever the icon gains or loses a use.
