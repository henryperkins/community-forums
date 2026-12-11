<?php if (!empty($tags)): ?>
<?php
// Primary subjects lead; Secondary tags fold behind More tags so a phone without
// JavaScript does not face a wall of checkboxes. Every tag_ids[] checkbox stays
// inside the one [data-tag-checkboxes] wrapper either way.
$tagPrimary = [];
$tagSecondary = [];
foreach ($tags['options'] as $tagOption) {
    if (\App\Support\TagTaxonomy::normalizeKind($tagOption['kind'] ?? null) === 'primary') {
        $tagPrimary[] = $tagOption;
    } else {
        $tagSecondary[] = $tagOption;
    }
}
$tagSelected = $tags['selected'];
$tagMoreOpen = isset($errors['tag_ids']) || array_intersect(array_map(static fn (array $o): string => (string) $o['id'], $tagSecondary), $tagSelected) !== [];
?>
<fieldset class="composer-tags<?= $fixed_disabled ? ' is-unavailable' : '' ?>" data-composer-tags<?= !empty($tags['query']) && !$fixed_disabled ? ' data-compose-prefilled-tag' : '' ?>>
    <legend>Tags (optional)</legend>
    <p class="field-hint composer-tags-unavailable">Tags are unavailable on this board.</p>
    <?php if (!$fixed_disabled): ?>
        <div class="composer-tags-controls">
            <p class="field-hint composer-tags-hint"><?= empty($tags['options']) ? 'No tags available.' : 'Choose up to five tags.' ?></p>
            <?= field_error($errors, 'tag_ids') ?>
            <div data-tag-checkboxes>
                <?php if ($tagPrimary === []): ?>
                    <?php foreach ($tagSecondary as $option): ?>
                        <?= $this->partial('partials/composer_tag_choice', ['option' => $option, 'selected' => $tagSelected]) ?>
                    <?php endforeach; ?>
                <?php else: ?>
                    <div class="composer-tags-primary" role="group" aria-labelledby="composer-tags-primary-label">
                        <span class="composer-tags-group-label" id="composer-tags-primary-label">Primary tags</span>
                        <?php foreach ($tagPrimary as $option): ?>
                            <?= $this->partial('partials/composer_tag_choice', ['option' => $option, 'selected' => $tagSelected]) ?>
                        <?php endforeach; ?>
                    </div>
                    <?php if ($tagSecondary !== []): ?>
                        <details class="composer-tags-secondary"<?= $tagMoreOpen ? ' open' : '' ?>>
                            <summary><span>More tags (<?= count($tagSecondary) ?>)</span><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></summary>
                            <?php foreach ($tagSecondary as $option): ?>
                                <?= $this->partial('partials/composer_tag_choice', ['option' => $option, 'selected' => $tagSelected]) ?>
                            <?php endforeach; ?>
                        </details>
                    <?php endif; ?>
                <?php endif; ?>
            </div>
        </div>
    <?php endif; ?>
</fieldset>
<?php endif; ?>
