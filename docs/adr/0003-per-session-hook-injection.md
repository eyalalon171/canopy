# 0003 — Inject status hooks per session, never globally

- **Status:** Proposed — becomes Accepted or is revised when experiment E1 (sprint 0.2) has a verdict
- **Date:** 2026-12-04
- **Sprint / PR:** 0.1 foundation; brief accepted defaults

## Context

Canopy shows each session's state (working, needs you, finished, idle, exited). Claude Code reports state through
hooks (`UserPromptSubmit`, `PreToolUse`, `Notification` with `permission_prompt` / `idle_prompt`, `Stop`,
`SessionEnd`, …), configured in settings files. The usual way to add hooks is to edit `~/.claude/settings.json`,
which would change every Claude Code session on the machine, including ones Canopy doesn't run, and risks breaking
the user's own configuration. Known gaps: a question asked through `AskUserQuestion` reportedly fires no hook.

## Decision

Canopy launches each session as `claude --settings <canopy-hooks.json>` with a `CANOPY_SESSION_ID` in its
environment. The hooks in that file report events to Canopy over a local channel (Unix socket or localhost HTTP —
decided in E1). **Canopy never writes to the user's Claude Code settings.** The session registry Claude Code keeps
in `~/.claude/sessions/` is a read-only fallback and treated as unstable. Process exit (from the PTY Canopy owns) is
the authoritative signal for *exited*.

## Evidence that decides it (pre-registered in the brief, E1)

Permission prompts and `AskUserQuestion` questions show *needs you* within 2 s every time; working and finished are
right in ≥ 95% of transitions within 2 s; no stuck lights; hooks passed with `--settings` **add to** the user's own
hooks rather than replace them. A failed criterion triggers diagnosis (registry, then terminal-output heuristics) and
a discussion before this ADR changes.

## Alternatives considered

- **Install hooks into `~/.claude/settings.json`** — affects sessions Canopy doesn't own; must merge and undo cleanly.
- **Parse terminal output** — no setup, but brittle across Claude Code versions.
- **Session registry only** — free, but undocumented and too coarse (no *needs you*).

## Consequences

Sessions started outside Canopy show no status (consistent with brief decision 2). Canopy depends on the `--settings`
flag and hook semantics; a Claude Code upgrade that changes them is caught by the E1 test harness, kept as a
regression test.
