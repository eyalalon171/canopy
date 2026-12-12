---
sprint: "5.22"
phase: 5
title: Lead's branch — the lead's plan branch rides in its train from any worktree, found worktrees get no session, a gate report can be withdrawn
status: in-progress
planned: 2026-12-12
opened: 2026-12-12
closed:
branch: sprint-5.22-lead-branch
base: origin/main
depends_on: []
touches:
  - src/main/batch/
  - src/main/api/batch-tools.ts
  - src/main/api/protocol.ts
  - src/main/worktree-sessions.ts
  - src/main/worktree-sessions.test.ts
  - src/main/repos.ts
  - src/main/repo-store.ts
  - src/main/repo-store.test.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/shared/batch.ts
  - src/preload/index.ts
  - src/renderer/src/NewWorktreeSessionField.tsx
  - src/renderer/src/SettingsView.tsx
  - src/renderer/src/App.tsx
  - e2e/batch.spec.ts
  - e2e/session-names.spec.ts
  - e2e/fake-agent/mcp-call.ts
  - docs/adr/0015-settings.md
  - docs/adr/0024-merge-trains.md
  - docs/guide.md
  - plugin/skills/batch/SKILL.md
  - docs/workflow.md
  - CLAUDE.md
issues: []
---

# Sprint 5.22 — Lead's branch

- **Phase:** 5 — Plans
- **Artifact:** a lead whose session stays in the repo's main folder, on the default branch, cuts its `plan-<date>`
  branch in a worktree of its own, and that branch rides last in its train, inside the *merged as tested* check; no
  session starts by itself in a worktree Canopy didn't make; a *running* gate report can be withdrawn. ADRs 0024 and
  0015 amended.
