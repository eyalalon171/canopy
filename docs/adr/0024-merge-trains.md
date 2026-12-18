# 0024 — A lead's batch merges as a train

- **Status:** Accepted (2026-12-12, maintainer)
- **Date:** 2026-12-12
- **Sprint / PR:** [5.18](../sprints/phase-5/sprint-5.18-batch-flow.md); the
  [batch-flow brief](../research/briefs/batch-flow-design-brief.md)'s decisions 1 to 8 and 12
- **Amends:** [0014](0014-what-canopy-may-write.md), [0021](0021-session-api.md),
  [0022](0022-messages-between-sessions.md), [0023](0023-merge-order.md)

## Context

[ADR 0023](0023-merge-order.md) merges a batch's branches one at a time: each is clear once its gate passed on its
head, with `origin/<default>` in it. In the batch of 2026-12-12 that meant, per branch, a gate, a merge, then every
other branch bringing `main` in and gating again. The lead relayed Canopy's notices, and the user was asked about
three times per task. The batch-flow brief's decisions settle a different shape: the batch's branches merge as one
train, gated once.

The sprint's opening trial (P1, git 2.54.0) measured what a train needs:

- `git merge-tree --write-tree` names a conflict between two branches, and with `git commit-tree` builds the train's
  commit from git objects alone: no checkout, no worktree, no change to any branch or `HEAD`.
- A ref under `refs/canopy/` is reached by both of `ci:report`'s clones: `git clone --shared` on macOS, and a plain
  clone of the repo's `.git` mounted read-only in its Linux container.
- The same ref isn't listed by `git branch -a`, isn't sent by `git push --all` (only `--mirror` sends it), and
  survives `git gc --prune=now`. Canopy's own `for-each-ref` calls read only `refs/heads/` and `refs/remotes/`.
- After the branches merge into a bare `origin` with `--no-ff`, in order, `origin/<default>`'s tree is the train's
  in three runs of three. When a branch gets a new commit after the build, the two trees differ, and `git diff
  --name-only` names the new file.

## Decision

**A repo's lead is a session**, at most one per repo, kept in `batch.json`. 5.12's coordinator becomes this lead.

- A session that starts plan items with `start_session` or `start_sessions` (an `item`, in a new worktree) becomes
  the repo's lead when it has none. Each such branch **joins the lead's batch**, in the order the ask started them.
  A start asked by a session other than the lead joins nothing.
- The user makes a running session the lead from its card's right-click menu, or clears it there or in *Settings*.
- The lead stays while its session is running or saved, and until its batch is done (T5-93, below; a closed lead
  with nothing left to merge gives way to the next asker: T5-59, below). When it's gone or cleared, its batch's
  branches merge one at a time again, by ADR 0023, and a line on the repo's log says so.
- The lead's own `plan-*` branch, which carries the batch's roadmap rows, rides in the train last.

**Every branch outside the lead's batch follows ADR 0023 unchanged**: a train of one.

- **A branch in the batch** is *merged*, *held*, *working* (no check on its pushed head, or dropped from the train),
  *waiting* (on a branch outside the batch), *ready* (a passed check or gate on its head, and that head pushed), or
  *clear* (ready, and the train passed its gate). Its place is its place in the train.
- **The train's order**: a branch after every batch branch it waits on (`merge_after`, `depends_on`), then by when it
  joined, then by name, and the lead's branch last.
- **Building** (`src/main/batch/train.ts`). When every live branch of the batch is ready, Canopy builds the train:
  `origin/<default>` with each branch's pushed head merged in, in order, as git objects (`merge-tree --write-tree`,
  `commit-tree`, with Canopy as author and committer, unsigned). Its commit is kept in
  `refs/canopy/train/<default>` in the user's repo (`update-ref`), and in `batch.json`.
  - **A conflict** names the pair: the branch, the earliest branch before it that it conflicts with (or the default
    branch itself), and the files. Canopy tells the branch's session to merge that branch in from `origin`, keeping
    both sides, push, and report ready again. It tells the lead which pair stopped the train. Canopy resolves
    nothing itself. The next build starts once that branch is ready again.
  - **The lead builds a part** (`train`, `build` with branches named) for a bisect, and **drops a branch**
    (`train`, `drop`, with a reason its session is told). A branch that waits on a dropped one drops with it. A new
    head brings a dropped branch back. *Amended 2026-12-16 (T5-118):* once its session reports ready on a new head
    (`gate`, kind `check`), or once the lead builds it in by name; a commit alone doesn't. In the batch of 2026-12-15
    a dropped branch's own commit, with no report, brought it back a minute after the next train's gate passed, and
    voided that train.
