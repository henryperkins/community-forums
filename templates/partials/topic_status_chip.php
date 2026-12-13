<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * A topic's workflow state as a pill: its word, led by its mark (ADR 0072).
 * An open topic prints nothing. A state this table does not know keeps its
 * word, without a mark.
 *
 *   status  string  threads.status
 */
$chipStatus = (string) ($status ?? 'open');
$chip = match ($chipStatus) {
    'open' => null,
    'solved' => ['class' => 'chip-solved', 'label' => 'Solved', 'icon' => 'solved'],
    'needs_answer' => ['class' => 'chip-needs', 'label' => 'Needs answer', 'icon' => 'needs-answer'],
    'decision_made' => ['class' => 'chip-decision_made', 'label' => 'Decision', 'icon' => 'decision'],
    'archived' => ['class' => 'chip-archived', 'label' => 'Archived', 'icon' => 'archived'],
    default => ['class' => 'chip-' . preg_replace('/[^a-z_]/', '', $chipStatus), 'label' => ucfirst(str_replace('_', ' ', $chipStatus)), 'icon' => null],
};
?>
<?php if ($chip !== null): ?><span class="chip <?= $e($chip['class']) ?>"><?php if ($chip['icon'] !== null): ?><?= $this->partial('partials/icon', ['name' => $chip['icon']]) ?><?php endif; ?><?= $e($chip['label']) ?></span><?php endif; ?>
