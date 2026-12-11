---
sprint: "5.16"
phase: 5
title: One workflow — this repo runs on the plugin's skills
status: in-progress
planned: 2026-12-11
opened: 2026-12-11
closed:
branch: sprint-5.16-one-workflow
base: main
depends_on: ["5.12", "5.15"]
touches:
  - .claude/commands/
  - plugin/skills/
  - plugin/reference/
  - plugin/README.md
  - docs/workflow.md
  - CLAUDE.md
  - CONTRIBUTING.md
  - docs/plan-format.md
issues: []
---

# Sprint 5.16 — One workflow — this repo runs on the plugin's skills

- **Phase:** 5 — Plans
- **Artifact:** `.claude/commands/` is gone. This repo's sessions run the `canopy` plugin's skills, through Canopy's
  *Workflow plugin* setting. Every rule the commands carried that the skills lack is in one of two places: the
  plugin's skills, when it's generic, or a new `docs/workflow.md`, when it's this repo's own. `docs/workflow.md` has a
  section per skill and is linked from `CLAUDE.md`. A ledger accounts for each line the commands had and the skills
  didn't.
- **Goal:** one copy of the workflow, so a lesson from this repo's retros reaches every repo that uses the plugin,
  and no change has to be made twice.
- **Seed:** the Deferred row *Moving this repo's own `.claude/commands/` onto the `canopy` plugin* ([sprint
  5.3](sprint-5.3-workflow-plugin.md), P5). The maintainer takes it up now (2026-12-11), ahead of its trigger.

### Decisions at planning (maintainer, 2026-12-11)

- **Loading:** Canopy's *Workflow plugin* setting, turned on for this repo, with no code change. The maintainer's
  `pnpm dev` Canopy passes the main checkout's `plugin/`, so a sprint's worktree runs `main`'s skills. A sprint that
  changes a skill checks its branch's copy with `claude --plugin-dir <worktree>/plugin`. Outside Canopy,
  `CONTRIBUTING.md` says to use `--plugin-dir plugin`. The skills read their files through `${CLAUDE_PLUGIN_ROOT}`,
  so they can't be loaded as the repo's own `.claude/skills/`.
- **This repo's rules go in `docs/workflow.md`,** with a section per skill, linked from a short *Workflow* heading in
  `CLAUDE.md`. The plugin's `reference/conventions.md` learns to follow such a link from the repo's rules. This keeps
  `CLAUDE.md`, which every session loads, from growing.
- **After 5.12 and 5.15.** Both edit `.claude/commands/` and `plugin/skills/`, so this sprint reconciles their final
  text once. 8.2's change to `/worktree` then lands on the single copy.

## Plan

- [x] **P1 The ledger, first.** For each of the eight commands, list every sentence the command has and its skill
  doesn't, as `main` has them at the opening. Each sentence gets one of four outcomes:
  - **plugin:** a generic step or lesson, which the skill gains, in the user's words rather than the maintainer's;
  - **workflow:** this repo's own rule, which goes in `docs/workflow.md` under its skill;
  - **covered:** the skill or `CLAUDE.md` already says it, and the ledger says where;
  - **dropped:** it no longer applies, and the ledger says why.

  The ledger goes in the PR's description. The Log keeps the counts per outcome, and names every **dropped** line.
  No line leaves without an outcome.
- [x] **P2 What the ledger is known to hold,** placed before the rest:
  - **5.15's ids:** this repo numbers sprints `<phase>.<n>`, while the plugin's skills take a deeper id the user
    gives (2.4.1). This goes in `docs/workflow.md` as this repo's rule, and the skills stay as 5.15 left them
    (maintainer, 2026-12-11, sprint 5.15).
  - **The gate:** this repo's `pnpm ci:report`, `pnpm ci:local`, and the Markdown-only exception go in
    `docs/workflow.md`. `CLAUDE.md`'s *Toolchain* keeps what it says.
  - **Canopy's tools:** the `merge_after`, `gate` and `batch` steps. Generic → the skills, if the skills don't
    already have them.
  - **Dated lessons:** each lesson with a retro date in the commands (for example *read the Next hint against the
    briefs' dated notes*, 5.9; *a shared type's fields grep every open branch*, 5.13). A lesson that holds for any
    repo goes into the skill, without the date and sprint. One that rests on this repo's tools (`pnpm e1`, the fake
    `claude`) goes in `docs/workflow.md`, dated as now.
