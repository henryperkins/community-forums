<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * Why a topic is in For You, as a pill: the reason's mark, then its words
 * (ADR 0072). A direct call (assigned, mentioned, a reply to your topic)
 * keeps the gold cue. A starred topic prints no pill: the filled star at the
 * row's end already says it. A reason this table does not know keeps its
 * words, without a mark.
 *
 *   kind    string  for_you_reason_kind
 *   label   string  for_you_reason
 *   direct  bool    for_you_reason_direct
 */
$reasonKind = (string) ($kind ?? '');
$reasonLabel = (string) ($label ?? '');
$reasonMarks = [
    'assigned' => ['icon' => 'assigned'],
    'mention' => ['icon' => 'mention'],
    'reply' => ['icon' => 'reply'],
    'watched_topic' => ['icon' => 'bell'],
    'watched_board' => ['icon' => 'bell'],
    'followed_board' => ['icon' => 'number-symbol'],
    'followed_tag' => ['icon' => 'tag'],
];
$reasonIcon = $reasonMarks[$reasonKind]['icon'] ?? null;
?>
<?php if ($reasonLabel !== '' && $reasonKind !== 'starred'): ?><span class="chip chip-reason<?= !empty($direct) ? ' is-direct' : '' ?>"><?php if ($reasonIcon !== null): ?><?= $this->partial('partials/icon', ['name' => $reasonIcon]) ?><?php endif; ?><?= $e($reasonLabel) ?></span><?php endif; ?>
