---
sprint: "5.28"
phase: 5
title: Skills in any repo — the workflow rules any repo needs moved into the skills, proven in a second repo
status: in-progress
planned: 2026-12-18
opened: 2026-12-18
closed:
branch: sprint-5.28-skills-any-repo
base: main
depends_on: ["5.27"]
touches:
  - plugin/reference/conventions.md
  - plugin/skills/batch/SKILL.md
  - plugin/skills/task/SKILL.md
  - plugin/skills/sprint-start/SKILL.md
  - plugin/skills/sprint-close/SKILL.md
  - plugin/skills/worktree/SKILL.md
  - plugin/skills/plan-batch/SKILL.md
  - src/main/workflow-plugin.test.ts
  - docs/workflow.md
  - CLAUDE.md
issues: [164]
---

# Sprint 5.28 — Skills in any repo — the workflow rules any repo needs moved into the skills, proven in a second repo

- **Phase:** 5 — Plans
- **Artifact:**
  - Every workflow rule in `docs/workflow.md` and every workflow lesson in `CLAUDE.md` marked generic, this repo's,
    or stale, with the generic ones in the skills or `conventions.md`, worded without this repo's names, tools or
    dates, and both files shorter.
  - A unit test that fails when `plugin/` names this repo's tools or paths outside a marked example.
  - A throwaway Python repo where the skills alone start and close a task, and run a batch of two to merge.
- **Goal:** a repo with *Workflow plugin* on and no workflow rules of its own gets the lessons this repo learned,
  and its sessions find its own check and host.
