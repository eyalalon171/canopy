---
sprint: "1.6"
phase: 1
title: Lights for background agents and an early Esc
status: closed
planned:
opened: 2026-12-07
closed: 2026-12-07
branch: sprint-1.6-lights-agents
base: main
depends_on: []
touches:
  - src/main/agents/claude/
  - tools/e1-harness/
  - e2e/fake-agent/
  - e2e/lights-agents.spec.ts
  - docs/adr/0003-per-session-hook-injection.md
  - docs/roadmap.md
issues: []
---

# Sprint 1.6 — Lights for background agents and an early Esc

- **Phase:** 1 — Radar
- **Artifact:** the ADR 0003 rule in `src/main/agents/claude/state.ts` handles a background agent (its own hooks
  leave the light *background*; its permission prompt shows *needs you*, then *background* again once answered) and an
  Esc pressed before Canopy's first registry read. ADR 0003 is amended with the measurements, `pnpm e1 checks` gains
  two checks that re-measure them, and the e2e fake `claude` replays both.
- **Goal:** the light shows what the session is doing while a background agent runs, and never stays *working* after
  an early Esc.
- **Seed:** roadmap tasks T1-9 (maintainer, 2026-12-07) and T1-6 (sprint 1.2 Log); both live in the state rule, hence
  one sprint.

## Plan

Sequences below are from the planning trials (Log), on Claude Code 2.1.337 with Haiku.

