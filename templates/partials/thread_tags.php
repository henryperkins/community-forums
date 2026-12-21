<?php /** @var \App\Core\View $this */ ?>
<?php /* A topic's tags, as one row of links into /tags/{slug}. */ ?>
<div class="thread-study-tags"><?php foreach ($thread_tags as $tag): ?><?php
    $tagKind = \App\Support\TagTaxonomy::normalizeKind($tag['kind'] ?? null);
    $tagTone = \App\Support\TagTaxonomy::normalizeTone($tag['tone'] ?? null);
?><a class="tag" href="/tags/<?= $e(rawurlencode((string) $tag['slug'])) ?>" data-tag-kind="<?= $e($tagKind) ?>" data-tag-tone="<?= $e($tagTone) ?>"><?php if ($tagKind === 'primary'): ?><span class="primary-tag-dot" aria-hidden="true"></span><?php endif; ?><?= $e($tag['name']) ?></a><?php endforeach; ?></div>
