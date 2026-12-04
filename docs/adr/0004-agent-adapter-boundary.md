# 0004 — Agent adapter boundary

- **Status:** Accepted
- **Date:** 2026-12-04
- **Sprint / PR:** 0.1 foundation; brief decision 9

## Context

Canopy is built for Claude Code, but other CLI agents (Codex, Gemini CLI, …) run the same way: a command in a
terminal, in a repo. Each signals its state differently. Contributors may want to add them; the maintainer won't.

## Decision

Everything agent-specific sits behind an `AgentAdapter` interface: how to launch a session (command, arguments,
environment, injected config), how to resume one, and how to turn the agent's signals into Canopy's session states.
The rest of Canopy — session list, terminals, workspace, worktrees — knows only the interface. Only the Claude Code
adapter is built; its shape is settled in Phase 1, informed by E1.

## Alternatives considered

- **Claude-specific code throughout** — faster at first, but every other agent becomes a rewrite.
- **A plugin system now** — more than a second adapter needs; the interface can become one later.

## Consequences

A small indirection in Phase 1. Status states are defined by Canopy, not by Claude Code, so an adapter that can't
detect a state (e.g. *needs you*) must say so rather than guess.
