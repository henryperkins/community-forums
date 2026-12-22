<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$this->section('title', 'Connections');
$errors = $errors ?? [];
?>
<div class="settings-screen">
    <header class="settings-head">
        <?= $this->partial('partials/page_heading', ['heading' => 'Account settings', 'phone' => 'Connections']) ?>
        <?= $this->partial('partials/settings_intro') ?>
    </header>
    <div class="settings">
        <?= $this->partial('partials/settings_nav', ['active' => 'connections']) ?>

        <div class="settings-pane">
    <section class="scribe-panel is-list">
        <h2 class="scribe-panel-head wide-word">Connected accounts</h2>
        <p class="muted">Link a provider to sign in faster.
            <?php if (!empty($has_password)): ?>
                You can also sign in with your email and password.
            <?php else: ?>
                Set a password below to add email and password sign-in.
            <?php endif; ?>
        </p>
        <ul class="account-ruled-list">
            <?php foreach ($providers as $p): ?>
                <?php
                $label = (string) ($p['label'] ?? ucfirst($p['name']));
                $mark = mb_strtoupper(mb_substr($label, 0, 1));
                $identity = $p['linked'] ? ($linked[$p['name']] ?? null) : null;
                $sub = (string) ($identity['email'] ?? '');
                ?>
                <li class="account-ruled-row">
                    <span class="account-row-mark" aria-hidden="true"><?= $e($mark) ?></span>
                    <span class="account-row-main">
                        <span class="account-row-name"><?= $e($label) ?></span>
                        <?php if ($sub !== ''): ?><span class="account-row-meta"><?= $e($sub) ?></span><?php endif; ?>
                    </span>
                    <?php if ($p['linked']): ?>
                        <span class="account-state-chip wide-word">Connected</span>
                        <form class="inline" method="post" action="/settings/connections/unlink">
                            <?= $this->csrfField() ?>
                            <input type="hidden" name="provider" value="<?= $e($p['name']) ?>">
                            <button class="linkbtn danger" type="submit">Disconnect</button>
                        </form>
                    <?php elseif ($p['configured']): ?>
                        <a class="btn btn-secondary btn-small" href="/auth/<?= $e($p['name']) ?>/redirect">Connect</a>
                    <?php else: ?>
                        <span class="muted">Not available</span>
                    <?php endif; ?>
                </li>
            <?php endforeach; ?>
        </ul>
        <p class="account-note">Disconnecting a provider does not delete anything — it only removes that sign-in route.</p>
    </section>

    <?php if (empty($has_password)): ?>
        <?= $this->partial('partials/set_password_form', ['action' => '/settings/connections/set-password', 'errors' => $errors]) ?>
    <?php elseif ($errors !== []): ?>
        <div class="callout callout-danger" role="alert" tabindex="-1" autofocus>
            <?php foreach ($errors as $message): ?>
                <p><?= $e($message) ?></p>
            <?php endforeach; ?>
        </div>
    <?php endif; ?>
        </div>
    </div>
</div>
