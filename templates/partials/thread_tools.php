<?php /** @var \App\Core\View $this */ ?>
<?php
$showWatch = !empty($topic_tool_sections['watch']);
$showStanding = !empty($topic_tool_sections['standing']);
$showTags = !empty($topic_tool_sections['tags']);
$showMemory = !empty($topic_tool_sections['memory']);
$showManagement = !empty($topic_tool_sections['management']);
$hasTools = in_array(true, $topic_tool_sections, true);
$moveBoards = is_array($move_boards ?? null) ? $move_boards : [];
$moveError = (string) ($move_error ?? '');
$moveSelected = (int) ($move_selected ?? 0);
$errorSection = !empty($subscription_errors) ? 'watch' : '';
if ($moveError !== '' || !empty($poll_errors) || !empty($management_error) || !empty($assignment_error)) {
    $errorSection = 'management';
} elseif (!empty($status_error)) {
    $errorSection = 'standing';
}
$chevron = $this->partial('partials/icon', ['name' => 'chevron-right', 'class' => 'topic-tools-chevron']);
$statusLabel = $status_labels[$thread['status'] ?? 'open'] ?? label_text((string) ($thread['status'] ?? 'open'));
$canChangeStatus = !empty($can_write) && !empty(array_filter($can_change_statuses ?? []));
$showAssignment = !empty($can_self_assign) || !empty($can_staff_assign) || !empty($assignment);
$canClearAnswer = !empty($accepted_post_id) && !empty($can_mark_solved);
$showMove = !empty($can_move) && $moveBoards !== [];
$hiddenFromInbox = \App\Support\InboxSnooze::hidden($my_snooze ?? null, !empty($my_snooze_indefinitely));
$toolsId = 'topic-tools-' . (int) $thread['id'];
$returnToTools = $thread_page_url . '#' . $toolsId;
// A rejected tag save reopens the drawer on the tags section, with every
// submitted tag still checked; only one section starts open.
$tagsError = (string) ($tags_error ?? '');
if ($tagsError !== '') {
    $errorSection = 'tags';
}
?>
<?php if ($hasTools): ?>
<div class="topic-tools-scrim" data-topic-tools-scrim hidden></div>
<aside class="topic-tools" id="<?= $e($toolsId) ?>" data-topic-tools tabindex="-1" aria-labelledby="topic-tools-title-<?= (int) $thread['id'] ?>"<?= $errorSection ? ' data-topic-tools-error="' . $errorSection . '"' : '' ?>>
    <header class="topic-tools-head">
        <span class="topic-tools-mark" aria-hidden="true"><?= $this->partial('partials/icon', ['name' => 'settings']) ?></span>
        <h2 id="topic-tools-title-<?= (int) $thread['id'] ?>">Topic tools</h2>
        <a class="topic-tools-close" data-topic-tools-fallback-close href="#thread-title-<?= (int) $thread['id'] ?>" aria-label="Close Topic tools"><?= $this->partial('partials/icon', ['name' => 'x']) ?></a>
        <button type="button" class="topic-tools-close" data-topic-tools-close hidden aria-label="Close Topic tools"><?= $this->partial('partials/icon', ['name' => 'x']) ?></button>
    </header>
    <div class="topic-tools-body">
        <?= $this->partial('partials/flash', ['flash_at' => $toolsId]) ?>
        <?php if (!empty($topic_tool_sections['star'])): ?>
            <button class="btn btn-secondary topic-tools-star" type="submit" form="topic-star-<?= (int) $thread['id'] ?>" aria-pressed="<?= $is_starred ? 'true' : 'false' ?>"><?= $this->partial('partials/icon', ['name' => 'commend-star', 'class' => $is_starred ? '' : 'is-outline']) ?> <?= $is_starred ? 'Starred' : 'Star' ?></button>
        <?php endif; ?>
        <?php if ($showWatch): ?>
        <details data-topic-tools-section="watch"<?= $errorSection === '' || $errorSection === 'watch' ? ' open' : '' ?>>
            <summary><span><?= ($notifications_on ?? false) ? 'Your watch' : 'Inbox visibility' ?></span><?php if ($notifications_on ?? false): ?><span class="topic-tools-value"><?= $this->partial('partials/watch_mark', ['frequency' => (string) ($subscription['frequency'] ?? 'off'), 'class' => 'label-mark']) ?><?= $e(label_text((string) ($subscription['frequency'] ?? 'off'))) ?></span><?php endif; ?><?= $chevron ?></summary>
            <?php /* One click per choice, not a select and a Save
                     (ThreadView.dc.html:769-786). Three forms, each posting one
                     value, so the segmented control and the snooze pills work with
                     JavaScript off exactly as they do with it — the picker-plus-
                     commit shape charged two interactions and a page load for a
                     setting whose whole value is that it is quick to change. */ ?>
            <div class="topic-tools-section-body">
                <?php if (($notifications_on ?? false)): ?>
                    <?php
                    $frequency = (string) ($subscription['frequency'] ?? 'off');
                    $watchChannels = $subscription ?? ['in_app_enabled' => true, 'email_enabled' => false];
                    $watchErrors = $subscription_errors ?? [];
                    $firstWatchError = array_key_first($watchErrors);
                    ?>
                    <?php foreach ($watchErrors as $key => $error): ?>
                        <p id="watch-error-<?= $e($key) ?>" class="field-error" role="alert" tabindex="-1"<?= $key === $firstWatchError ? ' data-thread-feedback autofocus' : '' ?>><?= $e($error) ?></p>
                    <?php endforeach; ?>
                    <div class="watch-segmented" role="group" aria-label="Watch this topic">
                        <?php foreach ([
                            'instant' => 'Notify me about each reply',
                            'daily' => 'Include replies in my daily digest',
                            'off' => 'Turn off watch notifications for this topic',
                        ] as $value => $hint): ?>
                            <form class="inline" method="post" action="/t/<?= (int) $thread['id'] ?>/subscribe">
                                <?= $this->csrfField() ?>
                                <input type="hidden" name="intent" value="frequency">
                                <input type="hidden" name="return" value="<?= $e($returnToTools) ?>">
                                <?= $context_fields ?>
                                <input type="hidden" name="frequency" value="<?= $e($value) ?>">
                                <button type="submit" class="watch-choice<?= $frequency === $value ? ' is-on' : '' ?>" title="<?= $e($hint) ?>" aria-pressed="<?= $frequency === $value ? 'true' : 'false' ?>"<?= empty($can_write) && ($value !== 'off' || ($subscription['target_type'] ?? '') !== 'thread') ? ' disabled' : '' ?>><?= $e(label_text($value)) ?></button>
                            </form>
                        <?php endforeach; ?>
                    </div>
                    <p class="inbox-menu-note">In-app <?= !empty($watchChannels['in_app_enabled']) ? 'on' : 'off' ?> · Email <?= !empty($watchChannels['email_enabled']) ? 'on' : 'off' ?></p>
                    <?php if (!empty($can_write) || !empty($subscription_errors)): ?>
                        <details class="tool-confirm"<?= !empty($subscription_errors) ? ' open' : '' ?>>
                            <summary class="linkbtn">Edit delivery channels<?= $chevron ?></summary>
                            <form class="stacked" method="post" action="/t/<?= (int) $thread['id'] ?>/subscribe">
                                <?= $this->csrfField() ?>
                                <input type="hidden" name="return" value="<?= $e($returnToTools) ?>">
                                <?= $context_fields ?>
                                <?= $this->partial('partials/subscription_controls', ['subscription' => $watchChannels, 'subscription_old' => $subscription_old ?? [], 'watch_errors' => $watchErrors]) ?>
                                <button class="btn btn-small" type="submit">Save subscription</button>
                            </form>
                        </details>
                    <?php endif; ?>
                <?php endif; ?>
                <?php if (($workflow_on ?? false) && !empty($can_write)): ?>
                    <?php if (!empty($notifications_on)): ?><h3 class="topic-tools-eyebrow">Inbox visibility</h3><?php endif; ?>
                    <div class="snooze-row" role="group" aria-label="Inbox visibility">
                        <form class="inline" method="post" action="/t/<?= (int) $thread['id'] ?>/snooze">
                            <?= $this->csrfField() ?>
                            <input type="hidden" name="return" value="<?= $e($returnToTools) ?>">
                            <input type="hidden" name="until" value="tomorrow">
                            <button type="submit" class="snooze-choice"><?= $this->partial('partials/icon', ['name' => 'snooze', 'class' => 'label-mark']) ?><span>Snooze until tomorrow</span></button>
                        </form>
                        <?= $this->partial('partials/inbox_visibility', ['thread_id' => (int) $thread['id'], 'hidden' => $hiddenFromInbox, 'return_to' => $returnToTools, 'mark' => true]) ?>
                        <?php if ($hiddenFromInbox): ?><p class="inbox-menu-note"><?= !empty($my_snooze_indefinitely) ? 'Until you turn it back on' : 'Until ' . $e(human_date($my_snooze)) ?></p><?php endif; ?>
                    </div>
                <?php endif; ?>
            </div>
        </details>
        <?php endif; ?>
        <?php if ($showStanding && !$canChangeStatus && empty($status_history) && empty($status_error)): ?>
            <div class="topic-tools-status" data-topic-tools-section="standing"><span>Status</span><span class="topic-tools-value"><?= $this->partial('partials/topic_status_mark', ['status' => (string) ($thread['status'] ?? 'open'), 'class' => 'label-mark']) ?><?= $e($statusLabel) ?></span></div>
        <?php elseif ($showStanding): ?>
        <details data-topic-tools-section="standing"<?= $errorSection === 'standing' ? ' open' : '' ?>>
            <summary><span>Status</span><span class="topic-tools-value"><?= $this->partial('partials/topic_status_mark', ['status' => (string) ($thread['status'] ?? 'open'), 'class' => 'label-mark']) ?><?= $e($statusLabel) ?></span><?= $chevron ?></summary>
            <div class="topic-tools-section-body">
                <?php if (!empty($status_error)): ?>
                    <p id="topic-status-error" class="field-error" role="alert" tabindex="-1" data-thread-feedback autofocus><?= $e($status_error) ?></p>
                <?php endif; ?>
                <?php if ($canChangeStatus): ?>
                    <form method="post" action="/t/<?= (int) $thread['id'] ?>/status">
                        <?= $this->csrfField() ?>
                        <?= $context_fields ?>
                        <input type="hidden" name="return" value="<?= $e($thread_page_url) ?>">
                        <label for="thread-status">Status</label>
                        <select id="thread-status" class="input" name="status"<?= !empty($status_error) ? ' aria-invalid="true" aria-describedby="topic-status-error"' : '' ?>>
                            <?php foreach ($status_labels as $value => $label): ?>
                                <?php if (!empty($can_change_statuses[$value]) || $value === ($thread['status'] ?? 'open')): ?>
                                    <option value="<?= $e($value) ?>"<?= $value === ($thread['status'] ?? 'open') ? ' selected' : '' ?>><?= $e($label) ?></option>
                                <?php endif; ?>
                            <?php endforeach; ?>
                        </select>
                        <label for="thread-status-reason">Reason</label>
                        <input id="thread-status-reason" class="input" name="reason" maxlength="255" value="<?= $e($status_reason) ?>">
                        <button class="btn btn-small" type="submit">Update status</button>
                    </form>
                <?php endif; ?>
                <?= $this->partial('partials/thread_status_history', compact('status_history', 'status_labels')) ?>
            </div>
        </details>
        <?php endif; ?>
        <?php if ($showTags): ?>
        <details data-topic-tools-section="tags"<?= $tagsError !== '' ? ' open' : '' ?>>
            <summary><span>Tags</span><?php if ($thread_tags): ?><span><?= $e(implode(' · ', array_column($thread_tags, 'name'))) ?></span><?php endif; ?><?= $chevron ?></summary>
            <div class="topic-tools-section-body">
                <?php foreach (($thread_tags ?? []) as $tag): ?><a class="tag" href="/tags/<?= $e($tag['slug']) ?>"><?= $e($tag['name']) ?></a><?php endforeach; ?>
                <?php if (!empty($can_edit_tags)): ?>
                    <h3 class="topic-tools-eyebrow">Edit tags</h3>
                    <form method="post" action="/t/<?= (int) $thread['id'] ?>/tags">
                        <?= $this->csrfField() ?>
                        <?php /* Saving returns to this page, keeping where the reader came from. */ ?>
                        <input type="hidden" name="page" value="<?= (int) $page ?>">
                        <?php foreach (($reading_origin ?? []) as $originName => $originValue): ?>
                            <input type="hidden" name="<?= $e($originName) ?>" value="<?= $e((string) $originValue) ?>">
                        <?php endforeach; ?>
                        <p class="field-hint" id="thread-tags-hint-<?= (int) $thread['id'] ?>">Choose up to five tags.</p>
                        <?php if ($tagsError !== ''): ?><p class="field-error" id="err-thread-tags-<?= (int) $thread['id'] ?>" role="alert" data-thread-feedback tabindex="-1" autofocus><?= $e($tagsError) ?></p><?php endif; ?>
                        <?php $tagCorrectionHint = 'thread-tags-hint-' . (int) $thread['id'] . ($tagsError !== '' ? ' err-thread-tags-' . (int) $thread['id'] : ''); ?>
                        <?php // ComposerDraft::tagIds() gives strings; key the lookup by integer.
                        $selected = is_array($tags_old ?? null)
                            ? array_flip(array_map('intval', $tags_old))
                            : array_flip(array_map(static fn (array $tag): int => (int) $tag['id'], $thread_tags ?? [])); ?>
                        <?php foreach (($all_tags ?? []) as $tag): ?>
                            <?php $tagKind = \App\Support\TagTaxonomy::normalizeKind($tag['kind'] ?? null); ?>
                            <label class="checkline" data-tag-kind="<?= $e($tagKind) ?>" data-tag-tone="<?= $e(\App\Support\TagTaxonomy::normalizeTone($tag['tone'] ?? null)) ?>"><input type="checkbox" name="tag_ids[]" value="<?= (int) $tag['id'] ?>" aria-describedby="<?= $e($tagCorrectionHint) ?>"<?= $tagsError !== '' ? ' aria-invalid="true"' : '' ?><?= isset($selected[(int) $tag['id']]) ? ' checked' : '' ?>><?php if ($tagKind === 'primary'): ?><span class="primary-tag-dot" aria-hidden="true"></span><?php endif; ?><?= $e($tag['name']) ?></label>
                        <?php endforeach; ?>
                        <button class="btn btn-small" type="submit">Save tags</button>
                    </form>
                <?php endif; ?>
            </div>
        </details>
        <?php endif; ?>
        <?php if ($showMemory): ?>
        <details data-topic-tools-section="memory">
            <summary><span>Living Brief</span><?= $chevron ?></summary>
            <div class="topic-tools-section-body">
                <p class="muted">Curator tools for this brief sit at the foot of the brief itself.</p>
                <?php // With JS on this drawer is a modal (body scroll locked, scrim up), so the
                      // anchor must also dismiss it. The delegated closer branch in app.js does
                      // not preventDefault, so the fragment navigation still runs; with JS off
                      // the attribute is inert and this stays a plain working anchor. ?>
                <a class="linkbtn" href="#living-brief-curator-<?= (int) $thread['id'] ?>" data-topic-tools-close>Go to the brief's curator tools</a>
            </div>
        </details>
        <?php endif; ?>
        <?php if ($showManagement): ?>
        <details data-topic-tools-section="management"<?= $errorSection === 'management' ? ' open' : '' ?>>
            <summary><span>Topic management</span><?php if ($showAssignment): ?><span><?= !empty($assignment) ? '@' . $e($assignment['assigned_username']) : 'Unassigned' ?></span><?php endif; ?><?= $chevron ?></summary>
            <div class="topic-tools-section-body">
                <?php if (!empty($management_error)): ?>
                    <p class="field-error" role="alert" tabindex="-1" data-thread-feedback autofocus><?= $e($management_error) ?></p>
                <?php endif; ?>
                <?php if ($showAssignment || !empty($assignment_error) || !empty($can_pin) || !empty($can_lock)): ?>
                    <div class="topic-tools-group">
                        <?php if (!empty($assignment_error)): ?>
                            <p class="field-error" id="assignment-error" role="alert" tabindex="-1" data-thread-feedback autofocus><?= $e($assignment_error) ?></p>
                        <?php endif; ?>
                        <?php if ($showAssignment): ?>
                            <p class="topic-tools-eyebrow">Assigned to <?= !empty($assignment) ? '@' . $e($assignment['assigned_username']) : 'nobody' ?></p>
                        <?php endif; ?>
                        <?php if (empty($thread['board_is_archived']) && (!empty($can_self_assign) || !empty($can_staff_assign) || !empty($can_unassign))): ?>
                            <form method="post" action="/t/<?= (int) $thread['id'] ?>/assign">
                                <?= $this->csrfField() ?>
                                <?= $context_fields ?>
                                <input type="hidden" name="return" value="<?= $e($thread_page_url) ?>">
                                <?php if (!empty($can_staff_assign)): ?>
                                    <label for="study-thread-assignee">Assign to</label>
                                    <input id="study-thread-assignee" class="input" type="text" name="assignee" maxlength="32" placeholder="username" value="<?= $e($assignment_old) ?>"<?= !empty($assignment_error) ? ' aria-invalid="true" aria-describedby="assignment-error"' : '' ?>>
                                    <button class="btn btn-small" type="submit">Assign</button>
                                <?php elseif (!empty($can_self_assign)): ?>
                                    <input type="hidden" name="self" value="1">
                                    <button class="btn btn-small" type="submit">Assign to me</button>
                                <?php endif; ?>
                                <?php if (!empty($can_unassign)): ?><button class="linkbtn muted" type="submit" name="action" value="unassign">Unassign</button><?php endif; ?>
                            </form>
                        <?php endif; ?>
                        <?php if (!empty($assignment) && empty($can_unassign)): ?>
                            <p class="muted"><?= !empty($thread['board_is_archived']) ? 'This board is archived and is read-only.' : 'The assignee or board staff can unassign this topic.' ?></p>
                        <?php endif; ?>
                        <?php /* Two states, stated (ThreadView.dc.html:906-909). "Pin" / "Unpin"
                                 names the act and leaves the reader to infer the state from the
                                 verb's tense; the design's switch says what is true and lets the
                                 control carry the change. role="switch" because that is what a
                                 submit button standing in for a checkbox has to announce — the
                                 write is still one POST, so it works with JavaScript off. */ ?>
                        <?php if (!empty($can_pin) || !empty($can_lock)): ?>
                            <div class="topic-tools-switches">
                                <?php if (!empty($can_pin)): ?>
                                    <?php $isPinned = (int) $thread['is_pinned'] === 1; ?>
                                    <form class="inline" method="post" action="/mod/t/<?= (int) $thread['id'] ?>/pin">
                                        <?= $this->csrfField() ?>
                                        <?= $context_fields ?>
                                        <input type="hidden" name="pinned" value="<?= $isPinned ? '0' : '1' ?>">
                                        <input type="hidden" name="return" value="<?= $e($thread_page_url) ?>">
                                        <button type="submit" class="tool-switch<?= $isPinned ? ' is-on' : '' ?>" role="switch" aria-checked="<?= $isPinned ? 'true' : 'false' ?>"><span class="tool-switch-track" aria-hidden="true"><span class="tool-switch-knob"></span></span><span>Pinned above the board</span></button>
                                    </form>
                                <?php endif; ?>
                                <?php if (!empty($can_lock)): ?>
                                    <?php $isLocked = (int) $thread['is_locked'] === 1; ?>
                                    <form class="inline" method="post" action="/mod/t/<?= (int) $thread['id'] ?>/lock">
                                        <?= $this->csrfField() ?>
                                        <?= $context_fields ?>
                                        <input type="hidden" name="locked" value="<?= $isLocked ? '0' : '1' ?>">
                                        <input type="hidden" name="return" value="<?= $e($thread_page_url) ?>">
                                        <button type="submit" class="tool-switch<?= $isLocked ? ' is-on' : '' ?>" role="switch" aria-checked="<?= $isLocked ? 'true' : 'false' ?>"><span class="tool-switch-track" aria-hidden="true"><span class="tool-switch-knob"></span></span><span>Locked to replies</span></button>
                                    </form>
                                <?php endif; ?>
                            </div>
                        <?php endif; ?>
                    </div>
                <?php endif; ?>
                <?php if ($canClearAnswer || !empty($poll['can_close']) || !empty($can_create_poll) || !empty($poll_errors)): ?>
                    <div class="topic-tools-group">
                        <?php if ($canClearAnswer): ?>
                            <details class="tool-confirm" data-clear-answer>
                                <summary class="linkbtn">Clear accepted answer<?= $chevron ?></summary>
                                <p class="tool-confirm-note" id="unaccept-note-<?= (int) $thread['id'] ?>">The solved mark comes off this topic. You can mark another reply as the answer.</p>
                                <form method="post" action="/t/<?= (int) $thread['id'] ?>/unaccept" aria-describedby="unaccept-note-<?= (int) $thread['id'] ?>">
                                    <?= $this->csrfField() ?>
                                    <?= $context_fields ?>
                                    <input type="hidden" name="return" value="<?= $e($thread_page_url) ?>">
                                    <button class="btn btn-small" type="submit">Clear the accepted answer</button>
                                </form>
                            </details>
                        <?php endif; ?>
                        <?php if (!empty($poll['can_close'])): ?>
                            <details class="tool-confirm">
                                <summary class="linkbtn">Close poll<?= $chevron ?></summary>
                                <p class="tool-confirm-note" id="close-poll-note-<?= (int) $poll['id'] ?>">Voting ends and the tally is shown. The poll stays closed.</p>
                                <form method="post" action="/polls/<?= (int) $poll['id'] ?>/close" aria-describedby="close-poll-note-<?= (int) $poll['id'] ?>">
                                    <?= $this->csrfField() ?>
                                    <?= $context_fields ?>
                                    <input type="hidden" name="return" value="<?= $e($thread_page_url) ?>">
                                    <button class="btn btn-small" type="submit">Close the poll</button>
                                </form>
                            </details>
                        <?php endif; ?>
                        <?php if (!empty($can_create_poll) || !empty($poll_errors)): ?>
                            <?= $this->partial('partials/poll_builder', [
                                'thread_id' => (int) $thread['id'],
                                'thread_page_url' => $thread_page_url,
                                'context_fields' => $context_fields,
                                'poll_errors' => $poll_errors ?? [],
                                'poll_old' => $poll_old ?? [],
                            ]) ?>
                        <?php endif; ?>
                    </div>
                <?php endif; ?>
                <?php if ($showMove || $moveError !== '' || !empty($can_split_merge)): ?>
                    <div class="topic-tools-group">
                        <?php if ($moveError !== '' && !$showMove): ?>
                            <p class="field-error" role="alert" data-thread-feedback tabindex="-1" autofocus>No other boards are available. This topic has not moved.</p>
                            <a class="linkbtn" href="<?= $e($thread_page_url) ?>">Back to topic</a>
                        <?php elseif ($showMove): ?>
                            <form method="post" action="/mod/t/<?= (int) $thread['id'] ?>/move">
                                <?= $this->csrfField() ?>
                                <?= $context_fields ?>
                                <input type="hidden" name="return" value="<?= $e($thread_page_url) ?>">
                                <label for="thread-move-board-<?= (int) $thread['id'] ?>">Move to board</label>
                                <?php // The enclosing <details> is forced open on error above, so
                                      // autofocus lands on a select the member can actually see. ?>
                                <select id="thread-move-board-<?= (int) $thread['id'] ?>" class="input" name="board_id"<?= $moveError !== '' ? ' aria-invalid="true" aria-describedby="thread-move-error-' . (int) $thread['id'] . '" data-thread-feedback autofocus' : '' ?> required>
                                    <option value="">Choose a board…</option>
                                    <?php foreach ($moveBoards as $candidate): ?>
                                        <option value="<?= (int) $candidate['id'] ?>"<?= $moveSelected === (int) $candidate['id'] ? ' selected' : '' ?>><?= $e($candidate['label']) ?></option>
                                    <?php endforeach; ?>
                                </select>
                                <?php if ($moveError !== ''): ?><p class="field-error" id="thread-move-error-<?= (int) $thread['id'] ?>"><?= $e($moveError) ?></p><?php endif; ?>
                                <button class="btn btn-small" type="submit">Move topic</button>
                            </form>
                        <?php endif; ?>
                        <?php if (!empty($can_split_merge)): ?><button type="button" data-thread-restructure-open hidden>Split or merge…</button><?php endif; ?>
                    </div>
                <?php endif; ?>
            </div>
        </details>
        <?php endif; ?>
        <?php if (!empty($is_staff)): ?><p class="topic-tools-foot">Moderator actions are recorded in the moderation log.</p><?php endif; ?>
    </div>
</aside>
<?php endif; ?>
