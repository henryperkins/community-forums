<?php /** @var \App\Core\View $this */ ?>
<?php
$canWrite = !empty($can_write);
$owner = $current_user !== null && $current_user->id() === (int) $p['user_id'];
// Board moderators — not just global admins — get the mod controls; the caller's
// can_delete_posts flag is the exact core.post.delete_any capability. Account
// state is orthogonal, so every write surface also consumes can_write.
$canModerate = $canWrite && !empty($can_delete_posts) && !$owner;
$isAnon = (int) ($p['is_anonymous'] ?? 0) === 1;
// Public byline is ALWAYS masked when anonymous; a mod "reveal" is a separate
// audited action (flash), never an un-mask of this render.
$a = mask_author($p['author_display_name'] ?? null, $p['author_username'] ?? null, $p['author_role'] ?? 'user', $isAnon, $p['author_avatar_path'] ?? null);
// The post's own address: its page of the topic (page 1 has no ?page) and its anchor.
$permalink = '/t/' . (int) $thread['id'] . '-' . (string) $thread['slug']
    . ((int) ($page ?? 1) > 1 ? '?page=' . (int) $page : '')
    . '#p' . (int) $p['id'];
// One clock for both lengths of this post's time, so a year boundary cannot
// split the wide and phone forms.
$postNow = time();
?>
<?php $accepted = $accepted ?? false; ?>
<?php // A grouped post is a consecutive reply by the same (non-anonymous) author —
      // it drops the repeated avatar and name (§5.1). The OP and the accepted answer
      // always keep their full header, so they are never grouped; staff/mod/admin and
      // wiki posts are also left ungrouped so their role/Wiki badge is never hidden. ?>
<?php $grouped = ($grouped ?? false) && !$accepted && (int) $p['is_op'] !== 1
    && (($p['author_role'] ?? 'user') === 'user') && empty($p['is_wiki']); ?>
<?php // The boundary states how much is on the far side of it
      // (ThreadView.dc.html:231 `unreadLabel`). "First unread" alone names the rule
      // without answering the question a reader crossing it is holding. ?>
<?php // `?unread=1` lands on the divider itself (#first-unread), and Catch me up
      // stands right after it, so a returning reader meets the summary written
      // for them where the new replies begin (thread-view audit D5). ?>
<?php if (!empty($p['is_first_unread'])): ?>
    <?php $unreadCount = (int) ($unread_count ?? 0); ?>
    <div class="first-unread-divider" id="first-unread" data-first-unread-boundary role="separator"><span class="first-unread-dot" aria-hidden="true"></span><span>New since you last read<?= $unreadCount > 0 ? ' · ' . $unreadCount . ($unreadCount === 1 ? ' reply' : ' replies') : '' ?></span></div>
    <?php if (!empty($since_last_read_context)): ?><?= $this->partial('partials/catch_up', ['since_last_read_context' => $since_last_read_context]) ?><?php endif; ?>
