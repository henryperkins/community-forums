<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * The reader's watch on a topic: one control in the topic head at every width
 * (thread-view audit of 9 December 2026, U1). Its label says what is set, and
 * its panel holds everything that decides what the reader hears about the
 * topic: the frequency, the delivery channels, and whether the topic shows in
 * their Inbox. Topic tools no longer repeats any of it.
 *
 * A native disclosure, so it opens and every form in it posts with scripting
 * off; app.js only dismisses it the way the page's other menus dismiss.
 *
 *   thread                  array   the topic (id)
 *   subscription            ?array  the effective watch: the topic's own row,
 *                                   or the board's when the topic has none
 *   subscription_errors     array   a rejected save's errors, keyed by field
 *   subscription_old        array   that save's draft
 *   thread_page_url         string  this page, for the forms' return
 *   context_fields          string  the reading context's hidden fields
 *   notifications_on        bool    the notifications subsystem is available
 *   workflow_on             bool    the topic workflow (Inbox) is available
 *   can_write               bool    the account may write
 *   my_snooze               ?string when the reader's snooze ends
 *   my_snooze_indefinitely  bool    hidden until the reader restores it
 */
$watchThreadId = (int) $thread['id'];
$watchOn = !empty($notifications_on);
$watchCanWrite = !empty($can_write);
$watchInbox = !empty($workflow_on) && $watchCanWrite;
$watchFrequency = (string) ($subscription['frequency'] ?? 'off');
$watching = in_array($watchFrequency, ['instant', 'daily'], true);
$watchErrors = $watchOn ? ($subscription_errors ?? []) : [];
$watchFirstError = array_key_first($watchErrors);
$watchChannels = $subscription ?? ['in_app_enabled' => true, 'email_enabled' => false];
$watchHidden = $watchInbox && \App\Support\InboxSnooze::hidden($my_snooze ?? null, !empty($my_snooze_indefinitely));
// Every form in the panel comes back to the head, where its confirmation shows.
$watchReturn = $thread_page_url . '#topic-head-feedback-' . $watchThreadId;
$watchChoices = [
    'instant' => ['Every reply', 'Notify me about each reply'],
    'daily' => ['Daily digest', 'Include replies in my daily digest'],
    'off' => ['Off', 'Turn off watch notifications for this topic'],
];
?>
<details class="thread-watch" data-thread-watch<?= $watchErrors !== [] ? ' open' : '' ?>>
    <?php /* The words carry the state and the mark repeats it. The frequency is a
             span of its own so a phone can drop it from the row and keep it in
             the control's name; the dot between them is decoration. */ ?>
    <summary class="thread-watch-open">
        <?php if ($watchOn): ?>
            <?= $this->partial('partials/watch_mark', ['frequency' => $watchFrequency]) ?><span class="thread-watch-state"><?= $watching ? 'Watching' : 'Not watching' ?></span><?php if ($watching): ?> <span class="thread-watch-dot" aria-hidden="true">·</span> <span class="thread-watch-detail"><?= $watchFrequency === 'instant' ? 'every reply' : 'daily digest' ?></span><?php endif; ?>
        <?php else: ?>
            <?= $this->partial('partials/icon', ['name' => $watchHidden ? 'hidden' : 'eye']) ?><span class="thread-watch-state"><?= $watchHidden ? 'Hidden from Inbox' : 'Shown in Inbox' ?></span>
        <?php endif; ?>
        <?= $this->partial('partials/icon', ['name' => 'chevron-down', 'class' => 'thread-watch-chevron']) ?>
    </summary>
    <div class="thread-watch-panel" id="thread-watch-panel-<?= $watchThreadId ?>">
        <?php if ($watchOn): ?>
            <?php foreach ($watchErrors as $key => $error): ?>
                <p id="watch-error-<?= $e($key) ?>" class="field-error" role="alert" tabindex="-1"<?= $key === $watchFirstError ? ' data-thread-feedback autofocus' : '' ?>><?= $e($error) ?></p>
            <?php endforeach; ?>
            <?php /* One click per choice: three forms, each posting one value, so
                     the control works with scripting off exactly as with it. An
                     account that cannot write may still turn its own topic
                     watch off, and nothing else. */ ?>
            <div class="watch-segmented" role="group" aria-label="Watch this topic">
                <?php foreach ($watchChoices as $value => [$label, $hint]): ?>
                    <form class="inline" method="post" action="/t/<?= $watchThreadId ?>/subscribe">
                        <?= $this->csrfField() ?>
                        <input type="hidden" name="intent" value="frequency">
                        <input type="hidden" name="return" value="<?= $e($watchReturn) ?>">
                        <?= $context_fields ?>
                        <input type="hidden" name="frequency" value="<?= $e($value) ?>">
                        <button type="submit" class="watch-choice<?= $watchFrequency === $value ? ' is-on' : '' ?>" title="<?= $e($hint) ?>" aria-pressed="<?= $watchFrequency === $value ? 'true' : 'false' ?>"<?= !$watchCanWrite && ($value !== 'off' || ($subscription['target_type'] ?? '') !== 'thread') ? ' disabled' : '' ?>><?= $e($label) ?></button>
                    </form>
                <?php endforeach; ?>
            </div>
            <?php /* Daily digest only batches email: in-app notices still arrive
                     with each reply. With Email off the digest never carries
                     this topic, so the panel says so rather than let the label
                     promise it. */ ?>
            <p class="thread-watch-note"><span>In-app <?= !empty($watchChannels['in_app_enabled']) ? 'on' : 'off' ?> · Email <?= !empty($watchChannels['email_enabled']) ? 'on' : 'off' ?></span><?php if ($watchFrequency === 'daily' && empty($watchChannels['email_enabled'])): ?> <span class="thread-watch-caveat">The daily digest is sent by email, and Email is off for this topic.</span><?php endif; ?></p>
            <?php if ($watchCanWrite || $watchErrors !== []): ?>
                <details class="thread-watch-channels"<?= $watchErrors !== [] ? ' open' : '' ?>>
                    <summary>Edit delivery channels<?= $this->partial('partials/icon', ['name' => 'chevron-right', 'class' => 'disclosure-chevron']) ?></summary>
                    <?php /* Channels only. The frequency this form saves with them
                             is the current one, or the one a refused choice asked
                             for, and it travels as a hidden field. */ ?>
                    <form class="thread-watch-channel-form" method="post" action="/t/<?= $watchThreadId ?>/subscribe">
                        <?= $this->csrfField() ?>
                        <input type="hidden" name="return" value="<?= $e($watchReturn) ?>">
                        <?= $context_fields ?>
                        <?= $this->partial('partials/subscription_controls', [
                            'subscription' => $watchChannels,
                            'subscription_old' => $subscription_old ?? [],
                            'watch_errors' => $watchErrors,
                            'frequency_field' => 'hidden',
                        ]) ?>
                        <button class="btn btn-small" type="submit">Save channels</button>
                    </form>
                </details>
            <?php endif; ?>
        <?php endif; ?>
        <?php if ($watchInbox): ?>
            <div class="snooze-row thread-watch-inbox" role="group" aria-label="Inbox visibility">
                <form class="inline" method="post" action="/t/<?= $watchThreadId ?>/snooze">
                    <?= $this->csrfField() ?>
                    <input type="hidden" name="return" value="<?= $e($watchReturn) ?>">
                    <input type="hidden" name="until" value="tomorrow">
                    <button type="submit" class="snooze-choice"><?= $this->partial('partials/icon', ['name' => 'snooze', 'class' => 'label-mark']) ?><span>Snooze until tomorrow</span></button>
                </form>
                <?= $this->partial('partials/inbox_visibility', ['thread_id' => $watchThreadId, 'hidden' => $watchHidden, 'return_to' => $watchReturn, 'mark' => true]) ?>
                <?php if ($watchHidden): ?><p class="inbox-menu-note"><?= !empty($my_snooze_indefinitely) ? 'Until you turn it back on' : 'Until ' . $e(human_date($my_snooze)) ?></p><?php endif; ?>
            </div>
        <?php endif; ?>
    </div>
</details>
