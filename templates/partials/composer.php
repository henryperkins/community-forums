<?php /** @var \App\Core\View $this */ ?>
<?php
$replyExpanded = !empty($reply_errors) || trim((string) ($reply_old['body'] ?? '')) !== '';
$replyThreadId = (int) $thread['id'];
$replyInstance = 'reply-thread-' . $replyThreadId;
$replyBodyMax = max(1, (int) ($post_body_max ?? 20000));
$replyHeadingId = 'reply-expand-heading-' . $replyThreadId;
$excerpts = [];
foreach (array_slice(array_filter($context_posts ?? [], static fn (array $post): bool => empty($post['is_deleted']) && empty($post['is_pending'])), -2) as $post) {
    $author = mask_author($post['author_display_name'] ?? null, $post['author_username'] ?? null, $post['author_role'] ?? 'user', !empty($post['is_anonymous']), $post['author_avatar_path'] ?? null);
    $html = (string) ($post['body_html'] ?? '');
    $excerpts[] = [
        'author' => $author,
        'text' => \App\Support\Str::discussionExcerpt($html),
    ];
}
$contextRow = function (array $row) use ($e, $show_avatars): void {
    $author = $row['author'];
    ?>
    <div class="writing-excerpt">
        <?php if ($show_avatars): ?><?= $this->partial('partials/monogram', ['name' => $author['mono_name'], 'username' => $author['mono_seed'], 'avatar_path' => $author['avatar_path']]) ?><?php endif; ?>
        <strong><?= $e($author['label']) ?></strong><p><?= $e($row['text']) ?></p>
    </div>
    <?php
};
?>
<div class="reply-composer-stage" data-reply-stage data-reply-thread-id="<?= $replyThreadId ?>">
    <details class="reply-expand-disclosure" data-reply-expand-disclosure>
        <summary class="reply-expand-bar">
            <span class="reply-stage-lead">
                <span class="reply-stage-inline-label"><?= $this->partial('partials/icon', ['name' => 'reply']) ?><span>Your reply</span><span class="reply-stage-topic"><?= $e((string) $thread['title']) ?></span></span>
                <span class="reply-expand-close-label"><?= $this->partial('partials/icon', ['name' => 'chevron-left']) ?><span>Back<span class="writing-back-destination"> to topic</span></span></span>
            </span>
            <span class="reply-expand-open-label" data-reply-expand-label><?= $this->partial('partials/icon', ['name' => 'panel-right']) ?><span>Expand</span></span>
        </summary>
        <div class="reply-expand-head">
            <h2 class="reply-expand-heading" id="<?= $e($replyHeadingId) ?>">Write a reply</h2>
            <p class="reply-expand-context"><?php if (!empty($thread['board_name'])): ?><span><?= $e((string) $thread['board_name']) ?></span> <?= $this->partial('partials/icon', ['name' => 'chevron-right']) ?> <?php endif; ?><span><?= $e((string) $thread['title']) ?></span></p>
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
        // The reading origin (from_board/board_page and the Discussions return) survives the reply.
        'hidden_fields' => ['page' => max(1, (int) ($page ?? 1))] + ($reading_origin ?? []),
        'identity' => [
            'display_name' => $current_user->displayName(),
            'username' => $current_user->username(),
            'avatar_path' => $current_user->avatarPath(),
            'show_avatar' => $show_avatars ?? true,
        ],
        'allow_anonymous' => !empty($thread['board_allow_anonymous']),
        'anonymous_checked' => !empty($reply_old['is_anonymous']),
        'thread_composer' => true,
        'wrapper_slot' => static function () use ($excerpts, $contextRow): void {
            if ($excerpts !== []) { ?><div class="writing-recent"><?php $contextRow($excerpts[array_key_last($excerpts)]); ?></div><?php }
        },
        'writing_context_slot' => function () use ($thread, $excerpts, $contextRow, $e): void {
            ?>
            <details class="writing-reference">
                <summary><span class="writing-reference-title">Topic context</span><span class="writing-reference-topic"><?= $e($thread['title']) ?></span><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></summary>
                <div class="writing-reference-body">
                    <?php foreach ($excerpts as $excerpt) { $contextRow($excerpt); } ?>
                    <button class="linkbtn" type="button" data-writing-return hidden><?= $this->partial('partials/icon', ['name' => 'reply']) ?> View full discussion</button>
                </div>
            </details>
            <?php
        },
    ]) ?>
</div>
