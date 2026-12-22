<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * Shared topic row presentations.
 *
 *   t                 array   the topic, joined with its board, its author and the viewer's state
 *   presentation      'default' a topic list inside a page
 *                     'discussion' cross-board discovery and tag lists
 *                     'board'   the canonical index at /c/{slug}; activity sits in a right-hand rail
 *                     'inbox'   the personal queue at /inbox; selection, a star toggle and a row menu are slots
 *   show_board        bool    default presentation: name the board in the meta line
 *   show_avatars      bool    render the author's monogram (default true)
 *   read_toggle       bool    board presentation: the gutter marker is a read/unread form
 *   return_to         string  where the row's forms return to
 *   order             string  inbox presentation: 'commended' prints the commend count
 *   tags_here         list    discussion presentation: slugs of the tags the list is about
 *   workflow_enabled  bool    inbox presentation: the row menu offers snooze
 *
 * Topic facts (author, title, status, pinned, locked, replies, last activity) are
 * computed once and read the same in every presentation. Viewer facts (unread,
 * star, assignment, snooze) render in every presentation too: the point of the
 * queue, and a quiet marker on the index.
 */
$presentation = (string) ($presentation ?? 'default');
if (!in_array($presentation, ['default', 'board', 'inbox', 'discussion'], true)) {
    $presentation = 'default';
}
$boardPresentation = $presentation === 'board';
$inboxPresentation = $presentation === 'inbox';
$threadId = (int) $t['id'];
$title = (string) $t['title'];
$topicUrl = '/t/' . $threadId . '-' . (string) $t['slug'];
// Mask the starter's identity when the OP post was made anonymously.
$a = mask_author($t['author_display_name'] ?? null, $t['author_username'] ?? null, $t['author_role'] ?? 'user', !empty($t['op_is_anonymous']), $t['author_avatar_path'] ?? null);
$unread = !empty($t['is_unread']);
$inboxUnread = !empty($t['is_inbox_unread']);
$starred = !empty($t['is_starred']);
$manualSnooze = !empty($t['snoozed_indefinitely']);
$snoozed = \App\Support\InboxSnooze::hidden($t['snoozed_until'] ?? null, $manualSnooze);
$snoozeLabel = $manualSnooze ? 'Until you turn it back on' : ($snoozed ? 'Until ' . human_date($t['snoozed_until']) : '');
$pinned = (int) ($t['is_pinned'] ?? 0) === 1;
$locked = (int) ($t['is_locked'] ?? 0) === 1;
$status = (string) ($t['status'] ?? 'open');
$statusSlug = preg_replace('/[^a-z_]/', '', $status);
$statusChip = match ($status) {
    'open' => null,
    'solved' => ['chip-solved', 'Solved'],
    'needs_answer' => ['chip-needs', 'Needs answer'],
    'decision_made' => ['chip-decision_made', 'Decision'],
    'archived' => ['chip-archived', 'Archived'],
    default => ['chip-' . $statusSlug, ucfirst(str_replace('_', ' ', $status))],
};
$activityAt = (string) (($t['last_post_at'] ?? null) ?: $t['created_at']);
$replyCount = (int) ($t['reply_count'] ?? 0);
$replyNoun = $replyCount === 1 ? 'reply' : 'replies';
// A phone's row keeps room for the count at the end of its last line; four digits need more of it.
$countClass = $replyCount > 999 ? ' has-wide-count' : '';
$boardName = (string) ($t['board_name'] ?? $t['board_slug'] ?? '');
// Pinned and Locked qualify the title, so they ride after it as bare marks,
// named for a screen reader (ADR 0027, ADR 0072). They are siblings of the
// title link, never children: the title alone stays the link's name. One
// group, so a narrow line never parts the pin from the lock.
$titleMarks = ($pinned ? '<span class="thread-mark is-pinned" role="img" aria-label="Pinned" title="Pinned">' . $this->partial('partials/icon', ['name' => 'pin']) . '</span>' : '')
    . ($locked ? '<span class="thread-mark is-locked" role="img" aria-label="Locked" title="Locked">' . $this->partial('partials/icon', ['name' => 'lock']) . '</span>' : '');
