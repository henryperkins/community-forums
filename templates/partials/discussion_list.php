<?php /** @var \App\Core\View $this */ ?>
<?php
use App\Support\TagFilter;
use App\Support\TagTaxonomy;

$onlyUnread = !empty($only_unread);
$sortQuery = $sort === 'active' ? [] : ['sort' => $sort];
$unreadQuery = $onlyUnread ? ['unread' => '1'] : [];
$activeSlugs = array_column($active_tags, 'slug');
$tagCounts = $tag_counts ?? [];
?>
<?php /* The tags that narrow Discussions, each with its way out. A tag's own page is the filter, so it prints none. */ ?>
<?php if ($active_tags !== [] && $path === '/discussions'): ?>
<div class="discussion-chips" role="group" aria-label="Active filters">
    <?php foreach ($active_tags as $activeTag): ?>
        <a class="discussion-chip" href="<?= $e(TagFilter::url('/discussions', TagFilter::queryForSlugs(array_diff($activeSlugs, [$activeTag['slug']])) + $sortQuery + $unreadQuery)) ?>" aria-label="Remove <?= $e($activeTag['name']) ?> filter"><span><?= $e($activeTag['name']) ?></span><?= $this->partial('partials/icon', ['name' => 'x']) ?></a>
    <?php endforeach; ?>
</div>
<?php endif; ?>
<?php if ($threads === []): ?>
    <?php /* Each empty state offers a way forward. Both blocks can show: an empty Unread view of two or more tags. */ ?>
    <?php if ($onlyUnread): ?>
        <div class="discussion-caught-up">
            <p>You’re caught up — no unread topics match this view.</p>
            <a class="btn" href="<?= $e(TagFilter::url($path, array_diff_key($query, ['unread' => true]))) ?>">Show all topics</a>
        </div>
    <?php endif; ?>
    <?php if (count($active_tags) >= 2): ?>
        <section class="discussion-empty-recovery" aria-labelledby="discussion-empty-heading">
            <?php /* Under the Unread lens the counts are unread topics, and read ones may still match. */ ?>
            <h2 id="discussion-empty-heading"><?= $onlyUnread ? 'No unread topics use all of these tags.' : 'No visible topics use all of these tags yet.' ?></h2>
            <p id="discussion-relax-heading">Relax to one subject</p>
            <ul aria-labelledby="discussion-relax-heading">
                <?php foreach ($active_tags as $activeTag): ?>
                    <?php
                    $relaxCount = (int) ($tagCounts[(int) $activeTag['id']] ?? 0);
                    $relaxKind = TagTaxonomy::normalizeKind($activeTag['kind'] ?? null);
                    ?>
                    <li><a href="<?= $e(TagFilter::url('/tags/' . rawurlencode((string) $activeTag['slug']), $sortQuery + $unreadQuery)) ?>" data-tag-kind="<?= $e($relaxKind) ?>" data-tag-tone="<?= $e(TagTaxonomy::normalizeTone($activeTag['tone'] ?? null)) ?>">
                        <?php if ($relaxKind === 'primary'): ?><span class="primary-tag-dot" aria-hidden="true"></span><?php endif; ?>
                        <span><?= $e($activeTag['name']) ?></span>
                        <span class="discussion-related-count"><?= $relaxCount ?> <?= $onlyUnread ? 'unread ' : '' ?><?= $relaxCount === 1 ? 'topic' : 'topics' ?></span>
                    </a></li>
                <?php endforeach; ?>
            </ul>
            <p class="discussion-empty-actions">
                <a class="btn" href="/discussions">Clear all filters</a>
                <a class="btn" href="<?= $e($compose_href) ?>">Start a topic with these tags</a>
            </p>
            <?php if (!empty($empty_search_href)): ?>
                <p><a class="discussion-empty-search" href="<?= $e($empty_search_href) ?>">Or search posts mentioning these terms</a></p>
            <?php endif; ?>
        </section>
    <?php endif; ?>
    <?php if (!$onlyUnread && count($active_tags) < 2): ?>
        <p class="empty"><?= count($active_tags) === 0 ? 'No discussions match this view.' : 'No visible topics use this tag in this view.' ?></p>
    <?php endif; ?>
<?php else: ?>
    <ul class="discussion-list" aria-label="Discussions">
        <?php foreach ($threads as $thread): ?>
            <?= $this->partial('partials/thread_row', [
                'presentation' => 'discussion', 't' => $thread, 'show_board' => $show_board,
                'tags' => $row_tags[$thread['id']] ?? [], 'tags_here' => $activeSlugs, 'return_to' => $origin,
                'sort' => $sort, 'unread_enabled' => !empty($unread_enabled),
            ]) ?>
        <?php endforeach; ?>
    </ul>
<?php endif; ?>
<?= $this->partial('partials/pagination', [
    'variant' => 'board', 'page' => $page, 'pages' => $pages,
    'base_url' => TagFilter::url($path, $query) . ($query === [] ? '?' : '&'),
]) ?>
