<?php /** @var \App\Core\View $this */ ?>
<?php $this->layout('layout'); $this->section('title', 'Tags'); ?>
<div class="read-main read-pad tag-view">
    <?= $this->partial('partials/tag_catalogue', ['tags' => $tags, 'q' => $tag_query, 'embedded' => false]) ?>
</div>
