---
sprint: "5.13"
phase: 5
title: More than one plan in a repo
status: closed
planned: 2026-12-10
opened: 2026-12-10
closed: 2026-12-11
branch: sprint-5.13-plans-several
base: main
depends_on: ["5.7"]
touches:
  - src/shared/plan.ts
  - src/main/plans/
  - src/main/repo-store.ts
  - src/main/batch/rule.ts
  - src/main/batch/service.ts
  - src/main/batch/ipc.ts
  - src/main/api/tools.ts
  - src/main/api/session-api.ts
  - src/main/worktree-sessions.ts
  - src/main/api/action-tools.ts
  - e2e/fake-agent/mcp-call.ts
  - src/main/issues/add.ts
  - src/shared/start.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/renderer/src/PlansView.tsx
  - src/renderer/src/plans-view.ts
  - src/renderer/src/PlanSourceField.tsx
  - src/renderer/src/PlanStartMenu.tsx
  - src/renderer/src/SettingsView.tsx
  - src/renderer/src/MorePlansField.tsx
  - src/renderer/src/App.tsx
  - src/renderer/src/styles.css
  - e2e/plans.spec.ts
  - plugin/reference/conventions.md
  - plugin/skills/
  - docs/plan-format.md
  - docs/adr/
  - docs/guide.md
  - docs/research/briefs/plans-design-brief.md
  - CLAUDE.md
  - README.md
issues: [53]
---

# Sprint 5.13 — More than one plan in a repo

- **Phase:** 5 — Plans
- **Artifact:** a repo's *Plan source* takes several roadmaps. *Plans* shows each under the repo with its own
  phases, queue, tasks, Deferred, Changelog and branch changes. Items of a second plan carry its key, so their ids,
  branches and session names don't collide with the first's. *Start*, the session API and the workflow plugin work
  with every plan.
