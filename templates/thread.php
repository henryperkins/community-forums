<?php /** @var \App\Core\View $this */ ?>
<?php
$this->layout('layout');
$this->section('title', $thread['title']);
$this->section('route', 'thread');
// "Skip to reply" (thread-view audit U6) leads to the reply box, which
// partials/composer names composer-body-reply-thread-{id}, when there is one.
if (!empty($can_reply)) {
    $this->section('skip_to_reply', 'composer-body-reply-thread-' . (int) $thread['id']);
}
// SEO (P3-10): canonical URL + description for public threads; threads in a
// private/hidden board are excluded from indexing (defence in depth — the read
// gate already blocks crawlers).
$threadUrl = '/t/' . (int) $thread['id'] . '-' . rawurlencode((string) $thread['slug']);
$this->section('canonical', $threadUrl);
$boardOrigin = $board_origin ?? [];
$readingOrigin = $boardOrigin + (!empty($discussion_return) ? ['return' => $discussion_return] : []);
$threadPageUrl = $threadUrl . '?' . http_build_query(['page' => max(1, (int) $page)] + $readingOrigin);
$boardUrl = '/c/' . rawurlencode((string) $thread['board_slug']);
if ($boardOrigin) {
    $boardUrl .= '?page=' . $boardOrigin['board_page'] . '#board-topic-' . (int) $thread['id'];
}
$this->section('page_url', $page > 1 || $readingOrigin ? $threadPageUrl : $threadUrl);
// Where a post menu's "Mark unread from here" (thread-view audit U9) sends the
// reader: back to the list they came from, as the head's back links do, since
// staying on the topic would read it again.
$listReturn = !empty($discussion_return)
    ? $discussion_return . '#discussion-' . (int) $thread['id']
    : $boardUrl . ($boardOrigin ? '' : '#board-topic-' . (int) $thread['id']);
$hiddenFromInbox = ($workflow_on ?? false) && \App\Support\InboxSnooze::hidden($my_snooze ?? null, !empty($my_snooze_indefinitely));
$inboxVisibilityLabel = !empty($my_snooze_indefinitely) ? 'Until you turn it back on' : 'Until ' . human_date($my_snooze ?? null);
$this->section('og_type', 'article');
$this->section('description', mb_strimwidth(preg_replace('/\s+/', ' ', (string) $thread['title']) ?? '', 0, 160, '…'));
if (($thread['board_visibility'] ?? 'public') !== 'public') {
    $this->section('robots', 'noindex, nofollow');
}
// One expression, two consumers: the Topic tools drawer's Living Brief section
// and the memory slot below. The drawer's only content is an anchor into markup
// that the slot alone renders, so the two must not be able to drift apart.
$canCurateMemory = $current_user !== null && !empty($can_write) && !empty($can_curate_memory);
// Star and Watch are the reader's own controls and live in the topic head at
// every width (thread-view audit U1). The drawer keeps the topic's tools.
$headControls = [
    'star' => ($engagement ?? false) && $current_user !== null && !empty($can_write),
    'watch' => $current_user !== null && (($notifications_on ?? false) || (!empty($can_write) && ($workflow_on ?? false))),
];
$headFeedbackId = 'topic-head-feedback-' . (int) $thread['id'];
$topicToolSections = [
    'standing' => $current_user !== null && ($workflow_on ?? false),
    'tags' => $current_user !== null && ($tags_on ?? false) && (!empty($thread_tags) || !empty($can_edit_tags)),
    'memory' => $canCurateMemory,
    'management' => $current_user !== null && !empty($can_write) && (
        !empty($can_self_assign) || !empty($can_staff_assign) || !empty($assignment)
        || (!empty($can_mark_solved) && !empty($accepted_post_id)) || !empty($can_pin) || !empty($can_lock)
        || !empty($can_create_poll) || !empty($poll['can_close']) || !empty($can_split_merge)
        || !empty($assignment_error) || (!empty($can_move) && !empty($move_boards)) || !empty($move_error) || !empty($poll_errors) || !empty($management_error)
    ),
];
$hasTopicTools = in_array(true, $topicToolSections, true);
$status = ($workflow_on ?? false)
    ? (string) ($thread['status'] ?? 'open')
    : (($accepted_post_id ?? null) !== null ? 'solved' : null);
