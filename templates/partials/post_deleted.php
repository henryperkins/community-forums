<?php /** @var \App\Core\View $this */ ?>
<?php
// Restorable stub for a soft-deleted reply (ADMIN §3.3): rendered only from the
// staff with-deleted list variant. The byline stays masked for anonymous posts —
// deletion never unmasks; reveal remains its own audited action.
$isAnon = (int) ($p['is_anonymous'] ?? 0) === 1;
$a = mask_author($p['author_display_name'] ?? null, $p['author_username'] ?? null, $p['author_role'] ?? 'user', $isAnon);
$deletedBy = (int) ($p['deleted_by'] ?? 0);
// The author-delete route records the author as the actor, including for staff.
$removedByModerator = $deletedBy > 0 && $deletedBy !== (int) $p['user_id'];
$deletionLabel = match (true) {
    $removedByModerator => 'Removed by a moderator',
    $deletedBy > 0 => 'Deleted by the author',
    default => 'Deleted reply',
};
$postFeedback = 'post-feedback-' . (int) $p['id'];
?>
<article class="post post-deleted" id="p<?= (int) $p['id'] ?>">
    <div class="post-main">
        <div class="post-head">
            <span class="post-author"><?= $e($a['label']) ?></span>
            <span class="badge"><?= $e($deletionLabel) ?></span>
            <?php if (!empty($p['deleted_at'])): ?>
                <span class="post-time"><?= $e(human_datetime((string) $p['deleted_at'])) ?></span>
            <?php endif; ?>
        </div>
        <?= $this->partial('partials/flash', ['flash_at' => $postFeedback, 'flash_id' => $postFeedback]) ?>
        <details class="post-native-disclosure post-deleted-disclosure">
            <summary class="linkbtn"><?= $removedByModerator ? 'Show removed content' : 'Show deleted content' ?></summary>
            <div class="post-body formatted-content post-deleted-body"><?= $p['body_html'] ?></div>
        </details>
        <?php if (!empty($can_restore_posts)): ?>
            <form method="post" action="/mod/p/<?= (int) $p['id'] ?>/restore" class="post-deleted-restore">
                <?= $this->csrfField() ?>
                <button class="btn btn-small" type="submit" aria-label="Restore reply #p<?= (int) $p['id'] ?>">Restore</button>
            </form>
        <?php else: ?>
            <p class="muted"><?= $e($reply_restore_notice) ?></p>
        <?php endif; ?>
    </div>
</article>
