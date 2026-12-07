<?php /** @var \App\Core\View $this */ ?>
<?php
$leading = $this->block('subheader_leading', '');
$createOnly = trim($leading) === '';
if ($createOnly && $create_control === '') { return; }
?>
<div class="forum-subheader" data-subheader<?= $createOnly ? ' data-create-only' : '' ?>>
    <div class="forum-subheader-leading"><?= $leading ?></div>
    <?= $create_control ?>
</div>
