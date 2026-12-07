<?php

declare(strict_types=1);

namespace App\Controller;

use App\Core\FeatureFlags;
use App\Core\ForbiddenException;
use App\Core\NotFoundException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Repository\BoardMemberRepository;
use App\Repository\TagRepository;
use App\Service\TagService;
use App\Repository\ThreadRepository;
use App\Security\AuthorityGate;
use App\Security\BoardPolicy;
use App\Security\Cap;
use App\Security\WriteGate;
use App\Service\FollowService;
use App\Support\Str;

final class TagController extends Controller
{
    private const ADMIN_PAGE_SIZE = 8;

    public function index(Request $request): Response
    {
        $this->requireTags();
        $user = $this->currentUser();
        return $this->view('tags/index', [
            'tags' => $this->container->get(TagRepository::class)->catalogForViewer($user?->id() ?? 0, $user?->isAdmin() ?? false, $request->str('q')),
            'tag_query' => $request->str('q'),
        ]);
    }

    /** @param array<string,string> $params */
    public function show(Request $request, array $params): Response
    {
        $this->requireTags();
        return (new DiscussionController($this->container))->listing($request, $params['slug']);
    }

    /** @param array<string,string> $params */
    public function follow(Request $request, array $params): Response
    {
        $this->requireTags();
        if (!$this->container->get(FeatureFlags::class)->enabled('expanded_feeds')) {
            throw new NotFoundException('Not found.');
        }
        $user = $this->requireUser();
        $tag = $this->container->get(TagRepository::class)->findBySlug((string) ($params['slug'] ?? ''));
        if ($tag === null || (int) ($tag['is_enabled'] ?? 0) !== 1 || (string) ($tag['visibility'] ?? 'public') !== 'public') {
            throw new NotFoundException('Tag not found.');
        }
        $following = $this->container->get(FollowService::class)->toggleTarget($user, 'tag', (int) $tag['id']);
        return $this->redirectWithFlash('/tags/' . (string) $tag['slug'], $following ? 'Tag followed.' : 'Tag unfollowed.');
    }

    public function admin(Request $request): Response
    {
        $this->requireTags();
        $this->requireAdmin();
        return $this->renderAdminTags($request);
    }

    public function create(Request $request): Response
    {
        $this->requireTags();
        $admin = $this->requireAdmin();
        $this->container->get(WriteGate::class)->assertCanWrite($admin);
        $slug = '';
        try {
            [$slug, $name, $description] = $this->validateTag($request);
            $this->container->get(TagRepository::class)->create($slug, $name, $description, $admin->id());
        } catch (ValidationException $e) {
            return $this->renderAdminTags($request, 422, $e->errors, $this->oldTagInput($request), 'create');
        } catch (\PDOException $e) {
            if ((string) $e->getCode() !== '23000') {
                throw $e;
            }
            return $this->renderAdminTags(
                $request,
                422,
                ['slug' => $this->duplicateSlugMessage($slug)],
                $this->oldTagInput($request),
                'create',
            );
        }
        return $this->redirectWithFlash('/admin/tags', 'Tag created.');
    }

    /** @param array<string,string> $params */
    public function update(Request $request, array $params): Response
    {
        $this->requireTags();
        $this->container->get(WriteGate::class)->assertCanWrite($this->requireAdmin());
        $id = (int) ($params['id'] ?? 0);
        if ($this->container->get(TagRepository::class)->find($id) === null) {
            throw new NotFoundException('Tag not found.');
        }
        $slug = '';
        try {
            [$slug, $name, $description] = $this->validateTag($request);
            $enabled = $request->post('enabled') !== null;
            $visibility = (string) $request->post('visibility', 'public');
            $this->container->get(TagRepository::class)->update($id, $slug, $name, $description, $enabled, $visibility);
        } catch (ValidationException $e) {
            return $this->renderAdminTags($request, 422, $e->errors, $this->oldTagInput($request, $id), 'update');
        } catch (\PDOException $e) {
            if ((string) $e->getCode() !== '23000') {
                throw $e;
            }
            return $this->renderAdminTags(
                $request,
                422,
                ['slug' => $this->duplicateSlugMessage($slug)],
                $this->oldTagInput($request, $id),
                'update',
            );
        }
        return $this->redirectWithFlash('/admin/tags', 'Tag updated.');
    }

