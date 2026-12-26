<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$this->section('title', 'New topic');
$this->section('route', 'compose');
$composeSelectedBoard = $selected_board_row;
$composeSelectedSlug = $draft_board_missing ? '' : (string) $composeSelectedBoard['slug'];
$composeSelectedName = (string) $composeSelectedBoard['name'];
$composeFixedBoard = !empty($fixed_board);
$composeCrossBoard = is_array($cross_board_draft ?? null) ? $cross_board_draft : null;
$composeAllowsAnonymous = !$draft_board_missing && !empty($composeSelectedBoard['allow_anonymous']);
$composeBodyMax = max(1, (int) ($post_body_max ?? 20000));
$composeTitleMax = max(3, (int) ($thread_title_max ?? 160));
$composeBackHref = $compose_return !== '' ? $compose_return : ($composeFixedBoard && $composeSelectedSlug !== '' ? '/c/' . $composeSelectedSlug : '/');
$composeCurrentUrl = '/compose?' . http_build_query(
    array_filter([
        'board' => $composeSelectedSlug,
        'origin' => $composeFixedBoard || $composeCrossBoard !== null ? 'board' : '',
        'return' => $compose_return,
    ], static fn (string $v): bool => $v !== '') + ($compose_tag_query ?? []),
    '',
    '&',
    PHP_QUERY_RFC3986,
);
$anonymousBoards = [];
if ($composeFixedBoard) {
    if ($composeAllowsAnonymous) {
        $anonymousBoards[] = (int) $selected_board;
    }
} else {
    foreach ($boards as $option) {
        if (!empty($option['can_post']) && !empty($option['allow_anonymous'])) {
            $anonymousBoards[] = (int) $option['id'];
        }
    }
}
$composeDetailsHasError = isset($errors['board_id']) || isset($errors['tag_ids']) || $draft_board_missing;
$composeTagsPresent = !empty($composer_tags);
// The server-rendered state (spec B2.2): general mode opens; a fixed board opens
// only when it takes tags and has some to offer, and a selection or prefill counts
// only on a board that takes tags. With JavaScript, wireWritingLayout() decides
// per width.
$composeTakesTags = !$draft_board_missing && !empty($composeSelectedBoard['can_tag']);
$composeDetailsOpen = $composeDetailsHasError
    || !$composeFixedBoard
    || ($composeTakesTags && (!empty($composer_tags['options']) || !empty($composer_tags['selected']) || !empty($composer_tags['query'])));
