---
sprint: "5.23"
phase: 5
title: Skills restore — what 5.16 weakened put back, a batch's workers commit and push on the start's Confirm, a batch's skill checks placed
status: closed
planned: 2026-12-12
opened: 2026-12-12
closed: 2026-12-12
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

- [x] **P1** T5-44, each item re-checked against the skills as 5.18 left them first, and either put back or marked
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
- [x] **P2** T5-47: in a lead's batch, a worker commits, pushes its own branch and opens its draft PR with no ask,
  the start's *Confirm* covering them (batch-flow brief, decision 7); merging, deleting a branch and removing a
  worktree still wait for the user. CLAUDE.md's *Commits* and *Push* rules say so for a batch's workers; `task`,
  `sprint-start` and `sprint-close` say it in their worker steps, and `batch` in what it tells the workers.
- [x] **P3** T5-49: one dated rule in `docs/workflow.md` under *batch*: a sprint in a batch that changes skills checks
  before its merge only what needs the sprint open and the branch's skills (e.g. `sprint-resume` on it, a read of the
  skills in a session started with the branch's `plugin/`); anything that needs the built app goes in the batch's
  manual-check row. CLAUDE.md's line on checking skills on the branch's copy points to it.
- [x] **P4** Every skill this sprint changed is read in a session started with `claude --plugin-dir <worktree>/plugin`
  (the form shipped), and `/canopy:sprint-resume 5.23` runs on the branch (P3's rule, applied to itself).

## Testing

Skills and docs only: no code.

### Automated tests
- [x] `pnpm check` passes (format and the plugin's own tests, if any read the skills)

### Manual verification
- [x] P4 above, before the merge
- [ ] (the batch's manual-check row, sent to the lead) In the next batch, a worker commits and pushes with no ask, and asks only for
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
- 2026-12-12 — P1: each T5-44 item re-checked against the old `.claude/commands` (from 54b2dc3^) and the skills as
  5.18 left them; all seven held, none was already back. Put back: the interview test's *touches or supersedes
  recorded decisions* (`sprint-start` step 6, `sprint-plan` step 5); planning branches (`plan-<date>`) read for
  overlap (`sprint-plan` step 2, and the conventions' *Reading state*); `claude --version` (`sprint-start` step 7); the
  index first (`sprint-resume` step 3; `sprint-start` had it); the Monitor tool for the CI watch (`task close`,
  `sprint-close`). T5-27's order, generically: `task close` gates the draft PR's head before the done row; `sprint-close`
  step 4 commits the work, opens the draft PR and gates it before the close, and step 14 pushes the close on the check
  alone where the repo allows, then ready. The shared-files rules and the built-app look moved from *worktree* to
  *Every skill* in `docs/workflow.md`, and `task close` asks for whatever the repo's rules want before a PR. One name:
  the repo's `_template.md` says *Decisions recorded*, as the plugin does; nothing parses the line (only fixtures carry
  *ADRs written*), and `docs/workflow.md` notes the older name.
- 2026-12-12 — judgment call, for the maintainer's review: asking for `sprint-close` is now the ask to commit the work,
  push it and open the draft PR (as `task close` already said), since the gate must run on the pushed work before the
  close; before, step 13 asked again for the close commit.
- 2026-12-12 — P2: a batch's worker commits, pushes its own branch and opens its draft PR with no ask, in `CLAUDE.md`
  (*Commits*, *Push*), the conventions, `task`, `sprint-start` (step 12), `sprint-close` and `batch` (step 2).
- 2026-12-12 — P3: the rule under *batch* in `docs/workflow.md`, and `CLAUDE.md`'s line on checking skills on the
  branch's copy points to it. `pnpm check` passed (exit 0; 101 files, 1184 tests).
- 2026-12-12 — the lead asked (for T5-46, #99): `batch` step 7 now says an ignored file the main folder holds
  identically goes with the worktree, and the copy option needs only the copy checked identical, with no second ask.
  It describes #99's behaviour, so it should land in the same train as #99.
- 2026-12-12 — the lead asked (for T5-45, #100): `docs/workflow.md`'s *worktree* install rule now says Canopy links
  the main folder's `.claude/settings.local.json` and `.env*` into every worktree it makes (ADR 0009 amended in #100),
  where it said no links were made. It lands right only in the same train as #100.
- 2026-12-12 — P4: two sessions started with `claude --plugin-dir <this worktree>/plugin` (Haiku, read-only tools,
  Canopy's session variables left out), the plugin listed as `canopy@inline` from this worktree's `plugin/`.
  `/canopy:sprint-resume 5.23` read the branch rightly (P1–P3 done, P4 open, 5.22 after this sprint) and named the
  worker's draft PR as needing no ask. A second session read the six changed skills and the conventions and answered
  ten checks, one per change, all as written. It flagged four gaps between skills; three are fixed here: `task list`
  reads planning branches, `sprint-start` counts planned sprint files on every branch for a new id, and
  `sprint-close` in a batch walks only the checks that need the sprint open, the rest going to the batch's row. The
  fourth, `task close` merging the default branch in where `sprint-close` asks merge or rebase, is older than 5.16 and
  stays. `~/.claude.json`'s keys were the same before and after.

## Close

- **Outcome:** draft PR #102. The skills carry each detail T5-44's audit found weakened, T5-27's order in
  `task close` and `sprint-close` included; a batch's workers commit, push their own branch and open their draft PR
  under the start's *Confirm* (T5-47); `docs/workflow.md` places a skills sprint's checks in a batch (T5-49). From the
  lead: `batch` step 7 for T5-46 (#99) and the worktree install rule for T5-45 (#100), which describe those PRs' code.
  From P4's read: `task list` reads planning branches, `sprint-start` counts planned sprint files for a new id, and a
  batch's `sprint-close` walks only the checks that need the sprint open.
- **Tests:** `pnpm check` passed on the work (exit 0; 101 files, 1184 tests) and again on the close. No gate of its
  own: the train's gate runs once for the batch.
- **Manual verification:** P4 passed before the merge (Log). The batch's check (in the next batch, a worker commits
  and pushes with no ask, and asks only for a real choice) goes to the lead for the batch's manual-check row.
- **Decisions recorded:** none. T5-47 carries out the batch-flow brief's decision 7 as written; no ADR changes.
- **Retro:**
  - P4's fresh read, one check per change and a hunt for contradictions, found three gaps between skills that the
    audit being restored had missed: made durable in `sprint-close`'s drift checks (generic) and `docs/workflow.md` →
    *sprint-close* (this repo's form), maintainer, 2026-12-12.
  - The sprint asked for its own commits four times, the asks T5-47 removes; the next batch measures it.
  - Two of the lead's requests made `plugin/` and `docs/workflow.md` describe code from #99 and #100: correct only in
    one train with them. Kept in the Log and the end message; no rule (maintainer).
  - The maintainer kept the judgment call: asking for `sprint-close` is the ask to commit the work, push it and open
    the draft PR.
- **Deferred:** none. Not changed: `task close` merges the default branch in where `sprint-close` asks merge or
  rebase, older than 5.16 (Log).
- **Deviations:**
  ```yaml
  - action: reshape
    target: 5.23 (sprints table and Execution queue)
    change: 🟢, closed 2026-12-12 (#102)
    rationale: the lead's batch rows
  - action: reshape
    target: T5-44, T5-47, T5-49
    change: 🟢 → sprint 5.23 (#102)
    rationale: done in this sprint
  ```
- **Next hint:** 5.22 merges after this sprint and rebases its `batch`, `docs/workflow.md` (*batch*) and `CLAUDE.md`
  edits onto these.
