<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$this->section('title', 'Discussions');
$this->section('route', 'discussions');
$this->section('canonical', $listing['origin']);
?>
<?php if ($current_user !== null): $this->start('subheader_leading'); ?>
    <div class="discussion-heading"><h1 class="forum-page-title">Discussions</h1></div>
<?php $this->stop(); endif; ?>
<div class="read-main read-pad discussion-view">
    <header class="discussion-heading">
        <?php if ($current_user === null): ?><h1 class="forum-page-title">Discussions</h1><?php endif; ?>
        <?= $this->partial('partials/discussion_create', ['href' => $compose_href]) ?>
    </header>
    <?= $this->partial('partials/discussion_list', $listing) ?>
</div>
