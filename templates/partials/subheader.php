<?php /** @var \App\Core\View $this */ ?>
<?php
// The page's own heading and tools. Creation belongs to the header at every
// width (ADR 0077), so a page that gives no heading has no row here.
$leading = $this->block('subheader_leading', '');
if (trim($leading) === '') { return; }
// A phone drops what says nothing new there: "read" keeps the row for a screen
// reader, because the lit section above already shows the same word, "tools"
// does that for the name alone, and "none" removes a trail that the page's own
// back link replaces.
$phone = $this->block('subheader_phone', '');
?>
<div class="forum-subheader" data-subheader<?= $phone === '' ? '' : ' data-phone="' . $e($phone) . '"' ?>>
    <div class="forum-subheader-leading"><?= $leading ?></div>
</div>
