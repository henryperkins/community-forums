<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$this->section('title', 'Open a topic');
$this->section('route', 'compose');
$composeSelectedBoard = $selected_board_row;
$composeSelectedSlug = $draft_board_missing ? '' : (string) $composeSelectedBoard['slug'];
$composeSelectedName = (string) $composeSelectedBoard['name'];
$composeAllowsAnonymous = !$draft_board_missing && !empty($composeSelectedBoard['allow_anonymous']);
$anonymousBoards = [];
foreach ($boards as $option) {
    if (!empty($option['can_post']) && !empty($option['allow_anonymous'])) {
        $anonymousBoards[] = (int) $option['id'];
    }
}
$composeWrapper = function () use ($boards, $selected_board, $draft_board_missing, $errors, $old, $composer_tags, $e): void {
    ?>
    <label class="field compose-title-field">
        <span>Title</span>
        <input type="text" name="title" class="input input-engraved compose-title-input" data-compose-title
               maxlength="160" minlength="3" value="<?= $e($old['title'] ?? '') ?>"
               placeholder="What would you like to discuss?"<?= field_attrs($errors, 'title') ?> required>
    </label>
    <?= field_error($errors, 'title') ?>

    <label class="field compose-board-field">
        <span>Board</span>
        <span class="compose-board-select-wrap">
            <select name="board_id" class="input input-engraved compose-board-select" data-compose-board-select<?= field_attrs($errors, 'board_id') ?> required>
                <?php if ($draft_board_missing): ?><option value="" selected disabled>Choose a board</option><?php endif; ?>
                <?php foreach ($boards as $board): ?>
                    <option value="<?= (int) $board['id'] ?>"
                            data-board-slug="<?= $e($board['slug']) ?>"
                            data-board-name="<?= $e($board['name']) ?>"
                            data-board-tags-enabled="<?= !empty($board['can_tag']) ? '1' : '0' ?>"
                            data-board-anonymous="<?= !empty($board['allow_anonymous']) ? '1' : '0' ?>"
                            <?= (int) $board['id'] === (int) $selected_board ? 'selected ' : '' ?><?= empty($board['can_post']) ? 'disabled' : '' ?>><?= $e($board['name']) ?></option>
                <?php endforeach; ?>
            </select>
            <?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?>
        </span>
    </label>
    <?= field_error($errors, 'board_id') ?>
    <?= $this->partial('partials/composer_tags', ['tags' => $composer_tags, 'fixed_disabled' => false, 'errors' => $errors]) ?>
    <?php if ($draft_board_missing): ?><p class="field-hint" role="status">The original board was not saved. Choose a board before posting.</p><?php endif; ?>
    <?php
};
?>
<div class="compose-surface" data-compose<?= $errors !== [] ? ' data-compose-rejected' : '' ?><?= !empty($compose_tag) ? ' data-compose-prefilled-tag' : '' ?> data-compose-selected-board="<?= $e($composeSelectedSlug) ?>">
    <div class="compose-column">
        <p class="compose-eyebrow" data-compose-board-name><?= $draft_board_missing ? 'Choose a board' : 'Posting to ' . $e($composeSelectedName) ?></p>
        <?= $this->partial('partials/page_heading', ['heading' => 'Open a topic']) ?>
        <p class="compose-lede">Describe your question or idea and include any details that will help others respond.</p>

        <?= $this->partial('partials/composer_shell', [
            'action' => '/threads',
            'context' => 'new_thread',
            'target_id' => (int) $selected_board,
            'instance_id' => 'new-thread-page',
            'placeholder' => 'Open with the strongest version of your question…',
            'maxlength' => 20000,
            'body_value' => (string) ($old['body'] ?? ''),
            'draft_source' => $old['draft_source'] ?? '',
            'submit_label' => 'Create topic',
            'form_class' => 'compose-topic-form',
            'hidden_fields' => $compose_return === '' ? [] : ['return' => $compose_return],
            'expanded' => true,
            'body_error' => (string) ($errors['body'] ?? ''),
            'body_error_focus' => array_key_first($errors) === 'body',
            'identity' => [
                'display_name' => $current_user->displayName(),
                'username' => $current_user->username(),
                'avatar_path' => $current_user->avatarPath(),
                'show_avatar' => $show_avatars ?? true,
            ],
            'allow_anonymous' => $anonymousBoards !== [],
            'anonymous_boards' => implode(',', $anonymousBoards),
            'anonymous_checked' => $composeAllowsAnonymous && !empty($old['is_anonymous']),
            'anonymous_disclosure' => 'Select Anonymous on boards that allow it to hide your name from other members. Moderators can still see it.',
            'wrapper_slot' => $composeWrapper,
        ]) ?>

        <footer class="compose-footer">
            <a href="<?= $e($compose_return !== '' ? $compose_return : '/') ?>" class="compose-cancel">Cancel</a>
            <span class="compose-draft-copy" data-compose-draft-copy hidden>Draft kept on this device.</span>
        </footer>
    </div>
</div>
