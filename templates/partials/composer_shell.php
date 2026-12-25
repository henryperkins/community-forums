<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * Server-rendered progressive-enhancement base for every body composer.
 *
 * Required: action, context, target_id, instance_id, placeholder, maxlength,
 * body_value, submit_label.
 *
 * Optional: body_name, body_label, form_id, form_class, expanded, body_error,
 * body_error_focus, identity, allow_anonymous, anonymous_boards, anonymous_checked,
 * anonymous_disclosure, no_draft, no_wysiwyg, thread_composer, inline_topic,
 * wrapper_slot, header_slot, below_input_slot, before_submit_slot, hidden_fields,
 * draft_source.
 *
 * inline_topic is the topic's title. A phone's open reply covers the topic while
 * the keyboard is up, so the line above its text then names it.
 *
 * body_error_focus (default true) decides whether an errored body claims the
 * 422 re-render's autofocus. A mount whose wrapper/header carries its own
 * fields — /compose's board and title, the board New Topic title — passes
 * false when one of those errored first, so focus lands on the FIRST problem
 * and the document never carries two autofocus attributes. Same rule as
 * {@see field_attrs()}, which owns the focus for those sibling fields.
 *
 * wrapper_slot vs header_slot: both carry a mount's extra fields, but
 * wrapper_slot renders OUTSIDE .composer-box (its fields read as their own
 * region — the DM "To"/"Group title" labelled fields, the /compose board
 * picker) while header_slot renders as the first row INSIDE the box, sharing
 * the shell's border, focus ring, and horizontal inset. A placeholder-only
 * field that belongs to the composer itself — the New Topic title — uses
 * header_slot so the composer reads as one surface instead of a detached
 * input stacked above a framed component.
 */
$shellContexts = ['reply', 'new_thread', 'dm', 'edit'];
$shellContext = (string) ($context ?? '');
$shellInstance = (string) ($instance_id ?? '');
if (!in_array($shellContext, $shellContexts, true)) {
    throw new \InvalidArgumentException('Unsupported composer context.');
}
if ($shellInstance === '' || preg_match('/^[a-z0-9-]+$/', $shellInstance) !== 1) {
    throw new \InvalidArgumentException('Invalid composer instance ID.');
}

$shellAction = (string) ($action ?? '');
$shellTargetId = (int) ($target_id ?? 0);
$shellPlaceholder = (string) ($placeholder ?? '');
$shellMaxlength = max(1, (int) ($maxlength ?? 0));
$shellBodyValue = (string) ($body_value ?? '');
$shellSubmitLabel = (string) ($submit_label ?? 'Send');
$shellBodyName = (string) ($body_name ?? 'body');
$shellFormId = isset($form_id) && $form_id !== null ? trim((string) $form_id) : '';
$shellFormClass = trim((string) ($form_class ?? ''));
$shellExpanded = !empty($expanded);
$shellBodyError = trim((string) ($body_error ?? ''));
$shellBodyErrorFocus = (bool) ($body_error_focus ?? true);
$shellIdentity = is_array($identity ?? null) ? $identity : null;
$shellShowAvatars = (bool) ($shellIdentity['show_avatar'] ?? (isset($rail_avatars) && $rail_avatars instanceof \Closure ? $rail_avatars() : true));
$shellAllowAnonymous = !empty($allow_anonymous);
$shellAnonymousChecked = !empty($anonymous_checked);
$shellAnonymousDisclosure = (string) ($anonymous_disclosure ?? 'Select Anonymous to hide your name from other members. Moderators can still see it.');
$shellNoDraft = !empty($no_draft);
$shellNoWysiwyg = !empty($no_wysiwyg);
$shellThreadComposer = !empty($thread_composer);
$shellWrapperSlot = ($wrapper_slot ?? null) instanceof \Closure ? $wrapper_slot : null;
$shellHeaderSlot = ($header_slot ?? null) instanceof \Closure ? $header_slot : null;
$shellBelowInputSlot = ($below_input_slot ?? null) instanceof \Closure ? $below_input_slot : null;
$shellBeforeSubmitSlot = ($before_submit_slot ?? null) instanceof \Closure ? $before_submit_slot : null;
$shellFormatAsideSlot = ($format_aside_slot ?? null) instanceof \Closure ? $format_aside_slot : null;
$shellFooterNoticeSlot = ($footer_notice_slot ?? null) instanceof \Closure ? $footer_notice_slot : null;
$shellHiddenFields = is_array($hidden_fields ?? null) ? $hidden_fields : [];
$shellFormAttrs = is_array($form_attrs ?? null) ? $form_attrs : [];

