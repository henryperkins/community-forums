# Runbook — Split / Merge (`split_merge`)

Moderators can split selected replies into a new topic or merge a topic into
another one. The `split_merge` flag has been on by default since 2026-07-03.
A merge leaves a redirect and an audit trail. **There is no automatic undo.**

> **Golden rule:** for any restructure defect, counter-drift report, or abuse of
> the split/merge controls, disable the `split_merge` flag first. Both
> `/mod/t/{id}/split` and `/mod/t/{id}/merge` routes return 404 and the
> restructure panel disappears from the thread view, while all other thread
> moderation (pin/lock/status/remove) and normal reading keep serving.

## What the flag gates

`split_merge` gates the two restructure write routes and the moderator panel that
posts to them. Topics already split or merged before rollback stay as they are —
the new/merged topics, `thread_operations` ledger rows, and `thread_redirects`
are ordinary data and keep working (old merged-source URLs keep 301-redirecting).

When the flag is off, both POST routes return 404, and the Topic management
launcher and native disclosure disappear. The routes require a signed-in
moderator with the split/merge permission and a valid CSRF token.

- `POST /mod/t/{id}/split` moves selected replies to a new topic on the same board.
- `POST /mod/t/{id}/merge` reviews a destination. Only an explicit confirmation
  with the review token can move posts.

## Roll back / re-enable

The flag lives in the `features` setting. Merge the override rather than
clobbering other feature keys:

```bash
php -r 'require "vendor/autoload.php"; use App\Core\{Config,Database,Env};
Env::load(".env"); $c=Config::fromFile("config/config.php");
$r=new App\Repository\SettingRepository(new Database($c->get("db")));
$f=$r->get("features",[]); $f["split_merge"]=false; $r->set("features",$f);'
```

Re-enable by setting `split_merge` back to `true` or removing the key, since the
default is now `true`.

Rollback is non-destructive. Split/merge only ever runs on an explicit operator
action, so disabling the flag simply prevents new restructures; it never reverses
one already performed and never touches the ledger, redirects, or counters.

## Splitting replies

Open **Topic tools → Topic management → Split or merge**. Without JavaScript,
open **Split or merge topic** on the topic page. Select published replies from
the current page and enter a title of 1–160 characters. The opening post,
deleted and held posts, and the accepted answer are excluded. When no replies
qualify, the form explains why. A permitted merge remains available.

The server checks every selected reply under lock. A missing, moved or
ineligible reply stops the entire split. HTTP 422 returns the same page with
the error, title and remaining valid selections. Review the list before
resubmitting. On success the earliest selected reply opens the new topic.

## Reviewing and confirming a merge

1. Enter the destination topic ID and choose **Review merge**. The server
   verifies read access and moderation authority on both boards before showing
   destination details. Missing and unreadable targets get the same message.
2. Check the topic title, ID, board, visibility and number of posts moving.
   A cross-board move changes which board controls access. The count includes
   held and deleted rows, which keep those flags. **Cancel** returns to the
   original page. Review and cancellation leave the topics, counters,
   redirects and moderation log unchanged.
3. Choose **Merge topics** only after checking the audience. The confirmation
   is bound to the session, moderator, source, destination and reviewed state.
   The server locks both topics and boards in ID order, checks access again
   and rejects a changed review. Refresh and review again after any change.

An archived board blocks either operation, including a merge **into** it.
Neither admins nor moderators can override this by submitting an old form.
The accepted answer on the destination stays in place. To move an accepted
reply or merge away its topic, an authorized person must first choose
**Clear accepted answer** in Topic management. See the
[answer audit and correction procedure](topic_workflow.md#accepted-answer-audit).

## Monitoring and recovery

Each completed operation writes one `thread_operations` row and one
`moderation_log` entry (`split_thread` or `merge_thread`). The same transaction
recomputes counters and last activity on affected topics and boards. A merge
also moves all posts, soft-deletes the source and adds a `thread_redirects`
row. The original link redirects with HTTP 301 for readers of the final
destination, even after another merge. Other readers receive 404.

For an unintended merge, disable new operations and retain the operation ID,
both topic IDs, actor, time and a current backup. Assess a restore on a copy
or manually split the affected replies into a new topic. A manual split
creates a new ID and leaves the original redirect in place. The operation log
is evidence for recovery. `php bin/console repair:counters` recomputes cached
counts and activity only. It cannot move replies back or undo a redirect.

## Acceptance evidence

- [Topic tools checks and screenshots](../evidence/topic-tools-2026-12-12/README.md)
  cover protected answers, stale selections, confirmation, cancellation,
  keyboard navigation and a native cross-board merge.
- `AppThreadSplitMergeTest` and `AppFeatureFlagTest` cover permissions,
  archived boards, destination changes, redirects and rollback.
- `AppThreadSplitMergeRehearsalTest` verifies the
  [seeded counter rehearsal](../evidence/split-merge-repair-rehearsal.md).
- `tests/browser/gate-a.spec.ts` exercises the split, review, cancel and
  confirm flow. `tests/browser/a11y.spec.ts` scans the moderator dialog.
