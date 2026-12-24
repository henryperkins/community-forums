<?php /** @var \App\Core\View $this */ ?>
<?php /* Params: at, class, mode, read_out (default true; false for a time that repeats the one beside it), now (shared instant for paired forms). */ ?>
<time class="<?= $e($class ?? '') ?>"<?= ($read_out ?? true) ? '' : ' aria-hidden="true"' ?> datetime="<?= $e(\App\Support\DmTime::iso($at ?? null)) ?>" title="<?= $e(($at ?? '') . ' UTC') ?>" data-dm-time="<?= $e($mode ?? 'relative') ?>"><?= $e(\App\Support\DmTime::label($at ?? null, $mode ?? 'relative', $now ?? null)) ?></time>
