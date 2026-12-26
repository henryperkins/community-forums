<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * When something happened, in two lengths (ADRs 0077, 0078): the few letters
 * drawn and the words read out, with the exact time on the title. The clock is
 * read once, so the two can never name different units.
 *
 *   at      string   a UTC datetime
 *   words   string   the words (default: "3 hours ago")
 *   class   string
 */
$eventAt = (string) ($at ?? '');
$eventNow = time();
?>
<time<?php if (($class ?? '') !== ''): ?> class="<?= $e($class) ?>"<?php endif; ?> datetime="<?= $e(iso_datetime($eventAt)) ?>" title="<?= $e(human_datetime($eventAt)) ?>"><span class="sr-only"><?= $e($words ?? relative_datetime($eventAt, $eventNow)) ?></span><span aria-hidden="true"><?= $e(post_short_datetime($eventAt, $eventNow)) ?></span></time>
