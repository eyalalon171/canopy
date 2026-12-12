---
sprint: "5.22"
phase: 5
title: Lead's branch — the lead's plan branch rides in its train from any worktree, found worktrees get no session, a gate report can be withdrawn
status: done
planned: 2026-12-12
opened: 2026-12-12
closed: 2026-12-12
branch: sprint-5.22-lead-branch
base: origin/main
depends_on: []
touches:
  - src/main/batch/
  - src/main/api/batch-tools.ts
  - src/main/api/batch-tools.test.ts
  - src/main/api/protocol.ts
  - src/main/worktree-sessions.ts
  - src/main/worktree-sessions.test.ts
  - src/main/repos.ts
  - src/main/repos.test.ts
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
  - e2e/canopy.spec.ts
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

- [x] **P1** The lead **names its plan branch** to Canopy with `train` `action: "own"` and `branch: "plan-<date>"`
  (the maintainer, 2026-12-12, at the start), and Canopy accepts it only from the repo's lead, only a `plan-*` branch
  git lists in one of the repo's worktrees, one at a time (a second replaces the first, and the log says so). It is
  kept in `batch.json` with the lead. CLAUDE.md's session-API rule (the `train` line) and the server's `initialize`
  instructions name the action in this sprint (CLAUDE.md, sprint 5.17 retro).
- [x] **P2** That branch is in the lead's batch while no session is on it: `batch` and `train` (`action: read`) list
  it last; the lead's `gate` with `kind: check` and `branch` the named plan branch, on its pushed head, marks it
  ready (any other `branch` from the lead is still refused); the train is built with it last.
- [x] **P3** After the merges, Canopy's tree check covers the plan branch: *merged as tested* when `origin/main`'s
  tree is the train's, with the lead's PR merged last.