    /**
     * Confirmation page for a tag merge (GET). Merging retags every thread and
     * deletes the source tag — irreversible mass-retagging — so it shows the
     * affected-thread count before the POST (ADMIN §9.4 "show impact").
     *
     * @param array<string,string> $params
     */
    public function mergeConfirm(Request $request, array $params): Response
    {
        $this->requireTags();
        $this->requireAdmin();
        try {
            $model = $this->container->get(TagService::class)
                ->mergeConfirmation((int) ($params['id'] ?? 0), (int) $request->int('target_id', 0));
        } catch (ValidationException) {
            return $this->redirectWithFlash('/admin/tags', 'Choose a different target tag to merge into.');
        }

        return $this->view('admin/tag_merge_confirm', $model);
    }

    /** @param array<string,string> $params */
    public function merge(Request $request, array $params): Response
    {
        $this->requireTags();
        $admin = $this->requireAdmin();
        $this->container->get(WriteGate::class)->assertCanWrite($admin);
        try {
            $this->container->get(TagService::class)
                ->merge((int) ($params['id'] ?? 0), (int) $request->post('target_id', 0), $admin->id());
        } catch (ValidationException) {
            return $this->redirectWithFlash('/admin/tags', 'Choose a different target tag.');
        }
        return $this->redirectWithFlash('/admin/tags', 'Tag merged.');
    }

    public function addAlias(Request $request, array $params): Response
    {
        return $this->editAlias($request, (int) $params['id'], true);
    }

    public function removeAlias(Request $request, array $params): Response
    {
        return $this->editAlias($request, (int) $params['id'], false);
    }

    private function editAlias(Request $request, int $id, bool $add): Response
    {
        $this->requireTags();
        $this->container->get(WriteGate::class)->assertCanWrite($this->requireAdmin());
        $repo = $this->container->get(TagRepository::class);
        $alias = $request->str('alias_slug');
        try {
            if ($add) { $repo->addAlias($id, $alias); }
            else { $repo->removeAlias($id, $alias); }
        } catch (ValidationException $e) {
            return $this->renderAdminTags($request, 422, $e->errors, ['id' => $id, 'alias_slug' => $alias], 'alias');
        }
        return $this->redirectWithFlash('/admin/tags?' . http_build_query([
            'q' => $request->str('q'), 'sort' => $request->str('sort', 'usage'), 'page' => max(1, $request->int('page', 1)),
        ]), $add ? 'Alias added.' : 'Alias removed.');
    }

    /** @param array<string,string> $params */
    public function updateThread(Request $request, array $params): Response
    {
        $this->requireTags();
        $user = $this->requireUser();
        $threadId = (int) ($params['id'] ?? 0);
        $thread = $this->container->get(ThreadRepository::class)->findWithBoard($threadId);
        if ($thread === null || (int) ($thread['is_deleted'] ?? 0) === 1) {
            throw new NotFoundException('Thread not found.');
        }
        if ((int) ($thread['board_tags_enabled'] ?? 1) !== 1) {
            throw new ForbiddenException('Tags are disabled for this board.');
        }

        $this->container->get(WriteGate::class)->assertCanWrite($user);
        $boardId = (int) $thread['board_id'];
        // An archived board is frozen for everyone — no admin/moderator carve-out.
        if ((int) ($thread['board_is_archived'] ?? 0) === 1) {
            throw new ForbiddenException('This board is archived and is read-only.');
        }
        // Posting rights are the single tagging gate (archive-aware via canPost):
        // no role carve-out, so admins/moderators are bound by the same rules.
        // The capability predicate is the only thing routed through the gate —
        // assertCanWrite/isMember/archived above stay exactly where they were
        // (Phase 5 Inc 6 Task 5 [STATE-KEEP]).
        $isMember = $this->container->get(BoardMemberRepository::class)->isMember($boardId, $user->id());
        $policy = $this->container->get(BoardPolicy::class);
        $gate = $this->container->get(AuthorityGate::class);
        $canTag = $gate->allows(
            fn (): bool => $policy->canPost(
                [
                    'visibility' => $thread['board_visibility'],
                    'post_min_role' => $thread['board_post_min_role'] ?? 'user',
                    'is_archived' => $thread['board_is_archived'] ?? 0,
                ],
                $user,
                $isMember,
            ),
            $user,
            Cap::THREAD_TAG,
            ['board_id' => $boardId],
            'TagController::updateThread',
        );
        if (!$canTag) {
            throw new ForbiddenException('You cannot tag this thread.');
        }

        $tagIds = array_map('intval', (array) $request->post('tag_ids', []));
        $this->container->get(TagRepository::class)->setForThread($threadId, $tagIds, $user->id());
        return $this->redirectWithFlash('/t/' . $threadId . '-' . (string) $thread['slug'], 'Tags updated.');
    }

