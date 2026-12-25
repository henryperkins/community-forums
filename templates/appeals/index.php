<?php /** @var \App\Core\View $this */ ?>
<?php $this->layout('layout'); $this->section('title', 'Appeals'); ?>
<div class="settings-screen">
    <?= $this->partial('partials/page_heading', ['heading' => 'Appeals']) ?>
    <div class="settings">
        <?= $this->partial('partials/settings_nav', ['active' => 'appeals']) ?>
        <div class="settings-pane">

    <?php if (!empty($errors)): ?>
        <div class="callout callout-danger" role="alert" tabindex="-1" autofocus>
            <?php foreach ($errors as $message): ?>
                <p><?= $e($message) ?></p>
            <?php endforeach; ?>
        </div>
    <?php endif; ?>

    <?php
    $eligiblePosts = $eligible['posts'] ?? [];
    $eligibleLogs = $eligible['moderation_logs'] ?? [];
    $oldReasonRendered = false;
    ?>
    <?php if (!empty($eligiblePosts) || !empty($eligibleLogs)): ?>
        <section class="card">
            <h2>Appealable actions</h2>
            <p class="member-note">Explain what should be reviewed. The moderation record keeps the original action and your reason together.</p>
            <ul class="report-list">
                <?php foreach ($eligiblePosts as $post): ?>
                    <?php $oldReason = (($old['target_type'] ?? '') === 'post' && (int) ($old['target_id'] ?? 0) === (int) $post['id']) ? (string) ($old['reason'] ?? '') : ''; ?>
                    <?php $oldReasonRendered = $oldReasonRendered || $oldReason !== ''; ?>
                    <li class="report-row is-open">
                        <div class="report-head">
                            <span class="badge"><?= $e(moderation_action_label('delete_post')) ?></span>
                            <span class="muted">
                                <a href="/t/<?= (int) $post['thread_id'] ?>-<?= $e((string) $post['thread_slug']) ?>"><?= $e((string) $post['thread_title']) ?></a>
                                <?php if (!empty($post['deleted_at'])): ?> · <?= $this->partial('partials/event_time', ['at' => (string) $post['deleted_at'], 'words' => human_datetime((string) $post['deleted_at'])]) ?><?php endif; ?>
                            </span>
                        </div>
                        <blockquote class="report-excerpt"><?= $e(mb_strimwidth((string) $post['body'], 0, 220, '...')) ?></blockquote>
                        <form method="post" action="/appeals/posts/<?= (int) $post['id'] ?>" class="appeal-form">
                            <?= $this->csrfField() ?>
                            <label for="appeal-post-<?= (int) $post['id'] ?>">Reason</label>
                            <textarea id="appeal-post-<?= (int) $post['id'] ?>" name="reason" class="input textarea-engraved" rows="3" maxlength="2000" required><?= $e($oldReason) ?></textarea>
                            <button class="btn btn-small" type="submit">Submit appeal</button>
                        </form>
                    </li>
                <?php endforeach; ?>
                <?php foreach ($eligibleLogs as $log): ?>
                    <?php $oldReason = (($old['target_type'] ?? '') === 'moderation_log' && (int) ($old['target_id'] ?? 0) === (int) $log['id']) ? (string) ($old['reason'] ?? '') : ''; ?>
                    <?php $oldReasonRendered = $oldReasonRendered || $oldReason !== ''; ?>
                    <li class="report-row is-open">
                        <div class="report-head">
                            <span class="badge"><?= $e(moderation_action_label((string) $log['action'])) ?></span>
                            <span class="muted"><?= $this->partial('partials/event_time', ['at' => (string) $log['created_at'], 'words' => human_datetime((string) $log['created_at'])]) ?></span>
                        </div>
                        <?php if (($log['reason'] ?? '') !== ''): ?><blockquote class="report-excerpt"><?= $e((string) $log['reason']) ?></blockquote><?php endif; ?>
                        <form method="post" action="/appeals/modlog/<?= (int) $log['id'] ?>" class="appeal-form">
                            <?= $this->csrfField() ?>
                            <label for="appeal-log-<?= (int) $log['id'] ?>">Reason</label>
                            <textarea id="appeal-log-<?= (int) $log['id'] ?>" name="reason" class="input textarea-engraved" rows="3" maxlength="2000" required><?= $e($oldReason) ?></textarea>
                            <button class="btn btn-small" type="submit">Submit appeal</button>
                        </form>
                    </li>
                <?php endforeach; ?>
            </ul>
        </section>
    <?php endif; ?>

    <?php if (!$oldReasonRendered && (string) ($old['reason'] ?? '') !== ''): ?>
        <section class="card">
            <h2 id="unsubmitted-appeal-heading">Unsubmitted appeal text</h2>
            <textarea class="input textarea-engraved" rows="3" readonly aria-labelledby="unsubmitted-appeal-heading"><?= $e((string) $old['reason']) ?></textarea>
        </section>
    <?php endif; ?>

    <section class="card">
        <h2>Your appeals</h2>
        <?php if (empty($appeals)): ?>
            <p class="muted">No appeals yet. Appeal forms appear next to eligible moderation actions.</p>
        <?php else: ?>
            <ul class="report-list">
                <?php foreach ($appeals as $appeal): ?>
                    <li class="report-row">
                        <div class="report-head">
                            <span class="badge"><?= $e(label_text((string) $appeal['status'])) ?></span>
                            <span class="muted"><?= $e((string) $appeal['target_type']) ?> #<?= (int) $appeal['target_id'] ?> · <?= $this->partial('partials/event_time', ['at' => (string) $appeal['created_at'], 'words' => human_datetime((string) $appeal['created_at'])]) ?></span>
                        </div>
                        <?php $appealSummary = (string) ($appeal['target_summary'] ?? ''); if ($appealSummary !== '' && $appealSummary === (string) ($appeal['original_action'] ?? '')) { $appealSummary = moderation_action_label($appealSummary); } ?>
                        <?php if ($appealSummary !== ''): ?><p><?= $e($appealSummary) ?></p><?php endif; ?>
                        <blockquote class="report-excerpt"><?= $e((string) $appeal['reason']) ?></blockquote>
                        <?php if (($appeal['resolution_note'] ?? '') !== ''): ?><p class="resolution-note"><strong>Resolution</strong> <?= $e((string) $appeal['resolution_note']) ?></p><?php endif; ?>
                    </li>
                <?php endforeach; ?>
            </ul>
        <?php endif; ?>
    </section>
        </div>
    </div>
</div>
