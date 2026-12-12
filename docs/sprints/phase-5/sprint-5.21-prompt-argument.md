---
sprint: "5.21"
phase: 5
title: Prompt argument — an ask's first command reaches Claude as its own prompt argument, not typed
status: closed
planned: 2026-12-12
opened: 2026-12-12
closed: 2026-12-12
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
  - src/main/api/action-tools.ts
  - src/main/sessions.ts
  - src/main/sessions.test.ts
  - src/main/index.ts
  - src/main/main-starts.ts
  - src/renderer/src/TerminalPane.tsx
  - e2e/fake-agent/claude
  - e2e/coordinated-start.spec.ts
  - e2e/session-actions.spec.ts
  - e2e/batch-coordination.spec.ts
  - docs/adr/0015-settings.md
  - docs/guide.md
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
- [x] `pnpm check` passes
- [x] Unit: the launch arguments with and without a prompt (after `--`, behind `--add-dir`), a resume with none; the
  one-word refusal; a session whose process waits (resize, end before it starts); `FirstCommands` with each setup end
- [x] e2e: `coordinated-start.spec.ts` and `session-actions.spec.ts` assert the fake's first turn is the confirmed
  prompt with nothing typed; a failing setup script leaves it typed and unsent; run once with the fix taken out, and
  they must fail (CLAUDE.md → *Toolchain*)
- [x] `pnpm e1 checks --only prompt-argument` passes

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
- 2026-12-12 — P1, P5, P6, P6a: `claudeArgs` puts the prompt last after `--`, and none on a resume; the adapter's
  `checkPrompt` refuses one bare word, which `start_session` and each `start_sessions` entry answer with before any
  ask. P2–P4: `Sessions` holds a session (an id, its folder and size, no process) until `launch`; with a setup script
  main writes a dim line into its terminal saying Claude starts once the script passed, and `FirstCommands` launches
  it with the prompt on exit 0, or with none and the command typed unsent on a failure; a held session ended starts
  nothing. Keys typed into a held session are dropped. The window needed no change: it already holds output that
  arrives before its start resolves.
- 2026-12-12 — P8: `pnpm e1 checks --only prompt-argument` (2.1.346, Haiku), PASS: three ~600-character plugin
  commands at once behind `--add-dir <folder> --`, and `- Reply with only the word OK.`, each one turn, whole, the
  skill answering with its arguments. Measured order in a trusted folder: registry idle 561 ms, SessionStart 577,
  registry busy 584, UserPromptSubmit 615; the e2e fake replays it. In the new folder the trust prompt came first and
  the registry entry appeared `busy`, with no `idle`. Fixture cut from the run's marks only. The harness README's
  count of scenarios was two behind; now twenty-three.
- 2026-12-12 — e2e: the fake takes `-- <prompt>` and runs it as its first line, shown as "prompt argument: …".
  `coordinated-start.spec.ts` and `session-actions.spec.ts` pass, and with `main`'s `src/` under them three of their
  tests fail (the held line missing, the command typed, `update` asked). `batch-coordination.spec.ts`'s first command
  was the bare word `where`, which P6a refuses: it is now `where am I`, which the fake takes.

## Close

- **Outcome:** done. An ask's first command is `claude`'s own prompt argument, last after a `--`, never typed: at
  once with no setup script, and with one, the session is held with no process until the script ends with 0 (its
  terminal says so). A failed setup starts `claude` with no prompt and types the command unsent, as before. A one-word
  prompt is refused at the ask. *Plans*' *Start* and a found worktree's command stay typed.
- **Tests:** `pnpm check` passed (1193 unit tests). e2e: `coordinated-start.spec.ts`, `session-actions.spec.ts` and
  `batch-coordination.spec.ts` pass, and three of their tests fail with `main`'s `src/` under them; the full `pnpm e2e`
  passed once too (50 tests, 4.4 min), since every start goes through the changed `startSessionAt`. `pnpm e1 checks
  --only prompt-argument` PASS on 2.1.346 (Haiku, four turns). No `ci:report`: the train's gate is the lead's.
- **Manual verification:** waits for the batch's manual-check row, once the batch is on `main`: a lead's
  `start_sessions` of three entries with long first commands, in a repo with a setup script; each tab says Claude
  waits on setup, then each command runs with no key typed and no Enter by hand.
- **ADRs written:** none new; ADR 0015 amended (the prompt argument, the bare-word refusal, the setup script holding
  such a session's start). `CLAUDE.md`'s *Settings run only what ADR 0015 names* names it.
- **Retro:** the opening trial changed two Plan items before any code: a prompt after the user's extra arguments is
  eaten by a flag of several values, and `--` doesn't stop a subcommand. Rule added to `CLAUDE.md` → *Trial while
  planning* (maintainer). Also seen: the planned `touches` missed `src/main/sessions.ts`, since the window opens the
  *Setup* tab for a session id that must already exist; and P6a reached a spec outside the boundary
  (`batch-coordination.spec.ts`'s `where`).
- **Deferred:** a follow-up for the lead: nothing sends typed text any more (`FirstCommands` only types unsent), so
  `typePrompt`'s send path and its T5-41 Enter check (`src/main/agents/claude/typing.ts`, `sendCheck` in
  `src/main/sessions.ts`) and e1's `prompt-sent` have no caller in the app: remove them, or keep them for a later
  sender.
- **Deviations:** `--` before the prompt (P1, P6) and P6a, the one-word refusal, from the opening trial; P9 added;
  `src/main/sessions.ts` (a held session), `src/main/api/action-tools.ts` (the tools' description of a first
  command), `docs/guide.md` and `e2e/batch-coordination.spec.ts` touched beyond the planned list. Keys typed into a
  held session are dropped until Claude starts.
- **Next hint:** the follow-up above, before anything else builds on typed-and-sent prompts.
