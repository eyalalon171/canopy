---
sprint: "5.15"
phase: 5
title: Sprint ids with further levels
status: closed
planned:
opened: 2026-12-11
closed: 2026-12-11
branch: sprint-5.15-deep-ids
base: main
depends_on: []
touches:
  - src/main/plans/canopy-format.ts
  - src/main/plans/canopy-format.test.ts
  - src/main/plans/overlay.test.ts
  - src/main/plans/start.test.ts
  - src/shared/plan.ts
  - src/shared/plan.test.ts
  - src/shared/start.ts
  - src/shared/start.test.ts
  - src/main/api/directory.test.ts
  - src/main/batch/service.test.ts
  - src/renderer/src/PlansView.tsx
  - src/renderer/src/plans-view.ts
  - src/renderer/src/plans-view.test.ts
  - src/renderer/src/styles.css
  - e2e/plans.spec.ts
  - plugin/skills/
  - plugin/reference/
  - docs/plan-format.md
  - docs/adr/0018-plan-format.md
  - docs/guide.md
  - docs/roadmap.md
issues: [65]
---

# Sprint 5.15 — Sprint ids with further levels

- **Phase:** 5 — Plans
- **Artifact:** a plan whose sprints include `2.4.1` or `2.4.1.2` reads with no problems: each deeper id is its own
  sprint in *Plans*, shown under the sprint it extends, with *Start*, its branch (`sprint-2.4.1-<slug>`), its
  `depends_on` and the session API; the workflow plugin's skills take such an id; the plan format and ADR 0018 say so.
- **Goal:** a repo that numbers follow-ups under a sprint sees all of them in *Plans*, and can start and track each.
- **Seed:** issue #65. Decided at the opening (maintainer, 2026-12-11): nesting in the view is in scope, its layout
  settled by a spike (P1); the plugin's skills accept a deeper id they're given, but never pick one themselves.

A sprint id becomes `<phase>.<n>` with any number of further `.<n>` levels. The phase is still the first number. Every
file that reads today reads the same, and only rows that were problems now read, so the format stays version 1 (ADR
0018, noted).

## Plan

- [x] **P1 Nesting spike:** a static HTML page of the *Sprints* card with a switcher for three or four layouts
  (for example: indented under the parent in place of queue order; grouped right after the parent; a fold per parent),
  rendered to screenshots with Playwright's Chromium and settled in one question. The page covers four cases: a child
  whose parent is listed; a child whose parent isn't listed, which stays a top-level row; an open child under a done,
  folded parent; and a child a branch added. The answer and the rule for queue order go in the Log before P5.
- [x] **P2 Reading:** a sprint cell `2.4.1 follow-up`, or `[2.4.1 follow-up](sprints/phase-2/sprint-2.4.1-follow-up.md)`,
  reads as sprint `2.4.1` of phase 2, in the queue and in a phase's table, at any depth (`2.4.1.2`). `2.4.`, `2..4` and
  `2.4.x` stay problems, whose message names the new shape (`<phase>.<n>[.<n>…] <slug>`). `2.4` and `2.4.1` are two
  sprints: each has its own row, status, file and progress, and neither fills in the other. The fixture copy of this
  repo's roadmap reads with no problems, and as before.
- [x] **P3 Branches:** `sprintBranch('2.4.1', 'follow up')` is `sprint-2.4.1-follow-up`. `branchItem` reads
  `sprint-2.4.1-follow-up` as `2.4.1`, `sprint-ops-2.4.1-x` as `2.4.1` of the plan keyed `ops`, and
  `sprint-2.4-1-x` still as `2.4`. In the overlay, a branch on `2.4.1` ties to that row only, never to `2.4`.
- [x] **P4 Everywhere an id is taken:** `depends_on: [2.4.1]` is kept, and the batch waits on it by that id.
  `isPlanItemRef` and `splitKeyedId` accept `2.4.1` and `ops-2.4.1`. *Start* on a `2.4.1` row makes a worktree on
  `sprint-2.4.1-<slug>`, types `/canopy:sprint-start 2.4.1` (or `/sprint-start 2.4.1`), and names the session
  `<repo>-2.4.1`. A `show` link to `2.4.1` scrolls to its row, and the session API's `plan` lists it.
- [x] **P5 The view:** the *Sprints* card lays sprints out as P1 picked, for all four of P1's cases. The *Open
  sprints' progress* card lists a deeper sprint as its own.
