<form class="tag-catalogue-filter" method="get" action="<?= $embedded ? '/' : '/tags' ?>" role="search" aria-label="Filter tags">
    <?php if ($embedded): ?><input type="hidden" name="pane" value="tags"><?php endif; ?>
    <label for="tag-query">Filter tags</label>
    <input id="tag-query" type="search" name="q" value="<?= $e($q) ?>" placeholder="Tag name or slug">
    <button class="btn-secondary" type="submit">Filter</button>
</form>
<?php if ($tags): ?>
    <?= $this->partial('partials/tag_cards', ['tags' => $tags]) ?>
<?php else: ?>
    <p class="muted empty"><?= $q === '' ? 'No public tags are available yet.' : 'No tags match your search.' ?></p>
<?php endif; ?>
