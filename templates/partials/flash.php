<?php /** @var \App\Core\View $this */ ?>
<?php
$slot = $flash_at ?? null;
if (empty($flash) || ($slot === null ? $this->block('scoped_flash_rendered') !== '' : $slot !== ($flash_target ?? null))) {
    return;
}
if ($slot !== null) {
    $this->section('scoped_flash_rendered', '1');
}
?>
<?php // A scoped message may carry the one action that answers it (Undo beside an
      // accepted answer). The caller decides whether it applies; the form is a
      // plain POST, so it works with scripting off. The message then sits in a
      // span of its own, so the row can lay the two out and wrap them apart.
$action = !empty($flash_action) && empty($flash_error) ? $flash_action : null;
?>
<div class="flash<?= !empty($flash_error) ? ' field-error' : '' ?>" role="<?= !empty($flash_error) ? 'alert' : 'status' ?>"<?php if (isset($flash_id)): ?> id="<?= $e($flash_id) ?>"<?php endif; ?><?= $slot !== null ? ' data-thread-feedback tabindex="-1" autofocus' : '' ?>><?php if ($action === null): ?><?= $e($flash) ?><?php else: ?><span class="flash-message"><?= $e($flash) ?></span> <form method="post" action="<?= $e($action['action']) ?>" class="inline flash-action" data-submit-once><?= $this->csrfField() ?><?php foreach (($action['fields'] ?? []) as $fieldName => $fieldValue): ?><input type="hidden" name="<?= $e($fieldName) ?>" value="<?= $e((string) $fieldValue) ?>"><?php endforeach; ?><button class="linkbtn" type="submit"><?= $e($action['label']) ?></button></form><?php endif; ?></div>
