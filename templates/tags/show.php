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
$back = '<a class="phone-back" href="/tags">' . $this->partial('partials/icon', ['name' => 'chevron-left']) . '<span class="sr-only">Back to Tags</span></a>';
?>
<?php if ($current_user !== null): $this->start('subheader_leading'); ?>
    <div class="page-toolbar tag-toolbar">
        <?= $back ?>
        <div class="page-toolbar-title-stack">
            <nav class="breadcrumb wide-only" aria-label="Breadcrumb"><a href="/tags">Tags</a></nav>
            <?= $this->partial('partials/subject_heading', ['tag' => $tag, 'primary' => $isPrimaryTag]) ?>
        </div>
        <?php if (!empty($expanded_feeds)): ?>
        <div class="page-toolbar-controls">
            <form class="inline header-follow" method="post" action="/tags/<?= $e($tag['slug']) ?>/follow">
                <?= $this->csrfField() ?>
                <?php /* On a computer the button says what it does. A phone's says how things stand, and reads out what a tap does. */ ?>
                <button class="linkbtn" type="submit"><?php if (!empty($following)): ?><span class="wide-label">Unfollow tag</span><span class="phone-label"><?= $this->partial('partials/icon', ['name' => 'check']) ?>Following<span class="sr-only">. Unfollow tag</span></span><?php else: ?>Follow<span class="wide-word"> tag</span><?php endif; ?></button>
            </form>
        </div>
        <?php endif; ?>
    </div>
<?php $this->stop(); endif; ?>
<div class="read-main read-pad tag-view discussion-view">
    <header class="board-header"<?= $createOnlyHeader ? ' data-create-only' : '' ?>>
        <?php if ($current_user === null): ?>
            <p class="breadcrumb wide-only"><a href="/tags">Tags</a></p>
            <div class="discussion-heading">
                <?= $back ?>
                <?= $this->partial('partials/subject_heading', ['tag' => $tag, 'primary' => $isPrimaryTag]) ?>
                <?= $this->partial('partials/discussion_create', ['href' => $compose_href]) ?>
            </div>
        <?php else: ?>
            <?= $this->partial('partials/discussion_create', ['href' => $compose_href]) ?>
        <?php endif; ?>
        <?php if ($showDescription): ?><p class="muted tag-description"><?= $e($tag['description']) ?></p><?php endif; ?>
        <?php if ($showFollowHelp): ?><?= $this->partial('partials/tag_follow_help', ['primary' => $isPrimaryTag, 'place' => 'wide-only']) ?><?php endif; ?>
    </header>

    <?= $this->partial('partials/discussion_list', $listing) ?>
    <?php if ($showFollowHelp): ?><?= $this->partial('partials/tag_follow_help', ['primary' => $isPrimaryTag, 'place' => 'phone-only']) ?><?php endif; ?>
</div>
