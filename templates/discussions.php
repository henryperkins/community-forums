<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$this->section('title', 'Discussions');
$this->section('route', 'discussions');
// The Unread lens belongs to one viewer, so the canonical URL leaves it out.
$this->section('canonical', $listing['canonical']);
// A phone's lit section already says Discussions, so its heading is only read out there.
$this->section('subheader_phone', 'read');
?>
<?php if ($current_user !== null): $this->start('subheader_leading'); ?>
    <div class="discussion-heading"><h1 class="forum-page-title">Discussions</h1></div>
<?php $this->stop(); endif; ?>
<div class="read-main read-pad discussion-view">
    <?php /* A member's heading lives in the context row, so this header holds only the create button, and phones hide both (data-create-only). */ ?>
    <header class="discussion-heading"<?= $current_user !== null ? ' data-create-only' : '' ?>>
        <?php if ($current_user === null): ?><h1 class="forum-page-title">Discussions</h1><?php endif; ?>
        <?= $this->partial('partials/discussion_create', ['href' => $compose_href]) ?>
    </header>
    <?= $this->partial('partials/discussion_list', $listing) ?>
</div>
