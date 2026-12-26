<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Core\App;
use App\Core\Config;
use App\Core\Database;
use App\Core\Request;
use App\Core\Response;
use App\Domain\User;
use App\Repository\BoardRepository;
use App\Repository\BoardMemberRepository;
use App\Repository\BoardModeratorRepository;
use App\Repository\ProtectedOwnerRepository;
use App\Repository\RoleAssignmentRepository;
use App\Repository\RoleCapabilityRepository;
use App\Repository\CategoryRepository;
use App\Repository\PostRepository;
use App\Repository\SessionRepository;
use App\Repository\SettingRepository;
use App\Repository\ThreadRepository;
use App\Repository\UserRepository;
use App\Security\ArrayRateLimiter;
use App\Security\BoardPolicy;
use App\Security\CapabilityResolver;
use App\Security\PasswordHasher;
use App\Security\WriteGate;
use App\Service\LegacyAuthorityProjection;
use App\Service\PostingService;
use App\Support\HtmlSanitizer;
use App\Support\Markdown;
use LogicException;
use PDO;
use PHPUnit\Framework\TestCase as BaseTestCase;

/**
 * Base for integration tests. Each test runs inside a transaction that is rolled
 * back in tearDown (fast isolation), drives the real App kernel in-process via a
 * cookie-jar HTTP client, and tracks the CSRF secret so POSTs are authenticated.
 */
abstract class TestCase extends BaseTestCase
{
    protected PDO $pdo;
    protected Database $db;
    protected Config $config;
    protected App $app;
    protected ArrayRateLimiter $rateLimiter;

    /** @var array<string,string> */
    protected array $cookies = [];
    protected ?string $csrfSecret = null;

    protected function setUp(): void
    {
        $this->pdo = $GLOBALS['__RB_TEST_PDO'];
        $this->config = $GLOBALS['__RB_TEST_CONFIG'];

        $this->db = new Database($GLOBALS['__RB_TEST_DBCONFIG']);
        $this->db->setPdo($this->pdo);

        $this->pdo->beginTransaction();

        $this->rateLimiter = new ArrayRateLimiter();
        $this->app = new App($this->config, $this->db, $this->rateLimiter);

        $this->cookies = [];
        $this->csrfSecret = null;
    }

    protected function tearDown(): void
    {
        if ($this->pdo->inTransaction()) {
            $this->pdo->rollBack();
        }
    }

    /**
     * Temporarily leave the per-test rollback transaction for integration
     * checks that must observe a real commit boundary from another connection.
     * The callback owns any transactions it starts; a fresh cleanup transaction
     * is always restored for the remainder of the test and tearDown().
     */
    protected function withoutHarnessTransaction(callable $callback): mixed
    {
        if (!$this->pdo->inTransaction()) {
            throw new LogicException('the test harness transaction is not active');
        }

        $this->pdo->commit();
        try {
            return $callback();
        } finally {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            $this->pdo->beginTransaction();
        }
    }

    // ---- HTTP client ------------------------------------------------------

    /** @param array<string,mixed> $query */
    protected function get(string $path, array $query = []): Response
    {
        return $this->request('GET', $path, [], $query);
    }

    /** @param array<string,mixed> $body */
    protected function post(string $path, array $body = [], bool $withToken = true): Response
    {
        if ($withToken && !array_key_exists('_token', $body)) {
            $body['_token'] = $this->csrfToken();
        }
        return $this->request('POST', $path, $body, []);
    }

    /**
     * POST with custom server variables, used for trusted-proxy and client-IP
     * rate-limit coverage.
     *
     * @param array<string,mixed> $body
     * @param array<string,string> $server
     */
    protected function postWithServer(string $path, array $body, array $server, bool $withToken = true): Response
    {
        if ($withToken && !array_key_exists('_token', $body)) {
            $body['_token'] = $this->csrfToken();
        }
        return $this->requestWithServer('POST', $path, $body, [], $server);
    }

