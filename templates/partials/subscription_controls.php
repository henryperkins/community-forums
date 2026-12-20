<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * A subscription's frequency and its two delivery channels, as form fields.
 *
 *   subscription      array   the saved row (frequency, in_app_enabled, email_enabled)
 *   subscription_old  array   the draft of a rejected save, shown in its place
 *   watch_errors      array   field errors, keyed frequency | channels | in_app | email
 *   frequency_field   'select' (default) the labelled picker, as on the settings page
 *                     'hidden' the frequency travels unseen, for a form that edits
 *                              the channels only: a topic's Watch chooses its
 *                              frequency with its own one-click buttons
 */
$draft = $subscription_old ?? [];
$frequency = (string) ($draft['frequency'] ?? $subscription['frequency'] ?? 'off');
$inApp = $draft !== [] ? ($draft['in_app'] ?? '') === '1' : !empty($subscription['in_app_enabled']);
$email = $draft !== [] ? ($draft['email'] ?? '') === '1' : !empty($subscription['email_enabled']);
$known = in_array($frequency, ['instant', 'daily', 'off'], true);
?>
<?php if (($frequency_field ?? 'select') === 'hidden'): ?>
<?php // A draft that is not one of the three cannot be corrected in a field nobody
      // sees, so the saved frequency goes back in its place. ?>
<input type="hidden" name="frequency" value="<?= $e($known ? $frequency : (string) ($subscription['frequency'] ?? 'off')) ?>">
<?php else: ?>
<label class="field"><span>Frequency</span><select class="input" name="frequency"<?= isset($watch_errors['frequency']) ? ' aria-invalid="true" aria-describedby="watch-error-frequency"' : '' ?>>
    <?php if (!$known): ?><option value="<?= $e($frequency) ?>" selected><?= $e($frequency) ?></option><?php endif; ?>
    <?php foreach (['instant' => 'Instant', 'daily' => 'Daily', 'off' => 'Off'] as $value => $label): ?>
        <option value="<?= $value ?>"<?= $frequency === $value ? ' selected' : '' ?>><?= $label ?></option>
    <?php endforeach; ?>
</select></label>
<?php endif; ?>
<label class="switchline"><input class="switch" type="checkbox" role="switch" name="in_app" value="1"<?= isset($watch_errors['channels']) ? ' aria-invalid="true" aria-describedby="watch-error-channels"' : (isset($watch_errors['in_app']) ? ' aria-invalid="true" aria-describedby="watch-error-in_app"' : '') ?><?= $inApp ? ' checked' : '' ?>><span class="switch-text">In-app notifications</span></label>
<label class="switchline"><input class="switch" type="checkbox" role="switch" name="email" value="1"<?= isset($watch_errors['channels']) ? ' aria-invalid="true" aria-describedby="watch-error-channels"' : (isset($watch_errors['email']) ? ' aria-invalid="true" aria-describedby="watch-error-email"' : '') ?><?= $email ? ' checked' : '' ?>><span class="switch-text">Email notifications</span></label>