- [x] **P3 `docs/workflow.md`** opens with one line saying what it is: this repo's rules for each workflow skill,
  read with the skill. It has one section per skill (`## sprint-start`, `## task` and so on), each holding only what
  the skill can't know about this repo. `CLAUDE.md` gains a short *Workflow* heading, which says the workflow is the
  `canopy` plugin's skills, turned on in Canopy, and that the rules for each skill are in `docs/workflow.md`.
- [x] **P4 The plugin learns to follow the link.** `plugin/reference/conventions.md` says that when the repo's rules
  point to a file for the workflow, each skill reads that file's section for it too, and that the repo's file wins
  as the repo's rules do. `plugin/README.md` says the same in a line. A repo with no such file reads as before.
- [x] **P5 `.claude/commands/` is deleted** in the same commit as P2–P4, so no state has both copies or neither.
- [x] **P6 `CLAUDE.md`, `CONTRIBUTING.md` and the living docs.**
  - In `CLAUDE.md`, the repo map's `.claude/commands/` row goes, and the `plugin/` row stops saying this repo keeps
    its own commands.
  - *Where things go*: the rule about weighing a command against its skill becomes the split P1 uses. A generic
    lesson goes in the skill, and this repo's own in `docs/workflow.md`.
  - The rules that say "this file or a workflow command" (*No Claude Code auto-memory*, *When the maintainer
    corrects*) say "this file or `docs/workflow.md`".
  - The sprint 5.5 rule about a throwaway repo becomes `--plugin-dir <worktree>/plugin` on the branch's copy.
  - The commands' names in living docs (`CLAUDE.md`, `CONTRIBUTING.md`, `docs/plan-format.md`) become
    `/canopy:<name>`, as `plugin/README.md` advises. Closed sprint files, ADRs and briefs keep the names they had.
  - The `meta:` prefix in `CONTRIBUTING.md` names `docs/workflow.md` and `plugin/` in place of `.claude/commands/`.
- [ ] **P7 The Deferred row** *Moving this repo's own `.claude/commands/`…* leaves Deferred at the close, with a
  Changelog line saying the maintainer took it up ahead of its trigger.

## Testing

### Automated tests
- [x] `pnpm check` passes. The sprint changes only Markdown, so `pnpm ci:report` isn't needed unless a file other
  than `*.md` changes (`CLAUDE.md`, *Toolchain*)
- [x] `pnpm e1 checks` passes `plugin-loads` and `plugin-survives` with the reconciled skills (`pnpm e1 checks --only
  plugin-loads,plugin-survives`, as sprint 5.3 ran them)
- [x] `git grep -n '\.claude/commands'` finds it only in closed sprint files, ADRs, briefs, the Changelog and
  `src/main/plans/start-ipc.ts`, `e2e/plans.spec.ts` and `src/main/plans/fixture/`. The first looks for any repo's
  own `task` command, and the lookup stays; the second builds a throwaway repo with a `/task` of its own, to test
  that lookup; the third is a closed sprint file in a fixture

### Manual verification
These wait for the batch (maintainer, 2026-12-11): 5.16 merges last, so once 5.17, T5-20, T5-23 and 5.16 are on
`main`, `main`'s `plugin/` is the branch's copy, and the maintainer's Canopy runs it with *Workflow plugin* on. The
close defers them as one task row for the batch's checks, run on `main` before the next batch starts; the
`docs/workflow.md` step comes first.

