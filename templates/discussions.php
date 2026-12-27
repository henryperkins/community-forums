<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$this->section('title', 'Discussions');
$this->section('route', 'discussions');
// The Unread lens belongs to one viewer, so the canonical URL leaves it out.
$this->section('canonical', $listing['canonical']);
?>
<?php /* One line holds the name and the tools (ADR 0078). A phone only reads the name out: its lit section already says it. */ ?>
<?php $this->section('subheader_phone', 'tools'); ?>
<?php $this->start('subheader_leading'); ?>
<div class="page-toolbar">
    <h1 class="forum-page-title">Discussions</h1>
    <?= $this->partial('partials/discussion_controls', $listing + ['compose_href' => $compose_href]) ?>
</div>
<?php $this->stop(); ?>
<div class="read-main read-pad discussion-view">
    <?= $this->partial('partials/discussion_list', $listing) ?>
</div>
