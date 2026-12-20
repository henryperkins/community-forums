<?php /** @var \App\Core\View $this */ ?>
<?php
$canWrite = !empty($can_write);
$canReply = $canWrite && !empty($can_reply);
$canOwnerWrite = $canWrite && !empty($owner);
$canRemove = $canWrite && !empty($canModerate);
$canReveal = $canWrite && !empty($isAnon) && !empty($can_reveal_anon);
$canWiki = $canWrite && !empty($memory_on) && !empty($can_curate_wiki);
$canReport = $canWrite && !empty($features['moderation_queue']) && empty($owner);
// While the reader's own report is waiting on a moderator the menu says so and
// the form is not offered again: ReportRepository would drop a second one
// (thread-view audit U13).
$reported = $canReport && !empty($reported);
$canReact = $canWrite && !empty($engagement) && ($show_reactions ?? true) && $allowed !== [];
// "Mark unread from here" (thread-view audit U9) moves only the reader's own
// read position, so a suspended member keeps it, as they keep the board row's
// read marker. A held or removed post cannot be read from.
$canMarkUnread = $current_user !== null && !empty($engagement)
    && empty($p['is_pending']) && empty($p['is_deleted']);
$canMarkAnswer = $canWrite && !empty($can_mark_solved) && empty($accepted)
    && empty($thread['is_pending']) && empty($p['is_pending']) && empty($p['is_deleted']) && empty($p['is_op']);
// One labelled click while the topic has no answer. Once it has one, moving it is
// asked for by name in the menu and confirmed: SolvedAnswerService refuses a
// replacement that does not say `replace` (thread-view audit U3).
$canAccept = $canMarkAnswer && empty($has_accepted_answer);
$canChangeAnswer = $canMarkAnswer && !empty($has_accepted_answer);
$editingThis = ($edit_post_id ?? 0) === (int) $p['id'];
$opRemoval = (int) $p['is_op'] === 1;
$editBlock = $p['owner_edit_block'] ?? null;
$deleteBlock = $p['owner_delete_block'] ?? null;
// On your own post, while you may still edit it, Edit takes Quote's place in
// the pill and Quote becomes a menu row (thread-view audit U2).
$pillEdit = $canOwnerWrite && $editBlock === null;
// Report, Remove and Delete close the menu after a separator, so a slip on the
// rows above cannot land on them (U2). The separator is drawn only when one of
// them, or Delete's note, follows it.
$hasEndGroup = $canReport || $canRemove
    || ($canOwnerWrite && ($deleteBlock === null || $deleteBlock !== $editBlock));
$permalink = '/t/' . (int) $thread['id'] . '-' . (string) $thread['slug']
    . ((int) $page > 1 ? '?page=' . (int) $page : '')
    . '#p' . (int) $p['id'];
