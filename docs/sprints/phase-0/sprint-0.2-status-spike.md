---
sprint: "0.2"
phase: 0
title: Status spike (E1)
status: closed               # planned (by /sprint-plan) · in-progress · closed
planned: 2026-12-04
opened: 2026-12-04
closed: 2026-12-04
branch: sprint-0.2-status-spike
base: main
depends_on: ["0.1"]
touches: ["tools/e1-harness/ (new)", "docs/adr/0003-per-session-hook-injection.md", "docs/adr/ (new ADR for hook transport)", "package.json scripts"]
issues: []
---

# Sprint 0.2 — Status spike (E1)

- **Phase:** 0 — Foundation
- **Artifact:** a harness that runs real `claude` sessions in PTYs with hooks injected per session, a measured verdict
  on each E1 criterion, and ADR 0003 accepted or revised.
- **Goal:** know — with numbers, before Phase 1 builds on it — whether hooks passed with `--settings` can drive
  Canopy's status lights.
- **Seed:** [design brief](../../research/briefs/canopy-design-brief.md) → *Pre-registered empirical questions* → E1;
  [ADR 0003](../../adr/0003-per-session-hook-injection.md).

## E1 criteria (copied from the brief — not to be edited after the run starts)

Setup: 3 sessions launched the way Canopy will launch them, ~20 scripted transitions per state.

| Criterion | Pass |
|---|---|
| Permission prompt → "needs you" | 100%, within 2 s |
| `AskUserQuestion` question → "needs you" | 100%, within 2 s (hypothesis: a `PreToolUse` hook matching that tool closes the known gap) |
| Working / finished light correct | ≥ 95% of transitions, within 2 s |
| Stuck lights | none: an exited or crashed session never stays "working" |
| `--settings` hooks | add to the user's own hooks; the user's hooks still fire |

A failed criterion triggers diagnosis (try the session registry, then terminal-output heuristics) and a discussion
with the maintainer — not automatic abandonment.

## Plan

- [x] **P1** Harness (`tools/e1-harness/`): launches N `claude` sessions in node-pty, each with
  `--settings <generated hooks file>`, `--session-id <uuid chosen by the harness>` (so the id is known before the
  first hook fires) and `--model` set to Haiku; every hook event reaches one local listener and is logged as JSONL
  with a timestamp, the session id and the event.
- [x] **P2** Scenarios that drive each transition ~20 times across 3 sessions: prompt → working; a tool call needing
  permission → needs you; an `AskUserQuestion` → needs you; turn ends → finished; no input → idle; `/exit` and a
  killed process → exited. Ground truth is recorded by the harness (when it sent the input, when the screen changed).
- [x] **P3** A verdict table in the Log: each criterion with its measured rate and latency (median and worst).
- [x] **P3a** Also measured, not pass/fail: how fast "needs you" clears after the prompt or question is answered
  (median and worst), so Phase 1 knows whether a light can get stuck on red.
- [x] **P4** The `--settings` merge test runs against a throwaway config (a temp project with its own
  `.claude/settings.json` hook) — **never the user's real `~/.claude/settings.json`** — and shows whether both hooks
  fire.
- [x] **P5** Hook transport decided (Unix socket vs localhost HTTP) from what the harness used, recorded as ADR 0006.
- [x] **P6** ADR 0003 → Accepted, or revised to the signal mix the verdict supports (with the maintainer).
- [x] **P7** The harness stays as a local regression check (`pnpm e1`), documented in its README; excluded from CI
  (it needs a signed-in `claude` and uses tokens).

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR
- [x] Unit tests for the harness's event parsing and the state mapping (no `claude` needed)

### Manual verification
- [x] The maintainer runs `pnpm e1 watch`, drives a real session with the printed command (prompt, approve a tool,
  answer a question, Esc mid-turn, `/exit`), and the light matches what the terminal shows at each step.

## Log

