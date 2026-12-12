<?php /** @var \App\Core\View $this */ ?>
<?php
$errors = $poll_errors ?? [];
$old = $poll_old ?? [];
$first = array_key_first($errors);
$conflict = isset($errors['poll']);
$fields = [
    'question' => ['Question', null],
    'mode' => ['Mode', ['single' => 'Single choice', 'multiple' => 'Multiple choice']],
    'closes_in' => ['Closes', ['never' => 'Never', '1d' => 'In 1 day', '3d' => 'In 3 days', '1w' => 'In 1 week']],
    'options' => ['Options, one per line', null],
];
?>
<details class="poll-builder"<?= $errors ? ' open' : '' ?>>
    <summary><?= $conflict ? 'Your poll draft' : 'Add poll' ?><?= $this->partial('partials/icon', ['name' => 'chevron-right', 'class' => 'topic-tools-chevron']) ?></summary>
    <?php if ($conflict): ?>
        <p class="field-error" id="poll-error-poll" role="alert" data-thread-feedback tabindex="-1" autofocus><?= $e($errors['poll']) ?></p>
        <div class="stacked">
    <?php else: ?>
        <form class="stacked" method="post" action="/t/<?= (int) $thread_id ?>/poll">
            <?= $this->csrfField() ?>
            <?= $context_fields ?>
            <input type="hidden" name="return" value="<?= $e($thread_page_url) ?>">
            <p class="inbox-menu-note" id="poll-limits">Enter a question and 2 to 10 distinct choices, one per line. Use up to 255 characters each. Leave no blank lines.</p>
    <?php endif; ?>
    <?php foreach ($fields as $key => [$label, $choices]): ?>
        <?php
        $value = (string) ($old[$key] ?? ($choices ? array_key_first($choices) : ''));
        $description = isset($errors[$key]) ? 'poll-error-' . $key : (!$conflict && !$choices ? 'poll-limits' : '');
        ?>
        <div class="field">
            <label for="poll-field-<?= $key ?>"><?= $e($label) ?></label>
            <?php if (isset($errors[$key])): ?>
                <p id="poll-error-<?= $key ?>" class="field-error" role="alert" tabindex="-1"<?= $first === $key ? ' data-thread-feedback autofocus' : '' ?>><?= $e($errors[$key]) ?></p>
            <?php endif; ?>
            <?php if ($choices): ?>
                <select class="input" id="poll-field-<?= $key ?>" name="<?= $key ?>"<?= $conflict ? ' disabled' : '' ?><?= $description ? ' aria-invalid="true" aria-describedby="' . $description . '"' : '' ?>>
                    <?php if (!isset($choices[$value])): ?><option value="" selected disabled>Choose an option</option><?php endif; ?>
                    <?php foreach ($choices as $option => $text): ?>
                        <option value="<?= $option ?>"<?= $value === $option ? ' selected' : '' ?>><?= $e($text) ?></option>
                    <?php endforeach; ?>
                </select>
            <?php elseif ($key === 'question'): ?>
                <input class="input" id="poll-field-question" type="text" name="question" value="<?= $e($value) ?>"<?= $conflict ? ' readonly' : ' required' ?><?= isset($errors[$key]) ? ' aria-invalid="true"' : '' ?><?= $description ? ' aria-describedby="' . $description . '"' : '' ?>>
            <?php else: ?>
                <textarea class="input" id="poll-field-options" name="options" rows="5"<?= $conflict ? ' readonly' : ' required' ?><?= isset($errors[$key]) ? ' aria-invalid="true"' : '' ?><?= $description ? ' aria-describedby="' . $description . '"' : '' ?>>
<?= $e($value) ?></textarea>
            <?php endif; ?>
        </div>
    <?php endforeach; ?>
    <?php if ($conflict): ?>
        </div>
    <?php else: ?>
            <button class="btn btn-small" type="submit">Create poll</button>
        </form>
    <?php endif; ?>
</details>
