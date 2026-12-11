<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$this->section('title', 'General & registration');
$this->section('variant', 'admin');
$review = !empty($settings_review);
$errors = $settings_errors ?? [];
$old = $settings_old ?? [];
$siteValue = (string) ($old['site_name'] ?? $site_name ?? '');
$homeSelected = $old['public_home'] ?? $public_home;
$registrationSelected = (string) ($old['registration_mode'] ?? $registration_mode ?? 'open');
$defaultBoards = $default_compose_boards ?? [];
$defaultBoardSelected = (string) (array_key_exists('default_compose_board_id', $old)
    ? $old['default_compose_board_id']
    : ($default_compose_board_id ?? ''));
if (!in_array($defaultBoardSelected, array_map('strval', array_column($defaultBoards, 'id')), true)) {
    $defaultBoardSelected = '';
}
$modes = $registration_modes ?? \App\Security\RegistrationPolicy::MODES;
?>
<?= $this->partial('admin/_console', ['area' => 'settings', 'tab' => 'settings']) ?>
        <div class="settings-general-grid">
            <section class="card settings-card settings-general-card" aria-labelledby="site-name-heading">
                <h2 id="site-name-heading">Identity</h2>
                <p class="muted settings-card-intro">The name this community goes by — in the topbar, in every email, and on the sign-in page.</p>
                <form method="post" action="/admin/site" class="stacked">
                    <?= $this->csrfField() ?>
                    <label class="field" for="admin-site-name">
                        <span class="settings-field-label">Community name</span>
                        <input type="text" id="admin-site-name" name="site_name" class="input" maxlength="80" value="<?= $e($siteValue) ?>"<?= field_attrs($errors, 'site_name', null, 'site-name-help') ?> required>
                        <span class="muted" id="site-name-help">Use 1–80 characters.</span>
                    </label>
                    <?= field_error($errors, 'site_name') ?>
                    <div class="form-actions settings-actions"><button class="btn" type="submit">Save name</button></div>
                </form>
            </section>

            <section class="card settings-card settings-general-card" aria-labelledby="public-home-heading">
                <h2 id="public-home-heading">Public home</h2>
                <p class="muted settings-card-intro" id="public-home-help">The page visitors see when they open the site while signed out.</p>
                <form method="post" action="/admin/settings/public-home" class="stacked">
                    <?= $this->csrfField() ?>
                    <label class="field" for="admin-public-home">
                        <span class="settings-field-label">Guest landing page</span>
                        <select id="admin-public-home" name="public_home" class="input"<?= field_attrs($errors, 'public_home', null, 'public-home-help') ?> required>
                            <?php if (!in_array($homeSelected, $public_homes, true)): ?>
                                <option value="<?= $e($homeSelected) ?>" selected disabled><?= $e($homeSelected === '' ? 'Choose a page' : $homeSelected) ?></option>
                            <?php endif; ?>
                            <?php foreach ($public_homes as $home): ?>
                                <option value="<?= $e($home) ?>"<?= $homeSelected === $home ? ' selected' : '' ?>><?= $e(ucfirst($home)) ?></option>
                            <?php endforeach; ?>
                        </select>
                    </label>
                    <?= field_error($errors, 'public_home') ?>
                    <div class="form-actions settings-actions"><button class="btn" type="submit">Save public home</button></div>
                </form>
            </section>

            <section class="card settings-card settings-general-card" aria-labelledby="default-compose-board-heading">
                <h2 id="default-compose-board-heading">Default topic board</h2>
                <p class="muted settings-card-intro" id="default-compose-board-help">The board a new topic starts in when the member has not chosen one.</p>
                <form method="post" action="/admin/settings/default-compose-board" class="stacked">
                    <?= $this->csrfField() ?>
                    <label class="field" for="admin-default-compose-board">
                        <span class="settings-field-label">Board for new topics</span>
                        <select id="admin-default-compose-board" name="default_compose_board_id" class="input"<?= field_attrs($errors, 'default_compose_board_id', null, 'default-compose-board-help default-compose-board-note') ?>>
                            <option value=""<?= $defaultBoardSelected === '' ? ' selected' : '' ?>>Automatic</option>
                            <?php foreach ($defaultBoards as $defaultBoard): ?>
                                <option value="<?= (int) $defaultBoard['id'] ?>"<?= $defaultBoardSelected === (string) $defaultBoard['id'] ? ' selected' : '' ?>><?= $e((string) $defaultBoard['name']) ?></option>
                            <?php endforeach; ?>
                        </select>
                        <span class="muted" id="default-compose-board-note">Automatic picks the first board every member can post in that takes tags. A private board applies only to its members; everyone else gets the automatic choice.</span>
                    </label>
                    <?= field_error($errors, 'default_compose_board_id') ?>
                    <div class="form-actions settings-actions"><button class="btn" type="submit">Save default board</button></div>
                </form>
            </section>

            <section class="card settings-card settings-general-card" aria-labelledby="registration-heading">
                <h2 id="registration-heading"><?= $review ? 'Review closing registration' : 'Registration' ?></h2>
                <p class="muted settings-card-intro">Choose whether new members can join directly, need an invitation, or cannot register.</p>
                <form method="post" action="/admin/settings/registration" class="stacked">
                    <?= $this->csrfField() ?>
                    <?php if ($review): ?>
                        <div class="card confirm-card">
                            <p><strong>No new members will be able to register, including by invitation or a new social sign-in.</strong> Existing members can continue signing in.</p>
                            <p>You can reopen registration from this page at any time.</p>
                            <input type="hidden" name="registration_mode" value="closed">
                        </div>
                    <?php else: ?>
                    <label class="field" for="admin-registration-mode">
                        <span class="settings-field-label">Registration mode</span>
                        <select id="admin-registration-mode" name="registration_mode" class="input"<?= field_attrs($errors, 'registration_mode', null, 'registration-help') ?>>
                            <?php if (!in_array($registrationSelected, $modes, true)): ?>
                                <option value="<?= $e($registrationSelected) ?>" selected><?= $e($registrationSelected) ?></option>
                            <?php endif; ?>
                            <?php $notes = ['open' => 'Open — anyone can register', 'invite' => 'Invite only (invitation required)', 'closed' => 'Closed (no new sign-ups)']; ?>
                            <?php foreach ($modes as $mode): ?>
                                <option value="<?= $e($mode) ?>"<?= $registrationSelected === $mode ? ' selected' : '' ?>><?= $e($notes[$mode] ?? ucfirst($mode)) ?></option>
                            <?php endforeach; ?>
                        </select>
                        <span class="muted" id="registration-help">Existing members can continue signing in in every mode.</span>
                    </label>
                    <?php if ($registrationSelected === 'invite' && empty($invitations_flag_on)): ?>
                        <p class="settings-invite-conflict" role="alert">Registration mode is “invite” but the invitations feature is off — registration is effectively closed.</p>
                    <?php endif; ?>
                    <?= field_error($errors, 'registration_mode') ?>
                    <?php endif; ?>
                    <div class="form-actions<?= $review ? '' : ' settings-actions' ?>">
                        <?php if ($review): ?>
                            <button class="btn danger" type="submit" name="review_action" value="confirm">Confirm closing registration</button>
                            <button class="btn btn-secondary" type="submit" name="review_action" value="edit">Back to editing</button>
                            <a class="linkbtn" href="/admin/settings">Cancel</a>
                        <?php else: ?>
                            <button class="btn" type="submit">Save registration mode</button>
                        <?php endif; ?>
                    </div>
                </form>
            </section>
        </div>
<?= $this->partial('admin/_console_end') ?>
