# 0006 — Hook transport: async command hooks to a Unix socket

- **Status:** Accepted
- **Date:** 2026-12-04
- **Sprint / PR:** [0.2](../sprints/phase-0/sprint-0.2-status-spike.md), from E1's measurements, with the maintainer

## Context

Canopy's hooks ([ADR 0003](0003-per-session-hook-injection.md)) must reach the Canopy process. Claude Code offers
two handler types that can do it, and E1 ran both on every event of the same 21 sessions:

| | `type: "http"` to a local URL | `type: "command"`, `async: true`, forwarding to a Unix socket |
|---|---|---|
| Latency (median, vs the screen) | permission −12 ms, prompt 165 ms, turn end −24 ms | permission 50 ms, prompt 230 ms, turn end 40 ms |
| Every timing criterion | met | met |
| Blocks Claude? | yes: synchronous, up to its timeout if Canopy is slow or stuck | never |
| `SessionStart` | never delivered | delivered |
| Cost | none per event | one short process per event |

## Decision

Canopy's hooks are **async command hooks**: each runs a small forwarder that writes the payload, as one JSON line,
to a Unix socket Canopy listens on. The socket path reaches the hook through an environment variable Canopy sets on
the session (`CANOPY_HOOK_SOCKET` in the harness). The forwarder never prints to stdout and always exits 0, so it
can't make a decision or disturb the session if Canopy isn't listening.

## Alternatives considered

- **HTTP hooks** — faster by ~50–60 ms and no process per event, but a slow or hung Canopy would stall every tool
  call up to the hook timeout, and `SessionStart` never arrives.

## Consequences

- One process start per event. The harness's forwarder is a Node script; Phase 1 should use something lighter if
  per-event cost shows up (a compiled helper, or a shell one-liner), keeping the same contract.
- *Amended 2026-12-04 (sprint 1.1):* the forwarder is **`nc -U "$CANOPY_HOOK_SOCKET"`**, and each connection
  carries one JSON object, and Canopy closes the connection once the object is complete (Linux's OpenBSD `nc` waits
  for the other side to close; macOS's doesn't), dropping any connection idle for 5 s. Measured per
  event: `nc` ~5 ms, a compiled C helper ~9 ms, a Node script ~29 ms, Electron's binary as Node ~109 ms; all
  delivered every event. `nc` ships with macOS and needs no Node on the user's machine. On Linux it needs the OpenBSD
  `netcat` (the Phase 4 Linux build checks for it).
- *Amended 2026-12-05 (sprint 2.1, P13):* **each report carries Canopy's id for its session.** Claude Code's
  `session_id` changes when the user runs `/resume` or `/clear` inside a session (ADR 0003, amended), so it can't
  route reports. Canopy sets `CANOPY_SESSION=<its id>` on each `claude`; hook commands inherit it. The forwarder
  wraps the payload: `{ printf '{"canopy_session":"%s","hook":' "$CANOPY_SESSION"; cat; printf '}'; } | nc -U
  "$CANOPY_HOOK_SOCKET"`, still one JSON object per connection, still `sh` and `nc` only. The status line sends
  `{"canopy_session": …, "canopy_status": …}` ([ADR 0011](0011-usage-from-the-status-line.md)). Main routes by
  `canopy_session`; a payload without it is dropped. Canopy's id is a UUID it made, so it needs no escaping.
- Unix sockets mean the Windows port (deferred) needs a named pipe instead.
- Revisit if Claude Code gains an async HTTP hook or a push channel for session state.
- *Amended 2026-12-15 (sprint [7.2](../sprints/phase-7/sprint-7.2-fly-answer.md), [ADR 0026](0026-answering-from-the-window.md)):
  **one hook answers, over the same socket.** A session with the session API's secret also runs Canopy's answering
  hook beside `PermissionRequest`'s forwarder: synchronous, with a day's `timeout`, still `sh` and `nc` only. Its
  envelope carries `canopy_session`, `canopy_secret` (the session's API secret, [ADR 0021](0021-session-api.md)) and
  `canopy_answer: 1`. For that connection alone the socket is two-way: main holds it, checks the secret in constant
  time, and writes the hook's reply (or nothing) and closes. Every other connection is as before, one JSON object in,
  closed by main, and never answered. macOS's `nc` quits when its input ends, so the hook's writer stays in the
  background with its stdin kept (`<&0`) and writes a space every 5 s until main closes; `nc` exits about 1 s after
  (P1 (b), 2.1.347). With Canopy not listening, the hook prints nothing and exits 0 at once.
