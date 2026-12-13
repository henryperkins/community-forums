<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * When a topic row last moved, as a short stamp (ADR 0072): "15m" for the
 * eye, "15 minutes ago" for a screen reader, and the exact instant on the
 * element's datetime and title. Prints nothing for an empty or unreadable value.
 * The clock is read once, so the two forms can never name different units.
 *
 *   at  string  a UTC datetime
 */
$rowAt = (string) ($at ?? '');
$rowNow = time();
$rowShort = short_datetime($rowAt, $rowNow);
?>
<?php if ($rowShort !== ''): ?><time class="row-time" datetime="<?= $e(iso_datetime($rowAt)) ?>" title="<?= $e(human_datetime($rowAt)) ?>"><span aria-hidden="true"><?= $e($rowShort) ?></span><span class="sr-only"><?= $e(relative_datetime($rowAt, $rowNow)) ?></span></time><?php endif; ?>
