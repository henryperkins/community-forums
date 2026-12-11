<?php

declare(strict_types=1);

namespace Tests\Integration\Service;

use App\Core\Config;
use App\Core\Telemetry;
use App\Repository\BoardMemberRepository;
use App\Repository\BoardModeratorRepository;
use App\Repository\BoardRepository;
use App\Repository\ModerationLogRepository;
use App\Repository\TagRepository;
use App\Security\AuthorityGate;
use App\Security\BoardAuthority;
use App\Security\BoardPolicy;
use App\Security\WriteGate;
use App\Service\ResolverShadow;
use App\Service\TagService;
use App\Service\ThreadReadService;
use Tests\Support\TagEditActors;
use Tests\Support\TestCase;

final class TagEditAuthorityParityTest extends TestCase
{
    use TagEditActors;

    /** @var list<string> */
    private array $lines = [];

    public function test_both_arms_agree_with_the_resolver_for_every_actor(): void
    {
        $telemetry = new Telemetry(new Config(['telemetry' => ['enabled' => true]]), function (string $line): void {
            $this->lines[] = $line;
        });
        $gate = new AuthorityGate($this->capabilityResolver(), new ResolverShadow($this->capabilityResolver(), $telemetry), $telemetry, AuthorityGate::MODE_SHADOW);
        $authority = new BoardAuthority(new WriteGate(), new BoardModeratorRepository($this->db), new BoardRepository($this->db), $gate);
        $members = new BoardMemberRepository($this->db);
        $service = new TagService(
            $this->db, new TagRepository($this->db), new ModerationLogRepository($this->db), new WriteGate(),
            $this->threads(), $this->boards(), $members, new BoardPolicy(),
            new ThreadReadService($this->threads(), new BoardPolicy(), $members, $authority), $authority, $gate,
        );
        foreach ($this->tagEditCases($this->makeAdmin()) as $name => [$actor, $topic, $allowed]) {
            $thread = $this->threads()->findWithBoard((int) $topic['thread_id']);
            $user = $this->users()->findEntity((int) $actor['id']);
            self::assertSame($allowed, $service->canEditThreadTags($user, $thread, $members->isMember((int) $thread['board_id'], $user->id())), $name);
        }
        self::assertSame([], array_values(array_filter($this->lines, static fn (string $line): bool => str_contains($line, 'resolver.shadow_mismatch'))));
    }
}
