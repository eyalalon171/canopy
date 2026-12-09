---
sprint: "5.5"
phase: 5
title: Start a task through the workflow
status: closed
planned: 2026-12-08
opened: 2026-12-08
closed: 2026-12-09
branch: sprint-5.5-task-start
base: main
depends_on: []
touches:
  - src/main/plans/start.ts
  - src/main/plans/start-ipc.ts
  - src/main/worktrees.ts
  - src/shared/api.ts
  - src/renderer/src/PlanStartMenu.tsx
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

- [x] **P1 Trial at the opening** (`CLAUDE.md`: a trial while planning when a choice rests on an external tool). In
  a throwaway repo with a plan in the format, a sibling worktree on a task branch and a Claude Code session running
  in it: a draft `/task start <id>` run with the real `claude` (Haiku) on a one-step row and on a multi-step row.
  Record in the Log: whether it read the whole row from `main` (and from the task's branch, if it has one), marked it
  🟡, named the sibling worktree, its branch and the running session, and offered `/sprint-start` for the
  multi-step row only. Run in the forms that ship (`CLAUDE.md`: a trial uses the exact form): the repo's own
  `.claude/commands/task.md`, and the plugin's skill as `/canopy:task start <id>` with `--plugin-dir`. The repo sits in
  one stable folder under the e1 harness's `canopy-e1/`, so its trust prompt is answered once, and `~/.claude.json`'s
  keys are listed before and after. Settles the open question on how it finds Claude Code sessions; if the step
  comes to rest on a signal (the registry's `cwd`), `pnpm e1 checks` gains a check of it in this sprint
- [x] **P2 `/task start <id>` in this repo's `/task`** (`.claude/commands/task.md`), a new section beside `update`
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
- [x] **P3 The same step in the plugin** (`plugin/skills/task/SKILL.md`), generic as 5.3 made the rest: no rule of
  this repo's, the plan file from the repo's settings. Both copies of `/worktree` (*Working a task in its worktree*,
  and its launch line for a task) point at `/task start <id>` instead of `/task update <id> 🟡`
- [x] **P4 The typed prompt** (`startPrompt`), never cut and never sent:
  - a sprint: unchanged (`/sprint-start <id>`, with `canopy:` when the plugin is on);
  - a task, with the repo's *Workflow plugin* on: `/canopy:task start <id>`;
  - a task, plugin off, and the repo has its own `task` command or skill: `/task start <id>` (maintainer,
    2026-12-08, at the opening: main checks only that `.claude/commands/task.md` or `.claude/skills/task/` exists,
    as its own named check);
  - otherwise: `Work on <id> (its row in <plan file>)`, which any Claude can follow.
  `TASK_PROMPT_LENGTH` and the cut go
- [x] **P5 Folder names as `/worktree` makes them**: a new worktree from *Start* goes in `<repo>-t<phase>-<n>` for a
  task and `<repo>-<phase>.<n>` for a sprint, whether its branch is new or checked out; its branch keeps the format's
  name. A name typed over the branch's in the right-click menu names both, as today (`<repo>-<typed>`; maintainer,
  2026-12-08, at the opening). Main sends the folder's name with the places (`PlanPlacesResult`), and the menu shows
  it instead of working it out. The *New session* dialog keeps `<repo>-<name>` from the name typed. When the folder
  exists, *Start* says so, as `checkName` does. ADR 0009 amended (where: a folder from the item's id when started
  from a plan)
- [x] **P6 Slugs that end on a word that means something**: `slugFrom` drops trailing filler words (`a`, `an`,
  `the`, `of`, `to`, `and`, `for`, `in`, `on`, `with`), so T1-11 gets `task-t1-11-make-pnpm-e1-watch`, not `…-the`.
  `docs/plan-format.md`'s branch-name table says so
- [x] **P7 The plans brief's decision 9 gets a dated note**: a task's typed prompt is `/task start <id>` where the
  repo has the workflow, the uncut fallback elsewhere; a task's worktree folder is named from its id
- [x] **P8 e2e** (`e2e/plans.spec.ts`, fake `claude`): *Start* on a task types `/task start <id>` in a repo whose
  own `task` command exists, `/canopy:task start <id>` with the plugin on, and the fallback in a repo with neither;
  the new worktree's folder is `<repo>-t<phase>-<n>`; a sprint's is `<repo>-<phase>.<n>`. Brings in T5-5's busy
  *Start* (merged first) and keeps its test

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR
- [x] `start.test.ts`: each prompt case of P4, a 300-character task typed whole, the filler words of P6 dropped and a
  slug of only filler words still non-empty
- [x] `worktrees.test.ts`: a folder named from an item's id, and an existing folder refused with its name
- [x] `start-ipc.test.ts`: the places carry the id's folder; a typed name makes `<repo>-<typed>`; an existing branch
  checked out into the id's folder
- [x] e2e as P8
- [x] **Brief criterion (step 2):** from an item to a session with its prompt typed, in a new worktree, in two
  clicks and under 10 s: 5.2's timed e2e step still passes with the new prompt and folder
- [x] The plugin's `task` skill parses and is listed (5.3's `workflow-plugin.test.ts` and `plugin-loads` in
  `pnpm e1 checks`)

