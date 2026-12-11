<?php
/**
 * One composer tag choice. The checkbox stays the only tag state; the label's
 * data attributes feed the enhanced picker and the Primary dot's tone.
 *
 * @var array<string,mixed> $option
 * @var list<string> $selected
 */
$choiceKind = \App\Support\TagTaxonomy::normalizeKind($option['kind'] ?? null);
$choiceTone = \App\Support\TagTaxonomy::normalizeTone($option['tone'] ?? null);
?>
<label class="composer-tag-choice" data-tag-kind="<?= $e($choiceKind) ?>" data-tag-tone="<?= $e($choiceTone) ?>" data-tag-slug="<?= $e((string) $option['slug']) ?>" data-tag-name="<?= $e((string) $option['name']) ?>" data-tag-aliases="<?= $e(implode(' ', array_map('strtolower', $option['aliases'] ?? []))) ?>">
    <input type="checkbox" name="tag_ids[]" value="<?= (int) $option['id'] ?>"<?= in_array((string) $option['id'], $selected, true) ? ' checked' : '' ?>>
    <?php if ($choiceKind === 'primary'): ?><span class="primary-tag-dot" aria-hidden="true"></span><?php endif; ?>
    <span><strong><?= $e($option['name']) ?></strong> <small><?= $e($option['description'] ?? '') ?></small></span>
</label>
