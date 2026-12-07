---
sprint: "5.1"
phase: 5
title: Plans view
status: closed
planned: 2026-12-07
opened: 2026-12-07
closed: 2026-12-07
branch: sprint-5.1-plans-view
base: main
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
  - e2e/app.ts
  - e2e/plans.spec.ts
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

- [x] **P1** **Placement, from a spike.** A static HTML page with a switcher shows the brief's three candidates
  with this repo's real plan as data:
  - a *Plans* view for all repos beside *Usage*;
  - a *Plan* tab in each session;
  - a panel on the repo's row.

  It also shows how a branch's overlay row looks. It's rendered to screenshots with Playwright's Chromium. The
  maintainer picks; the Log records the choice and its screenshots' names. P7 builds the choice. *Chosen
  2026-12-07: a* Plans *view beside* Usage *(Log).*
- [x] **P2** **The format, written down.** `docs/plan-format.md` names everything Canopy reads, and says what is
  free house style:
  - the sections: Phase overview, Execution queue, per-phase sprint and Tasks tables, Deferred, Changelog;
  - the column headers it needs;
  - the status marks (⚪ 🟡 🟢 ⏸ ✖) and what follows them (`🟢 sprint 2.4`);
  - task ids `T<phase>-<n>` and sprint ids `<phase>.<n>`;
  - sprint file paths and their Plan checkboxes and Log;
  - sprint branch names `sprint-<phase>.<n>-<slug>`, and task branch names `task-t<phase>-<n>-<slug>`.

  ADR 0018 records the format and the plan source interface. This repo's `docs/roadmap.md` and sprint files conform;
  any row that doesn't is fixed in this sprint.
- [x] **P3** **The parser.** In main, plain functions turn a roadmap's text into a plan:
  - phases;
  - the queue's sprints with status and file;
  - each phase's tasks;
  - Deferred items with triggers;
  - Changelog entries;
  - a list of problems, each with its line.

  A sprint file's text gives its Plan's boxes ticked out of total and its last Log entry. Tables are read by header
  name; unknown columns are ignored. A row that can't be read becomes a problem, and every other row is still read.
  It sits behind a `PlanSource` interface, whose only implementation is the Canopy format.
- [x] **P4** **Plan source, per repo.** The repo's page in Settings has *Plan source*: *None* (the default) or
  *Canopy format* with a path (default `docs/roadmap.md`).
  - The path is checked in main as ADR 0013 checks paths: relative, no `..`, inside the repo.
  - When a repo is added, or its page opens, main reads only the default path's headings. If they're the format's,
    the page offers to turn the source on.
  - No other plan file is read while the source is *None*.
  - Saved in `repos.json` (a new version, older files read as *None*); ADR 0015 and ADR 0008 are noted.
