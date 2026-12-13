---
sprint: "5.24"
phase: 5
title: Batch hygiene — adopt as an ask with a boundary, the lead named and told, quieter notices, a deleted branch leaves the train, a start that checks origin, a car that merged main in
status: in-progress
planned: 2026-12-13
opened: 2026-12-13
closed:
branch: sprint-5.24-batch-hygiene
base: origin/main
depends_on: []
touches:
  - src/main/batch/service.ts
  - src/main/batch/service.test.ts
  - src/main/api/batch-tools.ts
  - src/main/api/batch-tools.test.ts
  - src/main/api/action-tools.ts
  - src/main/api/action-tools.test.ts
  - src/main/api/protocol.ts
  - src/main/api/protocol.test.ts
  - src/main/api/tools.ts
  - src/main/asks/list.ts
  - src/main/asks/adopt.ts
  - src/main/asks/adopt.test.ts
  - src/main/asks/start-session.ts
  - src/main/asks/start-session.test.ts
  - src/main/asks/remove-worktree.ts
  - src/shared/asks.ts
  - src/main/index.ts
  - src/renderer/src/AskBar.tsx
  - e2e/batch.spec.ts
  - e2e/coordinated-start.spec.ts
  - plugin/skills/batch/SKILL.md
  - docs/adr/0005-worktree-removal-safety.md
  - docs/adr/0021-session-api.md
  - docs/adr/0024-merge-trains.md
  - docs/guide.md
  - CLAUDE.md
issues: []
---

# Sprint 5.24 — Batch hygiene

- **Phase:** 5 — Plans
- **Artifact:** `train` `adopt` as an ask the user confirms, carrying a boundary the lead writes and the branch's
  place in the train, which on *Confirm* sends the worker that boundary and the batch's rules; `batch` naming the
  repo's lead, and a new lead told so; no *session ended* notices when the lead's own ask ended the sessions, and
  *bring `main` in* only to a branch with commits of its own, once per train; a batch branch deleted with no session
  running drops out of the batch and its train; a start that names a branch `origin` already has offers to delete the
  merged copy or takes the next free name; a train car that merged `origin/<default>` in merges with no *`main`
  moved* notice; the `batch` skill with the fourth batch's lessons. CLAUDE.md's session-API
  and network rules, and ADRs 0005, 0021 and 0024, amended.
- **Goal:** a lead's batch can only be widened by the user, every session knows who leads, and the notices and train
  around a lead's own steps say only what someone has to act on.