- [x] **P6 The workflow plugin:** `sprint-plan`, `sprint-start`, `sprint-resume`, `sprint-close`, `worktree` and `task`,
  with `reference/conventions.md` and the sprint template, take a deeper id they're given. They name its branch and
  file from it, and their worktree-mode check accepts `sprint-2.4.1-<slug>`. A new sprint still gets the next
  `<phase>.<n>`: deeper levels never count as a higher `<n>`, and `2.4.1` marks `4` as used. This repo's
  `.claude/commands/` keep `<phase>.<n>`, since this repo doesn't number follow-ups (weighed per `CLAUDE.md`; noted
  in the Log).
- [x] **P7 Docs:** `docs/plan-format.md` gives the id's shape in *Sprints* and a deeper id's branch in *Branches*;
  ADR 0018 gets a dated note (the format stays version 1, and why); `docs/guide.md` follows if it names the id's shape.

## Testing

### Automated tests
- [x] `pnpm check` passes locally, and `pnpm ci:report` on the PR's pushed head
- [x] `canopy-format.test.ts`: P2's cells at two and three levels, in the queue and in a phase's table; the bad
  shapes stay problems; `2.4` and `2.4.1` stay apart; `depends_on` with a deeper id
- [x] `plan.test.ts`: `sprintBranch`, `branchItem` and `splitKeyedId` with deeper ids, keyed and bare, and
  `sprint-2.4-1-x`
- [x] `overlay.test.ts`: a branch on `2.4.1` changes only that row
- [x] `plans-view.test.ts`: P1's layout for each of its four cases
- [x] `e2e/plans.spec.ts`: a deeper row in the test repo's plan shows under its parent as P1 picked, and *Start* on
  it makes `sprint-<id>-<slug>` and types the start command. Run once with P2's reader change taken out: the test
  must fail, because the row is then a problem.

### Manual verification
- [ ] *(deferred to T5-21, after the merge; maintainer)* In a throwaway repo under `canopy-e1/` with a plan that has `2.1`, `2.1.1` and `2.1.1.1` and *Workflow plugin*
  on, in the built app from this branch: *Plans* shows them nested as P1 picked, with no problem rows. *Start* on
  `2.1.1` makes `sprint-2.1.1-<slug>`, and `/canopy:sprint-start 2.1.1` there passes its worktree-mode check and
  writes `sprint-2.1.1-<slug>.md`.

## Parallel work

The batch, as the coordinating session on `main` sent it on 2026-12-11: T5-19 unique names, 5.15, 5.12
batch-coordination, 7.1 fly-watch, T2-33 untitled file, T2-21 tab drag and `plan-2026-12-11` (planning only), all cut
from `main` at `1b91032`. **Merge order: T5-19 → 5.15 → 5.12 → 7.1.** 5.15 declares `merge_after`
`task-t5-19-unique-names`, and must merge before 5.12.

This sprint owns the plan reader for the batch: `canopy-format.ts`, `src/shared/plan.ts`'s sprint id,
`docs/plan-format.md` and ADR 0018's dated note.