$statusLabel = $status !== null ? ($status_labels[$status] ?? label_text($status)) : null;
// A locked topic says so once (thread-view audit U10): one sentence follows
// the head's facts and takes the reply box's place, and a status that asks for
// replies ("Open", "Needs answer") is not shown beside the Locked chip. A
// settled status still says how the topic ended.
$topicLocked = (int) $thread['is_locked'] === 1;
// A member who cannot moderate the board is told what still works there
// (ThreadController's lock_notice, owner decision 2).
$lockSentence = $lock_notice ?? 'This topic is locked. It is not accepting replies.';
$showStatusChip = $status !== null && !($topicLocked && in_array($status, ['open', 'needs_answer'], true));
// The standing chips lead the facts under the title. Precomputed here rather
// than tested with :empty, because the group's markup carries whitespace even
// when every chip is conditional-false and :empty would never match.
$hasStandingChips = (int) $thread['is_pinned'] === 1 || (int) $thread['is_locked'] === 1 || $status !== null || !empty($accepted_answer_url);
// The reading context every topic tool posts back, so a rejected save returns
// to this page of the topic and to where the reader came from.
$contextFields = $this->partial('partials/thread_tool_context', [
    'page' => $page, 'board_origin' => $boardOrigin, 'discussion_return' => $discussion_return ?? '',
]);
// Related topics are ONE row, after the stream, whether they came from the
// brief's own overlay or the deterministic fallback — the design has a single
// `Related` rail and no cards inside the brief (ThreadView.dc.html:659).
$relatedTopics = !empty($living_brief_related) ? $living_brief_related : ($related_fallback ?? []);
// A topic has no title row over it (ADRs 0077, 0078). The head starts with the
// way back instead, named after where it leads: the list the topic was opened
// from, or its board. When that is not the board, the byline names the board.
$backUrl = $boardUrl;
$backName = (string) $thread['board_name'];
$openedElsewhere = !empty($discussion_return);
if ($openedElsewhere) {
    $backUrl = $discussion_return . '#discussion-' . (int) $thread['id'];
    $backTag = str_starts_with($discussion_return, '/tags/') ? substr(explode('?', $discussion_return, 2)[0], strlen('/tags/')) : null;
    $backName = $backTag === null ? 'Discussions' : (array_column($thread_tags ?? [], 'name', 'slug')[$backTag] ?? 'Subjects');
}
?>
<article class="thread thread-conversation thread-study" data-thread-study data-thread-id="<?= (int) $thread['id'] ?>">
    <div class="thread-scroll">
    <header class="thread-head thread-study-head">
        <a class="phone-back" href="<?= $e($backUrl) ?>"><?= $this->partial('partials/icon', ['name' => 'chevron-left']) ?><span><span class="sr-only">Back to </span><?= $e($backName) ?></span></a>
        <?php /* One row, one order, at every width: Star, Watch, Topic tools
                 (thread-view audit U1), beside the way back. Star and Watch are
                 the reader's own settings and each has this one home; the drawer
                 keeps the topic's tools. A phone draws the three as marks and
                 keeps their words for assistive technology (ADR 0077). A computer
                 draws the words too, and only the shorter "Tools" (ADR 0078). */ ?>
        <?php if ($headControls['star'] || $headControls['watch'] || $hasTopicTools): ?>
        <div class="thread-facts-actions">
        <?php if ($headControls['star']): ?>
            <?= $this->partial('partials/star_toggle', [
                'thread_id' => (int) $thread['id'],
                'starred' => $is_starred ?? false,
                'return_to' => $threadPageUrl . '#' . $headFeedbackId,
                'form_id' => 'topic-star-' . (int) $thread['id'],
                'in_place' => true,
            ]) ?>
        <?php endif; ?>
        <?php if ($headControls['watch']): ?>
            <?= $this->partial('partials/thread_watch', [
                'thread' => $thread,
                'subscription' => $subscription,
                'subscription_errors' => $subscription_errors ?? [],
                'subscription_old' => $subscription_old ?? [],
                'thread_page_url' => $threadPageUrl,
                'context_fields' => $contextFields,
                'notifications_on' => $notifications_on ?? false,
                'workflow_on' => $workflow_on ?? false,
                'can_write' => $can_write ?? false,
                'my_snooze' => $my_snooze ?? null,
                'my_snooze_indefinitely' => $my_snooze_indefinitely ?? false,
            ]) ?>
        <?php endif; ?>
        <?php if ($hasTopicTools): ?>
            <a class="topic-tools-open" data-topic-tools-fallback href="#topic-tools-<?= (int) $thread['id'] ?>"><?= $this->partial('partials/icon', ['name' => 'settings']) ?><span class="topic-tools-label">Topic tools</span> <span class="wide-label" aria-hidden="true">Tools</span></a>
            <button type="button" class="topic-tools-open" data-topic-tools-open hidden aria-controls="topic-tools-<?= (int) $thread['id'] ?>" aria-expanded="false"><?= $this->partial('partials/icon', ['name' => 'settings']) ?><span class="topic-tools-label">Topic tools</span> <span class="wide-label" aria-hidden="true">Tools</span></button>
        <?php endif; ?>
        </div>
        <?php endif; ?>
        <h1 class="thread-study-title" id="thread-title-<?= (int) $thread['id'] ?>" tabindex="-1"><?= $e($thread['title']) ?></h1>
        <div class="thread-facts">
        <?php /* One wrapping line of facts: the state the topic is in, with the way to
                 its answer; its subject and tags; who opened it, when, how many replied
                 and who took part. It is printed in the order it is drawn, so what is
                 read out and what Tab reaches follow the eye (ADR 0078).
                 The standing chips stay out of the title: an <h1> holding three
                 conditional chips announces itself as "Pinned Locked Solved Where should
                 ratified decisions live…" to anything that reads the page aloud. Same
                 rule the board row already follows for Pinned/Locked. Each chip is its
                 word led by its mark (ADR 0072). The status chip and the Topic tools
                 drawer state one status with one word and one mark, drawn from
                 partials/topic_status_mark; a second label for one status is the defect. */ ?>
        <?php if ($hasStandingChips): ?>
        <div class="thread-study-chips">
            <?php if ((int) $thread['is_pinned'] === 1): ?><span class="thread-state-chip is-pinned"><?= $this->partial('partials/icon', ['name' => 'pin']) ?>Pinned</span><?php endif; ?>
            <?php if ($topicLocked): ?><span class="thread-state-chip is-locked"><?= $this->partial('partials/icon', ['name' => 'lock']) ?>Locked</span><?php endif; ?>
            <?php if ($showStatusChip): ?><span class="thread-status-chip is-<?= $e($status) ?>" data-thread-status="<?= $e($status) ?>"><?= $this->partial('partials/topic_status_mark', ['status' => $status]) ?><?= $e($statusLabel) ?></span><?php endif; ?>
            <?php if (!empty($accepted_answer_url)): ?><a class="thread-answer-link" href="<?= $e($accepted_answer_url) ?>">View answer</a><?php endif; ?>
        </div>
        <?php endif; ?>
        <?php
        // "Opened by" byline on every page (thread-view audit U18). ThreadController
        // reads the opening post's anonymity, so an anonymous opener is never named;
        // null (no live opening post) leaves the name out.
        $opAnon = $op_is_anonymous ?? null;
        $byReplies = (int) ($thread['reply_count'] ?? 0);
        $boardLink = '<a href="' . $e($boardUrl) . '">' . $e($thread['board_name']) . '</a>';
        ?>
        <div class="thread-facts-identity">
        <?php if (!empty($thread_tags)): ?><?= $this->partial('partials/thread_tags', ['thread_tags' => $thread_tags, 'class' => 'wide-only']) ?><?php endif; ?>
        <p class="thread-byline"><?php if ($opAnon !== null): $ba = mask_author($thread['author_display_name'] ?? null, $thread['author_username'] ?? null, 'user', $opAnon); ?><span class="sr-only">Opened by </span><?= $e($ba['label']) ?><?php if ($openedElsewhere): ?><span class="thread-byline-board"> in <?= $boardLink ?></span><?php endif; ?> · <?php elseif ($openedElsewhere): ?><span class="thread-byline-board"><?= $boardLink ?> · </span><?php endif; ?><?php if (($thread['created_at'] ?? '') !== ''): ?><time datetime="<?= $e(iso_datetime($thread['created_at'])) ?>" title="<?= $e(human_datetime($thread['created_at'])) ?>"><?= $e(gmdate('M j', strtotime((string) $thread['created_at'] . ' UTC') ?: 0)) ?></time> · <?php endif; ?><?= $this->partial('partials/row_count', ['icon' => 'replies', 'count' => $byReplies, 'noun' => $byReplies === 1 ? 'reply' : 'replies']) ?><?php if ($hiddenFromInbox): ?> · <?= $e($inboxVisibilityLabel) ?><?php endif; ?></p>
        <?php // Participant avatar stack (§5.1): distinct non-anonymous authors, +N overflow. Its
              // summary, like the byline's reply count, is a mark and a number, and it ends with the
              // set's chevron in place of the browser's triangle, turned down when open (ADR 0072).
              // On a computer the faces themselves end the line (app.js opens it there). ?>
        <?php if (($participant_count ?? 0) >= 2 && !empty($participants)): ?>
            <div class="thread-disclosure-wrap">
                <details class="thread-participants-rule">
                    <summary><?= $this->partial('partials/row_count', ['icon' => 'users', 'count' => (int) $participant_count, 'noun' => 'participants']) ?><?= $this->partial('partials/icon', ['name' => 'chevron-right', 'class' => 'disclosure-chevron']) ?></summary>
                    <ul class="thread-participants" aria-label="Participants">
                        <?php foreach ($participants as $pp): ?>
                            <?php $pa = mask_author($pp['author_display_name'] ?? null, $pp['author_username'] ?? null, $pp['author_role'] ?? 'user', false, $pp['author_avatar_path'] ?? null); ?>
                            <li class="participant" title="<?= $e($pa['label']) ?>"><?= $this->partial('partials/monogram', ['name' => $pa['mono_name'], 'username' => $pa['mono_seed'], 'avatar_path' => $pa['avatar_path']]) ?><span class="participant-name"><?= $e($pa['label']) ?></span></li>
                        <?php endforeach; ?>
                        <?php $shownParticipants = count($participants); if ((int) ($participant_count ?? 0) > $shownParticipants): ?>
                            <li class="participant-more">+<?= (int) $participant_count - $shownParticipants ?></li>
                        <?php endif; ?>
                    </ul>
                </details>
            </div>
        <?php endif; ?>
        </div>
        <?php // A visitor has no Topic tools, which hold a member's copy of this. ?>
        <?php if ($current_user === null && !empty($status_history)): ?>
            <div class="thread-disclosure-wrap"><?= $this->partial('partials/thread_status_history', compact('status_history', 'status_labels')) ?></div>
        <?php endif; ?>
        </div>
        <?php if ($topicLocked): ?>
            <p class="thread-lock-notice"><?= $this->partial('partials/icon', ['name' => 'lock']) ?><span><?= $e($lockSentence) ?></span></p>
        <?php endif; ?>
        <?php /* What Star, Watch and Inbox visibility did is said here, beside
                 them. The empty status region is in the page from the start so
                 a star toggled in place is announced. */ ?>
        <?php if ($headControls['star'] || $headControls['watch']): ?>
            <?= $this->partial('partials/flash', ['flash_at' => $headFeedbackId, 'flash_id' => $headFeedbackId]) ?>
            <span class="sr-only" role="status" data-thread-head-status></span>
        <?php endif; ?>
        <?php /* Where the reader is in a long topic, and the way to the first reply
                 they have not read (thread-view audit U5). Page 1 of a topic with
                 nothing new to jump to needs neither. */ ?>
        <?php $jumpToUnread = $jump_to_unread ?? null; ?>
        <?php if ((int) $pages > 1 && ((int) $page > 1 || $jumpToUnread !== null)): ?>
            <p class="thread-position"><span>Page <?= (int) $page ?> of <?= (int) $pages ?></span><?php if ($jumpToUnread !== null): ?><a class="thread-position-jump" href="<?= $e($jumpToUnread) ?>">Jump to first unread</a><?php endif; ?></p>
        <?php endif; ?>
    </header>
    <?php if (!empty($thread['board_is_archived'])): ?>
        <p class="joinbar">This board is archived. You can still read this topic.</p>
    <?php endif; ?>
    <?php
    /* Topic tools and the split/merge disclosure belong to the topic head, ahead
       of the stream and sticky reply dock. They stay SIBLINGS here: nesting the
       restructure markup inside [data-topic-tools]
       would make app.js hide the dialog's own ancestor when opening it. */
    ?>
    <?= $this->partial('partials/thread_tools', [
        'thread' => $thread,
        'topic_tool_sections' => $topicToolSections,
        'thread_page_url' => $threadPageUrl,
        'page' => $page,
        'reading_origin' => $readingOrigin,
        'context_fields' => $contextFields,
        'workflow_on' => $workflow_on,
        'is_staff' => !empty($can_pin) || !empty($can_lock) || !empty($can_split_merge) || !empty($can_move),
        'can_write' => $can_write,
        'can_change_statuses' => $can_change_statuses,
        'status_labels' => $status_labels,
        'status_history' => $status_history,
        'tags_on' => $tags_on,
        'thread_tags' => $thread_tags,
        'all_tags' => $all_tags,
        'can_edit_tags' => $can_edit_tags,
        'tags_error' => $tags_error ?? '',
        'tags_old' => $tags_old ?? null,
        'assignment' => $assignment,
        'assignment_error' => $assignment_error ?? '',
        'assignment_old' => $assignment_old ?? '',
        'status_error' => $status_error ?? '',
        'status_reason' => $status_reason ?? '',
        'can_self_assign' => $can_self_assign,
        'can_staff_assign' => $can_staff_assign,
        'can_unassign' => $can_unassign,
        'accepted_post_id' => $accepted_post_id,
        'can_mark_solved' => $can_mark_solved,
        'can_pin' => $can_pin,
        'can_lock' => $can_lock,
        'poll' => $poll,
        'poll_errors' => $poll_errors ?? [],
        'poll_old' => $poll_old ?? [],
        'can_create_poll' => $can_create_poll,
        'can_split_merge' => $can_split_merge,
        'can_move' => $can_move,
        'move_boards' => $move_boards ?? [],
        'move_error' => $move_error ?? '',
        'management_error' => $management_error ?? '',
        'move_selected' => $move_selected ?? 0,
    ]) ?>
    <?= $this->partial('partials/thread_restructure', [
        'thread' => $thread,
        'posts' => $posts,
        'features' => $features,
        'can_write' => $can_write,
        'can_split_merge' => $can_split_merge,
        'restructure_error' => $restructure_error ?? '',
        'restructure_field' => $restructure_field ?? '',
        'merge_review' => $merge_review ?? null,
        'can_mark_solved' => $can_mark_solved,
        'restructure_context' => $restructure_context ?? '',
        'restructure_old' => $restructure_old ?? [],
        'context_fields' => $contextFields,
        'thread_page_url' => $threadPageUrl,
    ]) ?>
    <?php
    /* The poll and the living brief belong to the OPENING post: the opening post
       asked the question the poll puts to a vote, and the brief summarises that
       same question (ThreadView.dc.html:459-465 — `pollAfter`/`briefRegion` are
       both `raw.op`). They used to render above the stream, so every reader met a
       ballot and an AI-written summary before a single word of the topic. Both are
       built here, once, and echoed inside the stream after the opening post's row.

       A page that does not carry the opening post still gets them, at the head of
       its own stream. The design's stream is four posts long and its brief simply
       vanishes on page 2; on a topic with a hundred replies that would hide the one
       artifact written to spare a reader the backlog, from exactly the reader who
       is deepest in it. */
    $afterOpeningPost = '';
    /* Tags stay on the page beside the drawer's copy, which is signed-in only: a
       guest would lose every route from a topic into /tags/{slug}, and those links
       are how a forum's cross-board taxonomy is crawled at all. A computer has room
       for them on the line of facts. On a phone they would cost a line of the
       topic's first words there, so it gets them right after the opening post they
       describe (thread-view audit U8, ADR 0078). */
    if (!empty($thread_tags)) {
        $afterOpeningPost .= $this->partial('partials/thread_tags', ['thread_tags' => $thread_tags, 'class' => 'phone-only']);
    }
    if (!empty($polls_on) && !empty($poll)) {
        $afterOpeningPost .= $this->partial('partials/poll', ['poll' => $poll]);
    }
    $afterOpeningPost .= $this->partial('partials/thread_memory_slot', [
        'thread' => $thread,
        'living_brief' => $living_brief,
        'living_brief_sources' => $living_brief_sources,
        'can_curate_memory' => $canCurateMemory,
        'memory_automation_paused' => $memory_automation_paused,
        'memory_history' => $memory_history,
        'memory_refresh' => $memory_refresh,
    ]);
    $openingPostOnThisPage = false;
    foreach (($posts ?? []) as $streamPost) {
        if ((int) ($streamPost['is_op'] ?? 0) === 1) {
            $openingPostOnThisPage = true;
            break;
        }
    }
    ?>

    <?php // Catch me up answers the question a returning reader arrives with, and
          // it costs one line until asked. When the first unread reply is on this
          // page it stands at the "New since you last read" divider, where
          // `?unread=1` lands (partials/post, thread-view audit D5); otherwise it
          // leads the stream and its links name the pages that hold the replies. ?>
    <?php $catchUpAtDivider = false; ?>
    <?php foreach ($posts as $candidate) { if (!empty($candidate['is_first_unread']) && (int) ($candidate['is_deleted'] ?? 0) === 0) { $catchUpAtDivider = true; break; } } ?>
    <?php if (!empty($since_last_read_context) && !$catchUpAtDivider): ?>
        <?= $this->partial('partials/catch_up', ['since_last_read_context' => $since_last_read_context, 'leads_stream' => true]) ?>
    <?php endif; ?>

    <?php if (!$openingPostOnThisPage): ?><?= $afterOpeningPost ?><?php $afterOpeningPost = ''; endif; ?>

    <?php if (empty($posts)): ?>
        <p class="muted empty">This topic has no visible posts.</p>
    <?php else: ?>
        <div class="post-stream">
            <?php $prevAuthorId = null; $prevAnon = true; $prevAt = 0; $previousDay = null; $signedAuthors = []; ?>
            <?php foreach ($posts as $p): ?>
                <?php $postDay = substr((string) $p['created_at'], 0, 10); ?>
                <?php if ($previousDay !== null && $postDay !== $previousDay): ?>
                    <div class="post-day-divider" data-post-day="<?= $e($postDay) ?>"><span></span><time datetime="<?= $e($postDay) ?>"><?= $e(gmdate('F j, Y', strtotime($postDay . ' UTC') ?: 0)) ?></time><span></span></div>
                <?php endif; ?>
                <?php $previousDay = $postDay; ?>
                <?php if ((int) ($p['is_deleted'] ?? 0) === 1): ?>
                    <?php // Staff-only restorable stub (ADMIN §3.3) — the with-deleted
                          // list variant only ever reaches staff. Clearing the author
                          // run is enough to break grouping for the next live reply. ?>
                    <?php $prevAuthorId = null; ?>
                    <?= $this->partial('partials/post_deleted', [
                        'p' => $p,
                        'can_restore_posts' => $can_restore_posts ?? false,
                        'reply_restore_notice' => $reply_restore_notice,
                    ]) ?>
                    <?php // A soft-deleted opening post still opens the topic, so the poll
                          // and the brief still follow it — a moderator reading the staff
                          // variant sees them where every other reader does. ?>
                    <?php if ((int) $p['is_op'] === 1): ?><?= $afterOpeningPost ?><?php $afterOpeningPost = ''; endif; ?>
                    <?php continue; ?>
                <?php endif; ?>
                <?php
                // Group a reply with the one above it when the same non-anonymous
                // author posted again within ten minutes (§5.1); the partial keeps the
                // OP and the accepted answer ungrouped so their headers always show.
                $thisAnon = (int) ($p['is_anonymous'] ?? 0) === 1;
                $thisAt = strtotime((string) $p['created_at'] . ' UTC') ?: 0;
                $grouped = $prevAuthorId !== null && !$thisAnon && !$prevAnon
                    && (int) $p['user_id'] === $prevAuthorId
                    && ($thisAt - $prevAt) >= 0 && ($thisAt - $prevAt) <= 600;
                $prevAuthorId = (int) $p['user_id'];
                $prevAnon = $thisAnon;
                $prevAt = $thisAt;
                // A signature is said once per author on a page, under their first
                // signed post here (thread-view audit O5). An anonymous post shows
                // none and does not use it up: a missing signature under the
                // author's next named post would point back at the anonymous one.
                $showSignature = ($show_signatures ?? true) && !$thisAnon
                    && trim((string) ($p['author_signature'] ?? '')) !== ''
                    && !isset($signedAuthors[(int) $p['user_id']]);
                if ($showSignature) {
                    $signedAuthors[(int) $p['user_id']] = true;
                }
                ?>
                <?php // A reply deleted from this page leaves its feedback where it stood:
                      // before the post that took its place (PostController::delete). ?>
                <?php if (($flash_target ?? null) === 'post-gap-' . (int) $p['id']): ?><?= $this->partial('partials/flash', ['flash_at' => 'post-gap-' . (int) $p['id'], 'flash_id' => 'post-delete-feedback']) ?><?php endif; ?>
                <?= $this->partial('partials/post', [
                    'p' => $p,
                    'grouped' => $grouped,
                    'thread' => $thread,
                    'page' => $page,
                    // The report form keeps board_origin; edits and deletes carry the whole reading origin.
                    'board_origin' => $boardOrigin,
                    'reading_origin' => $readingOrigin,
                    'list_return' => $listReturn,
                    'features' => $features ?? [],
                    'can_write' => $can_write ?? false,
                    'can_reply' => $can_reply ?? false,
                    'can_react' => $can_react ?? false,
                    'engagement' => $engagement ?? false,
                    'counts' => ($reaction_counts ?? [])[(int) $p['id']] ?? [],
                    'mine' => ($my_reactions ?? [])[(int) $p['id']] ?? [],
                    'reactors' => ($reaction_reactors ?? [])[(int) $p['id']] ?? [],
                    'allowed_emoji' => $allowed_emoji ?? [],
                    'reaction_images' => $reaction_images ?? [],
                    'reference_cards' => ($reference_cards ?? [])[(int) $p['id']] ?? [],
                    'link_preview_cards' => ($link_preview_cards ?? [])[(int) $p['id']] ?? [],
                    'accepted' => ($accepted_post_id ?? null) === (int) $p['id'],
                    'has_accepted_answer' => ($accepted_post_id ?? null) !== null,
                    'accept_undo' => $accept_undo ?? null,
                    'reported' => isset(($reported_post_ids ?? [])[(int) $p['id']]),
                    'can_mark_solved' => $can_mark_solved ?? false,
                    'can_reveal_anon' => $can_reveal_anon ?? false,
                    'can_delete_posts' => $can_delete_posts ?? false,
                    'reply_restore_notice' => $reply_restore_notice,
                    'can_curate_memory' => $can_curate_memory ?? false,
                    'can_curate_wiki' => $can_curate_wiki ?? false,
                    'wiki_revisions' => ($wiki_revisions_by_post ?? [])[(int) $p['id']] ?? [],
                    'memory_on' => $memory_on ?? false,
                    'show_avatars' => $show_avatars ?? true,
                    'show_signatures' => $show_signatures ?? true,
                    'show_signature' => $showSignature,
                    'show_reactions' => $show_reactions ?? true,
                    'edit_post_id' => $edit_post_id ?? 0,
                    'edit_old' => $edit_old ?? '',
                    'edit_error' => $edit_error ?? '',
                    'edit_base' => $edit_base ?? '',
                    'edit_conflict' => $edit_conflict ?? null,
                    'wiki_edit_post_id' => $wiki_edit_post_id ?? 0,
                    'wiki_edit_old' => $wiki_edit_old ?? '',
                    'wiki_edit_reason' => $wiki_edit_reason ?? '',
                    'wiki_edit_error' => $wiki_edit_error ?? '',
                    'unread_count' => (int) ($since_last_read_context['post_count'] ?? 0),
                    'since_last_read_context' => $catchUpAtDivider ? ($since_last_read_context ?? null) : null,
                ]) ?>
                <?php if ((int) $p['is_op'] === 1): ?><?= $afterOpeningPost ?><?php $afterOpeningPost = ''; endif; ?>
            <?php endforeach; ?>
            <?php if (($flash_target ?? null) === 'post-gap-end'): ?><?= $this->partial('partials/flash', ['flash_at' => 'post-gap-end', 'flash_id' => 'post-delete-feedback']) ?><?php endif; ?>
        </div>
        <?php /* Enhanced reactions say what they did, or why they failed, here:
                 a live region inserted together with its message is often never
                 announced. */ ?>
        <?php if ($engagement ?? false): ?><p class="sr-only" role="status" data-reaction-announcer></p><?php endif; ?>
        <?php /* The reaction palette, once for the page (thread-view audit U17): app.js
                 copies it into a post's picker or menu when that opens, sets the
                 post's action and copies the reader's own reactions from the post.
                 Shown where partials/post_toolbar.php shows a picker. */ ?>
        <?php if ($current_user !== null && !empty($can_react) && ($engagement ?? false) && ($show_reactions ?? true) && !empty($allowed_emoji)): ?>
            <form id="thread-reactions" method="post" hidden><?= $this->csrfField() ?></form>
            <template data-reaction-palette>
                <?php foreach ($allowed_emoji as $emoji): ?>
                    <?= $this->partial('partials/reaction_option', ['emoji' => $emoji, 'thread_palette' => true, 'mine' => [], 'reaction_images' => $reaction_images ?? []]) ?>
                <?php endforeach; ?>
            </template>
        <?php endif; ?>
    <?php endif; ?>

    <?= $this->partial('partials/pagination', [
        'variant' => 'topic',
        'page' => $page,
        'pages' => $pages,
        'base_url' => $threadUrl . '?' . ($readingOrigin ? http_build_query($readingOrigin) . '&' : ''),
    ]) ?>

    <?php /* Where to go after the topic (thread-view audit O3), on its last page
             only: the top of the reader's Unread view in the Inbox, with how many
             of its posts are new to them, and the way back to the Inbox. Only the
             title shortens on a narrow screen; the count stays whole. */ ?>
    <?php if (!empty($next_step)): ?>
        <nav class="thread-next" aria-label="What to read next">
            <?php if (!empty($next_step['unread'])): $nextUnread = $next_step['unread']; ?>
                <a class="thread-next-unread" href="<?= $e($nextUnread['url']) ?>"><span class="thread-next-label">Next unread:</span> <span class="thread-next-title"><?= $e($nextUnread['title']) ?></span><?php if ((int) $nextUnread['new'] > 0): ?> <span class="thread-next-count">(<?= (int) $nextUnread['new'] ?> new)</span><?php endif; ?></a>
            <?php endif; ?>
            <a class="thread-next-inbox" href="/inbox">Back to Inbox</a>
        </nav>
    <?php endif; ?>

    <?php /* One Related row, after the stream (ThreadView.dc.html:659): where a
             reader who has finished the topic is, rather than in front of one who
             has not started it. It used to be two mutually exclusive blocks — a
             three-card grid inside the brief when there was one, a headed
             "Related topics" section above the stream when there was not — so the
             same idea arrived in two shapes at two ends of the page depending on a
             state the reader cannot see. The overlay's `reason` keeps its place as
             the chip's title; the label is the topic. */ ?>
    <?php if (!empty($relatedTopics)): ?>
        <nav class="thread-related" aria-label="Related topics">
            <span class="thread-related-label">Related</span>
            <?php foreach ($relatedTopics as $related): ?>
                <a class="thread-related-chip" href="<?= $e($related['url']) ?>"<?= ($related['reason'] ?? '') !== '' ? ' title="' . $e($related['reason']) . '"' : '' ?>><?= $e($related['title']) ?></a>
            <?php endforeach; ?>
        </nav>
    <?php endif; ?>
    <?php if (!$can_reply && empty($thread['board_is_archived'])): ?>
        <?php if ($locked): ?>
            <p class="joinbar thread-lock-notice"><?= $this->partial('partials/icon', ['name' => 'lock']) ?><span><?= $e($lockSentence) ?></span></p>
        <?php elseif ($current_user === null && ($thread['board_post_min_role'] ?? 'user') === 'user'): ?>
            <p class="thread-guest-reply"><a class="btn btn-secondary" href="/login?next=<?= $e(rawurlencode($this->block('page_url'))) ?>">Log in to reply</a></p>
        <?php elseif ($current_user !== null && !$current_user->isActive()): ?>
            <p class="joinbar">Your account cannot post right now.</p>
        <?php else: ?>
            <p class="joinbar">You don't have permission to reply in this board.</p>
        <?php endif; ?>
    <?php endif; ?>
    </div>

    <?php if ($can_reply): ?>
        <div class="thread-dock">
            <?= $this->partial('partials/composer', [
                'thread' => $thread,
                'context_posts' => $posts,
                'reply_errors' => $reply_errors,
                'reply_old' => $reply_old,
                'reading_origin' => $readingOrigin,
                'page' => $page,
                'show_avatars' => $show_avatars ?? true,
            ]) ?>
        </div>
    <?php endif; ?>
</article>
