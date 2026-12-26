<?php

declare(strict_types=1);
namespace Tests\Unit\Support;

use App\Core\View;
use App\Domain\User;
use App\Support\Icons;
use App\Support\NotificationPresenter;
use PHPUnit\Framework\TestCase;

final class NotificationPresenterTest extends TestCase
{
    private function item(array $extra = []): array
    {
        self::assertTrue(class_exists(NotificationPresenter::class), 'Shared presenter must exist');
        return NotificationPresenter::item($extra + ['id' => 7, 'type' => 'reply', 'actor_display_name' => 'A Reader', 'thread_title' => 'A topic', 'is_read' => 0, 'created_at' => '2026-01-01 12:30:00'], new User(['id' => 2, 'username' => 'viewer']));
    }

    public function test_every_stored_event_has_copy_and_an_icon(): void
    {
        foreach (['reply' => 'replied to', 'new_thread' => 'started a topic', 'new_post' => 'posted in', 'mention' => 'mentioned you in', 'reaction' => 'reacted to your post', 'follow' => 'followed you', 'badge' => 'You earned a badge', 'solved' => 'Your answer was accepted', 'dm' => 'sent you a message', 'mod' => 'A moderator action affects you', 'announcement' => 'Announcement'] as $type => $copy) {
            $item = $this->item(['type' => $type, 'thread_id' => 1]);
            self::assertStringContainsString($copy, $item['message']);
            self::assertTrue(Icons::has($item['icon']), $type . ' draws a Fluent icon');
            $namesActor = in_array($type, ['reply', 'new_thread', 'new_post', 'mention', 'reaction', 'follow', 'dm'], true);
            self::assertSame($namesActor ? 'A Reader' : null, $item['actor']);
            self::assertStringNotContainsString('A Reader', $item['message']);
            self::assertSame(['id','type','icon','actor','message','context','is_read','created_at','relative_time','full_time','action_label'], array_keys($item));
        }
    }

    public function test_each_type_draws_the_icon_for_its_job(): void
    {
        // ADR 0060: the Comment family for discussion, Chat for direct
        // messages, the moderation shield; an unknown type draws the reply.
        $expected = ['reply' => 'reply', 'new_thread' => 'new-topic', 'new_post' => 'comment', 'mention' => 'mention', 'reaction' => 'reaction', 'follow' => 'follow', 'badge' => 'badge', 'solved' => 'solved', 'dm' => 'direct-message', 'mod' => 'shield', 'announcement' => 'announcement'];
        self::assertSame($expected, NotificationPresenter::ICONS);
        foreach ($expected as $type => $icon) {
            self::assertSame($icon, $this->item(['type' => $type])['icon']);
        }
        self::assertSame('reply', $this->item(['type' => 'something_new'])['icon']);
    }

    public function test_anonymous_missing_actors_and_targetless_appeals(): void
    {
        foreach (['Anonymous', null] as $actor) {
            $item = $this->item(['actor_display_name' => $actor, 'actor_username' => null]);
            self::assertSame([$actor ?? 'Someone', 'replied to'], [$item['actor'], $item['message']]);
        }
        self::assertSame('started a topic', $this->item(['type' => 'new_thread'])['message']);
        self::assertSame('reacted to your post', $this->item(['type' => 'reaction'])['message']);
        self::assertSame('reacted to your post', $this->item(['type' => 'reaction', 'thread_title' => null])['message']);
        $appeal = $this->item(['type' => 'mod', 'thread_id' => null, 'post_id' => null, 'conversation_id' => null, 'thread_title' => null]);
        self::assertSame('Your appeal has been resolved', $appeal['message']);
        self::assertSame('Acknowledge notification', $appeal['action_label']);
    }

    public function test_long_labels_survive_and_template_escapes_at_boundary(): void
    {
        $label = str_repeat('Long', 64) . '<script>alert(1)</script>';
        $item = $this->item(['actor_display_name' => $label, 'thread_title' => $label]);
        self::assertSame($label, $item['context']);
        self::assertSame($label, $item['actor']);
        $view = new View(dirname(__DIR__, 3) . '/templates');
        $view->share(['csrf_token' => 'token']);
        $html = $view->partial('partials/notification_row', ['item' => $item, 'return_path' => '/notifications']);
        self::assertStringNotContainsString('<script>', $html);
        self::assertSame(2, substr_count($html, '&lt;script&gt;'));
        self::assertStringContainsString('datetime="2026-01-01T12:30:00+00:00"', $html);
        self::assertStringContainsString('Unread.', $html);
        // The row draws the type's Fluent icon through the shared partial.
        self::assertStringContainsString('<span class="notification-icon"><svg class="icon icon-reply" viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="', $html);
        self::assertStringNotContainsString('stroke', $html);
    }
}
