<ul class="tag-catalogue-list">
    <?php foreach ($tags as $index => $tag): ?>
        <?php
        $count = (int) $tag['thread_count'];
        $kind = \App\Support\TagTaxonomy::normalizeKind($tag['kind'] ?? null);
        $tone = \App\Support\TagTaxonomy::normalizeTone($tag['tone'] ?? null);
        ?>
        <li><a<?= !empty($anchorFirst) && $index === 0 ? ' id="first-primary-tag"' : '' ?> href="/tags/<?= $e(rawurlencode((string) $tag['slug'])) ?>" data-directory-tag="<?= $e((string) $tag['slug']) ?>" data-tag-kind="<?= $e($kind) ?>" data-tag-tone="<?= $e($tone) ?>">
            <?php if ($kind === 'primary'): ?><span class="primary-tag-dot" aria-hidden="true"></span><?php else: ?><?= $this->partial('partials/icon', ['name' => 'tag']) ?><?php endif; ?>
            <span class="tag-card-copy"><strong><?= $e($tag['name']) ?></strong>
                <?php if (!empty($tag['description'])): ?><span class="tag-desc"><?= $e($tag['description']) ?></span><?php endif; ?>
            </span>
            <span class="tag-card-facts"><span class="tag-count"><?= $count ?><span class="tag-count-unit"> topic<?= $count === 1 ? '' : 's' ?></span></span><?php if ($tag['is_followed']): ?><span class="tag-followed">Following</span><?php endif; ?></span>
        </a></li>
    <?php endforeach; ?>
</ul>