// On a phone the closed panel's line also says how many tags the topic has.
// enhanceComposerTags() keeps these words current.
$composeTagCount = $composeTakesTags ? count($composer_tags['selected'] ?? []) : 0;
$composeTagWords = match (true) {
    !$composeTakesTags, $composeTagCount === 0 && empty($composer_tags['options']) => '',
    $composeTagCount === 0 => ' · Add tags',
    default => ' · ' . $composeTagCount . ($composeTagCount === 1 ? ' tag' : ' tags'),
};
$composeWrapper = function () use (
    $boards,
    $selected_board,
    $composeSelectedBoard,
    $composeFixedBoard,
    $draft_board_missing,
    $errors,
    $old,
    $composer_tags,
    $composeTitleMax,
    $composeDetailsOpen,
    $composeTagsPresent,
    $composeTagWords,
    $e,
): void {
    ?>
    <label class="field compose-title-field">
        <span class="compose-title-label-row">
            <span id="compose-title-label">Title</span>
            <span class="compose-title-count muted" data-compose-title-count hidden></span>
        </span>
        <input type="text" name="title" class="input input-engraved compose-title-input" data-compose-title aria-labelledby="compose-title-label"
               data-title-max="<?= $composeTitleMax ?>" enterkeyhint="next" minlength="3" value="<?= $e($old['title'] ?? '') ?>"
               placeholder="What would you like to discuss?"<?= field_attrs($errors, 'title') ?> required>
    </label>
    <?= field_error($errors, 'title') ?>

    <?php if ($composeFixedBoard): ?>
        <input type="hidden" name="board_id" value="<?= (int) $selected_board ?>">
        <input type="hidden" name="origin" value="board">
        <input type="hidden" name="origin_board_id" value="<?= (int) $selected_board ?>">
        <?= field_error($errors, 'board_id') ?>
            <details class="compose-details-section" data-compose-details<?= $composeDetailsOpen ? ' open' : '' ?>>
                <summary class="compose-details-summary">
                    <span>Topic details</span>
                    <span class="compose-details-dest muted"><span class="wide-label">#</span><span data-compose-details-dest><?= $e((string) $composeSelectedBoard['name']) ?></span><span class="phone-label" data-compose-details-tags><?= $e($composeTagWords) ?></span></span>
                    <?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?>
                </summary>
                <div class="compose-details-body">
                    <strong class="compose-board-label"><span class="writing-in">In</span><span class="compose-board-word">Board</span></strong><p class="writing-fixed-board"><?= $e((string) $composeSelectedBoard['name']) ?></p>
                    <p class="field-hint compose-board-helper" id="compose-board-helper" data-compose-board-helper><?= $e(\App\Support\BoardAccessHint::for($composeSelectedBoard)) ?></p>
                    <?php if ($composeTagsPresent): ?><?= $this->partial('partials/composer_tags', ['tags' => $composer_tags, 'fixed_disabled' => empty($composeSelectedBoard['can_tag']), 'errors' => $errors]) ?><?php endif; ?>
                </div>
            </details>
    <?php else: ?>
        <details class="compose-details-section" data-compose-details<?= $composeDetailsOpen ? ' open' : '' ?>>
            <summary class="compose-details-summary">
                <span>Topic details</span>
                <span class="compose-details-dest muted"><span class="wide-label" data-compose-details-mark><?= $draft_board_missing ? '' : '#' ?></span><span data-compose-details-dest><?= $draft_board_missing ? 'Choose a board' : $e((string) $composeSelectedBoard['name']) ?></span><span class="phone-label" data-compose-details-tags><?= $e($composeTagWords) ?></span></span>
                <?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?>
            </summary>
            <div class="compose-details-body">
                <label class="field compose-board-field">
                    <span class="compose-board-label"><span class="writing-in">In<span class="sr-only"> board</span></span><span class="compose-board-word">Board</span></span>
                    <span class="compose-board-control-row">
                        <span class="compose-board-select-wrap">
                            <select name="board_id" class="input input-engraved compose-board-select" data-compose-board-select<?= field_attrs($errors, 'board_id', null, 'compose-board-helper') ?> required>
                                <?php if ($draft_board_missing): ?><option value="" selected disabled>Choose a board</option><?php endif; ?>
                                <?php foreach ($boards as $board): ?>
                                    <option value="<?= (int) $board['id'] ?>"
                                            data-board-slug="<?= $e($board['slug']) ?>"
                                            data-board-name="<?= $e($board['name']) ?>"
                                            data-board-tags-enabled="<?= !empty($board['can_tag']) ? '1' : '0' ?>"
                                            data-board-anonymous="<?= !empty($board['allow_anonymous']) ? '1' : '0' ?>"
                                            data-board-helper="<?= $e(\App\Support\BoardAccessHint::for($board)) ?>"
                                            <?= (int) $board['id'] === (int) $selected_board ? 'selected ' : '' ?><?= empty($board['can_post']) ? 'disabled' : '' ?>><?= $e($board['name']) ?></option>
                                <?php endforeach; ?>
                            </select>
                            <?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?>
                            <?= $this->partial('partials/icon', ['name' => 'lock', 'class' => 'compose-paused']) ?>
                        </span>
                        <button type="submit" class="btn btn-secondary btn-small compose-board-switch-native" formaction="/compose/switch-board" formnovalidate data-compose-board-switch-native>Update board</button>
                    </span>
                </label>
                <p class="field-hint compose-board-helper" id="compose-board-helper" data-compose-board-helper<?= $draft_board_missing ? ' hidden' : '' ?>><?= $e(\App\Support\BoardAccessHint::for($composeSelectedBoard)) ?></p>
                <?= field_error($errors, 'board_id') ?>
                <?= $this->partial('partials/composer_tags', ['tags' => $composer_tags, 'fixed_disabled' => false, 'errors' => $errors]) ?>
                <?php if ($draft_board_missing): ?><p class="field-hint" role="status" data-draft-board-unavailable>The original board was not saved. Choose a board before posting.</p><?php endif; ?>
            </div>
        </details>
    <?php endif; ?>
    <?php
};
// composer.js arranges the form, which isn't drawn before that (layout.css, "While
// the scripts load"). Without the script (layout.php) there is nothing to wait for.
$composeFormAttrs = empty($features['rich_composer']) ? [] : ['data-awaits-composer' => '1'];
if ($composeFixedBoard) {
    $eligibleBoardNames = array_column(array_filter($boards, static fn (array $row): bool => !empty($row['can_post'])), 'name', 'id');
    $composeFormAttrs['data-compose-eligible-boards'] = json_encode((object) $eligibleBoardNames, JSON_THROW_ON_ERROR);
    $composeFormAttrs['data-compose-fixed-board'] = (string) (int) $selected_board;
    $composeFormAttrs['data-compose-fixed-board-slug'] = $composeSelectedSlug;
    $composeFormAttrs['data-compose-fixed-board-name'] = $composeSelectedName;
}
if (!empty($named_board)) {
    $composeFormAttrs['data-compose-named-board'] = (string) (int) $selected_board;
}
if ($composeCrossBoard !== null) {
    $composeFormAttrs['data-cross-board-blocked'] = '1';
}
?>
<div class="compose-surface<?= $composeFixedBoard ? ' is-fixed-board' : '' ?>" data-compose<?= $errors !== [] ? ' data-compose-rejected' : '' ?> data-compose-selected-board="<?= $e($composeSelectedSlug) ?>" data-compose-tag-query="<?= $e(ltrim(\App\Support\TagFilter::url('', $compose_tag_query ?? []), '?')) ?>"<?= $composeFixedBoard ? ' data-compose-fixed-board="' . (int) $selected_board . '"' : '' ?>>
    <div class="compose-column">
        <header class="writing-page-heading">
            <a class="compose-back-link" href="<?= $e($composeBackHref) ?>" data-compose-cancel><?= $this->partial('partials/icon', ['name' => 'chevron-left']) ?><span>Back<span class="writing-back-destination"><?= $composeFixedBoard ? ' to #' . $e($composeSelectedName) : ' to forums' ?></span></span></a>
            <h1>New topic</h1>
            <span class="compose-paused"><?= $this->partial('partials/icon', ['name' => 'lock']) ?>Writing paused</span>
        </header>
        <span class="sr-only" data-compose-board-name aria-live="polite"><?= $draft_board_missing ? 'Choose a board' : 'Posting to ' . $e($composeSelectedName) ?></span>

        <?php if ($composeCrossBoard !== null): ?>
            <?php $otherBoardLabel = !empty($composeCrossBoard['board_name']) ? '#' . (string) $composeCrossBoard['board_name'] : 'another board'; ?>
            <section class="compose-cross-board-notice" data-compose-cross-board-draft data-cross-board-draft-id="<?= (int) $composeCrossBoard['id'] ?>" data-cross-board-draft-revision="<?= (int) $composeCrossBoard['revision'] ?>" data-cross-board-id="<?= (int) $composeCrossBoard['board_id'] ?>" data-cross-board-name="<?= $e((string) ($composeCrossBoard['board_name'] ?? '')) ?>" data-cross-board-resume="<?= $e((string) ($composeCrossBoard['resume_url'] ?? '')) ?>" role="region" aria-label="Existing topic draft on another board">
                <p class="compose-cross-board-title"><strong class="compose-recovery-title">You already have an unfinished topic draft in <?= $e($otherBoardLabel) ?>.</strong></p>
                <?php if (($composeCrossBoard['title'] ?? '') !== '' || ($composeCrossBoard['snippet'] ?? '') !== ''): ?>
                    <p class="compose-cross-board-preview muted"><?php if (($composeCrossBoard['title'] ?? '') !== ''): ?>“<?= $e((string) $composeCrossBoard['title']) ?>”<?php endif; ?><?php if (($composeCrossBoard['title'] ?? '') !== '' && ($composeCrossBoard['snippet'] ?? '') !== ''): ?> — <?php endif; ?><?= $e((string) ($composeCrossBoard['snippet'] ?? '')) ?></p>
                <?php endif; ?>
                <?php if (!empty($composeCrossBoard['updated_at'])): ?>
                    <p class="compose-draft-saved">Saved to your account <time datetime="<?= $e(iso_datetime($composeCrossBoard['updated_at'])) ?>"><?= $e(human_datetime($composeCrossBoard['updated_at'])) ?></time></p>
                <?php endif; ?>
                <p class="compose-cross-board-copy">That draft will not be copied into #<?= $e($composeSelectedName) ?>. Choose whether to resume it, go back, or discard it before starting a new draft here.</p>
                <div class="compose-cross-board-actions">
                    <?php if (!empty($composeCrossBoard['eligible']) && !empty($composeCrossBoard['resume_url'])): ?>
                        <a class="btn btn-primary btn-small" href="<?= $e((string) $composeCrossBoard['resume_url']) ?>"><?= (int) $composeCrossBoard['board_id'] === 0 ? 'Resume draft and choose a board' : 'Resume draft in ' . $e($otherBoardLabel) ?></a>
                    <?php endif; ?>
                    <a class="btn btn-secondary btn-small" href="<?= $e($composeBackHref) ?>">Go back</a>
                    <form method="post" action="/drafts/<?= (int) $composeCrossBoard['id'] ?>/discard" class="inline-form" data-compose-cross-board-discard-form>
                        <?= $this->csrfField() ?>
                        <input type="hidden" name="revision" value="<?= (int) $composeCrossBoard['revision'] ?>">
                        <input type="hidden" name="context_key" value="~2Fthreads">
                        <input type="hidden" name="return" value="<?= $e($composeCurrentUrl) ?>">
                        <button type="submit" class="btn btn-secondary btn-small compose-draft-discard" data-compose-discard-cross-board>Discard <?= $e($otherBoardLabel) ?> draft and start here</button>
                    </form>
                </div>
                <p class="compose-cross-board-status muted" role="status" data-compose-cross-board-status></p>
            </section>
        <?php endif; ?>
        <div class="compose-cross-board-slot" data-compose-cross-board-slot hidden></div>

        <?php if ($composeCrossBoard !== null): ?><fieldset class="compose-draft-gate" data-compose-draft-gate disabled><?php endif; ?>
        <?= $this->partial('partials/composer_shell', [
            'action' => '/threads',
            'context' => 'new_thread',
            'target_id' => (int) $selected_board,
            'instance_id' => 'new-thread-page',
            'submission_key' => $compose_submission_key ?? null,
            'form_id' => 'compose-topic-form',
            'placeholder' => 'Open with the strongest version of your question…',
            'body_label' => 'Topic body',
            'maxlength' => $composeBodyMax,
            'body_value' => (string) ($old['body'] ?? ''),
            'draft_source' => $old['draft_source'] ?? '',
            'submit_label' => 'Create topic',
            'form_class' => 'compose-topic-form',
            'hidden_fields' => $compose_return === '' ? [] : ['return' => $compose_return],
            'form_attrs' => $composeFormAttrs,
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
            'anonymous_boards' => $composeFixedBoard ? 'fixed' : implode(',', $anonymousBoards),
            'anonymous_checked' => $composeAllowsAnonymous && !empty($old['is_anonymous']),
            'anonymous_enabled' => $composeAllowsAnonymous,
            'anonymous_disclosure' => $composeFixedBoard
                ? 'Select Anonymous to hide your name from other members. Moderators can still see it.'
                : 'Select Anonymous on boards that allow it to hide your name from other members. Moderators can still see it.',
            'wrapper_slot' => $composeWrapper,
        ]) ?>

        <?php if ($composeCrossBoard !== null): ?></fieldset><?php endif; ?>
    </div>
</div>
