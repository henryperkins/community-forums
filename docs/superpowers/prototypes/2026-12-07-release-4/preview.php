<?php

declare(strict_types=1);

// Render the guest templates with a small read-only fixture from the scope.
if (PHP_SAPI !== 'cli-server') {
    http_response_code(404);
    return;
}

$root = dirname(__DIR__, 4);
$path = (string) parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'");
header('Cache-Control: no-store');

if ($path === '/preview.css') {
    header('Content-Type: text/css');
    readfile(__DIR__ . '/preview.css');
    return;
}
$assetPaths = [
    '/assets/app.css', '/assets/forum-base.css', '/assets/forum-theme.css',
    '/assets/app.js', '/assets/conversation-entry.js',
];
if (in_array($path, $assetPaths, true)) {
    header('Content-Type: ' . (str_ends_with($path, '.css') ? 'text/css' : 'text/javascript'));
    readfile($root . '/public' . $path);
    return;
}

// Other links show their application destinations, including the composer return URL.
if ($path === '/' && ($_GET['pane'] ?? null) === 'tags') {
    header('Location: /tags');
    return;
}
$subjects = [];
foreach ([
    ['ai-workflows', 'AI workflows', 'teal', 'Discuss how you use AI to draft, review and publish your work.'],
    ['plugins-and-integrations', 'Plugins and integrations', 'indigo', 'Connect plugins and services, and compare what works.'],
    ['site-operations', 'Site operations', 'amber', 'Keep sites running through updates and everyday maintenance.'],
] as $index => [$slug, $name, $tone, $description]) {
    $subjects[$slug] = [
        'id' => $index + 1, 'slug' => $slug, 'name' => $name, 'description' => $description,
        'kind' => 'primary', 'tone' => $tone, 'position' => 10 * ($index + 1),
        'thread_count' => 1, 'is_followed' => false,
    ];
}
$activeSlug = str_starts_with($path, '/tags/') ? substr($path, 6) : '';
$active = $subjects[$activeSlug] ?? null;
$available = in_array($path, ['/', '/tags', '/discussions'], true) || $active !== null;
if (!$available || array_diff(array_keys($_GET), ['baseline', 'pane']) || ($_GET['pane'] ?? 'boards') !== 'boards') {
    http_response_code(404);
    header('Content-Type: text/html; charset=utf-8');
    echo '<title>Design study</title><p>This screen belongs to the full forum. '
        . '<a href="/discussions">Return to the Discussions study</a>.</p>';
    return;
}

spl_autoload_register(static function (string $class) use ($root): void {
    if (str_starts_with($class, 'App\\')) {
        require $root . '/src/' . str_replace('\\', '/', substr($class, 4)) . '.php';
    }
});
require $root . '/src/Support/helpers.php';

$secondary = [];
foreach ([
    [4, 'editing', 'Editing', 1, 'Reviewing and revising published work.'],
    [5, 'wordpress', 'WordPress', 2, 'Questions about WordPress sites.'],
] as [$id, $slug, $name, $count, $description]) {
    $secondary[$slug] = [
        'id' => $id, 'slug' => $slug, 'name' => $name, 'description' => $description,
        'kind' => 'secondary', 'tone' => 'neutral', 'thread_count' => $count, 'is_followed' => false,
    ];
}
$topics = [];
$rowTags = [];
foreach ([
    ['ai-workflows', 'editing', 'What belongs in a human review of an AI-assisted draft?', 3, 2],
    ['plugins-and-integrations', 'wordpress', 'Debugging a plugin’s first API request', 4, 4],
    ['site-operations', 'wordpress', 'How do you roll back a plugin update?', 1, 7],
] as $index => [$slug, $secondSlug, $title, $replies, $hours]) {
    $id = $index + 1;
    $activity = gmdate('Y-m-d H:i:s', time() - $hours * 3600);
    $topics[$slug] = [
        'id' => $id, 'thread_id' => $id, 'slug' => slugify($title), 'title' => $title,
        'reply_count' => $replies, 'created_at' => $activity, 'last_post_at' => $activity,
        'board_slug' => 'general', 'board_name' => 'General discussion', 'author_display_name' => 'Forum member',
    ];
    $rowTags[$id] = [$subjects[$slug], $secondary[$secondSlug]];
}
$board = [
    'id' => 1, 'name' => 'General discussion', 'slug' => 'general', 'visibility' => 'public',
    'description' => 'Questions and ideas for the community.', 'topics' => array_values($topics),
    'thread_count' => count($topics), 'post_count' => count($topics) + array_sum(array_column($topics, 'reply_count')),
];
$nav = [['category' => ['name' => 'Community'], 'boards' => [$board], 'show_heading' => true]];
$view = new App\Core\View($root . '/templates');
$view->share([
    'site_name' => 'RetroBoards', 'current_user' => null, 'features' => ['tags' => true, 'community' => true],
    'flash' => [], 'csrf_token' => '', 'request_path' => $path, 'request_return_url' => $path,
    'appearance' => [
        'theme' => 'system', 'density' => 'comfortable', 'icon_size' => 'standard',
        'font_size' => isset($_SERVER['HTTP_X_SCOPE_LARGE']) ? 'large' : 'medium',
    ],
    'nav' => $nav, 'primary_tags' => static fn (): array => array_values($subjects),
    'asset_urls' => [], 'app_url' => '', 'asset_version' => 'scope',
]);

