<?php /** @var \App\Core\View $this */ ?>
<?php $this->layout('layout'); $this->section('title', 'Top contributors'); ?>
<?php
$windowLabels = ['week' => 'Week', 'month' => 'Month', 'all' => 'All time'];
$window = isset($windowLabels[$window ?? '']) ? $window : 'all';
$this->start('leaderboard_window_links');
foreach ($windowLabels as $value => $label): ?>
            <a href="/leaderboard?window=<?= $value ?>"<?= $window === $value ? ' aria-current="page"' : '' ?>><?= $label ?></a>
<?php endforeach;
$this->stop();
?>
<?php $this->start('subheader_leading'); ?>
    <div class="page-toolbar leaderboard-toolbar">
        <h1 class="forum-page-title">Top contributors</h1>
        <?php if (!empty($ledger_on) && $current_user === null): ?>
            <?php // A visitor sees at once that there is more than one list. ?>
            <nav class="plain-choices" aria-label="Leaderboard windows"><?= $this->block('leaderboard_window_links') ?></nav>
        <?php elseif (!empty($ledger_on)): ?>
            <details class="inbox-menu plain-menu leaderboard-window-menu" name="inbox-controls" data-inbox-menu data-inbox-menu-align="end">
                <summary aria-label="Leaderboard window: <?= $e($windowLabels[$window]) ?>"><?= $e($windowLabels[$window]) ?><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></summary>
                <nav class="inbox-menu-panel" aria-label="Leaderboard windows"><?= $this->block('leaderboard_window_links') ?></nav>
            </details>
        <?php endif; ?>
    </div>
<?php $this->stop(); ?>
<div class="leaderboard">
    <?php if (empty($ranked)): ?>
        <p class="muted empty">No ranked contributors yet.</p>
    <?php else: ?>
        <ol class="leaderboard-list">
            <?php foreach ($ranked as $r): ?>
                <li class="leaderboard-row">
                    <span class="lb-rank"><?= (int) $r['rank'] ?></span>
                    <?= $this->partial('partials/monogram', ['name' => $r['display_name'], 'username' => $r['username'], 'avatar_path' => $r['avatar_path'] ?? null]) ?>
                    <span class="lb-id">
                        <a class="lb-name" href="/u/<?= $e($r['username']) ?>"><?= $e($r['display_name']) ?></a>
                        <?php // A phone has the handle and the rank on the profile itself (ADR 0077). ?>
                        <span class="lb-handle wide-only">@<?= $e($r['username']) ?><?php if (($r['title'] ?? '') !== ''): ?> · <?= $e($r['title']) ?><?php endif; ?></span>
                    </span>
                    <span class="lb-rep"><?= $this->partial('partials/icon', ['name' => 'commend-star', 'class' => 'star-marker']) ?><?= number_format((int) $r['reputation']) ?></span>
                </li>
            <?php endforeach; ?>
        </ol>
    <?php endif; ?>
    <p class="lb-note">Members are ranked by the appreciation they receive. It is recognition only: it unlocks nothing, and you can keep yourself off this list at any time.</p>
</div>