- **The gate.** The lead runs the repo's gate on the train's commit and reports it with `gate` on that commit
  (`running`, `passed`, `failed`). Canopy runs no new command: in this repo the gate is `pnpm ci:report --train`,
  which posts its statuses to each branch's pushed head and refuses when a head on `origin` moved since the build.
  - **Passed:** every branch of the train is *clear*, and the lead is told to ask the user once to merge them, in
    order, with a fetch after each.
  - **Failed:** the lead finds the branch at fault (plainly from the failure, else by halves), drops it, and gates
    the rest.
- **While the train is out**:
  - a branch with a new head, or a new branch joining, voids it: it's built again;
  - `origin/<default>` moving with only Markdown rebuilds it, and its passed gate counts once a check passes on the
    new commit;
  - a move with code voids it, and it's built and gated again.
- **The merge.** Each branch merged into `origin/<default>` is counted to the lead (*1 of 3*). After the last,
  Canopy compares `origin/<default>`'s tree with the train's. The lead hears either *merged as tested* or the paths
  that differ. Then the lead's next batch starts a new train.
- **Ahead by its own commits (T5-33).** A branch counts as seen ahead only when it has a commit in neither
  `origin/<default>` nor the local `<default>`. A merged branch that gets new commits is unmarked as merged, so its
  next merge is told again.
- **Notices** ([ADR 0022](0022-messages-between-sessions.md), amended): each is one line of at most 200 characters,
  naming a branch by its item, with no session id.
  - A branch in the batch hears only what it must act on: its own conflict, its drop, and *ended* for a branch it
    waits on.
  - The lead hears the batch's own events: the train built, stopped, voided or rebuilt, its gate's result, the tree
    check, and the default branch moving. *Amended 2026-12-12 (T5-57):* no notice per merge (the third batch of
    2026-12-12 sent seven in 41 s); the lead hears the train once, after its last branch merged, with the tree
    check's result.
  - 5.12's routing of every notice to the coordinator, and its copy of each ownership warning, are gone.
- **The session API** ([ADR 0021](0021-session-api.md), amended): a **`train`** tool reads a repo's train (any
  session), and lets its lead build it again, build a part, or drop a branch. It is in the allow list with no
  confirm, as `gate` and `merge_after` are: it writes only the train's ref and Canopy's data, and merges nothing. Only
  the lead's own `gate` on the train's commit reports the train's gate.
- **What's kept.** `batch.json` stays version 1, with optional fields (as sprint 5.13 added one): each branch's
  `batchedAt` and its drop, and a `trains` list with each repo's lead, train commit, cars, conflict, gate, and the
  events already told. A Canopy from before 5.18 reads the file and drops them when it saves.
- **The window**: a branch riding a train shows its place and the train's state on its chip (`2 · gating`). Its
  title row's menu gives the train's commit and order, and *Hold*, which takes it out of the train. There's no *Put
  ahead*, since the train sets the order. The lead's card says *Lead of this repo's batch*.

*Amended 2026-12-12 (sprint [5.22](../sprints/phase-5/sprint-5.22-lead-branch.md); T5-51, T5-48).*

- **The lead names its plan branch** with `train`'s fourth action, `own` (`branch: plan-<date>`), so its session can
  stay in the repo's main folder on the default branch while the branch sits in a worktree of its own. Canopy takes
  the name only from the repo's lead, only for a `plan-*` branch git lists as checked out in one of the repo's
  worktrees, and one at a time: a second replaces the first, with a line on the repo's log. It's kept in
  `batch.json`'s `trains` entry (`planBranch`, optional, so the file stays version 1), and forgotten when the branch
  is deleted or the lead goes. With no session on it, the branch is in the batch all the same: listed last by
  `batch` and `train`, ready on the lead's `gate` with `kind: check` and `branch` naming it, built last into the
  train, and covered by the tree check after the merges. The lead on its plan branch in its own folder (5.18's case)
  still rides last with no name given. `own` writes only Canopy's data, so it stays in the allow list with the rest
  of `train`.
- **A *running* gate report can be withdrawn**: `gate`'s fourth `result`, `withdrawn`, on the commit of a kept
  *running* report clears it, for a branch's gate and for the lead's gate on the train's commit; it's refused when no
  running report is kept there. Canopy also drops a branch's *running* report by itself once the branch's head is
  another commit, so a run that never finished can't leave a branch *gating*.

*Amended 2026-12-12 (T5-59).* In the fourth batch of 2026-12-12 the third batch's lead, closed but saved, was still
the repo's lead: six of the new lead's seven starts joined nothing, and no outcome said so.

- **A closed lead with nothing left to merge gives way.** When a session that isn't the lead starts a plan item, and
  the lead's session is saved but not running, with no branch of its batch still to merge (its own `plan-*`
  included), that lead stops being the lead, with a line on the repo's log, and the asker becomes the lead. A
  running lead, or a closed one with a branch still to merge, stays.
