<?php /** @var \App\Core\View $this */ ?>
<?php $this->layout('layout'); $this->section('title', 'Tags'); ?>
<div class="read-main read-pad tag-view">
    <?php /* A member's page has its name in the line above, so a phone skips the empty header. */ ?>
    <header class="board-header<?= $current_user === null ? '' : ' wide-only' ?>">
        <?= $this->partial('partials/page_heading', ['heading' => 'Tags']) ?>
    </header>

    <?= $this->partial('partials/tag_catalogue', ['tags' => $tags, 'q' => $tag_query, 'embedded' => false]) ?>
</div>
