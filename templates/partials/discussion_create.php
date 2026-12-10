<?php /* Members also have the context row's create menu; phones hide this one for them (data-member-create). */ ?>
<a class="btn discussion-create" href="<?= $e($href) ?>"<?= ($current_user ?? null) !== null ? ' data-member-create' : '' ?>><?= $this->partial('partials/icon', ['name' => 'new-topic']) ?>New topic</a>
