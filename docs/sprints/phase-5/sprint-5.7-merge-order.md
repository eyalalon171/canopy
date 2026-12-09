---
sprint: "5.7"
phase: 5
title: A batch's merge order, kept by Canopy
status: planned
planned: 2026-12-10
opened:
closed:
branch: sprint-5.7-merge-order
base:
depends_on: []
touches:
  - src/main/batch/
  - src/main/api/tools.ts
  - src/main/api/session-api.ts
  - src/main/messages/
  - src/main/plans/read.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/renderer/src/
  - e2e/fake-agent/claude
  - e2e/batch.spec.ts
  - .claude/commands/worktree.md
  - .claude/commands/task.md
  - .claude/commands/sprint-start.md
  - .claude/commands/sprint-close.md
  - plugin/skills/worktree/
  - plugin/skills/task/
  - plugin/skills/sprint-start/
  - plugin/skills/sprint-close/
  - docs/adr/
  - docs/research/briefs/sessions-design-brief.md
  - docs/guide.md
  - CLAUDE.md
issues: []
---

# Sprint 5.7 — A batch's merge order, kept by Canopy

- **Phase:** 5 — Plans
- **Artifact:** Canopy keeps each repo's open sprint and task branches in a merge order it works out as they go: it
  hears each branch's constraints and gate from its session, sees a merge when `origin/<default>` moves, tells the
  next branch it's clear and the others to bring `main` in, and shows each branch's state in the window, where the
  maintainer can hold one or put one ahead.
- **Goal:** the maintainer runs a parallel batch with no coordinating session relaying merges, re-gates and "you're
  clear" between worktrees.
- **Seed:** the [sessions brief](../../research/briefs/sessions-design-brief.md), decisions 1, 2, 5, 9 and 12 and
  step 5.7, split by the maintainer on 2026-12-10; decision 9 amended the same day (below). The evidence: the batch
  of 2026-12-09 (5.6, 2.14, 5.9, T5-8, T2-22, T2-26, T1-14, T5-11, T4-8, T4-9, then T4-10 and 5.10), in which a
  coordinating session sent every start message, "cleared to merge" and "bring `main` in" by hand.

### Decisions at planning (maintainer, 2026-12-10)

