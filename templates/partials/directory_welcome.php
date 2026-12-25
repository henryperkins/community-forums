<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * What the forum says about itself on Boards: the operator's introduction
 * (ADR 0054), which the inbox pointer always closes because it is navigation and
 * not identity copy, the totals, and the way to the subjects. A computer's rail
 * lists the subjects, so only the copy a phone shows links to them.
 *
 *   intro     list<string>  the introduction's paragraphs, never empty
 *   totals    array{boards:int, topics:int, posts:int}
 *   on_phone  bool          whether a phone shows this copy
 */
$last = count($intro) - 1;
?>
<?php foreach ($intro as $i => $paragraph): ?>
<p><?= $e($paragraph) ?><?php if ($i === $last): ?> Follow your topics in the <a href="/inbox">inbox</a>.<?php endif; ?></p>
<?php endforeach; ?>
<p class="forum-directory__stats">
<?php foreach (['boards' => 'board', 'topics' => 'topic', 'posts' => 'post'] as $total => $noun): ?>
    <span data-forum-total="<?= $total ?>"><?= (int) $totals[$total] ?> <?= $noun ?><?= (int) $totals[$total] === 1 ? '' : 's' ?></span>
<?php endforeach; ?>
</p>
<?php if ($on_phone && is_callable($primary_tags ?? null) && $primary_tags() !== []): ?>
<a class="subject-entry" href="/tags#first-primary-tag">Browse by subject</a>
<?php endif; ?>