?>
<?php if ($current_user !== null): ?>
<div class="post-toolbar" data-post-toolbar>
    <?php if ($canReact): ?>
        <details class="reaction-add post-toolbar-reactions" data-reaction-picker>
            <summary class="post-toolbar-button" aria-label="Add a reaction"><?= $this->partial('partials/icon', ['name' => 'emoji-add']) ?></summary>
            <div class="reaction-menu">
                <?php foreach ($allowed as $emoji): ?>
                    <form class="reaction-form inline" method="post" action="/posts/<?= (int) $p['id'] ?>/react">
                        <?= $this->csrfField() ?>
                        <input type="hidden" name="emoji" value="<?= $e($emoji) ?>">
                        <button type="submit" class="reaction<?= in_array($emoji, $mine ?? [], true) ? ' reaction-on' : '' ?>" aria-pressed="<?= in_array($emoji, $mine ?? [], true) ? 'true' : 'false' ?>" data-label="<?= $e(reaction_label((string) $emoji)) ?>" title="<?= $e(reaction_label((string) $emoji)) ?>"><?= $this->partial('partials/reaction_face', [
                            'emoji' => $emoji,
                            'show_label' => true,
                            'compact_icon' => true,
                            'reaction_image' => $reaction_images[$emoji] ?? null,
                        ]) ?></button>
                    </form>
                <?php endforeach; ?>
            </div>
        </details>
    <?php endif; ?>
    <?php if ($pillEdit): ?>
        <button type="button" class="post-toolbar-button" data-post-disclosure-open="post-edit-<?= (int) $p['id'] ?>" hidden aria-label="Edit"><?= $this->partial('partials/icon', ['name' => 'edit-3']) ?></button>
    <?php elseif ($canReply): ?>
        <button type="button" class="post-toolbar-button" data-quote-post hidden aria-label="Quote in your reply"><?= $this->partial('partials/icon', ['name' => 'quote']) ?></button>
    <?php endif; ?>
    <?php if ($canAccept): ?>
        <form method="post" action="/posts/<?= (int) $p['id'] ?>/accept" class="post-toolbar-accept">
            <?= $this->csrfField() ?>
            <input type="hidden" name="thread_id" value="<?= (int) $p['thread_id'] ?>">
            <button class="post-toolbar-button post-toolbar-labelled" type="submit"><?= $this->partial('partials/icon', ['name' => 'check']) ?><span>Accept answer</span></button>
        </form>
    <?php endif; ?>
    <details class="post-menu" data-post-menu>
        <summary class="post-toolbar-button" aria-label="More post actions"><?= $this->partial('partials/icon', ['name' => 'more-horizontal']) ?></summary>
        <div class="post-menu-pop">
            <?php // Coarse pointers and narrow windows fold the toolbar into this one
                  // disclosure: there is no hover to reveal the reference's floating pill,
                  // and four in-flow 44px targets cost a whole band under every post. What
                  // the pill holds (react, quote or edit, accept) is rendered a second
                  // time here, each in its own .post-menu-touch row; CSS shows exactly one
                  // set per layout, so only one is ever in the accessibility tree.
                  // The order is the audit's (U2): react first, so a reaction is two taps;
                  // then quote, link, edit and the answer; Report, Remove and Delete last,
                  // after a separator. ?>
            <?php if ($canReact): ?>
            <div class="post-menu-touch post-menu-react">
                <p class="post-menu-eyebrow" id="post-menu-react-label-<?= (int) $p['id'] ?>">React</p>
                <div class="post-menu-reactions" role="group" aria-labelledby="post-menu-react-label-<?= (int) $p['id'] ?>">
                    <?php foreach ($allowed as $emoji): ?>
                        <form class="reaction-form inline" method="post" action="/posts/<?= (int) $p['id'] ?>/react">
                            <?= $this->csrfField() ?>
                            <input type="hidden" name="emoji" value="<?= $e($emoji) ?>">
                            <button type="submit" class="reaction<?= in_array($emoji, $mine ?? [], true) ? ' reaction-on' : '' ?>" aria-pressed="<?= in_array($emoji, $mine ?? [], true) ? 'true' : 'false' ?>" data-label="<?= $e(reaction_label((string) $emoji)) ?>" title="<?= $e(reaction_label((string) $emoji)) ?>"><?= $this->partial('partials/reaction_face', [
                                'emoji' => $emoji,
                                'show_label' => true,
                                'compact_icon' => true,
                                'reaction_image' => $reaction_images[$emoji] ?? null,
                            ]) ?></button>
                        </form>
                    <?php endforeach; ?>
                </div>
            </div>
            <?php endif; ?>
            <?php if ($canReply): ?>
                <?php if ($pillEdit): ?>
                    <button type="button" data-quote-post hidden><?= $this->partial('partials/icon', ['name' => 'quote']) ?><span>Quote in your reply</span></button>
                <?php else: ?>
                    <div class="post-menu-touch"><button type="button" data-quote-post hidden><?= $this->partial('partials/icon', ['name' => 'quote']) ?><span>Quote in your reply</span></button></div>
                <?php endif; ?>
            <?php endif; ?>
            <a href="<?= $e($permalink) ?>" data-copy-post><?= $this->partial('partials/icon', ['name' => 'post-link']) ?><span data-post-copy-label>Open post link</span></a>
            <?php if ($canMarkUnread): ?>
                <?php // The reader's own read position, so not behind the write gate
                      // (EngagementController::markUnreadFrom); it returns to the list. ?>
                <form method="post" action="/posts/<?= (int) $p['id'] ?>/unread">
                    <?= $this->csrfField() ?>
                    <input type="hidden" name="thread_id" value="<?= (int) $p['thread_id'] ?>">
                    <?php if (($list_return ?? '') !== ''): ?><input type="hidden" name="return" value="<?= $e($list_return) ?>"><?php endif; ?>
                    <button type="submit"><?= $this->partial('partials/icon', ['name' => 'unread']) ?><span>Mark unread from here</span></button>
                </form>
            <?php endif; ?>
            <?php if ($canOwnerWrite): ?>
                <?php if ($editBlock === null): ?>
                    <div class="post-menu-touch"><button type="button" data-post-disclosure-open="post-edit-<?= (int) $p['id'] ?>" hidden><?= $this->partial('partials/icon', ['name' => 'edit-3']) ?><span>Edit</span></button></div>
                <?php else: ?>
                    <p class="post-menu-note"><?= $e($editBlock) ?></p>
                <?php endif; ?>
            <?php endif; ?>
            <?php if ($canAccept): ?>
                <div class="post-menu-touch">
                    <form method="post" action="/posts/<?= (int) $p['id'] ?>/accept">
                        <?= $this->csrfField() ?>
                        <input type="hidden" name="thread_id" value="<?= (int) $p['thread_id'] ?>">
                        <button type="submit"><?= $this->partial('partials/icon', ['name' => 'check']) ?><span>Accept answer</span></button>
                    </form>
                </div>
            <?php endif; ?>
            <?php if ($canChangeAnswer): ?>
                <?php // The same two-step as Delete: a native disclosure without JavaScript;
                      // with it, Keep current answer and Escape close the menu and return
                      // focus to ⋯. Only this submit carries replace=1. ?>
                <details class="post-menu-confirm post-accept-change" data-post-confirm>
                    <summary><?= $this->partial('partials/icon', ['name' => 'check']) ?><span>Change accepted answer</span></summary>
                    <div class="post-confirm-panel">
                        <p class="post-confirm-question"><strong>Make this the accepted answer?</strong> It replaces the current one.</p>
                        <form method="post" action="/posts/<?= (int) $p['id'] ?>/accept" class="post-confirm-actions" data-submit-once>
                            <?= $this->csrfField() ?>
                            <input type="hidden" name="thread_id" value="<?= (int) $p['thread_id'] ?>">
                            <button class="btn btn-small" type="submit" name="replace" value="1">Change answer</button>
                            <button class="btn btn-small btn-secondary" type="button" data-post-confirm-keep hidden>Keep current answer</button>
                        </form>
                    </div>
                </details>
            <?php endif; ?>
            <?php if ($canReveal): ?>
                <form method="post" action="/mod/p/<?= (int) $p['id'] ?>/reveal">
                    <?= $this->csrfField() ?>
                    <button type="submit"><?= $this->partial('partials/icon', ['name' => 'user']) ?><span>Reveal author — logged</span></button>
                </form>
            <?php endif; ?>
            <?php if ($canWiki && empty($p['is_wiki'])): ?>
                <form method="post" action="/posts/<?= (int) $p['id'] ?>/wiki">
                    <?= $this->csrfField() ?>
                    <button type="submit"><?= $this->partial('partials/icon', ['name' => 'edit-3']) ?><span>Make wiki</span></button>
                </form>
            <?php endif; ?>
            <?php if ($hasEndGroup): ?>
                <hr class="post-menu-separator">
            <?php endif; ?>
            <?php if ($reported): ?>
                <p class="post-menu-note post-menu-reported"><?= $this->partial('partials/icon', ['name' => 'flag']) ?><span>Reported</span></p>
            <?php elseif ($canReport): ?>
                <button type="button" data-post-disclosure-open="post-report-<?= (int) $p['id'] ?>" hidden><?= $this->partial('partials/icon', ['name' => 'flag']) ?><span>Report</span></button>
            <?php endif; ?>
            <?php if ($canRemove): ?>
                <button type="button" class="danger" data-post-disclosure-open="post-remove-<?= (int) $p['id'] ?>" hidden><?= $this->partial('partials/icon', ['name' => 'flag']) ?><span><?= $opRemoval ? 'Remove topic' : 'Remove post' ?></span></button>
            <?php endif; ?>
            <?php if ($canOwnerWrite): ?>
                <?php if ($deleteBlock === null): ?>
                    <?php // Confirm destructive actions (WCAG 2.2 SC 3.3.4).
                          // A native disclosure is the two-step without JavaScript; with it,
                          // Keep it and Escape close the menu and return focus to ⋯. The
                          // submit carries confirm=1, which PostingService requires. ?>
                    <details class="post-delete-confirm" data-post-delete>
                        <summary class="danger"><?= $this->partial('partials/icon', ['name' => 'delete']) ?><span><?= $opRemoval ? 'Delete topic' : 'Delete' ?></span></summary>
                        <div class="post-delete-panel">
                            <p class="post-delete-question"><strong><?= $opRemoval ? 'Delete this topic?' : 'Delete this reply?' ?></strong> <?= $opRemoval ? 'You can’t undo this.' : $e($reply_restore_notice) ?></p>
                            <form method="post" action="/posts/<?= (int) $p['id'] ?>/delete" class="post-delete-actions">
                                <?= $this->csrfField() ?>
                                <?php foreach (($reading_origin ?? []) as $originName => $originValue): ?>
                                    <input type="hidden" name="<?= $e($originName) ?>" value="<?= $e((string) $originValue) ?>">
                                <?php endforeach; ?>
                                <button class="btn btn-small danger" type="submit" name="confirm" value="1"><?= $opRemoval ? 'Delete topic' : 'Delete reply' ?></button>
                                <button class="btn btn-small btn-secondary" type="button" data-post-delete-keep hidden>Keep it</button>
                            </form>
                        </div>
                    </details>
                <?php elseif ($deleteBlock !== $editBlock): ?>
                    <p class="post-menu-note"><?= $e($deleteBlock) ?></p>
                <?php endif; ?>
            <?php endif; ?>
        </div>
    </details>