// Apply the study to rendered HTML so the runtime templates remain available for the baseline comparison.
$baseline = isset($_GET['baseline']);
if ($path === '/') {
    $html = $view->render('home', [
        'pane' => 'boards', 'directory_groups' => $nav,
        'directory_totals' => ['boards' => 1, 'topics' => $board['thread_count'], 'posts' => $board['post_count']],
    ]);
    if (!$baseline) {
        $html = preg_replace(
            '~(<header class="forum-directory__hero">.*?</h1>)~s',
            '$1 <a class="subject-entry" href="/tags#first-primary-tag">Browse by subject</a>', $html, 1,
        );
    }
} elseif ($path === '/tags') {
    $html = $view->render('tags/index', ['tags' => array_values($subjects + $secondary), 'tag_query' => '']);
    if (!$baseline) {
        $html = preg_replace(
            '~(<a href="[^"]+" data-directory-tag="[^"]+" data-tag-kind="primary")~',
            '$1 id="first-primary-tag"', $html, 1,
        );
    }
} else {
    $choices = $subjects + $secondary;
    unset($choices[$activeSlug]);
    $tagQuery = $active === null ? [] : ['tag' => $activeSlug];
    $listing = [
        'tag' => $active, 'active_tags' => $active === null ? [] : [$active], 'filter_tags' => array_values($choices),
        'related_tags' => [], 'search_href' => $active === null ? null : '/search?tag=' . $activeSlug,
        'save_feed_href' => null, 'sort' => 'active',
        'sorts' => ['active' => 'Latest activity', 'newest' => 'Newest', 'unanswered' => 'Unanswered', 'solved' => 'Solved'],
        'path' => $path, 'query' => [], 'origin' => $path, 'show_board' => false, 'page' => 1, 'pages' => 1,
        'threads' => $active === null ? array_values($topics) : [$topics[$activeSlug]], 'row_tags' => $rowTags,
    ];
    $html = $view->render($active === null ? 'discussions' : 'tags/show', [
        'listing' => $listing, 'tag' => $active, 'expanded_feeds' => true,
        'compose_href' => '/compose?' . http_build_query($tagQuery + ['return' => $path]),
    ]);
    if (!$baseline && $active === null) {
        $links = [];
        foreach (array_slice($subjects, 0, 3) as $subject) {
            $links[] = sprintf(
                '<li><a href="/tags/%s" data-tag-kind="primary" data-tag-tone="%s">'
                . '<span class="primary-tag-dot" aria-hidden="true"></span>%s</a></li>',
                rawurlencode($subject['slug']), $view->e($subject['tone']), $view->e($subject['name']),
            );
        }
        $shortcuts = '<nav class="subject-shortcuts" aria-labelledby="find-subject">'
            . '<div><h2 id="find-subject">Browse by subject</h2><a href="/tags">All tags</a></div>'
            . '<ul>' . implode('', $links) . '</ul></nav>';
        $html = str_replace('<div class="discussion-controls"', $shortcuts . '<div class="discussion-controls"', $html);
    } elseif (!$baseline) {
        $heading = '<div class="discussion-heading"><h1 class="subject-title" data-tag-kind="primary" data-tag-tone="'
            . $view->e($active['tone']) . '"><span class="primary-tag-dot" aria-hidden="true"></span>';
        $html = str_replace('<div class="discussion-heading"><h1>', $heading, $html);
    }
}
if (!$baseline) {
    $html = preg_replace(
        '~(<a class="discussion-tag"[^>]*data-tag-kind="primary"[^>]*>)(.*?)</a>~s',
        '$1<span class="subject-pill">$2</span></a>', $html,
    );
    $html = str_replace('</head>', '<link rel="stylesheet" href="/preview.css"></head>', $html);
}
echo $html;