- [x] **P5** **Every open branch.** For a repo with a source on, main reads the plan of:
  - **each folder Canopy knows** (the repo's folder and its added worktrees): the file in the folder, watched, so
    an edit there shows in the view within 2 s;
  - **each other local branch not merged into the default branch** (as ADR 0009 finds it; `git branch
    --no-merged`, settled at opening): with
    `git show <branch>:<path>` for the roadmap and the sprint files it names. These are re-read when the window
    gains focus and every 10 s while it has it.

  Nothing is fetched. Reads follow ADR 0013's rules: git's redirecting variables dropped, `GIT_OPTIONAL_LOCKS=0`, a
  path only inside a revision spec, links never followed, 1 MB per file. ADR 0013 is amended for these reads.
- [x] **P6** **Overlays.** The base is the default branch's plan: its folder's live copy when it's checked out
  somewhere Canopy knows, its committed copy otherwise.
  - Each row an open branch changed or added is shown as that branch has it, tagged with the branch. Rows are
    matched by sprint id, task id, phase number or Deferred item.
  - A row two branches changed differently shows both.
  - A row a branch deleted shows struck through, tagged.
- [x] **P7** **The view.** A *Plans* button above *Usage* in the sidebar opens the view over the session pane, as
  *Usage* does, one of the three at a time, with a tab per repo (P1's choice). Per repo with a source on:
  - **Phases**, with status and *Done when*.
  - **Sprints** in queue order with status and branch, and a mark when a session runs on that branch. Done sprints
    are collapsed.
  - **Open tasks:** neither done nor dropped, with their next step, and the same branch and session marks when a
    task branch is open for one.
  - **Each open sprint's progress** (boxes ticked out of total, last Log entry).
  - **Deferred items** with their triggers.
  - **The last five Changelog entries.**
  - **Problems**, each with the file and line ("couldn't read row N"), on top.

  A repo with the source off isn't listed, and one whose file is missing says so. Nothing in the view writes.
- [x] **P8** **Named calls.** The window names a repo, never a folder, branch or path:
  - `CanopyApi.plans()` returns every repo's parsed plan with its overlays;
  - an event fires when one changes;
  - `setSetting`-style calls set *Plan source*, checked in main (ADR 0007).

  The window reads no file.

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR; `pnpm ci:local` before CI runs *(local, and
  [CI on #25](https://github.com/eyalalon171/canopy/pull/25), 2026-12-07)*
- [x] Unit, parser: this repo's `docs/roadmap.md` and every sprint file, copied as a fixture at the sprint's
  opening, parse with no problems. A row broken by hand gives one problem with its line, and the rest still parses.
  Unknown columns are ignored.
- [x] Unit, overlays: a changed, an added, a deleted row, and one row changed by two branches
- [x] Main, against real git (`test-git.ts`): unmerged branches are listed and read with `git show`, merged ones
  skipped, nothing fetched; a path with `..` or a link is refused
- [x] e2e: a repo whose plan source is on shows its plan. An edit to the file in its folder shows within 2 s. A
  branch with a changed task shows the overlay, tagged. A repo with the source off shows nothing.
- [x] Main, the service (`service.test.ts`, real git), added at the close for the brief's step-1 criterion: a commit
  on a branch no folder has checked out shows at the next read, within 10 s while the window has focus, and none
  while it's blurred; an edit to a live file is read again at the next check

### Manual verification
- [x] The maintainer turns *Plan source* on for this repo and sees its plan match `docs/roadmap.md`, and any open
  sprint branch's rows over it
- [ ] With a Claude session editing the roadmap in a worktree, the view follows the edit without a commit — not run
  by hand: no unmerged branch existed on `main`; left to daily use (maintainer, 2026-12-07)
- [x] Switch to another session and back, and open and leave *Settings* and *Usage*: the view keeps its place

*Postponed by the maintainer (2026-12-07) until this work is on `main`: they run the manual checks of every sprint
open in parallel together from there (Log). Deferred to T5-1.*

## Parallel work

Runs in its own worktree (`canopy-5.1`) beside six others, all cut from `main` at `a40e8c6`, none with a sprint file
yet. Each edits only its own roadmap rows. Suggested merge order (coordinating session): T2-11 → T4-3 → T2-16 →
1.6 → 2.9 → **5.1** → 2.10.

- **2.10 session-tabs** (`canopy-2.10`) waited on P1's choice, now in the Log: the plan is a view beside *Usage*,
  not a session tab, so 2.10's tabs are its own. It merges after 5.1.
- **2.9 terminal-links** (`canopy-2.9`) also adds `CanopyApi` calls: in `src/shared/api.ts`, `src/preload/` and
  `src/main/index.ts` 5.1 keeps its calls in a block of their own, and the second to merge resolves. ADR numbers:
  5.1 takes 0018, 2.9 0019.
- **1.6 lights-agents** (`canopy-1.6`) owns `e2e/fake-agent/`; 5.1 doesn't touch it. 5.1 owns `e2e/app.ts`'s launch
  helpers, and its e2e tests go in a new `e2e/plans.spec.ts`, not `canopy.spec.ts`.
- **5.1 owns the sidebar's new button and the view's placement in `App.tsx`**; others stay out of that part.
- **T2-11, T2-16, T4-3** touch none of 5.1's files beyond their own roadmap rows.
- **`e2e/canopy.spec.ts`**: 5.1 changes only two assertions there, the saved `repos.json` now at version 4 with each
  repo's `plan` (the restart test and the worktrees test). A sprint that also checks `repos.json` there takes them.
- 5.1 sets Phase 5 🟡. The maintainer's own Canopy runs `pnpm dev` from the main checkout, so every launch here uses
  `CANOPY_USER_DATA_DIR` set to a temporary folder and no `ELECTRON_RENDERER_URL`.

## Log

- 2026-12-07 — planned; seed: [plans design brief](../../research/briefs/plans-design-brief.md)
- 2026-12-07 — opened (planned 2026-12-07), in worktree `canopy-5.1`. Re-checked with the maintainer: the Plan
  stands, plus **task branches** (`task-t<phase>-<n>-<slug>`, added by `/worktree` the same day): P2's format names
  them, and P7 marks a task's branch and session as it does a sprint's. **Open branches** (the open question) are
  local branches not merged into the default branch (`git branch --no-merged`), as recommended. A squash-merged
  branch keeps showing until it's deleted, and squash-aware detection stays with Phase 3.
- 2026-12-07 — **P1 placement: A, a *Plans* view beside *Usage*** (maintainer). The spike was a static page with a
  switcher (scratchpad, not kept), with this repo's roadmap on `main` as data and illustrative overlays from the
  open worktrees' branches, rendered with Playwright's cached Chromium to `placement-A.png`, `placement-A-full.png`,
  `placement-B.png` and `placement-C.png`. The choice: a *Plans* button above *Usage* in the sidebar, the view over
  the session pane as *Usage* is, a tab per repo (a repo with no source greyed). Inside it, a problems bar, the
  phases as a row of cards, then sprints and open tasks on the left, open sprints' progress, Deferred and the last
  five Changelog entries on the right. Overlay rows: a purple left edge and a tag naming the branch (`+` added, `~`
  changed, `−` deleted and struck through), one row per branch when two disagree. Why A: it shows every repo with
  or without an open session, has the full width, gives 5.2's *start from an item* its place, and leaves the session
  tabs to 2.10. B and C weren't taken: B needs a session open to see a repo's plan and adds a tab in 2.10's area; C
  pushes sessions down and ends in A's view anyway.
- 2026-12-07 — **P2–P8 built.** Notes for review:
  - **Branches are measured against their merge base** (ADR 0018). The Plan says "each row an open branch changed";
    comparing with `main` as it is now would make every older branch seem to undo what `main` did since (a task
    finished on `main` showing as reopened). So each branch's plan is compared with the plan at its merge base, read
    from that commit and kept, since a commit's plan never changes.
  - **A row a branch made unreadable is a problem, not a deletion.** The look check found a broken row on a branch
    shown struck through as "deleted"; a problem now keeps the row's cells, and the overlay skips the deletion.
  - **Live files are checked every second by size and time**, not with `fs.watch`: editors and Claude replace files
    by renaming, which a file watcher loses, and a few `stat`s a second per known folder cost nothing.
  - **A repo with the source off isn't listed** (P7), not greyed as in the spike; with none on, the view says so and
    opens *Settings*. The view stays mounted once opened and is only hidden, so it keeps its repo, scroll and folded
    sprints across sessions, *Settings* and *Usage*. Starting a session leaves it open, as *Usage* does.
  - **The read was 0.8 s for this repo's plan on four branches**, one sprint file at a time; reading them together
    and listing each folder at a commit once brought it to 0.2 s.
  - **This repo, read-only, across its seven open branches and worktrees today: no problems.** The overlays were what
    the other sessions are doing: 1.6 and 2.9 added to the queue, T2-16 and T4-3 changed on their task branches,
    each branch's Changelog entry added.
  - **Parallel work:** the API is one block at the end of `CanopyApi` and of `CHANNELS` (`// Plans (sprint 5.1)`), and
    the preload's likewise; the IPC handlers live in `src/main/plans/ipc.ts`, so `src/main/index.ts` gains only an
    import block, `registerPlans` after `registerIpc`, focus listeners and the add-repo offer in `pickRepo`.
  - ADR 0018 and ADR 0013's amendment are **Proposed**, waiting on the maintainer.
- 2026-12-07 — `pnpm ci:local` passes: 464 unit tests, and 16 end-to-end tests with `e2e/plans.spec.ts`. The first
  run failed on three tests that checked `repos.json`'s exact shape (`repos.test.ts`, and two in `canopy.spec.ts`),
  which now expect version 4 and `plan`.
- 2026-12-07 — From the coordinating session: the queue numbers are settled, 5.1 staying #18 (1.6 #19, 2.9 #20, 2.10
  #21), and 2.10 has started. `main` moved to `af7bd05` (T2-11, T2-16 with a *Wrap long lines* setting in `api.ts`,
  `settings-store.ts` and *Settings* → *Terminal*, and T4-3); it comes in at the close. The likely overlaps are
  `api.ts` and `SettingsView.tsx`, in different blocks from 5.1's.
- 2026-12-07 — **The maintainer accepted ADR 0018 and ADR 0013's 5.1 amendment.** They postponed the manual checks
  until this work is on `main`, to run them for every sprint open in parallel together. The build is committed in
  logical commits per area.
- 2026-12-07 — **Close.** `main` brought in (`6119b71`: T2-11, T2-16, T4-3, sprints 1.6 and 2.9). The conflicts were
  the ones the parallel-work notes expected: the appended API blocks in `api.ts`, the preload and `main/index.ts`
  (2.9's calls first, then 5.1's), ADR 0015's notes, ADR README's rows, and the roadmap's queue and Changelog; each
  kept both sides. `main` still writes `repos.json` version 3, so 5.1's version 4 stands. `pnpm ci:local` passes. The
  brief's step-1 criterion "a commit on a branch not checked out anywhere shows within 10 s while focused" had no
  test; `service.test.ts` adds one against real git. The README gains a *Plans* bullet, and the brief dated notes on
  decisions 6 (the merge base) and 8 (the placement).
- 2026-12-07 — **Manual checks on `main`** (maintainer, T5-1): the plan matches `docs/roadmap.md` and the view keeps
  its place. A branch's rows over main's and the live follow of a worktree's edit were not run by hand, since no
  unmerged branch existed; left to daily use.

## Close

- **Outcome:** A *Plans* button above *Usage* opens a view of every repo whose *Plan source* is on: its phases, its
  sprints with the done ones folded, open tasks, open sprints' progress, Deferred and the last Changelog entries. Each
  open branch's and worktree's edits show as tagged rows over the default branch's, measured from their merge base,
  live for folders Canopy knows. Main reads everything (`src/main/plans/`); the window gets one named call per need
  (`plans`, `onPlans`, `setPlanSource`, `suggestPlan`). The format is public in `docs/plan-format.md`; *Settings* →
  repo → *Plan* turns it on, and adding a repo whose roadmap has the format offers to. `repos.json` is version 4.
- **Tests:** `pnpm ci:local` passes after bringing `main` in (511 unit tests, 20 e2e, `e2e/plans.spec.ts` with 1.6's,
  2.9's and T2-16's specs). New: `canopy-format.test.ts` (this repo's roadmap and 17 sprint files as a fixture),
  `overlay.test.ts`, `read.test.ts` and `service.test.ts` against real git, `plans-view.test.ts`,
  `e2e/plans.spec.ts`. CI on [#25](https://github.com/eyalalon171/canopy/pull/25) passed on `79cefec`, macOS and
  Ubuntu ([run](https://github.com/eyalalon171/canopy/actions/runs/47797815826)).
- **Manual verification:** the build was looked at in the hidden window with screenshots, and read this repo's own
  plan across its seven open branches and worktrees with no problems (Log). The maintainer's checks are deferred until
  5.1 and the sprints beside it are on `main` (T5-1).
- **ADRs written:** 0018 (Canopy's plan format, and plan sources), accepted; 0013 amended (a repo's plan), accepted;
  notes in 0008 (`repos.json` version 4) and 0015 (*Plan source* per repo).
- **Retro:**
  - Surprise: comparing a branch with `main` as it is now would make every older branch seem to undo what `main` did
    since, so overlays are measured from each branch's merge base (ADR 0018; the brief's decision 6 has a dated note).
  - Durable, applied: `/sprint-plan` puts each of the brief's pre-registered criteria for the step in Testing;
    `/worktree`'s shared-files table says each branch adds its API calls in a block of its own, and the second to
    merge keeps both.
  - What went well: the parallel-work notes held, and the merge with five branches conflicted only where expected.
- **Deferred:**
  - The maintainer's manual checks → T5-1 (Phase 5 Tasks).
- **Deviations:**
  ```yaml
  - action: reshape
    target: 5.1 plans-view
    change: 🟢; Phase 5 stays 🟡 for 5.2–5.4
    rationale: plan done; ADR 0018 accepted
  - action: add
    target: T5-1
    change: 5.1's manual checks, ⚪
    rationale: deferred to test with the parallel sprints on main (maintainer)
  ```
- **Next hint:** T5-1 with T2-19 once 2.10 is on `main` too; 5.2 starts sessions from the view's rows
  (`data-sprint`, `data-task`), whose sprint and task branch names the format already gives.