$titleMarks = $titleMarks === '' ? '' : '<span class="thread-marks">' . $titleMarks . '</span>';
// A phone's board and Inbox rows have no column for the star, so it follows the
// title there; wider screens keep their own star and hide this one (ADR 0077).
$starMark = $starred
    ? '<span class="thread-star-mark" title="Starred" role="img" aria-label="Starred">' . $this->partial('partials/icon', ['name' => 'commend-star']) . '</span>'
    : '';
if ($presentation === 'discussion'):
    // A signed-in reader with engagement on gets the unread gutter on every row,
    // so read and unread titles share one left edge (unread_enabled). The dot,
    // the heavier title and the jump link mark the same rows the Unread lens lists.
    $rowGutter = !empty($unread_enabled);
    $rowUnread = $rowGutter && $unread;
    $rowClasses = 'discussion-row' . ($rowGutter ? ' has-unread-gutter' : '') . ($rowUnread ? ' is-unread' : '') . $countClass;
    $rowHref = $topicUrl . '?' . http_build_query(($rowUnread ? ['unread' => 1] : []) + ['return' => $return_to]);
    $openedSort = ($sort ?? 'active') === 'newest';
    $rowTime = $openedSort ? (string) $t['created_at'] : $activityAt;
    ?>
<li class="<?= $rowClasses ?>" data-discussion-id="<?= $threadId ?>">
    <div class="discussion-subject">
        <div class="discussion-headline">
            <?php /* No whitespace between the dot and the title: unread and read titles share one left edge.
                     The title and its marks are one item, as on a board and in the Inbox: a phone's row
                     flows its facts in one wrapping line, and the marks stay on the title's last word. */ ?>
            <?php if ($rowUnread): ?><span class="unread-dot" title="Unread" role="img" aria-label="Unread"></span><?php endif; ?><span class="discussion-title-text"><a class="discussion-title" id="discussion-<?= $threadId ?>" href="<?= $e($rowHref) ?>"><?= $e($title) ?></a><?= $titleMarks ?></span>
            <?php /* Only a topic this reader has never opened is new; starring, snoozing or marking unread is not opening. */ ?>
            <?php if ($rowUnread && !empty($t['is_unopened_new'])): ?><span class="chip chip-new">New topic</span><?php endif; ?>
            <?= $this->partial('partials/topic_status_chip', ['status' => $status]) ?>
        </div>
        <div class="discussion-meta">
            <?php /* Who opened the topic, and where, is one item: a phone's row prints "Wren in Field notes" and never
                     parts it (ADR 0077). On a wide screen the group dissolves, the subjects stand between the two, and
                     the board wears its #: with "by" out of sight, the sign tells a board from the author beside it.
                     The author is plain text, not another tab stop; masked when the opening post is anonymous. */ ?>
            <span class="row-who">
                <?php if ($show_board): ?><a class="discussion-board" href="/c/<?= $e($t['board_slug']) ?>"><?php if (($t['board_visibility'] ?? 'public') === 'private'): ?><?= $this->partial('partials/icon', ['name' => 'lock']) ?><span class="sr-only">Private board </span><?php endif; ?><span class="hash">#</span><?= $e($boardName) ?></a><?php endif; ?>
                <span class="discussion-author"><span class="sr-only">by </span><?= $e($a['label']) ?></span>
            </span>
            <?php foreach (array_slice($tags, 0, 2) as $subject): ?>
                <?php
                $subjectKind = \App\Support\TagTaxonomy::normalizeKind($subject['kind'] ?? null);
                $subjectTone = \App\Support\TagTaxonomy::normalizeTone($subject['tone'] ?? null);
                ?>
                <?php /* Every row of a tag's list has that tag, so a phone, which shows one subject, shows the next (ADR 0077). */ ?>
                <a class="discussion-tag" href="/tags/<?= $e(rawurlencode((string) $subject['slug'])) ?>" data-tag-kind="<?= $e($subjectKind) ?>" data-tag-tone="<?= $e($subjectTone) ?>"<?= in_array((string) $subject['slug'], $tags_here ?? [], true) ? ' data-tag-here' : '' ?>>
                    <?php if ($subjectKind === 'primary'): ?>
                        <span class="subject-pill"><span class="primary-tag-dot" aria-hidden="true"></span><span><?= $e($subject['name']) ?></span></span>
                    <?php else: ?>
                        <?= $this->partial('partials/icon', ['name' => 'tag']) ?><span><?= $e($subject['name']) ?></span>
                    <?php endif; ?>
                </a>
            <?php endforeach; ?>
            <?php if (count($tags) > 2): ?><span class="discussion-more-tags">+<?= count($tags) - 2 ?><span class="sr-only"> more tags</span></span><?php endif; ?>
        </div>
        <?php /* "Mark unread from here" returns to this row and answers in it (thread-view audit U9). */ ?>
        <?php if (($flash_target ?? null) === 'topic-row-' . $threadId): ?><?= $this->partial('partials/flash', ['flash_at' => 'topic-row-' . $threadId, 'flash_id' => 'topic-row-feedback-' . $threadId]) ?><?php endif; ?>
    </div>
    <span class="discussion-replies"><?= $this->partial('partials/row_count', ['icon' => 'replies', 'count' => $replyCount, 'noun' => $replyNoun]) ?><?php if ($rowUnread): ?> <a class="discussion-unread-jump" href="<?= $e($rowHref) ?>" aria-label="Jump to first unread in <?= $e($title) ?>">Unread <span aria-hidden="true">→</span></a><?php endif; ?></span>
    <span class="discussion-activity"><?php if ($openedSort): ?><span class="discussion-activity-label">Opened</span> <?php else: ?><span class="sr-only">Last activity </span><?php endif; ?><?= $this->partial('partials/row_time', ['at' => $rowTime]) ?></span>
