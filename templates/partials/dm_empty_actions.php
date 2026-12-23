<?php /** @var \App\Core\View $this */ ?>
<?php /* Params: new_user_throttled, quiet (beside a list that has the page's own way to start one: an outlined button). */ ?>
<?php $main = 'btn' . (!empty($quiet) ? ' btn-secondary' : ''); ?>
<?php if (!empty($new_user_throttled)): ?>
    <p class="dm-empty-note"><?= $this->partial('partials/icon', ['name' => 'lock']) ?><span>You can reply to messages you receive. To start a conversation, make your first post or try again later.</span></p>
<?php endif; ?>
<div class="dm-empty-actions"><?php if (!empty($new_user_throttled)): ?><a class="<?= $main ?>" href="/compose">Write your first post</a><?php endif; ?><a class="<?= !empty($new_user_throttled) ? 'btn btn-ghost' : $main ?>" href="/messages/new">New message</a></div>
