<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Core\Response;

trait ReviewsThreadMerges
{
    protected function mergeToken(Response $review): string
    {
        $this->assertStatus(200, $review);
        self::assertSame(1, preg_match('/name="merge_token" value="([a-f0-9]{64})"/', $review->body(), $matches));
        return $matches[1];
    }

    protected function reviewAndMerge(int $source, int $target): Response
    {
        $path = "/mod/t/$source/merge";
        $input = ['target_thread_id' => $target];
        $token = $this->mergeToken($this->post($path, $input + ['intent' => 'review']));
        return $this->post($path, $input + ['intent' => 'confirm', 'merge_token' => $token]);
    }
}
