<?php
/**
 * Simple route context; identity and content headings stay in their panes.
 *
 *   heading        string  the page's name
 *   phone          string  what a phone calls it instead, where the pages that
 *                          share a name differ by section (ADR 0077)
 *   heading_class  string  for a visitor's heading, which stays in the page
 */
$words = ($phone ?? '') === ''
    ? $e($heading)
    : '<span class="wide-label">' . $e($heading) . '</span><span class="phone-label">' . $e($phone) . '</span>';
?>
<?php if (($current_user ?? null) !== null): ?>
    <?php $this->start('subheader_leading'); ?>
    <h1 class="forum-page-title"><?= $words ?></h1>
    <?php $this->stop(); ?>
<?php else: ?>
    <h1<?= !empty($heading_class) ? ' class="' . $e($heading_class) . '"' : '' ?>><?= $words ?></h1>
<?php endif; ?>
