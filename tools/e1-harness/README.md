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
pnpm e1 smoke     # one short turn per transport: proves the plumbing
```

Each run writes `tools/e1-harness/runs/<timestamp>/` (gitignored): the generated hook settings and `events.jsonl`.

## What it touches on your machine

- Test sessions run in stable folders under the system temp directory (`canopy-e1/<slot>`). The first time, Claude
  Code asks whether to trust each folder; the harness answers yes, and Claude Code records that in its own config,
  as it does for any folder you trust.
- It never reads or writes your Claude Code settings: hooks are passed with `--settings` for each test session only.
