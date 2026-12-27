<?php /** @var \App\Core\View $this */ ?>
<?php
/**
 * The choices of a search (ADRs 0077, 0078): how many answers there are, then
 * what to look in, which tags and which order.
 *
 * They are buttons of the search form, printed after its other fields, so words
 * that are typed and not searched for yet go along with a choice, and of two
 * values with one name the pressed button's is the last, which is the one read.
 * A choice may come before the words, so it skips the browser's check of them.
 *
 *   count      ?string  "4 results"
 *   scopes     array<string,string>
 *   scope      string
 *   orders     array<string,string>
 *   order      string
 *   subjects   list<array{slug:string,name:string,kind?:string,tone?:string,position?:int}>
 *   filtered   bool  One or more tags are already applied.
 */
use App\Support\TagTaxonomy;

$subjects = $subjects ?? [];
$rank = static fn (array $tag): array => TagTaxonomy::normalizeKind($tag['kind'] ?? null) === 'primary'
    ? [0, (int) ($tag['position'] ?? 0)]
    : [1, 0];
usort($subjects, static fn (array $a, array $b): int => $rank($a) <=> $rank($b) ?: strcasecmp((string) $a['name'], (string) $b['name']));
$menu = function (string $name, string $summary, string $group, array $options, string $current): void { ?>
    <details class="inbox-menu plain-menu" name="inbox-controls" data-inbox-menu data-inbox-menu-align="end">
        <summary aria-label="<?= $this->e($summary) ?>: <?= $this->e($options[$current]) ?>"><?= $this->e($options[$current]) ?><?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></summary>
        <div class="inbox-menu-panel" role="group" aria-label="<?= $this->e($group) ?>">
            <?php foreach ($options as $value => $label): ?>
                <button type="submit" formnovalidate name="<?= $this->e($name) ?>" value="<?= $this->e((string) $value) ?>"<?= $value === $current ? ' aria-current="true"' : '' ?>><?= $this->e($label) ?></button>
            <?php endforeach; ?>
        </div>
    </details>
<?php };
?>
<div class="search-tools" role="group" aria-label="Search view">
    <?php if (($count ?? null) !== null): ?><span class="search-count"><?= $e($count) ?></span><?php endif; ?>
    <div class="search-menus">
    <?php $menu('scope', 'Show', 'Scope', $scopes, $scope); ?>
    <?php if ($subjects !== [] || $filtered): ?>
    <details class="inbox-menu plain-menu" name="inbox-controls" data-inbox-menu data-inbox-menu-align="end">
        <summary>Tags<?= $this->partial('partials/icon', ['name' => 'chevron-down']) ?></summary>
        <div class="inbox-menu-panel search-subjects" data-menu-panel role="group" aria-labelledby="search-tags-title">
            <h2 id="search-tags-title">Filter by tag</h2>
            <button type="submit" formnovalidate name="tags" value=""<?= !$filtered ? ' aria-current="true"' : '' ?>>Any tag</button>
            <?php foreach ($subjects as $subject): ?>
                <?php $primary = TagTaxonomy::normalizeKind($subject['kind'] ?? null) === 'primary'; ?>
                <button type="submit" formnovalidate name="tag" value="<?= $e($subject['slug']) ?>"<?php if ($primary): ?> data-tag-kind="primary" data-tag-tone="<?= $e(TagTaxonomy::normalizeTone($subject['tone'] ?? null)) ?>"<?php endif; ?>><?php if ($primary): ?><span class="primary-tag-dot" aria-hidden="true"></span><?php endif; ?><span><?= $e($subject['name']) ?></span></button>
            <?php endforeach; ?>
            <a href="/tags">Browse all tags</a>
        </div>
    </details>
    <?php endif; ?>
    <?php $menu('order', 'Sort', 'Order', $orders, $order); ?>
    </div>
</div>