- **A start that joins no batch says why** in its outcome, which names the lead and whether it's running or has
  branches to merge.
- **The lead adopts a branch** with `train`'s fifth action, `adopt` (`branch`, by item or branch): an open sprint or
  task branch of its repo, with a running or saved session, not merged and not yet in the batch. It joins the batch
  as a start would, and its session is told, in one line, that it now merges in the train and reports ready with
  `gate`, `kind: check`. `adopt` writes only Canopy's data, so it stays in the allow list with the rest of `train`.

*Amended 2026-12-13 (sprint [5.24](../sprints/phase-5/sprint-5.24-batch-hygiene.md), maintainer).* T4-21's walk found
that `adopt` widened a batch the user had confirmed, with no word to the user and no boundary for its worker; and the
batches' retros counted notices no one had to act on.

- **`adopt` is an ask**, superseding T5-59's "writes only Canopy's data, so it stays in the allow list": `train` stays
  allowed, but its `adopt` waits for the user's *Confirm*, as `start_session` does ([ADR 0021](0021-session-api.md),
  amended). It takes `branch`, a `boundary` (required, the lead's text, at most 8 KiB) and an optional `after` (a
  branch of the batch still to merge). The refusals come at the call; a branch already batched is answered with no
  ask. The ask shows the branch and its session, the boundary in full, its place (*after T1-6*, or *last before the
  lead's plan branch*), and that its worker commits, pushes and opens its draft PR with no ask. Declined, nothing
  changes. Confirmed, the branch joins right after `after` (kept as its *merges after*, *the lead's adopt*), else
  last, and its session gets **one message**: the boundary verbatim, then Canopy's fixed rules for a worker. It is
  the one notice longer than 200 characters, since it stands in for a start prompt.
- **`batch` names the lead** (`lead`: id, name, and `you` for the lead), and a session that becomes the lead, by a
  start's join, by taking over from a closed lead, or in the window, is told so once.
- **The lead's own end ask sends no *ended* notice**: the branches waiting on a session it ended hear nothing, and
  its outcome names them. Any other end still tells them.
- ***Bring `main` in* only to a branch with commits of its own**, and while a train merges, nothing per merge to the
  branches outside it: once its last branch merged, each hears **one** notice naming the train.
- **A branch whose ref is gone with no running session leaves the batch** and its train, with what was kept for it
  and the *merges after* naming it; the lead is told once when it was batched and unmerged. A closed lead with
  nothing left then gives way under T5-59's rule.
- **The merge watch accepts a car that merged `origin/<default>` in** (T5-80): a merge on the default branch whose
  second parent is a later head of the car's branch, with the train's tree for that car, is the train's, so no
  *`main` moved … not by the train* notice follows.
- *Amended 2026-12-13 (sprint [7.3](../sprints/phase-7/sprint-7.3-leads.md)):* **only a session of the repo joins its batch or becomes its lead.** A start's
  join takes a branch in, or makes the asker the lead, only when the asker is a session of that repo. Canopy's own
  session ([ADR 0021](0021-session-api.md), amended) starts a repo's lead, whose own `start_sessions` then make it
  the lead, and is never one; nor is another repo's session, which until now could become a repo's lead by a start
  there. Either start's outcome says why it joined no batch.

*Amended 2026-12-13 (sprint [7.6](../sprints/phase-7/sprint-7.6-modes.md), maintainer).* A batch of seven cost the user a *Confirm* at its start, the merge's
yes, and a *Confirm* for each ask its lead made between them: restarts, ends, an adoption, the cleanup.

- **A batch has a mode, chosen at its confirmed start**: the `start_sessions` ask that starts a batch (the lead's
  first, or a start that makes its asker the lead) carries *Semi-auto for this batch*, pre-set from the repo's mode,
  else the global default ([ADR 0015](0015-settings.md), amended). Confirmed with the tick on, the batch's `trains`
  entry in `batch.json` keeps `mode: semi-auto` (an optional field: the file stays version 1); absent is manual.
- **In a semi-auto batch, its lead's asks about its own batch run with no *Confirm***, each checked as at *Confirm*
  and refused the same way: `remove_worktree(s)` of the batch's branches (ADR 0005's safe case only, with each branch
  deleted here and on `origin` as the ask's ticks would), `end_session(s)` of sessions on the batch's branches (never
  the lead's own), `start_session(s)` in a batch branch's existing worktree, and `train` `adopt`. The lead must be
  running; the branches are its batched ones and its own `plan-*` branch. The call answers `ran` at once, and the
  outcome comes as a notice. **Never covered:** the batch's start, any new item's start, the merge, any ask about
  another repo, and any other session's ask.
- **The user sees each one twice**: a line in the repo's *Messages* log, *Semi-auto, no Confirm:* with who asked, and
  a *done* line with no buttons where the lead's asks dock, the last three, each kept a minute.
- **The mode ends with the batch**: once no batched branch is left, when its lead goes (T5-59's takeover included),
  or on the user's *Manual for this batch* (a chip on the repo's row) or *All to manual* (every batch, every repo's
  mode and the default). The switch takes effect before its click returns, so an ask that arrives after it waits;
  one already running finishes. The lead hears one line each time; `batch` and `train` name the mode.

*Amended 2026-12-13 (T5-93, T5-91; maintainer).* A batch's lead stayed the repo's lead once its batch was done, while
`batch` said *No batch*: a second lead Canopy's session started then got no *Semi-auto* tick at its start, and its
workers joined no batch (T4-27).

- **The lead ends with its batch.** Once a branch has joined it (`joined` on its `trains` entry, an optional field:
  the file stays version 1), the batch is done when none of its branches is left (each merged or not, its session
  and branch gone) and the lead's own `plan-*` branch, if open, merged. The lead then stops being the repo's lead,
  and its mode ends with it: the lead hears one line while it runs, and the repo's log says so. The next session of
  the repo to start plan items leads the next batch, and its start carries the *Semi-auto* tick. A lead picked in the
  window that no branch ever joined stays until it's cleared or goes, as before. A start by another session checks
  the repo first, so a batch found done gives the asker the lead rather than turning it away.
- **A new lead's takeover logs no *lead is gone***: when the lead had left altogether and the same start makes the
  asker the lead, the log's only line is the new lead's.
- **The window knows a lead with no batch** (maintainer, widened the same day): a repo with a lead and no batch (one
  taken before its first batch, or whose batch has no branch left) is sent to the window as a batch with no branches
  and its `coordinator` alone, so the lead's card keeps its mark and its menu offers *No lead*.

*Amended 2026-12-16 (T5-124, T5-125).* In a batch in another repo, two task branches with no commits of their own made
a train no branch had merged read *2 of 4 merged*, and the lead's `gate` reports were refused as *already merging*.

- **A car counts as merged only when it brings commits of its own**: its head is not in the base the train was built
  on, and is in `origin/<default>` now, as a branch alone counts merged only once seen ahead (T5-33). A car at the
  base's commit has nothing to merge: it never puts the train into *merging*, and the train is merged once its other
  cars are. The count says so (*1 of 2 merged; 1 with nothing to merge*).
- **A lead whose session is gone is dropped by every check of its repo**, its `batch` read's included, not only by a
  check that finds a branch of its batch or a start's join.

*Amended 2026-12-17 (T5-129, T5-133).* The *passed* notice asked the user to merge a car with nothing to merge, which
has no pull request, and such a car read *working* once its train merged, in the batch and after it dissolved. Reads
just after a start's *Confirm* listed only the branches whose sessions had started, under the mode before the tick.

- **The *passed* notice names only the cars with commits of their own**, in order, and says the rest have nothing to
  merge, their heads in the default branch already.
- **A car with nothing to merge reads merged once its train merged**, from the check that saw the train merge, while
  its head is still the one it rode in at; it stays merged once the batch dissolved, and is cleaned up with the other
  merged cars.
- **A confirmed start that joins the lead's batch is known to the batch at once**: its ticked rows' branches, shown
  as *starting* in `batch` and `train` until each joins, and its *Semi-auto* tick as the batch's mode until the start
  ended. In memory only: nothing it holds is a fact a later check needs.

*Amended 2026-12-17 (sprint [7.4](../sprints/phase-7/sprint-7.4-full-auto.md), [ADR 0027](0027-answering-for-the-user.md), the leads brief's decision 4).*
A semi-auto batch still waited on the user's one yes for its merge, the step a lead does in the same order every
time.

- **A third mode, full-auto**, chosen from the start ask's menu (*Manual*, *Semi-auto*, *Full-auto*), kept as
  `mode: full-auto` in the batch's `trains` entry (still version 1). It is semi-auto, plus `merge` below and
  `propose` ([ADR 0027](0027-answering-for-the-user.md)), and ends as semi-auto does.
- **`merge`**, a session-API tool on the allow list, merges a full-auto batch's passed train. It is refused unless
  the caller is the batch's running lead, the batch is full-auto (in manual and semi-auto: "ask the user once to
  merge"), no merge of the train runs, the train passed, `origin/<default>` is still its base after a fetch, and
  each car's head on `origin` is the one it was built from. It answers at once and runs in the background: in the
  train's order, for each car with commits of its own, its one open pull request at the built head is found through
  the user's own `gh` or `glab` ([ADR 0020](0020-reading-issues.md), amended), a draft marked ready, an `UNKNOWN`
  mergeability read again up to five times 2 s apart, then merged with a merge commit at that head and read merged;
  `git fetch origin` follows, and Canopy's check runs after each car. The first failure stops it and the lead is
  told which car and why; a switch to manual stops it before the next car. After the last, one notice names the
  cars in order and the tree check runs as before: *merged as tested*, or the paths that differ.
- **The *passed* notice by mode**: in full-auto it says to call `merge` with no question; otherwise to ask the user
  once.

*Amended 2026-12-18 (T5-142, T5-102, T7-49; T5-100's rule, maintainer, 2026-12-14).* A repo's lead changed in five
places, each telling the old and the new lead in its own way; a full-auto batch's end told its lead its *semi-auto*
ended; and a `/canopy:batch` start beside a closed lead with branches to merge was asked, though its session would
lead nothing.

- **One place changes a repo's lead.** The card's mark, *No lead*, a session's own start ask (`join`, over a closed
  lead with nothing left to merge too), the batch's end and a lead whose session is gone all go through it, and it
  tells the old lead and the new one: the new lead how it became one; the old one that it leads nothing now (marked
  over or taken over, running or closed, queued for it), that *No lead* was picked (the same), or, while it runs, that
  its batch is done. A gone lead is told nothing. Nothing else writes a lead, which a unit test reads in the code.
- **The batch's end names its own mode**: *…and its full-auto with it* for a full-auto batch, *semi-auto* for a
  semi-auto one, and no mode for a manual one, in the lead's notice and the repo's log.
- **A `/canopy:batch` start while the repo's lead runs is refused, not warned** (T5-100; maintainer, 2026-12-14): 7.3
  put a line on its row, which a `start_sessions` row folds away. Nothing is asked, and the refusal names the lead.
- **So is one while the lead is closed with branches of its batch still to merge** (T5-102): the refusal names the
  lead and how many branches, and says the user can reopen it or pick *No lead* on its card. A closed lead with
  nothing left to merge refuses nothing: the start's ask takes over from it, as T5-59 says.

## Alternatives considered

- **Build the train in a worktree** (a checkout, `git merge` per branch). Rejected by P1: `merge-tree` and
  `commit-tree` name the conflict and build the same commit with no checkout, so nothing on disk changes under a
  session, and there's no folder to clean up.
- **Push the train as a branch** for CI. Rejected: Canopy makes no network call of its own. The gate runs from the
  local ref, which both of `ci:report`'s clones reach.
- **Keep the train commit only in memory.** Rejected: `ci:report` runs in another process and reads the ref, and a
  restart mid-gate would lose the commit the gate reports on.
- **Canopy resolves a conflict itself** (keep both sides). Rejected (the brief's decision 2): a keep-both guess on
  code can compile and be wrong. The later branch's session merges, with its tests.
- **Every open branch in a repo with a lead joins the batch.** Rejected at the opening (maintainer): a session the
  user started by hand would ride a train it wasn't planned for. A batch is what the lead started.
- **Bisect one branch at a time.** Rejected at the opening (maintainer): halves take fewer gates past three
  branches, and a failure that plainly belongs to one branch drops it with no bisect.

## Consequences

- **One gate per batch instead of one per branch**, and no worker brings `main` in unless its train conflicts.
- **The tree check is what makes "no regate" safe.** A merge that took in anything the train didn't have shows up
  as named paths, to look into before the next batch.
- **A train waits for its slowest branch.** The lead offers to send the ready ones and give the straggler a train of
  its own (the brief's decision 3) by dropping it.
- **Canopy writes one ref in the user's repo**, `refs/canopy/train/<default>`, and deletes it when the lead goes
  ([ADR 0014](0014-what-canopy-may-write.md), amended). `git push --mirror` would send it.
- **Squash merges still aren't seen** (ADR 0023): the tree check would report every path. This repo merges sprint
  and task PRs with a merge commit.
- **Revisit** if a batch should span repos, or if a lead should merge on its own (the leads brief, sprint 7.3).