- [ ] After the merge, in a session the maintainer's Canopy starts in this repo (`main`'s `plugin/`, in the form
  shipped), on the real `claude`:
  - `/canopy:task list` reads every open branch, as `/task list` did;
  - `/canopy:sprint-resume` on 5.16 itself reads `docs/workflow.md` and names this repo's gate, `pnpm ci:report`;
  - `/canopy:commit-message` on a staged change uses `CONTRIBUTING.md`'s prefixes;
  - `/canopy:sprint-plan` asked for a made-up id (`9.1 trial`) stops at its review step, with the id as
    `<phase>.<n>` and the file unwritten.
- [ ] After the merge, the maintainer turns *Workflow plugin* on for this repo in their own Canopy (Claude never
  touches it). *Start* on a task in *Plans* then types `/canopy:task start <id>`, and the session runs it
- [ ] The maintainer reads `docs/workflow.md` and the PR's ledger, and no rule they rely on is missing

## Parallel work

- **5.12 batch-coordination** and **5.15 deep-ids** merge first (`depends_on`). Their edits to `.claude/commands/`
  are reconciled in P1, not merged into files that are about to be deleted.
- **8.2 create** edits `plugin/skills/worktree/` after this sprint (its P9), on the single copy.
- **Any branch open at this sprint's merge** that edits `.claude/commands/` gets a conflict on a deleted file. The
  close names each such branch, and its edit moves to the skill or `docs/workflow.md` by P1's rule.
- **5.16 merges after 5.17, T5-20 and T5-23** (maintainer, 2026-12-11, at the opening), each declared with
  `merge_after`. A branch that brings `main` in after this merge loses `.claude/commands/`, and its session gets the
  skills only once *Workflow plugin* is on and the session is reopened. Merging last, 5.16 cuts no open branch's
  commands mid-flight. A branch opened after the merge runs the skills from the start.

## Log

- 2026-12-11 — planned; seed: the Deferred row on moving `.claude/commands/` onto the plugin (sprint 5.3, P5), taken
  up by the maintainer. Loading, the home of this repo's rules and the order decided (maintainer). The commands
  carried about 270 sentences their skills don't (a rough count of sentences across the eight files, at planning).
- 2026-12-11 — opened (planned 2026-12-11), on `main` at c2869b2 with 5.12 (#81) and 5.15 (#80) merged. The Plan
  stands. The Testing grep also allows `e2e/plans.spec.ts` and `src/main/plans/fixture/`. 5.16 merges after 5.17,
  T5-20 and T5-23. The skills keep their own frontmatter `description`s: they're generic and say when to use the
  skill, while the commands' are in this repo's words (maintainer; the open question settled).
- 2026-12-11 — P1–P6. The ledger (`main` at c2869b2, kept for the PR's description) splits the eight commands' 753
  lines into 107 runs, each with an outcome: **covered** in 86, **workflow** in 26 (14 rules in `docs/workflow.md`:
  the ids, `sprint-close`'s gate and checks, `task`'s, and `worktree`'s install, side-by-side runs and shared files),
  **plugin** in 5, **dropped** in 2. Plugin: a Plan item that moves something between two parts of a screen checks
  both show together (sprint-start, sprint-plan); the CI record is committed and pushed before the merge
  (sprint-close); a task PR's body carries `start`'s boundary, its done commit has a default message, and a
  `mergeable` conflict brings the default branch in first (task). **Dropped:** sprint-start's worktree mode requiring
  "no sprint file yet", which a planned sprint's worktree always has, and the spike's "single variant unless asked",
  superseded by `CLAUDE.md`'s 2.12 rule of three or four variants. `docs/workflow.md` opens with an *Every skill*
  section beside the per-skill ones, for the ids, and `conventions.md` reads it too. `pnpm check` passes;
  `pnpm e1 checks --only plugin-loads,plugin-survives` passes on Claude Code 2.1.345 (9 of 9 skills listed); the grep
  finds `.claude/commands` only where Testing allows.
- 2026-12-11 — `origin/main` brought in at ab4f7cd (T5-20, #82), clean as its trial named. One run of `pnpm check`
  failed `pty-session.test.ts`'s closed-terminal test, untouched by either branch; it passed five runs alone and the
  next full `pnpm check`. The manual checks move to the batch's, after the merge (maintainer).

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
