<?php /** @var \App\Core\View $this */ ?>
<?php
$newThreadBoardId = (int) $board['id'];
$newThreadInstance = 'new-thread-board-' . $newThreadBoardId;
$newThreadTitleId = 'composer-title-' . $newThreadInstance;
$newThreadTitleErrorId = 'composer-title-error-' . $newThreadInstance;
$newThreadTitleError = trim((string) ($errors['title'] ?? ''));
// Whichever of title/body errored FIRST owns the 422 re-render's focus.
$newThreadTitleFocus = $newThreadTitleError !== '' && array_key_first($errors ?? []) === 'title';
// board_id is a hidden field, so it can sit outside the box; the title is the
// composer's own header field and belongs inside it.
$newThreadWrapper = function () use ($board, $e, $composer_tags, $can_tag, $errors): void {
    ?>
    <input type="hidden" name="board_id" value="<?= (int) $board['id'] ?>">
    <?php /* The destination, stated at the top of the panel. It must live in
             the wrapper slot — inside the <form> — because under JS only
             `.composer-details[open] > .composer` is lifted into the centred
             modal; a sibling of the form is left behind the scrim, on the page. */ ?>
    <p class="composer-scope-eyebrow">New topic in #<?= $e($board['name']) ?></p>
    <?= $this->partial('partials/composer_tags', ['tags' => $composer_tags, 'fixed_disabled' => !$can_tag, 'errors' => $errors]) ?>
    <?php
};
$newThreadHeader = function () use ($old, $e, $newThreadTitleId, $newThreadTitleErrorId, $newThreadTitleError, $newThreadTitleFocus): void {
    ?>
    <?php if ($newThreadTitleError !== ''): ?><p class="field-error" id="<?= $e($newThreadTitleErrorId) ?>"><?= $e($newThreadTitleError) ?></p><?php endif; ?>
    <?php /* No wrapping element: `.composer-header > .input` is a direct-child
             selector that strips the field's own border and matches the body's
             inset, so the composer reads as one surface rather than a detached
             input stacked above a framed component. A <label> here would make
             the input a grandchild and quietly give it its border back. The
             design's visible "Title" label is deferred for that reason
             (ADR 0027); aria-label carries the name meanwhile. */ ?>
    <input type="text" id="<?= $e($newThreadTitleId) ?>" name="title" class="input" placeholder="What would you like to discuss?" maxlength="160" value="<?= $e($old['title'] ?? '') ?>"<?= $newThreadTitleError !== '' ? ' aria-invalid="true" aria-describedby="' . $e($newThreadTitleErrorId) . '"' . ($newThreadTitleFocus ? ' autofocus' : '') : '' ?> aria-label="Topic title" required>
    <?php
};
$newThreadBeforeSubmit = function (): void {
    ?><button class="btn-secondary composer-cancel" type="button" data-close-composer>Cancel</button><?php
};
?>
<?= $this->partial('partials/composer_shell', [
    'action' => '/threads',
    'context' => 'new_thread',
    'target_id' => $newThreadBoardId,
    'instance_id' => $newThreadInstance,
    'placeholder' => 'Start a new topic in #' . (string) $board['slug'] . '…',
    'maxlength' => 20000,
    'body_value' => (string) ($old['body'] ?? ''),
    'submit_label' => 'Create topic',
    'form_class' => 'stacked',
    'body_error' => (string) ($errors['body'] ?? ''),
    'body_error_focus' => !$newThreadTitleFocus,
    'identity' => [
        'display_name' => $current_user->displayName(),
        'username' => $current_user->username(),
        'avatar_path' => $current_user->avatarPath(),
        'show_avatar' => $show_avatars ?? true,
    ],
    'allow_anonymous' => !empty($board['allow_anonymous']),
    'anonymous_checked' => !empty($old['is_anonymous']),
    'wrapper_slot' => $newThreadWrapper,
    'header_slot' => $newThreadHeader,
    'before_submit_slot' => $newThreadBeforeSubmit,
]) ?>
