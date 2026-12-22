<?php /** @var \App\Core\View $this */ ?>
<?php
// The page's own heading and tools. Creation belongs to the header at every
// width (ADR 0077), so a page that gives no heading has no row here.
$leading = $this->block('subheader_leading', '');
if (trim($leading) === '') { return; }
?>
<div class="forum-subheader" data-subheader>
    <div class="forum-subheader-leading"><?= $leading ?></div>
</div>
