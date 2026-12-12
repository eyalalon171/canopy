# 0023 — A batch's merge order, kept by Canopy

- **Status:** Accepted (2026-12-10, maintainer)
- **Date:** 2026-12-10
- **Sprint / PR:** [5.7](../sprints/phase-5/sprint-5.7-merge-order.md); the
  [sessions brief](../research/briefs/sessions-design-brief.md)'s decisions 9 (amended 2026-12-10), 2, 5 and 12
- **Amends:** [0008](0008-app-data-on-disk.md), [0018](0018-plan-format.md), [0021](0021-session-api.md),
  [0022](0022-messages-between-sessions.md)

## Context

When several sprints and tasks run at once, each in its own worktree, their branches reach the default branch one
at a time. Each needs its gate to have passed on its head, the default branch brought in when it moved, and the
branches it depends on merged first. In the batch of 2026-12-09 (twelve branches), a coordinating Claude session kept
that order by hand. It told each session when it was clear to merge and when to bring `main` in, and the maintainer
relayed what it said.

The sessions brief's decision 9 had the user set the order in the window. At planning, the maintainer amended it
(2026-12-10): **the order is dynamic**, worked out as the work goes, within each branch's constraints. The user only
holds a branch back or puts one ahead.

The sprint's opening trial (P1, git 2.54.0) measured what Canopy can read of a merge without a network call of its
own:

- A `git fetch` from any worktree updates the shared `refs/remotes/origin/*`.
- `git merge-base --is-ancestor <head> origin/<default>` tells a merged branch from an unmerged one, for a merge
  commit.
- After `git pack-refs`, the next fetch writes a loose ref over the stale packed one, and a reftable repo has no ref
  files at all, so reading ref files is wrong. `git rev-parse` reads both kinds correctly.
- `git symbolic-ref refs/remotes/origin/HEAD` names the default branch.
- A branch with no commits of its own is already an ancestor of the default branch.

## Decision

**Canopy keeps each repo's batch**: every open `sprint-*` and `task-*` branch a running or saved session is on, in a
repo with an `origin`. A branch whose session is closed stays in the batch while its session is saved
(maintainer, 2026-12-10). It leaves when no session is on it any more.

- **How a merge is seen.**
  - Every 10 s, focused or not, and after each tool call that changes the batch, Canopy reads `origin/<default>`
    (`origin/HEAD`'s branch, else `main`, else `master`) and each branch's head with `git rev-parse`. It never
    reads ref files.
  - A branch is **merged** when its head is an ancestor of `origin/<default>`, but only once Canopy has seen it ahead
    of it. A branch with no commits of its own is not merged.
  - **Canopy fetches nothing.** The close steps run `git fetch origin` straight after the merge, and Canopy sees the
    merge within one check of that fetch.
- **The state rule** (`src/main/batch/rule.ts`). Each branch is in the first of these states that applies:
  1. *merged*;
  2. *held* by the user;
  3. *gating*: a gate is running on its head;
  4. *working*: no passed gate on its head;
  5. *waiting*: a constraint is unmet, either a sprint in its `depends_on` or a branch it declared it merges after;
  6. *needs main*: `origin/<default>` isn't in its head;
  7. otherwise ready.

  A passed gate still counts on a later head when everything since it is Markdown (`*.md`) and a check passed on
  that head.
- **One branch is clear at a time.** The ready ones, and those waiting or needing main, are put in order:
  - those the user put ahead come first, the latest first;
  - then the rest by how long they've been ready, then by when their gate ran, then by name;
  - a branch never comes before one it waits on.

  The first ready branch is *clear*. The other ready ones wait on it ("clear to merge first"). A branch that has
  been clear keeps its turn when another comes back from a hold.
- **What's kept.** `batch.json` in Canopy's data folder, version 1, by [ADR 0008](0008-app-data-on-disk.md)'s rules.
  For each branch it keeps:
  - its last gate and check (commit, result, time);
  - the branches it merges after, each with its reason;
  - the user's hold and put-ahead;
  - whether it was seen ahead, and since when it has been ready;
  - the notices it was sent.

  A restart keeps all of it. A branch's entry goes when the branch leaves the batch.
- **`depends_on:`** is a new optional key in a sprint file's front matter ([ADR 0018](0018-plan-format.md),
  `docs/plan-format.md`). It holds the ids of the sprints that must merge first, inline or as a list. Canopy reads
  it from the plan *Plans* last read.
- **The session API's tools** ([ADR 0021](0021-session-api.md)):
  - **`batch`** (read-only): a repo's branches, with their places, states, reasons, gates and constraints, as the
    window shows them;
  - **`gate`**: the caller's branch passed or failed its gate (or, with `kind: check`, its check after a
    Markdown-only push) on a commit. Canopy keeps it only when that commit is the branch's head;
  - **`merge_after`**: declare or drop "my branch merges after X", where X is an item or a branch. Declaring one
    needs a reason.

  `gate` and `merge_after` act on the caller's own branch only, which its secret names; another branch is refused.
  **All three are in each session's allow list, with no confirm in the window.** They record facts about the
  caller's own work, as a `message` informs. None starts or ends anything, writes a file outside Canopy's data, or
  merges: the merge stays the maintainer's, after the close steps read `batch`. Only the close steps call `gate`;
  `pnpm ci:report` doesn't (maintainer, 2026-12-10).