### Manual verification
- [x] In this repo's *Plans* view, *Start* on a one-step task: a worktree at `../canopy-t<phase>-<n>`,
  `/task start <id>` typed; Enter: Claude reads the whole row, marks it 🟡, lists the other open worktrees, branches
  and Claude Code sessions, and proposes the work
- [x] The same on a multi-step task: Claude offers `/sprint-start` seeded with the row, and asks before renaming the
  branch
- [x] In a throwaway repo with the plugin on: `/canopy:task start <id>` typed, and the same behaviour
- [x] *Start* on a planned sprint: a worktree at `../canopy-<phase>.<n>` with `/sprint-start <id>` typed

## Parallel work

Runs beside **T5-5** (a busy *Start*), which **merges first**. T5-5 owns the *Plans* row's button and its busy state
(`PlansView.tsx`, `plans-view.ts`, `styles.css`); this sprint stays out of them. This sprint owns `start.ts`,
`start-ipc.ts`, `worktrees.ts`, the `task` and `worktree` commands and skills. **Shared, T5-5 first** (maintainer, 2026-12-08, at the opening):
`PlanStartMenu.tsx`, where T5-5 may put the menu's busy state and this sprint changes only the name field's folder
line (P5); and `e2e/plans.spec.ts`, where both add tests. This sprint merges second, brings `main` in, keeps T5-5's
busy-state test and rewrites any of its steps that read the old folder name. A `CanopyApi` change goes in a block of
its own commented 5.5; P5's new field on `PlanPlacesResult` is this sprint's alone. 2.12 (artifacts, planned) lists
`src/main/` and ADR 0003 broadly: if P1 adds a note to ADR 0003, whichever opens second keeps both.

## Open questions

- ~~How `/task start` finds Claude Code sessions in the repo~~ **Settled by P1's trial (2026-12-08):** with
  `ListAgents`, loaded first when deferred, matched to worktrees by name; without it, the step says sessions can't be
  seen. The step reads nothing of the registry, so ADR 0003 needs no note.

## Log

- 2026-12-08 — planned; seed: T5-6 (docs/roadmap.md), from T5-3's manual check of *Start* on T1-11. Runs beside
  T5-5, which merges first; 5.4 stays the session API.
