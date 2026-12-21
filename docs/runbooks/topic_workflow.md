# Runbook — Topic Workflow (`topic_workflow`)

Topic status, status history, assignment and personal snooze have been on by
default since 2026-07-01. To pause workflow writes, disable `topic_workflow`.
The workflow forms disappear and their POST routes return 404. Disabling
preserves the data, including history and assignments.

## What the flag gates

`topic_workflow` gates the entire per-thread workflow surface. Schema (`threads.status/status_changed_at/status_changed_by`,
`thread_status_history`, `thread_user.snoozed_until/inbox_note`,
`boards.assignment_mode`, `thread_assignments`, `thread_assignment_history`)
ships in migration `0048_phase4_gate_a.php`.

Apply `0090_status_reason_source.php` before enabling the new writer. It adds a
nullable source to history. Older application versions can still write rows
without it. Leave the column in place on an application rollback.

Routes (all POST, CSRF-protected; gated **in-controller** via
`ThreadWorkflowController::requireWorkflow()`, which 404s when the flag is off):

- `POST /t/{id}/status` — set canonical status (writes `threads.status` +
  `thread_status_history` + a `moderation_log` audit row).
- `POST /t/{id}/snooze` — set/clear a **personal** snooze (`thread_user.snoozed_until`).
- `POST /t/{id}/assign` — assign/unassign the topic (writes `thread_assignments`
  + `thread_assignment_history` + a `moderation_log` audit row).

**Status** in Topic tools shows the current value. It expands when the member
can edit the status or there is history to read. **Topic management** shows
assignment when the member has an action or a current assignee to see.
The personal snooze controls are in the topic head's **Watch** control, under
its Inbox visibility group; with notifications off the control reads
**Shown in Inbox** or **Hidden from Inbox** and holds only that group.

The separate `community` flag controls accepted answers. When workflow is
off, accepting or clearing an answer leaves the status unchanged.

## Roll back / re-enable

The flag lives in the `features` setting (JSON `flag => bool`); see
`docs/runbooks/operations.md` §2 for the inspect/set snippets. Disabling is the
**first response** to any defect and is non-destructive (all workflow rows are
retained and reappear on re-enable):

```bash
# Roll back: take the workflow surface offline (merge — do not clobber other flags)
php -r 'require "vendor/autoload.php"; use App\Core\{Config,Database,Env};
Env::load(".env"); $c=Config::fromFile("config/config.php");
$r=new App\Repository\SettingRepository(new Database($c->get("db")));
$f=$r->get("features",[]); $f["topic_workflow"]=false; $r->set("features",$f);'
```

Re-enable by setting `topic_workflow` to `true` or removing the override.
If answers changed during the pause, audit them first. After a backup and
rehearsal, `php bin/console repair` can reconcile statuses as part of its
site-wide repairs. Review the full impact before running it.

## Status and assignment

- Authors can set Open, Needs answer or Solved. Staff control Decision made
  and Archived and transitions away from those two statuses. The last five
  changes appear under **Status history**, including the actor, date and
  reason. Earlier changes remain in `thread_status_history`. The workflow
  records whether a member typed the reason or the forum generated it during
  an answer change. Typed reasons stay in quotes even when they match a code.
  Older answer codes remain quoted because their origin is uncertain. The
  original `phase4_backfill` entry is identifiable by its missing actor and
  previous status. Do not infer an answer action from the reason text alone.
- **An archived board is read-only.** Its topics and history stay readable,
  including when opened by an administrator. Shared controls disappear and
  a saved form cannot change a topic. Personal actions such as Star, watch
  and snooze remain available to eligible members. The topic status
  **Archived** alone does not freeze the board.
- Assignment mode defaults to `off`. With no assignment or available action
  the drawer omits the entire group. In `self` mode eligible members can
  claim a topic. In `staff` mode staff can assign an eligible member by
  username. The assignee or authorized staff can clear an existing assignment
  on an active board. Assignees must be active and eligible for that board.
- Status and assignment errors return HTTP 422 in the relevant section.
  Status, assignment and snooze require write access and do not send
  notifications. Both kinds of history are append-only audit records.
- Pin and lock are separate moderation actions. Existing POST routes require
  `pinned` or `locked` with the desired value `1` or `0`. A repeated request
  leaves the state unchanged and creates no duplicate moderation event. A
  pre-update form without a value returns 422. Refresh the topic and retry.
- Watch frequency and notification channels are separate from Inbox
  visibility. If channels are off, choosing Instant opens the editor with
  Instant selected. The saved frequency changes only after a valid save.

## Accepted answer audit

An accepted reply must belong to the topic that awarded it. Only a published
reply by someone other than the topic author on a published topic earns
reputation. A self-answer can still mark a topic solved. Accepting or
clearing an answer preserves staff-set Decision made and Archived statuses.
With workflow enabled, Open and Needs answer become Solved on acceptance.
Clearing an answer returns Solved to Open.

The `thread.solved` webhook is for public answers only. The board must be
public when the answer is accepted. Before queuing the event, the service
checks that the topic is still on that public board and the same published
reply is still accepted. A move between those checks suppresses the event
without undoing the acceptance.

Run this read-only inventory before any correction.

```bash
php bin/console audit:accepted-answers
```

The JSON report contains two lists. `invalid_answers` identifies an absent,
moved, opening, deleted or held reply and includes the actual topic ID if
available. `unmatched_awards` lists active bonuses without a matching topic,
post and recipient. Either list can contain entries independently. Treat
the IDs as operator data and retain the report with the backup.

1. Verify the backup and restore a copy in isolation. Compare the reported
   IDs with the topic, post, moderation history, operation records and
   `accepted_answer:<topic ID>` event. Record statuses and point totals.
2. On the copy, use **Clear accepted answer** on each confirmed incorrect
   source topic with an authorized account. Clearing reverses only the matching
   active event for that topic and reply. Leave any valid destination answer
   in place. Do not infer a replacement answer from a moved reply.
3. Re-run the audit. For remaining unmatched awards, rehearse
   `php bin/console repair:reputation-ledger` on the copy. This rebuild covers
   **all** reaction and accepted-answer events and reconciles user totals.
   It leaves answer pointers in place. Review any unrelated changes.
4. Compare the resulting pointers, staff statuses, valid awards and totals
   with the expected changes. Repeat the audit and the rehearsed correction.
   A second pass on unchanged data should make no further changes.
5. Obtain operator approval for the reviewed records, backup and recovery
   plan before any live correction. Keep unrelated records out of a scoped
   correction. A site-wide rebuild needs separate review.

## Acceptance evidence

- [Topic tools checks and rehearsal](../evidence/topic-tools-2026-12-12/README.md)
  include competing moderator requests, answer integrity, archive behavior
  and recovery with delayed or disabled JavaScript.
- `AppPhase4GateATest` covers status, history, snooze, assignment, staff
  decisions and reconciliation. `AppFeatureFlagTest` covers rollback.
- `tests/browser/gate-a.spec.ts` exercises a moderator's status, snooze and
  assignment flow. `tests/browser/a11y.spec.ts` scans actions and history.
