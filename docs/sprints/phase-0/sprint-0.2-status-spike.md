---
sprint: "0.2"
phase: 0
title: Status spike (E1)
status: in-progress          # planned (by /sprint-plan) · in-progress · closed
planned: 2026-12-04
opened: 2026-12-04
closed:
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
- [ ] **P2** Scenarios that drive each transition ~20 times across 3 sessions: prompt → working; a tool call needing
  permission → needs you; an `AskUserQuestion` → needs you; turn ends → finished; no input → idle; `/exit` and a
  killed process → exited. Ground truth is recorded by the harness (when it sent the input, when the screen changed).
- [ ] **P3** A verdict table in the Log: each criterion with its measured rate and latency (median and worst).
- [ ] **P3a** Also measured, not pass/fail: how fast "needs you" clears after the prompt or question is answered
  (median and worst), so Phase 1 knows whether a light can get stuck on red.
- [ ] **P4** The `--settings` merge test runs against a throwaway config (a temp project with its own
  `.claude/settings.json` hook) — **never the user's real `~/.claude/settings.json`** — and shows whether both hooks
  fire.
- [ ] **P5** Hook transport decided (Unix socket vs localhost HTTP) from what the harness used, recorded as ADR 0006.
- [ ] **P6** ADR 0003 → Accepted, or revised to the signal mix the verdict supports (with the maintainer).
- [ ] **P7** The harness stays as a local regression check (`pnpm e1`), documented in its README; excluded from CI
  (it needs a signed-in `claude` and uses tokens).

## Testing

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR
- [x] Unit tests for the harness's event parsing and the state mapping (no `claude` needed)

### Manual verification
- [ ] The maintainer watches one live run: the harness's state per session matches what the terminals show.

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
