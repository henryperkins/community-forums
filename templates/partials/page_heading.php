<?php
/**
 * Simple route context; identity and content headings stay in their panes.
 *
 *   heading        string  the page's name
 *   heading_class  string  for a visitor's heading, which stays in the page
 */
?>
<?php if (($current_user ?? null) !== null): ?>
    <?php $this->start('subheader_leading'); ?>
    <h1 class="forum-page-title"><?= $e($heading) ?></h1>
    <?php $this->stop(); ?>
<?php else: ?>
    <h1<?= !empty($heading_class) ? ' class="' . $e($heading_class) . '"' : '' ?>><?= $e($heading) ?></h1>
<?php endif; ?>
