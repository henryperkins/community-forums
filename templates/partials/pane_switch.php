<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * The button that shows or hides a pane: the side list's stands first in the
 * header, the Inbox's reading pane's last among the Inbox's tools (ADR 0078).
 * It is a POST form, so the choice lasts without JavaScript; app.js applies it
 * in place and saves it in the background. The glyph is an outlined panel whose
 * band, on the pane's own side, is filled while the pane is shown. One toggle
 * button: a fixed name and aria-pressed, so the state is announced once.
 *
 *   pane    string  "rail" or "reading"
 *   return  string  the page a browser without JavaScript comes back to
 */
$switch = [
    'rail' => ['field' => 'rail_open', 'region' => 'sidebar-nav', 'label' => 'Board rail', 'icon' => 'panel-left', 'key' => 'b'],
    'reading' => ['field' => 'inbox_reading_open', 'region' => 'inbox-reading-pane', 'label' => 'Reading pane', 'icon' => 'panel-right', 'key' => 'j'],
][$pane];
$open = !empty(is_array($member_surfaces ?? null) ? ($member_surfaces[$switch['field']] ?? false) : true);
?>
<form class="inline forum-bar-panel-form" method="post" action="/settings/member-surfaces" data-panel-form="<?= $e($pane) ?>">
    <?= $this->csrfField() ?>
    <input type="hidden" name="<?= $e($switch['field']) ?>" value="<?= $open ? '0' : '1' ?>">
    <input type="hidden" name="return" value="<?= $e($return) ?>">
    <button class="forum-bar-railtoggle<?= $open ? ' is-on' : '' ?>" type="submit" aria-controls="<?= $e($switch['region']) ?>" aria-pressed="<?= $open ? 'true' : 'false' ?>" aria-label="<?= $e($switch['label']) ?>" title="<?= $e($switch['label']) ?>" data-shortcut="<?= $e($switch['key']) ?>">
        <?= $this->partial('partials/icon', ['name' => $switch['icon'], 'class' => 'forum-bar-toggle-off']) ?><?= $this->partial('partials/icon', ['name' => $switch['icon'], 'class' => 'forum-bar-toggle-on', 'filled' => true]) ?>
    </button>
</form>
