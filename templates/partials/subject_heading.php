<h1 class="subject-title<?= $current_user !== null ? ' forum-page-title' : '' ?>">
    <?php if ($primary): ?><span aria-hidden="true" class="primary-tag-dot" data-tag-kind="primary" data-tag-tone="<?= $e(\App\Support\TagTaxonomy::normalizeTone($tag['tone'] ?? null)) ?>"></span><?php endif; ?><?= $e($tag['name']) ?>
</h1>
