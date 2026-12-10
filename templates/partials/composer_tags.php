<?php if (!empty($tags)): ?>
<fieldset class="composer-tags<?= $fixed_disabled ? ' is-unavailable' : '' ?>" data-composer-tags<?= !empty($tags['query']) && !$fixed_disabled ? ' data-compose-prefilled-tag' : '' ?>>
    <legend>Tags (optional)</legend>
    <p class="field-hint composer-tags-unavailable">Tags are unavailable on this board.</p>
    <?php if (!$fixed_disabled): ?>
        <div class="composer-tags-controls">
            <p class="field-hint"><?= empty($tags['options']) ? 'No tags available.' : 'Choose up to five tags.' ?></p>
            <?= field_error($errors, 'tag_ids') ?>
            <div data-tag-checkboxes>
                <?php foreach ($tags['options'] as $option): ?>
                    <label class="composer-tag-choice">
                        <input type="checkbox" name="tag_ids[]" value="<?= (int) $option['id'] ?>"<?= in_array((string) $option['id'], $tags['selected'], true) ? ' checked' : '' ?>>
                        <span><strong><?= $e($option['name']) ?></strong> <small><?= $e($option['description'] ?? '') ?></small></span>
                    </label>
                <?php endforeach; ?>
            </div>
        </div>
    <?php endif; ?>
</fieldset>
<?php endif; ?>