</div>

<?php if ($canOwnerWrite && ($editBlock === null || $editingThis)): ?>
    <?php
    $postIdInt = (int) $p['id'];
    $postEditMax = max(1, (int) ($post_body_max ?? 20000));
    $postConflict = $editingThis
        && is_array($edit_conflict ?? null)
        && (int) ($edit_conflict['post_id'] ?? 0) === $postIdInt
        ? $edit_conflict
        : null;
    $publishedBody = $postConflict !== null
        ? (string) ($postConflict['current_body'] ?? $p['body'])
        : (string) $p['body'];
    $currentEditBase = \App\Support\SubmissionFingerprint::editBase($postIdInt, $publishedBody);
    $formEditBase = $postConflict !== null
        ? (string) ($postConflict['current_edit_base'] ?? $currentEditBase)
        : ($editingThis && is_string($edit_base ?? null) && $edit_base !== ''
            ? $edit_base
            : $currentEditBase);
    $editTargetLabel = $opRemoval ? 'Opening post' : 'Your post';
    $editTargetTime = post_datetime($p['created_at']);
    $editLifetimeId = 'post-edit-lifetime-' . $postIdInt;
    $editWrapperSlot = function () use ($editTargetLabel, $editTargetTime, $thread, $display_author, $edit_avatars, $e): void {
        ?>
        <div class="post-edit-head">
            <details class="writing-edit-view">
                <summary><span class="writing-edit-open"><?= $this->partial('partials/icon', ['name' => 'panel-right']) ?> Expand</span><span class="writing-edit-back"><?= $this->partial('partials/icon', ['name' => 'chevron-left']) ?><span>Back<span class="writing-back-destination"> to topic</span></span></span></summary>
            </details>
            <strong class="post-edit-title">Edit your post</strong>
            <span class="writing-edit-topic"><?php if (!empty($thread['board_name'])): ?><?= $e($thread['board_name']) ?> <?= $this->partial('partials/icon', ['name' => 'chevron-right']) ?> <?php endif; ?><?= $e($thread['title']) ?></span>
            <span class="writing-edit-author"><?php if ($edit_avatars): ?><?= $this->partial('partials/monogram', ['name' => $display_author['mono_name'], 'username' => $display_author['mono_seed'], 'avatar_path' => $display_author['avatar_path']]) ?><?php endif; ?><?= $e($display_author['label']) ?></span>
            <span class="post-edit-target muted"><?= $e($editTargetLabel) ?> · <?= $e($editTargetTime) ?></span>
        </div>
        <?php
    };
    $editNoticeSlot = static function () use ($editLifetimeId): void {
        ?>
        <p class="post-edit-lifetime" id="<?= $editLifetimeId ?>" data-edit-lifetime-notice><strong>Unsaved changes</strong> This edit is only in this tab.</p>
        <?php
    };
    $editShellHtml = $this->partial('partials/composer_shell', [
        'action' => '/posts/' . $postIdInt . '/edit',
        'context' => 'edit',
        'target_id' => $postIdInt,
        'instance_id' => 'edit-post-' . $postIdInt,
        'placeholder' => 'Edit your post…',
        'body_label' => 'Edit your post',
        'maxlength' => $postEditMax,
        'body_value' => $editingThis ? (string) ($edit_old ?? '') : $publishedBody,
        'submit_label' => 'Save changes',
        'body_error' => $editingThis ? (string) ($edit_error ?? '') : '',
        'body_describedby' => $editLifetimeId,
        'no_draft' => true,
        'hidden_fields' => ['edit_base' => $formEditBase] + ($reading_origin ?? []),
        'form_attrs' => [
            'data-edit-post-id' => (string) $postIdInt,
            'data-edit-published-body' => $publishedBody,
            'data-edit-published-base' => $currentEditBase,
            'data-edit-conflict-mode' => $postConflict !== null ? '1' : '0',
        ],
        'wrapper_slot' => $editWrapperSlot,
        'footer_notice_slot' => $editNoticeSlot,
        'before_submit_slot' => static function (): void {
            ?><button type="button" class="btn btn-secondary composer-cancel" data-post-disclosure-close hidden>Cancel</button><?php
        },
    ]);
    ?>
    <div class="post-actions">
        <?php // Failed edits reopen with the rejected body and validation error; 409 conflicts show comparison before save. ?>
        <details class="post-native-disclosure post-edit" id="post-edit-<?= $postIdInt ?>" data-post-edit-disclosure="<?= $postIdInt ?>"<?= $editingThis ? ' open' : '' ?><?= $postConflict !== null ? ' data-edit-has-conflict="1"' : '' ?>>
            <summary class="linkbtn">Edit</summary>
            <?php if ($postConflict !== null): ?>
                <?php
                $conflictReason = (string) ($postConflict['reason'] ?? 'stale_base');
                $conflictHeading = match ($conflictReason) {
                    'missing_base', 'invalid_base' => 'Compare your correction before saving',
                    'key_mismatch' => 'Review your correction before saving',
                    default => 'This post changed while you were editing',
                };
                ?>
                <section class="post-edit-conflict" data-edit-conflict role="alert" aria-labelledby="post-edit-conflict-title-<?= $postIdInt ?>">
                    <header class="writing-review-heading">
                        <a class="linkbtn" href="#p<?= $postIdInt ?>"><?= $this->partial('partials/icon', ['name' => 'chevron-left']) ?> Back to post</a>
                        <h2>Edit your post</h2>
                        <p><?= $e($thread['title']) ?> <?= $this->partial('partials/icon', ['name' => 'chevron-right']) ?> <?= $e($editTargetLabel) ?></p>
                    </header>
                    <div class="post-edit-conflict-banner">
                        <h3 class="post-edit-conflict-title" id="post-edit-conflict-title-<?= $postIdInt ?>" tabindex="-1" autofocus><?= $e($conflictHeading) ?></h3>
                        <p class="post-edit-conflict-copy"><?= $e((string) ($postConflict['message'] ?? 'Your correction is still here. Review the published text before saving.')) ?></p>
                    </div>
                    <div class="post-edit-conflict-grid">
                        <div class="post-edit-conflict-card" data-edit-conflict-current>
                            <div class="post-edit-conflict-card-head">
                                <strong>Current published post</strong>
                                <?php if (!empty($postConflict['current_edited_at'])): ?>
                                    <span class="muted">Updated <?= $e(post_datetime((string) $postConflict['current_edited_at'])) ?></span>
                                <?php endif; ?>
                            </div>
                            <div class="post-edit-conflict-body formatted-content"><?= (string) ($postConflict['current_body_html'] ?? '') /* pre-sanitized */ ?></div>
                            <details class="post-edit-conflict-source">
                                <summary>View published Markdown</summary>
                                <pre class="post-edit-conflict-pre"><?= $e((string) ($postConflict['current_body'] ?? '')) ?></pre>
                            </details>
                        </div>
                        <div class="post-edit-conflict-card" data-edit-conflict-proposed>
                            <div class="post-edit-conflict-card-head">
                                <strong>Your correction</strong>
                                <span class="muted">From this tab</span>
                            </div>
                            <pre class="post-edit-conflict-pre" data-edit-proposed-text><?= $e((string) ($postConflict['proposed_body'] ?? '')) ?></pre>
                        </div>
                    </div>
                    <div class="post-edit-conflict-actions">
                        <button type="button" class="btn btn-secondary" data-edit-copy-correction hidden><?= $this->partial('partials/icon', ['name' => 'copy']) ?><span>Copy my correction</span></button>
                        <span class="post-edit-copy-status muted" role="status" data-edit-copy-status></span>
                    </div>
                    <p class="post-edit-conflict-note muted">Resume opens your correction against the current published post. Only Save changes publishes your reviewed edit.</p>
                    <details class="post-edit-reconcile" data-edit-reconcile>
                        <summary class="btn btn-accent">Resume my correction</summary>
                        <div class="post-edit-reconcile-body">
                            <?= $editShellHtml ?>
                        </div>
                    </details>
                </section>
            <?php else: ?>
                <?= $editShellHtml ?>
            <?php endif; ?>
            <div class="post-edit-dirty-confirm" data-edit-dirty-confirm hidden role="region" aria-label="Unsaved edit changes">
                <p class="post-edit-dirty-message"><strong>Discard your unsaved changes?</strong> This edit is only in this tab and won’t be restored if you discard it.</p>
                <div class="post-edit-dirty-actions">
                    <button type="button" class="btn btn-secondary btn-small" data-edit-keep-editing>Keep editing</button>
                    <button type="button" class="btn btn-small danger" data-edit-discard-changes>Discard changes</button>
                    <button type="button" class="linkbtn" data-edit-copy-correction>Copy my correction</button>
                    <span class="post-edit-copy-status muted" role="status" data-edit-copy-status></span>
                </div>
            </div>
        </details>
    </div>
