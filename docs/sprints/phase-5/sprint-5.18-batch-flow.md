---
sprint: "5.18"
phase: 5
title: Batch flow — a batch merges as a train, notices go where they're acted on, three asks a batch
status: closed
planned: 2026-12-12
opened: 2026-12-12
closed: 2026-12-12
branch: sprint-5.18-batch-flow
base: origin/main
depends_on: []
touches:
  - src/main/batch/
  - src/main/git.ts
  - src/main/api/batch-tools.ts
  - src/main/api/protocol.ts
  - src/main/index.ts
  - src/main/main-starts.ts
  - src/main/asks/start-session.ts
  - src/shared/batch.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/renderer/src/batch-view.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/SettingsView.tsx
  - scripts/ci-report.ts
  - scripts/ci-report.test.ts
  - e2e/batch.spec.ts
  - e2e/batch-coordination.spec.ts
  - e2e/fake-agent/claude
  - e2e/fake-agent/mcp-call.ts
  - plugin/skills/batch/
  - plugin/README.md
  - plugin/skills/task/SKILL.md
  - plugin/skills/sprint-start/SKILL.md
  - plugin/skills/sprint-close/SKILL.md
  - plugin/skills/sprint-plan/SKILL.md
  - docs/roadmap.md
  - plugin/skills/worktree/SKILL.md
  - plugin/reference/conventions.md
  - src/main/workflow-plugin.test.ts
  - docs/adr/0024-merge-trains.md
  - docs/adr/0023-merge-order.md
  - docs/adr/0022-messages-between-sessions.md
  - docs/adr/0021-session-api.md
  - docs/adr/0014-what-canopy-may-write.md
  - docs/adr/README.md
  - docs/workflow.md
  - docs/guide.md
  - CLAUDE.md
  - docs/research/briefs/leads-design-brief.md
  - docs/sprints/phase-7/sprint-7.3-leads.md
issues: []
---

# Sprint 5.18 — Batch flow — a batch merges as a train, notices go where they're acted on, three asks a batch

- **Phase:** 5 — Plans
- **Artifact:**
  - Once a batch's branches are ready, Canopy builds a **train**: one local commit of `origin/<default>` with each
    branch merged in, in order. The lead runs the gate once on it. The PRs merge in that order with no regate, and
    Canopy checks that the default branch's tree is the one that was tested.
  - Canopy's notices go to the session that must act on them, in one line. The lead gets only the batch's own events
    and relays nothing.
  - A new `batch` skill holds the lead's steps from plan to cleanup. A worker's close in a batch is `pnpm check`, a
    push and *ready*. The lead is the only one who edits the roadmap in a batch, on a branch that rides last in the
    train.
  - The user is asked three times a batch: the start, the merge and the cleanup.
- **Goal:** a batch of five small tasks, once its workers are ready, is merged within 15 min on one gate run, with
  no relayed message.
- **Seed:** the [batch-flow brief](../../research/briefs/batch-flow-design-brief.md), part (A): decisions 1 to 12 and
  its pre-registered criteria. It takes in T5-33 (a branch seen ahead only through the local default branch's
  unpushed commits) and T5-36 (the `worktree` skill comparing with the local default branch).

### Decisions at planning (maintainer, 2026-12-12)

- **In a batch, only the lead edits `docs/roadmap.md`.** A planning trial found that two branches changing
  neighbouring rows of a table conflict, and keeping both sides duplicates the rows; the Changelog conflicts the same
  way. So a worker commits no row and no Changelog line. The lead's batch branch (`plan-<date>`) carries the rows
  marked 🟡 at the start, and at the end every 🟢 row, one Changelog entry, the follow-up rows and the batch's one
  manual-check row. It rides last in the train, so nothing is pushed after the gate. This amends the brief's
  decision 10 (a dated note there).
- **The batch's first ask is `start_sessions`' own *Confirm*,** which already shows each task's prompt and
  boundary. No extra ask comes before it.

### Decisions at the opening (maintainer, 2026-12-12)

- **A failed train is bisected by halves, one gate after the other, unless the failure plainly belongs to one
  branch** (the failing test or file is in its diff): then that branch drops out and the rest are gated once.
