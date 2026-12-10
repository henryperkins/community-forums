<?php /** @var \App\Core\View $this */ ?>
<?php
$showAvatar = !array_key_exists('show_avatar', $identity) || !empty($identity['show_avatar']);
$name = (string) $identity['display_name'];
?>
<?php if ($allow): ?><details class="writing-identity"><summary><?php else: ?><span class="writing-identity"><?php endif; ?>
    <span class="composer-identity" dir="auto" aria-live="polite">
        <span class="composer-identity-named">
            <?php if ($showAvatar): ?><?= $this->partial('partials/monogram', ['name' => $name, 'username' => $identity['username'], 'avatar_path' => $identity['avatar_path'] ?? null]) ?><?php endif; ?>
            <span class="composer-identity-copy"><span class="writing-as">Posting as </span><strong><?= $e($name) ?></strong></span>
        </span>
        <?php if ($allow): ?><span class="composer-identity-masked">Posting anonymously</span><?php endif; ?>
    </span>
<?php if ($allow): ?>
    <?= $this->partial('partials/icon', ['name' => 'chevron-down', 'class' => 'writing-identity-arrow']) ?></summary>
    <div class="writing-identity-panel">
        <strong>Posting identity</strong>
        <span class="writing-named-only">This board uses your named identity.</span>
        <span class="composer-anonymous-chip" data-compose-anonymous>
            <label for="<?= $e($checkbox_id) ?>">
                <input type="checkbox" id="<?= $e($checkbox_id) ?>" name="is_anonymous" value="1" aria-describedby="<?= $e($disclosure_id) ?>"<?= $checked ? ' checked' : '' ?><?= $enabled ? '' : ' disabled' ?>>
                Anonymous
            </label>
        </span>
        <span class="composer-anonymous-disclosure" id="<?= $e($disclosure_id) ?>" data-compose-anonymous><?= $e($disclosure) ?></span>
    </div>
</details>
<?php else: ?></span><?php endif; ?>
