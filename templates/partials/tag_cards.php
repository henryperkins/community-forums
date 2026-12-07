<ul class="tag-catalogue-list">
    <?php foreach ($tags as $tag): ?>
        <?php $count = (int) $tag['thread_count']; ?>
        <li><a href="/tags/<?= $e($tag['slug']) ?>" data-directory-tag="<?= $e($tag['slug']) ?>">
            <?= $this->partial('partials/icon', ['name' => 'tag']) ?>
            <span class="tag-card-copy"><strong><?= $e($tag['name']) ?></strong>
                <?php if (!empty($tag['description'])): ?><span class="tag-desc"><?= $e($tag['description']) ?></span><?php endif; ?>
            </span>
            <span class="tag-card-facts"><span class="tag-count"><?= $count ?> topic<?= $count === 1 ? '' : 's' ?></span><?php if ($tag['is_followed']): ?><span class="tag-followed">Followed</span><?php endif; ?></span>
        </a></li>
    <?php endforeach; ?>
</ul>
