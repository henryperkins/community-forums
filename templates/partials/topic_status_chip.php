<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * A topic's workflow state as a pill: its word, led by its mark (ADR 0072),
 * which partials/topic_status_mark draws. An open topic prints nothing here.
 * A state this table does not know keeps its word, without a mark.
 *
 *   status  string  threads.status
 */
$chipStatus = (string) ($status ?? 'open');
$chip = match ($chipStatus) {
    'open' => null,
    'solved' => ['class' => 'chip-solved', 'label' => 'Solved'],
    'needs_answer' => ['class' => 'chip-needs', 'label' => 'Needs answer'],
    'decision_made' => ['class' => 'chip-decision_made', 'label' => 'Decision'],
    'archived' => ['class' => 'chip-archived', 'label' => 'Archived'],
    default => ['class' => 'chip-' . preg_replace('/[^a-z_]/', '', $chipStatus), 'label' => ucfirst(str_replace('_', ' ', $chipStatus))],
};
?>
<?php if ($chip !== null): ?><span class="chip <?= $e($chip['class']) ?>"><?= $this->partial('partials/topic_status_mark', ['status' => $chipStatus]) ?><?= $e($chip['label']) ?></span><?php endif; ?>