- [x] **P1** **A background agent shows *background*** (T1-9, maintainer's choice: the rule remembers that the turn
  ended). After a `Stop` whose `background_tasks` lists a running agent (`type: subagent`):
  - the agent's own `PreToolUse`, `PostToolUse` and `PostToolUseFailure` (they carry `agent_id`) leave the light
    *background*;
  - its `PermissionRequest`, or a question it asks, turns the light *needs you*; answering it (registry `waiting` →
    `busy`, or the agent's next tool hook) turns it back to *background*, not *working*;
  - the wake (`UserPromptSubmit` with a `<task-notification>`) turns it *working*, and the next `Stop` with nothing
    running turns it *finished*;
  - a prompt the user types meanwhile turns it *working*, and that turn's `Stop` decides again.
  - Unchanged: a subagent running inside a turn (the parent still working) keeps the light *working*, and its
    permission prompt is *needs you* then *working*; a background shell is handled as before.
- [x] **P2** **An Esc before the first registry read ends the turn** (T1-6). Measured: Esc 50 ms after Enter makes
  the registry go `busy` → `idle` before the prompt's `UserPromptSubmit` even arrives, so the adapter's first read,
  its baseline, is already `idle` and nothing ends the turn. Now a registry that reads `idle` at every read for 1 s
  after the last hook, while the light is *working*, ends the turn: the light leaves *working* within 1.5 s of such an
  Esc. A normal prompt is never ended this way: in all 54 prompts of the saved runs the registry went `busy` at most
  110 ms after the prompt's hook. The decision is a pure function in `state.ts`, used by the adapter's watcher and by
  the harness's replay, so the two poll the same way.
- [x] **P3** **ADR 0003 amended** (2026-12-07, sprint 1.6) with both measurements and both rule changes: a hook
  carrying `agent_id` comes from a subagent, and only its prompts change the light once the turn has ended; the
  registry stays `busy` (not `shell`) while a background agent runs; a baseline `idle` that holds for 1 s after the
  last hook ends a turn. Still read: only the registry's `status` and `sessionId`.
- [x] **P4** **`pnpm e1 checks` re-measures both** (CLAUDE.md: a sprint that depends on a trial adds its check), each
  replayed through Canopy's rule as the other light checks are, and listed in the harness README's table:
  - `background-agent`: a background agent that outlives the turn; `Stop` lists it as `type: subagent`, `running`;
    its tool hooks and its `PermissionRequest` carry `agent_id` and `agent_type`; after approval a
    `<task-notification>` wakes the session and the next `Stop` lists nothing. Canopy's light: *background* after the
    first `Stop` (through the agent's tool hooks), *needs you* at its prompt, *background* after the approval,
    *finished* after the second `Stop`;
  - `esc-early`: Esc 20 ms after Enter (50 ms in the trial; Log); no `Stop` comes and the registry reads `idle` 0.5 s
    after the Esc, often already when the prompt's hook arrives (a race: WARN when not). Canopy's light leaves
    *working* within 1.5 s of the Esc.
- [x] **P5** **E1's verdict unchanged**: `pnpm e1 analyze` on a saved E1 run gives the same verdict as before the
  rule changed (CLAUDE.md: changing the state rule), and the latest saved checks run still passes.
- [x] **P6** **The e2e fake `claude` replays the measured sequences** (commands for a background agent's tool hooks,
  its permission prompt and its wake; and an Esc whose registry `idle` comes before the prompt's hook), each citing
  this sprint's Log. A new spec, `e2e/lights-agents.spec.ts`, checks in the built window: the light stays
  *background* through the agent's tool hooks, turns *needs you* at its prompt and *background* after the answer,
  then *finished* after the wake's `Stop`; and an early Esc leaves *working* within 2 s.

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR; `pnpm ci:local` before the PR is marked ready
- [x] `state.test.ts`: P1's sequences (background agent with and without a prompt, a user prompt meanwhile, a
  foreground subagent unchanged) and P2's decision, from the trial's orders and timings
- [x] `index.test.ts`: the watcher ends a turn whose baseline is `idle` 1 s after the last hook, and doesn't when a
  hook or a `busy` read comes in between
- [x] `checks.test.ts`: the two new checks pass on a fixture cut from the trial (only the fields the code reads) and
  fail when a step is missing
- [x] `pnpm e1 checks --only background-agent` and `--only esc-early` PASS against the real `claude`; then a full
  `pnpm e1 checks`
- [x] `pnpm e1 analyze` on a saved E1 run: same verdict (P5)
- [x] `e2e/lights-agents.spec.ts` (P6)

### Manual verification

Deferred (maintainer, 2026-12-07): run on `main` after all the parallel work has merged.

- [x] The maintainer asks a session for a background agent that runs for a while: the light is a ring until the
  agent ends, then *working* briefly, then *finished*
- [x] The maintainer presses Esc right after Enter: the light leaves *working* within about a second
- [x] The maintainer asks a session for a foreground agent that needs a permission: the light is *working*, *needs
  you* at the prompt, then *working* again until the turn ends (P1's unchanged case, unit-tested only; sprint close)

## Parallel work

Runs beside sprints 5.1 plans-view, 2.9 terminal-links and 2.10 session-tabs, and tasks T2-16, T2-11 and T4-3, each
in its own worktree (coordinating session, 2026-12-07). This sprint owns `e2e/fake-agent/` and `tools/e1-harness/`;
its e2e tests go in a new spec file, not `canopy.spec.ts`, and `e2e/app.ts` (5.1's) is imported, not edited. It
edits only its own roadmap rows. Suggested merge order: T2-11 → T4-3 → T2-16 → 1.6 → 2.9 → 5.1 → 2.10. The e1
harness's test folders (`canopy-e1/<slot>`) are per scenario, so no other session's runs share them.
Sprint 2.9 also edits `tools/e1-harness/src/` (a `drop-paste` check): this sprint's scenarios and checks go in their
own entries, appended, with no reshuffling of shared lists, and the second to merge resolves the conflict. The
maintainer settled the Execution queue: 1.6 keeps #19, 2.9 moves to #20 and 2.10 to #21 (coordinating session,
2026-12-07).

## Log

- 2026-12-07 — opened; seed: T1-9 and T1-6 (roadmap), sent by the coordinating session on the maintainer's behalf.
- 2026-12-07 — **Planning trial, background agent** (one session, Haiku, Claude Code 2.1.337; a throwaway script on
  the harness's modules, with `SubagentStart` and `SubagentStop` hooks added to see the agent's life). A background
  agent asked to `sleep 6`, glob and `sleep 6` again:
  - `PreToolUse` and `PostToolUse` for `Agent` (no `agent_id`), `SubagentStart` with the agent's `agent_id` and
    `agent_type: general-purpose`, then the turn's `Stop` 0.5 s later with `background_tasks` holding one entry
    `{"type":"subagent","status":"running","agent_type":"general-purpose",…}`. The screen: "Waiting for 1 background
    agent to finish", as the maintainer saw.
  - Then the agent's `PreToolUse` / `PostToolUse` for `Bash` and `Glob`, each with `agent_id` and `agent_type`. The
    rule reads them as *working*: T1-9's suspected cause, confirmed.
  - The registry went `busy` with the prompt and **stayed `busy`** until after the wake (a background shell gives
    `shell`), so it can't tell the agent's work from a turn.
  - When the agent ended: `SubagentStop`, then `UserPromptSubmit` with a `<task-notification>` naming its id, then
    the registry `idle` and a `Stop` with `background_tasks: []`.
  - Claude Code's own helper agents also send `SubagentStop`, with another `agent_id` and an empty `agent_type`.
    Canopy doesn't pass `SubagentStart` or `SubagentStop`, and P1 doesn't need them.
- 2026-12-07 — **Planning trial, a background agent's permission prompt** (same setup; the agent runs `sleep 3`, then
  `touch`, which isn't allowed). The agent's `PermissionRequest` carries `agent_id`; the registry goes `waiting`. An
  approval 3 s later: registry `busy` 0.06 s after, the agent's `PostToolUse` 0.2 s after. Then the registry `idle` →
  `busy` within 0.05 s as the agent ended and the `<task-notification>` woke the session, and a `Stop` with nothing
  running. So under the old rule the approval turns the light *working* for as long as the agent runs. Asked the
  maintainer: remember that the turn ended, so an answered prompt returns to *background* (chosen), or keep only
  *background* through the agent's tool hooks.
- 2026-12-07 — **Planning trial, early Esc** (one session, registry read every 20 ms). Esc 50 ms after Enter: registry
  `busy` at +0.08 s, `idle` at +0.14 s, and the `UserPromptSubmit` hook at +0.15 s, after it; no `Stop`. Esc at 120 ms:
  `busy`, the hook, `idle` 0.05 s after the hook, a race with the adapter's first read. Esc at 200 ms: the hook, then
  `idle` 0.12 s later, which the adapter catches. Esc before any output puts the prompt back in the input box. The
  saved runs (54 prompts): the registry went `busy` up to 0.15 s before the prompt's hook, or at most 0.11 s after
  it, so a registry still `idle` 1 s after the hook is never a normal turn.
- 2026-12-07 — **P1, P2 built** (`state.ts`, `index.ts`). A hook with a non-empty `agent_id` is a subagent's
  (`fromSubagent`); its tool calls leave every light but *working* and *needs you* as it is. `advance` wraps
  `nextState` with `RuleState` (`light`, `afterTurn`), so an answered background-agent prompt (registry `waiting` →
  `busy`, or the agent's tool hook) returns to *background*; a prompt the user types still turns it *working*.
  `heldIdleEndsTurn` (`HELD_IDLE_MS`, 1 s) is the T1-6 decision; the watcher applies it on an unchanged `idle` read,
  the harness's `replayLight` at the deadline, as its recording keeps only changes. The adapter takes `heldIdleMs` so
  its tests needn't wait a second. Unit tests replay both trials' orders.
- 2026-12-07 — **P4: the checks against the real `claude`.** `background-agent` PASS on its first run: 6 of 6 agent
  tool hooks with `agent_id`, the registry `busy` → `waiting`, light *background* → *needs you* → *background* →
  *working* (wake) → *finished*. `esc-early` at 50 ms passed, but its registry `idle` came 147 ms *after* the prompt's
  hook, so the turn ended by the registry's change and T1-6's case went untested; the check's test of the order was
  wrong (the adapter's first read is made as the hook arrives, so only an `idle` already there is T1-6's case). Moved
  to 20 ms and reworded around what a poller reads: of two runs, one had the registry `idle` at the hook (its `busy`
  lasted under the harness's 200 ms poll, so no change was recorded at all) and the light ended 1.0 s after the hook,
  through the held idle; the other raced the other way (WARN). The fixture is cut from the first, so the unit tests
  hold T1-6's case.
- 2026-12-07 — **P5.** `pnpm e1 analyze` on copies of the saved runs: two checks runs re-score identically. The E1
  run from 2026-12-06 08:03 differs from its saved `verdict.md` only in P3a's latencies (8/8 either way, faster now),
  and `main`'s rule gives the identical new verdict: the saved file predates sprint 2.4's `waiting` → `busy` rule. So
  this sprint's rule leaves E1's verdict unchanged.
- 2026-12-07 — **A full `pnpm e1 checks`: 15/17.** Both new checks PASS. Two FAILs, the same under `main`'s rule, so
  not this sprint's:
  - `esc-on-dialog`: the permission prompt's `PreToolUse` arrived 70 ms *after* its `PermissionRequest` (async hooks),
    so the light went *needs you* → *working* while the dialog showed; Esc then ended it as before. An existing
    ordering race: a permission prompt can show *working*. Proposed as a task.
  - `statusline-cost-switch`: `/resume <id>` reported a total above the conversation's last (0.00398 against
    0.000124). The status line's cost (ADR 0017), untouched here. Proposed as a task.
- 2026-12-07 — **P3, P6.** ADR 0003 amended. The fake `claude` gains `agent`, `agentask`, `agentok`, `agentdone`
  (trial 1's end, trial 2's prompt) and `escearly`; `e2e/lights-agents.spec.ts` passes both tests.
- 2026-12-07 — Tasks added for the two FAILs: T1-10 (`esc-on-dialog`, hook order) and T2-18
  (`statusline-cost-switch`). **Manual checks deferred** (maintainer): run on `main` once every parallel sprint and
  task has merged, all at once.
- 2026-12-07 — **Manual checks on `main`** (maintainer): all passed, with every parallel sprint and task merged.

## Close

- **Outcome:** a background agent's light stays *background* through its own hooks, shows *needs you* at its prompt
  and *background* again once answered (T1-9); an Esc so early that the registry is `idle` before the prompt's hook
  ends the turn within ~1 s (T1-6). The rule is in `src/main/agents/claude/state.ts` (`fromSubagent`, `advance`,
  `heldIdleEndsTurn`) and wired in `index.ts`; ADR 0003 amended; `pnpm e1 checks` gains `background-agent` and
  `esc-early`; the fake `claude` and `e2e/lights-agents.spec.ts` replay both. `main` merged in at the close (T2-11,
  T2-16, T4-3; a Changelog conflict only).
- **Tests:** `pnpm ci:local` passes after the merge: 448 unit tests, 18 end-to-end tests (2 new). Against the real
  `claude` (2.1.337): both new checks PASS; a full `pnpm e1 checks` gave 15/17, the two FAILs the same under `main`'s
  rule (T1-10, T2-18). `pnpm e1 analyze`: E1's verdict unchanged (Log). CI passed on
  [#23](https://github.com/eyalalon171/canopy/pull/23), macOS and Linux
  ([run](https://github.com/eyalalon171/canopy/actions/runs/47792144141)).
- **Manual verification:** deferred (maintainer): all three run on `main` once every parallel sprint and task has
  merged.
- **ADRs written:** none new; ADR 0003 amended (2026-12-07).
- **Retro:**
  - Surprises: the registry stays `busy` while a background agent runs (a shell gives `shell`), so it can't tell the
    agent's work from a turn; a background agent can ask for permission, which the second planning trial found and
    which changed the rule chosen; `esc-early`'s race goes either way at 20 ms, and its first version passed without
    testing T1-6's order.
  - Durable: **a check of a race asserts that the race happened** (WARN when not) and its fixture comes from a run
    that hit it → `CLAUDE.md`, beside the `pnpm e1 checks` rule (applied). The planning trial of an edge case (the
    agent's prompt) changing the plan's choice confirms `CLAUDE.md`'s *trial while planning*; no new rule.
- **Deferred:** T1-10 (a permission prompt can show *working*, async hook order) and T2-18 (`statusline-cost-switch`
  after `/resume`), both from the full checks run; T1-11 (`pnpm e1 watch` runs the adapter's rule); the foreground
  agent's light, to the manual checks on `main`.
- **Deviations:**
  ```yaml
  - action: reshape
    target: 1.6 lights-agents; T1-9; T1-6
    change: 🟢; T1-9 and T1-6 done in sprint 1.6
    rationale: P1–P6 done, CI on the PR
  - action: add
    target: T1-10, T2-18
    change: added mid-sprint (adf4f26)
    rationale: the full pnpm e1 checks run's two FAILs, failing with main's rule too
  - action: add
    target: T1-11
    change: pnpm e1 watch runs the adapter's rule
    rationale: it has lagged since sprint 2.4 and shows a background agent as working
  ```
- **Next hint:** T1-10 is the next light bug, and its trial can reuse `esc-on-dialog`'s saved runs.