    private function requireTags(): void
    {
        if (!$this->container->get(FeatureFlags::class)->enabled('tags')) {
            throw new NotFoundException('Not found.');
        }
    }

    /**
     * @param array<string,string> $errors
     * @param array<string,mixed> $old
     */
    private function renderAdminTags(Request $request, int $status = 200, array $errors = [], array $old = [], ?string $errorForm = null): Response
    {
        $query = $request->str('q');
        $sort = $request->str('sort', 'usage');
        $sort = in_array($sort, ['usage', 'name'], true) ? $sort : 'usage';
        $requestedPage = max(1, $request->int('page', 1));
        $repo = $this->container->get(TagRepository::class);
        $total = $repo->countForAdmin($query);
        $pageCount = max(1, (int) ceil($total / self::ADMIN_PAGE_SIZE));
        $page = min($requestedPage, $pageCount);

        $rows = $repo->allForAdmin($query, $sort, self::ADMIN_PAGE_SIZE, ($page - 1) * self::ADMIN_PAGE_SIZE);
        return $this->view('admin/tags', [
            'tags' => $rows,
            'aliases' => $repo->aliasesForTags(array_column($rows, 'id')),
            'merge_targets' => $repo->allEnabledForAdmin(),
            'q' => $query,
            'sort' => $sort,
            'page' => $page,
            'page_count' => $pageCount,
            'per_page' => self::ADMIN_PAGE_SIZE,
            'total' => $total,
            'base_query' => array_filter(
                ['q' => $query, 'sort' => $sort],
                static fn (string $value): bool => $value !== '',
            ),
            'errors' => $errors,
            'old' => $old,
            'error_form' => $errorForm,
        ], $status);
    }

    private function duplicateSlugMessage(string $slug): string
    {
        return 'A tag with the slug “' . $slug . '” already exists. Merge into it rather than adding a twin.';
    }

    /** @return array<string,mixed> */
    private function oldTagInput(Request $request, ?int $id = null): array
    {
        return [
            'id' => $id,
            'name' => $request->str('name'),
            'slug' => $request->str('slug'),
            'description' => $request->str('description'),
            'visibility' => $request->str('visibility') !== '' ? $request->str('visibility') : 'public',
            'enabled' => $request->post('enabled') !== null,
        ];
    }

    /** @return array{0:string,1:string,2:?string} */
    private function validateTag(Request $request): array
    {
        $name = trim((string) $request->str('name'));
        if ($name === '' || mb_strlen($name) > 80) {
            throw new ValidationException(['name' => 'Tag name must be 1-80 characters.']);
        }
        $rawSlug = trim((string) $request->str('slug'));
        // An explicitly typed over-length slug is an error, not a silent
        // truncation (round-2 audit finding 5) — name over-length already 422s.
        if ($rawSlug !== '' && mb_strlen($rawSlug) > 64) {
            throw new ValidationException(['slug' => 'Tag slug must be 64 characters or fewer.']);
        }
        $slug = Str::slug($rawSlug !== '' ? $rawSlug : $name, 64);
        $description = trim((string) $request->str('description'));
        return [$slug, $name, $description !== '' ? mb_substr($description, 0, 255) : null];
    }
}