- **A batch whose rows all exist on the default branch needs no plan PR.** `start_sessions`' `item`s are found in
  the existing ⚪ rows, and the lead's `plan-<date>` branch carries the 🟡 rows and rides last in the train. A plan
  PR comes first only when a row must be added.
- **A batch is the branches its lead started** (asked before P2): the sessions a lead's `start_sessions` started for
  plan items, kept in `batch.json` (still version 1, with optional fields, as ADR 0008's note for 5.13 allows), plus
  the lead's own `plan-*` branch, which rides last. The session that asks becomes the repo's lead, 5.12's coordinator
  mark in the window, when the repo has none. Any other open branch, one started by hand say, is a train of one under
  today's rule.

## Plan

- [x] **P1 Trial, at the opening, before P2 and P3.** In a throwaway repo under `canopy-e1/`, whose `origin` is a
  local bare repo, three branches, two of them changing one file in neighbouring lines. The Log records:
  - how the train commit is built with no checkout and no worktree (`git merge-tree --write-tree` and `git
    commit-tree`, one merge per branch, in order), and where it is kept: a ref under `refs/canopy/`, or what the trial
    shows is better;
  - that the conflict is named (the two branches and the file) before any gate would run;
  - that `git clone --shared` (macOS) and a plain clone of the mounted `.git` (Linux), as `ci:report` makes them,
    reach the train commit;
  - that merging the three in order with `git merge --no-ff` and pushing, as `gh pr merge --merge` does, leaves the
    bare repo's tree equal to the train's, in 3 of 3 runs (the brief's criterion).

  `git worktree list` before and after shows nothing new, so Canopy's *add found worktrees* adds nothing.
- [x] **P2 Canopy builds the train.** Once every branch of a repo's batch is ready (P4), Canopy builds the train as
  P1 found, with no network call. The order follows each branch's `merge_after` and `depends_on`, then the batch's
  order.
  - A clean build tells the lead the train's commit, its branches in order, and to run the gate.
  - A conflict stops the build. The later branch's session is told, in one line, to merge the earlier *branch* in,
    keep both sides, push, and report *ready* again; the lead is told which pair stopped it. The next build starts
    when that branch is ready again.
  - A new session API tool, **`train`**, in the allow list as `gate` is: `read` gives the train's state, and `build`
    rebuilds it, optionally from a subset of the ready branches (for P6's bisect). It refuses a branch that isn't
    ready, or another repo's. It writes git objects and the one ref, and nothing else.
- [x] **P3 `pnpm ci:report --train`.** It runs the gate on the repo's current train commit, both platforms as
  today, and posts each status to every train branch's pushed head, its description naming the train's commit.
  - It refuses when a branch's head on `origin` isn't the head the train was built from, naming the branch.
  - One run at a time, behind the lock, as today. `ci:report` with no flag is unchanged.
- [x] **P4 The batch rule learns the train** (`src/main/batch/rule.ts`).
  - A branch in a batch is **ready** when a check passed on its pushed head (`gate` with `kind: check`). It needs
    no gate of its own and no default branch in it.
  - The train's states are *building*, *conflict*, *built*, *gating*, *passed*, *failed*, *merging* and
    *merged*. A passed gate on the train's commit makes each of its branches clear, in the train's order.
  - A branch outside any batch keeps today's rule, as a train of one.
  - The default branch moving while a train is out: Markdown only means a rebuild, whose gate still counts once a
    check passes on the new train commit; code means the train is void and is rebuilt and gated again. The lead is
    told which, once per move.
- [x] **P5 The merge, and the tree check.** After the user's one yes, the lead merges each PR in the train's order
  with the repo's merge style and fetches after each (the `batch` skill, P8). Canopy sees each merge as today. After
  the last, it compares `origin/<default>`'s tree with the train's.
  - Equal: the lead is told "train merged as tested".
  - Not equal: the lead is told, naming the paths that differ.
- [x] **P6 A failed train is bisected.** The lead rebuilds with the first half of the train's branches (`train`
  `build` with a subset), gates it, and goes on halving until the failing branch is found. When the failure plainly
  belongs to one branch (the failing test or file is in its diff), the lead drops that branch and gates the rest once
  instead (decided at the opening). That branch and those
  after it that depend on it drop out, and their sessions are told in one line why. The rest merge. The `batch` skill
  holds the steps; Canopy holds the state.
- [x] **P7 Notices go where they're acted on** (the brief's decision 6; ADR 0022 as 5.12 amended it).
  - A branch's own session gets only what it must act on: its train conflict (P2), its drop from a failed train
    (P6), and *ended* for a branch it waits on.
  - The repo's lead gets only the batch's own events: all ready, the train built or stopped, its gate's result, each
    merge, the tree check, and the default branch moving (P4).
  - No session gets a notice about a branch that has already merged, nor anything once its own branch has merged.
  - Every notice is one line of at most 200 characters, naming the branch by its item (`T5-32`), with no session id.
- [x] **P8 The `batch` skill** (`plugin/skills/batch/SKILL.md`, new), invoked fresh for each batch. It holds the
  lead's steps:
  - **Plan.** Each task's boundary, `merge_after`, and one manual-check row for the batch. Rows that don't exist yet
    go to the default branch first, through a plan PR, as today; when every row exists, no plan PR (decided at the
    opening).
  - **Start.** The lead cuts its batch branch `plan-<date>` with the rows marked 🟡, pushes it as a draft PR, then
    sends one `start_sessions` with `new_worktree` and `item`s (the user's first *Confirm*).
  - **Watch.** The lead answers what a worker raises (the brief's decision 9) and keeps each worker's follow-ups.
  - **Close.** Once all are ready, the lead commits the 🟢 rows, one Changelog entry, the follow-up rows and the
    manual-check row on its branch, and reports it ready; the train is built and gated.
  - **Merge.** One yes from the user (the second ask), then the merges in order (P5).
  - **Clean up.** One `remove_worktrees` with each branch deleted (the third ask), ending the workers' sessions.

  The skill holds steps that serve any repo. This repo's own rules go in `docs/workflow.md` → `## batch`.
- [x] **P9 A worker in a batch** (`task`, `sprint-start`, `sprint-close`).
  - **Start.** A start prompt that carries the batch's approval skips the scope ask, unless the task turns out
    bigger than its row. It commits no roadmap change.
  - **Close.** `pnpm check`, then the e2e specs its boundary names, then the work pushed to a draft PR, then *ready*
    (`gate` with `kind: check` on the pushed head). Last, **one message to the lead**: a Changelog line, its
    follow-ups, and its manual check. It runs no `ci:report` and brings the default branch in only when P2 tells it
    to.
  - A sprint's worker still writes its own sprint file, its close section included.
  - A branch outside a batch keeps today's close.
  - **T5-42:** in Canopy, `task start` lists the running sessions with the session API's `sessions`, matched by
    folder, not Claude Code's `ListAgents`, which Canopy denies its sessions; `ListAgents` stays the way outside
    Canopy.
- [x] **P10 T5-33: no false *merged*.** A branch is seen ahead of `origin/<default>` only by a commit of its own,
  not by commits it shares with the local default branch, so a branch cut from an unpushed default branch isn't
  marked merged when a PR carries those commits in.
- [x] **P11 T5-36: the `worktree` skill is for outside Canopy.** Inside Canopy it points to `batch`. Outside, its
  overlap check and its `git worktree add` compare with `origin/<default>` after a `git fetch`, as T5-30 made the
  other skills do.
- [x] **P12 The window.** Each branch's chip shows its place in the train and the train's state. Right-clicking a
  title row gives the train's commit and order.
- [x] **T5-31 before the close** (the lead, 2026-12-12): the maintainer folded T5-31 into 5.18's manual check, which
  must run while the sprint is open. Before committing the close (the 🟢 row, the Close section), message the lead
  and wait while it runs `/canopy:sprint-resume` in this worktree with `--plugin-dir <worktree>/plugin`. T5-31's row
  stays the lead's. *Done by the lead, 2026-12-12: passed.* `/canopy:sprint-resume 5.18`, one-shot in this worktree
  with its `plugin/` (Claude Code 2.1.346, read-only tools, 7 turns), read `conventions.md` and `docs/workflow.md`'s
  *Every skill* and *batch*, and named `pnpm ci:report` with both statuses; it changed nothing. It said it read
  *sprint-close* but read only its first lines.
- [x] **P13 ADRs, rules and docs.**
  - **ADR 0024 *Merge trains*:** P2 to P7, amending ADR 0023 (the rule, the notices, T5-33), ADR 0022 (where notices
    go), ADR 0021 (the `train` tool, in the allow list) and ADR 0014 (one ref under `refs/canopy/` in the user's
    repo).
  - **`train`** is named in the server's `initialize` instructions (`src/main/api/protocol.ts`) and in `CLAUDE.md`'s
    session-API rule.
  - **`CLAUDE.md`:** the brief's touchpoints for (A). *Branches* (the train; the trial merge and the fetch before a
    merge apply to the train as a whole), *Toolchain* (a batch's gate is the train's), *Working together* ("Propose,
    then act" met by the batch's approved start; one manual-check row per batch, written by the lead), and the
    product rule's tools.
  - **`docs/workflow.md`:** a `## batch` section; *task* and *sprint-close* in a batch.
  - **`conventions.md`:** in a batch the lead edits the roadmap, and workers edit only their own sprint files.
  - **The guide:** a batch's train.
  - **The leads brief and 7.3's file:** dated notes. The lead's role is the batch-flow brief's decision 5, and 7.3
    builds on 5.18. 7.3's `depends_on` gains `5.18`.

## Testing

### Automated tests
- [x] `pnpm check` passes locally, and `pnpm ci:report` passes on the sprint PR's pushed head
- [x] P2 (unit, real git, `src/main/test-git.ts`): three branches build one train commit in `merge_after` order,
  with no worktree added; two branches changing neighbouring lines stop the build, naming both and the file; a subset
  build holds only the branches named
- [x] P5 (unit, real git): merging a built train's branches in order into a bare `origin` leaves its tree equal to the
  train's; a branch pushed after the build gives *not equal*, naming its paths
- [x] P3: `ci:report --train` posts to every branch's head, naming the train (dry run), and refuses when a branch's
  head on `origin` moved since the build
- [x] P4: the rule's table: a ready branch in a passed train is clear without the default branch in it; a code move
  voids the train; a Markdown move keeps its gate once a check passes on the rebuilt commit; a branch outside a batch
  behaves as before (5.7's tests unchanged)
- [x] P7: no notice reaches a merged branch's session; every notice is at most 200 characters and names no session
  id; the lead gets only the batch's events (the e2e test drives a batch of three with the fake `claude`: the lead
  on `main` and two workers it started; the conflict is P2's unit test)
- [x] P10: a branch cut from an unpushed default branch, with no commit of its own, isn't marked merged when that
  commit reaches `origin/<default>` (the brief's criterion), and sends no *merged*
- [x] Each fix's test is run once with the fix taken out, and fails (`CLAUDE.md` → *Toolchain*)
- [x] `src/main/workflow-plugin.test.ts` finds the `batch` skill in the plugin

### Manual verification
- [ ] *(Deferred to the batch of 2026-12-12's manual-check row, which the lead writes after the merge; maintainer,
  through the lead, 2026-12-12.)* Prepared, walked, then verified (`CLAUDE.md` → *Working together*). Use a throwaway repo under `canopy-e1/` with
  a local bare `origin` and a plan of three tasks, two of them on neighbouring lines of one file. Run a lead with
  `claude --plugin-dir <worktree>/plugin` and `/canopy:batch`. It passes when:
  - one *Confirm* starts three working sessions;
  - each worker sends one message, at its end;
  - the train stops on the conflict and the later worker resolves it;
  - one gate runs, then one yes for the merges in order, then the tree check reports *as tested*, then one
    `remove_worktrees`.

  The messages log shows no relay.
- [x] After merge, this repo's next batch is measured against the brief's success measures: by the `batch` skill's
  retro (step 8) and `docs/workflow.md` → *batch*, in `docs/batches/<date>.md`, with no task row (maintainer, at the
  close).

## Parallel work

- **Running beside it** (2026-12-12, in a batch on `main` at `e631f6c`):
  - **T5-34** (the *another session in this folder* note) edits `src/renderer/src/App.tsx`, as P12 does. 5.18 merges
    after it, declared with `merge_after` at the opening; the second to merge keeps both.
  - **T5-41** (a first command typed and never sent) works in `src/main/agents/claude/typing.ts` and `pnpm e1
    checks`. If it also changes `e2e/fake-agent/claude`, that file is a keep-both merge.
  - **T2-34** (*Usage*) is renderer only and shares nothing with this sprint.
- **7.3 leads** goes after this sprint (its file already has `depends_on: ["5.18"]`). They share
  `src/main/batch/service.ts`, `src/main/api/`, `src/main/messages/` and `plugin/skills/worktree/`. 7.3 turns the
  coordinator into a lead that is kept; 5.18 changes only what the coordinator is sent.
- **5.19 activity and 5.20 canopy-issues** (the brief, (C) and (D)) are planned after this, and declare
  `merge_after` on 5.18 if they run beside it.

## Open questions

- None left: P1 settled where the train's commit is kept (a ref under `refs/canopy/train/`, see the Log).

## Log

- 2026-12-12 — planned; seed: [batch-flow brief](../../research/briefs/batch-flow-design-brief.md), (A). The
  planning trial: branches changing neighbouring table rows conflict, and keeping both sides duplicates the rows; so
  in a batch only the lead edits the roadmap (maintainer).
- 2026-12-12 — opened (planned 2026-12-12), in a batch beside T5-34, T5-41 and T2-34; declared it merges after T5-34
  (`App.tsx`). At the opening (maintainer): bisect by halves unless the failure plainly belongs to one branch; no plan
  PR when every row of a batch exists.
- 2026-12-12 — **P1 trial** (git 2.54.0, in `canopy-e1/train-trial-<n>`, each with a local bare `origin`; three task
  branches, `t1` and `t2` changing lines 4 and 5 of one file, `t3` another file and a Markdown file; in order
  `t1, t2, t3`). Passes, 3 of 3:
  - **Build, objects only:** from `origin/main`, for each branch's pushed head in order, `git merge-tree --write-tree
    --name-only <train so far> <head>`, then `git commit-tree <tree> -p <train so far> -p <head>`; the last commit is
    kept with `git update-ref refs/canopy/train/main`. The checkout, `HEAD` and the index are untouched, and `git
    worktree list` is the same before and after.
  - **The conflict is named before any gate:** `merge-tree` exits 1 at `t2`, and its `--name-only` output lists
    `f.txt`; the pair is `t2` and the branch merged before it, `t1`. Once `t2` merged `t1`'s branch in, keeping both
    lines, and pushed, the next build was clean.
  - **ci:report's clones reach it:** `git clone --shared --no-checkout` of the common `.git`, then a checkout of the
    train's commit (macOS), and a plain clone of the `.git` mounted read-only in `canopy-ci-linux:node24-amd64`, then
    the same checkout (Linux), each gave the train's tree. A local clone copies the whole object store, so the
    commit needs no branch.
  - **Merged as tested:** `git merge --no-ff` of each branch in order, in a second clone standing for GitHub's side,
    pushed after each, with a fetch after each: `origin/main`'s tree equal to the train's in runs 1, 2 and 3. A
    fourth run, with `t3` pushed again after the build: *not equal*, `git diff --name-only <train> origin/main`
    naming `late.txt`.
  - **The ref stays local:** `git branch -a` doesn't list it, `git push --all` doesn't send it (only `--mirror`
    would), and `origin` never has it; `git gc --prune=now` keeps it. Canopy's own `for-each-ref` calls all name
    `refs/heads/` or `refs/remotes/`, so none sees it.
  - **For P2:** `commit-tree` needs an identity, so Canopy passes its own (`GIT_AUTHOR_*` and `GIT_COMMITTER_*`) and
    doesn't depend on the user's config. Each build gets a new commit id, because the commit date changes; the tree
    doesn't change, so the gate is recorded on the commit and the tree check compares trees.
- 2026-12-12 — the lead: T5-31 runs on this branch before the close (Plan, *T5-31 before the close*); T4-13 (the
  Linux check overlapping macOS's in `ci:report`) starts only after 5.18 merges, so P3 needn't allow for it.
- 2026-12-12 — before P2 (maintainer): a batch is the branches its lead's `start_sessions` started, plus the lead's
  `plan-*` branch, last; the asker becomes the repo's lead when it has none.
- 2026-12-12 — the lead's merge order for the batch: T5-34, T2-34, T5-41, then 5.18; `merge_after` T5-41 declared
  beside T5-34. No `main` brought in and no `ci:report` until the lead says it's 5.18's turn.
- 2026-12-12 — **P2, P4, P10 in code**, with parts of P5 to P7 that live in Canopy:
  - `src/main/batch/train.ts` builds the train as P1 found (`buildTrain`), names the pair on a conflict (the first
    part of the train the branch conflicts with, so `t2` after `t1, t3` names `t1`), and compares trees
    (`treeCheck`); `gitExit` in `src/main/git.ts` gives `merge-tree`'s exit 1 with its output.
  - The service keeps the repo's lead and train in `batch.json` (still version 1). A lead's `start_sessions` for an
    item makes the branch join its batch (`join`, from `startSession` in `index.ts`). It builds once every branch is
    ready, voids a train when a branch moves or joins, rebuilds after a Markdown move with its gate carried until a
    check passes on the new commit, voids it after a code move, counts each merge, and checks the tree after the last.
  - The `train` tool (`read`, `build` with `branches`, `drop` with `reason`) is in the allow list as `gate` is; the
    lead reports the train's gate with `gate` on its commit. `protocol.ts`'s instructions name `train`, `batch`,
    `gate` and `merge_after`, and a test now checks that every tool but the three read ones is named there.
  - Notices (P7): a batch's branches get no *clear*, *merged* or *main moved*; the lead gets the batch's events; 5.12's
    copy-to-coordinator is gone; every notice goes through `oneLine` (one line, at most 200 characters), and names a
    branch by its item. 5.12's coordinator tests were rewritten to the lead's.
  - T5-33's test fails with the fix taken out (the old `seenAhead`), and passes with it.
  - `pnpm check` passes: 1159 tests in 101 files.
- 2026-12-12 — the lead, for the gate: T5-34's Linux half failed twice on Vitest's 5 s timeout in real-git tests it
  didn't change (machine load under x64 emulation; T4-14, after the batch). The new real-git tests already carry
  `{ timeout: 30_000 }` (`train.test.ts`; the train tests in `service.test.ts` under `GIT_TESTS`). If the Linux half
  fails only on such timeouts in tests this sprint didn't change, rerun `pnpm ci:report --only linux` once the load is
  lower, and fix nothing of theirs here. While another branch's gate runs, keep e2e runs and builds to what's needed.
- 2026-12-12 — **P3:** `pnpm ci:report --train` reads the train from `refs/canopy/train/<default>` and its branches
  from the commit itself (each merge's subject, `TRAIN_SUBJECT` in `train.ts`, and its second parent), so it needs
  nothing of Canopy's state. It refuses when `origin`'s copy of a branch isn't the head it was built from, naming the
  branch, runs both halves on the train's commit, and posts each status to every branch's head with `, train <commit>`
  in the description. A test runs the real script's dry run on a train built in a throwaway repo.
- 2026-12-12 — **P5, P6 (Canopy's side in the P2 commit), P8, P9, P11:**
  - `plugin/skills/batch/SKILL.md` (new): plan, start (the lead's `plan-<date>` branch with the 🟡 rows and the
    manual-check row, then one `start_sessions`), watch, close the rows, the train (gate, conflict, a move of the
    default branch, a failure: drop the branch at fault when it's plain, else halves), the merge on one yes with a
    fetch after each, and one `remove_worktrees`. Generic: this repo's gate and branches are in `docs/workflow.md` →
    `## batch`.
  - `task`: *In a lead's batch* (no scope ask, no row, no gate of its own, one end message) for `start` and `close`;
    T5-42, `sessions` matched by folder in Canopy and `ListAgents` outside. `sprint-start` and `sprint-close`: the
    same for a sprint, which keeps its own file and Close.
  - `worktree`: inside Canopy it points to `batch`; outside, it compares and cuts with `origin/<default>` after the
    fetch (T5-36). The Canopy-only parts moved to `batch`.
  - `conventions.md`: only the lead edits the roadmap in a batch. The plugin's README lists `batch`;
    `workflow-plugin.test.ts` finds it.
- 2026-12-12 — **P7 and P12:**
  - `e2e/batch-coordination.spec.ts` is now the batch's own flow: a lead on `main` starts 1.1 and 1.2 with one
    `start_sessions` and becomes the repo's lead; an edit in another's `touches` warns the editor alone; both report a
    check on their pushed heads, the train is built and only the lead hears it; the lead's `gate` on the train's
    commit passes; both merge on `origin` in order, and the lead hears each merge and *merged as tested*. Every
    notice in `messages.json` is one line of at most 200 characters with no session id. 5.12's coordinator routing
    it tested is gone (P7).
  - **The first run found a bug**: a confirmed ask's start reached `startSession` without its plan item, so no branch
    ever joined the lead's batch. The ask now carries `joinsBatchOf` (its asker) in the start for an `item` in a new
    worktree. That first run, failing at the lead's mark, was the run with the fix out.
  - The window (P12): a branch riding a train shows `<place> · <state>` in one word (`2 · gating`; `ready` until all
    are, `conflict` on the branch it stopped on, `stopped` on the others), coloured as that state; its title row's
    menu gives `Train <commit>: a → b`, and the conflict when there is one, then *Hold*, and no *Put ahead*. The
    card menu and its mark say *lead*; *Settings* names the batch's lead. Looked at in the hidden built app: the
    first labels (`1 · train built`) cut the branch names short, so they became one word.
  - The ownership warning was cut at 200 characters with a long path: it now reads "… (branch …, session …), not
    yours: message it if your change affects its work."
  - `e2e/batch.spec.ts`: 5.7's *merged* notice now reads "T1-1 merged into `main`: …". It, `coordinated-start` and
    `session-actions` pass; `pnpm check` passes (1167 tests).
- 2026-12-12 — **P13:** [ADR 0024](../../adr/0024-merge-trains.md) *A lead's batch merges as a train*, with dated
  notes in ADRs 0023 (the train, the lead, T5-33), 0022 (notices to the session that acts), 0021 (`train`, and an
  item's start joining the asker's batch) and 0014 (the one ref in `.git`), and its row in the index. `CLAUDE.md`:
  the train in *Branches* (with the build as the train's trial merge), the lead alone editing the roadmap in a
  batch, `train` in the session-API rule, the train's gate in *Toolchain*, and *Working together*'s go-ahead and
  one manual-check row per batch. The guide gets *A lead's batch, merged as a train* and the ref in *What Canopy
  never does*, and loses the lead's copy of ownership warnings. The leads brief and 7.3's file get dated notes
  (7.3 already had `depends_on: ["5.18"]`). `docs/workflow.md` and `conventions.md` came with P9.
- 2026-12-12 — **Two additions, the maintainer's yes through the lead:**
  - **Unreadable rows.** *Plans* couldn't read T5-33, T5-36 and T5-42: a status of `→ sprint 5.18` has no mark
    (`docs/plan-format.md`, *Status marks*). On this branch they're `🟡 → sprint 5.18`, and the close turns them 🟢.
    The skills that wrote or read the bare arrow now put the mark first: `sprint-plan` (`⚪ → sprint <id>
    (planned)`), `sprint-start` and `task` (`🟡 → sprint <id>`), and the checks in `task`, `worktree` and
    `sprint-close`. `workflow-plugin.test.ts` asserts that every code span naming `→ sprint` in the plugin starts with
    a mark; with `sprint-plan`'s old wording put back, it fails.
  - **A batch retro**, the `batch` skill's step 8: the timeline from the start ask to the last merge, where the time
    went, each failure with its cause, the counts of asks, messages and false notices, and each finding sent where it
    holds. `docs/workflow.md` → *batch*: measured against the brief's *Success measures*, in
    `docs/batches/<date>.md`, its follow-up rows added by the lead on `main`.
- 2026-12-12 — **The manual check waits for the whole batch to merge** (the maintainer, through the lead): no
  throwaway repo or built Canopy before then. Before the merge, only the lead's T5-31 check and a read-through of
  the skills in a session with this branch's `plugin/`. The steps that need the app go in the batch's manual-check
  row, which the lead writes after the merge.

## Close

- **Outcome:** a lead's batch merges as a train ([ADR 0024](../../adr/0024-merge-trains.md), PR #96). Canopy builds
  `origin/main` with each ready branch merged in, in order, from git objects, into `refs/canopy/train/<default>`
  (`src/main/batch/train.ts`); the lead gates it once, the branches are clear in the train's order, and the tree is
  compared after the last merge. Conflicts name the pair and tell the later branch; the lead builds a part or drops a
  branch with the new `train` tool; a code move voids the train and a Markdown one keeps its gate. Notices go to the
  session that acts on them, one line of at most 200 characters; 5.12's coordinator is the repo's lead, kept in
  `batch.json`. `pnpm ci:report --train` gates the train's commit. The window shows each branch's place in the train
  and the train's state. The `batch` skill holds the lead's steps, ending in a retro; `task`, `sprint-start` and
  `sprint-close` hold a worker's; `worktree` is for outside Canopy. T5-33, T5-36 and T5-42 are done here. A status
  that names a sprint keeps its mark, in the rows and the skills.
- **Tests:** `pnpm check` passes (1184 tests, on 99abafa and on the close). The gate, `pnpm ci:report` on 99abafa
  (`main` 39da28a in): `ci:local (macOS)` passed in 5m29s (the e2e suite 50 of 50), `ci:local (Linux)` in 2m44s. Only
  Markdown came after it (the `batch` skill's cleanup step, bc72cdf, and this close), on `pnpm check`. Each fix's test
  failed with the fix taken out: T5-33's unit test, `joinsBatchOf` (the e2e's first run), and the status-mark test.
  `ci:report --train` ran only as a dry run on a throwaway train: its first real run is the next batch's gate.
- **Manual verification:** the lead's T5-31 check passed (Plan). A read-through of the `batch` skill and the worker
  steps from this branch's `plugin/` found them consistent with each other and with Canopy, and one badly wrapped
  bullet. The app-level checks (a batch of three run by a lead with `/canopy:batch`: one *Confirm*, the train stopped
  on a conflict and resolved, one gate, the merges in order, *as tested*, one `remove_worktrees`, no relay in the
  messages log) are deferred to the batch of 2026-12-12's manual-check row, which the lead writes after the merge.
- **ADRs written:** [0024](../../adr/0024-merge-trains.md), new; dated notes in 0023, 0022, 0021 and 0014.
- **Retro:**
  - **Surprises** (from the Log): a start from a session's ask never carried its plan item, so no branch joined the
    lead's batch, and only the e2e test found it; the skills wrote `→ sprint <id>` with no mark, which *Plans* can't
    read; the 200-character cut hid the end of the ownership warning, found by looking at the built app; three
    additions and the manual check's move came mid-sprint, through the lead.
  - **Durable:** a value that crosses from main to the window and back gets a test that crosses it too (`CLAUDE.md` →
    *Toolchain*, applied).
- **Deferred:** the app-level manual checks → the batch of 2026-12-12's manual-check row (the lead's); the next
  batches' measures → the `batch` skill's retro, in `docs/batches/<date>.md`.
- **Deviations:**
  ```yaml
  - action: reshape
    target: 5.18 batch-flow
    change: 🟢 (#96)
    rationale: every Plan item done, the gate passed
  - action: reshape
    target: T5-33, T5-36, T5-42
    change: 🟢, done in 5.18
    rationale: P10, P11 and P9
  - action: reshape
    target: the batch of 2026-12-12's manual-check row
    change: carries 5.18's app-level checks
    rationale: the maintainer, through the lead: manual checks wait until the whole batch has merged
  ```
- **Next hint:** the next batch is the first run as a train: its retro measures it against the batch-flow brief's
  success measures, and its gate is `ci:report --train`'s first real run.