- **5.12 batch-coordination** also edits `canopy-format.ts` (it reads each sprint file's `touches`) and
  `src/shared/plan.ts`, and `src/renderer/src/`. It merges after this sprint, so it brings in the new id shape. Its
  branch has no commits yet; code of its plan that names a sprint by id is main's own today. That covers `branchItem`
  in `src/main/batch/rule.ts` and `service.ts` (whose branch is whose), `splitKeyedId` for `depends_on` in
  `service.ts`, and `sprintIdsIn` in `canopy-format.ts`. Each takes deeper ids once P3 and P4 land. 5.12's P1 should
  find a sprint branch's owner through `branchItem`, never a `<phase>.<n>` pattern of its own.
  5.12 confirmed this on 2026-12-11, and named its changes in this sprint's area:
  - `parseSprintFile` reads `touches:` through a new `pathsIn()`, and `PlanSprint` gains an optional `touches`. No
    sprint id is parsed there.
  - `service.ts`'s `checkLive` also reads a repo that has a source but no kept plan.
  - A branch's own sprint row is found by a new `sprintRowOf()` in `src/main/batch/ownership.ts`.

  These sit beside this sprint's edits in `canopy-format.ts` and `plan.ts`. One test this sprint adds, a deeper
  sprint's `depends_on` in `src/main/batch/service.test.ts`, sits inside 5.12's `src/main/batch/`. A merge-tree trial
  will name any conflict, and 5.12 re-reads these against deeper ids when it brings `main` in.
- **7.1 fly-watch** shows each session's plan item and progress (its P7). It finds the item through `branchItem` and
  the plan's rows, so a deeper sprint shows there with no change of its own. Its branch has no commits yet.
- **T5-19 unique names** merged on 2026-12-11 (#74). When a running session in the repo already has a name, a new
  session gets `<name>-2`, `-3` and so on, so a second session on `2.4.1` is `<repo>-2.4.1-2`. Nothing parses that
  back into an id, so P4 needs no change.
- **T2-33, T2-21** stay in *Files*; no shared file. T2-21 also edited `src/renderer/src/styles.css`, which merged on
  its own at the close.
- **At the close (2026-12-11)**, a trial merge of this branch into 5.12's named one conflict, keep-both, in
  `src/main/plans/canopy-format.ts`: 5.12's new `pathsIn()` sits just above `sprintIdsIn`, whose comment 5.15
  rewords. Keep `pathsIn()` and 5.15's comment line. 5.12's `sprintRowOf` matches a sprint row by its branch name, so
  it takes deeper ids unchanged.
- No other sprint's e2e test drives the *Sprints* card's rows; `e2e/plans.spec.ts` is this sprint's alone in the batch.

## Log

- 2026-12-11 — opened; seed: issue #65. Nesting in scope, through a spike (maintainer). The plugin takes a given
  deeper id but picks none (maintainer). The batch's merge order comes from the coordinating session.
- 2026-12-11 — P1: the spike (a static page with four layouts, rendered with Playwright's Chromium) settled on **B,
  grouped** (maintainer). A, flat with "under 2.4", nested nothing. C added a fold per parent, with state to keep. D
  put children inside the parent's row, which would need a second form of *Start*, overlays and `show` links. The
  rules for P5, which also settle the open question on queue order:
  - A sprint's parent is its **nearest listed ancestor**: `2.4.1.1` sits under `2.4.1`, or under `2.4` when `2.4.1`
    isn't listed. A sprint with none listed (`2.7.1` without `2.7`) is a top-level row.
  - **Top-level rows keep the queue's order**, and a parent's children follow it, indented a step per level with a
    `└` before the id, in their own queue order (phase-only sprints after, in the order written). Each child is a row
    of its own: *Start*, the right-click menu, overlays, `data-sprint` and `show` links work as on any row.
  - **The done fold** holds every done sprint with no open sprint under it, its count being what it hides. A done
    sprint with an open one under it stays in place as a dim row (its mark, id and text dimmed, never its
    children's), so its open children sit under it. Unfolded, the done top-level rows come first, as today, each
    with its children, and a done child of an open parent shows under that parent.
- 2026-12-11 — P2–P4: one sprint-id pattern, `SPRINT_ID` in `src/shared/plan.ts` (`\d+(?:\.\d+)+`), with
  `isSprintId`, used by the reader's sprint cells, `depends_on`, `branchItem`, `splitKeyedId` and `isPlanItemRef`.
  Nine tests failed with the change taken out, as did the test of a worktree session's name on a `sprint-2.4.1-…`
  branch (it was `<repo>-sprint-2.4.1-…`, and is now `<repo>-2.4.1`). The overlay, *Start* and the batch's
  `depends_on` needed no change: they match a row by its id or its branch name, so their new tests pass either way
  and guard the deeper ids. The `show` tool checks an item against the ids the plan lists, so it needs none either.
  P4 waits on P5's e2e test for a `show` link scrolling to a deeper row. `pnpm check` passes.
- 2026-12-11 — P4, P5: `sprintTree` in `plans-view.ts` lays out the *Sprints* card by P1's rules: each row's depth and
  whether it's dimmed, and the done sprints the fold hides. A row two branches changed differently stays twice, its
  children after both. A plan with no deeper ids gets `splitDone`'s rows, which a test checks. Rows carry
  `data-depth` and a `└` before the id, and a done parent kept in place for its children has `plans-context`. A `show`
  link to a hidden done sprint unfolds the fold as before, now from `sprintTree`'s folded list. The e2e test
  (`e2e/plans.spec.ts`, *sprints with further levels*) queues `2.4.1` and `2.4.1.1` before `2.4`, has a branch add
  `2.4.2`, and checks the order, the depths, the dim parent and the branch's tag. It also opens a `show` link to
  `2.4.1.1`, and runs *Start* on `2.4.1` (branch `sprint-2.4.1-follow-up`, `/sprint-start 2.4.1` typed). It failed
  with the reader's change taken out. That run also showed its "no problems" check passing before the plan loaded, so
  the check now waits for a row first. Looked at in the built app (hidden window, the fake `claude`), folded and
  unfolded: the fixture's own `2.7` became `2.7.1`'s parent, dimmed. Full `pnpm e2e` passed (44), and `pnpm check`
  passes.
- 2026-12-11 — P6: `plugin/reference/conventions.md` states the rule once, under *A deeper sprint id*. Use a
  deeper id only when the user gives it, check that it's free like any other, and count the next `<n>` from an id's
  second number only. The skills write `sprint-<id>-<slug>` where they spelled out `sprint-<phase>.<n>-<slug>`.
  `sprint-start`'s worktree mode accepts an id at any depth, the two *Pick id* steps take a given one, and the
  template and `worktree`'s table show a deeper example. This repo's `.claude/commands/` keep `<phase>.<n>`, weighed
  per `CLAUDE.md`: this repo numbers no follow-ups (maintainer, at the opening). The real check of the skills is the
  manual one, with the real `claude`.
- 2026-12-11 — P7: `docs/plan-format.md` gives the deeper id's shape in *Sprints*, an example in *Branches* and in
  `depends_on`; ADR 0018 has a dated note (the format stays version 1, with what was considered); `docs/guide.md`
  says how *Plans* orders sprints, deeper ones included.
- 2026-12-11 — the manual check waits until after the merge (maintainer), as earlier sprints' did; the close turns it
  into a task row.

## Close

- **Outcome:** a sprint id is `<phase>.<n>` with any number of further levels (`2.4.1`, `2.4.1.2`), each a sprint
  of its own. One pattern, `SPRINT_ID` in `src/shared/plan.ts`, reads it in the plan's cells, `depends_on`, branch
  names, keyed ids and the window's calls, so *Start*, the batch and the session API take deeper sprints. *Plans*
  groups each under its nearest listed ancestor, as the spike settled (`sprintTree` in
  `src/renderer/src/plans-view.ts`). The workflow plugin's skills take a deeper id when given one
  (`plugin/reference/conventions.md`). `docs/plan-format.md`, ADR 0018's dated note and `docs/guide.md` say so. The
  format stays version 1. Closes #65.
- **Tests:** `pnpm ci:local` passed on the merged branch: `pnpm check` (1068 unit tests) and `pnpm e2e` (46). The new
  tests fail with the change taken out: the reader's, the id helpers', `isPlanItemRef`'s, a worktree session's name
  and the e2e test's. `pnpm ci:report` passed on [#80](https://github.com/eyalalon171/canopy/pull/80)'s head
  `b8e7311`: `ci:local (macOS)` (`pnpm ci:local`, 4m40s) and `ci:local (Linux)` (`pnpm check` in Docker, 1m42s).
- **Manual verification:** deferred by the maintainer until after the merge, as T5-21.
- **ADRs written:** none new; ADR 0018 noted (2026-12-11).
- **Retro:**
  - *Surprised:* the Phase 5 row first landed in the Execution queue, since the queue's 5.13 row contains the
    phase table's row text. This repeated 5.6's mistake, and the re-read 5.6's retro asked for caught it. The e2e
    test's "no problems" check passed before the plan had loaded; only the run with the fix taken out showed it. The
    overlay, *Start*, the batch and `show` needed no change, since they match a row by its id or branch name.
  - *Worked:* the spike linked the app's own `styles.css`, so its four layouts looked like the card and were settled
    in one question. Merging `main` early (T5-19) and trialling each later merge kept every conflict to the roadmap.
  - *Durable:* none applied (maintainer).
- **Deferred:** the manual check → T5-21 (Phase 5 Tasks).
- **Deviations:**
  ```yaml
  - action: add
    target: Phase 5 Tasks
    change: T5-21, run 5.15's manual check on main with the real claude
    rationale: deferred by the maintainer until after the merge
  ```
- **Next hint:** after the merge, 5.12 brings `main` in (keep-both in `canopy-format.ts`), and T5-21 runs in
  `canopy-e1/`.
