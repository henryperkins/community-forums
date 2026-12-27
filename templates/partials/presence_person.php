<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * One person on Members online (ADR 0031). The side list says how many are
 * online in one line and draws their pictures itself (ADR 0078).
 *
 * The dot is decorative on purpose: it is aria-hidden everywhere and the state
 * is always present as text in `.presence-sub`, so a screen reader reads the
 * member once, not a leaf and a name.
 *
 * Expects: $member = ['username','display_name','avatar_path','state','is_self','is_staff'].
 */
$pState = ($member['state'] ?? '') === 'away' ? 'away' : 'online';
$pName = ($member['display_name'] ?? '') !== '' ? (string) $member['display_name'] : (string) $member['username'];
$pUser = (string) ($member['username'] ?? '');
?>
<li class="presence-row" data-presence-row="<?= $e($pUser) ?>">
    <a class="presence-person" href="/u/<?= $e($pUser) ?>" data-presence-state="<?= $e($pState) ?>"<?= !empty($member['is_self']) ? ' data-presence-self="1"' : '' ?>>
        <?php
        // "Show avatars" is a member reading preference, and it applies here too.
        // With it off the dot stands alone — the state must not disappear with
        // the avatar, because the dot is what the row is for.
        // One source, deliberately. A template scope carries only the shared
        // globals plus its own data (View::renderTemplate), so the per-page
        // `show_avatars` the thread and board controllers pass never reaches a
        // shared partial — reading it here would be a second, dead path.
        $pAvatars = is_callable($rail_avatars ?? null) ? ($rail_avatars)() : true;
        ?>
        <?php if ($pAvatars): ?>
            <span class="avatar-wrap">
                <?= $this->partial('partials/monogram', ['name' => $pName, 'username' => $pUser, 'avatar_path' => $member['avatar_path'] ?? null]) ?>
                <span class="presence-dot<?= $pState === 'away' ? ' is-away' : '' ?>" aria-hidden="true"></span>
            </span>
        <?php else: ?>
            <span class="presence-dot presence-dot-bare<?= $pState === 'away' ? ' is-away' : '' ?>" aria-hidden="true"></span>
        <?php endif; ?>
        <span class="presence-person-id">
            <span class="presence-name"><span class="presence-name-text"><?= $e($pName) ?></span><?php if (!empty($member['is_self'])): ?><span class="presence-you">You</span><?php endif; ?><?php if (!empty($member['is_staff'])): ?><span class="presence-staff">Staff</span><?php endif; ?></span>
            <span class="presence-sub">@<?= $e($pUser) ?> · <?= $pState === 'away' ? 'Away' : 'Here now' ?></span>
        </span>
    </a>
</li>
