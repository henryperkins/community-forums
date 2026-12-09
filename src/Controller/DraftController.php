<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\FeatureFlags;
use App\Core\NotFoundException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Repository\ServerDraftRepository;
use App\Security\WriteGate;

/**
 * Drafts view (P3-03). Browser-local drafts remain the offline fallback; the
 * server_drafts flag adds an authenticated sync ledger and no-JS management.
 */
final class DraftController extends Controller
{
    /** @param array<string,string> $params */
    public function index(Request $request, array $params = []): Response
    {
        if (!$this->container->get(FeatureFlags::class)->enabled('drafts')) {
            throw new NotFoundException('Not found.');
        }
        $user = $this->requireUser();
        $serverDrafts = [];
        if ($this->serverDraftsEnabled()) {
            $serverDrafts = $this->repo()->listForUser($user->id());
            foreach ($serverDrafts as &$draft) {
                $draft['resume_url'] = \App\Support\ComposerDraft::resumeUrl($draft);
                $draft['context_label'] = \App\Support\ComposerDraft::label($draft);
            }
            unset($draft);
        }
        return $this->view('account/drafts', [
            'server_drafts_enabled' => $this->serverDraftsEnabled(),
            'server_drafts' => $serverDrafts,
        ]);
    }

    /** @param array<string,string> $params */
    public function load(Request $request, array $params): Response
    {
        $user = $this->requireServerDrafts();
        $key = (string) ($params['key'] ?? '');
        return Response::json([
            'draft' => $this->repo()->findByContext($user->id(), $key),
            'user_id' => $user->id(),
            'context_key' => $key,
        ]);
    }

    /** @param array<string,string> $params */
    public function save(Request $request, array $params): Response
    {
        $user = $this->requireServerDrafts();
        $this->container->get(WriteGate::class)->assertCanWrite($user);
        try {
            $result = $this->repo()->save(
                $user->id(),
                (string) ($params['key'] ?? ''),
                max(0, $request->int('revision', 0)),
                $request->str('title'),
                (string) $request->post('body', ''),
                $this->metadata($request),
                $request->post('draft_id') === null ? null : max(0, $request->int('draft_id', 0)),
                max(1, (int) $this->config()->get('limits.post_body_max', 20000)),
            );
        } catch (ValidationException $e) {
            return Response::json(['error' => 'validation', 'messages' => $e->errors], 422);
        }
        if ($result['status'] === 'conflict') {
            return Response::json(['error' => 'conflict', 'server' => $result['server'] ?? null], 409);
        }
        return Response::json(['draft' => $result['draft'] ?? null]);
    }

    /** @param array<string,string> $params */
    public function discard(Request $request, array $params): Response
    {
        $user = $this->requireServerDrafts();
        $this->container->get(WriteGate::class)->assertCanWrite($user);
        try {
            if ($request->post('revision') !== null) {
                if ($request->int('draft_id', 0) < 1) { throw new ValidationException(['draft_id' => 'Reload the draft before clearing the server copy.']); }
                $result = $this->repo()->discardAtRevision($user->id(), (string) ($params['key'] ?? ''), max(0, $request->int('revision', 0)), $request->int('draft_id', 0));
                if ($result['status'] === 'conflict') { return Response::json(['error' => 'conflict', 'server' => $result['server']], 409); }
                return Response::json(['discarded' => true]);
            }
            $this->repo()->discardByContext($user->id(), (string) ($params['key'] ?? ''));
        } catch (ValidationException $e) {
            return Response::json(['error' => 'validation', 'messages' => $e->errors], 422);
        }
        return Response::json(['discarded' => true]);
    }

    /** @param array<string,string> $params */
    public function discardPage(Request $request, array $params): Response
    {
        $user = $this->requireServerDrafts();
        $this->container->get(WriteGate::class)->assertCanWrite($user);
        $draftId = (int) ($params['id'] ?? 0);
        $return = self::localPath($request->post('return'), '');

        if ($request->post('revision') !== null) {
            $contextKey = trim($request->str('context_key'));
            try {
                $result = $this->repo()->discardAtRevision($user->id(), $contextKey, max(0, $request->int('revision', 0)), $draftId);
            } catch (ValidationException) {
                return $this->redirectWithFlash($return !== '' ? $return : '/drafts', 'Reload the page before discarding this draft.', error: true);
            }
            if ($result['status'] === 'conflict') {
                return $this->redirectWithFlash(
                    $return !== '' ? $return : '/drafts',
                    'That draft changed in another tab. Review it before discarding.',
                    error: true,
                );
            }
            return $this->redirectWithFlash(
                $return !== '' ? $return : '/drafts',
                'Previous draft discarded.',
            );
        }

        $this->repo()->discardById($user->id(), $draftId);
        return $this->redirectWithFlash($return !== '' ? $return : '/drafts', 'Draft discarded.');
    }

    private function requireServerDrafts(): \App\Domain\User
    {
        if (!$this->serverDraftsEnabled()) {
            throw new NotFoundException('Not found.');
        }
        return $this->requireUser();
    }

    private function serverDraftsEnabled(): bool
    {
        return $this->container->get(FeatureFlags::class)->enabled('server_drafts');
    }

    private function repo(): ServerDraftRepository
    {
        return $this->container->get(ServerDraftRepository::class);
    }

    /** @return array<string,mixed> */
    private function metadata(Request $request): array
    {
        $raw = (string) $request->post('metadata', '{}');
        $decoded = json_decode($raw, true);
        $metadata = is_array($decoded) ? $decoded : [];
        if (array_key_exists('state', $metadata)) { $metadata['state'] = \App\Support\ComposerDraft::state($metadata['state']); }
        return $metadata;
    }
}
