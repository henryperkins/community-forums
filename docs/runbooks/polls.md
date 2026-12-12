# Runbook — Polls (`polls`)

Release/operations runbook for the **polls** feature (one-poll-per-thread,
no-JS create / vote / close / result). **Default-ON as of 2026-06-30** (the
`polls` flag graduated out of deploy-dark); fully reversible via the `features`
override. Follows the same conventions as `docs/runbooks/operations.md` §2.

> **Golden rule:** for any logic defect, **disable the `polls` flag first**
> (routes 404, the panel disappears, the rest of the thread keeps serving), then
> investigate. Disabling is non-destructive — poll rows and votes are retained
> and reappear when the flag is re-enabled.

## What the flag gates

`polls` gates the entire poll surface. It now defaults **on** (`FeatureFlags`),
so the panel is live wherever a poll exists unless an operator disables it.
Setting `polls` to `false` returns `404` on all three POST routes and renders no
poll panel. Schema (`polls`, `poll_options`, `poll_votes`) ships in migration
`0058_phase4_carryover_foundation.php`.

Routes (all POST, CSRF-protected): `/t/{id}/poll` (create),
`/polls/{id}/vote`, `/polls/{id}/close`.

## Roll back / re-enable

The flag lives in the `features` setting (JSON `flag => bool`); see
`docs/runbooks/operations.md` §2 for the inspect/set snippets. Disabling is the
**first response** to any defect and is non-destructive (poll rows and votes are
retained and reappear on re-enable):

```bash
# Roll back: take polls offline (merge — do not clobber other flags)
php -r 'require "vendor/autoload.php"; use App\Core\{Config,Database,Env};
Env::load(".env"); $c=Config::fromFile("config/config.php");
$r=new App\Repository\SettingRepository(new Database($c->get("db")));
$f=$r->get("features",[]); $f["polls"]=false; $r->set("features",$f);'
```

Re-enable by setting `polls` back to `true` or removing the key (the default is
now `true`).

## Creating and correcting a poll

In **Topic tools → Topic management → Add poll**, enter a question and 2–10
distinct choices, one per line. Each field allows up to 255 characters.
Surrounding whitespace is trimmed. A final newline is allowed. Blank lines,
duplicates, excess choices and overlong entries produce an error. The server
checks the voting mode and closing choice as well.

HTTP 422 keeps the topic page, question, mode, closing choice and original
options. The section is open before scripts start and the first error receives
focus. Correct the indicated field and submit again. A rejected draft creates
no poll. If another user created the topic's poll first, the draft remains
available to copy in a read-only view.

## Voting and closing

- The topic author or a moderator with poll management permission can create
  and close a poll. A signed-in member who can write and read the topic can
  vote. The server rechecks the topic and its board inside the transaction.
  Loss of read access returns 404. Suspended users cannot write.
- Archiving a board blocks creating, voting and closing, even for admins.
  The poll stays readable. Only eligible guests on an active board see a
  sign-in link. Unarchiving restores actions if voting is still open.
- Voters see the tally after voting. Everyone with read access sees results
  after manual closure or the UTC deadline, including on archived boards.
  The choices are Never, 1 day, 3 days and 1 week. No worker is needed for
  scheduled closure to take effect.
- The database stores votes by member to enforce one ballot per member.
  A replacement ballot is atomic. Readers see aggregate counts and their
  own choices. The server calculates tallies directly from votes.

## Monitoring and known limits

The topic lock serializes competing creates. `uq_poll_thread` also enforces
one poll per topic. Poll actions have no dedicated rate limit. Disable the
flag to pause the feature while investigating abuse. Existing votes remain.

## Acceptance evidence

- [Topic tools checks and screenshots](../evidence/topic-tools-2026-12-12/README.md)
  cover draft recovery on a later page, phone layouts, delayed startup,
  JavaScript disabled, archived boards and concurrent changes.
- `AppPollTest` and `AppTopicToolsIntegrityTest` cover validation boundaries,
  permissions, expiry, result visibility and rollback.
- `tests/browser/gate-a.spec.ts` exercises voting. `tests/browser/a11y.spec.ts`
  scans the voting form and results for serious and critical axe findings.