- [x] **P4** The lead on its plan branch in its own folder (5.18's case) still works, unchanged.
- [x] **P5** A worktree **found** by Canopy (made by hand, by another tool, or by a lead's `git worktree add`) gets a
  row in the sidebar and **no session**, whether the repo adds found worktrees at once or the user clicks *Add*; the
  user starts one from the row. Worktrees Canopy makes (*Start*, `start_session(s)`) keep their sessions.
- [x] **P6** The repo setting *Start a session in a new worktree* (sprint 5.14) **goes** (the maintainer, 2026-12-12,
  at the start): its field in Settings, its `CanopyApi` call and channel, and main's 10 s session-starting read
  (`worktree-sessions.ts`); `repos.json` files with `newWorktreeSession` still load, the key ignored and dropped on
  the next save; ADR 0015's 5.14 amendment is marked superseded and says why.
- [x] **P7** A branch's **running gate report can be withdrawn**: `gate` with a fourth `result`, `withdrawn` (the
  maintainer, 2026-12-12, at the start), on the commit of a kept *running* report clears it (refused when none is kept
  there), for a branch's gate and for the lead's gate on its train's commit; and Canopy drops a branch's *running*
  report by itself when the branch's head moves past the commit it named. The card and `batch` read show no *gating*
  after either.
- [x] **P8** The `batch` skill's step 2 cuts the lead's branch in a worktree of its own and names it to Canopy (P1);
  `docs/workflow.md`'s *batch* line on where the branch goes says the same, dated.

## Testing

### Automated tests
- [x] `pnpm check` passes
- [x] Unit (`src/main/batch/`): a named plan branch in another worktree joins the batch, rides last and counts in the
  tree check; a name from a session that isn't the lead, or of a branch no worktree has, is refused; a withdrawn and
  a superseded *running* report
- [x] Unit: `repo-store.test.ts` loads a `repos.json` with `newWorktreeSession` (any value) and drops it on save.
  Nothing is left of `worktree-sessions.ts` to unit-test, so a found worktree starting no session is tested in e2e
- [x] e2e: `batch.spec.ts` runs a train whose lead sits on `main` with its plan branch in a worktree, through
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
- `e2e/canopy.spec.ts`, no item's in this batch: its helper that unticked the removed setting, and its two calls, are
  taken out (the lead told at the close).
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
- 2026-12-12 — P1-P3, P7: `train` `own` keeps the lead's plan branch in `batch.json` (`planBranch`) and adds it to
  each check with no session on it; `gate` takes it from the lead with `branch`; `withdrawn` for a branch's and the
  train's running gate, and a running report dropped once the head moves. Unit and tool tests; each fix's test failed
  with the fix taken out.
- 2026-12-12 — P5, P6: `worktree-sessions.ts` deleted (its only job was the session), with the setting's field, call,
  channel and `repos.json` key (ignored on load). `e2e/session-names.spec.ts` rewritten: found worktrees get a row and
  no session, added at once or by *Add*; its first test needed a window read before the worktree is made to fail
  without the fix (5.14's code skipped a worktree the repo's first read saw). `e2e/canopy.spec.ts` lost its helper
  for the setting. `e2e/batch.spec.ts`: a lead on `main`, its plan branch in a found worktree with no session, through
  *merged as tested*, with a running train gate withdrawn; it failed with P2 taken out. No change to
  `e2e/fake-agent/`: it prints `train own`'s answer as JSON.
- 2026-12-12 — P8 and docs: the `batch` skill's step 2 cuts the plan branch in a worktree and names it, step 4
  reports its check with `branch`, step 5 says `withdrawn`; `docs/workflow.md`'s *batch* line, dated; ADR 0024
  amended, ADR 0015's 5.14 amendment superseded; CLAUDE.md's `train` rule and `protocol.ts` name `own`; the guide's
  found-worktree and train lines.

## Close

- **Outcome:** a lead can stay in the repo's own folder on the default branch: it names its `plan-<date>` branch,
  cut in a worktree of its own, with `train` `own`, and that branch rides last in the train with no session on it,
  inside the *merged as tested* check. A worktree Canopy finds gets a row and no session, *Add* included, and the
  *Start a session in a new worktree* setting is gone. A *running* gate report is withdrawn with `gate`
  `result: withdrawn`, or dropped by Canopy once the branch's head moves. All of P1 to P8.
- **Tests:** `pnpm check` passes (100 files, 1179 tests). `pnpm e2e e2e/batch.spec.ts` and
  `pnpm e2e e2e/session-names.spec.ts`: 6 of 6. The whole suite was run too, as P5 changes what every found worktree
  does: 51 of 51 in 4.6 min. With the fix taken out: the plan-branch and running-report unit tests and the new
  `batch.spec.ts` test failed (P2's check line removed), and the three found-worktree e2e tests failed (5.14's code
  restored).
- **Manual verification:** waits for the batch's manual-check row: a batch of two whose lead stays on `main` and
  cuts its plan branch in a worktree; no session starts there; the train lists the plan branch last; *merged as
  tested*.
- **ADRs written:** none new. ADR 0024 amended (`train` `own`, `gate` `withdrawn`); ADR 0015's 5.14 amendment
  superseded.
- **Retro:** a test of a fix that removes behaviour needs its fix-out run as much as one that adds it: the first
  found-worktree e2e test passed against 5.14's code, which skipped a worktree the window's read saw first, and only
  the run with the old code found it. Removing a setting also reaches tests no item of the batch owns
  (`e2e/canopy.spec.ts` unticked it); a grep for the setting's label across `e2e/` and `tools/` found them.
- **Deferred:** none.
- **Deviations:**
  ```
  - target: Testing, the unit test of a found worktree starting no session
    change: tested in e2e only (`session-names.spec.ts`); `worktree-sessions.ts` and its test are deleted
    rationale: nothing is left of the module to unit-test
  - target: touches
    change: adds src/main/repo-store.ts, src/main/repos.ts and their tests, src/main/api/batch-tools.test.ts,
      src/shared/api.ts, src/preload/index.ts, src/renderer/src/SettingsView.tsx, e2e/canopy.spec.ts
    rationale: what removing the setting reaches; canopy.spec.ts's helper unticked it
  ```
- **Next hint:** the batch's manual-check row runs 5.22's check with the real `claude`: a lead on `main` cutting its
  plan branch with the `batch` skill's step 2 as this branch has it.