    /**
     * @param array<string,mixed> $body
     * @param array<string,mixed> $query
     * @param array<string,mixed> $files
     */
    protected function request(string $method, string $path, array $body, array $query, array $files = []): Response
    {
        return $this->requestWithServer($method, $path, $body, $query, [], $files);
    }

    /**
     * @param array<string,mixed> $body
     * @param array<string,mixed> $query
     * @param array<string,string> $server
     * @param array<string,mixed> $files
     */
    protected function requestWithServer(string $method, string $path, array $body, array $query, array $server = [], array $files = []): Response
    {
        $request = new Request($method, $path, $query, $body, $this->cookies, array_merge([
            'REMOTE_ADDR' => '127.0.0.1',
            'HTTP_USER_AGENT' => 'phpunit',
        ], $server), $files);

        $response = $this->app->handle($request);
        $this->applyCookies($response);
        $this->refreshSecret();
        return $response;
    }

    /**
     * POST a multipart form with one uploaded file. $file is the $_FILES-shaped
     * entry (name/type/tmp_name/error/size).
     *
     * @param array<string,mixed> $body
     * @param array<string,mixed> $file
     */
    protected function postFile(string $path, string $field, array $file, array $body = [], bool $withToken = true): Response
    {
        if ($withToken && !array_key_exists('_token', $body)) {
            $body['_token'] = $this->csrfToken();
        }
        return $this->request('POST', $path, $body, [], [$field => $file]);
    }

    /**
     * Write $bytes to a temp file and return a $_FILES-shaped entry for it.
     *
     * @return array{name:string,type:string,tmp_name:string,error:int,size:int}
     */
    protected function fakeUpload(string $bytes, string $name = 'image.png', string $type = 'image/png'): array
    {
        $tmp = tempnam(sys_get_temp_dir(), 'rbup');
        file_put_contents($tmp, $bytes);
        return ['name' => $name, 'type' => $type, 'tmp_name' => $tmp, 'error' => UPLOAD_ERR_OK, 'size' => strlen($bytes)];
    }

    /** A small valid PNG as raw bytes (GD-encoded). */
    protected function pngBytes(int $w = 8, int $h = 8): string
    {
        $im = imagecreatetruecolor($w, $h);
        imagefilledrectangle($im, 0, 0, $w - 1, $h - 1, imagecolorallocate($im, 10, 120, 200));
        ob_start();
        imagepng($im);
        return (string) ob_get_clean();
    }

    protected function csrfToken(): string
    {
        return $this->csrfSecret === null ? '' : hash_hmac('sha256', 'rb-csrf-token', $this->csrfSecret);
    }

    private function applyCookies(Response $response): void
    {
        foreach ($response->cookieHeaders() as $header) {
            $parts = explode(';', $header);
            [$name, $value] = array_pad(explode('=', $parts[0], 2), 2, '');
            $name = rawurldecode(trim($name));
            $value = rawurldecode(trim($value));

            $deleting = $value === '';
            foreach ($parts as $segment) {
                if (stripos(trim($segment), 'Max-Age=0') === 0) {
                    $deleting = true;
                }
            }

            if ($deleting) {
                unset($this->cookies[$name]);
            } else {
                $this->cookies[$name] = $value;
            }
        }
    }

    /** Keep the CSRF secret in sync with the current cookie/session state. */
    private function refreshSecret(): void
    {
        if (isset($this->cookies['rb_session'])) {
            $id = hash('sha256', $this->cookies['rb_session']);
            $secret = $this->db->fetchValue('SELECT csrf_secret FROM sessions WHERE id = ?', [$id]);
            if ($secret !== false && $secret !== null) {
                $this->csrfSecret = (string) $secret;
                return;
            }
        }
        if (isset($this->cookies['rb_csrf'])) {
            $this->csrfSecret = $this->cookies['rb_csrf'];
            return;
        }
        $this->csrfSecret = null;
    }