<?php endif; ?>
<article class="post<?= $accepted ? ' post-accepted' : '' ?><?= (int) $p['is_op'] === 1 ? ' post-op' : '' ?><?= $grouped ? ' post-grouped' : '' ?>" id="p<?= (int) $p['id'] ?>" aria-labelledby="post-heading-<?= (int) $p['id'] ?>" data-post data-quote-url="/posts/<?= (int) $p['id'] ?>" data-quote-author="<?= $e($a['label']) ?>"<?= !empty($p['is_first_unread']) ? ' data-first-unread="1"' : '' ?>>
    <?php // One heading per post, for moving through a topic by headings
          // (thread-view audit U6). Grouped replies keep theirs: the visible
          // name is dropped, not the post. The masked label keeps an anonymous
          // author anonymous. ?>
    <h2 class="sr-only post-heading" id="post-heading-<?= (int) $p['id'] ?>"><?= (int) $p['is_op'] === 1 ? 'Opening post' : 'Reply' ?> by <?= $e($a['label']) ?>, <?= $e(post_datetime($p['created_at'], $postNow)) ?></h2>
    <?php if ($show_avatars ?? true): ?>
        <?php if ($grouped): ?><span class="post-avatar-spacer" aria-hidden="true"></span>
        <?php else: ?>
            <div class="post-avatar">
                <?= $this->partial('partials/monogram', ['name' => $a['mono_name'], 'username' => $a['mono_seed'], 'avatar_path' => $a['avatar_path']]) ?>
                <?php // Regard plinth (§5.1): the author's commends earned, read from the
                      // real users.reputation. Suppressed for an anonymous post so a masked
                      // byline never leaks the real author's reputation. ?>
                <?php // The mark, the number and the word "reputation" under them. The
                      // same star marks a starred topic and the Commend reaction, and a
                      // phone has no tooltip, so the unit is printed (thread-view audit
                      // U11; ADR 0074 revises ADR 0030 #10, which kept it to the
                      // accessible name). Assistive technology reads one phrase. ?>
                <?php if (!$isAnon && ($p['author_reputation'] ?? null) !== null): ?>
                    <?php $regard = number_format((int) $p['author_reputation']); ?>
                    <span class="regard-block" title="<?= $e($regard) ?> reputation">
                        <span class="regard-n" aria-hidden="true"><?= $this->partial('partials/icon', ['name' => 'commend-star', 'class' => 'star-marker']) ?><?= $e($regard) ?></span>
                        <span class="regard-label" aria-hidden="true">reputation</span>
                        <span class="sr-only"><?= $e($regard) ?> reputation</span>
                    </span>
                <?php endif; ?>
            </div>
        <?php endif; ?>
    <?php endif; ?>
    <div class="post-main">
        <?php if ($accepted): ?>
            <p class="accepted-flag"><?= $this->partial('partials/icon', ['name' => 'check']) ?>Marked as the answer</p>
        <?php endif; ?>
        <div class="post-head">
            <?php if (!$grouped): ?>
                <span class="post-who">
                <?php if ($a['profile_url'] !== null): ?>
                    <a class="post-author" href="<?= $e($a['profile_url']) ?>"><?= $e($a['label']) ?></a>
                <?php else: ?>
                    <span class="post-author"><?= $e($a['label']) ?></span>
                <?php endif; ?>
                <?php $title = $isAnon ? null : ($p['author_title_label'] ?? null); ?>
                <?php if ($title !== null): ?>
                    <span class="post-title-chip" data-author-title="<?= $e($title) ?>"><?= $e($title) ?></span>
                <?php endif; ?>
                <?php if ((int) $p['is_op'] === 1): ?><span class="badge">OP</span><?php endif; ?>
                <?php if (!empty($p['is_wiki'])): ?><span class="badge">Wiki</span><?php endif; ?>
                <?php if ($a['is_staff']): ?><span class="badge badge-staff">Staff</span><?php endif; ?>
                </span>
                <?php // A phone says the rank and the reputation in one line under the
                      // name, in place of the chip and the column under the picture
                      // (ADR 0077). Each layout shows and reads out only its own. ?>
                <?php $standing = array_filter([$title, isset($regard) ? $regard . ' reputation' : null]); ?>
                <?php if ($standing !== []): ?><span class="post-standing"><?= $e(implode(' · ', $standing)) ?></span><?php endif; ?>
            <?php endif; ?>
            <?php // Abbreviated inline stamp per the thread-view reference; the full
                  // UTC value stays machine-readable and on hover/long-press. The
                  // stamp links to the post's own address, the one the menu's
                  // "Open post link" copies (thread-view audit O5). A phone draws
                  // a shorter stamp and still reads this one out (ADR 0077). ?>
            <a class="post-time-link" href="<?= $e($permalink) ?>"><time class="post-time" datetime="<?= $e(iso_datetime($p['created_at'])) ?>" title="<?= $e(human_datetime($p['created_at'])) ?>"><span class="wide-word"><?= $e(post_datetime($p['created_at'], $postNow)) ?></span><span class="phone-label" aria-hidden="true"><?= $e(post_short_datetime($p['created_at'], $postNow)) ?></span></time></a>
            <?php if (!empty($p['edited_at'])): ?><time class="muted post-edited" datetime="<?= $e(iso_datetime($p['edited_at'])) ?>" title="<?= $e(human_datetime($p['edited_at'])) ?>">(edited)</time><?php endif; ?>
        </div>
        <p class="post-copy-status" data-post-copy-status role="status" aria-atomic="true"></p>
        <?php $reportFeedback = 'post-report-feedback-' . (int) $p['id']; ?>
        <?= $this->partial('partials/flash', ['flash_at' => $reportFeedback, 'flash_id' => $reportFeedback]) ?>
        <?php // What a form post did to this post answers here, beside it: a reaction, a reply
              // or an edit (thread-view audit U7), or a refused write such as an unconfirmed delete. ?>
        <?php $postFeedback = 'post-feedback-' . (int) $p['id']; ?>
        <?php if (($flash_target ?? null) === $postFeedback): ?><?= $this->partial('partials/flash', ['flash_at' => $postFeedback, 'flash_id' => $postFeedback]) ?><?php endif; ?>
        <?php // An accept, a change or its refusal answers beside the reply it was made on.
              // Undo rides with the confirmation only when the server found the viewer's
              // own recent accept of this reply (ThreadController, SolvedAnswerService::undoFor):
              // a first accept is cleared, a change restores the answer it replaced. ?>
        <?php $acceptFeedback = 'post-accept-feedback-' . (int) $p['id']; ?>
        <?php if (($flash_target ?? null) === $acceptFeedback): ?>
            <?php
            $undo = is_array($accept_undo ?? null) && (int) $accept_undo['post_id'] === (int) $p['id'] ? $accept_undo : null;
            $undoAction = null;
            if ($undo !== null) {
                // undo_of names the change; the server undoes it only while it is still the newest.
                $undoAction = $undo['restore'] === null
                    ? ['action' => '/t/' . (int) $thread['id'] . '/unaccept', 'label' => 'Undo', 'fields' => [
                        'return_post' => (int) $p['id'], 'undo_of' => (int) $undo['change'],
                    ]]
                    : ['action' => '/posts/' . (int) $undo['restore'] . '/accept', 'label' => 'Undo', 'fields' => [
                        'thread_id' => (int) $thread['id'], 'replace' => 1, 'return_post' => (int) $p['id'], 'undo_of' => (int) $undo['change'],
                    ]];
            }
            ?>
            <?= $this->partial('partials/flash', ['flash_at' => $acceptFeedback, 'flash_id' => $acceptFeedback, 'flash_action' => $undoAction]) ?>
        <?php endif; ?>
        <div class="post-body formatted-content">
            <?= $p['body_html'] /* pre-sanitised at write time or rendered read fallback */ ?>
        </div>
        <?php if (!empty($reference_cards)): ?>
            <div class="reference-cards" role="group" aria-label="Referenced content">
                <?php foreach ($reference_cards as $card): ?>
                    <?php $refMeta = (string) ($card['meta'] ?? ''); $refIsBoard = str_starts_with($refMeta, '#'); ?>
                    <a class="reference-card" href="<?= $e($card['url']) ?>">
                        <span class="ref-type"><?= $refIsBoard ? $e($refMeta) : $e(label_text((string) $card['type'])) ?> · referenced</span>
                        <strong><?= $e($card['title']) ?></strong>
                        <?php if (!$refIsBoard && $refMeta !== ''): ?><span class="ref-snippet">&ldquo;<?= $e($refMeta) ?>&rdquo;</span><?php endif; ?>
                    </a>
                <?php endforeach; ?>
            </div>
        <?php endif; ?>
        <?php // Link previews (DECISIONS §6 #5). The author of the post — and anyone who
              // can moderate its board — keeps the last word on whether a card is shown;
              // `removed` rows are only ever returned to those viewers, so the take-down
              // is invisible to everyone else. Plain POSTs: this works with JS off. ?>
        <?php /* The design system ships a `.link-preview` component and this surface
                 had no consumer for it (components.css:1293): an unfurl rendered as
                 a `.reference-card` with the host name inside `.badge.badge-muted`,
                 which drew a full-width uppercase bar over every preview. The card
                 is a host line, a title and a description — the shape every reader
                 already knows an unfurl by. The captured image is deliberately never
                 painted: a remote asset would make every reader's browser announce
                 this page to the URL's operator. Copy and controls are unchanged. */ ?>
        <?php if (!empty($link_preview_cards)): ?>
            <div class="link-preview-cards" role="group" aria-label="Link previews">
                <?php foreach ($link_preview_cards as $card): ?>
                    <?php if (!empty($card['removed'])): ?>
                        <?php // Both branches state the same authorization condition. The
                              // service already withholds removed rows from viewers without
                              // manage rights, but a control that grants an action should not
                              // depend on a cross-file invariant to stay hidden. ?>
                        <?php if (!empty($card['can_manage'])): ?>
                            <div class="link-preview is-removed">
                                <span class="link-preview-note">Link preview removed from this post.</span>
                                <form class="inline link-preview-action" method="post" action="/posts/<?= (int) $p['id'] ?>/previews/<?= (int) $card['id'] ?>/restore">
                                    <?= $this->csrfField() ?>
                                    <button class="linkbtn" type="submit">Restore preview</button>
                                </form>
                            </div>
                        <?php endif; ?>
                    <?php else: ?>
                        <?php $previewHost = (string) ($card['site_name'] ?? ''); ?>
                        <div class="link-preview-item">
                            <a class="link-preview" href="<?= $e($card['url']) ?>" rel="nofollow ugc noopener">
                                <?php if ($previewHost !== ''): ?>
                                    <span class="link-preview-host"><span class="link-preview-mark" aria-hidden="true"><?= $e(mb_strtoupper(mb_substr($previewHost, 0, 1))) ?></span><span><?= $e($previewHost) ?></span></span>
                                <?php endif; ?>
                                <span class="link-preview-title"><?= $e($card['title']) ?></span>
                                <?php if (($card['description'] ?? '') !== ''): ?><span class="link-preview-desc"><?= $e($card['description']) ?></span><?php endif; ?>
                            </a>
                            <?php if (!empty($card['can_manage'])): ?>
                                <div class="link-preview-actions">
                                    <form class="inline link-preview-action" method="post" action="/posts/<?= (int) $p['id'] ?>/previews/<?= (int) $card['id'] ?>/remove">
                                        <?= $this->csrfField() ?>
                                        <button class="linkbtn is-danger" type="submit" aria-label="Remove the link preview for <?= $e($card['title']) ?>">Remove preview</button>
                                    </form>
                                    <span class="link-preview-hint">Removing this preview keeps the link in the post.</span>
                                </div>
                            <?php endif; ?>
                        </div>
                    <?php endif; ?>
                <?php endforeach; ?>
            </div>
        <?php endif; ?>
        <?php
        // Author signature (P3-01): shown only when the reader keeps signatures on
        // and the author has one. Never shown for an anonymous post — the byline is
        // masked, so a signature would deanonymise. Plain text: escaped + nl2br.
        // The topic page says it once per author on a page (show_signature,
        // thread-view audit O5).
        $authorSig = $isAnon ? '' : trim((string) ($p['author_signature'] ?? ''));
        ?>
        <?php if (($show_signatures ?? true) && ($show_signature ?? true) && $authorSig !== ''): ?>
            <div class="post-signature muted"><?= nl2br($e($authorSig)) ?></div>
        <?php endif; ?>
        <?php
        // Reactions (P2-02). $counts: emoji=>n; $mine: emoji the viewer added.
        $engagement = $engagement ?? false;
        $counts = $counts ?? [];
        $mine = $mine ?? [];
        $allowed = $allowed_emoji ?? [];
        if ($engagement && ($show_reactions ?? true)):
        ?>
        <div class="reactions" data-post="<?= (int) $p['id'] ?>" data-reaction-return="/t/<?= (int) $thread['id'] ?>-<?= $e($thread['slug']) ?>?page=<?= max(1, (int) ($page ?? 1)) ?>">
            <?php $reactionIndex = 0; foreach ($counts as $emoji => $n): ?>
                <?php if (!empty($can_react) && (isset($reaction_images[$emoji]) || in_array($emoji, $allowed, true))): ?>
                    <?php
                    // A retired custom reaction can still have a count, but the toggle refuses it.
                    $on = in_array($emoji, $mine, true);
                    $reactionLabel = reaction_label((string) $emoji);
                    $reactorNames = reaction_reactor_names(($reactors ?? [])[$emoji] ?? [], $on, (int) $n);
                    $reactionTipId = 'reaction-tip-' . (int) $p['id'] . '-' . $reactionIndex++;
                    ?>
                    <button type="submit" form="thread-reactions" formaction="/posts/<?= (int) $p['id'] ?>/react" name="emoji" value="<?= $e($emoji) ?>"
                            class="reaction<?= $on ? ' reaction-on' : '' ?>" aria-pressed="<?= $on ? 'true' : 'false' ?>" data-label="<?= $e($reactionLabel) ?>"
                                <?php if ($reactorNames !== ''): ?>aria-describedby="<?= $e($reactionTipId) ?>"<?php else: ?>title="<?= $e($on ? 'Remove your ' . $reactionLabel : $reactionLabel) ?>"<?php endif; ?>><?= $this->partial('partials/reaction_face', [
                                    'emoji' => $emoji,
                                    'compact_icon' => true,
                                    'reaction_image' => $reaction_images[$emoji] ?? null,
                                ]) ?> <span class="reaction-n"><span class="reaction-n-val"><?= (int) $n ?></span></span><?php if ($reactorNames !== ''): ?><span id="<?= $e($reactionTipId) ?>" class="reaction-tip" aria-hidden="true"><span class="reaction-tip-label"><?= $e($reactionLabel) ?></span><span><?= $e($reactorNames) ?></span></span><?php endif; ?></button>
                <?php else: ?>
                    <span class="reaction reaction-static"><?= $this->partial('partials/reaction_face', ['emoji' => $emoji, 'show_label' => true]) ?> <span class="reaction-n"><span class="reaction-n-val"><?= (int) $n ?></span></span></span>
                <?php endif; ?>
            <?php endforeach; ?>
        </div>
        <?php endif; ?>
        <?= $this->partial('partials/post_toolbar', [
            'p' => $p,
            'thread' => $thread,
            'page' => $page,
            'permalink' => $permalink,
            'board_origin' => $board_origin ?? [],
            'reading_origin' => $reading_origin ?? [],
            'list_return' => $list_return ?? '',
            'can_write' => $canWrite,
            'can_reply' => $can_reply ?? false,
            'can_react' => $can_react ?? false,
            'reply_restore_notice' => $reply_restore_notice,
            'owner' => $owner,
            'display_author' => $a,
            'edit_avatars' => $show_avatars ?? true,
            'canModerate' => $canModerate,
            'isAnon' => $isAnon,
            'accepted' => $accepted,
            'has_accepted_answer' => $has_accepted_answer ?? false,
            'reported' => $reported ?? false,
            'engagement' => $engagement,
            'show_reactions' => $show_reactions ?? true,
            'allowed' => $allowed,
            'can_mark_solved' => $can_mark_solved ?? false,
            'can_reveal_anon' => $can_reveal_anon ?? false,
            'memory_on' => $memory_on ?? false,
            'can_curate_wiki' => $can_curate_wiki ?? false,
            'wiki_revisions' => $wiki_revisions ?? [],
            'features' => $features ?? [],
            'edit_post_id' => $edit_post_id ?? 0,
            'edit_old' => $edit_old ?? '',
            'edit_error' => $edit_error ?? '',
            'edit_base' => $edit_base ?? '',
            'edit_conflict' => $edit_conflict ?? null,
            'wiki_edit_post_id' => $wiki_edit_post_id ?? 0,
            'wiki_edit_old' => $wiki_edit_old ?? '',
            'wiki_edit_reason' => $wiki_edit_reason ?? '',
            'wiki_edit_error' => $wiki_edit_error ?? '',
        ]) ?>
    </div>
</article>
