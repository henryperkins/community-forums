<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * GET /posts/{id}/react: the reaction control without JavaScript (thread-view
 * audit U17). A topic page prints its reaction palette once, in a template
 * that only script can copy, so without script a post's picker links here.
 * Choosing a reaction posts to the same toggle and returns to the post.
 */
$this->layout('layout');
$this->section('title', $heading);
?>
<?= $this->partial('partials/page_heading', ['heading' => $heading]) ?>
<div class="reaction-page">
    <?php if ($excerpt !== ''): ?>
        <blockquote class="reaction-page-excerpt"><?= $e($excerpt) ?></blockquote>
    <?php endif; ?>
    <form method="post" action="/posts/<?= (int) $post['id'] ?>/react">
        <?= $this->csrfField() ?>
        <div class="reaction-page-options" role="group" aria-label="Reactions">
            <?php foreach ($allowed as $emoji): ?>
                <?= $this->partial('partials/reaction_option', [
                    'emoji' => $emoji,
                    'mine' => $mine,
                    'reaction_images' => $reaction_images,
                ]) ?>
            <?php endforeach; ?>
        </div>
    </form>
    <p class="muted reaction-page-note">Choosing a reaction you have added removes it.</p>
    <?= $this->partial('partials/back_link', ['href' => $back_url, 'label' => 'Back to the post', 'class' => 'reaction-page-back']) ?>
</div>