- **Seed:** [T5-69, T5-70](../../roadmap.md) (the [fourth batch's retro](../../batches/2026-12-12-4.md), 2026-12-12)
  and [T5-71, T5-72, T5-73, T5-76](../../roadmap.md) (T4-21's walk, 2026-12-13), and
  [T5-80](../../roadmap.md) (the [hardening batch's retro](../../batches/2026-12-13.md), folded in at the start by the
  lead's boundary). The maintainer decided on 2026-12-13,
  at the planning: it lands before v0.5.0 (T4-16). A lead stays per batch and implicit, as 5.18 and T5-59 shipped it.
  `adopt` becomes an ask the user confirms, carrying a boundary and its place in the train. On *Confirm* Canopy sends
  the worker the boundary and the batch's rules, which amends CLAUDE.md's session-API rule and ADRs 0021 and 0024 in
  this sprint. The maintainer then made four choices with `AskUserQuestion` (all four the recommended option):
  `adopt` stays an action of `train`, now an ask; a merged copy on `origin` gets an unticked delete tick, and the
  next free name when the tick is left off; the lead's own end ask sends waiters nothing, and its outcome names them;
  Canopy's rules are fixed text, and the lead's boundary carries what belongs to the repo, such as the lock.

## Plan

### Adopt, an ask (T5-72)

- [x] **P1** `train` `action: "adopt"` **makes an ask** in place of acting. It takes `branch` (an item or a branch),
  a `boundary` (required, the lead's text, at most `PROMPT_MAX_BYTES`), and an optional `after` (an item or branch
  of the batch it merges after). It answers at once with *asked*, and the outcome reaches the lead later as a notice
  from Canopy, as `start_session`'s does. These refusals still come at the call, before any ask: from a session that
  isn't the repo's lead, for a branch that isn't an open sprint or task branch of the repo with a session, for a
  merged branch, for an `after` the batch doesn't hold, and for an empty `boundary`. A branch already batched answers
  *in the batch already* with no ask.
- [x] **P2** The ask shows, in the window: the branch and its session's name; the boundary in full (folded when
  long, as a first command is); its place in the train (*after T5-57*, or *last before the lead's plan branch* when
  no `after` is given); and the line *Its worker will commit, push its own branch and open its draft PR with no ask,
  as the batch's start allows*. It has no absolute paths. **Nothing changes before *Confirm***: a declined ask
  leaves the branch a train of one, and its session gets nothing.
- [x] **P3** On ***Confirm***, the branch joins the batch (it is listed `batched`, placed as a start's join places
  it). An `after` is kept as the branch's *merges after*, with the reason *the lead's adopt*. The branch's session,
  queued when it's closed, gets **one message from Canopy**: the lead's boundary verbatim, then Canopy's fixed rules
  for a worker in a batch. Those rules are: commit no roadmap row or Changelog line, and send them to the lead in the
  end message; this *Confirm* covers your commits, the push of your own branch and its draft PR, while merging,
  deleting a branch and removing a worktree wait for the user; heavy runs one at a time, as the boundary says; and
  ready means `gate` with `kind: check` on your pushed head, never the repo's full gate. It is the one notice longer
  than 200 characters, as it stands in for a start prompt. The lead's outcome says *adopted* and the branch's place.
- [x] **P4** The rules say so in this sprint (CLAUDE.md, sprint 5.17 retro): CLAUDE.md's session-API rule (`train`
  `adopt` waits for the user's *Confirm*, though `train` is allowed), the server's `initialize` instructions
  (`src/main/api/protocol.ts`), ADR 0021 (adopt among the asks), ADR 0024 (adopt's boundary and place, and the
  handover message as P7's one exception to 200 characters), and `docs/guide.md`'s *A lead's batch*.

### Who leads (T5-73)

- [x] **P5** `batch`'s answer carries **`lead`**: `{ id, name }`, with `you: true` for the lead itself, whenever the
  repo has a lead; with none, the field is absent. A session reads who leads without calling `train`.
- [x] **P6** The session that **becomes the repo's lead** gets a one-line notice from Canopy, beside the log's line:
  *You are now this repo's lead: its batch's events come to you, and `train` reads its train.* It is sent whichever
  way the session became lead: a start's join, T5-59's take-over from a closed lead, or *Make this the repo's lead*.
  A session that was already the lead gets nothing again.

### Quieter notices (T5-69)

- [x] **P7** When sessions end through an `end_session` or `end_sessions` ask that **the repo's lead** asked, the
  branches waiting on them get **no** *session ended with its branch unmerged* notice. The lead's ask outcome names,
  for each ended branch, the branches waiting on it. A session that ends any other way (the user's stop, an exit,
  another session's ask) still sends the notice as today. In the fourth batch's case (five sessions ended by the lead
  before a restart) the waiters get 0 notices where they got 8.
- [x] **P8** ***Bring `main` in*** (after a merge, or `main` moving with no branch merged) goes only to a branch with
  **commits of its own**, one seen ahead of the default branch. A branch with none, like T4-19's, gets nothing. While
  a lead's train merges (from its first merge seen to its last, or its tree check), branches outside the train get no
  notice per merge. Once the last one has merged, they get **one**, naming the train: *The train of n merged into
  `main`: bring `main` in …*, with what that does to a gate, as today.

### A deleted branch leaves the batch (T5-76)

- [x] **P9** A branch **whose ref is gone and that has no running session** (deleted at a cleanup, its session saved
  or ended) leaves the merge order. `batch` and `train` no longer list it, and what Canopy kept for it (its gate,
  *merges after*, `batchedAt`) is forgotten, as `#keepPlanBranch` forgets the plan branch. The train no longer
  counts it (T4-21's *0 of 2 ready* becomes nothing to wait on). A branch that waited on it loses that wait. When it
  was batched, the lead gets one line: *T5-xx's branch is gone with no session: it left the batch.* With nothing of the
  batch left to merge, a closed lead gives way under T5-59's rule. A branch whose ref is gone while its session still
  runs stays, as *working*, *its branch is gone*, as today.

### A start checks `origin` (T5-71)

- [x] **P10** A new-worktree row of `start_session` or `start_sessions` (`src/main/asks/start-session.ts`) whose
  branch name `origin` already has, as last fetched (`refs/remotes/origin/<branch>`; Canopy fetches nothing), names
  the clash in the row, before *Confirm*.
  - When that copy's commit is in `origin/<default>` (merged), the row offers T5-56's tick, unticked: *Also delete
    its copy on origin with git push --delete (merged, at `<sha>`)*.
  - Ticked: on *Confirm*, the leased `git push --delete` (T5-56's, so a copy pushed to since is kept) runs before the
    worktree is made, and the session starts on the plan's name. Should the delete fail, the row takes the next free
    name, and the outcome says why.
  - Unticked, or when the copy isn't merged (no tick offered): the row starts on the **next free name**,
    `<branch>-2` (then `-3` …), free locally and on `origin` as last fetched. The row shows that name before
    *Confirm*.
  - The `-n` branch still reads as its item (`branchItem` matches its prefix), so *Plans*, `batch` and a lead's join
    place it on the item.
- [x] **P11** CLAUDE.md's *Nothing leaves the user's machine* rule and ADR 0005's T5-56 amendment name the start
  ask's delete tick beside `remove_worktree`'s, on its own tick, only for a copy merged as last fetched.

### A car that merged `main` in (T5-80)

- [x] **P13** The merge watch (`#foreign` in `src/main/batch/service.ts`) counts a merge on `origin/<default>` as the
  train's next car when its second parent is the car's head as built, **or a later head of that branch whose tree is
  the train's tree for that car** (the train's first-parent commit for it, `git log --first-parent <train>`): the
  case of a car that merged `origin/<default>` in so GitHub would merge it, after the gate. Such a train merges with
  no *`main` moved … not by the train* notice, and the cars after it are matched as before; a merge whose tree
  differs is still foreign. A unit test, against real git, replays the hardening batch's order (three cars, the
  second merging `origin/<default>` in after the first merged, then all three merged): no *moved* notice, then
  *merged as tested*. Run once with the fix out, it must send the notice.

### The `batch` skill (T5-70)

- [x] **P12** `plugin/skills/batch/SKILL.md` gains the fourth batch's lessons, each in words that hold for any repo:
  - After the start ask's outcome, read `batch` and check that each started branch is `batched`. Adopt one that
    isn't, or restart it.
  - A scope added mid-batch is messaged to its worker in the same step as its row.
  - A prompt never asks for load. Heavy runs on one machine go one at a time, through a lock each prompt names.
  - The lead's plan branches share one worktree: `git switch -c` there once the earlier one merged, and leave the
    merged branch's deletion to the cleanup.
  - A rule changed mid-batch rides on the batch's own branch when every worker already has it by message.
  - The next batch's rows are added at the previous close, so a batch starts with no plan PR when it can.
  - **Before `adopt`**, the lead runs the start's plan step for that branch: its row and diff so far, its boundary,
    order and e2e, and its line in the manual-check row. It sends the ask with that boundary and `after` (P1), and
    tells each other worker whose boundary changes.
  - It reads who leads from `batch`'s `lead` (P5), and expects no *session ended* notices after its own end ask,
    whose outcome names the waiters (P7).

## Testing

### Automated tests
- [x] `pnpm check` passes
- [x] Unit, `src/main/api/batch-tools.test.ts` and `src/main/asks/adopt.test.ts`:
  - `adopt` makes an ask and changes nothing until *Confirm*.
  - Each refusal in P1 comes at the call.
  - Declined: the branch stays a train of one and its session is told nothing.
  - Confirmed: the branch is batched, its *merges after* is kept, and its session gets one message with the boundary
    and the four rules (P1–P3).
  - `batch` carries `lead` and `you` (P5).
- [x] Unit, `src/main/batch/service.test.ts`:
  - A new lead is told once, by each of the three ways in (P6).
  - The lead's end ask sends waiters no *ended* notice, while a user's stop still does (P7).
  - *Bring `main` in* skips a branch with no commits of its own, and a train of three sends one notice to a branch
    outside it (P8).
  - A batched branch deleted with only a saved session leaves `batch` and the train, the lead is told once, and a
    closed lead then gives way. A gone ref with a running session stays (P9).
- [x] Unit, `src/main/asks/start-session.test.ts`, against real git with a bare `origin` (`useTempRepo`):
  - A merged copy offers the tick.
  - Ticked, the copy is deleted and the plan's name is used.
  - A copy pushed to since the ask is kept, and the row falls back to `-2`.
  - Unticked, or with an unmerged copy, the row uses `-2`, or `-3` when `-2` is taken.
  - `branchItem` reads the `-n` name as its item (P10).
- [x] `src/main/api/protocol.test.ts`: the `initialize` instructions name `adopt` as an ask (P4).
- [x] e2e, `e2e/batch.spec.ts`: a lead's `adopt` (through `e2e/fake-agent/mcp-call.ts`) shows its ask in the
  window, with its boundary and place. *Confirm* batches the branch, and the worker's inbox gets the handover. This
  crosses from main to the window and back, so the test covers both sides (CLAUDE.md, sprint 5.18 retro).
- [x] e2e, `e2e/coordinated-start.spec.ts`: a `start_sessions` row on a branch name whose merged copy the bare
  `origin` holds shows the tick. Ticked, `git ls-remote origin` no longer lists the copy, and the session's branch is
  the plan's name.
- [x] Unit, `src/main/batch/service.test.ts`: a car that merged `origin/<default>` in, with the train's tree for it,
  merges with no *moved* notice; one whose tree differs still sends it (P13).
- [x] Each test of a fix (P6–P10, P13) is run once with the fix taken out, and must fail (CLAUDE.md, sprint 2.12 retro).

### Manual verification

These checks need the built app. In a batch, they go in the batch's manual-check row, walked once the whole batch
is on `main` (`docs/workflow.md` → *batch*, T5-49). Use a throwaway repo under `canopy-e1/` with a bare `origin`, and
a data folder of its own.

- [ ] **Adopt:** a lead's `train` `adopt` of a branch started outside its batch, with a boundary and `after`, shows
  the ask with both. *Decline* leaves it a train of one, and its *Messages* tab is empty. A second ask, confirmed,
  lists it `batched` in its place, and its *Messages* tab shows the boundary and the four rules.
- [ ] **Who leads:** the session whose `start_sessions` made it the lead shows *You are now this repo's lead* in its
  *Messages* tab. `batch`, called from a worker, names it as `lead`.
- [ ] **Quiet ends:** the lead ends two sessions that a third waits on. The third's *Messages* tab gets nothing, and
  the lead's outcome names it.
- [ ] **A deleted branch:** a cleanup removes a batched worktree at its base commit, with its branch. `train` no longer
  lists it.
- [ ] **A start on `origin`'s name:** a plan item whose branch `origin` still has, merged. With the tick, the worker's
  first push goes through. Without it, the session is on `…-2` and *Plans* shows it on its item.
- [x] **The skill**, before the merge (T5-49): a fresh read of the changed `batch` skill in a session started with
  `claude --plugin-dir <worktree>/plugin` (`docs/workflow.md` → *sprint-close*). It finds each lesson of P12, and
  `adopt`'s plan step before the ask.

## Parallel work

- **In Session 2's batch, the second of 2026-12-13** (the lead's boundary, approved by the maintainer at the batch's
  start):
  - **Owned for the batch:** `src/main/batch/` (`service.ts` and `service.test.ts` included),
    `src/main/api/batch-tools.ts`, `src/main/api/protocol.ts`, `src/main/asks/adopt.ts`,
    `plugin/skills/batch/SKILL.md`, `CLAUDE.md`, and ADRs 0005 and 0024.
  - **Shared with 5.25, which merges after 5.24** and gives the adopt ask and the origin tick their docked trim:
    `src/shared/asks.ts`, `src/main/asks/start-session.ts` and its test, `src/main/api/action-tools.ts` and its test,
    `src/main/asks/remove-worktree.ts`, `src/renderer/src/AskBar.tsx`, `e2e/batch.spec.ts`,
    `e2e/coordinated-start.spec.ts`, ADR 0021 and `docs/guide.md`. 5.24's changes there stay small and in blocks of
    their own, and add no layout to the asks. `e2e/fake-agent/mcp-call.ts`, which the boundary doesn't name, gets
    only an added block if the adopt e2e needs one.
  - **Files every branch adds to** (`src/shared/api.ts`, `src/preload/index.ts`, `src/main/index.ts`): 5.24's block
    at the end, commented *5.24*.
  - **T5-77 runs beside it** in `src/renderer/src/files-view.ts` only: no overlap.
  - **Its e2e:** `pnpm e2e e2e/batch.spec.ts` and `pnpm e2e e2e/coordinated-start.spec.ts`, no full `pnpm e2e`. Every
    heavy run goes through `lockf -k /tmp/canopy-batch-6.lock <command>`, one at a time, a check and what follows
    chained with `&&`.
  - **Ready** is `pnpm check`, the two specs, a push, and `gate` with `kind: check` on the pushed head. The roadmap
    rows, Changelog lines, follow-ups and manual check go to the lead in the end message.
  - **The skill's read** (P12) runs before *ready*, in a session started with `claude --plugin-dir <worktree>/plugin`;
    the built-app checks go in the batch's manual-check row (T4-26), after the merge.
  - **The shared type:** at the start (2026-12-13) no open branch but the lead's `plan-2026-12-13-3` was pushed, and it
    builds no `Ask`. 5.25 meets the `adopt` kind when it merges after.
- **Planned beside it, on 2026-12-13**, each on its own `plan-*` branch: 5.25 docked asks, 7.3 leads, 7.1 and 7.2
  fly, 8.1 and 8.2 projects. Planning edits no code, so the overlaps below are for when they run.
- **5.25 docked-asks** moves every ask under the asking session's Claude tab, and edits `src/renderer/src/AskBar.tsx`
  and the asks' text. **5.24 merges first**, since it lands before v0.5.0 (T4-16). 5.25 then docks the adopt ask and
  the start row's tick with the others.
  - 5.24 adds no layout to the asks. The adopt ask uses `AskBar.tsx`'s existing detail lines and folded long text,
    and the start row's tick uses its per-row choices, as `remove_worktrees`' origin tick does. Any renderer change
    stays in `AskBar.tsx`.
  - 5.24 already writes the adopt ask's text the way 5.25's rule asks: one line per row, no absolute paths.
  - If 5.25 is scheduled first after all, 5.24 declares `merge_after` 5.25 and fits its ask into the docked frame.
- **The shared type**: `AskKind` (`src/shared/asks.ts`) gains `adopt`. At the start, grep every open branch for code
  that builds an `Ask` or switches on its kind (CLAUDE.md, sprint 5.13 retro): 5.25's docked asks, and 7.1's asks
  answered from Fly cards, will meet the new kind.
- **7.3 leads** makes a lead per project, kept, and adds semi-auto, which drops some confirms. It follows 5.24.
  `batch`'s `lead` (P5) and the new-lead notice (P6) are what 7.3 extends, and its plan should say whether semi-auto
  confirms `adopt` (P1) or not.
- **7.1 and 7.2 fly** answer Canopy's asks from cards: the adopt ask is one more kind for them.
- **8.1 and 8.2 projects:** no overlap found in their seeds. They should check `src/main/batch/` at their own
  planning.
- **In a batch:** `touches` names files (`docs/workflow.md` → *batch*). Its e2e specs are `batch.spec.ts` and
  `coordinated-start.spec.ts`. It changes no path every session takes, so it runs no full `pnpm e2e`. It owns
  `src/main/batch/service.test.ts` for the batch, so a branch that also edits that file merges after it.

## Open questions

- ~~**A *Start* from *Plans*** (the window's own start, not an ask) makes a worktree on the same name, and meets the
  same clash. Give it P10's check too, or leave it to a task?~~ **Settled 2026-12-13 (maintainer, at the start): a
  task.** P10 changes only the asks; a follow-up row gives *Plans*' *Start* the check, sent to the lead.

## Log

- 2026-12-13 — planned; seed: T5-69, T5-70, T5-71, T5-72, T5-73, T5-76 (the fourth batch's retro and T4-21's walk).
  The maintainer's decisions and four choices are under *Seed*.
- 2026-12-13 — opened (planned 2026-12-13) in Session 2's batch, the second of 2026-12-13, on `origin/main` at
  `24b7d10`; seed: the planned file, plus T5-80 folded in as P13 by the lead's boundary. The open question settled:
  *Start* from *Plans* is left to a follow-up task (maintainer).
- 2026-12-13 — P13 first (`4fc176f`): its real-git test replayed the hardening batch's order and sent the false
  *`main` moved* notice before the fix, none after. P5 to P9 in the batch service (`f1f2ffb`); `adopt` as an ask, its
  boundary under a label folded as a first command is (`AskBar.tsx`'s one change: the fold takes its label), `batch`'s
  `lead`, and the end asks' outcome (`8fe1335`); the start's `origin` check (`3aec408`); both e2e specs (`e4e61ad`).
  Each test of a fix (P6 to P10, P13) failed with its fix taken out. Choices made on the way, within the Plan: an
  `after` places the branch right after the one it names (its join time between that branch's and the next one's;
  joining last would make `after` say nothing); a gone branch drops the *merges after* naming it, not a sprint's
  `depends_on`, which is in its file; and a gone branch tells the lead only when it was batched and unmerged, so a
  cleanup's merged branches leave quietly. `src/main/api/tools.ts` (one line: the asks reach the batch tools) and
  `src/main/asks/list.ts` (the ask's labelled text) were outside `touches`, and are added.
- 2026-12-13 — docs: CLAUDE.md's session-API and network rules, ADR 0005's T5-56 note, ADR 0021 and ADR 0024
  amended, the guide; the `batch` skill's lessons (P12). The skill read in a fresh `claude -p --plugin-dir
  <worktree>/plugin` session with only *Read* allowed: it found every lesson in its step, but missed the lead's own
  end ask, then written as *Ending sessions*; reworded to name the tools, a second read found it. `~/.claude.json`'s
  keys unchanged by both reads. The adopt ask and the start row's tick looked at in the hidden built app with the
  fake `claude`: each fits the bar, the boundary folds and unfolds, and the ask stays through a switch to another
  session and back. `pnpm check` and both specs pass.

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **Decisions recorded:**
- **Retro:**
- **Deferred:**
- **Deviations:**
  ```yaml
  - action:
    target:
    change:
    rationale:
  ```
- **Next hint:**