- **Goal:** the lead stays free in its own folder while every branch of its batch, its own included, merges as tested.
- **Seed:** [T5-51, T5-52](../../roadmap.md) (T5-43's check, 2026-12-12) and [T5-48](../../roadmap.md) (the batch
  retro of 2026-12-12). Decided by the maintainer at the batch's planning (2026-12-12): T5-51's option A (the train
  takes the lead's plan branch from any worktree) and T5-52's option A (a found worktree gets a row, never a session
  of its own).

## Plan

- [ ] **P1** The lead **names its plan branch** to Canopy with `train` `action: "own"` and `branch: "plan-<date>"`
  (the maintainer, 2026-12-12, at the start), and Canopy accepts it only from the repo's lead, only a `plan-*` branch
  git lists in one of the repo's worktrees, one at a time (a second replaces the first, and the log says so). It is
  kept in `batch.json` with the lead. CLAUDE.md's session-API rule (the `train` line) and the server's `initialize`
  instructions name the action in this sprint (CLAUDE.md, sprint 5.17 retro).
- [ ] **P2** That branch is in the lead's batch while no session is on it: `batch` and `train` (`action: read`) list
  it last; the lead's `gate` with `kind: check` and `branch` the named plan branch, on its pushed head, marks it
  ready (any other `branch` from the lead is still refused); the train is built with it last.
- [ ] **P3** After the merges, Canopy's tree check covers the plan branch: *merged as tested* when `origin/main`'s
  tree is the train's, with the lead's PR merged last.
- [ ] **P4** The lead on its plan branch in its own folder (5.18's case) still works, unchanged.
- [ ] **P5** A worktree **found** by Canopy (made by hand, by another tool, or by a lead's `git worktree add`) gets a
  row in the sidebar and **no session**, whether the repo adds found worktrees at once or the user clicks *Add*; the
  user starts one from the row. Worktrees Canopy makes (*Start*, `start_session(s)`) keep their sessions.
- [ ] **P6** The repo setting *Start a session in a new worktree* (sprint 5.14) **goes** (the maintainer, 2026-12-12,
  at the start): its field in Settings, its `CanopyApi` call and channel, and main's 10 s session-starting read
  (`worktree-sessions.ts`); `repos.json` files with `newWorktreeSession` still load, the key ignored and dropped on
  the next save; ADR 0015's 5.14 amendment is marked superseded and says why.
- [ ] **P7** A branch's **running gate report can be withdrawn**: `gate` with a fourth `result`, `withdrawn` (the
  maintainer, 2026-12-12, at the start), on the commit of a kept *running* report clears it (refused when none is kept
  there), for a branch's gate and for the lead's gate on its train's commit; and Canopy drops a branch's *running*
  report by itself when the branch's head moves past the commit it named. The card and `batch` read show no *gating*
  after either.
- [ ] **P8** The `batch` skill's step 2 cuts the lead's branch in a worktree of its own and names it to Canopy (P1);
  `docs/workflow.md`'s *batch* line on where the branch goes says the same, dated.

## Testing

### Automated tests
- [ ] `pnpm check` passes
- [ ] Unit (`src/main/batch/`): a named plan branch in another worktree joins the batch, rides last and counts in the
  tree check; a name from a session that isn't the lead, or of a branch no worktree has, is refused; a withdrawn and
  a superseded *running* report
- [ ] Unit: a found worktree, added at once or by *Add*, starts no session (where the test lives depends on what's
  left of `worktree-sessions.ts`); `repo-store.test.ts` loads a `repos.json` with `newWorktreeSession` and drops it on
  save
- [ ] e2e: `batch.spec.ts` runs a train whose lead sits on `main` with its plan branch in a worktree, through
  *merged as tested*; `session-names.spec.ts` finds a worktree and starts no session. Each run once with the fix taken
  out, and it must fail

### Manual verification
- [ ] In the batch's manual-check row: a batch of two whose lead stays on `main` and cuts its plan branch in a
  worktree; no session starts there; the train lists the plan branch last; *merged as tested*

## Parallel work

In the batch of 2026-12-12 (third), beside 5.21, 5.23, T5-45, T5-46, T4-14 with T5-4, and T4-15; Session 4's batch,
its scope and boundary approved by the maintainer at the batch's start.
- **Merges after 5.23** (declared with `merge_after`): both edit `plugin/skills/batch/SKILL.md`, `docs/workflow.md`
  and `CLAUDE.md`.
- **Owns** `src/main/batch/`, `src/main/worktree-sessions.ts`, `e2e/batch.spec.ts` and `e2e/session-names.spec.ts`.
  `e2e/fake-agent/` is 5.21's: a change there (`mcp-call.ts`) is asked of the lead first.
- `src/main/index.ts`, `src/shared/api.ts`, `src/preload/index.ts`: its own blocks (`docs/workflow.md` → *worktree*),
  plus P6's removal of 5.14's `setNewWorktreeSession` call, channel and preload entry, and of `WorktreeSessions`'
  wiring in `index.ts` (near the repo-read code 5.21's and T5-45's start-path changes may touch: whoever merges second
  keeps both). No open branch built a `Repo` with `newWorktreeSession` or used `setNewWorktreeSession` at the start
  (grepped 2026-12-12).
- `docs/guide.md`: only the lines on found worktrees and the lead's branch; T4-15 rewrites the guide around them and
  merges after.
- Close: `pnpm check`, then `pnpm e2e e2e/batch.spec.ts` and `pnpm e2e e2e/session-names.spec.ts`, a push, and
  `gate` with `kind: check` on the pushed head. No roadmap row or Changelog on this branch: the rows and the Changelog
  line go to the lead in the end message.

## Decisions at the start

Asked of the maintainer on 2026-12-12, each the recommended option:
- **P1:** a new `train` action, `own`, names the plan branch; `gate`'s existing `branch` argument then takes that
  branch from the lead. Chosen over the first report naming it (the branch wouldn't show in `batch` until then) and
  over git alone (a leftover `plan-*` worktree would block or mislead it).
- **P6:** the setting goes, as T5-52's option A leaves it no meaning.
- **P7:** a fourth `result`, `withdrawn`, over a separate `withdraw: true` (which would make `result` optional).

## Log

- 2026-12-12 — planned; seed: T5-51, T5-52, T5-48; T5-51 A and T5-52 A chosen by the maintainer at the batch's
  planning.
- 2026-12-12 — opened (planned 2026-12-12) in Session 4's batch; P1 `train` `own`, P6 the setting removed, P7
  `result: withdrawn` (the maintainer, at the start).

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **ADRs written:**
- **Retro:**
- **Deferred:**
- **Deviations:**
- **Next hint:**
