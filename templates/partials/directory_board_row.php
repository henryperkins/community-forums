<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * One board on Boards, with its topic previews: a line for the board and one for
 * each topic. The words are whole for whoever hears them; the eye gets the fact
 * that matters in the order in use, in a few characters at the end of the line
 * (ADRs 0077, 0078).
 */
$sort = (string) ($directory_sort ?? 'category');
$peek = (int) ($directory_peek ?? 3);
$topics = is_array($board['topics'] ?? null) ? $board['topics'] : [];
$now = time();
$count = static fn (int $n, string $noun): string => number_format($n) . ' ' . $noun . ($n === 1 ? '' : 's');
$signalAt = (string) match ($sort) {
    'active' => $board['latest_activity_at'] ?? '',
    'newest' => $board['newest_thread_at'] ?? '',
    default => '',
};
$signal = match ($sort) {
    'active' => relative_datetime($signalAt, $now),
    'newest' => $signalAt === '' ? '' : 'opened ' . relative_datetime($signalAt, $now),
    'unanswered' => (int) ($board['unanswered_count'] ?? 0) > 0 ? number_format((int) $board['unanswered_count']) . ' unanswered' : '',
    'top' => $count((int) ($board['top_commend_count'] ?? 0), 'commend'),
    'solved' => (int) ($board['settled_count'] ?? 0) > 0 ? number_format((int) $board['settled_count']) . ' settled' : '',
    default => '',
};
$emptyLabel = match ($sort) {
    'unanswered' => 'Every topic here has an answer.',
    'solved' => 'Nothing settled here yet.',
    default => 'No topics yet.',
};
?>
<article class="forum-directory__board" data-directory-board="<?= $e((string) $board['slug']) ?>">
    <div class="forum-directory__board-row" data-brow>
        <a href="/c/<?= $e((string) $board['slug']) ?>">
            <span class="forum-directory__board-head"><span class="forum-directory__board-name"><?= $e((string) $board['name']) ?></span>
                <?php if (($board['visibility'] ?? '') === 'private'): ?>
                    <span class="forum-directory__access wide-word"><?= $this->partial('partials/icon', ['name' => 'lock']) ?>Private</span>
                <?php endif; ?>
                <?php if (!empty($board['is_archived'])): ?>
                    <span class="forum-directory__access wide-word"><?= $this->partial('partials/icon', ['name' => 'archived']) ?>Archived</span>
                <?php elseif (in_array($board['post_min_role'] ?? '', ['admin', 'moderator'], true)): ?>
                    <span class="forum-directory__access wide-word"><?= $this->partial('partials/icon', ['name' => 'shield']) ?><?= $board['post_min_role'] === 'admin' ? 'Only admins can post' : 'Only staff can post' ?></span>
                <?php endif; ?>
                <?php if (!empty($board['description'])): ?><span class="forum-directory__board-description"><?= $e((string) $board['description']) ?></span><?php endif; ?>
            </span>
            <span class="forum-directory__board-facts">
                <?php if ($signal !== ''): ?><span class="forum-directory__board-signal<?= $signalAt !== '' && $topics !== [] ? ' sr-only' : '' ?>"><?= $e(label_text($signal)) ?></span><?php endif; ?>
                <?php if ($signalAt !== ''): ?><span class="phone-label" aria-hidden="true"><?= $e(short_datetime($signalAt, $now)) ?></span><?php endif; ?>
                <span class="forum-directory__board-counts"><?= $e($count((int) $board['thread_count'], 'topic')) ?><span class="wide-word"> · <?= $e($count((int) $board['post_count'], 'post')) ?></span></span>
            </span>
        </a>
    </div>
    <?php if ($peek > 0): ?>
        <ul class="forum-directory__peek" data-directory-peek>
            <?php foreach ($topics as $topic): ?>
                <?php
                $author = mask_author(
                    $topic['author_display_name'] ?? null,
                    $topic['author_username'] ?? null,
                    $topic['author_role'] ?? 'user',
                    (int) ($topic['op_is_anonymous'] ?? 0) === 1,
                );
                $at = (string) match ($sort) {
                    'unanswered', 'newest' => $topic['created_at'],
                    'solved' => $topic['status_changed_at'] ?? $topic['last_post_at'],
                    default => $topic['last_post_at'],
                };
                $settled = $sort === 'solved' ? (string) $topic['status'] : '';
                $before = match (true) {
                    $sort === 'newest', $sort === 'unanswered' => 'opened ',
                    $settled !== '' => ($settled === 'decision_made' ? 'decision' : 'solved') . ' · ',
                    default => '',
                };
                $commends = (int) ($topic['commend_count'] ?? 0);
                $fact = $sort === 'top'
                    ? $this->partial('partials/row_count', ['icon' => 'commend-star', 'count' => $commends, 'noun' => $commends === 1 ? 'commend' : 'commends'])
                    : ($settled === '' ? '' : $this->partial('partials/topic_status_mark', ['status' => $settled])) . $this->partial('partials/row_time', ['at' => $at]);
                ?>
                <li data-directory-topic="<?= $e((string) $topic['title']) ?>">
                    <a href="/t/<?= (int) $topic['thread_id'] ?>-<?= $e((string) $topic['slug']) ?>"><?= $e((string) $topic['title']) ?></a>
                    <span class="forum-directory__peek-facts"><span class="forum-directory__peek-who wide-word"><?= $e($author['label']) ?></span><span class="sr-only"> · <?= $before ?></span><?= $fact ?><?php if ($sort === 'unanswered'): ?><span class="sr-only"> · no answer</span><?php endif; ?></span>
                </li>
            <?php endforeach; ?>
            <?php if ($topics === []): ?><li class="forum-directory__peek-empty"><?= $e($emptyLabel) ?></li><?php endif; ?>
        </ul>
    <?php endif; ?>
</article>