- **Goal:** a repo that keeps a product roadmap and an operations plan side by side sees and works both in Canopy.
- **Seed:** [#53](https://github.com/eyalalon171/canopy/issues/53); ADR 0018 (the plan format).

### Decisions at planning (maintainer, 2026-12-10)

- **A key per extra plan:** the first plan keeps bare ids. Each other plan has a short key, set beside its path in
  *Plan source*, that its items carry wherever an id names them: branches, session names, typed commands and the API.
  The plan format and ADR 0018 are amended.
- **The workflow plugin learns several plans in this sprint,** so Canopy never shows a plan its skills can't edit.
  This repo's own `.claude/commands/` keep one roadmap and don't change (`CLAUDE.md` → *Where things go*: weighed,
  and this repo has one plan).
- **Order:** after 5.12, before Phase 7 (Fly). Moved ahead of 5.12 (maintainer, 2026-12-10): run beside 5.11 and
  5.14, and merged after both (`merge_after` at `/sprint-start`); 5.12 waits for 5.11's card menu.

### Decisions at the opening (maintainer, 2026-12-10)

- **A keyed id is `<key>-<id>`** (`ops-1.2`, `ops-T1-3`): `git check-ref-format --branch` refuses `sprint-ops:1.2-x`
  and takes `sprint-ops-1.2-x` and `task-ops-t1-3-x`, so `:` can't reach a branch name.
- **Where detection looks is the repo's choice:** the whole repo's tracked Markdown (the default), `docs/` only, or a
  folder the user names, set on the repo's page beside *Plan source*.
- **`depends_on:` names sprints of its own plan only.** A bare id in a plan's sprint file is that plan's; a
  dependency across plans is Deferred (the first plan has no key to be named by).
- **P3's layout comes from a spike**: a static page with three or four variants, rendered to screenshots, picked by
  the maintainer before the view's code.
- **P3's spike chose B, a tab per plan** (maintainer, 2026-12-10): a second row of tabs under the repo, one plan at a
  time, each laid out as today, shown only when the repo has more than one plan. Inside a keyed plan's view its ids
  are bare, as in its file; its tab names the key, and its branch names are keyed. Against A (stacked: a long first
  plan buries the second), C (folds) and D (one merged view with keyed ids). The mockup was the real view's HTML,
  captured from the hidden built app, in the scratchpad.

## Plan

- [x] **P1 The format** (`docs/plan-format.md`, ADR 0018 amended): a repo may keep several roadmaps; each beyond the
  first has a key (lowercase letters and digits, starting with a letter, at most 10, unique in the repo). Its items'
  ids are written bare in its own file and carry the key elsewhere, as `<key>-<id>`: `ops-1.2`, `ops-T1-3`. Its
  branches are `sprint-<key>-<id>-<slug>` and `task-<key>-t<id>-<slug>`. A branch ties to the plan its key names, and
  a branch with no key to the first plan. A key of the form `t<digits>` is refused, so a keyed task branch never reads
  like a bare one (`task-t1-t1-3-…`). A sprint file's `depends_on:` names sprints of its own plan, and Canopy's batch
  (5.7, `src/main/batch/rule.ts`) ties a keyed branch to its keyed item.
- [x] **P2 *Plan source*:** a list of paths, each a roadmap in the format, the first with no key and each other with
  its key, all checked in main (inside the repo, keys valid and unique). A repo saved with one path reads as before,
  and the data file's version follows ADR 0008. When more than one tracked file on the default branch has the
  format's *Phase overview* and *Execution queue* headings, the repo's page offers each, as it offers the default
  path today. Where it looks is the repo's choice, beside *Plan source*: every tracked `*.md` (the default), `docs/`
  only, or a folder inside the repo the user names, checked in main as a plan path is. One `git grep` on the default
  branch, capped (ADR 0013 amended for that read; ADR 0015 noted for the setting).
- [x] **P3 *Plans*:** from a spike of three or four layouts, picked by the maintainer before the view's code: each plan under the repo, labelled by its file (and key), each with its own phases, queue, open
  tasks, Deferred and Changelog, and each open branch's changes over the plan its branch ties to. A problem row
  names its file and line, as now.
- [x] **P4 Start:** *Start* on a row of a keyed plan makes the branch and folder from the keyed id, names the session
  `<repo>-<key>-<id>` (5.11's names), and types the start command with the keyed id (`/canopy:sprint-start ops-1.2`).
  *Issues*' *Add to plan* asks which plan when there are several.
- [x] **P5 The session API:** `repos` gives each repo's plan sources with their keys; `plan` gives every plan of the
  repo, each with its file and key; `sessions`' plan item carries the key.
- [x] **P6 The workflow plugin** (`plugin/reference/conventions.md` and the skills that read the roadmap): they find
  the repo's plans (Canopy's `repos` tool inside Canopy, else the repo's own conventions), act on the plan an item's
  key names, and ask which plan when adding a new item to a repo with several. `/canopy:plan-init` still drafts the
  first plan only (T5-15, now on `main`).
- [x] **P7 Docs:** `docs/guide.md`'s *Plans* section; ADR 0018 and ADR 0013 amended; a note on #53 when it closes.

## Testing

### Automated tests
- [x] `pnpm check` passes locally, and `pnpm ci:report` on the sprint PR
- [x] Unit: the parser and overlay with two plans that both have a sprint `1.2` and a task `T1-3`: each read in its
  own plan; a keyed branch's rows over the keyed plan only; a problem row naming its file; a repo saved with one path
  read unchanged; *Plan source*'s refusals (a path outside the repo, a bad, repeated or `t<digits>` key); detection
  in each of the three scopes, and a folder outside the repo refused
- [x] Unit: the batch's `itemOf` ties `sprint-ops-1.2-…` and `task-ops-t1-3-…` to `ops-1.2` and `ops-T1-3`, and a
  bare branch to the first plan as before
- [x] Unit: P4's names, branches and typed commands for a keyed item and a bare one
- [x] e2e (`e2e/plans.spec.ts`): a repo with two roadmaps shows both under the repo, each with its sprints; *Start*
  on the second plan's `1.2` makes `sprint-ops-1.2-…` with its command typed; the first plan's `1.2` is untouched;
  the `plan` tool answers with both

### Manual verification
- [x] *(Deferred to after the merge, maintainer, 2026-12-11)* In the dev Canopy with `CANOPY_USER_DATA_DIR` set to a temporary folder, beside the maintainer's own (the steps
  are given at the close), in a throwaway repo with two roadmaps and the plugin on, carrying this branch's plugin
  (`CLAUDE.md`, sprint 5.5 retro): the repo's page offers both files; *Plans* shows both; `/canopy:task add` asks
  which plan, and the row shows in that plan within 2 s; *Start* on the second plan's sprint opens its session with
  the keyed command, and the sprint starts.
  Passed on `main` (2026-12-11, maintainer), in a dev Canopy from `main` with its own data folder, beside the packaged one, in `canopy-e1/plans-several`: both
  roadmaps offered and shown; `/canopy:task add` asked which plan and the row showed in the ops plan; *Start* on ops
  sprint 1.2 gave `plans-several-ops-1.2` on `sprint-ops-1.2-restore-drill` with the keyed command, and the sprint
  started from the ops plan's file

## Parallel work

- **Beside 5.11 and 5.14, merged after both** (maintainer, 2026-12-10; first planned after 5.12): all three edit
  `src/main/api/tools.ts`, `index.ts`, `src/shared/api.ts` and `src/preload/index.ts`, each its own block. 5.14 names
  sessions in worktrees (`<repo>-<id>`), and P4 adds the key to those names once 5.14 is on `main`. 5.12 comes after
  this sprint and reads each sprint file's `touches` through the format this one amends. **This session's Canopy
  offers no `merge_after` tool** (only `message`, `plan`, `repos`, `sessions`), so the order is declared here: this
  branch merges after `sprint-5.11-session-actions` and `sprint-5.14-session-names` (shared: `tools.ts`, `index.ts`,
  `src/shared/api.ts`, `src/preload/index.ts`; with 5.14, `src/main/plans/start.ts`, `SettingsView.tsx` and
  `src/main/repo-store.ts`, where 5.14 keeps a new per-repo setting in `repos.json`; each keeps its own block, and
  this branch keeps theirs when it brings `main` in). The maintainer's Canopy (0.4.0) predates 5.7, so no session has
  `merge_after`: **this branch merges after 5.11 and 5.14**, and before asking the maintainer for the merge, the
  close checks with the coordinating session that both are on `main`. 5.14 also reads each repo's worktrees every
  10 s in `src/main/repos.ts`, which this sprint doesn't edit.
- **Beside T5-16** (`/worktree`'s per-worktree check), which merges first: P6 edits `plugin/skills/worktree/`, which
  reads the roadmap, as T5-16 and 5.14 do.
- **Tests:** 5.11's and 5.14's specs aren't written yet; P4 changes `start.ts`'s names only for a keyed item, so a
  bare id's names, which theirs would drive, stay as they are. Checked again when each merges.
- **It depends on 5.7**, merged on 2026-12-10, which changed the plan format itself (`docs/plan-format.md`,
  `src/main/plans/canopy-format.ts`, `src/main/plans/source.ts`, `src/shared/plan.ts`; its *merges after* and
  `depends_on`): P1 amends the format as 5.7 left it, and 5.7's batch, which reads `depends_on` from sprint files,
  learns keyed ids here.

## Log

- 2026-12-10 — planned; seed: #53; a key per extra plan and the plugin in the same sprint (maintainer)
- 2026-12-10 — opened (planned 2026-12-10); `ops-1.2` from a `check-ref-format` trial; detection scope a per-repo
  choice, `depends_on` within its own plan, P3 from a spike (maintainer)
- 2026-12-10 — P1: `docs/plan-format.md` gains *Several plans*, ADR 0018 noted; the key's rule, keyed ids and
  branch names in `src/shared/plan.ts` (`planKeyProblem`, `keyedId`, `splitKeyedId`, `branchItem`), and the batch's
  `itemOf` names a keyed branch by its keyed item, which 5.14's worktree session names go through. `pnpm check` passed
- 2026-12-10 — P2: `repos.json` keeps the other plans (`morePlans`) and *Look for plans in* (`planSearch`) as
  optional fields at version 4, as 5.2, 5.3 and 5.8 added theirs, so a Canopy one sprint older still reads the file;
  each is checked in main and dropped on read when it doesn't check out. `findPlanFiles` is one `git grep
  --all-match` on the default branch's commit under a `:(glob)` pathspec. *Settings*: *Other plans* with each found
  roadmap offered beside a suggested key, *Add a plan*, *Look for plans in*. Looked at in the hidden built app with
  three roadmaps: the key box in an offer was unstyled, and a refusal's error outlived its offer; both fixed. ADRs
  0008, 0013 and 0015 noted. `pnpm check` and `e2e/plans.spec.ts` passed; P2's e2e steps join P3's spec
- 2026-12-10 — P3, from a spike of four layouts on the real view's HTML (B, a tab per plan; ids bare in a plan's
  view): `plans()` gives one `RepoPlan` per plan with its `path` and `key`, a repo's first first, so a caller taking
  a repo's first match still gets its first plan. A branch named for a keyed item overlays that plan only, a bare
  item's branch the first only, any other branch every plan it changed (`branchTiedTo`); a keyed plan's sprints get
  keyed branches. The batch reads a keyed sprint's `depends_on` in its own plan and names what it waits on keyed
  (`ops-1.1`); its test failed without that, as the reader's two-plan test did without the tie. *Start* is hidden on
  a keyed plan's rows until P4. A second row of tabs under the repo; `e2e/plans.spec.ts` gains the two-plan test
  (Settings' offers, the tabs, a keyed branch over its own plan only). Looked at in the hidden built app
- 2026-12-10 — `main` brought in (T5-16, T5-17, T5-18, the 7.1/7.2 plan): only the roadmap's Changelog conflicted,
  both kept.
- 2026-12-10 — P4: a plan item names its plan's key (`PlanItemRef.key`, checked in main as a key), and main looks for
  it only in that plan; its branch, folder (`<repo>-ops-1.2`), menu label, typed id (`/canopy:sprint-start ops-1.2`,
  `/canopy:task start ops-T1-3`) and session name (`canopy-ops-1.2`) are keyed, and a task's fallback prompt names its
  own plan's file. A row's sessions and its busy *Start* match on the key too. *Add to plan* asks in the session: the
  workflow's add step asks which plan (P6), and the fallback prompt names the plans and asks Claude to ask; the
  *Issues* section needed no change, so it left `touches`. The key test fails with `findItem`'s plan check taken out.
  `e2e/plans.spec.ts`' two-plan test starts the ops plan's 1.2 (`sprint-ops-1.2-restore-drill`, no `sprint-1.2-*`
  made). 5.14's worktree names come through `itemOf`, keyed since P1; checked once 5.14 is on `main`
- 2026-12-10 — `main` brought in again (5.11), no conflicts.
- 2026-12-10 — P5: `repos` lists a repo's other plans as `morePlans` (path and key), while its source is on. `plan`
  gives the repo's first plan, or the one its new `key` argument names, with its `path` and, for a repo with several,
  `plans`, every plan's file and key: one plan per answer rather than all at once, as this repo's own plan is already a
  long answer. A key the repo hasn't is refused with the keys it has. `sessions`' item carries its key. 5.11's `show`
  takes a keyed id (`ops-1.2`), checked against every plan's items, and *Plans* opens that plan's tab at the row; the
  e2e fails without the tab switch. `e2e/plans.spec.ts`' two-plan test calls all four from a second session, and the
  fake's `api` lines print keyed items, a plan's key and a repo's other plans
- 2026-12-10 — P6: `plugin/reference/conventions.md` gains *A repo with several plans*: finding them (Canopy's `repos`
  and `plan` tools, else the repo's own instructions, else one plan, asking when a search finds several), bare ids
  inside a plan's files and keyed ones outside, numbering per plan, keyed branches and folders, `depends_on` within
  its own plan, asking which plan for a new item, keyed commit prefixes. `sprint-start` and `sprint-plan` ask which
  plan and number within it; `task add` asks which plan; `task`, `sprint-resume`, `sprint-close` and `worktree` take a
  keyed id (a task's `task-<id in lower case>-*` is keyed as it stands); `plan-init` drafts the first plan only and
  says how a second is added. This repo's own `.claude/commands/` weighed (`CLAUDE.md`): it keeps one plan, so they
  stay as they are. The skills' behaviour is checked at the close, in the manual check's two-plan repo. One run of
  `pnpm check` timed out in `src/main/shells.test.ts` (a busy shell's poll, untouched here); it passed alone and on
  the rerun
- 2026-12-10 — P7: `docs/guide.md` gains *Several plans in a repo* (Settings' *Other plans* and *Look for plans in*,
  the tabs, keyed ids and branches, which branch shows where), and its *Issues*, *Starting from the plan* and session
  API sections say what a keyed plan changes. The plan format says which plan a branch named for no item shows over,
  and that a keyed plan's sprint file writes its `branch:` keyed. ADR 0018's note gains what the sprint settled (the
  tie rule, a tab per plan, the batch's `depends_on`, one plan per `plan` answer, the skills asking); ADR 0013's, that
  *Start* names an item by id and key, never a path. A line in the README. The note on #53 is left for the close, when
  the PR closes it
- 2026-12-11 — `main` brought in with 5.14 (#72): `src/main/repo-store.ts`' header and the roadmap's queue and
  Changelog conflicted, both sides kept. 5.14's worktree sessions come out keyed through `itemOf`
  (`canopy-ops-1.2`, now tested), but its `itemRefOf` put the keyed id in `id`, so a keyed worktree found no item and
  typed nothing: it now takes the bare id and key from `branchItem`, as *Start* names them; its new test fails on
  5.14's version. The full `pnpm e2e` passed (42), `e2e/plans.spec.ts` unchanged: a worktree *Start* makes already
  has its session, and those were named already
- 2026-12-11 — close: a reader test that a keyed plan's unreadable row names its own file, the one Testing item
  without one; `pnpm ci:local` passed; manual check deferred to after the merge; ADR 0021 and the plans brief noted;
  a `CLAUDE.md` line from the retro

## Close

- **Outcome:** a repo can keep several roadmaps in Canopy's format: the first as before, each other with a key
  (`ops`) set in *Plan source*, offered from a `git grep` of the default branch under the repo's *Look for plans in*.
  *Plans* shows a tab per plan; a keyed plan's items are `ops-1.2` outside its files, its branches
  `sprint-ops-1.2-…` and `task-ops-t1-3-…`, each overlaying its own plan. *Start* on a keyed row makes the keyed
  branch, folder, typed command and session name; the batch reads `depends_on` in its own plan; the session API's
  `repos`, `plan`, `sessions` and `show` know the keys; the workflow plugin's skills find the plans and ask which one
  for a new item. PR #73; `src/shared/plan.ts`, `src/main/plans/`,
  `src/renderer/src/PlansView.tsx`, `MorePlansField.tsx`, `plugin/reference/conventions.md`, `docs/plan-format.md`.
- **Tests:** `pnpm ci:local` passed (1025 unit, 42 e2e). Each fix was tested by taking it out: the batch's keyed
  `depends_on`, the reader's branch tie, `findItem`'s plan check, the *Plans* focus's tab switch and the worktree
  item's key each fail without it. `pnpm ci:report` on PR #73's head `35916e0`: `ci:local (macOS)` passed (4m17s, arm64) and
  `ci:local (Linux)` passed (1m38s, amd64 in Docker).
- **Manual verification:** deferred to after the merge (maintainer, 2026-12-11), in the maintainer's own Canopy, in a
  throwaway repo with two roadmaps already made under the e1 harness's `canopy-e1/plans-several`. Passed there on
  2026-12-11 (maintainer), in a dev Canopy from `main` with its own data folder, beside the packaged one.
- **ADRs written:** none new. Dated notes on 0018 (several plans; what the sprint settled), 0013 (the plan-file
  search; *Start* names an id and key), 0008 (repos.json's two optional fields), 0015 (*Look for plans in*) and 0021
  (the session API's keys); a note on the plans brief's decision 2.
- **Retro:**
  - *Surprised us:* 5.13 changed what a plan item's `id` means (bare, with a separate `key`) without changing its
    type, and 5.14, merged first, built items from a keyed id: no merge conflict, and only reading 5.14's code at the
    merge found a keyed worktree typing nothing (`edd1913`). The P3 spike settled the layout in one question again.
    `plan` answers one plan at a time rather than all, as one plan is already long.
  - *Durable:* a `CLAUDE.md` line under *Branches, worktrees and commits*: a change to what a shared type's fields
    mean greps every open branch for code that builds one, and names it in *Parallel work* (maintainer, applied).
- **Deferred:** the manual check, to after the merge (above). `src/main/shells.test.ts`' busy-shell poll timed out
  once under a full `pnpm check` and passed alone and on the rerun; not this sprint's, and not filed (maintainer).
- **Deviations:**
  ```yaml
  - action: none
    target:
    change:
    rationale: every Plan item shipped; the manual check runs after the merge
  ```
- **Next hint:** after the merge, run 5.13's manual check in `canopy-e1/plans-several`; next in the queue is 5.12.
