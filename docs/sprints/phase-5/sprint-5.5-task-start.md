---
sprint: "5.5"
phase: 5
title: Start a task through the workflow
status: planned
planned: 2026-12-08
opened:
closed:
branch: sprint-5.5-task-start
base:
depends_on: []
touches:
  - src/main/plans/start.ts
  - src/main/plans/start-ipc.ts
  - src/main/worktrees.ts
  - .claude/commands/task.md
  - .claude/commands/worktree.md
  - plugin/skills/task/
  - plugin/skills/worktree/
  - e2e/plans.spec.ts
  - e2e/fake-agent/
  - docs/plan-format.md
  - docs/adr/0009-creating-worktrees.md
  - docs/research/briefs/plans-design-brief.md
issues: []
---

# Sprint 5.5 — Start a task through the workflow

- **Phase:** 5 — Plans
- **Artifact:** *Start* on a task types `/task start <id>`, a new workflow step that reads the whole row, marks it 🟡,
  checks the other open work and offers a sprint when the task is bigger; *Start* names a new worktree's folder as
  `/worktree` does
- **Goal:** a task started from the *Plans* view begins the way a task started by hand does: with its whole row read,
  its row marked, and the other open work checked.
- **Seed:** [T5-6](../../roadmap.md#5--plans), found in T5-3 (5.2's manual checks, 2026-12-08)

Today *Start* on a task types `Work on <id>: <its text>`, cut at 200 characters (`startPrompt` in
`src/main/plans/start.ts`). Claude gets part of the task and none of its *Next step*. Nothing marks the row 🟡,
which `/task close` requires. Nobody weighs whether the task is a sprint. Nothing checks the other open branches,
worktrees and sessions, as `/worktree` does. And the worktree it makes is named apart from `/worktree`'s:
`../<repo>-task-t1-11-make-pnpm-e1-watch-the`, where `/worktree` makes `../<repo>-t1-11`.

The split stays as 5.2 built it: **Canopy does the mechanical part** (worktree, branch, session, setup script: fast
and tested), **Claude does the judging** in the session that opens, which is already in the right folder.

## Plan

- [ ] **P1 Trial at the opening** (`CLAUDE.md`: a trial while planning when a choice rests on an external tool). In
  a throwaway repo with a plan in the format, a sibling worktree on a task branch and a Claude Code session running
  in it: a draft `/task start <id>` run with the real `claude` (Haiku) on a one-step row and on a multi-step row.
  Record in the Log: whether it read the whole row from `main` (and from the task's branch, if it has one), marked it
  🟡, named the sibling worktree, its branch and the running session, and offered `/sprint-start` for the
  multi-step row only. Settles the open question on how it finds Claude Code sessions
- [ ] **P2 `/task start <id>` in this repo's `/task`** (`.claude/commands/task.md`), a new section beside `update`
  and `close`:
  - reads the task's whole row (task, source, next step, due) from `main` and from its own branch if one exists
    (`git show <branch>:docs/roadmap.md`);
  - marks it 🟡 with a concrete next step, on the task's branch (that row only, as *Working a task in its worktree*
    says);
  - runs `/worktree`'s overlap check (its steps 3 and 7) against every open sprint and task branch, every worktree
    and every Claude Code session in the repo; says which shared files the task owns and its place in the merge
    order, and keeps that for the PR description `/task close` writes;
  - weighs the size: one or two steps, it proposes the work and waits for a go-ahead (`CLAUDE.md`: *Propose, then
    act*); more, it offers `/sprint-start` seeded with the row, and renaming the branch to
    `sprint-<phase>.<n>-<slug>` only after asking;
  - commits nothing (`/task close` does).
- [ ] **P3 The same step in the plugin** (`plugin/skills/task/SKILL.md`), generic as 5.3 made the rest: no rule of
  this repo's, the plan file from the repo's settings. Both copies of `/worktree` (*Working a task in its worktree*,
  and its launch line for a task) point at `/task start <id>` instead of `/task update <id> 🟡`
- [ ] **P4 The typed prompt** (`startPrompt`), never cut and never sent:
  - a sprint: unchanged (`/sprint-start <id>`, with `canopy:` when the plugin is on);
  - a task, with the repo's *Workflow plugin* on: `/canopy:task start <id>`;
  - a task, plugin off, and the repo has its own `task` command or skill: `/task start <id>` (open question below);
  - otherwise: `Work on <id> (its row in <plan file>)`, which any Claude can follow.
  `TASK_PROMPT_LENGTH` and the cut go
- [ ] **P5 Folder names as `/worktree` makes them**: a new worktree from *Start* goes in `<repo>-t<phase>-<n>` for a
  task and `<repo>-<phase>.<n>` for a sprint; its branch keeps the format's name. The *New session* dialog keeps
  `<repo>-<name>` from the name typed. When the folder exists, *Start* says so, as `checkName` does. ADR 0009 amended
  (where: a folder from the item's id when started from a plan)
- [ ] **P6 Slugs that end on a word that means something**: `slugFrom` drops trailing filler words (`a`, `an`,
  `the`, `of`, `to`, `and`, `for`, `in`, `on`, `with`), so T1-11 gets `task-t1-11-make-pnpm-e1-watch`, not `…-the`.
  `docs/plan-format.md`'s branch-name table says so
- [ ] **P7 The plans brief's decision 9 gets a dated note**: a task's typed prompt is `/task start <id>` where the
  repo has the workflow, the uncut fallback elsewhere; a task's worktree folder is named from its id
- [ ] **P8 e2e** (`e2e/plans.spec.ts`, fake `claude`): *Start* on a task types `/task start <id>` in a repo whose
  own `task` command exists, `/canopy:task start <id>` with the plugin on, and the fallback in a repo with neither;
  the new worktree's folder is `<repo>-t<phase>-<n>`; a sprint's is `<repo>-<phase>.<n>`. Brings in T5-5's busy
  *Start* (merged first) and keeps its test

## Testing

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR
- [ ] `start.test.ts`: each prompt case of P4, a 300-character task typed whole, the filler words of P6 dropped and a
  slug of only filler words still non-empty
- [ ] `worktrees.test.ts`: a folder named from an item's id, and an existing folder refused with its name
- [ ] e2e as P8
- [ ] **Brief criterion (step 2):** from an item to a session with its prompt typed, in a new worktree, in two
  clicks and under 10 s: 5.2's timed e2e step still passes with the new prompt and folder
- [ ] The plugin's `task` skill parses and is listed (5.3's `workflow-plugin.test.ts` and `plugin-loads` in
  `pnpm e1 checks`)

### Manual verification
- [ ] In this repo's *Plans* view, *Start* on a one-step task: a worktree at `../canopy-t<phase>-<n>`,
  `/task start <id>` typed; Enter: Claude reads the whole row, marks it 🟡, lists the other open worktrees, branches
  and Claude Code sessions, and proposes the work
- [ ] The same on a multi-step task: Claude offers `/sprint-start` seeded with the row, and asks before renaming the
  branch
- [ ] In a throwaway repo with the plugin on: `/canopy:task start <id>` typed, and the same behaviour
- [ ] *Start* on a planned sprint: a worktree at `../canopy-<phase>.<n>` with `/sprint-start <id>` typed

## Parallel work

Runs beside **T5-5** (a busy *Start*), which **merges first**. T5-5 owns the *Plans* row's button and its busy state
(`PlansView.tsx`, `plans-view.ts`, `styles.css`); this sprint stays out of them. This sprint owns `start.ts`,
`start-ipc.ts`, `worktrees.ts`, the `task` and `worktree` commands and skills. Both add to `e2e/plans.spec.ts`: this
sprint merges second, brings `main` in and keeps T5-5's test. 2.12 (artifacts, planned) touches none of these.

## Open questions

- **How `/task start` finds Claude Code sessions in the repo.** The registry `~/.claude/sessions/<pid>.json` has each
  session's `cwd`, but it isn't a documented format, and ADR 0003 names only its `status` and `sessionId` for
  Canopy. The step is Claude reading it in its own session, not Canopy, yet the plugin is Canopy's.
  *Recommendation:* settle it in P1's trial: what Claude Code offers a session for listing its peers, then the
  registry's `cwd` as a hint, with a note in ADR 0003 if the plugin's step reads it.
- **Which repos get the bare `/task start <id>` with the plugin off.** Canopy can see that a repo has a `task`
  command (`.claude/commands/task.md` or `.claude/skills/task/`), not that it has a `start` step; another repo's
  `/task` would read `start T1-11` as free text. *Recommendation:* type it whenever the repo has a `task` command or
  skill, since nothing runs until Enter; the fallback only for repos with neither. Main's check of the file's
  existence is its own named check (ADR 0013's rule), and reads nothing else.

## Log

- 2026-12-08 — planned; seed: T5-6 (docs/roadmap.md), from T5-3's manual check of *Start* on T1-11. Runs beside
  T5-5, which merges first; 5.4 stays the session API.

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
