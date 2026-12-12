<?php

declare(strict_types=1);

use App\Core\App;
use App\Core\Config;
use App\Core\Database;
use App\Core\Request;
use App\Security\ArrayRateLimiter;

require dirname(__DIR__, 2) . '/vendor/autoload.php';

/** Wait at a specified query while another committed session changes the fixture. */
final class ComposerRaceStatement extends PDOStatement
{
    protected function __construct(private Closure $onExecute) {}

    public function execute(?array $params = null): bool
    {
        ($this->onExecute)($this->queryString, false);
        $result = parent::execute($params);
        ($this->onExecute)($this->queryString, true);
        return $result;
    }
}

$input = json_decode(stream_get_contents(STDIN), true, flags: JSON_THROW_ON_ERROR);
$db = new Database($input['db']);
$pdo = $db->pdo();
$id = (int) $db->fetchValue('SELECT CONNECTION_ID()');
$released = false;
$sawEditLock = false;
$writes = ['post_update' => 0, 'attachment_update' => 0];
$pdo->setAttribute(PDO::ATTR_STATEMENT_CLASS, [ComposerRaceStatement::class, [function (string $sql, bool $after) use ($input, $id, &$released, &$sawEditLock, &$writes): void {
    $threadLock = str_starts_with($sql, 'SELECT * FROM threads WHERE id = ? FOR UPDATE');
    $sawEditLock = $sawEditLock || $threadLock;
    $atBarrier = match ($input['point']) {
        'edit', 'reply', 'topic_tool' => !$after && $threadLock,
        'solved_event' => !$after && $sawEditLock && str_contains($sql, 't.accepted_answer_post_id = p.id'),
        'topic' => !$after && str_starts_with($sql, 'SELECT * FROM boards WHERE id = ? FOR UPDATE'),
        'idempotency_insert' => !$after && str_starts_with($sql, 'INSERT INTO submission_idempotency'),
        'delete_post' => !$after && str_starts_with($sql, 'UPDATE posts SET is_deleted = 1'),
        'tag' => !$after && str_starts_with($sql, 'SELECT id FROM tags WHERE is_enabled = 1'),
        'membership' => !$after && str_starts_with($sql, 'SELECT 1 FROM board_members') && str_contains($sql, 'FOR UPDATE'),
        'thread_render' => !$after && $sawEditLock && str_starts_with($sql, 'SELECT COUNT(*) FROM posts WHERE thread_id = ?'),
        'response', 'after_response_hint' => $sawEditLock && $sql === 'SELECT * FROM posts WHERE id = ?'
            && $after === ($input['point'] === 'after_response_hint'),
    };
    if (!$released && $atBarrier) {
        file_put_contents($input['ready'], (string) $id);
        $until = microtime(true) + 25;
        while (!is_file($input['go'])) {
            if (microtime(true) >= $until) { throw new RuntimeException('Timed out waiting for the other database session'); }
            usleep(10000);
        }
        $released = true;
    }
    if ($after) { return; }
    if (str_starts_with($sql, 'UPDATE posts SET body')) { $writes['post_update']++; }
    if (str_starts_with($sql, 'UPDATE attachments') && str_contains($sql, 'finalized_at')) { $writes['attachment_update']++; }
}]]);
$app = new App(new Config($input['config']), $db, new ArrayRateLimiter());
$response = $app->handle(new Request('POST', $input['path'], [], $input['payload'], $input['cookies'], [
    'REMOTE_ADDR' => '127.0.0.1', 'HTTP_USER_AGENT' => 'composer-concurrent-phpunit',
]));
echo json_encode([
    'connection' => $id, 'barrier' => $released, 'status' => $response->status(),
    'location' => $response->getHeader('location'), 'writes' => $writes,
    'body' => $response->body(),
    'disclosed' => str_contains($response->body(), 'Protected committed sentinel'),
    'staff_link' => str_contains($response->body(), 'href="/mod/reports"'),
], JSON_THROW_ON_ERROR);
