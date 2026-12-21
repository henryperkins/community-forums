<?php /** @var \App\Core\View $this */ ?>
<?php
// The standalone page owns a single native form. On a topic each copied
// button targets the page's shared form and app.js supplies its formaction.
$optionEmoji = (string) $emoji;
$optionPressed = in_array($optionEmoji, $mine ?? [], true);
$optionName = reaction_label($optionEmoji);
?>
<button type="submit"<?= !empty($thread_palette) ? ' form="thread-reactions"' : '' ?> class="reaction<?= $optionPressed ? ' reaction-on' : '' ?>" aria-pressed="<?= $optionPressed ? 'true' : 'false' ?>" data-label="<?= $e($optionName) ?>" title="<?= $e($optionName) ?>" name="emoji" value="<?= $e($optionEmoji) ?>"><?= $this->partial('partials/reaction_face', [
    'emoji' => $optionEmoji,
    'show_label' => true,
    'compact_icon' => true,
    'reaction_image' => ($reaction_images ?? [])[$optionEmoji] ?? null,
]) ?></button>
