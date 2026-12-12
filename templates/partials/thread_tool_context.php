<?php /** @var \App\Core\View $this */ ?>
<input type="hidden" name="page" value="<?= max(1, (int) $page) ?>">
<?php if (!empty($board_origin)): ?>
    <input type="hidden" name="from_board" value="<?= (int) $board_origin['from_board'] ?>">
    <input type="hidden" name="board_page" value="<?= (int) $board_origin['board_page'] ?>">
<?php endif; ?>
<?php if (!empty($discussion_return)): ?>
    <input type="hidden" name="discussion_return" value="<?= $e($discussion_return) ?>">
<?php endif; ?>
