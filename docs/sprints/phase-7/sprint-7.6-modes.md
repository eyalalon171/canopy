---
sprint: "7.6"
phase: 7
title: Modes — manual and semi-auto, chosen at a batch's confirmed start
status: planned
planned: 2026-12-13
opened:
closed:
branch: sprint-7.6-modes
base:
depends_on: ["5.24", "5.25"]
touches:
  - src/shared/modes.ts
  - src/shared/api.ts
  - src/shared/asks.ts
  - src/shared/batch.ts
  - src/preload/index.ts
  - src/main/settings-store.ts
  - src/main/batch/service.ts
  - src/main/batch/store.ts
  - src/main/asks/list.ts
  - src/main/asks/ipc.ts
  - src/main/asks/start-session.ts
  - src/main/asks/remove-worktree.ts
  - src/main/api/action-tools.ts
  - src/main/api/batch-tools.ts
  - src/main/api/protocol.ts
  - src/main/messages/center.ts
  - src/main/index.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/AskPanel.tsx
  - src/renderer/src/SettingsView.tsx
  - src/renderer/src/batch-view.ts
  - src/renderer/src/MessagesLog.tsx
  - src/renderer/src/styles.css
  - e2e/app.ts
  - e2e/modes.spec.ts
  - plugin/skills/batch/SKILL.md
  - docs/workflow.md
  - docs/adr/0005-worktree-removal-safety.md
  - docs/adr/0015-settings.md
  - docs/adr/0021-session-api.md
  - docs/adr/0024-merge-trains.md
  - docs/research/briefs/plans-design-brief.md
  - docs/guide.md
  - CLAUDE.md
issues: []
---

# Sprint 7.6 — Modes — manual and semi-auto, chosen at a batch's confirmed start

