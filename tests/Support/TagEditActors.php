<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Repository\BoardModeratorRepository;

/** The seven actors of spec B3.1. Each case: actor row, topic, whether the actor may edit its tags. */
trait TagEditActors
{
    /**
     * @param array<string,mixed> $admin
     * @return array<string,array{0:array<string,mixed>,1:array{thread_id:int,slug:string},2:bool}>
     */
    private function tagEditCases(array $admin): array
    {
        $category = $this->makeCategory();
        $open = $this->makeBoard($category);
        $raised = $this->makeBoard($category);
        $author = $this->makeUser(['username' => 'tag_author']);
        $deputy = $this->makeUser(['username' => 'tag_deputy']);
        $suspended = $this->makeUser(['username' => 'tag_suspended']);
        $openTopic = $this->makeThread($open, $author);
        $raisedTopic = $this->makeThread($raised, $author);
        $suspendedTopic = $this->makeThread($open, $suspended);
        // Raise the floor after the author posted: the author keeps a topic they can no longer post beside.
        $this->db->run("UPDATE boards SET post_min_role = 'moderator' WHERE id = ?", [(int) $raised['id']]);
        (new BoardModeratorRepository($this->db))->assign((int) $raised['id'], (int) $deputy['id']);
        $this->db->run("UPDATE users SET status = 'suspended', suspended_until = NULL WHERE id = ?", [(int) $suspended['id']]);
        return [
            'author' => [$author, $openTopic, true],
            'author below the posting floor' => [$author, $raisedTopic, false],
            'assigned deputy below the floor' => [$deputy, $raisedTopic, true],
            'unassigned global moderator' => [$this->makeUser(['username' => 'tag_global_mod', 'role' => 'moderator']), $openTopic, false],
            'member who can post' => [$this->makeUser(['username' => 'tag_member']), $openTopic, false],
            'administrator' => [$admin, $openTopic, true],
            'suspended author' => [$suspended, $suspendedTopic, false],
        ];
    }
}