- **Split:** the brief's step 5.7 becomes three sprints. This one: the merge order, Canopy's notices (merged, `main`
  moved, a session ended) and the waiting marks. Then, planned later:
  - **5.11 session-actions:** the window's confirm for a session's request (plans brief, decision 12), and the tools
    `start_session` (a repo's folder, a new worktree or an existing one, its prompt typed and not sent),
    `remove_worktree` (after its branch merged, by ADR 0005's rules, never forced; deleting the branch stays a
    separate yes) and `end_session` (its own or another in its repo), each confirmed in the window; and `show` (a
    file at a line in *Files*, a diff in *Changes* or a row in *Plans*, offered as a link the maintainer clicks) and
    `rename_session` (its own label), which need no confirm;
  - **5.12 batch-coordination:** ownership warnings from *Parallel work* (decision 10) and the per-repo *Canopy's
    notices go to* setting (decision 2).
- **The merge order is dynamic, not set** (amends decision 9, which had the user set it in the window): it is
  monitored and adjusted within each branch's constraints, as the work goes. A branch is **clear** when
  1. its gate (`pnpm ci:report`) passed on its head, as its session reports;
  2. its constraints are met: every sprint in its `depends_on` merged, and every "merges after X" a session declared
     (an overlap, a shared file, a finding) is merged or dropped;
  3. `main` hasn't moved since its gate ran, or everything since is Markdown (`*.md`) and its session says
     `pnpm check` passed (`CLAUDE.md` → *Toolchain*); otherwise it brings `main` in and re-gates.

  Among clear branches, the first one ready goes first; a second one waits until that merge lands, as it must bring
  `main` in. **The maintainer can hold a branch or put one ahead** in the window, and that wins. **The session still
  asks the maintainer to confirm its merge** in its own session (`CLAUDE.md`): "clear" is information, not a go.
- **Canopy sees a merge locally:** `/sprint-close` and `/task close` (and the plugin's copies) run `git fetch origin`
  right after their merge, and Canopy watches `refs/remotes/origin/<default>`, which all of a repo's worktrees share.
  A branch is merged when its head is in it. Canopy itself fetches nothing (`CLAUDE.md` → *Nothing leaves the user's
  machine*). That covers merge commits, which sprint and task PRs use; a squashed contributor PR is outside a batch.
- **The constraints come from what the workflow already records:** `/worktree` steps 3 and 7 ("recommend an order:
  one waits, or one merges first"), `/task start`'s place in the merge order, a sprint's `depends_on` and its
  *Parallel work*. Each of those places also tells Canopy, through a session API tool, so the order Canopy keeps and
  the plan say the same.

## Plan

- [ ] **P1 Trial first** (`CLAUDE.md`, sprint 1.5 retro): in a throwaway repo with a bare `origin` on disk, merge a
  branch with a merge commit and `git fetch origin` from one worktree; `refs/remotes/origin/main` changes for every
  worktree of the repo (packed or loose ref), and a branch whose head is in it reads as merged with
  `git merge-base --is-ancestor`. Its result goes in the Log before P2 is built.
- [ ] **P2 The batch, in main:** for each repo, the open sprint and task branches (`sprint-*`, `task-*`) that have a
  running or saved session, each with its state: *working*, *gating*, *waiting on* (named constraints), *needs `main`*,
  *clear*, *held*, *merged*. It's worked out from the sessions' reports, the sprint files' `depends_on` (read as
  *Plans* reads them) and `origin/<default>`, checked at least every 10 s whether the window has focus or not.
  Kept in Canopy's data (ADR 0008), so a restart keeps the constraints and the maintainer's holds.
- [ ] **P3 Session API tools** (ADR 0021): `batch` (read: the repo's branches, their states, constraints and gates, as
  the window shows them); `gate` (the caller's branch passed or failed its gate on a commit; Canopy keeps it only if
  that commit is the branch's head); `merge_after` (declare or drop "my branch merges after X", with a reason). Each
  acts on the caller's own branch only, which the caller's secret names; another branch is refused.
- [ ] **P4 Notices** (decisions 2 and 5), sent through 5.6's delivery and log, from Canopy, waking the session:
  - **clear:** to the branch whose turn it is, once, naming why ("gate green on `<sha>`, `main` unchanged, nothing to
    wait for: ask the maintainer to confirm the merge");
  - **merged:** within 60 s of the fetch that shows it, to every other open branch in the repo ("`<branch>` merged
    into `main`: bring `main` in; your gate on `<sha>` no longer counts" unless what came in is Markdown only);
  - **ended:** a session whose branch another declared a constraint on, or that a constraint waits on, ended or
    exited with its branch unmerged: to those sessions, naming it.
  - Each notice is sent once per event, so no state loops; a notice is a message *from Canopy* in the log.
- [ ] **P5 The window:** each branch's state where the maintainer sees the batch; the place is picked from a static
  mockup of three or four variants at `/sprint-start` (the repo's ✉ log, *Plans*' rows, a strip under the repo's row,
  the cards' second line). From there the maintainer **holds** a branch (no *clear* until released) or **puts one
  ahead** (clear before the others once its own conditions are met).
- [ ] **P6 Waiting marks** (decision 12): a session whose branch is *waiting on* or *needs `main`* shows it on its
  card's second line ("waits on 2.14 to merge", "needs `main`"), its light unchanged, cleared when the state changes.
- [ ] **P7 The workflow** (`.claude/commands/` and `plugin/skills/`, `CLAUDE.md` → *Where things go*):
  - `/worktree` steps 3 and 7 and `/task start` call `merge_after` where they recommend an order, and say the order
    is Canopy's when it's available (`batch` answers);
  - `/sprint-close` and `/task close` call `gate` after `pnpm ci:report`, read `batch` before asking the maintainer to
    merge (clear, or say what it waits on), and run `git fetch origin` straight after the merge;
  - outside Canopy (no session API), every step works as today.
- [ ] **P8 Docs:** an ADR (or ADR 0021/0022 amended, decided at the start) for what Canopy keeps about a batch and the
  three tools; the sessions brief's dated note (decision 9 amended; 5.7 split); `docs/guide.md`; `CLAUDE.md`'s
  *Branches, worktrees and commits* and the coordinating-session wording that moves to Canopy.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and `pnpm ci:report` on the sprint PR
- [ ] Unit: the state rule on fixtures: two branches with a `merges after`, `depends_on`, a gate on an old head, `main`
  moved by Markdown only and by code, a hold, a put-ahead, a branch merged; each fix's test run once with the fix
  taken out (`CLAUDE.md`, sprint 2.12 retro)
- [ ] Unit: `gate` and `merge_after` refuse another session's branch
- [ ] e2e (`e2e/batch.spec.ts`, the fake `claude` with a bare `origin` on disk): two worktree sessions; one reports its
  gate and gets *clear*; it merges and fetches; the other gets *merged* within 60 s (the brief's criterion, timed) and
  its card shows *needs `main`*; the window shows both states; a hold stops a *clear*

### Manual verification
- [ ] In the dev Canopy with `CANOPY_USER_DATA_DIR` set to a temporary folder, beside the maintainer's own (the
  steps are given at the close), on a throwaway repo with a bare `origin` on disk and two sessions in worktrees on
  `task-*` branches that carry this branch's workflow (`CLAUDE.md`, sprint 5.5 retro): each declares its place, gates,
  and is told *clear* in turn; after the first merges, the second is told to bring `main` in, re-gates and is cleared;
  the maintainer holds one and puts the other ahead, and the order follows. Nothing is relayed by hand.

## Open questions

- **Where the window shows the batch** (P5): a mockup of three or four variants at `/sprint-start`.
- **One ADR or amendments** (P8): a new ADR for the batch, or ADR 0021 (tools) and 0022 (notices) amended.
- **The gate as reported:** `pnpm ci:report` could call `gate` itself when it runs inside a Canopy session, so a
  session can't forget; or the close steps call it. Decide at the start; either way Canopy checks the commit is the
  branch's head.
- **A branch with no session** (closed, never reopened): still in the batch from its saved session, or only while a
  session runs.

## Log

- 2026-12-10 — planned; seed: the sessions brief's step 5.7, split in three (5.7, 5.11 session-actions, 5.12
  batch-coordination), and its decision 9 amended by the maintainer (dynamic order, with a hold and a put-ahead);
  the workflow's existing order steps (`/worktree` 3 and 7, `/task start`, `/sprint-close` and `/task close` step 2)

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **ADRs written:**
- **Retro:**
