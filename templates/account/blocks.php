<?php /** @var \App\Core\View $this */ ?>
<?php $this->layout('layout'); $this->section('title', 'Blocked users'); ?>
<div class="settings-screen">
    <header class="settings-head">
        <?= $this->partial('partials/page_heading', ['heading' => 'Account settings', 'phone' => 'Blocks']) ?>
        <?= $this->partial('partials/settings_intro') ?>
    </header>
    <div class="settings">
        <?= $this->partial('partials/settings_nav', ['active' => 'blocks']) ?>

        <div class="settings-pane">
    <section class="scribe-panel is-list">
        <h2 class="scribe-panel-head wide-word">Blocked members</h2>
        <p class="muted">A blocked member cannot open a conversation with you or @mention you, and their notifications to you are suppressed. Their posts stay readable — blocking is not moderation.</p>
        <?php if (empty($blocked)): ?>
            <p class="account-note">You have not blocked anyone.</p>
        <?php else: ?>
            <ul class="account-ruled-list">
                <?php foreach ($blocked as $b): ?>
                    <?php $name = ($b['display_name'] ?? '') !== '' ? $b['display_name'] : $b['username']; ?>
                    <li class="account-ruled-row">
                        <?= $this->partial('partials/monogram', ['name' => $name, 'username' => $b['username'], 'avatar_path' => $b['avatar_path'] ?? null]) ?>
                        <span class="account-row-main">
                            <a class="account-row-name" href="/u/<?= $e($b['username']) ?>"><?= $e($name) ?></a>
                            <span class="account-row-meta">@<?= $e($b['username']) ?><?php if (!empty($b['created_at'])): ?> · blocked <?= $this->partial('partials/event_time', ['at' => $b['created_at'], 'words' => human_datetime($b['created_at'])]) ?><?php endif; ?></span>
                        </span>
                        <form class="inline" method="post" action="/u/<?= $e($b['username']) ?>/block">
                            <?= $this->csrfField() ?>
                            <input type="hidden" name="return" value="/settings/blocks">
                            <input type="hidden" name="intent" value="unblock">
                            <button class="linkbtn" type="submit">Unblock</button>
                        </form>
                    </li>
                <?php endforeach; ?>
            </ul>
        <?php endif; ?>
    </section>
        </div>
    </div>
</div>