- **Canopy's notices** go through [ADR 0022](0022-messages-between-sessions.md)'s log and delivery, as messages
  from Canopy itself.
  - Their sender's id is `canopy`, which no session has, so no message can be sent to it. The inbox's last line says
    the notice is from Canopy and has no one to answer.
  - A notice goes at once to a running session and is queued for a closed one, as a message from the same repo is.
  - It goes to the branch's running sessions, else to its saved ones.
  - Each is sent once per event, recorded in `batch.json`:
    - ***clear***: to a branch, once per head. It's sent again only after the branch stopped being clear.
      *Amended 2026-12-10 (T5-18, maintainer):* only once per head. A hold and its release, or another branch put
      ahead and back, take *clear* away and give it back with nothing new about the branch; 5.7's manual check saw
      one head told three times that way. A new head (new work, or the default branch brought in) is the new event,
      and the close steps read `batch` before asking for the merge.
    - ***merged***: to every other unmerged branch, once per merged branch. It says whether that branch's gate still
      counts: it does when only Markdown came in, once a check passes on the new head.
    - ***ended***: when a session ends with its branch unmerged and no other running session on it, to the
      branches with an unmet constraint on it.
    - ***`main` moved*** (*amended 2026-12-11, sprint [5.12](../sprints/phase-5/sprint-5.12-batch-coordination.md),
      P3a*): when `origin/<default>` moves between two checks with no branch of the batch merged (a direct commit,
      such as a roadmap edit), to each unmerged branch it isn't in, once per new commit, saying whether its gate still
      counts as *merged* does. Kept in memory: a move while Canopy wasn't running isn't told, and the chip and card
      still show *needs main*.
  - *Amended 2026-12-11 (sprint 5.12, P3):* while the repo has a **coordinator**, a session the user picked from its
    card, every notice goes to it alone, naming the sessions it concerns ([ADR 0022](0022-messages-between-sessions.md),
    amended).
- **The window** (a named `CanopyApi` call each, checked in main):
  - Each sprint or task worktree's title row shows a chip with its place and state.
  - Right-clicking the title row gives the reason, *Hold* or *Release*, and *Put ahead* or its undo. Main acts only
    on a branch in that repo's batch.
  - A session's card shows what its branch waits on, or that it needs the default branch; its light doesn't change.
- *Amended 2026-12-12 (sprint [5.18](../sprints/phase-5/sprint-5.18-batch-flow.md), [ADR 0024](0024-merge-trains.md), maintainer):* **a lead's batch merges as a train.**
  - The branches a repo's lead started join its batch, and merge as one train, gated once on a commit Canopy builds.
    They're *ready* once a check passed on their pushed head, and *clear* once the train's gate passed. Every other
    branch keeps this rule: a train of one.
  - The coordinator becomes the repo's lead, kept in `batch.json`. Its notices are the batch's own events. 5.12's
    routing of every notice to it is gone.
  - Every notice is one line of at most 200 characters, naming a branch by its item.
  - **A branch counts as seen ahead only by a commit of its own** (T5-33): one in neither `origin/<default>` nor
    the local `<default>`. A worktree's branch cut from a local default branch with unpushed commits was seen ahead
    by those, and then *merged* once they were pushed.

## Alternatives considered

- **The user sets the order in the window** (the brief's decision 9 as first written). Rejected at planning: the
  order follows from the gates, the constraints and the merges. Asking the user to keep it in sync is the hand-work
  the batch showed.
- **Canopy fetches on its own timer.** Rejected: Canopy makes no network call the user didn't ask for. The close
  steps fetch, which is the moment a merge happens.
- **Reading `refs/remotes/origin/*` files, or watching them.** Rejected by P1: packed refs go stale beside a loose
  one, and a reftable repo has none.
- **`pnpm ci:report` reports the gate itself.** Rejected at the opening (maintainer): the plugin's skills serve
  repos with other gates, and the close steps are where every gate ends.
- **A confirm in the window for `gate` and `merge_after`.** Rejected: they say something about the caller's own
  branch. A confirm for every gate would ask the user to approve a fact, and the merge is confirmed anyway.

## Consequences

- **The order is only as good as what sessions report.** A session can report a gate it didn't run, as it can say
  anything in a message. The boundary is the user's account ([ADR 0021](0021-session-api.md)), and the maintainer
  still confirms each merge.
- **A merge is seen only after a fetch.** Outside the close steps (a merge from GitHub's page with no session to
  fetch), Canopy sees it at the next fetch anyone runs in that repo.
- **Squash and rebase merges aren't seen as merges**: the branch's head never becomes an ancestor. This repo merges
  sprint and task PRs with a merge commit. **Revisit** when a repo using the batch squashes, perhaps by asking `gh`,
  as [ADR 0020](0020-reading-issues.md) does for issues.
- **`batch.json` is one more file to migrate** if its shape changes.
- **Revisit** too if the order should span repos, or if 5.12's coordinator setting should receive the notices
  instead of each branch's sessions.