- **Phase:** 7 — Fly
- **Artifact:**
  - Two modes, *Manual* and *Semi-auto*, chosen per batch by a tick on the batch's start ask. The tick is pre-set from
    the project's mode, else a global default, both in *Settings*.
  - In a batch the user confirmed as semi-auto, **its lead's later asks for that batch run without a *Confirm***:
    cleanup (removing merged worktrees in ADR 0005's safe case, ending the batch's sessions), a worker started again
    in its worktree, and `train` `adopt` (5.24's ask, T5-72). Each is checked as at a *Confirm*, logged, and shown as
    done where 5.25 docks asks.
  - One click that drops a batch, or everything, to manual.
- **Goal:** a batch the user confirmed as semi-auto runs from its start to its merge ask, and from the merge to a
  clean sidebar, with no other *Confirm*. Its start and the merge still wait for the user.
- **Seed:** the [leads brief](../../research/briefs/leads-design-brief.md)'s decisions 4 and 6, as amended
  2026-12-13, and its one-click-to-manual default. Built on the lead that 5.18 ([ADR
  0024](../../adr/0024-merge-trains.md)) and T5-59 shipped, and on 5.24's `adopt` ask. Split from
  [7.3](sprint-7.3-leads.md)'s plan of 2026-12-12 (its P5, P6 and P10).

### Decisions at planning (maintainer, 2026-12-13)

- **Semi-auto comes after a confirmed start.** The lead is implicit: whichever session first starts plan items. So
  confirm-free power isn't tied to the role. It comes from the user's tick on the batch's start ask, which is always
  confirmed. The role and its power are given in that one *Confirm*.
- **What it never covers, in any mode:**
  - the batch's start, and any start of a new plan item mid-batch, which widens the batch;
  - the train's merge, which stays the user's one yes until 7.4;
  - any ask from a session other than the batch's lead, Canopy's session included (7.3);
  - anything outside ADR 0005's safe case.
- **No plan push of its own.** `push_plan` is dropped (7.3, 2026-12-13). A batch's rows reach the default branch at
  the previous close or through the lead's plan PR, whose merge is the user's.
- **Messages between projects keep *Deliver*** in every mode; delivery by mode is deferred (the leads brief).

## Plan

- [ ] **P1 Look spike, at the opening.** A static HTML page with three or four variants each, rendered to screenshots
  (`CLAUDE.md` → *Spike before deciding*):
  - the *Semi-auto for this batch* tick on the start ask;
  - the batch's mode on the repo's row, with its switch;
  - a semi-auto *done* row in 5.25's dock, and how long it stays.

  The maintainer picks one of each in one question.
- [ ] **P2 The modes' defaults.** *Settings* has a global default mode (*Manual* until the user changes it), and each
  repo's page has a mode of its own (*Use the default*, *Manual* or *Semi-auto*). Both are saved in `settings.json`
  (ADR 0015), so a relaunch keeps them. Each only pre-sets the tick (P3); neither acts on its own.
- [ ] **P3 The tick on the batch's start.** The `start_sessions` ask that starts a batch carries *Semi-auto for this
  batch*. That is a lead's first, or a start that makes its asker the lead. The tick is pre-set from the repo's mode,
  else the global default.
  - Its text names what it lets the lead do without asking: remove merged worktrees and delete their merged branches,
    end the batch's sessions, start a worker again, adopt a branch.
  - Confirming with it ticked saves the batch's mode in `batch.json`'s `trains` entry (an optional field, so the
    file stays version 1).
  - The mode holds until the batch's last branch is merged and cleaned up, its lead goes (T5-59 included), or the
    user drops it to manual (P5). Then the batch is gone and so is its mode. The next batch's start asks again.
- [ ] **P4 What semi-auto runs without a *Confirm*.** An ask from a semi-auto batch's lead, about that batch's own
  branches or sessions, runs without waiting:
  - `remove_worktree(s)` of its merged branches, in ADR 0005's safe case only, with the branch deleted as the ask
    does, and on `origin` too, since the tick named it (T5-56's push);
  - `end_session(s)` of its workers;
  - `start_session(s)` in a batch branch's existing worktree, to start its worker again;
  - `train` `adopt` (5.24's ask), with the boundary the lead wrote sent to the worker as on a *Confirm*.

  Each entry is checked as it would be at *Confirm*, and refused the same way. The asker gets the reply it would get
  after a *Confirm*. The user is told twice: a line in the repo's log marked *semi-auto* with who asked, and a *done*
  row, with no buttons, where 5.25 docks the lead's asks (P1's look).
  - Every other ask waits for *Confirm* as in manual: an ask about anything outside the batch, any start of a new plan
    item, and any ask from any other session.
  - In manual, nothing changes from 5.17.
  - **Criterion, semi-auto:** a lead starts a batch of 7 with the tick on. After that one *Confirm*, 7 sessions are
    working with their first commands sent, with no Enter. After the train's merge (the user's yes), the cleanup
    removes the 7 worktrees and ends their sessions with no *Confirm*.
  - **Criterion, manual:** the same batch asks one *Confirm* to start, the merge's yes, and one *Confirm* to clean up.
- [ ] **P5 One click to manual.** The batch's switch on its repo row sets that batch to manual. *All to manual* at the
  top of the sidebar sets every batch, every repo's own mode and the global default to manual.
  - **Criterion:** within 2 s of the click, no ask from a lead runs without the user's *Confirm*. An ask already in
    flight finishes. One that arrives after the click waits.
- [ ] **P6 The lead knows its mode.** `batch` and `train` (`read`) carry the batch's mode, and the lead hears one line
  when the user changes it. The `batch` skill (`plugin/skills/batch/SKILL.md`) says, in words for any repo:
  - the start ask carries the mode and the user chooses it;
  - in semi-auto, the cleanup runs with no *Confirm*, and its outcome arrives as a notice to read;
  - the merge is asked in every mode.
- [ ] **P7 Docs.**
  - ADR 0024: a batch's mode, set at its confirmed start, and what it lets its lead's asks skip.
  - ADR 0021: asks without a *Confirm* by the batch's mode, and the caller each must be.
  - ADR 0005: the safe case removed with no *Confirm* in a semi-auto batch, with the user's yes given at its start.
  - ADR 0015: the global default and a repo's own mode.
  - The plans brief: a dated note on decision 12, which holds in manual and for every batch's start.
  - `CLAUDE.md`'s product rules: *A session's request to Canopy acts only after the user confirms it*, except a
    semi-auto batch's lead's asks that ADR 0024 lists, confirmed at the batch's start. *Never destroy user work* says
    that tick is the user's explicit yes for the batch's merged branches. *Never merge on your own* is unchanged.
  - `docs/workflow.md` → *batch*: this repo's choice of mode, if the maintainer sets one.
  - `docs/guide.md`: the modes.

## Testing

### Automated tests
- [ ] `pnpm check` passes. The gate is the train's when 7.6 runs in a lead's batch, else `pnpm ci:report` on the PR.
- [ ] Unit tests:
  - the tick's pre-set (the repo's mode, the global default);
  - the batch's mode saved, and cleared with the batch, the lead's going, and *All to manual*;
  - for each ask kind in P4, run without a *Confirm* only from the semi-auto batch's lead about its own batch. It
    waits when asked by another session, Canopy's included, or about a branch outside the batch, or for a new plan
    item. It is refused exactly as at *Confirm* when its check fails.
