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

- *Amended 2026-12-09 (sprint [5.4](../sprints/phase-5/sprint-5.4-session-api.md), [ADR 0021](0021-session-api.md)):*
  how an agent reaches the session API is the adapter's concern. Main gives it the socket and the read tools' names
  (`AgentContext.api`), and a secret and an optional name for each launch (`LaunchOptions.apiSecret`, `name`). The
  Claude adapter turns them into `--mcp-config`, allow rules, environment variables and `-n`. An adapter reports a
  session's inbox with `SessionEvents.inbox`; one whose agent has no inbox never calls it. The API's socket and
  tools (`src/main/api/`) know nothing of Claude Code.
- *Amended 2026-12-09 (sprint [5.6](../sprints/phase-5/sprint-5.6-messages.md), [ADR 0022](0022-messages-between-sessions.md)):* delivering a message is the
  adapter's concern. An adapter whose agent has an inbox implements `deliver(inbox, message)`; the trust rule, the
  queue and the log (`src/main/messages/`) know nothing of Claude Code. An adapter without `deliver` gets no messages:
  they stay pending.
- *Amended 2026-12-11 (sprint [5.12](../sprints/phase-5/sprint-5.12-batch-coordination.md),
  [ADR 0022](0022-messages-between-sessions.md) amended):* an adapter reports the file a session is about to edit
  with `SessionEvents.edit(path)`, an absolute path; one whose agent says nothing before an edit never calls it. The
  Claude adapter reads it from the `PreToolUse` of `Edit`, `Write` and `NotebookEdit` (`agents/claude/edits.ts`). Which
  branch owns the file, and who is told (`src/main/batch/`), knows nothing of Claude Code.
