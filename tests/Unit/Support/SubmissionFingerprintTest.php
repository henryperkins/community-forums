<?php

declare(strict_types=1);

namespace Tests\Unit\Support;

use App\Support\SubmissionFingerprint;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class SubmissionFingerprintTest extends TestCase
{
    public static function vectors(): iterable
    {
        $json = file_get_contents(__DIR__ . '/../../fixtures/submission-fingerprints.json');
        foreach (json_decode($json, true, flags: JSON_THROW_ON_ERROR) as $vector) {
            yield $vector['name'] => [$vector['payload'], $vector['fingerprint']];
        }
    }

    #[DataProvider('vectors')]
    public function test_browser_and_server_contract(array $payload, string $expected): void
    {
        $target = (int) $payload['target'];
        $body = $payload['body'];
        $anonymous = in_array($payload['is_anonymous'] ?? false, [true, 1, '1'], true);
        $actual = match ($payload['operation']) {
            'thread' => SubmissionFingerprint::forThread($target, $payload['title'], $body, $payload['tag_ids'], $anonymous),
            'reply' => SubmissionFingerprint::forReply($target, $body, $anonymous),
            'post_edit' => SubmissionFingerprint::forPostEdit($target, $payload['edit_base'], $body),
        };
        self::assertSame($expected, $actual);
    }
}
