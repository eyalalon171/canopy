---
sprint: "0.2"
phase: 0
title: Status spike (E1)
status: planned              # planned (by /sprint-plan) · in-progress · closed
planned: 2026-12-04
opened:
closed:
branch: sprint-0.2-status-spike
base:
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

- [ ] **P1** Harness (`tools/e1-harness/`): launches N `claude` sessions in node-pty, each with
  `--settings <generated hooks file>` and its own `CANOPY_SESSION_ID`; every hook event reaches one local listener
  and is logged as JSONL with a timestamp, the session id and the event.
- [ ] **P2** Scenarios that drive each transition ~20 times across 3 sessions: prompt → working; a tool call needing
  permission → needs you; an `AskUserQuestion` → needs you; turn ends → finished; no input → idle; `/exit` and a
  killed process → exited. Ground truth is recorded by the harness (when it sent the input, when the screen changed).
- [ ] **P3** A verdict table in the Log: each criterion with its measured rate and latency (median and worst).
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
- [ ] Unit tests for the harness's event parsing and the state mapping (no `claude` needed)

### Manual verification
- [ ] The maintainer watches one live run: the harness's state per session matches what the terminals show.

## Open questions

- **Cost:** scenarios run real sessions. Use a small model (`--model` with the cheapest current model) for every
  scenario that doesn't need a strong one; estimate tokens before the full run.
- **Ground truth for "finished" vs "idle":** finished = a turn ended and the user hasn't looked; idle = the
  `idle_prompt` notification fired. Confirm the states with the maintainer before P2 (brief, open question on light
  states).

## Log

- 2026-12-04 — planned; seed: brief E1, ADR 0003.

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
