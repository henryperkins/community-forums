<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * A count on a topic row: its mark and the number (ADR 0072). The noun stays
 * in the markup, clipped from sight, so a screen reader hears "2 replies"
 * once; the title repeats it for a pointer.
 *
 *   icon   string  the registry name, written as a literal string by each caller
 *                  so IconsTest counts it as drawn
 *   count  int
 *   noun   string  singular or plural, as the count needs
 */
$rowCount = number_format((int) ($count ?? 0));
$rowNoun = (string) ($noun ?? '');
?>
<span class="row-count" title="<?= $e($rowCount . ' ' . $rowNoun) ?>"><?= $this->partial('partials/icon', ['name' => (string) ($icon ?? '')]) ?><span class="row-count-n"><?= $e($rowCount) ?></span><span class="row-count-noun"> <?= $e($rowNoun) ?></span></span>
