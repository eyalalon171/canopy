---
sprint: "5.9"
phase: 5
title: Start a plan for a repo
status: planned
planned: 2026-12-09
opened:
closed:
branch: sprint-5.9-plan-init
base:
depends_on: []
touches:
  - plugin/skills/plan-init/
  - plugin/README.md
  - src/main/plans/
  - src/shared/api.ts
  - src/preload/index.ts
  - src/main/index.ts
  - src/renderer/src/PlansView.tsx
  - src/renderer/src/plans-view.ts
  - src/renderer/src/styles.css
  - e2e/plans.spec.ts
  - e2e/fake-agent/
  - tools/e1-harness/src/checks.ts
  - README.md
issues: []
---

# Sprint 5.9 — Start a plan for a repo

- **Phase:** 5 — Plans
- **Artifact:** a `/canopy:plan-init` skill in the workflow plugin that drafts a roadmap in Canopy's plan format
  from what a repo already has, and a "No plan yet" state in *Plans* that starts a session with it typed
- **Goal:** a repo with no plan gets a readable first plan in one session, without the user writing the format by
  hand.
- **Seed:** the maintainer's comments, 2026-12-09: "Maybe we need a canopy skill that creates a roadmap file from a
  current repo?"; skill plus empty state (maintainer, 2026-12-09)

## Plan

- [ ] **P1 Trial at the opening, with the skill as shipped** (`CLAUDE.md`: the exact form; a skill change checked in
  a throwaway repo that carries the branch's copy): a draft `plan-init` skill with the real `claude` (Haiku) in two
  throwaway repos, one small app with a README and TODOs and one with almost nothing. Recorded in the Log: what it
  read, the questions it asked, whether the file it wrote reads in *Plans* with no "couldn't read" rows, and that it
  committed nothing
- [ ] **P2 The skill** (`plugin/skills/plan-init/SKILL.md`), generic as the plugin's others:
  - refuses when the repo already has a plan at the *Plan source* path, and points at `/canopy:task` and
    `/canopy:sprint-plan`;
  - reads what the repo has: README, docs, package files, open TODO and FIXME notes, recent history, and open issues
    through `gh` or `glab` when they're logged in;
  - proposes phases and a first set of tasks and asks at most one round of questions (`AskUserQuestion`);
  - writes `docs/roadmap.md` in the format (`docs/plan-format.md`): Phase overview, Execution queue, each phase's
    Sprints and Tasks tables, Deferred, Changelog; no sprint files unless the user asks;
  - asks before writing, commits nothing, and ends by saying how to turn on *Plan source* for the repo
- [ ] **P3 "No plan yet" in *Plans*:** a repo Canopy knows that has no plan source and no plan at the default path
  shows *Start a plan*. It opens a session in the repo's own folder with `/canopy:plan-init` typed, not sent. With the
  repo's *Workflow plugin* off, it says the skill needs it and offers to turn it on first (open question)
- [ ] **P4 After the skill writes:** the existing suggestion to turn on *Plan source* (5.1) shows for the new file;
  turning it on shows the plan
- [ ] **P5 `pnpm e1 checks`' `plugin-loads`** counts the new skill (`CLAUDE.md`: a sprint that depends on a trial adds
  its check)
- [ ] **P6 The plugin's README and the README** list `/canopy:plan-init`

## Testing

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR
- [ ] The plugin's skill parses and is listed (`workflow-plugin.test.ts`); `pnpm e1 checks --only plugin-loads`
  passes with it
- [ ] `plans-view.test.ts`: which repos show *Start a plan* (no source, no file at the default path) and which don't
- [ ] e2e (`plans.spec.ts`, fake `claude`): a repo with no plan shows *Start a plan*; a click starts a session in the
  repo's folder with `/canopy:plan-init` typed, not sent

### Manual verification
- [ ] In a throwaway repo with the plugin on: *Start a plan*, Enter, answer the questions: a `docs/roadmap.md` that
  *Plans* reads with no "couldn't read" rows once *Plan source* is on, and nothing committed
- [ ] In a repo with a plan: `/canopy:plan-init` refuses and points at `/canopy:task`

## Parallel work

Overlaps **5.8 issues** in `PlansView.tsx`, `plans-view.ts`, `src/shared/api.ts` and `e2e/plans.spec.ts`; 5.8 is
queued first. If they run at once, 5.8 merges first and each adds its `CanopyApi` calls in a block of its own.

## Open questions

- **With the plugin off:** *Start a plan* offers to turn on *Workflow plugin* for the repo first (one click, then the
  session), or types a plain request ("Draft a roadmap in Canopy's plan format …") instead. *Recommendation:* offer to
  turn it on, since the skill is the point and the plugin writes nothing to the repo.
- **Where the session runs:** the repo's own folder (recommended: the skill writes one file and commits nothing), or
  a new worktree on a `plan-init` branch.

## Log

- 2026-12-09 — planned; seed: the maintainer's comments of 2026-12-09 (skill plus the "No plan yet" state,
  maintainer).

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **ADRs written:**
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
