<?php
/**
 * A page that needs no tools beside its name: the name alone, on the line every
 * page starts with (ADR 0078).
 *
 *   heading  string  the page's name
 */
?>
<?php $this->start('subheader_leading'); ?>
<h1 class="forum-page-title"><?= $e($heading) ?></h1>
<?php $this->stop(); ?>
