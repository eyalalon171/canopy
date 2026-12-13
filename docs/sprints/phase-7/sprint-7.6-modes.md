---
sprint: "7.6"
phase: 7
title: Modes — manual and semi-auto, chosen at a batch's confirmed start
status: closed
planned: 2026-12-13
opened: 2026-12-13
closed: 2026-12-13
branch: sprint-7.6-modes
base: origin/main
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

- [x] **P1 Look spike, at the opening.** A static HTML page with three or four variants each, rendered to screenshots
  (`CLAUDE.md` → *Spike before deciding*):
  - the *Semi-auto for this batch* tick on the start ask;
  - the batch's mode on the repo's row, with its switch;
  - a semi-auto *done* row in 5.25's dock, and how long it stays.

  The maintainer picks one of each in one question.
  - **Picked 2026-12-13 (maintainer):** the tick in an **amber band** above *Confirm*, with what it lets the lead do
    listed in it; an amber **`semi-auto` chip** after the repo's name, whose click opens *Manual for this batch*, and
    *N batches semi-auto · All to manual* under *Add repository…* only while one is; the *done* rows as **one line
    each, the last three, each kept for a minute**, with a link to the repo's *Messages* log.
- [x] **P2 The modes' defaults.** *Settings* has a global default mode (*Manual* until the user changes it), and each
  repo's page has a mode of its own (*Use the default*, *Manual* or *Semi-auto*). Both are saved in `settings.json`
  (ADR 0015), so a relaunch keeps them. Each only pre-sets the tick (P3); neither acts on its own.
- [x] **P3 The tick on the batch's start.** The `start_sessions` ask that starts a batch carries *Semi-auto for this
  batch*. That is a lead's first, or a start that makes its asker the lead. The tick is pre-set from the repo's mode,
  else the global default.
  - Its text names what it lets the lead do without asking: remove merged worktrees and delete their merged branches,
    end the batch's sessions, start a worker again, adopt a branch.
  - Confirming with it ticked saves the batch's mode in `batch.json`'s `trains` entry (an optional field, so the
    file stays version 1).
  - The mode holds until the batch's last branch is merged and cleaned up, its lead goes (T5-59 included), or the
    user drops it to manual (P5). Then the batch is gone and so is its mode. The next batch's start asks again.
- [x] **P4 What semi-auto runs without a *Confirm*.** An ask from a semi-auto batch's lead, about that batch's own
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
- [x] **P5 One click to manual.** The batch's switch on its repo row sets that batch to manual. *All to manual* at the
  top of the sidebar sets every batch, every repo's own mode and the global default to manual.
  - **Criterion:** within 2 s of the click, no ask from a lead runs without the user's *Confirm*. An ask already in
    flight finishes. One that arrives after the click waits.
- [x] **P6 The lead knows its mode.** `batch` and `train` (`read`) carry the batch's mode, and the lead hears one line
  when the user changes it. The `batch` skill (`plugin/skills/batch/SKILL.md`) says, in words for any repo:
  - the start ask carries the mode and the user chooses it;
  - in semi-auto, the cleanup runs with no *Confirm*, and its outcome arrives as a notice to read;
  - the merge is asked in every mode.
- [x] **P7 Docs.**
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

In the batch of 2026-12-13 (fourth), led by Session 3, beside T5-85, T5-82, 5.26, 1.7 and 7.3. The boundary, from the
start prompt the user approved at the batch's start:

- **Scope:** this file as planned: P1's look spike at the opening (three or four variants each, then one question to
  the user), then P2–P7.
- **Owned:** `src/renderer/src/SettingsView.tsx`, `src/main/settings-store.ts`, `src/shared/modes.ts`,
  `src/renderer/src/AskPanel.tsx`, `src/main/batch/store.ts`, `src/main/asks/list.ts`, `src/main/asks/ipc.ts`,
  `src/main/asks/remove-worktree.ts`, `e2e/modes.spec.ts`, `plugin/skills/batch/SKILL.md`, `docs/workflow.md`'s
  *batch* section, ADRs 0005 and 0015 (5.26 also amends 0015: both kept).
