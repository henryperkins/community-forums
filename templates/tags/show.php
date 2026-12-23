<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$this->section('title', 'Tag: ' . $tag['name']);
$this->section('canonical', '/tags/' . $tag['slug']);
$this->section('route', 'tag');
$isPrimaryTag = \App\Support\TagTaxonomy::normalizeKind($tag['kind'] ?? null) === 'primary';
$showFollowHelp = $current_user !== null && $expanded_feeds
    && (!$isPrimaryTag || !empty($features['engagement']) || !empty($features['community']));
?>
<?php $this->start('subheader_leading'); ?>
    <div class="page-toolbar tag-toolbar">
        <a class="phone-back" href="/tags"><?= $this->partial('partials/icon', ['name' => 'chevron-left']) ?><span class="sr-only">Back to Tags</span></a>
        <h1 class="subject-title forum-page-title"><?php if ($isPrimaryTag): ?><span aria-hidden="true" class="primary-tag-dot" data-tag-kind="primary" data-tag-tone="<?= $e(\App\Support\TagTaxonomy::normalizeTone($tag['tone'] ?? null)) ?>"></span><?php endif; ?><?= $e($tag['name']) ?></h1>
        <?php if ($current_user !== null && !empty($expanded_feeds)): ?>
            <form class="header-follow" method="post" action="/tags/<?= $e($tag['slug']) ?>/follow">
                <?= $this->csrfField() ?>
                <?php /* The button says how things stand, and reads out what a press does. */ ?>
                <button class="linkbtn<?= !empty($following) ? ' is-on' : '' ?>" type="submit"><?php if (!empty($following)): ?><?= $this->partial('partials/icon', ['name' => 'check']) ?>Following<span class="sr-only">. Unfollow tag</span><?php else: ?><?= $this->partial('partials/icon', ['name' => 'plus', 'class' => 'wide-only']) ?>Follow<span class="sr-only"> tag</span><?php endif; ?></button>
            </form>
        <?php endif; ?>
    </div>
<?php $this->stop(); ?>
<div class="read-main read-pad tag-view discussion-view">
    <?php if (!empty($tag['description'])): ?><p class="muted tag-description"><?= $e($tag['description']) ?></p><?php endif; ?>
    <?= $this->partial('partials/discussion_controls', $listing + ['compose_href' => $compose_href]) ?>
    <?= $this->partial('partials/discussion_list', $listing) ?>
    <?php if ($showFollowHelp): ?>
        <?php /* What following a tag does, and where its topics and activity turn up, is said once, after them. */ ?>
        <p class="muted" data-tag-follow-help>
            <?php if (!$isPrimaryTag): ?>Following this tag adds it to Followed tags in your navigation.<?php endif; ?>
            <?php if (!empty($features['engagement'])): ?>See its topics in <a href="/inbox?scope=for_you">For You</a>.<?php endif; ?>
            <?php if (!empty($features['community'])): ?>See its activity in <a href="/feed">Following</a>.<?php endif; ?>
        </p>
    <?php endif; ?>
</div>
