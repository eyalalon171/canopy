---
sprint: "5.21"
phase: 5
title: Prompt argument — an ask's first command reaches Claude as its own prompt argument, not typed
status: planned
planned: 2026-12-12
opened:
closed:
branch: sprint-5.21-prompt-argument
base:
depends_on: []
touches:
  - src/main/asks/first-command.ts
  - src/main/asks/first-command.test.ts
  - src/main/asks/start-session.ts
  - src/main/agents/claude/index.ts
  - src/main/agents/adapter.ts
  - src/main/index.ts
  - src/main/main-starts.ts
  - src/renderer/src/TerminalPane.tsx
  - e2e/fake-agent/claude
  - e2e/coordinated-start.spec.ts
  - e2e/session-actions.spec.ts
  - docs/adr/0015-settings.md
  - tools/e1-harness/
issues: []
---

# Sprint 5.21 — Prompt argument

- **Phase:** 5 — Plans
- **Artifact:** a session started from `start_session` or `start_sessions` with a prompt runs `claude` with that
  prompt as its own argument once the worktree's setup script passed, so the command runs with no key typed and no
  Enter pressed; ADR 0015 amended; an e1 check of the prompt argument.
- **Goal:** no first command an ask confirmed ever stays typed and unsent.
- **Seed:** [T5-50](../../roadmap.md) (T5-43's check, 2026-12-12: one of three first commands stayed typed though the
  registry read *idle*), with its trial in the row.

## Plan

- [ ] **P1** A session an ask started with a prompt and **no setup script** launches `claude` with the prompt as its
  positional argument, after Canopy's own flags and the user's checked extra arguments; its first turn starts with
  no key typed (the e2e fake shows the prompt it was given as its first turn).
- [ ] **P2** With a **setup script**, `claude` starts only once the script ended with 0, with the prompt as above; the
  *Setup* tab shows the script running first, and Claude's tab says it waits on setup until then. ADR 0015's line
  that the script "doesn't hold up" Claude's start is amended for a session with a first command only.
- [ ] **P3** A **failed** setup script (non-zero, or it couldn't start) starts `claude` with no prompt, and the
  command is typed unsent, as today; the asker is told it wasn't sent (5.17's P4a outcome kept).
- [ ] **P4** A session that **ends** before its start gets nothing, and its asker is told, as today.
- [ ] **P5** **Reopening** the session (`--resume`, after a quit or from its row) never passes the prompt again: the
  prompt belongs to the first launch only, and isn't kept in `sessions.json`.
- [ ] **P6** The prompt passes as one argument, never through a shell, whatever it holds (quotes, `$`, backticks);
  the adapter builds it, so the `claude`-specific form stays in
  `src/main/agents/claude/` (ADR 0004).
- [ ] **P7** *Plans*' *Start* and a found worktree's typed command are unchanged: typed, never sent (the user sends
  them).
- [ ] **P8** `pnpm e1 checks` gains `prompt-argument`: a plugin skill with about 600 characters of arguments passed
  as the prompt runs as the user's own slash command with its arguments whole (the trial in T5-50's row), in a folder
  already trusted.

## Testing

### Automated tests
- [ ] `pnpm check` passes
- [ ] Unit: the launch arguments with and without a prompt, a resume with none; `FirstCommands` with each setup end
- [ ] e2e: `coordinated-start.spec.ts` and `session-actions.spec.ts` assert the fake's first turn is the confirmed
  prompt with nothing typed; a failing setup script leaves it typed and unsent; run once with the fix taken out, and
  they must fail (CLAUDE.md → *Toolchain*)
- [ ] `pnpm e1 checks` passes with `prompt-argument`

### Manual verification
- [ ] In the batch's manual-check row: a lead's `start_sessions` of three entries with long first commands, in a
  repo with a setup script; each runs its command with no Enter by hand

## Parallel work

In the batch of 2026-12-12 (third), beside 5.22, 5.23, T5-45, T5-46, T4-14 with T5-4, and T4-15.
- **Owns** `e2e/fake-agent/` (its prompt argument) and the start path in `src/main/asks/start-session.ts`; T5-45
  edits the same path for its links and merges after this sprint.
- `src/main/index.ts`: its own block, commented with the sprint (`docs/workflow.md` → *worktree*).
- Stays out of `src/main/batch/`, `src/main/worktree-sessions.ts` (5.22) and `plugin/` (5.23).

## Open questions

- Does Claude's tab show *waiting on setup* as text in the terminal, or as a line in the pane? A look question only if
  the worker finds no obvious place.

## Log

- 2026-12-12 — planned; seed: T5-50 and its trial (Claude Code 2.1.346).

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **ADRs written:**
- **Retro:**
- **Deferred:**
- **Deviations:**
- **Next hint:**