- **Shared:**
  - `src/main/index.ts`, `src/shared/api.ts`, `src/preload/index.ts`: a block of 7.6's own, commented `7.6`.
  - `src/main/asks/start-session.ts` with T5-82.
  - `src/renderer/src/App.tsx` and `styles.css` with 1.7 and 7.3.
  - `src/main/batch/service.ts`, `api/action-tools.ts`, `api/batch-tools.ts`, `api/protocol.ts`,
    `messages/center.ts`, `MessagesLog.tsx`, ADRs 0021 and 0024 and `CLAUDE.md` with 7.3.
  - `e2e/app.ts` is 7.3's: Session 3 is asked before 7.6 touches it.
- **Merge order:** after 7.3 (declared with `merge_after`), which merges after 1.7. Before its *ready*, 7.6 merges 7.3's
  ready head in (1.7's with it), keeping both sides, and builds the mode chip and *All to manual* in both of 1.7's
  sidebar looks (1.7's P4).
- **Close:** `pnpm check`, then `e2e/modes.spec.ts`, `e2e/batch.spec.ts`, `e2e/coordinated-start.spec.ts` and
  `e2e/session-actions.spec.ts` (`pnpm e2e e2e/<name>.spec.ts`, no `--`), not the full suite; a push; `gate` with
  `kind: check` on the pushed head; one end message to Session 3 with the Changelog line, follow-ups and the manual
  check. No `pnpm ci:report` or `ci:local`, no roadmap row or Changelog line on this branch.
- **Rules:** every heavy run (`pnpm check`, `test`, `typecheck`, `lint`, `e2e`, `build`, `dist`, any `vitest` run, an
  app launch) through `lockf -k /tmp/canopy-batch-7.lock <command>`, one at a time; no CPU burners; a timing failure
  reproduced with a forced order, never load. Commits, pushes of this branch and its draft PR with no ask (the batch's
  *Confirm*).

Planned neighbours, from planning:

- **5.24 batch-hygiene** and **5.25 docked-asks** merged on 2026-12-13 (#126, #125): `adopt` is an ask, `batch` names
  the lead, and asks dock under the asking session's Claude tab in a *CANOPY* frame. The *done* rows go there.
- **7.5 project-settings** shares `settings-store.ts`, `SettingsView.tsx` and ADR 0015: it merges after 7.6.
- **7.4 full-auto** builds on this: its merge is the one yes skipped for a passed train.

## Open questions

- **This repo's own mode** (`docs/workflow.md`): stay with the global default, or set *Semi-auto* once 7.6 has run
  one batch. Asked at the close.

## Log

- 2026-12-13 — planned; seed: [leads brief](../../research/briefs/leads-design-brief.md) (decisions 4 and 6 as
  amended 2026-12-13), split from [7.3](sprint-7.3-leads.md)'s plan of 2026-12-12 (P5, P6, P10) on the shipped lead
- 2026-12-13 — opened (planned 2026-12-13) in the batch of 2026-12-13 (fourth), led by Session 3; 5.24 and 5.25 on
  `main`; merges after 7.3
- 2026-12-13 — P1: the look spike, four variants each, drawn on the built window's own HTML and styles (the fake
  `claude`, hidden), as screenshots; the maintainer picked the amber band, the chip with its menu, and the last three
  *done* lines kept a minute each (above). T5-82 merged in before `asks/start-session.ts` is touched (Session 3): it
  moved 5.24's origin check to `src/main/origin-branch.ts`
- 2026-12-13 — T5-85 merged in (Session 3): `running` and `sessionsIn` awaited. P2–P7 built. The mode is the batch's
  `trains` entry's `mode`; an ask the batch covers runs through `AskList.run` (every row and choice on, as a
  *Confirm* of all), its call answers `ran`, and its outcome notice says *Ran with no Confirm*. `semi-auto.ts` holds
  the shared runner, since `tools.ts` spreads both the action and the batch tools and neither may import the other.
  Unit tests for the store, the service's mode, the run and both tools' paths; `e2e/modes.spec.ts` drives a
  semi-auto batch (one *Confirm* to start, an end and a cleanup with none, another session's ask waiting,
  *Manual for this batch*) and *All to manual* from the default's pre-set. Looked at in the hidden built window:
  the band, the chip, *All to manual* and the *done* lines as picked. `pnpm check` passes

## Close

- **Outcome:** a batch has a mode, chosen at its confirmed start: the `start_sessions` ask that starts a batch carries
  *Semi-auto for this batch* in an amber band above *Confirm*, pre-set from the repo's mode, else the global default
  (*Settings*, *Manual* until changed). Ticked, the batch's `trains` entry keeps `mode: semi-auto`, and its running
  lead's asks about its own batch run with no *Confirm*: removing its worktrees in ADR 0005's safe case with their
  branches (here and on `origin` where offered), ending its sessions, restarting a worker in its worktree, and
  `adopt`. Each answers `ran`, its outcome notice says *Ran with no Confirm*, it is logged in the repo's *Messages*
  and shown as a *done* line under the lead (the last three, a minute each). A new item's start, the merge and every
  other session's ask still wait. The repo row's amber chip opens *Manual for this batch*; *All to manual* sits under
  *Add repository…* while a batch is semi-auto; both are built in 1.7's compact look too. The mode ends with the batch
  or its lead; `batch` and `train` name it. Branch `sprint-7.6-modes`,
  [PR #135](https://github.com/eyalalon171/canopy/pull/135).
- **Tests:** on the closing head, with 7.3's ready head (and 1.7, 5.26, T5-82, T5-85) merged in: `pnpm check` (1,407
  unit tests) and `e2e/modes.spec.ts`, `e2e/batch.spec.ts`, `e2e/coordinated-start.spec.ts` and
  `e2e/session-actions.spec.ts` (12 tests) passed, through the batch's lock. The gate is the train's.
- **Manual verification:** in the batch's manual-check row, on a build of `main` once the batch is merged (the Testing
  section's three checks).
- **Decisions recorded:** ADRs 0005, 0015, 0021 and 0024 amended; the plans brief's note on decision 12; `CLAUDE.md`'s
  session API rule and *Never destroy user work*; `docs/workflow.md` → *batch*: this repo keeps *Manual* as its
  default.
- **Retro:**
  - *Surprises:* the action and batch tools couldn't share the semi-auto runner by importing each other: `tools.ts`
    spreads both, and the import made `BATCH_TOOLS` undefined at load, caught by the first unit run; it moved to
    `api/semi-auto.ts`. The fake `claude` shows only a message's first line, so the mode's line in a start's outcome
    is read from `messages.json`. 7.3's merge conflicted in ten shared files, all keep-both, as the trial named.
- **Deferred:** follow-ups, sent to the lead: a removed worktree's group stays in the sidebar until the next refresh
  after a semi-auto removal, as after a confirmed one; the *done* lines show only under the lead, so a semi-auto run
  while another session is selected is seen in *Messages* alone.
- **Deviations:**
  ```yaml
  - action: reshape
    target: docs/sprints/phase-7/sprint-7.6-modes.md touches
    change: added src/shared/modes.ts's window views in src/renderer/src/ModeViews.tsx, src/main/api/semi-auto.ts and
      src/main/asks/adopt.ts; messages/center.ts, batch-view.ts, MessagesLog.tsx and e2e/app.ts needed no change
    rationale: the log line goes through the center's existing tellUser, and the window's mode views are their own module
  - action: add
    target: 1.7's compact look
    change: the chip is one amber letter and All to manual its button alone, named in their tooltips
    rationale: the boundary asked for both looks; the full chip and line don't fit under 180 px
  ```
- **Next hint:** 7.1 depends on 7.3 and 7.6.
