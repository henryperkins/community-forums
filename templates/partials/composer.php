<?php /** @var \App\Core\View $this */ ?>
<?php
$replyExpanded = !empty($reply_errors) || trim((string) ($reply_old['body'] ?? '')) !== '';
$replyThreadId = (int) $thread['id'];
$replyInstance = 'reply-thread-' . $replyThreadId;
$replyBodyMax = max(1, (int) ($post_body_max ?? 20000));
$replyHeadingId = 'reply-expand-heading-' . $replyThreadId;
?>
<div class="reply-composer-stage" data-reply-stage data-reply-thread-id="<?= $replyThreadId ?>">
    <details class="reply-expand-disclosure" data-reply-expand-disclosure>
        <summary class="reply-expand-bar">
            <span class="reply-stage-lead">
                <span class="reply-stage-inline-label"><?= $this->partial('partials/icon', ['name' => 'quote']) ?><span>Your reply</span><span class="reply-stage-topic muted"><?= $e((string) $thread['title']) ?></span></span>
                <span class="reply-expand-close-label"><?= $this->partial('partials/icon', ['name' => 'chevron-left']) ?><span>Back to topic</span></span>
            </span>
            <span class="reply-expand-open-label" data-reply-expand-label><?= $this->partial('partials/icon', ['name' => 'panel-right']) ?><span>Expand</span></span>
        </summary>
        <div class="reply-expand-head">
            <h2 class="reply-expand-heading" id="<?= $e($replyHeadingId) ?>">Write a reply</h2>
            <p class="reply-expand-context"><span class="reply-expand-topic"><?= $e((string) $thread['title']) ?></span><?php if (!empty($thread['board_name'])): ?> <span aria-hidden="true">·</span> <span>#<?= $e((string) $thread['board_name']) ?></span><?php endif; ?></p>
        </div>
    </details>
    <?= $this->partial('partials/composer_shell', [
        'action' => '/t/' . $replyThreadId . '/reply',
        'context' => 'reply',
        'target_id' => $replyThreadId,
        'instance_id' => $replyInstance,
        'placeholder' => 'Reply to this topic…',
        'body_label' => 'Reply to “' . (string) $thread['title'] . '”',
        'maxlength' => $replyBodyMax,
        'body_value' => (string) ($reply_old['body'] ?? ''),
        'draft_source' => $reply_old['draft_source'] ?? '',
        'submit_label' => 'Reply',
        'form_id' => 'reply',
        'form_class' => 'reply-composer thread-composer-card',
        'expanded' => $replyExpanded,
        'body_error' => (string) ($reply_errors['body'] ?? ''),
        'hidden_fields' => ['page' => max(1, (int) ($page ?? 1))] + ($board_origin ?? []),
        'identity' => [
            'display_name' => $current_user->displayName(),
            'username' => $current_user->username(),
            'avatar_path' => $current_user->avatarPath(),
            'show_avatar' => $show_avatars ?? true,
        ],
        'allow_anonymous' => !empty($thread['board_allow_anonymous']),
        'anonymous_checked' => !empty($reply_old['is_anonymous']),
        'thread_composer' => true,
    ]) ?>
</div>
