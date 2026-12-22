<form class="tag-catalogue-filter phone-field" method="get" action="<?= $embedded ? '/' : '/tags' ?>" role="search" aria-label="Filter tags">
    <?php if ($embedded): ?><input type="hidden" name="pane" value="tags"><?php endif; ?>
    <label class="wide-word" for="tag-query">Filter tags</label>
    <input id="tag-query" type="search" name="q" value="<?= $e($q) ?>" placeholder="Find a tag">
    <button class="btn-secondary" type="submit"><span class="wide-word">Filter</span><span class="phone-mark"><?= $this->partial('partials/icon', ['name' => 'search']) ?></span></button>
</form>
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
