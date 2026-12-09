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
        ($this->onExecute)($this->queryString);
        return parent::execute($params);
    }
}

$input = json_decode(stream_get_contents(STDIN), true, flags: JSON_THROW_ON_ERROR);
$db = new Database($input['db']);
$pdo = $db->pdo();
$id = (int) $db->fetchValue('SELECT CONNECTION_ID()');
$released = false;
$sawEditLock = false;
$writes = ['post_update' => 0, 'attachment_update' => 0];
$pdo->setAttribute(PDO::ATTR_STATEMENT_CLASS, [ComposerRaceStatement::class, [function (string $sql) use ($input, $id, &$released, &$sawEditLock, &$writes): void {
    $threadLock = str_starts_with($sql, 'SELECT * FROM threads WHERE id = ? FOR UPDATE');
    $sawEditLock = $sawEditLock || $threadLock;
    $atBarrier = match ($input['point']) {
        'edit' => $threadLock,
        'topic' => str_starts_with($sql, 'SELECT * FROM boards WHERE id = ? FOR UPDATE'),
        'reply' => $threadLock,
        'response' => $sawEditLock && $sql === 'SELECT * FROM posts WHERE id = ?',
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
    'disclosed' => str_contains($response->body(), 'Protected committed sentinel'),
], JSON_THROW_ON_ERROR);
