<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * One axis of the Boards view as a run of native choices. A member's choice is
 * saved through the preference form, a visitor's is a link for this visit.
 * Boards prints each axis twice: in the computer's bar and in the phone's sheet.
 *
 *   axis      string                     'sort' or 'peek'
 *   options   array<int|string, string>  value => label
 *   current   int|string                 the value in use
 *   view_url  callable(array): string    the page's address with one axis changed
 */
?>
<?php foreach ($options as $value => $label): ?>
    <?php $return = $view_url([$axis => $value]); ?>
    <?php if ($current_user !== null): ?>
        <form method="post" action="/settings/member-surfaces">
            <?= $this->csrfField() ?>
            <input type="hidden" name="directory_<?= $e($axis) ?>" value="<?= $e((string) $value) ?>">
            <input type="hidden" name="return" value="<?= $e($return) ?>">
            <button type="submit" data-directory-<?= $e($axis) ?>-option="<?= $e((string) $value) ?>" aria-pressed="<?= $current === $value ? 'true' : 'false' ?>"><?= $e($label) ?></button>
        </form>
    <?php else: ?>
        <a href="<?= $e($return) ?>" data-directory-<?= $e($axis) ?>-option="<?= $e((string) $value) ?>"<?= $current === $value ? ' aria-current="true"' : '' ?>><?= $e($label) ?></a>
    <?php endif; ?>
<?php endforeach; ?>
