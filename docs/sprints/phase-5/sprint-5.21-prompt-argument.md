---
sprint: "5.21"
phase: 5
title: Prompt argument — an ask's first command reaches Claude as its own prompt argument, not typed
status: in-progress
planned: 2026-12-12
opened: 2026-12-12
closed:
branch: sprint-5.21-prompt-argument
base: origin/main
depends_on: []
touches:
  - src/main/asks/first-command.ts
  - src/main/asks/first-command.test.ts
  - src/main/asks/start-session.ts
  - src/main/agents/claude/index.ts
  - src/main/agents/claude/hooks.ts
  - src/main/agents/claude/hooks.test.ts
  - src/main/agents/claude/args.ts
  - src/main/agents/claude/args.test.ts
  - src/main/agents/adapter.ts
  - src/main/sessions.ts
  - src/main/sessions.test.ts
  - src/main/index.ts
  - src/main/main-starts.ts
  - src/renderer/src/TerminalPane.tsx
  - e2e/fake-agent/claude
  - e2e/coordinated-start.spec.ts
  - e2e/session-actions.spec.ts
  - docs/adr/0015-settings.md
  - CLAUDE.md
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
  positional argument, last, after Canopy's own flags, the user's checked extra arguments and a `--`; its first turn
  starts with no key typed (the e2e fake shows the prompt it was given as its first turn). With the user's extra
  arguments ending in a flag of several values (`--add-dir <dir>`), the prompt still runs as the turn (the opening
  trial: without the `--`, `claude` reads it as another folder and starts with no turn).
- [ ] **P2** With a **setup script**, `claude` starts only once the script ended with 0, with the prompt as above; the
  *Setup* tab shows the script running first, and Claude's tab shows a line main writes into its terminal, saying
  Claude starts once the setup script has passed, until then. The session exists from the start (its card, its
  *Setup* tab, a resize) and only its process waits (`src/main/sessions.ts`). ADR 0015's line that the script
  "doesn't hold up" Claude's start is amended for a session with a first command only.
- [ ] **P3** A **failed** setup script (non-zero, or it couldn't start) starts `claude` with no prompt, and the
  command is typed unsent, as today; the asker is told it wasn't sent (5.17's P4a outcome kept).
- [ ] **P4** A session that **ends** before its start gets nothing, and its asker is told, as today: one ended while
  it waits on setup ends with no `claude` started.
- [ ] **P5** **Reopening** the session (`--resume`, after a quit or from its row) never passes the prompt again: the
  prompt belongs to the first launch only, and isn't kept in `sessions.json`.
- [ ] **P6** The prompt passes as one argument, never through a shell, whatever it holds (quotes, `$`, backticks, a
  leading `-`); the adapter builds it, so the `claude`-specific form stays in `src/main/agents/claude/` (ADR 0004).
- [ ] **P6a** A prompt of **one bare word** (letters, digits and hyphens: the shape of a `claude` command) is refused at
  the ask by the adapter's prompt check, with the reason, before any *Confirm* (maintainer, 2026-12-12, at the
  sprint's start): the opening trial showed `claude -- doctor` runs `claude doctor`, which calls Anthropic's servers,
  so a prompt such as `update` would run a command and not a turn. `start_session` and each `start_sessions` entry
  answer with it.
- [ ] **P7** *Plans*' *Start* and a found worktree's typed command are unchanged: typed, never sent (the user sends
  them).
- [ ] **P8** `pnpm e1 checks` gains `prompt-argument`: a plugin skill with about 600 characters of arguments passed
  as the prompt, after `--add-dir <the folder> --`, runs as the user's own slash command with its arguments whole (the
  trial in T5-50's row and the opening trial), in a folder already trusted.
- [ ] **P9** `CLAUDE.md`'s *Settings run only what ADR 0015 names* names the prompt an ask confirmed among
  `claude`'s arguments.

## Testing

### Automated tests
- [ ] `pnpm check` passes
- [ ] Unit: the launch arguments with and without a prompt (after `--`, behind `--add-dir`), a resume with none; the
  one-word refusal; a session whose process waits (resize, end before it starts); `FirstCommands` with each setup end
- [ ] e2e: `coordinated-start.spec.ts` and `session-actions.spec.ts` assert the fake's first turn is the confirmed
  prompt with nothing typed; a failing setup script leaves it typed and unsent; run once with the fix taken out, and
  they must fail (CLAUDE.md → *Toolchain*)
- [ ] `pnpm e1 checks` passes with `prompt-argument`

### Manual verification
- [ ] In the batch's manual-check row: a lead's `start_sessions` of three entries with long first commands, in a
  repo with a setup script; each runs its command with no Enter by hand

## Parallel work

In Session 4's batch of 2026-12-12 (third), beside 5.22, 5.23, T5-45, T5-46, T4-14 with T5-4, and T4-15; its
boundary was approved by the user at the batch's start.
- **Owns** `e2e/fake-agent/` (its prompt argument) and the first-command start path: `src/main/asks/start-session.ts`,
  `src/main/asks/first-command.ts`, the Claude adapter's launch arguments, and the deferred process in
  `src/main/sessions.ts` (added at the start: no other branch of the batch touches it).
- `src/main/index.ts`, `src/shared/api.ts`, `src/preload/index.ts`: in a block of its own, commented with the sprint
  (`docs/workflow.md` → *worktree*).
- Stays out of `src/main/batch/`, `src/main/worktree-sessions.ts` (5.22) and `plugin/` (5.23).
- **Shared with 5.22:** `docs/adr/0015-settings.md` and `CLAUDE.md`, each in its own lines; the second to merge keeps
  both.
- **Merge order:** T5-45 edits the same start path for its links and merges after this sprint (it declares it).
- **Close:** `pnpm check`, then `pnpm e2e e2e/coordinated-start.spec.ts` and `pnpm e2e e2e/session-actions.spec.ts`,
  a push, and `gate` with `kind: check` on the pushed head; no `ci:report`. No roadmap row on this branch: the rows
  and the Changelog line go to the lead in the end message.

## Open questions

- None open. *Waiting on setup* is a line main writes into Claude's terminal (P2), the obvious place.

## Log

- 2026-12-12 — planned; seed: T5-50 and its trial (Claude Code 2.1.346).
- 2026-12-12 — opened in Session 4's batch; seed: T5-50 and its trial. Opening trial (2.1.346, Haiku, a folder already
  trusted under `canopy-e1/`, in a pty, `~/.claude.json`'s keys unchanged): a prompt after `--add-dir <dir>` was read
  as a second folder (Claude warned "put a prompt before --add-dir or after --") and no turn started; after `--` it
  ran, a prompt starting with `-` too; `claude -- doctor` ran the `doctor` subcommand. So the prompt goes last after
  `--` (P1, P6), and a one-word prompt is refused at the ask (P6a, maintainer). `src/main/sessions.ts` added to
  `touches` for P2's waiting process.

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **ADRs written:**
- **Retro:**
- **Deferred:**
- **Deviations:**
- **Next hint:**
