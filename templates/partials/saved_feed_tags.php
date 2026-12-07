<?php /** @var \App\Core\View $this */ ?>
<?php
$selected = $stored ?? $suggested ?? [];
if (isset($old['tag_filter_present']) || array_key_exists('tag_ids', $old)) {
    $selected = array_map('intval', $old['tag_ids'] ?? []);
}
// Only the owner's stored selections can add anonymous options to the public catalogue.
$options = $tag_names + array_fill_keys(array_diff($stored ?? [], array_keys($tag_names)), 'Unavailable tag');
$helpId = $form_key . '-tags-help';
?>
<fieldset class="saved-feed-tags" aria-describedby="<?= $e($helpId . ($invalid ? ' ' . $form_key . '-tag_ids-error' : '')) ?>"<?= $invalid ? ' aria-invalid="true"' : '' ?>>
    <legend>Tags</legend>
    <input type="hidden" name="tag_filter_present" value="1">
    <?php if ($options === []): ?>
        <p class="field-help" id="<?= $e($helpId) ?>">No tags are available.</p>
    <?php else: ?>
        <p class="field-help" id="<?= $e($helpId) ?>">Choose up to five tags. Discussions must have every selected tag.</p>
        <div class="saved-feed-tag-options">
            <?php foreach ($options as $id => $name): ?>
                <label><input type="checkbox" name="tag_ids[]" value="<?= (int) $id ?>"<?= in_array((int) $id, $selected, true) ? ' checked' : '' ?>><span><?= $e($name) ?></span></label>
            <?php endforeach; ?>
        </div>
    <?php endif; ?>
</fieldset>