- 2026-12-04 — planned; seed: brief E1, ADR 0003.
- 2026-12-04 — opened (planned 2026-12-04). Decided with the maintainer at start:
  - **Model:** every scenario session runs on Haiku 5.5 — the test measures hook signals, not answer quality.
  - **Light states** (settles the brief's open question): *working* — from a prompt until the turn ends; *needs you*
    — a permission prompt or a question is waiting; *finished* — the turn ended and the user hasn't viewed the
    session since; *idle* — finished and viewed, or nothing started; *exited* — the process ended. E1 measures the
    signals behind working, needs you, turn ended and exited; finished vs idle is Canopy's own "viewed" flag.
  - **Plan additions:** `--session-id` chosen by the harness (P1), which may make ADR 0003's `CANOPY_SESSION_ID`
    unnecessary — settle in P6; P3a measures how fast "needs you" clears.
  - Environment: Claude Code 2.1.336 (has `--settings`, `--session-id`, `--setting-sources`, `--model`), Xcode for
    node-pty's native build, Node 25 locally / 24 in CI.
- 2026-12-04 — hooks reference read before building (code.claude.com/docs/en/hooks): **`PermissionRequest` fires
  at once, while `Notification`/`permission_prompt` comes ~6 s later** — the state mapping uses the former, or the
  2 s criterion couldn't pass. **`Stop` doesn't fire on a user interrupt (Esc)**: P2 adds an interrupt scenario under
  the stuck-lights criterion. `StopFailure` reports API errors. Hooks are held back until folder trust is accepted.
  `type: "http"` hooks exist, so P5 compares them with async command hooks.
- 2026-12-04 — P1 done: `pnpm e1 smoke` runs two sessions at once (one per transport), each with `--settings`,
  `--session-id` and `--model haiku`; events land in one listener and `runs/<ts>/events.jsonl`. First smoke:
  - prompt typed → `UserPromptSubmit`: 259 ms (command), 202 ms (http); a one-word turn → `Stop` ~1.1–1.3 s later;
    `/exit` → `SessionEnd` ~0.7 s, process exit ~1.4 s. Both transports deliver these.
  - **`SessionStart` arrives only over the command transport**; http hooks never deliver it, while every other
    event observed so far arrives over both — so it's specific to that event.
  - **The folder-trust prompt defaults to "No, exit"**: an early Enter could quit the session. The harness moves to
    "Yes, I trust this folder" and checks it's selected before confirming — Canopy will need the same care for new
    worktrees (Phase 1).
  - **The maintainer's sessions start in auto mode**, which approves most tool calls without asking: permission
    scenarios must pass `--permission-mode default`.
  - node-pty's macOS prebuild ships `spawn-helper` without the execute bit (spawn fails with "posix_spawnp
    failed"); the harness restores it before the first spawn. Canopy's Phase 1 packaging must do the same.
  - The input box draws `❯` followed by a non-breaking space; screen checks must allow for it.
- 2026-12-04 — screens read for ground truth (Claude Code 2.1.336): footer `esc to interrupt` while working,
  `? for shortcuts` when ready; `Do you want to proceed?` for a permission prompt; `Enter to select · ↑/↓ to
  navigate` for a question. Two trial rounds, then the registry was added as a third source (below).
- 2026-12-04 — **P2/P3 full run**: 3 sessions × 7 rounds, each round a fresh session (plain turn, permission,
  question, interrupt, exit by `/exit`, double Ctrl-C or SIGKILL in rotation); every event delivered over both
  transports at once; the registry sampled every 200 ms. 271 transitions; 20 of 21 rounds completed.

  | Criterion | command hooks | http hooks | registry |
  |---|---|---|---|
  | C1 permission → needs you (100% ≤ 2 s) | **PASS** 21/21, median 50 ms, worst 111 ms | **PASS** 21/21, −12 ms (beats the screen) | PASS 21/21, worst 196 ms |
  | C2 question → needs you (100% ≤ 2 s) | **PASS** 21/21, worst 61 ms | **PASS** 21/21, −29 ms | PASS 21/21, worst 201 ms |
  | C3 working / finished (≥ 95% ≤ 2 s) | **PASS** 147/147, worst 268 ms | **PASS** 147/147, worst 205 ms | PASS 147/147, worst 396 ms |
  | C4 no stuck lights (100%) | **FAIL**: interrupts 0/20 (exits 20/20 via PTY) | **FAIL**: interrupts 0/20 | PASS: interrupts 20/20, worst 190 ms |
  | P3a needs-you clears after answering | worst 211 ms | worst 89 ms | worst 185 ms |

  - **C4 fails for hooks: Esc fires no hook at all** — nothing arrives from the Esc until the session ends, so a
    hooks-only light stays on *working*. Pre-registered diagnosis: the **session registry** (`status`: `busy`,
    `idle`, `waiting`, `missing`) goes `idle` 0.1–0.2 s after every Esc and passes every criterion on its own,
    ~0.1–0.3 s behind the hooks (partly the 200 ms polling). To be discussed with the maintainer (P6).
  - **Exits:** `SessionEnd` arrives for `/exit` (7/7) and double Ctrl-C (7/7) but never for SIGKILL (0/6); the PTY
    exit, which Canopy sees directly, covers all 20.
  - `AskUserQuestion` also fires `PermissionRequest`, so it reads as *needs you* through either event.
  - The failed round was ground truth, not a signal: **Esc before any output puts the prompt back in the input box
    and shows no "Interrupted" line**, so the harness's screen check timed out. The hooks were silent there too; the
    registry went `idle` ~0.1 s after the Esc. Interrupt ground truth is now "the working indicator went away".
- 2026-12-04 — **P4 PASS** (`pnpm e1 merge`): in a throwaway project whose own `.claude/settings.json` has
  `UserPromptSubmit` and `Stop` hooks, run with Canopy's hooks via `--settings`, both sets fired. `--settings` adds
  hooks; it doesn't replace them.
- 2026-12-04 — **Discussed the C4 failure with the maintainer** (the pre-registered step). Decisions:
  - **Signals: hooks + registry + process exit.** Hooks drive the light; the registry only ends a turn the hooks
    still show as working (an interrupt); the PTY's process exit is authoritative for *exited*. Re-scoring the full
    run with exactly this rule (`command+registry`) passes every criterion: C1 21/21 (worst 111 ms), C2 21/21
    (61 ms), C3 147/147 (268 ms), C4 40/40 (interrupts worst 190 ms).
  - **Transport: async command hooks to a Unix socket** — never block Claude, deliver every event incl.
    `SessionStart`; ~50–60 ms slower than http hooks, well inside the criteria.
- 2026-12-04 — P5: [ADR 0006](../../adr/0006-hook-transport.md). P6: [ADR 0003](../../adr/0003-per-session-hook-injection.md)
  rewritten and **Accepted** — `--session-id` replaces a separate Canopy session id; the socket path still travels in
  an environment variable. P7: harness README documents `pnpm e1 run | merge | analyze` and its use as a regression
  check after Claude Code upgrades; excluded from CI.
- 2026-12-04 — Manual check reshaped (amend): the scenario sessions run headless, so there is nothing to watch.
  `pnpm e1 watch` instead prints the light live, by the ADR 0003 rule, for a session the maintainer drives
  themselves. Dry run by Claude: idle → working → needs you (permission) → working → finished → working → finished
  after Esc (via the registry) → exited.
- 2026-12-04 — Manual check confirmed by the maintainer: `pnpm e1 watch` on a session they drove showed every step
  right — including a permission prompt for an MCP tool (not Bash), so the rule isn't Bash-specific.

## Close

- **Outcome:** E1 has a verdict. `tools/e1-harness/` runs real sessions against screen ground truth
  (`pnpm e1 smoke | run | merge | analyze | watch`); [ADR 0003](../../adr/0003-per-session-hook-injection.md) is
  Accepted (hooks + registry + process exit) and [ADR 0006](../../adr/0006-hook-transport.md) sets the transport.
  [PR #2](https://github.com/eyalalon171/canopy/pull/2).
- **Tests:** `pnpm check` passes (24 unit tests); CI green on PR #2. Full E1 run: hooks alone pass C1–C3 and P4,
  fail C4 (interrupts 0/20); the chosen rule passes all criteria.
- **Manual verification:** confirmed — `pnpm e1 watch` matched every step of a session the maintainer drove.
- **ADRs written:** 0003 (accepted, rewritten from Proposed), 0006.
- **Retro:** two durable lessons, applied to `CLAUDE.md` → *Working together*: read an external tool's reference
  before building on its behaviour; trial any experiment that spends tokens or time before the full run.
- **Deferred:** none dropped. Findings Phase 1 must handle became roadmap tasks T1-1 to T1-4.
- **Deviations:**
  ```yaml
  - action: add
    target: Phase 1 Tasks
    change: T1-1 trust prompt, T1-2 node-pty packaging, T1-3 interrupts in the adapter, T1-4 permission mode
    rationale: E1 findings that Phase 1 must handle; kept out of the Log-only pile so they aren't lost.
  - action: reshape
    target: Phase 0 / Phase 1 rows
    change: Phase 0 done; Phase 1 sprints are split at its planning, seeded by ADRs 0003 and 0006 and T1-1 to T1-4
    rationale: 0.2 was the last Phase 0 sprint; the roadmap said Phase 1 would be split when it closed.
  ```
- **Next hint:** plan Phase 1 with `/sprint-plan` — likely an Electron shell + one session first, then the list and
  lights; Phase 1's first sprint ports `state.ts` and `combinedTimeline` into the Claude adapter.
