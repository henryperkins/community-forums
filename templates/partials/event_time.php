<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * When something happened, in two lengths (ADR 0077): the words a computer
 * prints, which a phone only reads out, and the few letters a phone draws. The
 * clock is read once, so the two can never name different units.
 *
 *   at      string   a UTC datetime
 *   words   string   the long form (default: "3 hours ago")
 *   class   string
 */
$eventAt = (string) ($at ?? '');
$eventNow = time();
?>
<time<?php if (($class ?? '') !== ''): ?> class="<?= $e($class) ?>"<?php endif; ?> datetime="<?= $e(iso_datetime($eventAt)) ?>" title="<?= $e(human_datetime($eventAt)) ?>"><span class="wide-word"><?= $e($words ?? relative_datetime($eventAt, $eventNow)) ?></span><span class="phone-label" aria-hidden="true"><?= $e(post_short_datetime($eventAt, $eventNow)) ?></span></time>
