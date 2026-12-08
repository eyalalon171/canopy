---
sprint: "5.2"
phase: 5
title: Start from the plan
status: planned
planned: 2026-12-08
opened:
closed:
branch: sprint-5.2-start-from-plan
base:
depends_on: []
touches:
  - src/renderer/src/PlansView.tsx
  - src/renderer/src/plans-view.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/model.ts
  - src/renderer/src/SettingsView.tsx
  - src/renderer/src/styles.css
  - src/main/plans/
  - src/main/worktrees.ts
  - src/main/settings-store.ts
  - src/main/sessions.ts
  - src/shared/api.ts
  - src/preload/
  - e2e/plans.spec.ts
  - docs/adr/0009-creating-worktrees.md
  - docs/adr/0015-settings.md
  - docs/guide.md
issues: []
---

# Sprint 5.2 — Start from the plan

- **Phase:** 5 — Plans
- **Artifact:** in the *Plans* view, each sprint and open task row starts a session in one click: in a new worktree on
  the branch name the plan format gives it, in the repo's folder, or in the worktree already on that branch. The
  session's first prompt (`/sprint-start <id>` or a short task line) is typed and not sent.
- **Goal:** go from an item of the plan to a session working on it without retyping ids, branch names or prompts.
- **Seed:** the [plans brief](../../research/briefs/plans-design-brief.md), step 2 (decision 9); 5.1's Next hint:
  the view's rows carry `data-sprint` and `data-task`, and the format already names their branches.

## Plan

- [ ] **P1** A sprint row (planned, in progress or on hold, never done) and an open task row show a *Start* button on
  hover. A click starts a session in the item's default place (P3) with its prompt typed (P4). A row whose item
  already has a running session (on its branch, or started from it in this run) shows *Show session* instead, which
  selects that session and closes the view.
- [ ] **P2** A right-click on the same rows opens a menu of every place:
  - a new worktree on the format's branch name: `sprint-<phase>.<n>-<slug>` for a sprint,
    `task-t<phase>-<n>-<slug>` for a task, the slug from the item's title, editable before it's made (ADR 0009);
  - the repo's own folder;
  - the existing worktree already on that branch, when there is one (offered first, and the default then).

  A branch that exists with no worktree is checked out in the new worktree rather than cut again.
- [ ] **P3** **Defaults in Settings** (maintainer): app-wide, with a per-repo override, *Sprints start in* and
  *Tasks start in*, each *a new worktree* (the default for both), *the repo's folder* or *ask* (the P2 menu). ADR
  0015 amended.
- [ ] **P4** **The typed prompt** (brief, decision 9):
  - a sprint: `/sprint-start <id>`;
  - a task: `Work on T<phase>-<n>: <task>`.

  Typed once the session has started (T2-7's held keys), never sent: nothing runs until the user presses Enter.
- [ ] **P5** Starting from an item uses the same main-side calls as *New session* and its worktree (ADR 0009). The
  window names the repo and the item's id; main finds the item in the repo's plan again and derives the branch name
  and the prompt there, so nothing the window sends becomes a branch name or a typed command unchecked.
- [ ] **P6** The new session's row shows in the sidebar under its worktree, selected, with the view closed. The
  *Plans* row then shows *Show session* (P1).
- [ ] **P7** `docs/guide.md` describes starting from the plan and the two settings.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR (`pnpm ci:local` before marking it ready)
- [ ] Unit: the branch name from a sprint and from a task, with a slug from a title with spaces, punctuation and
  non-ASCII; the default place from the settings (app-wide, per repo, *ask*); the typed prompt per kind; main refuses
  an id that isn't in the repo's plan
- [ ] Unit (`worktrees.test.ts`, real git): a new worktree on a branch that doesn't exist, and on one that exists
  with no worktree
- [ ] e2e (`e2e/plans.spec.ts`, fake `claude`): from a sprint row to a session in a new worktree on its branch name
  with `/sprint-start <id>` typed and not submitted; from a task row the same with the task line; right-click lists
  the places; a row with a running session shows *Show session*, which selects it
- [ ] **Brief criterion (step 2):** from an item to a session with its prompt typed, in a new worktree, in two
  clicks and under 10 s (a timed e2e step, and the manual check below)

### Manual verification
- [ ] In this repo's *Plans* view, *Start* on a planned sprint: a worktree on `sprint-<id>-<slug>`, a session in it
  with `/sprint-start <id>` typed, within 10 s of the first click; Enter opens the sprint as `/sprint-start` does
- [ ] A task's *Start* with *Tasks start in* set to each of the three choices
- [ ] Switch to another session and back, and open and leave *Settings*: the view and its rows' *Show session*
  stay right

## Parallel work

Runs beside 2.11 session-cards, 2.13 chrome-spike, 5.3 workflow-plugin, T1-10 and T2-18, each in its own worktree.

- **With 2.11:** both change `App.tsx` and `api.ts`. 2.11 changes the sidebar's session rows; 5.2 changes how a
  session starts and the *Plans* view. Each adds its `CanopyApi` calls in a block of its own; the second to merge
  keeps both. 2.11 merges first.
- **With 5.3:** both add settings (`SettingsView.tsx`, `settings-store.ts`, ADR 0015): 5.2 the *start in* defaults,
  5.3 the workflow opt-in. Separate blocks; 5.2 merges first.
- **Tests:** 2.11 changes the sidebar's rows, which `e2e/plans.spec.ts`'s new steps select after a start (P6); the
  second to merge updates their selectors.

## Open questions

- **A new worktree has no dependencies installed** (Phase 3's setup script is on hold), unlike one made by
  `/worktree`. Leave it to Claude in the session (default), or does a sprint started this way need the setup script
  back?
- **The typed command in a repo using 5.3's plugin**, whose commands may need its namespace
  (`/<plugin>:sprint-start`): 5.3's trial says which form works; 5.2 types `/sprint-start` and 5.3 adjusts it.

## Log

- 2026-12-08 — planned; seed: the plans brief, step 2. Chosen in planning (maintainer): a hover *Start* plus a
  right-click menu; sprints and tasks start in a new worktree by default, each with a setting app-wide and per repo.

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
