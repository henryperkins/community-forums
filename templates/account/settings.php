<?php /** @var \App\Core\View $this */ ?>
<?php $this->layout('layout'); $this->section('title', 'Account settings'); ?>
<?php $errors = $errors ?? []; ?>
<div class="settings-screen">
    <header class="settings-head">
        <?= $this->partial('partials/page_heading', ['heading' => 'Account settings', 'phone' => 'Profile']) ?>
        <?= $this->partial('partials/settings_intro') ?>
    </header>
    <div class="settings">
        <?= $this->partial('partials/settings_nav', ['active' => 'profile']) ?>
        <div class="settings-pane">

    <?php if (isset($email_verified) && !$email_verified): ?>
        <div class="callout callout-review" role="status">
            <p><strong>Verify your email address.</strong> We've sent a confirmation link to your inbox. Verifying keeps your account recoverable and unlocks your welcome badge.</p>
            <form method="post" action="/verify/resend" class="inline">
                <?= $this->csrfField() ?>
                <button class="btn" type="submit">Resend verification email</button>
            </form>
        </div>
    <?php endif; ?>

    <form method="post" action="/settings/account" enctype="multipart/form-data" class="account-profile-form">
        <?= $this->csrfField() ?>
        <?php // Keep native Enter submission on the profile save path. ?>
        <button type="submit" formaction="/settings/account" hidden tabindex="-1" aria-hidden="true">Save profile</button>
        <?php if (!empty($profile_media)): ?>
            <section class="scribe-panel profile-media-panel" data-photo-panel>
                <h2 class="scribe-panel-head">Photo</h2>
                <?php if (!empty($avatar_message)): ?>
                    <p role="status"><?= $e($avatar_message) ?></p>
                <?php endif; ?>
                <p class="muted photo-help">Uploading or removing a photo saves only the photo. Use Save profile to save your other edits.</p>
                <div class="avatar-row">
                    <?php if (!empty($old['avatar_path'])): ?>
                        <img class="monogram avatar-img monogram-gilt" src="<?= $e($old['avatar_path']) ?>" alt="" width="64" height="64">
                    <?php elseif (($current_user ?? null) !== null): ?>
                        <span class="photo-none phone-only"><?= $this->partial('partials/monogram', ['name' => $current_user->displayName(), 'username' => $current_user->username()]) ?></span>
                    <?php endif; ?>
                    <div class="avatar-actions stacked">
                        <label class="field photo-field">
                            <span>Change<span class="photo-word"> photo</span></span>
                            <input type="file" name="avatar" class="input input-engraved" accept="image/png,image/jpeg,image/gif,image/webp"<?= field_attrs($errors, 'avatar') ?>>
                        </label>
                        <?php // app.js puts the chosen file's name here, on a phone. ?>
                        <p class="field-hint phone-only" data-photo-file>PNG, JPG, GIF or WebP</p>
                        <?= field_error($errors, 'avatar') ?>
                        <button class="btn" type="submit" formaction="/settings/avatar" formnovalidate>Upload photo</button>
                        <?php if (!empty($old['avatar_path'])): ?>
                            <button class="linkbtn muted" type="submit" formaction="/settings/avatar/remove" formnovalidate>Remove photo</button>
                        <?php endif; ?>
                    </div>
                </div>
            </section>
        <?php endif; ?>

        <section class="stacked scribe-panel">
        <h2 class="scribe-panel-head">About you</h2>
        <label class="field">
            <span>Email<?php if (empty($email_change_enabled)): ?> <span class="muted">(read-only)</span><?php endif; ?></span>
            <input type="email" class="input input-engraved" value="<?= $e($email ?? '') ?>" disabled>
        </label>
        <?php if (!empty($email_change_enabled)): ?><p class="field-hint"><a href="/settings/account/email">Change email address</a> — confirm the new address separately.</p><?php endif; ?>
        <?php // field_error() emits a <p>, which cannot legally nest inside <label>.
              // Inside .field-grid a bare sibling would claim its own grid cell and
              // break the two-column pairing, so each cell wraps label + error. ?>
        <div class="field-grid">
            <div class="field-cell">
                <label class="field">
                    <span>Display name</span>
                    <input type="text" name="display_name" class="input input-engraved" maxlength="64" value="<?= $e($old['display_name'] ?? '') ?>"<?= field_attrs($errors, 'display_name') ?>>
                </label>
                <?= field_error($errors, 'display_name') ?>
            </div>
            <div class="field-cell">
                <label class="field">
                    <span>Pronouns</span>
                    <input type="text" name="pronouns" class="input input-engraved" maxlength="32" placeholder="they/them" value="<?= $e($old['pronouns'] ?? '') ?>"<?= field_attrs($errors, 'pronouns') ?>>
                </label>
                <?= field_error($errors, 'pronouns') ?>
            </div>
            <div class="field-cell">
                <label class="field">
                    <span>Location</span>
                    <input type="text" name="location" class="input input-engraved" maxlength="64" value="<?= $e($old['location'] ?? '') ?>"<?= field_attrs($errors, 'location') ?>>
                </label>
                <?= field_error($errors, 'location') ?>
            </div>
            <div class="field-cell">
                <label class="field">
                    <span>Website</span>
                    <input type="url" name="website" class="input input-engraved" maxlength="255" placeholder="https://example.com" value="<?= $e($old['website'] ?? '') ?>"<?= field_attrs($errors, 'website') ?>>
                </label>
                <?= field_error($errors, 'website') ?>
            </div>
        </div>
        <label class="field">
            <span>Bio <span class="muted">(Markdown supported)</span></span>
            <textarea name="bio" rows="5" class="composer-input textarea-engraved" maxlength="1000"<?= field_attrs($errors, 'bio') ?>><?= $e($old['bio'] ?? '') ?></textarea>
        </label>
        <?= field_error($errors, 'bio') ?>
        <label class="field">
            <span>Signature <span class="muted">(shown under your posts, max 3 lines)</span></span>
            <textarea name="signature" rows="3" class="composer-input textarea-engraved" maxlength="500"<?= field_attrs($errors, 'signature') ?>><?= $e($old['signature'] ?? '') ?></textarea>
        </label>
        <?= field_error($errors, 'signature') ?>
        <?php if (!empty($custom_profile_fields)): ?>
            <?php // A group error with no single input to blame: the fieldset carries
                  // the wiring, matching admin/role_edit.php's capability grid. ?>
            <fieldset class="custom-profile-fields"<?= !empty($errors['custom_profile_fields']) ? ' aria-invalid="true" aria-describedby="err-custom_profile_fields"' : '' ?>>
                <legend class="scribe-panel-head">Custom profile fields</legend>
                <p class="muted">Add up to three public profile facts. Labels are limited to 40 characters; values to 160.</p>
                <?php for ($i = 1; $i <= 3; $i++): ?>
                    <div class="field-grid custom-profile-pair">
                        <label class="field custom-profile-field"><span>Label <?= $i ?></span><input type="text" name="custom_label_<?= $i ?>" class="input input-engraved" maxlength="40" value="<?= $e($old['custom_label_' . $i] ?? '') ?>"<?= $i === 1 && array_key_first($errors) === 'custom_profile_fields' ? ' autofocus' : '' ?>></label>
                        <label class="field custom-profile-field"><span>Value <?= $i ?></span><input type="text" name="custom_value_<?= $i ?>" class="input input-engraved" maxlength="160" value="<?= $e($old['custom_value_' . $i] ?? '') ?>"></label>
                    </div>
                <?php endfor; ?>
                <?= field_error($errors, 'custom_profile_fields') ?>
            </fieldset>
        <?php endif; ?>
        <button class="btn" type="submit">Save profile</button>
        </section>
    </form>
        </div>
    </div>
</div>
