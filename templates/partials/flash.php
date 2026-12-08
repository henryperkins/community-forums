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
<div class="flash<?= !empty($flash_error) ? ' field-error' : '' ?>" role="<?= !empty($flash_error) ? 'alert' : 'status' ?>"<?php if (isset($flash_id)): ?> id="<?= $e($flash_id) ?>"<?php endif; ?><?= $slot !== null ? ' data-thread-feedback tabindex="-1" autofocus' : '' ?>><?= $e($flash) ?></div>
