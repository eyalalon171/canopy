---
sprint: "5.1"
phase: 5
title: Plans view
status: planned
planned: 2026-12-07
opened:
closed:
branch: sprint-5.1-plans-view
base:
depends_on: []
touches:
  - src/main/plans/
  - src/main/repo-store.ts
  - src/main/index.ts
  - src/preload/
  - src/shared/api.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/PlansView.tsx
  - src/renderer/src/SettingsView.tsx
  - src/renderer/src/styles.css
  - e2e/
  - docs/plan-format.md
  - docs/adr/
  - docs/guide.md
  - docs/roadmap.md
  - CLAUDE.md
issues: []
---

# Sprint 5.1 — Plans view

- **Phase:** 5 — Plans
- **Artifact:**
  - A read-only view of each repo's plan: its phases, sprints, open tasks, open sprints' progress, Deferred pile and
    recent Changelog. Each open branch's changes show over the default branch's, tagged with the branch.
  - A documented plan format (`docs/plan-format.md`, ADR 0018) and a per-repo *Plan source* setting.
- **Goal:** see where every repo's plan stands, open sprint branches included, without opening `roadmap.md`.
- **Seed:** [plans design brief](../../research/briefs/plans-design-brief.md), decisions 1–8 and its accepted
  defaults.

## Plan

- [ ] **P1** **Placement, from a spike.** A static HTML page with a switcher shows the brief's three candidates
  with this repo's real plan as data:
  - a *Plans* view for all repos beside *Usage*;
  - a *Plan* tab in each session;
  - a panel on the repo's row.

  It also shows how a branch's overlay row looks. It's rendered to screenshots with Playwright's Chromium. The
  maintainer picks; the Log records the choice and its screenshots' names. P7 builds the choice.
- [ ] **P2** **The format, written down.** `docs/plan-format.md` names everything Canopy reads, and says what is
  free house style:
  - the sections: Phase overview, Execution queue, per-phase sprint and Tasks tables, Deferred, Changelog;
  - the column headers it needs;
  - the status marks (⚪ 🟡 🟢 ⏸ ✖) and what follows them (`🟢 sprint 2.4`);
  - task ids `T<phase>-<n>` and sprint ids `<phase>.<n>`;
  - sprint file paths and their Plan checkboxes and Log;
  - sprint branch names.

  ADR 0018 records the format and the plan source interface. This repo's `docs/roadmap.md` and sprint files conform;
  any row that doesn't is fixed in this sprint.
- [ ] **P3** **The parser.** In main, plain functions turn a roadmap's text into a plan:
  - phases;
  - the queue's sprints with status and file;
  - each phase's tasks;
  - Deferred items with triggers;
  - Changelog entries;
  - a list of problems, each with its line.

  A sprint file's text gives its Plan's boxes ticked out of total and its last Log entry. Tables are read by header
  name; unknown columns are ignored. A row that can't be read becomes a problem, and every other row is still read.
  It sits behind a `PlanSource` interface, whose only implementation is the Canopy format.
- [ ] **P4** **Plan source, per repo.** The repo's page in Settings has *Plan source*: *None* (the default) or
  *Canopy format* with a path (default `docs/roadmap.md`).
  - The path is checked in main as ADR 0013 checks paths: relative, no `..`, inside the repo.
  - When a repo is added, or its page opens, main reads only the default path's headings. If they're the format's,
    the page offers to turn the source on.
  - No other plan file is read while the source is *None*.
  - Saved in `repos.json` (a new version, older files read as *None*); ADR 0015 and ADR 0008 are noted.
- [ ] **P5** **Every open branch.** For a repo with a source on, main reads the plan of:
  - **each folder Canopy knows** (the repo's folder and its added worktrees): the file in the folder, watched, so
    an edit there shows in the view within 2 s;
  - **each other local branch not merged into the default branch** (as ADR 0009 finds it): with
    `git show <branch>:<path>` for the roadmap and the sprint files it names. These are re-read when the window
    gains focus and every 10 s while it has it.

  Nothing is fetched. Reads follow ADR 0013's rules: git's redirecting variables dropped, `GIT_OPTIONAL_LOCKS=0`, a
  path only inside a revision spec, links never followed, 1 MB per file. ADR 0013 is amended for these reads.
- [ ] **P6** **Overlays.** The base is the default branch's plan: its folder's live copy when it's checked out
  somewhere Canopy knows, its committed copy otherwise.
  - Each row an open branch changed or added is shown as that branch has it, tagged with the branch. Rows are
    matched by sprint id, task id, phase number or Deferred item.
  - A row two branches changed differently shows both.
  - A row a branch deleted shows struck through, tagged.
- [ ] **P7** **The view.** In P1's chosen place, per repo with a source on:
  - **Phases**, with status and *Done when*.
  - **Sprints** in queue order with status and branch, and a mark when a session runs on that branch. Done sprints
    are collapsed.
  - **Open tasks:** neither done nor dropped, with their next step.
  - **Each open sprint's progress** (boxes ticked out of total, last Log entry).
  - **Deferred items** with their triggers.
  - **The last five Changelog entries.**
  - **Problems**, each with the file and line ("couldn't read row N"), on top.

  A repo with the source off isn't listed, and one whose file is missing says so. Nothing in the view writes.
- [ ] **P8** **Named calls.** The window names a repo, never a folder, branch or path:
  - `CanopyApi.plans()` returns every repo's parsed plan with its overlays;
  - an event fires when one changes;
  - `setSetting`-style calls set *Plan source*, checked in main (ADR 0007).

  The window reads no file.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR; `pnpm ci:local` before CI runs
- [ ] Unit, parser: this repo's `docs/roadmap.md` and every sprint file, copied as a fixture at the sprint's
  opening, parse with no problems. A row broken by hand gives one problem with its line, and the rest still parses.
  Unknown columns are ignored.
- [ ] Unit, overlays: a changed, an added, a deleted row, and one row changed by two branches
- [ ] Main, against real git (`test-git.ts`): unmerged branches are listed and read with `git show`, merged ones
  skipped, nothing fetched; a path with `..` or a link is refused
- [ ] e2e: a repo whose plan source is on shows its plan. An edit to the file in its folder shows within 2 s. A
  branch with a changed task shows the overlay, tagged. A repo with the source off shows nothing.

### Manual verification
- [ ] The maintainer turns *Plan source* on for this repo and sees its plan match `docs/roadmap.md`, and any open
  sprint branch's rows over it
- [ ] With a Claude session editing the roadmap in a worktree, the view follows the edit without a commit
- [ ] Switch to another session and back, and open and leave *Settings* and *Usage*: the view keeps its place

## Open questions

- **Which branches count as open** (P5). Recommended: local branches with commits not in the default branch
  (`git branch --no-merged`). This repo's sprint PRs get a merge commit, so its merged branches drop out. A
  squash-merged branch would keep showing until it's deleted. Squash-aware detection belongs to Phase 3 (on hold),
  and asking GitHub would be a network call. Alternative: only branches named as the format's sprint branches.

## Log

- 2026-12-07 — planned; seed: [plans design brief](../../research/briefs/plans-design-brief.md)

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