- **Seed:** the [follow-ups brief](../../research/briefs/followups-design-brief.md) (2026-12-18), decisions 12 and
  13 and the *Trial* criterion; [#164](https://github.com/eyalalon171/canopy/issues/164).

## Plan

- [ ] **P1 The review, rule by rule**: a table in this file's Log of every rule under `docs/workflow.md`'s headings
  and every workflow lesson in `CLAUDE.md` (*Where things go*, *Workflow*, *Branches, worktrees and commits*,
  *Toolchain*'s gate and test rules, *Working together*), each marked **generic**, **this repo's** or **stale**, with
  where it goes. `CLAUDE.md`'s product rules are not in it (brief, decision 12).
- [ ] **P2 The generic ones move**: each into the skill whose step it changes, or `conventions.md` when it holds for
  every skill, in the user's words without this repo's names, tools or dates; where it needs a value the repo knows
  (the check, the gate, the files every branch adds to), the skill says how to find it in the repo's rules and what
  to propose when none says (`conventions.md`'s table of rules). #164's eight examples are all placed.
- [ ] **P3 Both files shorter**: `docs/workflow.md` keeps only this repo's rules (its tools, paths and lock), and
  `CLAUDE.md`'s moved lessons each become a pointer or go; the line counts before and after are in the Log (188 and
  438 at planning).
- [ ] **P4 A guard on the skills' words**: a unit test in `workflow-plugin.test.ts` reads every file under `plugin/`
  and fails on `pnpm`, `ci:report`, `e2e/`, `canopy-e1` or this repo's own paths outside a line marked as an example
  (`for example`, `e.g.`, or a list of several tools' commands), naming the file and line. Run once with a planted
  `pnpm ci:report` line, failing.
- [ ] **P5 The trial repo**: a throwaway Python repo under `canopy-e1/`, outside this repo, with pytest, a short
  `CLAUDE.md` of its own, a plan of three small tasks in Canopy's format, no `docs/workflow.md`, and a private
  throwaway GitHub origin (brief, decision 13). Its setup steps go in the Log without local paths; its transcripts
  stay out of this repo.
- [ ] **P6 The task trial, before the merge**: in a session started with `claude --plugin-dir <worktree>/plugin` in
  the trial repo, `/canopy:task start` and `/canopy:task close` on one task run its check as `pytest` and open its PR
  on GitHub, found from the repo itself, and the transcript shows no `pnpm`, `ci:report` or `e2e/` (read with
  `pnpm transcript`; the brief's *Trial* criterion, first half).
- [ ] **P7 T5-135, folded in** (the lead's boundary, 2026-12-18): `batch`'s step 5 names the gate to use when the
  repo's rules name none, worded for any repo, and `sprint-start`'s batch step says when the draft PR opens, as
  `sprint-close` does; both read again in a fresh read of the changed skills.

## Testing

### Automated tests

- [ ] The batch's train gate passes with this branch in it; the worker runs the typecheck, lint, a format check and
  `vitest related` on every changed file.
- [ ] `workflow-plugin.test.ts`: the guard on the skills' words (P4), run once with a planted line, failing.

### Manual verification

- [ ] P6's task trial, before the merge, with its transcript read.
- [ ] In the batch's walk, after the merge, in a build of `main`: the trial repo listed in Canopy with *Workflow
  plugin* on, `/canopy:batch` on two of its tasks runs to merge with one gate, its steps finding `pytest` and GitHub
  themselves, and no `pnpm`, `ci:report` or `e2e/` in any session's transcript (the brief's *Trial* criterion, second
  half). It needs the built app, so it waits for the walk (`docs/workflow.md` → *batch*).

## Parallel work

In Session 1's batch of 2026-12-18 (semi-auto), approved by the user at its start; this branch is 11th, the last of
the workers, before the lead's `plan-2026-12-18`.

- **Boundary** (the lead's start prompt): the Plan, P1 to P7, and `touches`, with T5-135 folded in (P7). Shortening
  `docs/workflow.md` and `CLAUDE.md`'s workflow lessons as P3 plans is in scope; `CLAUDE.md`'s product rules stay.
  P5's trial repo is a throwaway Python repo under the e1 harness's `canopy-e1/`, named with a first letter no other
  walk repo uses, with a private throwaway GitHub origin made with the user's `gh`; its transcripts stay out of this
  repo. No roadmap rows on this branch: the 5.28 and T5-135 rows, a Changelog line, the manual check and the
  follow-ups go to the lead in the end message.
- **5.27 record** comes first, a chain (`merge_after` 5.27, declared): both edit `conventions.md`, the `task`,
  `sprint-close`, `batch` and `plan-batch` skills and `CLAUDE.md` → *Where things go*. This branch merges 5.27's pushed
  head in before its *ready*, keeping both, and moves 5.27's new rules where P2 says if any read as this repo's. 5.27
  says each push.
- **T5-140** (with T5-138, the `worktree` skill's local files) edits `plugin/skills/worktree/SKILL.md` first
  (`merge_after` T5-140, declared): this branch merges its pushed head in and keeps its wording. T5-140 says when.
- **Stays out of** `src/` but `src/main/workflow-plugin.test.ts`, `e2e/`, `tools/` and the roadmap.
- **Tests that drive what this reshapes:** `e2e/workflow-plugin.spec.ts` (the plugin passed to a session), run at
  the close; `src/main/workflow-plugin.test.ts`, which this branch owns in the batch.
- **Close:** every heavy run through `lockf -k /tmp/canopy-batch-8.lock <command>`, one at a time: `pnpm typecheck`,
  `pnpm lint`, `pnpm exec prettier --check` and `pnpm exec vitest related --run` on every changed file, then
  `pnpm e2e e2e/workflow-plugin.spec.ts`; never `pnpm check`, `ci:report` or `ci:local`. Then a push, the draft PR and
  `gate` with `kind: check` on the pushed head.

## Open questions

- Whether the trial's batch runs semi-auto or full-auto: settled when the walk is written, by what the batch's
  other checks need.

## Log

- 2026-12-18 — planned; seed: the [follow-ups brief](../../research/briefs/followups-design-brief.md), decisions 12
  and 13.
- 2026-12-18 — opened (planned 2026-12-18), in Session 1's batch; T5-135 folded in as P7 by the lead's boundary;
  `merge_after` 5.27 and T5-140 declared.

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