<?php endif; ?>

<?php if ($canRemove): ?>
    <div class="post-actions">
        <details class="post-native-disclosure post-edit" id="post-remove-<?= (int) $p['id'] ?>">
            <summary class="linkbtn danger"><?= $opRemoval ? 'Remove topic' : 'Remove post' ?></summary>
            <button type="button" class="post-disclosure-close linkbtn muted" data-post-disclosure-close hidden aria-label="Close remove form">Close</button>
            <?php if (!$opRemoval): ?>
                <p class="muted"><?= $e($reply_restore_notice) ?></p>
            <?php endif; ?>
            <form method="post" action="/posts/<?= (int) $p['id'] ?>/delete" class="composer">
                <?= $this->csrfField() ?>
                <?php foreach (($reading_origin ?? []) as $originName => $originValue): ?>
                    <input type="hidden" name="<?= $e($originName) ?>" value="<?= $e((string) $originValue) ?>">
                <?php endforeach; ?>
                <input type="text" name="reason" class="input" placeholder="Reason (required)" aria-label="Reason for removal (required)" maxlength="255" required>
                <button class="btn btn-small danger" type="submit"><?= $opRemoval ? 'Remove topic' : 'Remove post' ?></button>
            </form>
        </details>
    </div>
<?php endif; ?>