$shellNativeMaxlength = $shellContext === 'dm' || ($shellContext === 'edit' && !isset($shellFormAttrs['data-edit-post-id']));
$discussionWriter = in_array($shellContext, ['reply', 'new_thread'], true) || isset($shellFormAttrs['data-edit-post-id']);
$shellClasses = 'composer composer-shell';
if ($discussionWriter) {
    $shellClasses .= ' writing-form';
}
if ($shellFormClass !== '') {
    $shellClasses .= ' ' . $shellFormClass;
}
if ($shellExpanded) {
    $shellClasses .= ' is-expanded';
}

$shellBodyId = 'composer-body-' . $shellInstance;
$shellBodyErrorId = 'composer-body-error-' . $shellInstance;
$shellHintId = 'composer-hint-' . $shellInstance;
$shellAnonymousId = 'composer-anonymous-' . $shellInstance;
$shellAnonymousDisclosureId = 'composer-anonymous-disclosure-' . $shellInstance;
$shellSubmitStatusId = 'composer-submit-status-' . $shellInstance;
$shellUploadStatusId = 'composer-upload-summary-' . $shellInstance;
$shellUploadMax = max(1, (int) ($upload_max_bytes ?? 5242880));
$shellDescribedBy = array_values(array_filter([
    $shellBodyError !== '' ? $shellBodyErrorId : '',
    trim((string) ($body_describedby ?? '')),
    $shellHintId,
], static fn (string $id): bool => $id !== ''));
?>
<form class="<?= $e($shellClasses) ?>" method="post" action="<?= $e($shellAction) ?>" data-upload-max-bytes="<?= $shellUploadMax ?>" data-composer-uploads="<?= !empty($features['uploads']) ? '1' : '0' ?>" data-body-max="<?= $shellMaxlength ?>" data-composer-context="<?= $e($shellContext) ?>" data-composer-target-id="<?= $shellTargetId ?>" data-composer-instance="<?= $e($shellInstance) ?>"<?= $shellFormId !== '' ? ' id="' . $e($shellFormId) . '"' : '' ?><?= $shellNoDraft ? ' data-no-draft' : '' ?><?= $shellNoWysiwyg ? ' data-no-wysiwyg' : '' ?><?= $shellThreadComposer ? ' data-thread-composer' : '' ?><?php foreach ($shellFormAttrs as $attrName => $attrValue): ?> <?= $e((string) $attrName) ?>="<?= $e((string) $attrValue) ?>"<?php endforeach; ?>>
    <?= $this->csrfField() ?>
    <input type="hidden" name="idempotency_key" value="<?= $e($submission_key ?? bin2hex(random_bytes(16))) ?>">
    <?php if (!$shellNoDraft): ?><input type="hidden" name="draft_source" value="<?= $e(is_string($draft_source ?? null) ? $draft_source : '') ?>"><?php endif; ?>
    <?php if ($shellAllowAnonymous): ?><input type="hidden" name="anonymous_boards" value="<?= $e($anonymous_boards ?? 'fixed') ?>"><?php endif; ?>
    <?php foreach ($shellHiddenFields as $hiddenName => $hiddenValue): ?>
        <input type="hidden" name="<?= $e((string) $hiddenName) ?>" value="<?= $e((string) $hiddenValue) ?>">
    <?php endforeach; ?>
    <?php if ($shellWrapperSlot !== null && $shellContext !== 'new_thread'): ?><?php $shellWrapperSlot(); ?><?php endif; ?>
    <?php if ($discussionWriter): ?>
        <div class="writing-context-line">
            <?php if ($shellThreadComposer): ?><strong class="writing-inline-label"><span class="writing-inline-name">Your reply</span><span class="writing-inline-topic"><?= $e((string) ($inline_topic ?? '')) ?></span></strong><?php endif; ?>
            <?php if (($writing_context_slot ?? null) instanceof \Closure): ?><?php $writing_context_slot(); ?><?php endif; ?>
            <span data-writing-phone-identity></span>
        </div>
        <span class="writing-header-submit" data-writing-header-submit></span>
    <?php endif; ?>
    <?php if ($shellWrapperSlot !== null && $shellContext === 'new_thread'): ?><?php $shellWrapperSlot(); ?><?php endif; ?>
    <?php if ($shellContext === 'new_thread'): ?><label class="writing-body-label" for="<?= $e($shellBodyId) ?>">Body</label><?php endif; ?>
    <div class="composer-box" data-composer-avatars="<?= $shellShowAvatars ? '1' : '0' ?>">
        <?php if ($shellThreadComposer): ?>
            <?php if ($shellShowAvatars && $shellIdentity !== null): ?>
                <span class="writing-rest-avatar" aria-hidden="true"><?= $this->partial('partials/monogram', ['name' => $shellIdentity['display_name'], 'username' => $shellIdentity['username'], 'avatar_path' => $shellIdentity['avatar_path'] ?? null]) ?></span>
            <?php endif; ?>
            <span class="writing-rest-mark" aria-hidden="true"><?= $this->partial('partials/icon', ['name' => 'reply']) ?></span>
        <?php endif; ?>
        <?php if ($shellHeaderSlot !== null): ?><div class="composer-header"><?php $shellHeaderSlot(); ?></div><?php endif; ?>
        <?php if ($discussionWriter): ?>
            <div class="writing-modes" hidden>
                <button type="button" class="writing-write" data-writing-write><?= $this->partial('partials/icon', ['name' => 'edit-3']) ?> Write</button>
                <span data-writing-preview></span><span data-writing-source></span>
            </div>
        <?php endif; ?>
        <div class="composer-format-slot" data-composer-format-slot>
            <span class="composer-format-aside">
                <span data-composer-mode-slot></span>
                <?php if ($shellFormatAsideSlot !== null): ?><?php $shellFormatAsideSlot(); ?><?php endif; ?>
                <?php if ($shellThreadComposer): ?>
                    <?php /* Minimizing folds the dock away without discarding anything; it only
                              works once the composer script installs the expansion controller, so
                              it stays hidden until then rather than rendering an inert control. */ ?>
                    <button type="button" class="composer-minimize" data-composer-minimize hidden aria-label="Minimize reply" title="Minimize reply"><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></button>
                <?php endif; ?>
            </span>
        </div>
        <?php if ($shellBodyError !== ''): ?><p class="field-error" id="<?= $e($shellBodyErrorId) ?>"><?= $e($shellBodyError) ?></p><?php endif; ?>
        <div class="composer-input-wrap">
            <?php if ($shellThreadComposer): ?><button type="button" class="writing-quote-toggle" hidden><?= $this->partial('partials/icon', ['name' => 'quote']) ?> <span></span> <?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></button><?php endif; ?>
            <div class="composer-input-mirror" aria-hidden="true"></div>
            <textarea class="composer-input" id="<?= $e($shellBodyId) ?>" name="<?= $e($shellBodyName) ?>" rows="4"<?= $shellNativeMaxlength ? ' maxlength="' . $shellMaxlength . '"' : '' ?> data-body-max="<?= $shellMaxlength ?>" placeholder="<?= $e($shellPlaceholder) ?>"<?= !empty($body_label) ? ' aria-label="' . $e($body_label) . '"' : '' ?><?= $shellDescribedBy !== [] ? ' aria-describedby="' . $e(implode(' ', $shellDescribedBy)) . '"' : '' ?><?= $shellBodyError !== '' ? ' aria-invalid="true"' . ($shellBodyErrorFocus ? ' autofocus' : '') : '' ?> required><?= (str_starts_with($shellBodyValue, "\n") || str_starts_with($shellBodyValue, "\r") ? "\n" : '') . $e($shellBodyValue) ?></textarea>
        </div>
        <?php if ($shellBelowInputSlot !== null): ?><?php $shellBelowInputSlot(); ?><?php endif; ?>
        <?php if ($shellFooterNoticeSlot !== null): ?><?php $shellFooterNoticeSlot(); ?><?php endif; ?>
        <div class="composer-upload-tray" data-composer-upload-tray aria-live="polite"></div>
        <p class="composer-upload-summary" id="<?= $e($shellUploadStatusId) ?>" data-composer-upload-summary hidden></p>
        <div class="composer-actions-bar">
            <div class="composer-actions-start">
                <span data-composer-actions-start-slot></span>
                <?php if ($discussionWriter && $shellIdentity !== null): ?>
                    <?= $this->partial('partials/writing_identity', [
                        'identity' => $shellIdentity, 'allow' => $shellAllowAnonymous, 'checked' => $shellAnonymousChecked,
                        'enabled' => $anonymous_enabled ?? true,
                        'checkbox_id' => $shellAnonymousId, 'disclosure_id' => $shellAnonymousDisclosureId, 'disclosure' => $shellAnonymousDisclosure,
                    ]) ?>
                <?php elseif ($shellIdentity !== null): ?>
                    <?php
                    $shellIdentityName = (string) ($shellIdentity['display_name'] ?? '');
                    $shellIdentityUsername = (string) ($shellIdentity['username'] ?? '');
                    $shellIdentityAvatar = isset($shellIdentity['avatar_path']) && is_string($shellIdentity['avatar_path']) ? $shellIdentity['avatar_path'] : null;
                    $shellShowAvatar = !array_key_exists('show_avatar', $shellIdentity) || !empty($shellIdentity['show_avatar']);
                    ?>
                    <span class="composer-identity" dir="auto" aria-live="polite">
                        <span class="composer-identity-named">
                            <?php if ($shellShowAvatar): ?><?= $this->partial('partials/monogram', ['name' => $shellIdentityName, 'username' => $shellIdentityUsername, 'avatar_path' => $shellIdentityAvatar]) ?><?php endif; ?>
                            <span class="composer-identity-copy"><?= $shellContext === 'dm' ? 'as' : 'Posting as' ?> <strong><?= $e($shellIdentityName) ?></strong></span>
                        </span>
                        <?php if ($shellAllowAnonymous): ?>
                            <span class="composer-identity-masked">
                                <?php if ($shellShowAvatar): ?><?= $this->partial('partials/monogram', ['name' => '?', 'username' => 'anonymous']) ?><?php endif; ?>
                                <span>Posting anonymously</span>
                            </span>
                        <?php endif; ?>
                    </span>
                <?php endif; ?>
                <?php if ($shellAllowAnonymous && !$discussionWriter): ?>
                    <span class="composer-anonymous-chip" data-compose-anonymous>
                        <input type="checkbox" id="<?= $e($shellAnonymousId) ?>" name="is_anonymous" value="1" aria-describedby="<?= $e($shellAnonymousDisclosureId) ?>"<?= $shellAnonymousChecked ? ' checked' : '' ?>>
                        <label for="<?= $e($shellAnonymousId) ?>">Anonymous</label>
                    </span>
                <?php endif; ?>
            </div>
            <div class="composer-actions-end">
                <span data-composer-actions-end-slot></span>
                <?php if ($shellBeforeSubmitSlot !== null): ?><?php $shellBeforeSubmitSlot(); ?><?php endif; ?>
                <button type="submit" class="btn composer-send" aria-label="<?= $e($shellSubmitLabel) ?>" aria-describedby="<?= $e($shellUploadStatusId) ?>">
                    <span class="composer-send-word"><?= $e($shellSubmitLabel) ?></span>
                    <span class="composer-send-mark" aria-hidden="true"><?= match (true) {
                        $shellContext === 'new_thread' => $this->partial('partials/icon', ['name' => 'plus']),
                        $discussionWriter && $shellContext === 'edit' => $this->partial('partials/icon', ['name' => 'check']),
                        default => $this->partial('partials/icon', ['name' => 'arrow-up']),
                    } ?></span>
                </button>
            </div>
        </div>
        <?php if ($discussionWriter): ?><div class="writing-status" data-writing-status></div><?php endif; ?>
    </div>
    <div class="composer-meta-row">
        <?php if ($discussionWriter): ?><span data-writing-footer-identity></span><?php endif; ?>
        <span class="composer-upload-hint" data-composer-upload-hint hidden>Up to <?= $e(\App\Support\UploadLimits::label($shellUploadMax)) ?> per image</span>
        <span class="composer-meta-draft" data-composer-draft-slot hidden><?php if (!$shellNoDraft): ?><?php if ($discussionWriter): ?><?= $this->partial('partials/icon', ['name' => 'check', 'class' => 'writing-save-check']) ?><?php endif; ?><span role="status" data-composer-draft-message<?= $shellContext === 'new_thread' ? ' data-compose-draft-copy' : '' ?>></span><span data-composer-undo-slot hidden> · <button type="button" class="linkbtn composer-discard">Undo</button></span><?php endif; ?></span>
        <?php if ($shellAllowAnonymous && !$discussionWriter): ?><span class="composer-anonymous-disclosure" id="<?= $e($shellAnonymousDisclosureId) ?>" data-compose-anonymous><?= $e($shellAnonymousDisclosure) ?></span><?php endif; ?>
        <span class="composer-send-cue" id="<?= $e($shellHintId) ?>" data-composer-send-cue hidden></span>
        <span class="composer-meta-count" data-composer-counter-slot></span>
        <?php if (!$shellNoDraft): ?>
            <span class="composer-discard-slot" data-composer-discard-slot hidden><button type="button" class="linkbtn composer-discard" aria-label="Discard draft">Discard</button></span>
        <?php endif; ?>
        <?php if ($discussionWriter): ?><span data-writing-footer-submit></span><?php endif; ?>
    </div>
    <div data-composer-after-box></div>
    <span class="sr-only" id="<?= $e($shellSubmitStatusId) ?>" role="status" aria-live="polite" data-composer-submit-status></span>
</form>
