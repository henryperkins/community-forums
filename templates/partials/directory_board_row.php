<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * One board on Boards, with its topic previews. A computer prints every fact
 * whole. A phone reads the same words out and prints the one that matters in
 * the order in use, in a few characters at the end of the line (ADR 0077).
 */
$sort = (string) ($directory_sort ?? 'category');
$peek = (int) ($directory_peek ?? 3);
$topics = is_array($board['topics'] ?? null) ? $board['topics'] : [];
$now = time();
$count = static fn (int $n, string $noun): string => $n . ' ' . $noun . ($n === 1 ? '' : 's');
$signalAt = (string) match ($sort) {
    'active' => $board['latest_activity_at'] ?? '',
    'newest' => $board['newest_thread_at'] ?? '',
    default => '',
};
$signal = match ($sort) {
    'active' => relative_datetime($signalAt, $now),
    'newest' => $signalAt === '' ? '' : 'opened ' . relative_datetime($signalAt, $now),
    'unanswered' => (int) ($board['unanswered_count'] ?? 0) > 0 ? (int) $board['unanswered_count'] . ' unanswered' : '',
    'top' => $count((int) ($board['top_commend_count'] ?? 0), 'commend'),
    'solved' => (int) ($board['settled_count'] ?? 0) > 0 ? (int) $board['settled_count'] . ' settled' : '',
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
            <span class="forum-directory__board-name"><?= $e((string) $board['name']) ?></span>
            <?php if (!empty($board['description'])): ?><span class="forum-directory__board-description"><?= $e((string) $board['description']) ?></span><?php endif; ?>
            <span class="forum-directory__board-facts">
                <?php if ($signal !== ''): ?><span class="forum-directory__board-signal"><?= $e(label_text($signal)) ?></span><?php endif; ?>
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
                $when = relative_datetime($at, $now);
                $commends = (int) ($topic['commend_count'] ?? 0);
                $meta = $author['label'] . ' · ' . match ($sort) {
                    'top' => $count($commends, 'commend'),
                    'unanswered' => 'opened ' . $when . ' · no answer',
                    'solved' => ((string) $topic['status'] === 'decision_made' ? 'decision' : 'solved') . ' · ' . $when,
                    'newest' => 'opened ' . $when,
                    default => $when,
                };
                ?>
                <li data-directory-topic="<?= $e((string) $topic['title']) ?>">
                    <span aria-hidden="true"></span>
                    <a href="/t/<?= (int) $topic['thread_id'] ?>-<?= $e((string) $topic['slug']) ?>"><?= $e((string) $topic['title']) ?></a>
                    <span><span class="wide-word"><?= $e($meta) ?></span><span class="phone-label" aria-hidden="true"><?php if ($sort === 'top'): ?><?= $this->partial('partials/icon', ['name' => 'commend-star']) ?><?= $commends ?><?php else: ?><?php if ($sort === 'solved'): ?><?= $this->partial('partials/topic_status_mark', ['status' => (string) $topic['status']]) ?><?php endif; ?><?= $e(short_datetime($at, $now)) ?><?php endif; ?></span></span>
                </li>
            <?php endforeach; ?>
            <?php if ($topics === []): ?><li class="forum-directory__peek-empty"><?= $e($emptyLabel) ?></li><?php endif; ?>
        </ul>
    <?php endif; ?>
</article>
