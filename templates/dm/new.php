<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$this->section('title', 'New message');
$this->section('route', 'messages');
// Its own line has the way back to Messages.
$this->section('subheader_phone', 'none');
$dmNewInstance = 'dm-new-page';
// Split the way ConversationController::resolveRecipients() does, so a
// prefilled or re-rendered group is addressed as a group, not by its first name.
$dmNewRecipients = array_values(array_filter(array_map(
    static fn (string $name): string => ltrim($name, '@'),
    preg_split('/[\s,]+/', trim((string) $to)) ?: [],
), static fn (string $name): bool => $name !== ''));
$dmNewPlaceholder = count($dmNewRecipients) > 1 || trim((string) ($title ?? '')) !== ''
    ? 'Message the group…'
    : ($dmNewRecipients === [] ? 'Write a message…' : 'Message @' . $dmNewRecipients[0] . '…');
$dmNewShowAvatars = $show_avatars ?? true;
// The first thing to write is a name, unless one or the message is already there.
$dmNewFocusTo = $dmNewRecipients === [] && trim((string) $body) === '';
$dmNewWrapper = function () use ($to, $title, $errors, $allowGroups, $dmNewInstance, $dmNewShowAvatars, $dmNewFocusTo): void {
    echo $this->partial('partials/dm_compose_fields', [
        'to' => $to,
        'title' => $title ?? '',
        'errors' => $errors,
        'allow_groups' => $allowGroups ?? false,
        'instance_id' => $dmNewInstance,
        'show_avatars' => $dmNewShowAvatars,
        'focus_to' => $dmNewFocusTo,
    ]);
};
?>
<div class="dm-shell reading">
    <?= $this->partial('partials/dm_list', ['conversations' => $conversations ?? [], 'filter' => $filter ?? 'all', 'q' => $q ?? '', 'show_avatars' => $dmNewShowAvatars, 'heading_tag' => 'h2']) ?>

    <section class="dm-threadpane">
        <header class="dm-thread-head dm-thread-head-compose">
            <a class="dm-back" href="/messages" aria-label="Back to messages"><?= $this->partial('partials/icon', ['name' => 'chevron-left']) ?></a>
            <div class="dm-thread-id"><div><span class="dm-thread-eyebrow"><?= $this->partial('partials/icon', ['name' => 'lock']) ?><span class="wide-word">Private conversation</span></span><h1 class="dm-thread-title">New message</h1></div></div>
        </header>
        <div class="dm-compose">
            <div class="dm-compose-wrap">
                <?php if (!empty($new_user_throttled)): ?><p class="dm-empty-note">You can reply to messages you receive. To start a conversation, make your first post or try again later.</p><?php endif; ?>

                <?= $this->partial('partials/composer_shell', [
                    'action' => '/messages',
                    'context' => 'dm',
                    'target_id' => 0,
                    'instance_id' => $dmNewInstance,
                    'placeholder' => $dmNewPlaceholder,
                    'maxlength' => 5000,
                    'body_value' => (string) $body,
                    'draft_source' => $draft_source ?? '',
                    'submit_label' => 'Send',
                    // On a phone the box under the names rests on one line, as
                    // a conversation's does (.dm-letter in phone.css), and
                    // opens on words that came back or that are missing.
                    'form_class' => 'dm-form dm-letter',
                    'expanded' => !empty($errors['body']) || trim((string) $body) !== '',
                    'body_error' => (string) ($errors['body'] ?? ''),
                    // The wrapper's To/Group title own the focus when either errored first.
                    'body_error_focus' => array_key_first($errors ?? []) === 'body',
                    'identity' => [
                        'display_name' => $current_user->displayName(),
                        'username' => $current_user->username(),
                        'avatar_path' => $current_user->avatarPath(),
                        'show_avatar' => $show_avatars ?? true,
                    ],
                    'wrapper_slot' => $dmNewWrapper,
                ]) ?>
            </div>
        </div>
    </section>
</div>
<?= $this->partial('partials/dm_compose_panel', ['allow_groups' => $allowGroups ?? false, 'show_avatars' => $dmNewShowAvatars]) ?>
