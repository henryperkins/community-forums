<?php
/**
 * Every tag a reader can see, at /tags and in the home page's tags pane: the
 * page's line with the field that finds one, then its two groups (ADR 0078).
 *
 *   tags      list<array<string,mixed>>
 *   q         string  what is looked for
 *   embedded  bool    in the home page's pane
 */
?>
<?php $this->start('subheader_leading'); ?>
<div class="page-toolbar">
    <h1 class="forum-page-title">Tags</h1>
    <form class="tag-catalogue-filter list-search" method="get" action="<?= $embedded ? '/' : '/tags' ?>" role="search" aria-label="Filter tags">
        <?php if ($embedded): ?><input type="hidden" name="pane" value="tags"><?php endif; ?>
        <label class="sr-only" for="tag-query">Filter tags</label>
        <input id="tag-query" type="search" name="q" value="<?= $e($q) ?>" placeholder="Find a tag">
        <button type="submit"><span class="sr-only">Filter</span><?= $this->partial('partials/icon', ['name' => 'search']) ?></button>
    </form>
</div>
<?php $this->stop(); ?>
<?php if ($tags): ?>
    <?php
    $primaryTags = [];
    $secondaryTags = [];
    if ($q === '') {
        foreach ($tags as $tag) {
            if (\App\Support\TagTaxonomy::normalizeKind($tag['kind'] ?? null) === 'primary') {
                $primaryTags[] = $tag;
            } else {
                $secondaryTags[] = $tag;
            }
        }
    }
    ?>
    <?php if ($q === '' && $primaryTags !== []): ?>
        <section class="tag-catalogue-group" aria-labelledby="tag-catalogue-primary">
            <h2 id="tag-catalogue-primary">Primary tags</h2>
            <?= $this->partial('partials/tag_cards', ['tags' => $primaryTags, 'anchorFirst' => true]) ?>
        </section>
        <?php if ($secondaryTags !== []): ?>
            <section class="tag-catalogue-group" aria-labelledby="tag-catalogue-secondary">
                <h2 id="tag-catalogue-secondary">Secondary tags</h2>
                <?= $this->partial('partials/tag_cards', ['tags' => $secondaryTags]) ?>
            </section>
        <?php endif; ?>
    <?php else: ?>
        <?= $this->partial('partials/tag_cards', ['tags' => $tags]) ?>
    <?php endif; ?>
<?php else: ?>
    <p class="muted empty"><?= $q === '' ? 'No public tags are available yet.' : 'No tags match your search.' ?></p>
<?php endif; ?>
