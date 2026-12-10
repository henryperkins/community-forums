<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$this->section('title', 'Discussions');
$this->section('route', 'discussions');
// The Unread lens belongs to one viewer, so the canonical URL leaves it out.
$this->section('canonical', $listing['canonical']);
$subjects = [];
if ($listing['page'] === 1 && $listing['sort'] === 'active' && $listing['active_tags'] === [] && empty($listing['only_unread'])
    && is_callable($primary_tags ?? null)) {
    $subjects = array_slice($primary_tags(), 0, 3);
}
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
    <?php if ($subjects !== []): ?>
    <nav class="subject-shortcuts" aria-labelledby="discussion-subjects">
        <div>
            <h2 id="discussion-subjects">Browse by subject</h2>
            <a href="/tags">All tags</a>
        </div>
        <ul>
            <?php foreach ($subjects as $subject): ?>
            <li><a href="/tags/<?= $e(rawurlencode((string) $subject['slug'])) ?>" data-tag-kind="primary" data-tag-tone="<?= $e(\App\Support\TagTaxonomy::normalizeTone($subject['tone'] ?? null)) ?>">
                <span class="primary-tag-dot" aria-hidden="true"></span><span><?= $e($subject['name']) ?></span>
            </a></li>
            <?php endforeach; ?>
        </ul>
    </nav>
    <?php endif; ?>
    <?= $this->partial('partials/discussion_list', $listing) ?>
</div>