</li>
<?php return; endif;
$rowClasses = 'thread-row' . ($presentation === 'default' ? '' : ' thread-row-' . $presentation) . $countClass;
if ($unread) { $rowClasses .= ' thread-unread'; }
if ($pinned) { $rowClasses .= ' thread-pinned'; }
if ($locked) { $rowClasses .= ' thread-locked'; }
if ($status !== 'open') { $rowClasses .= ' thread-status-' . $statusSlug; }
$starMarker = $starred
    ? '<span class="thread-star" title="Starred" role="img" aria-label="Starred">' . $this->partial('partials/icon', ['name' => 'commend-star']) . '</span>'
    : '';
// The gutter marker is a real control only for a signed-in reader with
// engagement live; everyone else gets the same glyph, inert.
$readToggle = ($read_toggle ?? false) && $boardPresentation;
$returnTo = (string) ($return_to ?? '');
$canWrite = ($current_user ?? null) !== null && $current_user->isActive();
$excerpt = '';
if ($inboxPresentation) {
    $excerpt = trim(preg_replace('/\s+/', ' ', strip_tags((string) ($t['excerpt_html'] ?? ''))) ?? '');
    $excerpt = mb_strimwidth($excerpt, 0, 180, '…');
}
?>
<li class="<?= $rowClasses ?>"<?php if ($inboxPresentation): ?> data-inbox-row data-thread-id="<?= $threadId ?>" data-inbox-unread="<?= $inboxUnread ? '1' : '0' ?>" data-inbox-starred="<?= $starred ? '1' : '0' ?>" data-board-slug="<?= $e($t['board_slug']) ?>"<?php elseif ($inboxUnread): ?> data-inbox-unread="1"<?php endif; ?>>
    <?php if ($inboxPresentation): ?>
        <label class="thread-row-select">
            <input id="inbox-select-<?= $threadId ?>" type="checkbox" name="thread_ids[]" value="<?= $threadId ?>" form="inbox-bulk-form" data-inbox-select aria-label="Select <?= $e($title) ?>"<?= !empty($selected) ? ' checked' : '' ?>>
        </label>
    <?php endif; ?>
    <?php if ($boardPresentation): ?>
        <?php /* The gutter is emitted read or unread, so every row shares one left edge. */ ?>
        <span class="unread-slot">
            <?php if ($readToggle): ?>
                <form class="unread-form" method="post" action="/t/<?= $threadId ?>/read">
                    <?= $this->csrfField() ?>
                    <input type="hidden" name="state" value="<?= $unread ? 'read' : 'unread' ?>">
                    <?php if ($returnTo !== ''): ?><input type="hidden" name="return" value="<?= $e($returnTo) ?>"><?php endif; ?>
                    <button class="unread-toggle" type="submit" title="<?= $unread ? 'Unread — mark as read' : 'Read — mark as unread' ?>" aria-label="<?= $unread ? 'Unread. Mark as read.' : 'Read. Mark as unread.' ?>">
                        <span class="<?= $unread ? 'unread-dot' : 'unread-ring' ?>" aria-hidden="true"></span>
                    </button>
                </form>
            <?php elseif ($unread): ?>
                <span class="unread-dot" title="Unread" role="img" aria-label="Unread"></span>
            <?php endif; ?>
        </span>
    <?php elseif ($inboxPresentation): ?>
        <span class="unread-slot"><?php if ($unread): ?><span class="unread-dot" title="Unread" role="img" aria-label="Unread"></span><?php endif; ?></span>
    <?php elseif ($unread): ?>
        <span class="unread-dot" title="Unread" role="img" aria-label="Unread"></span>
    <?php endif; ?>
    <?php if ($show_avatars ?? true): ?><?= $this->partial('partials/monogram', ['name' => $a['mono_name'], 'username' => $a['mono_seed'], 'avatar_path' => $a['avatar_path']]) ?><?php endif; ?>
    <div class="thread-row-main">
        <?php if ($boardPresentation): ?>
            <span class="thread-title-line">
                <?php $boardQuery = ($unread ? ['unread' => 1] : []) + ['from_board' => (int) $board['id'], 'board_page' => (int) $board_page]; ?>
                <a class="thread-title" tabindex="0" id="board-topic-<?= $threadId ?>" href="<?= $e($topicUrl . '?' . http_build_query($boardQuery)) ?>"><?= $e($title) ?></a>
                <?php /* Siblings of the anchor, never children: the title alone is the
                         link's accessible name, and specs match it exactly. Pinned and
                         Locked are marks on the title; status has its own column. */ ?>
                <?= $titleMarks ?><?= $starMark ?>
            </span>
            <?php if (!empty($tags)): ?>
                <span class="board-topic-tags">
                    <?php foreach (array_slice($tags, 0, 2) as $subject): ?>
                        <?php
                        $subjectKind = \App\Support\TagTaxonomy::normalizeKind($subject['kind'] ?? null);
                        $subjectTone = \App\Support\TagTaxonomy::normalizeTone($subject['tone'] ?? null);
                        ?>
                        <a href="/tags/<?= $e(rawurlencode((string) $subject['slug'])) ?>" data-tag-kind="<?= $e($subjectKind) ?>" data-tag-tone="<?= $e($subjectTone) ?>"><?php if ($subjectKind === 'primary'): ?><span class="primary-tag-dot" aria-hidden="true"></span><?php endif; ?><?= $e($subject['name']) ?></a>
                    <?php endforeach; ?>
                </span>
            <?php endif; ?>
        <?php elseif ($inboxPresentation): ?>
            <div class="thread-title-line">
                <?php /* The title and its marks are one item of the line, so Pinned and
                         Locked follow the title's last word as they do on every list. */ ?>
                <span class="thread-title-text"><a class="thread-title" href="<?= $e($topicUrl) ?>" data-inbox-preview-url="/inbox/preview/<?= $threadId ?>"><?= $e($title) ?></a><?= $titleMarks ?><?= $starMark ?></span>
                <?php
                /* The pills say why the topic is here, then its status; a starred
                   topic has no reason pill, because the star at the row's end says it. */
                $rowPills = $this->partial('partials/inbox_reason', [
                    'kind' => (string) ($t['for_you_reason_kind'] ?? ''),
                    'label' => (string) ($t['for_you_reason'] ?? ''),
                    'direct' => !empty($t['for_you_reason_direct']),
                ]) . $this->partial('partials/topic_status_chip', ['status' => $status]);
                ?>
                <?php if (trim($rowPills) !== ''): ?><span class="thread-row-chips"><?= $rowPills ?></span><?php endif; ?>
            </div>
            <?php if ($excerpt !== ''): ?><p class="thread-snippet"><?= $e($excerpt) ?></p><?php endif; ?>
        <?php else: ?>
            <div class="thread-row-chips">
                <?php if ($pinned): ?><span class="chip chip-pinned">Pinned</span><?php endif; ?>
                <?php if ($statusChip !== null): ?><span class="chip <?= $e($statusChip[0]) ?>"><?= $e($statusChip[1]) ?></span><?php endif; ?>
                <?php if ($locked): ?><span class="chip chip-locked">Locked</span><?php endif; ?>
            </div>
            <a class="thread-title" href="<?= $e($topicUrl) ?><?= $unread ? '?unread=1' : '' ?>"><?= $e($title) ?></a>
        <?php endif; ?>
        <span class="thread-meta">
            <?php if ($boardPresentation): ?>
                <?php /* "by" is for a screen reader; the name alone reads as the author in sight. */ ?>
                <span class="row-who"><span class="thread-meta-author"><span class="sr-only">by </span><?= $e($a['label']) ?></span></span>
                <?php if (!empty($t['assigned_username'])): ?><span class="thread-meta-aside">assigned to @<?= $e($t['assigned_username']) ?></span><?php endif; ?>
                <?php /* The day, not the minute: a snooze is a date you are waiting on. */ ?>
                <?php if ($snoozed): ?><span class="thread-meta-aside"><?= $e($snoozeLabel) ?></span><?php endif; ?>
            <?php elseif ($inboxPresentation): ?>
                <?php /* "by" is for a screen reader; the replies noun and the long time are too.
                         The count and the time are one fact, so a wrapping line keeps them together. */ ?>
                <span class="row-who">
                    <a class="thread-meta-board" href="/c/<?= $e($t['board_slug']) ?>"><span class="hash">#</span><?= $e($boardName) ?></a>
                    <span class="thread-meta-author"><span class="sr-only">by </span><?= $e($a['label']) ?></span>
                </span>
                <span class="thread-meta-activity"><?= $this->partial('partials/row_count', ['icon' => 'replies', 'count' => $replyCount, 'noun' => $replyNoun]) ?><?= $this->partial('partials/row_time', ['at' => $activityAt]) ?></span>
                <?php if (($order ?? 'active') === 'commended' && (int) ($t['commend_count'] ?? 0) > 0): ?><span class="thread-meta-commends" title="Commends"><?= $this->partial('partials/icon', ['name' => 'commend-star']) ?><?= $e(number_format((int) $t['commend_count'])) ?></span><?php endif; ?>
                <?php if (!empty($t['assigned_username'])): ?><span class="thread-meta-aside">assigned to @<?= $e($t['assigned_username']) ?></span><?php endif; ?>
                <?php if ($snoozed): ?><span class="thread-meta-aside"><?= $e($snoozeLabel) ?></span><?php endif; ?>
            <?php else: ?>
                <?php if (($show_board ?? false) && !empty($t['board_slug'])): ?><a class="thread-board" href="/c/<?= $e($t['board_slug']) ?>"><span class="hash">#</span><?= $e($boardName) ?></a> · <?php endif; ?>
                by <?= $e($a['label']) ?>
                · <?= $replyCount ?> <?= $replyNoun ?>
                · <time datetime="<?= $e(iso_datetime($activityAt)) ?>" title="<?= $e(human_datetime($activityAt)) ?>"><?= $e(relative_datetime($activityAt)) ?></time>
                <?php if (!empty($t['assigned_username'])): ?>
                    · assigned to @<?= $e($t['assigned_username']) ?>
                <?php endif; ?>
                <?php if ($snoozed): ?>
                    · <?= $e($snoozeLabel) ?>
                <?php endif; ?>
            <?php endif; ?>
        </span>
        <?php if ($boardPresentation && ($flash_target ?? null) === 'topic-row-' . $threadId): ?><?= $this->partial('partials/flash', ['flash_at' => 'topic-row-' . $threadId, 'flash_id' => 'topic-row-feedback-' . $threadId]) ?><?php endif; ?>
    </div>
    <?php if ($boardPresentation): ?>
        <?php /* The status column is emitted whether or not there is a status, so
                 the activity column never shifts between rows. */ ?>
        <span class="thread-row-status"><?= $this->partial('partials/topic_status_chip', ['status' => $status]) ?></span>
        <?php /* How much, then when: the replies mark and the number, then a short
                 stamp. The long time is read out and the exact instant is on the
                 element; a column is read by comparing its rows. */ ?>
        <div class="thread-row-activity">
            <?= $this->partial('partials/row_count', ['icon' => 'replies', 'count' => $replyCount, 'noun' => $replyNoun]) ?>
            <?= $this->partial('partials/row_time', ['at' => $activityAt]) ?>
        </div>
        <?php /* A reserved cell, so a starred row is the same width as its neighbours. */ ?>
        <span class="thread-row-star"><?= $starMarker ?></span>
    <?php elseif ($inboxPresentation): ?>
        <?php if ($canWrite): ?>
            <?= $this->partial('partials/star_toggle', [
                'thread_id' => $threadId,
                'starred' => $starred,
                'return_to' => $returnTo,
                'variant' => 'icon',
                'topic_title' => $title,
                'inbox_action' => true,
                'form_class' => 'thread-row-star',
            ]) ?>
        <?php else: ?>
            <span class="thread-row-star"><?= $starMarker ?></span>
        <?php endif; ?>
        <details class="thread-row-menu" data-inbox-row-menu>
            <summary aria-label="More actions for <?= $e($title) ?>"><?= $this->partial('partials/icon', ['name' => 'more-horizontal']) ?></summary>
            <div class="thread-row-menu-panel">
                <form method="post" action="/t/<?= $threadId ?>/read" data-inbox-action="read">
                    <?= $this->csrfField() ?>
                    <input type="hidden" name="return" value="<?= $e($returnTo) ?>">
                    <input type="hidden" name="state" value="<?= $unread ? 'read' : 'unread' ?>">
                    <?php // Each action leads with its mark (ADR 0072). The toggle carries both states' marks and shows one, so app.js can switch it when a preview marks the topic read. ?>
                    <button type="submit"><span class="label-mark" data-read-mark="read"<?= $unread ? '' : ' hidden' ?>><?= $this->partial('partials/icon', ['name' => 'mark-read']) ?></span><span class="label-mark" data-read-mark="unread"<?= $unread ? ' hidden' : '' ?>><?= $this->partial('partials/icon', ['name' => 'unread']) ?></span><span data-read-label><?= $unread ? 'Mark read' : 'Mark unread' ?></span></button>
                </form>
                <?php /* A phone's row has no star button, so the star is an action here (ADR 0077). Wider screens
                         hide this one. It carries no shortcut hook: s belongs to the button beside the title. */ ?>
                <?php if ($canWrite): ?>
                    <form class="thread-row-menu-star" method="post" action="/t/<?= $threadId ?>/star">
                        <?= $this->csrfField() ?>
                        <input type="hidden" name="return" value="<?= $e($returnTo) ?>">
                        <input type="hidden" name="starred" value="<?= $starred ? '0' : '1' ?>">
                        <button type="submit"><?= $this->partial('partials/icon', ['name' => 'commend-star', 'class' => 'label-mark' . ($starred ? '' : ' is-outline')]) ?><span><?= $starred ? 'Unstar' : 'Star' ?></span></button>
                    </form>
                <?php endif; ?>
                <?php if (!empty($workflow_enabled) && $canWrite): ?>
                    <div class="inbox-menu-divider"></div>
                        <form method="post" action="/t/<?= $threadId ?>/snooze" data-inbox-action="snooze" data-inbox-snooze="tomorrow">
                            <?= $this->csrfField() ?>
                            <input type="hidden" name="return" value="<?= $e($returnTo) ?>">
                            <input type="hidden" name="until" value="tomorrow">
                            <button type="submit"><?= $this->partial('partials/icon', ['name' => 'snooze', 'class' => 'label-mark']) ?><span>Til tomorrow</span></button>
                        </form>
                    <div class="inbox-menu-divider"></div>
                    <?= $this->partial('partials/inbox_visibility', ['thread_id' => $threadId, 'hidden' => $snoozed, 'return_to' => $returnTo, 'mark' => true]) ?>
                <?php endif; ?>
            </div>
        </details>
    <?php else: ?>
        <?= $starMarker ?>
    <?php endif; ?>
</li>
