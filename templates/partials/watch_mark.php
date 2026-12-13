<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * The reader's watch on a topic as its mark (ADR 0072): the bell while they
 * watch it (Instant or Daily), the bell-off while they do not. Decorative:
 * it sits beside the frequency's word.
 *
 *   frequency  string  the subscription's frequency: instant, daily or off
 *   class      string  optional, added to the svg's classes
 */
$watchMarkClass = (string) ($class ?? '');
?>
<?php if (in_array((string) ($frequency ?? 'off'), ['instant', 'daily'], true)): ?><?= $this->partial('partials/icon', ['name' => 'bell', 'class' => $watchMarkClass]) ?><?php else: ?><?= $this->partial('partials/icon', ['name' => 'bell-off', 'class' => $watchMarkClass]) ?><?php endif; ?>