- 2026-12-08 — opened (planned 2026-12-08), in worktree mode beside T5-5. At the opening (maintainer): a name typed
  over the branch's in the menu names the folder too, as today; `PlanStartMenu.tsx` shared with T5-5, which merges
  first; the bare `/task start <id>` is typed whenever the repo has a `task` command or skill (`.claude/commands/
  task.md` or `.claude/skills/task/`), and the fallback in a repo with neither, main checking only that the file
  exists, as its own named check (ADR 0013's rule); how the step finds sessions is left to P1.
- 2026-12-08 — T5-5 is PR #33, merging first. For the merge: in `PlanStartMenu.tsx` it adds only a *Starting…*
  status after the reason, with no API change. Its e2e test ("a busy Start…", end of `e2e/plans.spec.ts`) holds
  `git worktree add` with a post-checkout hook and asserts no folder names. It starts sprints 1.3 and 5.1 and task
  T2-17, so this sprint's prompt and folder assertions may meet those rows. It expects `worktrees.ts`'s "Couldn't
  create the worktree" twice: reword that and update both. A refusal at the default place, and a `planPlaces`
  refusal, now show on the row; the menu shows failures only for places chosen in it.
- 2026-12-08 — **P1 trial**, real `claude` 2.1.339 (Haiku), a throwaway repo under `canopy-e1/` with a plan in the
  format: an open sprint branch touching `cli.js`, T1-2 🟡 in its own worktree with an uncommitted edit to `cli.js`
  and an idle Claude Code session in it, and worktrees cut for T1-1 (one step), T1-3 (many steps) and T1-4 (one
  step) as *Start* cuts them. The draft `start` step typed and sent in each, interactive, `acceptEdits`:
  `/task start T1-1` and `/task start T1-3` with the repo's own command, `/canopy:task start T1-4` with the plugin
  loaded by `--plugin-dir`.
  - **Every run** read the row from `main` and from the task's branch, marked it 🟡 on the branch with a concrete next
    step (that row only), listed the worktrees and the open branches with their diffs, and committed nothing.
  - **Size:** T1-1 and T1-4 proposed the work with its check and waited for a go-ahead; T1-3 called itself a sprint,
    offered `/sprint-start` seeded with the row, and left the branch's name alone until asked. Each named the shared
    file (`cli.js`, `README.md`) and a merge order.
  - **Sessions:** two runs didn't list them: `ListAgents` is a deferred tool, and Haiku said it "didn't load it". The
    plugin run named T1-2's session from its folder. With the step amended to load it (`ToolSearch`
    `select:ListAgents`), a rerun of T1-1 listed the sessions, matched `task-start-t1-2-54` to T1-2's worktree by
    its name, which starts with the folder's, and set aside sessions in other folders. The registry's `<pid>.json`
    has a `cwd` (its keys listed for the trial's own session, no values but that one), and `ListAgents` names come
    from the same entries; reading it from a skill means a read outside the folder (a permission prompt) of an
    undocumented file, so the step doesn't.
  - **Permission prompts:** a command with a `for` loop or a shell variable asked "A variable in this command can't
    be checked before it runs" (one to three times a run). Amended: one git command per call, no loops or variables;
    the rerun asked nothing. The rerun skipped `git -C <wt> status` in the other worktrees and missed T1-2's
    uncommitted edit, which the first runs caught.
  - **Cost and side effects:** four short Haiku turns. `~/.claude.json`'s top-level keys unchanged; one project entry
    added, the trial repo's own folder, from the folder-trust prompt (accepted in a worktree, recorded for the repo).
    A rerun adds nothing.
  - **No e1 check** (maintainer, 2026-12-08): the step leans on `ListAgents` naming sessions by folder, with a
    fallback when it's missing, and no Canopy code depends on it; `plugin-loads` already checks the skill loads.
- 2026-12-08 — `main` brought in with T5-5 (#33); its busy-*Start* test kept, `pnpm ci:local` green. P2–P8 built:
  - `/task start <id>` in both copies of `/task` (the trial's text, with `ListAgents` loaded first and one git
    command per call), and both copies of `/worktree` pointing at it.
  - `startPrompt` types `/canopy:task start <id>` with the plugin on, `/task start <id>` when the session's folder
    has `.claude/commands/task.md` or `.claude/skills/task/SKILL.md` (`hasTaskCommand` in `start-ipc.ts`: two fixed
    paths, existence only), else `Work on <id> (its row in <plan file>)`; nothing is cut. The check looks in the
    session's folder, where Claude Code finds commands, not the repo's.
  - A new worktree from *Start* goes in `<repo>-<id in lower case>`, new branch or checked out; main sends the
    folder's name with the places (`PlanPlacesResult.folder`), and the menu shows it, or `<repo>-<typed>` for a typed
    name. Looked at in the hidden built app: `look-repo-t2-17` by default, `look-repo-my-own-name` typed.
  - `slugFrom` drops trailing filler words. ADR 0009 amended, `docs/plan-format.md` and the plans brief noted.
  - e2e: the start test now types `/canopy:task start T2-17` (plugin on), `/task start T2-16` (its branch has a
    `task` command, plugin turned off) and `Work on T2-15 (its row in docs/roadmap.md)` (neither), in `start-repo-1.3`,
    `start-repo-t2-16` and `start-repo-t2-15`; still two clicks and under 10 s. `pnpm check`: 619 tests.
- 2026-12-08 — `pnpm e1 checks --only plugin-loads` (Haiku, Claude Code 2.1.339) with the changed skills: PASS, all
  eight `canopy:` skills listed, the user's own skills and MCP servers still loading, prefixed and bare names as
  before. `~/.claude.json`'s keys and project count unchanged.
- 2026-12-09 — Manual checks (maintainer), in two throwaway repos with the branch's commands, since a worktree from
  *Start* is cut from `main`, whose `/task` has no `start` yet: a one-step task, a multi-step task (`/sprint-start`
  offered), the plugin's `/canopy:task start`, and a planned sprint (`/sprint-start 1.2` typed in `<repo>-1.2`). All
  pass. They found two bugs from 5.2, fixed here:
  - With the item's branch already there, main sent no base, so a name typed over it was refused as "no commits".
    The places now always carry the base, as `PlanPlacesResult` says.
  - A worktree whose folder was deleted but never pruned still holds its branch, and git refuses to check it out
    again; the menu skipped it, so *Start* offered the checkout and failed after the click. The places now name that
    folder (`staleFolder`): the menu says the branch is still checked out there and that `git worktree prune` clears
    it, with *Create* disabled; a typed name still makes a new branch. Canopy never prunes. Unit tests and an e2e step
    (T2-14) cover both. `pnpm check`: 622 tests.

## Close

- **Outcome:** *Start* on a task types `/task start <id>`: `/canopy:task start <id>` with the repo's *Workflow plugin*
  on, the bare step when the session's folder has its own `task` command or skill, and
  `Work on <id> (its row in <plan file>)` otherwise; nothing is cut. The new `start` step, in `.claude/commands/task.md`
  and `plugin/skills/task/SKILL.md`, reads the whole row from `main` and the task's branch, marks it 🟡, lists the other
  worktrees, branches and Claude Code sessions (`ListAgents`), and proposes the work or offers `/sprint-start`; both
  copies of `/worktree` point at it. A worktree from *Start* goes in `<repo>-<id>`, and a typed name names both branch
  and folder (`start-ipc.ts`, `worktrees.ts`, `PlanStartMenu.tsx`, `PlanPlacesResult.folder`). Slugs drop trailing
  filler words. The manual checks found two *Start* bugs from 5.2, fixed here: no base when the item's branch existed,
  and a branch held by a deleted worktree folder (`staleFolder`, said in the menu before a click).
- **Tests:** `pnpm ci:local` green on 2026-12-09 (622 unit tests, 25 e2e). `pnpm e1 checks --only plugin-loads`
  PASS. CI green on [#34](https://github.com/eyalalon171/canopy/pull/34):
  [run 48238836612](https://github.com/eyalalon171/canopy/actions/runs/48238836612) (`check` on ubuntu and macOS).
- **Manual verification:** all four confirmed by the maintainer (2026-12-09), in throwaway repos carrying the branch's
  `/task`, as the Log says; the typed name's folder line too, after the two fixes.
- **ADRs written:** none; ADR 0009 amended (a worktree started from the plan is named from the item's id).
- **Retro:**
  - Surprised: Haiku skipped `ListAgents`, a deferred tool, until the step said to load it, and a shell loop or
    variable in a step asked for permission. The step now loads it first and runs one git command per call.
  - Durable: a sprint that changes a workflow command or skill runs its manual checks in a throwaway repo that
    carries the branch's copy, since sessions from *Start* run `main`'s (`CLAUDE.md`, *Working together*; applied).
- **Deferred:** none.
- **Deviations:**
  ```yaml
  - action: reshape
    target: T5-6
    change: 🟢 (sprint 5.5)
    rationale: the sprint is what T5-6 asked for
  - action: reshape
    target: T5-3
    change: 🟢, its remaining checks finished
    rationale: the maintainer finished 5.2's manual checks (2026-12-09)
  ```
- **Next hint:** 5.4, the session API, is what's left of Phase 5 in the plans brief's order; it has no row yet.
