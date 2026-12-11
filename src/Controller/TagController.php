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
use App\Support\TagTaxonomy;

final class TagController extends Controller
{
    private const ADMIN_PAGE_SIZE = 8;
    private const ADMIN_SORTS = ['usage', 'name', 'primary'];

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
            [$slug, $name, $description, $kind, $tone, $position] = $this->validateTag($request, false);
            $this->container->get(TagRepository::class)->create(
                $slug,
                $name,
                $description,
                $admin->id(),
                $kind ?? TagTaxonomy::DEFAULT_KIND,
                $tone ?? TagTaxonomy::DEFAULT_TONE,
                $position ?? 0,
            );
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
        return $this->redirectWithFlash($this->adminTagsUrl($request), 'Tag created.');
    }

    /** @param array<string,string> $params */
    public function update(Request $request, array $params): Response
    {
        $this->requireTags();
        $this->container->get(WriteGate::class)->assertCanWrite($this->requireAdmin());
        $id = (int) ($params['id'] ?? 0);
        $existing = $this->container->get(TagRepository::class)->find($id);
        if ($existing === null) {
            throw new NotFoundException('Tag not found.');
        }
        $slug = '';
        try {
            [$slug, $name, $description, $kind, $tone, $position] = $this->validateTag($request, true);
            $enabled = $request->post('enabled') !== null;
            $visibility = (string) $request->post('visibility', 'public');
            $this->container->get(TagRepository::class)->update(
                $id,
                $slug,
                $name,
                $description,
                $enabled,
                $visibility,
                $kind,
                $tone,
                $position,
            );
        } catch (ValidationException $e) {
            return $this->renderAdminTags($request, 422, $e->errors, $this->oldTagInput($request, $id, $existing), 'update');
        } catch (\PDOException $e) {
            if ((string) $e->getCode() !== '23000') {
                throw $e;
            }
            return $this->renderAdminTags(
                $request,
                422,
                ['slug' => $this->duplicateSlugMessage($slug)],
                $this->oldTagInput($request, $id, $existing),
                'update',
            );
        }
        return $this->redirectWithFlash($this->adminTagsUrl($request), 'Tag updated.');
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
        $admin = $this->requireAdmin();
        $service = $this->container->get(TagService::class);
        $alias = $request->str('alias_slug');
        try {
            if ($add) { $service->addAlias($admin, $id, $alias); }
            else { $service->removeAlias($admin, $id, $alias); }
        } catch (ValidationException $e) {
            return $this->renderAdminTags($request, 422, $e->errors, ['id' => $id, 'alias_slug' => $alias], 'alias');
        }
        $sort = $request->str('sort', 'usage');
        $sort = in_array($sort, self::ADMIN_SORTS, true) ? $sort : 'usage';
        return $this->redirectWithFlash('/admin/tags?' . http_build_query([
            'q' => $request->str('q'), 'sort' => $sort, 'page' => max(1, $request->int('page', 1)),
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
        // Return to the page the form was on, keeping where the reader came from.
        $page = max(1, $request->int('page', 1));
        $query = http_build_query(($page > 1 ? ['page' => $page] : []) + $this->readingOrigin($request, $boardId));
        return $this->redirectWithFlash('/t/' . $threadId . '-' . (string) $thread['slug'] . ($query !== '' ? '?' . $query : ''), 'Tags updated.');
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
        $sort = in_array($sort, self::ADMIN_SORTS, true) ? $sort : 'usage';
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

    private function adminTagsUrl(Request $request): string
    {
        $query = $request->str('q');
        $sort = $request->str('sort', 'usage');
        $sort = in_array($sort, self::ADMIN_SORTS, true) ? $sort : 'usage';
        $page = max(1, $request->int('page', 1));
        $params = [];
        if ($query !== '') {
            $params['q'] = $query;
        }
        if ($sort !== 'usage') {
            $params['sort'] = $sort;
        }
        if ($page > 1) {
            $params['page'] = $page;
        }
        return $params === [] ? '/admin/tags' : '/admin/tags?' . http_build_query($params);
    }

    private function duplicateSlugMessage(string $slug): string
    {
        return 'A tag with the slug “' . $slug . '” already exists. Merge into it rather than adding a twin.';
    }

    /**
     * @param array<string,mixed>|null $existing
     * @return array<string,mixed>
     */
    private function oldTagInput(Request $request, ?int $id = null, ?array $existing = null): array
    {
        $rawKind = $request->post('kind');
        $rawTone = $request->post('tone');
        $rawPosition = $request->post('position');
        return [
            'id' => $id,
            'name' => $request->str('name'),
            'slug' => $request->str('slug'),
            'description' => $request->str('description'),
            'visibility' => $request->str('visibility') !== ''
                ? $request->str('visibility')
                : (string) ($existing['visibility'] ?? 'public'),
            'kind' => is_string($rawKind)
                ? trim($rawKind)
                : TagTaxonomy::normalizeKind($existing['kind'] ?? null),
            'tone' => is_string($rawTone)
                ? trim($rawTone)
                : TagTaxonomy::normalizeTone($existing['tone'] ?? null),
            'position' => $rawPosition !== null
                ? (is_scalar($rawPosition) ? trim((string) $rawPosition) : '')
                : (string) ($existing['position'] ?? 0),
            'enabled' => $request->post('enabled') !== null,
        ];
    }

    /** @return array{0:string,1:string,2:?string,3:?string,4:?string,5:?int} */
    private function validateTag(Request $request, bool $isUpdate): array
    {
        $errors = [];
        $name = trim((string) $request->str('name'));
        if ($name === '' || mb_strlen($name) > 80) {
            $errors['name'] = 'Tag name must be 1-80 characters.';
        }
        $rawSlug = trim((string) $request->str('slug'));
        // An explicitly typed over-length slug is an error, not a silent
        // truncation (round-2 audit finding 5) — name over-length already 422s.
        if ($rawSlug !== '' && mb_strlen($rawSlug) > 64) {
            $errors['slug'] = 'Tag slug must be 64 characters or fewer.';
        }

        $rawKind = $request->post('kind');
        $kind = $isUpdate ? null : TagTaxonomy::DEFAULT_KIND;
        if ($rawKind !== null) {
            $candidateKind = is_string($rawKind) ? trim($rawKind) : '';
            if (!TagTaxonomy::isValidKind($candidateKind)) {
                $errors['kind'] = 'Choose Primary or Secondary for tag kind.';
            } else {
                $kind = $candidateKind;
            }
        }

        $rawTone = $request->post('tone');
        $tone = $isUpdate ? null : TagTaxonomy::DEFAULT_TONE;
        if ($rawTone !== null) {
            $candidateTone = is_string($rawTone) ? trim($rawTone) : '';
            if (!TagTaxonomy::isValidTone($candidateTone)) {
                $errors['tone'] = 'Choose a valid tag tone.';
            } else {
                $tone = $candidateTone;
            }
        }

        $rawPosition = $request->post('position');
        $position = $isUpdate ? null : 0;
        if ($rawPosition !== null) {
            $parsedPosition = TagTaxonomy::parsePosition($rawPosition);
            if ($parsedPosition === null) {
                $errors['position'] = 'Display order must be a whole number from 0 to 2,147,483,647.';
            } else {
                $position = $parsedPosition;
            }
        }

        if ($errors !== []) {
            throw new ValidationException($errors);
        }

        $slug = Str::slug($rawSlug !== '' ? $rawSlug : $name, 64);
        $description = trim((string) $request->str('description'));
        return [$slug, $name, $description !== '' ? mb_substr($description, 0, 255) : null, $kind, $tone, $position];
    }
}
