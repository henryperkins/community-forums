<?php

declare(strict_types=1);

use App\Repository\TagRepository;

// Reuse the guarded browser database, member and public discussion fixtures.
require __DIR__ . '/tag-first-fixture.php';

$db->transaction(function () use ($db): void {
    $tags = new TagRepository($db);
    $admin = (int) $db->fetchValue("SELECT id FROM users WHERE username = 'admin'");
    $tag = $tags->findBySlug('keyboards')['id'] ?? $tags->create('keyboards', 'Keyboards', null, $admin);
    $thread = $db->fetchValue("SELECT id FROM threads WHERE title = 'Mobile layout looks great' ORDER BY id LIMIT 1");
    $db->run('INSERT IGNORE INTO thread_tags (thread_id, tag_id, added_by, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$thread, $tag, $admin]);
    $long = $tags->findBySlug('long-navigation-subject')['id'] ?? $tags->create('long-navigation-subject', str_repeat('Navigation', 8), null, $admin);
    $shortcuts = $db->fetchValue("SELECT id FROM threads WHERE title = 'Share your favourite keyboard shortcuts' ORDER BY id LIMIT 1");
    $db->run('INSERT IGNORE INTO thread_tags (thread_id, tag_id, added_by, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$shortcuts, $long, $admin]);
});