    /** Programmatically authenticate as a user for subsequent requests. */
    protected function actingAs(array $userRow): void
    {
        $raw = bin2hex(random_bytes(32));
        $id = hash('sha256', $raw);
        $secret = bin2hex(random_bytes(32));

        (new SessionRepository($this->db))->create([
            'id' => $id,
            'user_id' => (int) $userRow['id'],
            'csrf_secret' => $secret,
            'user_agent' => 'phpunit',
            'expires_at' => gmdate('Y-m-d H:i:s', time() + 86400),
        ]);

        $this->cookies['rb_session'] = $raw;
        unset($this->cookies['rb_csrf']);
        $this->csrfSecret = $secret;
    }

    protected function logoutClient(): void
    {
        $this->cookies = [];
        $this->csrfSecret = null;
    }

    /**
     * Phase 5 Inc 8: rebuild the kernel with a scripted outbound OAuth/OIDC
     * HTTP client (the App constructor's fourth test seam) so provider flows
     * run end-to-end without the network.
     */
    protected function withOAuthHttp(\App\Service\OAuth\HttpClient $http): void
    {
        $this->app = new App($this->config, $this->db, $this->rateLimiter, $http);
    }

    /**
     * Phase 5 Inc 6: enable the capabilities flag (settings override) and rebuild
     * the kernel with CAPABILITIES_MODE=enforce so routes decide via the resolver.
     *
     * @param array<string,bool> $extraFlags additional feature-flag overrides
     */
    protected function withCapabilitiesEnforced(array $extraFlags = []): void
    {
        (new SettingRepository($this->db))->set('features', ['capabilities' => true] + $extraFlags);
        $items = $this->config->all();
        $items['capabilities']['mode'] = 'enforce';
        $this->app = new App(new Config($items), $this->db, $this->rateLimiter);
    }


    /**
     * The canonical hand-wired CapabilityResolver for tests that bypass the
     * container (mirrors the App::buildContainer() binding).
     */
    protected function capabilityResolver(): CapabilityResolver
    {
        return new CapabilityResolver(
            new RoleCapabilityRepository($this->db),
            new RoleAssignmentRepository($this->db),
            new LegacyAuthorityProjection(new BoardModeratorRepository($this->db)),
            new ProtectedOwnerRepository($this->db),
            new BoardRepository($this->db),
            new BoardMemberRepository($this->db),
            new BoardPolicy(),
            new WriteGate(),
        );
    }

    // ---- Seeding ----------------------------------------------------------

    /**
     * @param array<string,mixed> $attrs
     * @return array<string,mixed> the users row
     */
    protected function makeUser(array $attrs = []): array
    {
        $users = new UserRepository($this->db);
        $username = $attrs['username'] ?? ('u' . bin2hex(random_bytes(4)));
        $id = $users->create([
            'username' => $username,
            'email' => $attrs['email'] ?? ($username . '@example.test'),
            'password_hash' => (new PasswordHasher())->hash($attrs['password'] ?? 'password123'),
            'display_name' => $attrs['display_name'] ?? null,
            'role' => $attrs['role'] ?? 'user',
            'status' => $attrs['status'] ?? 'active',
        ]);
        if (($attrs['status'] ?? 'active') !== 'active' || isset($attrs['suspended_until'])) {
            $users->setStatus($id, $attrs['status'] ?? 'active', $attrs['suspended_until'] ?? null);
        }
        return $users->find($id);
    }

    /** @param array<string,mixed> $attrs */
    protected function makeAdmin(array $attrs = []): array
    {
        return $this->makeUser(['role' => 'admin'] + $attrs);
    }

    protected function userEntity(array $row): User
    {
        return User::fromRow($row);
    }

    protected function makeCategory(string $name = 'General'): int
    {
        return (new CategoryRepository($this->db))->create($name);
    }

