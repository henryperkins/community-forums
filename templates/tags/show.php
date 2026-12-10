<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$this->section('title', 'Tag: ' . $tag['name']);
$this->section('canonical', '/tags/' . $tag['slug']);
$this->section('route', 'tag');
$isPrimaryTag = \App\Support\TagTaxonomy::normalizeKind($tag['kind'] ?? null) === 'primary';
$showDescription = !empty($tag['description']);
$showFollowHelp = $current_user !== null && $expanded_feeds
    && (!$isPrimaryTag || !empty($features['engagement']) || !empty($features['community']));
// With neither paragraph, a member's header holds only the create button, which
// phones hide; the marker lets them hide the empty bordered header too.
$createOnlyHeader = $current_user !== null && !$showDescription && !$showFollowHelp;
?>
<?php if ($current_user !== null): $this->start('subheader_leading'); ?>
    <div class="page-toolbar tag-toolbar">
        <div class="page-toolbar-title-stack">
            <nav class="breadcrumb" aria-label="Breadcrumb"><a href="/tags">Tags</a></nav>
            <?= $this->partial('partials/subject_heading', ['tag' => $tag, 'primary' => $isPrimaryTag]) ?>
        </div>
        <?php if (!empty($expanded_feeds)): ?>
        <div class="page-toolbar-controls">
            <form class="inline header-follow" method="post" action="/tags/<?= $e($tag['slug']) ?>/follow">
                <?= $this->csrfField() ?>
                <button class="linkbtn" type="submit"><?= !empty($following) ? 'Unfollow tag' : 'Follow tag' ?></button>
            </form>
        </div>
        <?php endif; ?>
    </div>
<?php $this->stop(); endif; ?>
<div class="read-main read-pad tag-view discussion-view">
    <header class="board-header"<?= $createOnlyHeader ? ' data-create-only' : '' ?>>
        <?php if ($current_user === null): ?>
            <p class="breadcrumb"><a href="/tags">Tags</a></p>
            <div class="discussion-heading">
                <?= $this->partial('partials/subject_heading', ['tag' => $tag, 'primary' => $isPrimaryTag]) ?>
                <?= $this->partial('partials/discussion_create', ['href' => $compose_href]) ?>
            </div>
        <?php else: ?>
            <?= $this->partial('partials/discussion_create', ['href' => $compose_href]) ?>
        <?php endif; ?>
        <?php if ($showDescription): ?><p class="muted"><?= $e($tag['description']) ?></p><?php endif; ?>
        <?php if ($showFollowHelp): ?>
            <p class="muted" data-tag-follow-help>
                <?php if (!$isPrimaryTag): ?>Following this tag adds it to Followed tags in your navigation.<?php endif; ?>
                <?php if (!empty($features['engagement'])): ?>See its topics in <a href="/inbox?scope=for_you">For You</a>.<?php endif; ?>
                <?php if (!empty($features['community'])): ?>See its activity in <a href="/feed">Following</a>.<?php endif; ?>
            </p>
        <?php endif; ?>
    </header>

    <?= $this->partial('partials/discussion_list', $listing) ?>
</div>
