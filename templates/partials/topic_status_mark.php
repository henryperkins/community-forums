<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * A topic workflow state's mark (ADR 0072): one map, drawn by the row's pill,
 * the topic header's pill and Topic tools, so the three cannot drift apart.
 * Decorative: each mark sits beside its state's word. A state this map does
 * not know draws nothing.
 *
 *   status  string  threads.status
 *   class   string  optional, added to the svg's classes
 */
$statusMark = match ((string) ($status ?? 'open')) {
    'open' => ['icon' => 'open'],
    'solved' => ['icon' => 'solved'],
    'needs_answer' => ['icon' => 'needs-answer'],
    'decision_made' => ['icon' => 'decision'],
    'archived' => ['icon' => 'archived'],
    default => null,
};
?>
<?php if ($statusMark !== null): ?><?= $this->partial('partials/icon', ['name' => $statusMark['icon'], 'class' => (string) ($class ?? '')]) ?><?php endif; ?>
