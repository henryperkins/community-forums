<?php /* The subjects that share topics with the ones in view. Each adds itself to them. */ ?>
<nav class="<?= $e($class) ?>" aria-labelledby="<?= $e($id) ?>">
    <h2 id="<?= $e($id) ?>">Related tags</h2>
    <ul>
        <?php foreach ($related as $tag): ?>
            <li><a class="discussion-related-tag" data-related-tag="<?= $e($tag['slug']) ?>" href="<?= $e($url($tag['slug'])) ?>">
                <?= $this->partial('partials/icon', ['name' => 'plus']) ?><span class="sr-only">Add </span><span><?= $e($tag['name']) ?></span>
                <span aria-hidden="true">·</span>
                <span class="discussion-related-count"><?= (int) $tag['thread_count'] ?> <?= (int) $tag['thread_count'] === 1 ? 'topic' : 'topics' ?></span>
            </a></li>
        <?php endforeach; ?>
    </ul>
</nav>