- [ ] `e2e/modes.spec.ts`, with the fake `claude` and a local bare `origin`:
  - P4: a semi-auto batch of 7: one *Confirm*, then 7 sessions with their first commands sent. After the merge, the
    cleanup runs with no *Confirm*, with a *done* row and a log line each;
  - P4: the same batch in manual asks to start and to clean up;
  - P5: *All to manual*, then the lead's cleanup ask waits for *Confirm*, within 2 s of the click;
  - an ask from a session that isn't the lead, in a semi-auto batch's repo, waits.
- [ ] A test of the value that crosses from main to the window and back: the tick's state from the ask to
  `batch.json` (`CLAUDE.md` → *A value that crosses*).

### Manual verification
In the batch's manual-check row, prepared, walked, then verified in a build of `main` with a throwaway repo under
`canopy-e1/`:
- [ ] A lead starts a batch of two with the tick on. One *Confirm*, then, after the merge's yes, the cleanup runs
  with no *Confirm*, shown as done and logged.
- [ ] The same batch with the tick off asks to clean up.
- [ ] *All to manual* mid-batch: the next cleanup ask waits.

## Parallel work

- **5.24 batch-hygiene** makes `adopt` an ask with a boundary (T5-72), names the lead in `batch` (T5-73) and changes
  `batch/service.ts`, `api/batch-tools.ts` and the `batch` skill (T5-70). 7.6 depends on it.
- **5.25 docked-asks** moves asks out of `AskBar.tsx`'s top bar to the asking session's Claude tab. The *done* rows go
  there or to the log. 7.6 depends on it.
- **[7.3](sprint-7.3-leads.md)** shares `api/action-tools.ts`, `protocol.ts`, `batch/service.ts`, `App.tsx`, ADR
  0021, ADR 0024 and `CLAUDE.md`. It can run beside it; the later to start declares `merge_after` on the other.
- **7.5 project-settings** shares `settings-store.ts`, `SettingsView.tsx` and ADR 0015: it merges after 7.6, or runs
  beside it with `SettingsView.tsx` split by section.
- **7.4 full-auto** builds on this: its merge is the one yes skipped for a passed train.

## Open questions

- **This repo's own mode** (`docs/workflow.md`): stay with the global default, or set *Semi-auto* once 7.6 has run
  one batch. Asked at the close.

## Log

- 2026-12-13 — planned; seed: [leads brief](../../research/briefs/leads-design-brief.md) (decisions 4 and 6 as
  amended 2026-12-13), split from [7.3](sprint-7.3-leads.md)'s plan of 2026-12-12 (P5, P6, P10) on the shipped lead

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **Decisions recorded:**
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
