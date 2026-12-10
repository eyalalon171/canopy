---
sprint: "5.13"
phase: 5
title: More than one plan in a repo
status: planned
planned: 2026-12-10
opened:
closed:
branch: sprint-5.13-plans-several
base:
depends_on: ["5.7"]
touches:
  - src/shared/plan.ts
  - src/main/plans/
  - src/main/repo-store.ts
  - src/main/api/tools.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/renderer/src/PlansView.tsx
  - src/renderer/src/plans-view.ts
  - src/renderer/src/PlanSourceField.tsx
  - src/renderer/src/PlanStartMenu.tsx
  - src/renderer/src/IssuesSection.tsx
  - src/renderer/src/SettingsView.tsx
  - e2e/plans.spec.ts
  - plugin/reference/conventions.md
  - plugin/skills/
  - docs/plan-format.md
  - docs/adr/
  - docs/guide.md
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

## Plan

- [ ] **P1 The format** (`docs/plan-format.md`, ADR 0018 amended): a repo may keep several roadmaps; each beyond the
  first has a key (lowercase letters and digits, starting with a letter, at most 10, unique in the repo). Its items'
  ids are written bare in its own file and carry the key elsewhere, as `<key>-<id>`: `ops-1.2`, `ops-T1-3`. Its
  branches are `sprint-<key>-<id>-<slug>` and `task-<key>-t<id>-<slug>`. A branch ties to the plan its key names, and
  a branch with no key to the first plan. The exact spelling is confirmed at `/sprint-start` against the branches and
  names in use.
- [ ] **P2 *Plan source*:** a list of paths, each a roadmap in the format, the first with no key and each other with
  its key, all checked in main (inside the repo, keys valid and unique). A repo saved with one path reads as before,
  and the data file's version follows ADR 0008. When more than one tracked file on the default branch has the
  format's *Phase overview* and *Execution queue* headings, the repo's page offers each, as it offers the default
  path today (ADR 0013 amended for that read).
- [ ] **P3 *Plans*:** each plan under the repo, labelled by its file (and key), each with its own phases, queue, open
  tasks, Deferred and Changelog, and each open branch's changes over the plan its branch ties to. A problem row
  names its file and line, as now.
- [ ] **P4 Start:** *Start* on a row of a keyed plan makes the branch and folder from the keyed id, names the session
  `<repo>-<key>-<id>` (5.11's names), and types the start command with the keyed id (`/canopy:sprint-start ops-1.2`).
  *Issues*' *Add to plan* asks which plan when there are several.
- [ ] **P5 The session API:** `repos` gives each repo's plan sources with their keys; `plan` gives every plan of the
  repo, each with its file and key; `sessions`' plan item carries the key.
- [ ] **P6 The workflow plugin** (`plugin/reference/conventions.md` and the skills that read the roadmap): they find
  the repo's plans (Canopy's `repos` tool inside Canopy, else the repo's own conventions), act on the plan an item's
  key names, and ask which plan when adding a new item to a repo with several. `/canopy:plan-init` still drafts the
  first plan only (T5-15, now on `main`).
- [ ] **P7 Docs:** `docs/guide.md`'s *Plans* section; ADR 0018 and ADR 0013 amended; a note on #53 when it closes.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and `pnpm ci:report` on the sprint PR
- [ ] Unit: the parser and overlay with two plans that both have a sprint `1.2` and a task `T1-3`: each read in its
  own plan; a keyed branch's rows over the keyed plan only; a problem row naming its file; a repo saved with one path
  read unchanged; *Plan source*'s refusals (a path outside the repo, a bad or repeated key)
- [ ] Unit: P4's names, branches and typed commands for a keyed item and a bare one
- [ ] e2e (`e2e/plans.spec.ts`): a repo with two roadmaps shows both under the repo, each with its sprints; *Start*
  on the second plan's `1.2` makes `sprint-ops-1.2-…` with its command typed; the first plan's `1.2` is untouched;
  the `plan` tool answers with both

### Manual verification
- [ ] In the dev Canopy with `CANOPY_USER_DATA_DIR` set to a temporary folder, beside the maintainer's own (the steps
  are given at the close), in a throwaway repo with two roadmaps and the plugin on, carrying this branch's plugin
  (`CLAUDE.md`, sprint 5.5 retro): the repo's page offers both files; *Plans* shows both; `/canopy:task add` asks
  which plan, and the row shows in that plan within 2 s; *Start* on the second plan's sprint opens its session with
  the keyed command, and the sprint starts.

## Parallel work

- **Beside 5.11 and 5.14, merged after both** (maintainer, 2026-12-10; first planned after 5.12): all three edit
  `src/main/api/tools.ts`, `index.ts`, `src/shared/api.ts` and `src/preload/index.ts`, each its own block. 5.14 names
  sessions in worktrees (`<repo>-<id>`), and P4 adds the key to those names once 5.14 is on `main`. 5.12 comes after
  this sprint and reads each sprint file's `touches` through the format this one amends.
- **It depends on 5.7**, merged on 2026-12-10, which changed the plan format itself (`docs/plan-format.md`,
  `src/main/plans/canopy-format.ts`, `src/main/plans/source.ts`, `src/shared/plan.ts`; its *merges after* and
  `depends_on`): P1 amends the format as 5.7 left it, and 5.7's batch, which reads `depends_on` from sprint files,
  learns keyed ids here.

## Open questions

- **The spelling of a keyed id** (P1): `ops-1.2` or `ops:1.2`, checked at the start against branch-name rules and
  the skills' arguments.
- **Where detection looks** (P2): every tracked Markdown file (`git grep` on the default branch), or `docs/` only.

## Log

- 2026-12-10 — planned; seed: #53; a key per extra plan and the plugin in the same sprint (maintainer)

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