<?php if ($canWiki && !empty($p['is_wiki'])): ?>
    <?php $editingWiki = (int) ($wiki_edit_post_id ?? 0) === (int) $p['id']; ?>
    <div class="post-actions">
        <details class="post-edit"<?= $editingWiki ? ' open' : '' ?>>
            <summary class="linkbtn">Edit wiki</summary>
            <?php
            $wikiReason = $editingWiki ? (string) ($wiki_edit_reason ?? '') : '';
            $wikiReasonSlot = function () use ($wikiReason, $e): void {
                ?><input type="text" name="reason" class="input" maxlength="255" placeholder="Reason" aria-label="Reason for wiki edit" value="<?= $e($wikiReason) ?>"><?php
            };
            ?>
            <?= $this->partial('partials/composer_shell', [
                'action' => '/posts/' . (int) $p['id'] . '/wiki/edit',
                'context' => 'edit',
                'target_id' => (int) $p['id'],
                'instance_id' => 'wiki-post-' . (int) $p['id'],
                'placeholder' => 'Edit wiki content…',
                'maxlength' => max(1, (int) ($post_body_max ?? 20000)),
                'body_value' => $editingWiki ? (string) ($wiki_edit_old ?? '') : (string) $p['body'],
                'body_error' => $editingWiki ? (string) ($wiki_edit_error ?? '') : '',
                'submit_label' => 'Save wiki edit',
                'no_draft' => true,
                'below_input_slot' => $wikiReasonSlot,
            ]) ?>
        </details>
        <?php if (!empty($wiki_revisions)): ?>
            <form method="post" action="/posts/<?= (int) $p['id'] ?>/wiki/revert" class="inline-form">
                <?= $this->csrfField() ?>
                <label class="sr-only" for="wiki-revision-<?= (int) $p['id'] ?>">Revision</label>
                <select id="wiki-revision-<?= (int) $p['id'] ?>" class="input input-small" name="revision_id">
                    <?php foreach ($wiki_revisions as $rev): ?>
                        <option value="<?= (int) $rev['id'] ?>">#<?= (int) $rev['id'] ?> · @<?= $e($rev['editor_username']) ?> · <?= $e(human_datetime($rev['created_at'])) ?></option>
                    <?php endforeach; ?>
                </select>
                <button class="linkbtn muted" type="submit">Revert wiki</button>
            </form>
        <?php endif; ?>
    </div>
