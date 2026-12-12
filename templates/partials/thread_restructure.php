<?php /** @var \App\Core\View $this */ ?>
<?php if (!empty($can_write) && !empty($can_split_merge)): ?>
<?php
$threadId = (int) $thread['id'];
$protectedId = (int) ($thread['accepted_answer_post_id'] ?? 0);
$movablePosts = array_filter($posts ?? [], static fn (array $post): bool =>
    empty($post['is_op']) && empty($post['is_deleted']) && empty($post['is_pending']) && (int) $post['id'] !== $protectedId
);
$error = (string) ($restructure_error ?? '');
$splitError = $error !== '' && $restructure_context === 'split';
$mergeError = $error !== '' && $restructure_context === 'merge';
$oldPostIds = array_map('intval', $restructure_old['post_ids'] ?? []);
$review = $merge_review ?? null;
?>
<div class="thread-restructure-scrim" data-thread-restructure-scrim hidden></div>
<details class="thread-restructure" data-thread-restructure<?= $error !== '' || $review ? ' open' : '' ?>>
    <summary>Split or merge topic</summary>
    <section class="thread-restructure-dialog" aria-labelledby="thread-restructure-title-<?= $threadId ?>">
        <header>
            <h2 id="thread-restructure-title-<?= $threadId ?>"<?= $review ? ' tabindex="-1" data-thread-feedback autofocus' : '' ?>><?= $review ? 'Review merge' : 'Split or merge this topic' ?></h2>
            <button type="button" data-thread-restructure-close hidden aria-label="Close split or merge"><?= $this->partial('partials/icon', ['name' => 'x']) ?></button>
        </header>
        <?php if ($review): ?>
            <form method="post" action="/mod/t/<?= $threadId ?>/merge" class="merge-review">
                <?= $this->csrfField() ?>
                <?= $context_fields ?>
                <input type="hidden" name="intent" value="confirm">
                <input type="hidden" name="target_thread_id" value="<?= (int) $review['target_id'] ?>">
                <input type="hidden" name="merge_token" value="<?= $e($review['token']) ?>">
                <p><strong><?= $review['post_count'] ?> <?= $review['post_count'] === 1 ? 'post' : 'posts' ?></strong> will move from “<?= $e($review['source_title']) ?>” to the following topic.</p>
                <h3><?= $e($review['target_title']) ?> <span class="muted">#<?= (int) $review['target_id'] ?></span></h3>
                <p>#<?= $e($review['target_board_name']) ?> · <?= $e(ucfirst($review['target_visibility'])) ?></p>
                <?php if ($review['source_board_id'] !== $review['target_board_id']): ?>
                    <p class="merge-audience">The posts will move from #<?= $e($review['source_board_name']) ?> (<?= $e($review['source_visibility']) ?>) to a different board.
                        <?= $e(match ($review['target_visibility']) {
                            'private' => 'Access will follow the destination board’s membership. Some readers may gain or lose access.',
                            'hidden' => 'Anyone with the link can read the posts, even though the board is unlisted.',
                            default => 'Anyone can find and read the posts on the public board.',
                        }) ?>
                    </p>
                <?php endif; ?>
                <p id="merge-warning">All posts will move to the selected topic. The old link will redirect there. This merge has no automatic undo.</p>
                <div class="merge-actions">
                    <a class="btn btn-secondary btn-small" href="<?= $e($thread_page_url) ?>">Cancel</a>
                    <button class="btn btn-small" type="submit" aria-describedby="merge-warning">Merge topics</button>
                </div>
            </form>
        <?php else: ?>
            <?php if ($protectedId): ?>
                <p class="restructure-protected">The accepted answer stays with this topic. Clear it before splitting that reply or merging this topic.
                    <?php if (!empty($can_mark_solved)): ?>
                        <a href="<?= $e($thread_page_url) ?>#topic-tools-<?= $threadId ?>" data-thread-answer-tools>Clear accepted answer in Topic management</a>
                    <?php else: ?>
                        Ask the topic author or a moderator who can clear it.
                    <?php endif; ?>
                </p>
            <?php endif; ?>
            <form method="post" action="/mod/t/<?= $threadId ?>/split">
                <?= $this->csrfField() ?>
                <?= $context_fields ?>
                <h3>Split replies out</h3>
                <?php if ($splitError): ?>
                    <p class="field-error" id="split-error" role="alert" tabindex="-1" data-thread-feedback autofocus><?= $e($error) ?></p>
                <?php endif; ?>
                <?php if (!$movablePosts): ?>
                    <p class="muted">There are no eligible replies on this page. Only published replies without the accepted answer mark can be split.</p>
                <?php endif; ?>
                <?php foreach ($movablePosts as $post): ?>
                    <?php $author = mask_author($post['author_display_name'] ?? null, $post['author_username'] ?? null, $post['author_role'] ?? 'user', (int) ($post['is_anonymous'] ?? 0) === 1); ?>
                    <label class="sm-post">
                        <input type="checkbox" name="post_ids[]" value="<?= (int) $post['id'] ?>"<?= in_array((int) $post['id'], $oldPostIds, true) ? ' checked' : '' ?><?= $splitError && $restructure_field === 'post_ids' ? ' aria-describedby="split-error"' : '' ?>>
                        <span><strong><?= $e($author['label']) ?> · #<?= (int) $post['id'] ?></strong><span><?= $e(mb_strimwidth(strip_tags((string) ($post['body_html'] ?? '')), 0, 120, '…')) ?></span></span>
                    </label>
                <?php endforeach; ?>
                <label>New topic title<input class="input" name="title" maxlength="160" value="<?= $e((string) ($restructure_old['title'] ?? '')) ?>"<?= $splitError && $restructure_field === 'title' ? ' aria-invalid="true" aria-describedby="split-error"' : '' ?><?= !$movablePosts ? ' disabled' : ' required' ?>></label>
                <button class="btn btn-small" type="submit"<?= !$movablePosts ? ' disabled' : '' ?>>Split replies out</button>
            </form>
            <?php if (!$protectedId || $mergeError): ?>
            <form method="post" action="/mod/t/<?= $threadId ?>/merge">
                <?= $this->csrfField() ?>
                <?= $context_fields ?>
                <input type="hidden" name="intent" value="review">
                <h3>Merge into another topic</h3>
                <?php if ($mergeError): ?>
                    <p class="field-error" id="merge-error" role="alert" tabindex="-1" data-thread-feedback autofocus><?= $e($error) ?></p>
                <?php endif; ?>
                <label>Target topic ID<input class="input" type="number" name="target_thread_id" min="1" value="<?= $e((string) ($restructure_old['target_thread_id'] ?? '')) ?>"<?= $mergeError ? ' aria-invalid="true" aria-describedby="merge-error"' : '' ?><?= $protectedId ? ' disabled' : ' required' ?>></label>
                <button class="btn btn-small" type="submit"<?= $protectedId ? ' disabled' : '' ?>>Review merge</button>
            </form>
            <?php endif; ?>
        <?php endif; ?>
    </section>
</details>
<?php endif; ?>
