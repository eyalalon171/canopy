# E1 harness

Experiment E1 from the [design brief](../../docs/research/briefs/canopy-design-brief.md): can Claude Code hooks,
injected per session with `--settings` ([ADR 0003](../../docs/adr/0003-per-session-hook-injection.md)), drive
Canopy's status lights? Sprint [0.2](../../docs/sprints/phase-0/sprint-0.2-status-spike.md).

The harness runs real `claude` sessions in pseudo-terminals it owns (node-pty), renders each screen with a headless
xterm, and receives hook events on one listener over two transports — `http` hooks and async `command` hooks that
forward to a Unix socket. Screen changes and hook arrivals share one clock, so latencies are comparable.

## Running it

Needs a signed-in `claude` on your PATH. **It runs real sessions on Haiku and uses your account's usage**, which is
why it isn't part of `pnpm check` or CI.

```bash
pnpm e1 smoke                          # one short turn per transport: proves the plumbing (~2 turns)
pnpm e1 run --rounds 7 --sessions 3    # the E1 scenarios (~84 short turns, ~3 minutes)
pnpm e1 merge                          # do --settings hooks add to a project's own hooks? (1 turn)
pnpm e1 analyze <run dir>              # re-score a finished run
pnpm e1 watch                          # the light, live, for a session you drive yourself (no tokens of its own)
```

`run` starts a fresh session per round and drives a plain turn, a permission prompt, an `AskUserQuestion`, an
interrupt (Esc) and an exit (`/exit`, double Ctrl-C or SIGKILL in rotation). It records when the harness acted and
when the screen showed each transition (`truths.jsonl`), every hook event over both transports (`events.jsonl`) and
the session registry's `status` changes (`registry.jsonl`), then scores four sources — command hooks, http hooks, the
registry, and the rule Canopy uses (command hooks + registry, ADR 0003) — against the E1 criteria in `verdict.md`.

Each run writes `tools/e1-harness/runs/<timestamp>/` (gitignored).

## As a regression check

Run `pnpm e1 run --rounds 2 --sessions 2` and `pnpm e1 merge` after upgrading Claude Code. The
`command+registry` rows must stay PASS. A failure means a signal Canopy depends on changed: read `verdict.md`, then
the screens in `failures.txt`, before changing the adapter.

The screen patterns the harness uses as ground truth are in `src/scenarios.ts` (`SCREEN`); they were read from
Claude Code 2.1.336 and are the first thing to check when a run fails on a newer version.

## What it touches on your machine

- Test sessions run in stable folders under the system temp directory (`canopy-e1/<slot>`). The first time, Claude
  Code asks whether to trust each folder; the harness answers yes, and Claude Code records that in its own config,
  as it does for any folder you trust.
- It never reads or writes your Claude Code settings: hooks are passed with `--settings` for each test session only.
- It reads the `status` field of each test session's `~/.claude/sessions/<pid>.json` (read-only), never the
  `.key` files beside it.
- Permission scenarios create empty files `e1-<round>.txt` in the test folders.