<?php endif; ?>

<?php if ($canReport && !$reported): ?>
    <?php
    // The form opens at the foot of the post, where a long post's byline is out of
    // sight: it says whose post this is, quotes its first words and says who the
    // report goes to (thread-view audit U13). A masked author is never named, and
    // the excerpt is the post's own words: what it quotes is someone else's.
    $reportId = (int) $p['id'];
    $reportKind = $opRemoval ? 'opening post' : 'reply';
    $reportTitle = empty($isAnon) && ($display_author['profile_url'] ?? null) !== null
        ? 'Report ' . $display_author['label'] . '’s ' . $reportKind
        : 'Report this ' . $reportKind;
    $reportExcerpt = \App\Support\Str::discussionExcerpt((string) ($p['body_html'] ?? ''));
    ?>
    <div class="post-report">
        <details class="post-native-disclosure" id="post-report-<?= $reportId ?>">
            <summary class="linkbtn muted">Report</summary>
            <div class="post-report-head">
                <strong class="post-report-title" id="post-report-title-<?= $reportId ?>"><?= $e($reportTitle) ?></strong>
                <button type="button" class="post-disclosure-close linkbtn muted" data-post-disclosure-close hidden aria-label="Close report form">Close</button>
            </div>
            <?php if ($reportExcerpt !== ''): ?><blockquote class="post-report-excerpt"><?= $e($reportExcerpt) ?></blockquote><?php endif; ?>
            <p class="post-report-audience" id="post-report-audience-<?= $reportId ?>">Your report goes to the people who moderate this board. It is never shown on the topic.</p>
            <form method="post" action="/posts/<?= $reportId ?>/report" class="composer" aria-labelledby="post-report-title-<?= $reportId ?>">
                <?= $this->csrfField() ?>
                <?php foreach (($board_origin ?? []) as $name => $value): ?>
                    <input type="hidden" name="<?= $e($name) ?>" value="<?= (int) $value ?>">
                <?php endforeach; ?>
                <label class="field"><span>Report reason</span>
                    <select name="reason_code" class="input input-small" data-report-reason required>
                        <option value="">Choose a reason</option>
                        <?php foreach (\App\Service\ReportService::REASONS as $rc): ?>
                            <option value="<?= $e($rc) ?>"><?= $rc === 'nsfw' ? 'NSFW' : $e(label_text($rc)) ?></option>
                        <?php endforeach; ?>
                    </select>
                </label>
                <input type="text" name="reason" class="input" placeholder="Details (optional)" aria-label="Report details (optional)" maxlength="255">
                <label class="checkline"><input type="checkbox" name="notify_reporter" value="1"> Notify me of the outcome</label>
                <button class="btn btn-small" type="submit" aria-describedby="post-report-audience-<?= $reportId ?>">Submit report</button>
            </form>
        </details>
    </div>
<?php endif; ?>
<?php endif; ?>
