<?php

declare(strict_types=1);

namespace App\Service;

use App\Core\Config;
use App\Core\ValidationException;
use App\Domain\User;
use App\Repository\DigestActivityRepository;
use App\Repository\SettingRepository;
use App\Controller\UnsubscribeController;
use App\Security\AppKeyRing;
use App\Support\SavedFeedFilter;
use Throwable;

/** Versioned source snapshots contain no rendered or private content. */
final class DigestService
{
    public function __construct(
        private DigestActivityRepository $activity,
        private NotificationVisibilityService $visibility,
        private Config $config,
        private ?SettingRepository $settings = null,
    ) {}

    public function snapshot(User $viewer, string $fromUtc, string $toUtc, int $maxPostId): array
    {
        $scope = $this->visibility->scope($viewer, true);
        $window = [
            'version' => 1,
            'window_start_utc' => $fromUtc,
            'window_end_utc' => $toUtc,
            'max_post_id' => $maxPostId,
        ];
        return $window + ['sources' => [
            'subscriptions' => $this->activity->sources($viewer->id()),
            'saved_feeds' => $this->activity->snapshotSavedSources($viewer->id(), $window, $scope),
        ]];
    }

    /** Preserve JSON object/list types at every durable payload boundary. */
    public static function parsePayload(string $json): ?array
    {
        $decoded = json_decode($json);
        if (!$decoded instanceof \stdClass || !($decoded->sources ?? null) instanceof \stdClass
            || !is_array($decoded->sources->subscriptions ?? null)
            || !is_array($decoded->sources->saved_feeds ?? null)) {
            return null;
        }
        $payload = get_object_vars($decoded);
        $sources = get_object_vars($decoded->sources);
        foreach ($sources['subscriptions'] as $key => $source) {
            if (!$source instanceof \stdClass) { return null; }
            $sources['subscriptions'][$key] = get_object_vars($source);
        }
        foreach ($sources['saved_feeds'] as $key => $source) {
            if (!$source instanceof \stdClass || !($source->filter ?? null) instanceof \stdClass) { return null; }
            $filter = get_object_vars($source->filter);
            // Preserve the JSON types of all board, tag and post ID lists.
            $sources['saved_feeds'][$key] = get_object_vars($source);
            $sources['saved_feeds'][$key]['filter'] = $filter;
        }
        $payload['sources'] = $sources;
        return self::validPayload($payload) ? $payload : null;
    }

    public static function validPayload(array $payload): bool
    {
        if (($payload['version'] ?? null) !== 1 || !is_int($payload['max_post_id'] ?? null)
            || $payload['max_post_id'] < 0 || !is_array($payload['sources'] ?? null)
            || !is_array($payload['sources']['subscriptions'] ?? null)
            || !is_array($payload['sources']['saved_feeds'] ?? null)
            || !array_is_list($payload['sources']['subscriptions']) || !array_is_list($payload['sources']['saved_feeds'])) {
            return false;
        }
        foreach (['window_start_utc', 'window_end_utc'] as $field) {
            $value = $payload[$field] ?? null;
            if (!is_string($value)) { return false; }
            try {
                $date = \DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $value, new \DateTimeZone('UTC'));
            } catch (\ValueError) {
                // Valid JSON strings may contain NUL bytes rejected by PHP's parser.
                return false;
            }
            if ($date === false || $date->format('Y-m-d H:i:s') !== $value) { return false; }
        }
        if ($payload['window_start_utc'] > $payload['window_end_utc']) { return false; }
        foreach ($payload['sources']['subscriptions'] as $source) {
            if (!is_array($source) || !in_array($source['target_type'] ?? null, ['thread', 'board'], true)
                || !is_int($source['target_id'] ?? null) || $source['target_id'] <= 0) { return false; }
        }
        foreach ($payload['sources']['saved_feeds'] as $source) {
            if (!is_array($source) || !is_int($source['id'] ?? null) || $source['id'] <= 0
                || !SavedFeedFilter::valid($source['filter'] ?? null)) { return false; }
            if (SavedFeedFilter::tagIds($source['filter']) === []) {
                if (array_key_exists('post_ids', $source)) { return false; }
                continue;
            }
            $postIds = $source['post_ids'] ?? null;
            if (!is_array($postIds) || !array_is_list($postIds)) { return false; }
            $seen = [];
            foreach ($postIds as $id) {
                if (!is_int($id) || $id <= 0 || $id > $payload['max_post_id'] || isset($seen[$id])) { return false; }
                $seen[$id] = true;
            }
        }
        return true;
    }

    public function render(?User $viewer, array $payload): ?array
    {
        if ($viewer === null) { return null; }
        if (!self::validPayload($payload)) {
            throw new ValidationException(['digest' => 'invalid_digest_payload']);
        }
        $scope = $this->visibility->scope($viewer, true);
        if (empty($scope['features']['notifications']) || empty($scope['features']['email'])) { return null; }
        $threads = $this->activity->activity($viewer->id(), $payload, $scope);
        if ($threads === []) { return null; }
        $rendered = $this->renderThreads($threads);
        // Signed with the active key; the sender records its id when the message
        // is actually handed to the transport (ADR 0059).
        $key = AppKeyRing::fromConfig($this->config)->active();
        $unsub = UnsubscribeController::link((string) $this->config->get('app.url', ''), $viewer->email(), $key->hmacKey());
        $rendered['text'] .= "\n\nUnsubscribe from these emails: " . $unsub;
        $rendered['html'] .= '<p><a href="' . htmlspecialchars($unsub, ENT_QUOTES) . '">Unsubscribe</a></p>';
        $rendered['unsubscribe_key_id'] = $key->hmacId;
        return $rendered;
    }

    private function siteName(): string
    {
        $fallback = (string) $this->config->get('app.name', 'RetroBoards');
        if ($this->settings === null) {
            return $fallback;
        }
        try {
            return $this->settings->getString('site_name', $fallback);
        } catch (Throwable) {
            return $fallback;
        }
    }

    /**
     * @param array<int,array{thread_id:int,title:string,slug:string,n:int}> $threads
     * @return array{subject:string,text:string,html:string}
     */
    private function renderThreads(array $threads): array
    {
        $base = rtrim((string) $this->config->get('app.url', ''), '/');
        $app = $this->siteName();
        $subject = 'Your daily digest — ' . count($threads) . ' active ' . (count($threads) === 1 ? 'thread' : 'threads');
        $lines = [];
        $html = ['<p>New activity since your last digest:</p><ul>'];
        foreach ($threads as $t) {
            $url = $base . '/t/' . $t['thread_id'] . '-' . $t['slug'];
            $lines[] = sprintf('- %s (%d new) %s', $t['title'], $t['n'], $url);
            $html[] = '<li><a href="' . htmlspecialchars($url, ENT_QUOTES) . '">' . htmlspecialchars($t['title'], ENT_QUOTES) . '</a> (' . $t['n'] . ' new)</li>';
        }
        $html[] = '</ul>';
        return [
            'subject' => $subject,
            'text' => "$app daily digest\n\n" . implode("\n", $lines),
            'html' => implode('', $html),
        ];
    }

}
