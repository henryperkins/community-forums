<?php /* What following a tag does, and where its topics and activity turn up. It
         stands above the topics on a computer and after them on a phone (ADR 0077). */ ?>
<p class="muted <?= $e($place) ?>" data-tag-follow-help>
    <?php if (!$primary): ?>Following this tag adds it to Followed tags in your navigation.<?php endif; ?>
    <?php if (!empty($features['engagement'])): ?>See its topics in <a href="/inbox?scope=for_you">For You</a>.<?php endif; ?>
    <?php if (!empty($features['community'])): ?>See its activity in <a href="/feed">Following</a>.<?php endif; ?>
</p>
