<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$this->section('title', 'Discussions');
$this->section('route', 'discussions');
$this->section('canonical', '/discussions');
?>
<div class="read-main read-pad discussion-view">
    <?php if ($current_user !== null) { $this->start('subheader_leading'); } ?>
    <header class="discussion-heading">
        <h1 class="forum-page-title">Discussions</h1>
        <?= $this->partial('partials/discussion_create', ['href' => $compose_href]) ?>
    </header>
    <?php if ($current_user !== null) { $this->stop(); } ?>
    <?= $this->partial('partials/discussion_list', $listing) ?>
</div>