    /** @param array<string,mixed> $attrs */
    protected function makeBoard(int $categoryId, array $attrs = []): array
    {
        $boards = new BoardRepository($this->db);
        $slug = $attrs['slug'] ?? ('b' . bin2hex(random_bytes(4)));
        $id = $boards->create([
            'category_id' => $categoryId,
            'slug' => $slug,
            'name' => $attrs['name'] ?? 'Board ' . $slug,
            'description' => $attrs['description'] ?? null,
            'visibility' => $attrs['visibility'] ?? 'public',
            'post_min_role' => $attrs['post_min_role'] ?? 'user',
            'allow_anonymous' => $attrs['allow_anonymous'] ?? 0,
            'link_previews_enabled' => $attrs['link_previews_enabled'] ?? 0,
        ]);
        return $boards->find($id);
    }

    /** @return array{thread_id:int, slug:string} */
    protected function makeThread(array $boardRow, array $authorRow, string $title = 'A topic', string $body = 'Opening post body.'): array
    {
        return $this->posting()->createThread(
            $this->userEntity($authorRow),
            ['board_id' => (int) $boardRow['id'], 'title' => $title, 'body' => $body],
        );
    }

    /** The edit version for a fixture's currently published Markdown. */
    protected function editBase(int $postId): string
    {
        return \App\Support\SubmissionFingerprint::editBase($postId, (string) $this->posts()->find($postId)['body']);
    }

    /**
     * The composer whose board is settled: where a visitor lands after logging in
     * from a board, and where an empty board's own button leads. A board's page
     * has New in the header alone, which names the board and leaves the choice.
     */
    protected function fixedBoardComposer(string $slug, array $query = []): Response
    {
        $page = $this->get('/c/' . $slug, $query);
        $this->assertStatus(200, $page);
        $dom = new \DOMDocument();
        $dom->loadHTML($page->body(), LIBXML_NOERROR | LIBXML_NOWARNING);
        $href = (new \DOMXPath($dom))->evaluate('string(//header[@class="forum-bar"]//a[starts-with(@href, "/compose")]/@href)');
        self::assertSame('/compose', parse_url($href, PHP_URL_PATH));
        parse_str((string) parse_url($href, PHP_URL_QUERY), $params);
        self::assertSame($slug, $params['board']);
        $form = $this->get('/compose', ['origin' => 'board'] + $params);
        $this->assertStatus(200, $form);
        return $form;
    }

    protected function posting(): PostingService
    {
        return new PostingService(
            $this->db,
            new ThreadRepository($this->db),
            new PostRepository($this->db),
            new BoardRepository($this->db),
            new UserRepository($this->db),
            new Markdown(new HtmlSanitizer()),
            new WriteGate(),
            new BoardPolicy(),
            $this->config,
        );
    }

    // ---- Convenience accessors -------------------------------------------

    protected function users(): UserRepository
    {
        return new UserRepository($this->db);
    }

    protected function threads(): ThreadRepository
    {
        return new ThreadRepository($this->db);
    }

    protected function posts(): PostRepository
    {
        return new PostRepository($this->db);
    }

    protected function boards(): BoardRepository
    {
        return new BoardRepository($this->db);
    }

    // ---- Assertions -------------------------------------------------------

    protected function assertStatus(int $expected, Response $response): void
    {
        self::assertSame($expected, $response->status(), 'Unexpected HTTP status. Body: ' . substr($response->body(), 0, 400));
    }

    protected function assertRedirect(Response $response, ?string $location = null): void
    {
        self::assertContains($response->status(), [301, 302, 303], 'Expected a redirect status.');
        if ($location !== null) {
            self::assertSame($location, $response->getHeader('location'));
        }
    }

    protected function assertRedirectContains(Response $response, string $needle): void
    {
        self::assertContains($response->status(), [301, 302, 303], 'Expected a redirect status.');
        self::assertStringContainsString($needle, (string) $response->getHeader('location'));
    }

    protected function assertSeeText(Response $response, string $text): void
    {
        self::assertStringContainsString($text, $response->body());
    }

    protected function assertDontSeeText(Response $response, string $text): void
    {
        self::assertStringNotContainsString($text, $response->body());
    }
}
