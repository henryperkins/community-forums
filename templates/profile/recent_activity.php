<?php /** @var \App\Core\View $this */ ?>
<section class="profile-activity" id="recent-activity" aria-labelledby="recent-activity-heading">
    <div class="profile-activity-heading">
        <h2 id="recent-activity-heading">Recent activity</h2>
        <nav class="plain-choices" aria-label="Show">
            <?php foreach (['all' => 'All', 'threads' => 'Topics', 'posts' => 'Replies'] as $key => $label): ?>
                <a<?= $filter === $key ? ' aria-current="page"' : '' ?> href="<?= $e($profile_url . ($key === 'all' ? '' : '?activity=' . $key) . '#recent-activity') ?>"><?= $label ?></a>
            <?php endforeach; ?>
        </nav>
    </div>
    <?php if ($rows !== []): ?>
        <ul class="profile-activity-rows">
            <?php foreach ($rows as $row): ?>
                <li class="profile-activity-row">
                    <span class="profile-activity-kind"><?= $row['kind'] === 'threads' ? 'Topic' : 'Reply' ?> in <?= $e($row['board_name']) ?></span>
                    <a class="profile-activity-title" href="<?= $e($row['url']) ?>"><?= $e($row['title']) ?></a>
                    <?= $this->partial('partials/event_time', ['at' => (string) $row['created_at']]) ?>
                </li>
            <?php endforeach; ?>
        </ul>
    <?php else: ?>
        <div class="profile-panel-empty">
            <h2><?= $filter === 'threads' ? 'No topics started yet.' : ($filter === 'posts' ? 'No replies yet.' : 'No public activity yet') ?></h2>
            <p><?= $filter === 'all' ? $e($first_name) . ' has taken a seat but not yet spoken.' : ($filter === 'threads' ? 'Public topics will be listed here.' : 'Public replies will be listed here.') ?></p>
        </div>
    <?php endif; ?>
</section>
