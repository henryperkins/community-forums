<?php /** @var \App\Core\View $this */ ?>
<?php $this->layout('layout'); $this->section('title', 'Board organization'); ?>
<?php
$oldFor = static fn (string $key): array => ($org_form ?? '') === $key ? ($org_old ?? []) : [];
$invalidFor = static fn (string $key, string $field): bool => ($org_form ?? '') === $key && isset($org_errors[$field]);
$boardChoices = [];
foreach (($groups ?? []) as $group) {
    foreach (($group['boards'] ?? []) as $board) {
        $boardChoices[] = $board;
    }
}
?>
<div class="settings-screen">
    <header class="settings-head">
        <?= $this->partial('partials/page_heading', ['heading' => 'Account settings', 'phone' => 'Boards']) ?>
        <?= $this->partial('partials/settings_intro') ?>
    </header>
    <div class="settings">
        <?= $this->partial('partials/settings_nav', ['active' => 'boards']) ?>

        <div class="settings-pane">
    <section class="scribe-panel">
        <h2 class="scribe-panel-head">Organize your boards</h2>
        <p class="muted">Favorited boards rise to the top of your rail. Muted boards are hidden from it, and their threads stop counting towards your unread.</p>
        <?php if (empty($groups)): ?>
            <p class="account-note">No boards available.</p>
        <?php else: ?>
            <?php foreach ($groups as $g): ?>
                <h3 class="board-cat"><?= $e($g['category']['name']) ?></h3>
                <ul class="board-pref-list">
                    <?php foreach ($g['boards'] as $b): ?>
                        <?php
                        $p = ($prefs[(int) $b['id']] ?? ['is_favorite' => 0, 'is_muted' => 0]);
                        $isFav = (int) $p['is_favorite'] === 1;
                        $isMuted = (int) $p['is_muted'] === 1;
                        ?>
                        <li class="board-pref-row">
                            <span class="board-pref-name"><span class="board-hash" aria-hidden="true">#</span><?= $e($b['name']) ?></span>
                            <div class="board-pref-actions">
                            <form class="inline" method="post" action="/settings/boards/toggle">
                                <?= $this->csrfField() ?>
                                <input type="hidden" name="board_id" value="<?= (int) $b['id'] ?>">
                                <input type="hidden" name="pref" value="favorite">
                                <button class="linkbtn<?= $isFav ? ' btn-on' : '' ?>" type="submit" aria-label="Favorite <?= $e($b['name']) ?>" aria-pressed="<?= $isFav ? 'true' : 'false' ?>"><?= $this->partial('partials/icon', ['name' => 'commend-star', 'class' => 'board-pref-star' . ($isFav ? '' : ' is-outline')]) ?> <span class="wide-label"><?= $isFav ? 'Favorited' : 'Favorite' ?></span></button>
                            </form>
                            <form class="inline" method="post" action="/settings/boards/toggle">
                                <?= $this->csrfField() ?>
                                <input type="hidden" name="board_id" value="<?= (int) $b['id'] ?>">
                                <input type="hidden" name="pref" value="mute">
                                <button class="board-mute-toggle<?= $isMuted ? ' is-on' : '' ?>" type="submit" aria-label="Mute <?= $e($b['name']) ?>" aria-pressed="<?= $isMuted ? 'true' : 'false' ?>"><?= $isMuted ? 'Muted' : 'Mute' ?></button>
                            </form>
                            </div>
                        </li>
                    <?php endforeach; ?>
                </ul>
            <?php endforeach; ?>
        <?php endif; ?>
    </section>

    <?php if (!empty($features['board_folders']) || !empty($features['saved_feeds']) || !empty($features['bookmark_folders'])): ?>
        <section class="personal-org-grid" aria-label="Personal organization">
            <?php if (!empty($features['board_folders'])): ?>
                <div class="org-card board-folder-card">
                    <div class="org-card-head">
                        <h2>Board folders</h2>
                        <p class="muted">Group boards into private folders in your board rail.</p>
                    </div>
                    <?php if (empty($board_folders)): ?>
                        <p class="org-empty">No board folders yet.</p>
                    <?php else: ?>
                        <ul class="org-folder-list">
                            <?php foreach ($board_folders as $folder): ?>
                                <li class="org-folder">
                                    <span class="org-folder-name"><?= $e($folder['name']) ?></span>
                                    <span class="org-count"><?= count($folder['boards'] ?? []) ?> board<?= count($folder['boards'] ?? []) === 1 ? '' : 's' ?></span>
                                    <?php $folderOld = $oldFor('folder-' . $folder['id']); ?>
                                    <?php if (!empty($folder['boards'])): ?>
                                        <span class="org-items">
                                            <?php foreach ($folder['boards'] as $board): ?>
                                                <a href="/c/<?= $e($board['slug']) ?>">#<?= $e($board['name']) ?></a>
                                            <?php endforeach; ?>
                                        </span>
                                    <?php endif; ?>
                                    <details class="org-manage"<?= ($org_form ?? '') === 'folder-' . $folder['id'] ? ' open' : '' ?>>
                                        <summary aria-label="Manage folder <?= $e($folder['name']) ?>">Manage folder<span class="phone-label"><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></span></summary>
                                        <div class="org-manage-body">
                                            <?= $this->partial('partials/organization_error', ['org_form' => $org_form ?? '', 'org_errors' => $org_errors ?? [], 'form_key' => 'folder-' . $folder['id']]) ?>
                                            <form method="post" action="/settings/board-folders/<?= (int) $folder['id'] ?>/rename" class="org-form">
                                                <?= $this->csrfField() ?>
                                                <label for="folder-name-<?= (int) $folder['id'] ?>">Folder name</label>
                                                <input class="input input-small" id="folder-name-<?= (int) $folder['id'] ?>" name="name"<?php if ($invalidFor('folder-' . $folder['id'], 'name')): ?> aria-invalid="true" aria-describedby="folder-<?= (int) $folder['id'] ?>-name-error"<?php endif; ?> value="<?= $e($folderOld['name'] ?? $folder['name']) ?>" maxlength="80" required>
                                                <button class="btn btn-small" type="submit">Rename folder</button>
                                            </form>
                                            <?php if (!empty($folder['boards'])): ?>
                                                <div class="org-items">
                                                    <?php foreach ($folder['boards'] as $board): ?>
                                                        <form method="post" action="/settings/board-folders/<?= (int) $folder['id'] ?>/boards/<?= (int) $board['id'] ?>/remove">
                                                            <?= $this->csrfField() ?><button class="linkbtn" type="submit" aria-label="Remove #<?= $e($board['name']) ?> from <?= $e($folder['name']) ?>">Remove #<?= $e($board['name']) ?></button>
                                                        </form>
                                                    <?php endforeach; ?>
                                                </div>
                                            <?php endif; ?>
                                            <form method="post" action="/settings/board-folders/<?= (int) $folder['id'] ?>/delete" class="org-form">
                                                <?= $this->csrfField() ?><button class="linkbtn danger" type="submit">Delete folder</button>
                                            </form>
                                        </div>
                                    </details>
                                </li>
                            <?php endforeach; ?>
                        </ul>
                    <?php endif; ?>
                    <?php $createOld = $oldFor('folder-create'); ?>
                    <?= $this->partial('partials/organization_error', ['org_form' => $org_form ?? '', 'org_errors' => $org_errors ?? [], 'form_key' => 'folder-create']) ?>
                    <form method="post" action="/settings/board-folders" class="inline-form org-form">
                        <?= $this->csrfField() ?>
                        <label class="field"><span>Board folder name</span><input type="text" name="name" class="input input-small" maxlength="80" placeholder="Morning read"<?php if ($invalidFor('folder-create', 'name')): ?> aria-invalid="true" aria-describedby="folder-create-name-error"<?php endif; ?> value="<?= $e($createOld['name'] ?? '') ?>" required></label>
                        <button class="btn btn-small" type="submit">New folder</button>
                    </form>
                    <?php if (!empty($board_folders) && !empty($boardChoices)): ?>
                        <?php $addOld = $oldFor('folder-add'); ?>
                        <?= $this->partial('partials/organization_error', ['org_form' => $org_form ?? '', 'org_errors' => $org_errors ?? [], 'form_key' => 'folder-add']) ?>
                        <form method="post" action="/settings/board-folders/0/boards" class="inline-form org-form">
                            <?= $this->csrfField() ?>
                            <label class="sr-only" for="board-folder-id">Folder</label>
                            <select id="board-folder-id" name="folder_id" class="input input-small" required>
                                <?php foreach ($board_folders as $folder): ?>
                                    <option value="<?= (int) $folder['id'] ?>"<?= (int) ($addOld['folder_id'] ?? 0) === (int) $folder['id'] ? ' selected' : '' ?>><?= $e($folder['name']) ?></option>
                                <?php endforeach; ?>
                            </select>
                            <label class="sr-only" for="board-folder-board-id">Board</label>
                            <select id="board-folder-board-id"<?php if ($invalidFor('folder-add', 'board_id')): ?> aria-invalid="true" aria-describedby="folder-add-board_id-error"<?php endif; ?> name="board_id" class="input input-small" required>
                                <?php foreach ($boardChoices as $board): ?>
                                    <option value="<?= (int) $board['id'] ?>"<?= (int) ($addOld['board_id'] ?? 0) === (int) $board['id'] ? ' selected' : '' ?>>#<?= $e($board['name']) ?></option>
                                <?php endforeach; ?>
                            </select>
                            <button class="linkbtn" type="submit">Add board</button>
                        </form>
                    <?php endif; ?>
                </div>
            <?php endif; ?>

            <?php if (!empty($features['saved_feeds'])): ?>
                <div class="org-card saved-feed-card">
                    <div class="org-card-head">
                        <h2>Saved feeds</h2>
                        <p class="muted"><?= $feed_tag_names !== [] ? 'Save discussions by board and tag for later reading.' : 'Save a board filter for later reading.' ?></p>
                    </div>
                    <?php if (empty($saved_feeds)): ?>
                        <p class="org-empty">No saved feeds yet.</p>
                    <?php else: ?>
                        <ul class="org-folder-list">
                            <?php foreach ($saved_feeds as $feed): ?>
                                <?php
                                $boardIds = $feed['filter']['board_ids'] ?? [];
                                $tagIds = $feed['filter']['tag_ids'] ?? [];
                                $boardCount = (int) $feed['readable_board_count'];
                                $summary = [$boardCount . ' board filter' . ($boardCount === 1 ? '' : 's')];
                                if ($tagIds !== [] && empty($features['tags'])) {
                                    $summary[] = 'Tag filters unavailable';
                                } elseif ($tagIds !== []) {
                                    $names = array_intersect_key($feed_tag_names, array_flip($tagIds));
                                    $tagCount = count($names);
                                    if ($tagCount > 0) {
                                        $summary[] = $tagCount . ' tag filter' . ($tagCount === 1 ? '' : 's') . ' (' . implode(', ', $names) . ')';
                                    }
                                    $unavailable = count($tagIds) - $tagCount;
                                    if ($unavailable > 0) {
                                        $summary[] = $unavailable . ' unavailable tag' . ($unavailable === 1 ? '' : 's');
                                    }
                                }
                                $summary[] = 'latest first';
                                $feedOld = $oldFor('feed-' . $feed['id']);
                                $keepUnavailable = $feed['filter'] === null && !array_key_exists('board_id', $feedOld)
                                    && !array_key_exists('board_ids', $feedOld) && !isset($feedOld['board_filter_present']);
                                $selectedIds = isset($feedOld['board_ids']) && is_array($feedOld['board_ids']) ? array_map('intval', $feedOld['board_ids'])
                                    : (array_key_exists('board_id', $feedOld) ? ((string) $feedOld['board_id'] === '' ? [] : [(int) $feedOld['board_id']]) : (isset($feedOld['board_filter_present']) ? [] : $boardIds));
                                $visibleIds = array_map(static fn (array $board): int => (int) $board['id'], $boardChoices);
                                $multi = count($boardIds) > 1 || count($selectedIds) > 1;
                                $feedDigest = $feedOld !== [] ? !empty($feedOld['digest_enabled']) : !empty($feed['digest_enabled']);
                                ?>
                                <li class="org-folder">
                                    <a class="org-folder-name" href="/feeds/saved/<?= (int) $feed['id'] ?>"><?= $e($feed['name']) ?></a>
                                    <span class="org-count"><?= !empty($feed['digest_enabled']) ? (!empty($digest_active) ? 'Digest on' : 'Daily digest is off') : 'Digest off' ?></span>
                                    <?php if (!empty($feed['digest_enabled']) && empty($digest_active)): ?><a href="/settings/notifications">Set daily digest schedule</a><?php endif; ?>
                                    <span class="org-items"><span><?= $e(implode(' · ', $summary)) ?></span></span>
                                    <details class="org-manage"<?= ($org_form ?? '') === 'feed-' . $feed['id'] ? ' open' : '' ?>>
                                        <summary aria-label="Manage feed <?= $e($feed['name']) ?>">Manage feed<span class="phone-label"><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></span></summary>
                                        <div class="org-manage-body">
                                     <?= $this->partial('partials/organization_error', ['org_form' => $org_form ?? '', 'org_errors' => $org_errors ?? [], 'form_key' => 'feed-' . $feed['id']]) ?>
                                    <form method="post" action="/settings/saved-feeds/<?= (int) $feed['id'] ?>" class="org-form">
                                        <?= $this->csrfField() ?>
                                        <?php if ($feed['filter'] !== null): ?><input type="hidden" name="board_filter_present" value="1"><?php endif; ?>
                                        <label for="feed-name-<?= (int) $feed['id'] ?>">Feed name</label>
                                        <input class="input input-small" id="feed-name-<?= (int) $feed['id'] ?>" name="name"<?php if ($invalidFor('feed-' . $feed['id'], 'name')): ?> aria-invalid="true" aria-describedby="feed-<?= (int) $feed['id'] ?>-name-error"<?php endif; ?> value="<?= $e($feedOld['name'] ?? $feed['name']) ?>" maxlength="80" required>
                                        <label for="feed-board-<?= (int) $feed['id'] ?>">Board filter<?= $multi ? ' (select none for all boards)' : '' ?></label>
                                        <select class="input input-small" id="feed-board-<?= (int) $feed['id'] ?>"<?php if ($invalidFor('feed-' . $feed['id'], 'board_id')): ?> aria-invalid="true" aria-describedby="feed-<?= (int) $feed['id'] ?>-board_id-error"<?php endif; ?> name="<?= $multi ? 'board_ids[]' : 'board_id' ?>"<?= $multi ? ' multiple' : '' ?>>
                                            <?php if ($keepUnavailable): ?><option disabled selected>Unavailable filter</option><?php endif; ?>
                                            <?php if (!$multi): ?><option value=""<?= $selectedIds === [] && !$keepUnavailable ? ' selected' : '' ?>>All boards</option><?php endif; ?>
                                            <?php foreach (array_diff($selectedIds, $visibleIds) as $selectedId): ?>
                                                <option value="<?= (int) $selectedId ?>" selected>Unavailable board</option>
                                            <?php endforeach; ?>
                                            <?php foreach ($boardChoices as $board): ?>
                                                <option value="<?= (int) $board['id'] ?>"<?= in_array((int) $board['id'], $selectedIds, true) ? ' selected' : '' ?>>#<?= $e($board['name']) ?></option>
                                            <?php endforeach; ?>
                                        </select>
                                        <?php if (!empty($features['tags']) && ($feed_tag_names !== [] || $tagIds !== [])): ?>
                                            <?= $this->partial('partials/saved_feed_tags', [
                                                'form_key' => 'feed-' . $feed['id'], 'tag_names' => $feed_tag_names,
                                                'old' => $feedOld, 'stored' => $tagIds,
                                                'invalid' => $invalidFor('feed-' . $feed['id'], 'tag_ids'),
                                            ]) ?>
                                        <?php endif; ?>
                                        <label class="switchline"><input class="switch" type="checkbox" role="switch" name="digest_enabled" value="1"<?= $feedDigest ? ' checked' : '' ?>><span class="switch-text">Digest</span></label>
                                        <button class="btn btn-small" type="submit">Update feed</button>
                                    </form>
                                    <form method="post" action="/settings/saved-feeds/<?= (int) $feed['id'] ?>/delete" class="org-form">
                                        <?= $this->csrfField() ?><button class="linkbtn danger" type="submit">Delete feed</button>
                                    </form>
                                        </div>
                                    </details>
                                    <?php if (!empty($feed['digest_enabled'])): ?>
                                        <form method="post" action="/settings/saved-feeds/<?= (int) $feed['id'] ?>" class="org-form">
                                            <?= $this->csrfField() ?><input type="hidden" name="digest_enabled" value="0"><button class="linkbtn" type="submit">Turn off digest</button>
                                        </form>
                                    <?php endif; ?>
                                </li>
                            <?php endforeach; ?>
                        </ul>
                    <?php endif; ?>
                    <?php
                    $createOld = $oldFor('feed-create');
                    $createBoardIds = is_array($createOld['board_ids'] ?? null)
                        ? array_map('intval', $createOld['board_ids']) : [(int) ($createOld['board_id'] ?? 0)];
                    $createMulti = count($createBoardIds) > 1;
                    ?>
                    <?= $this->partial('partials/organization_error', ['org_form' => $org_form ?? '', 'org_errors' => $org_errors ?? [], 'form_key' => 'feed-create']) ?>
                    <form id="saved-feeds-create" method="post" action="/settings/saved-feeds" class="inline-form org-form">
                        <?= $this->csrfField() ?>
                        <label class="field"><span>Feed name</span><input type="text" name="name" class="input input-small" maxlength="80" placeholder="Morning reading"<?php if ($invalidFor('feed-create', 'name')): ?> aria-invalid="true" aria-describedby="feed-create-name-error"<?php endif; ?> value="<?= $e($createOld['name'] ?? $suggested_feed_name) ?>" required></label>
                        <label class="field"><span>Board filter<?= $createMulti ? ' (select none for all boards)' : '' ?></span>
                        <select id="saved-feed-board-id"<?php if ($invalidFor('feed-create', 'board_id')): ?> aria-invalid="true" aria-describedby="feed-create-board_id-error"<?php endif; ?> name="<?= $createMulti ? 'board_ids[]' : 'board_id' ?>"<?= $createMulti ? ' multiple' : '' ?> class="input input-small">
                            <?php if (!$createMulti): ?><option value="">All boards</option><?php endif; ?>
                            <?php foreach ($boardChoices as $board): ?>
                                <option value="<?= (int) $board['id'] ?>"<?= in_array((int) $board['id'], $createBoardIds, true) ? ' selected' : '' ?>>#<?= $e($board['name']) ?></option>
                            <?php endforeach; ?>
                        </select>
                        </label>
                        <?php if ($feed_tag_names !== []): ?>
                            <?= $this->partial('partials/saved_feed_tags', [
                                'form_key' => 'feed-create', 'tag_names' => $feed_tag_names,
                                'old' => $createOld, 'suggested' => $suggested_feed_tags,
                                'invalid' => $invalidFor('feed-create', 'tag_ids'),
                            ]) ?>
                        <?php endif; ?>
                        <label class="switchline"><input class="switch" type="checkbox" role="switch" name="digest_enabled" value="1"<?php if ($invalidFor('feed-create', 'digest_enabled')): ?> aria-invalid="true" aria-describedby="feed-create-digest_enabled-error"<?php endif; ?><?= !empty($createOld['digest_enabled']) ? ' checked' : '' ?>><span class="switch-text">Digest</span></label>
                        <button class="btn btn-small" type="submit">Save feed</button>
                    </form>
                </div>
            <?php endif; ?>

            <?php if (!empty($features['bookmark_folders'])): ?>
                <div class="org-card bookmark-folder-card">
                    <div class="org-card-head">
                        <h2>Bookmark folders</h2>
                        <p class="muted">Group your starred topics into folders.</p>
                    </div>
                    <?php if (empty($bookmark_folders)): ?>
                        <p class="org-empty">No bookmark folders yet.</p>
                    <?php else: ?>
                        <ul class="bookmark-folder-list org-folder-list">
                            <?php foreach ($bookmark_folders as $folder): ?>
                                <li class="org-folder">
                                    <span class="org-folder-name"><?= $e($folder['name']) ?></span>
                                    <span class="org-count"><?= count($folder['threads'] ?? []) ?> thread<?= count($folder['threads'] ?? []) === 1 ? '' : 's' ?></span>
                                    <?php if (!empty($folder['threads'])): ?>
                                        <span class="org-items">
                                            <?php foreach ($folder['threads'] as $thread): ?>
                                                <a href="/t/<?= (int) $thread['id'] ?>-<?= $e($thread['slug']) ?>"><?= $e($thread['title']) ?></a>
                                            <?php endforeach; ?>
                                        </span>
                                    <?php endif; ?>
                                </li>
                            <?php endforeach; ?>
                        </ul>
                    <?php endif; ?>
                    <?php $createOld = $oldFor('bookmark-create'); ?>
                    <?= $this->partial('partials/organization_error', ['org_form' => $org_form ?? '', 'org_errors' => $org_errors ?? [], 'form_key' => 'bookmark-create']) ?>
                    <form method="post" action="/settings/bookmark-folders" class="inline-form org-form">
                        <?= $this->csrfField() ?>
                        <label class="field"><span>Bookmark folder name</span><input type="text" name="name" class="input input-small" maxlength="80" placeholder="Read later"<?php if ($invalidFor('bookmark-create', 'name')): ?> aria-invalid="true" aria-describedby="bookmark-create-name-error"<?php endif; ?> value="<?= $e($createOld['name'] ?? '') ?>" required></label>
                        <button class="btn btn-small" type="submit">New folder</button>
                    </form>
                    <?php if (!empty($bookmark_folders) && (!empty($starred_threads) || ($org_form ?? '') === 'bookmark-add')): ?>
                        <?php $addOld = $oldFor('bookmark-add'); ?>
                        <?= $this->partial('partials/organization_error', ['org_form' => $org_form ?? '', 'org_errors' => $org_errors ?? [], 'form_key' => 'bookmark-add']) ?>
                        <form method="post" action="/settings/bookmark-folders/add-thread" class="inline-form org-form">
                            <?= $this->csrfField() ?>
                            <label class="sr-only" for="bookmark-folder-id">Bookmark folder</label>
                            <select id="bookmark-folder-id" name="folder_id" class="input input-small" required>
                                <?php foreach ($bookmark_folders as $folder): ?>
                                    <option value="<?= (int) $folder['id'] ?>"<?= (int) ($addOld['folder_id'] ?? 0) === (int) $folder['id'] ? ' selected' : '' ?>><?= $e($folder['name']) ?></option>
                                <?php endforeach; ?>
                            </select>
                            <label class="sr-only" for="bookmark-thread-id">Starred topic</label>
                            <select id="bookmark-thread-id"<?php if ($invalidFor('bookmark-add', 'thread_id')): ?> aria-invalid="true" aria-describedby="bookmark-add-thread_id-error"<?php endif; ?> name="thread_id" class="input input-small" required>
                                <?php if (!empty($addOld['thread_id']) && !in_array((int) $addOld['thread_id'], array_map(static fn (array $thread): int => (int) $thread['id'], $starred_threads ?? []), true)): ?>
                                    <option value="<?= (int) $addOld['thread_id'] ?>" selected>Previously selected topic unavailable</option>
                                <?php endif; ?>
                                <?php foreach ($starred_threads as $thread): ?>
                                    <option value="<?= (int) $thread['id'] ?>"<?= (int) ($addOld['thread_id'] ?? 0) === (int) $thread['id'] ? ' selected' : '' ?>><?= $e($thread['title']) ?></option>
                                <?php endforeach; ?>
                            </select>
                            <button class="linkbtn" type="submit">Add thread</button>
                        </form>
                    <?php elseif (!empty($bookmark_folders)): ?>
                        <p class="org-empty">Star a topic, then file it in a bookmark folder.</p>
                    <?php endif; ?>
                </div>
            <?php endif; ?>
        </section>
    <?php endif; ?>
        </div>
    </div>
</div>
