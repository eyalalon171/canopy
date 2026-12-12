---
sprint: "5.22"
phase: 5
title: Lead's branch — the lead's plan branch rides in its train from any worktree, found worktrees get no session, a gate report can be withdrawn
status: planned
planned: 2026-12-12
opened:
closed:
branch: sprint-5.22-lead-branch
base:
depends_on: []
touches:
  - src/main/batch/
  - src/main/api/batch-tools.ts
  - src/main/api/protocol.ts
  - src/main/worktree-sessions.ts
  - src/main/worktree-sessions.test.ts
  - src/main/index.ts
  - src/shared/batch.ts
  - src/renderer/src/NewWorktreeSessionField.tsx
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

- [ ] **P1** The lead **names its plan branch** to Canopy, and Canopy accepts it only from the repo's lead, only a
  `plan-*` branch git lists in one of the repo's worktrees, one at a time (a second replaces the first, and the log
  says so). The tool and its form are the worker's to propose at the start (see *Open questions*); CLAUDE.md's
  session-API rule and the server's `initialize` instructions name it in this sprint (CLAUDE.md, sprint 5.17 retro).
- [ ] **P2** That branch is in the lead's batch while no session is on it: `batch` and `train` (`action: read`) list
  it last; the lead's `gate` with `kind: check` on its pushed head marks it ready; the train is built with it last.
- [ ] **P3** After the merges, Canopy's tree check covers the plan branch: *merged as tested* when `origin/main`'s
  tree is the train's, with the lead's PR merged last.
- [ ] **P4** The lead on its plan branch in its own folder (5.18's case) still works, unchanged.
- [ ] **P5** A worktree **found** by Canopy (made by hand, by another tool, or by a lead's `git worktree add`) gets a
  row in the sidebar and **no session**, whether the repo adds found worktrees at once or the user clicks *Add*; the
  user starts one from the row. Worktrees Canopy makes (*Start*, `start_session(s)`) keep their sessions.
- [ ] **P6** The repo setting *Start a session in a new worktree* (sprint 5.14) goes, or keeps a meaning the
  maintainer picks at the start; `repos.json` files that have it still load; ADR 0015's 5.14 amendment says what
  changed.
- [ ] **P7** A branch's **running gate report can be withdrawn**: `gate` with a withdraw result (named at the start)
  on the same commit clears *gating*, and Canopy drops a *running* report by itself when the branch's head moves past
  the commit it named. The card and `batch` read show no *gating* after either.
- [ ] **P8** The `batch` skill's step 2 cuts the lead's branch in a worktree of its own and names it to Canopy (P1);
  `docs/workflow.md`'s *batch* line on where the branch goes says the same, dated.

## Testing

### Automated tests
- [ ] `pnpm check` passes
- [ ] Unit (`src/main/batch/`): a named plan branch in another worktree joins the batch, rides last and counts in the
  tree check; a name from a session that isn't the lead, or of a branch no worktree has, is refused; a withdrawn and
  a superseded *running* report
- [ ] Unit (`worktree-sessions.test.ts`): a found worktree, added at once or by *Add*, starts no session
- [ ] e2e: `batch.spec.ts` runs a train whose lead sits on `main` with its plan branch in a worktree, through
  *merged as tested*; `session-names.spec.ts` finds a worktree and starts no session. Each run once with the fix taken
  out, and it must fail

### Manual verification
- [ ] In the batch's manual-check row: a batch of two whose lead stays on `main` and cuts its plan branch in a
  worktree; no session starts there; the train lists the plan branch last; *merged as tested*

## Parallel work

In the batch of 2026-12-12 (third), beside 5.21, 5.23, T5-45, T5-46, T4-14 with T5-4, and T4-15.
- **Merges after 5.23**: both edit `plugin/skills/batch/SKILL.md`, `docs/workflow.md` and `CLAUDE.md`.
- **Owns** `src/main/batch/`, `src/main/worktree-sessions.ts`, `e2e/batch.spec.ts` and `e2e/session-names.spec.ts`.
  `e2e/fake-agent/` is 5.21's: a change there (`mcp-call.ts`) is asked of the lead first.
- `src/main/index.ts`, `src/shared/api.ts`, `src/preload/index.ts`: its own blocks (`docs/workflow.md` → *worktree*).
- `docs/guide.md`: only the lines on found worktrees and the lead's branch; T4-15 rewrites the guide around them and
  merges after.

## Open questions

- **How the lead names its plan branch (P1).** A `branch` argument on `gate` and `merge_after` accepted from the lead
  for a `plan-*` branch only; a new `train` action (`own`); or found by git alone (the one `plan-*` branch in the
  repo's worktrees, refused when there are several). The first keeps the tool list as it is.
- **P6:** remove the setting, or keep it for *Add* only.
- **P7's form:** a fourth `result`, or a separate `withdraw: true`.

## Log

- 2026-12-12 — planned; seed: T5-51, T5-52, T5-48; T5-51 A and T5-52 A chosen by the maintainer at the batch's
  planning.

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **ADRs written:**
- **Retro:**
- **Deferred:**
- **Deviations:**
- **Next hint:**
