<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * A board's leading mark in the board rail, its personal folders and the
 * compose picker (ADR 0072, release 2). A public board draws `#`, decorative
 * beside the name. A private or hidden board draws its lock or eye-off in place
 * of the word the rail used to print, so that mark is named: role="img", with
 * the word as its label and its title.
 *
 *   $this->partial('partials/board_mark', ['visibility' => $board['visibility']]);
 */
$markVisibility = (string) ($visibility ?? 'public');
$markWord = $e(label_text($markVisibility));
?>
<?php if ($markVisibility === 'private'): ?>
<span class="label-mark" role="img" aria-label="<?= $markWord ?>" title="<?= $markWord ?>"><?= $this->partial('partials/icon', ['name' => 'lock']) ?></span>
<?php elseif ($markVisibility === 'hidden'): ?>
<span class="label-mark" role="img" aria-label="<?= $markWord ?>" title="<?= $markWord ?>"><?= $this->partial('partials/icon', ['name' => 'hidden']) ?></span>
<?php else: ?>
<?= $this->partial('partials/icon', ['name' => 'number-symbol', 'class' => 'label-mark']) ?>
<?php endif; ?>
