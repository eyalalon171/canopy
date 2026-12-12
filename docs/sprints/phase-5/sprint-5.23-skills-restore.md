---
sprint: "5.23"
phase: 5
title: Skills restore — what 5.16 weakened put back, a batch's workers commit and push on the start's Confirm, a batch's skill checks placed
status: in-progress
planned: 2026-12-12
opened: 2026-12-12
closed:
branch: sprint-5.23-skills-restore
base: main
depends_on: []
touches:
  - plugin/skills/task/SKILL.md
  - plugin/skills/sprint-start/SKILL.md
  - plugin/skills/sprint-close/SKILL.md
  - plugin/skills/sprint-plan/SKILL.md
  - plugin/skills/sprint-resume/SKILL.md
  - plugin/skills/batch/SKILL.md
  - plugin/reference/conventions.md
  - plugin/reference/sprint-template.md
  - docs/sprints/_template.md
  - docs/workflow.md
  - CLAUDE.md
issues: []
---

# Sprint 5.23 — Skills restore

- **Phase:** 5 — Plans
- **Artifact:** the plugin's skills carry each detail the audit of 2026-12-12 found weaker than the old
  `.claude/commands` (T5-44); a batch's worker commits and pushes on its own branch, and opens its draft PR, under the
  start's one *Confirm* (T5-47); `docs/workflow.md` says which checks a skills sprint in a batch runs before its merge
  and which go to the batch's manual-check row (T5-49).
- **Goal:** a worker in a batch asks the user only for a real choice, and every skill says what the old commands said.
- **Seed:** [T5-44](../../roadmap.md) (skills audit, 2026-12-12), [T5-47 and T5-49](../../roadmap.md) (the batch
  retro of 2026-12-12, `docs/batches/2026-12-12.md`).

## Plan

- [ ] **P1** T5-44, each item re-checked against the skills as 5.18 left them first, and either put back or marked
  already there in the Log:
  - `task` reaches the shared-files list and the built-app look for a UI change (or both move under *Every skill* in
    `docs/workflow.md`);
  - `task` and `sprint-close` give T5-27's order: the gate on the pushed draft PR, then the done row and the close,
    with the draft PR made before the gate;
  - `sprint-start`'s and `sprint-plan`'s test for an interview includes *touches or supersedes recorded decisions*;
  - `sprint-plan` reads `plan-*` branches for overlap;
  - the CI watch names the Monitor tool where it is there to use;
  - `claude --version` and the ADR index read first are back where they were;
  - the skill's *Decisions recorded* and the template's *ADRs written* use one name.
  Generic wording in `plugin/skills/`; this repo's own in `docs/workflow.md`, dated (CLAUDE.md → *Where things go*).
- [ ] **P2** T5-47: in a lead's batch, a worker commits, pushes its own branch and opens its draft PR with no ask,
  the start's *Confirm* covering them (batch-flow brief, decision 7); merging, deleting a branch and removing a
  worktree still wait for the user. CLAUDE.md's *Commits* and *Push* rules say so for a batch's workers; `task`,
  `sprint-start` and `sprint-close` say it in their worker steps, and `batch` in what it tells the workers.
- [ ] **P3** T5-49: one dated rule in `docs/workflow.md` under *batch*: a sprint in a batch that changes skills checks
  before its merge only what needs the sprint open and the branch's skills (e.g. `sprint-resume` on it, a read of the
  skills in a session started with the branch's `plugin/`); anything that needs the built app goes in the batch's
  manual-check row. CLAUDE.md's line on checking skills on the branch's copy points to it.
- [ ] **P4** Every skill this sprint changed is read in a session started with `claude --plugin-dir <worktree>/plugin`
  (the form shipped), and `/canopy:sprint-resume 5.23` runs on the branch (P3's rule, applied to itself).

## Testing

Skills and docs only: no code.

### Automated tests
- [ ] `pnpm check` passes (format and the plugin's own tests, if any read the skills)

### Manual verification
- [ ] P4 above, before the merge
- [ ] In the batch's manual-check row: in the next batch, a worker commits and pushes with no ask, and asks only for
  a real choice

## Parallel work

In the batch of 2026-12-12 (third), beside 5.21, 5.22, T5-45, T5-46, T4-14 with T5-4, and T4-15.
- **5.22 merges after this sprint**: it edits `plugin/skills/batch/SKILL.md`, `docs/workflow.md` (*batch*) and
  `CLAUDE.md` too.
- **Owns** `plugin/` and the workflow rules in `docs/workflow.md` and `CLAUDE.md` for this batch; T5-46 stays out of
  `plugin/skills/`. No code.
- **Boundary from the batch's start** (lead's start prompt, confirmed by the maintainer at the batch's start): owns
  `plugin/` and the workflow rules in `docs/workflow.md` and `CLAUDE.md`; no code; 5.22 merges after this sprint (5.22
  declares it with `merge_after`); the changed skills are checked in a session started with `claude --plugin-dir
  <this worktree>/plugin`; the close is `pnpm check`, a push and `gate` with `kind: check`; no roadmap row is
  committed here, the rows and Changelog line go to the lead in the end message.
- **The other work's tests this reshapes:** none; 5.22 rebases its `plugin/skills/batch/SKILL.md`, `docs/workflow.md`
  (*batch*) and `CLAUDE.md` edits onto this sprint's.

## Log

- 2026-12-12 — planned; seed: T5-44, T5-47, T5-49.
- 2026-12-12 — opened (planned 2026-12-12), in the third batch of 2026-12-12, from `origin/main` 4c5ab49; Claude
  Code 2.1.346.

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **ADRs written:**
- **Retro:**
- **Deferred:**
- **Deviations:**
- **Next hint:**
