<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * One reaction as its own form (thread-view audit U17), for the topic page's
 * single palette template and the reaction page. The template's copy has no
 * action: app.js sets the post's when it copies the palette into a picker.
 *
 *   $this->partial('partials/reaction_option', ['emoji' => '🔥', 'action' => '/posts/7/react',
 *       'mine' => ['🔥'], 'reaction_images' => []]);
 */
$optionEmoji = (string) $emoji;
$optionPressed = in_array($optionEmoji, $mine ?? [], true);
$optionName = reaction_label($optionEmoji);
$optionAction = (string) ($action ?? '');
?>
<form class="reaction-form inline" method="post"<?= $optionAction !== '' ? ' action="' . $e($optionAction) . '"' : '' ?>>
    <?= $this->csrfField() ?>
    <input type="hidden" name="emoji" value="<?= $e($optionEmoji) ?>">
    <button type="submit" class="reaction<?= $optionPressed ? ' reaction-on' : '' ?>" aria-pressed="<?= $optionPressed ? 'true' : 'false' ?>" data-label="<?= $e($optionName) ?>" title="<?= $e($optionName) ?>"><?= $this->partial('partials/reaction_face', [
        'emoji' => $optionEmoji,
        'show_label' => true,
        'compact_icon' => true,
        'reaction_image' => ($reaction_images ?? [])[$optionEmoji] ?? null,
    ]) ?></button>
</form>
