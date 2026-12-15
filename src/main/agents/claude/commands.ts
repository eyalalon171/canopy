/**
 * The shell commands Claude Code runs for Canopy (ADR 0006): the hooks' forwarders and the session API's bridge
 * (sprint 5.4), with the variables and keys they use. No imports, so the e1 harness runs them as shipped
 * (`session-api` and `session-name` in `pnpm e1 checks`).
 */

/** The environment variable that carries the socket path to each hook. */
export const SOCKET_ENV = 'CANOPY_HOOK_SOCKET';

/**
 * The environment variable that carries Canopy's own id for the session (sprint 2.1, P13). Claude Code's
 * `session_id` changes when the user runs `/resume` or `/clear` inside the session (trial, sprint 2.1 Log), so every
 * report is tagged with this instead, and main routes by it (ADR 0006, amended).
 */
export const SESSION_ENV = 'CANOPY_SESSION';

/** The key that carries Canopy's session id in every report on the socket. */
export const ENVELOPE_SESSION_KEY = 'canopy_session';

/** The variable Claude Code names each session's inbox in (sessions brief; P1 trial). */
export const INBOX_ENV = 'CLAUDE_CODE_MESSAGING_SOCKET';

/** The key that carries the session's inbox in its `SessionStart` report (sprint 5.4, P6). */
export const ENVELOPE_INBOX_KEY = 'canopy_inbox';

/**
 * The forwarder every hook runs: the payload arrives on stdin, is wrapped as `{"canopy_session": …, "hook": …}`, and
 * `nc` sends it to Canopy's socket, one connection per event. ~5 ms per event on macOS and no Node needed (sprint 1.1
 * Log). `nc` prints nothing because Canopy never replies, so the hook can't return a decision; a missing socket only
 * makes `nc` fail, which an async hook ignores. Canopy's id is a UUID it made, so it needs no escaping.
 */
export const FORWARD_COMMAND = `{ printf '{"${ENVELOPE_SESSION_KEY}":"%s","hook":' "$${SESSION_ENV}"; cat; printf '}'; } | nc -U "$${SOCKET_ENV}"`;

/**
 * The session API (sprint 5.4): the socket and the session's secret reach the MCP bridge in the session's
 * environment, which the bridge's process inherits (P1 trial, 2.1.340).
 */
export const API_SOCKET_ENV = 'CANOPY_API_SOCKET';
export const API_SECRET_ENV = 'CANOPY_API_SECRET';

/** The MCP server's name in the session: its tools are `mcp__canopy__<tool>`. */
export const API_SERVER_NAME = 'canopy';

/**
 * The MCP server Claude Code starts for the session API: a bridge to Canopy's API socket, `sh` and `nc` only, as the
 * hooks' forwarder. Its first line names the caller, Canopy's id for the session and its secret; then `cat` carries
 * MCP's JSON-RPC lines both ways. Measured in the P1 trial (2.1.340): the server loads with no prompt, before the
 * input box, and `nc -U` passes MCP through unchanged. Every value comes from the environment, so the config is the
 * same for every session and holds no secret: `ps` shows a command line to anyone, an environment only to its user.
 */
export const API_BRIDGE_COMMAND = `{ printf '%s %s\\n' "$${SESSION_ENV}" "$${API_SECRET_ENV}"; cat; } | nc -U "$${API_SOCKET_ENV}"`;

/** The `--mcp-config` value, a JSON string: no file is written (P1 trial). */
export function apiMcpConfig(): string {
  return JSON.stringify({
    mcpServers: {
      [API_SERVER_NAME]: { type: 'stdio', command: 'sh', args: ['-c', API_BRIDGE_COMMAND] },
    },
  });
}

/**
 * Claude Code's own messaging tools, denied in every session that has Canopy's API (sprint 5.6, ADR 0022): every
 * message goes through Canopy's `message` tool, which applies the trust rule and keeps the log, and `sessions` lists
 * what `ListAgents` would. A deny rule takes the bare tool name (Claude Code's docs); denied, `SendMessage` is gone and
 * `ToolSearch` finds no match (sprint 5.4, P1), while posts to the session's own inbox still arrive (sprint 5.6, P1).
 */
export const DENIED_TOOLS: readonly string[] = ['SendMessage', 'ListAgents'];

/**
 * The allow rules for the API's tools: in default mode they run with no prompt (sprint 5.4, P1 trial). The read tools,
 * and since 5.6 `message`, whose trust rule is Canopy's (maintainer, 2026-12-09).
 */
export function apiAllowRules(tools: readonly string[]): string[] {
  return tools.map((tool) => `mcp__${API_SERVER_NAME}__${tool}`);
}

/**
 * The forwarder `SessionStart` runs (sprint 5.4, P6): the hooks' own, plus the session's inbox, Claude Code's
 * messaging socket, which every hook's environment carries (P1 trial: `/tmp/cc-socks/<pid>.sock`). Only a path of
 * plain characters is sent, so the envelope stays valid JSON whatever the variable holds; the token beside it is
 * never read.
 */
export const SESSION_START_COMMAND = `i=$${INBOX_ENV}; case "$i" in /*) case "$i" in *[!A-Za-z0-9/._-]*) i= ;; esac ;; *) i= ;; esac; { printf '{"${ENVELOPE_SESSION_KEY}":"%s","${ENVELOPE_INBOX_KEY}":"%s","hook":' "$${SESSION_ENV}" "$i"; cat; printf '}'; } | nc -U "$${SOCKET_ENV}"`;

/** The envelope keys of the answering hook's report (sprint 7.2, P3): it waits for main's reply, and names its secret. */
export const ENVELOPE_ANSWER_KEY = 'canopy_answer';
export const ENVELOPE_SECRET_KEY = 'canopy_secret';

/**
 * The answering hook (sprint 7.2, P3; ADR 0026): a synchronous `PermissionRequest` hook that sends its payload, with
 * the session's API secret (ADR 0021), to Canopy's hook socket and prints what Canopy replies, which is Claude Code's
 * decision; nothing when Canopy has nothing to say. `sh` and `nc` only, as the forwarder (ADR 0006, amended).
 *
 * Measured on 2.1.347 (sprint 7.2 Log, P1 (b)): macOS's `nc` quits as soon as its input ends, dropping the reply, so
 * the payload's writer holds `nc`'s input open with a space every 5 s (JSON whitespace) until Canopy replies and
 * closes; `nc` then exits within about 1 s. The writer runs in the background so the hook ends when `nc` does, and quits
 * at its next write after that. It reads the hook's stdin as fd 3, saved before it starts: `sh` gives a background job
 * `/dev/null` as its stdin, and Linux's `dash` does so before a `<&0` on the job, which then reads nothing (the train
 * of 2026-12-15, on Ubuntu 24.04).
 * With nothing listening `nc` fails at once, prints nothing, and the hook exits 0: the dialog stays in the terminal.
 */
export const ANSWER_COMMAND = `( exec 3<&0; { printf '{"${ENVELOPE_SESSION_KEY}":"%s","${ENVELOPE_SECRET_KEY}":"%s","${ENVELOPE_ANSWER_KEY}":1,"hook":' "$${SESSION_ENV}" "$${API_SECRET_ENV}"; cat <&3; printf '}'; while sleep 5; do printf ' ' || exit 0; done; } & ) 2>/dev/null | nc -U "$${SOCKET_ENV}" 2>/dev/null; exit 0`;

/**
 * How long the answering hook waits for Fly's answer, in seconds (maintainer, 2026-12-15, P3): a day. At its timeout
 * Claude Code ends the hook and the dialog stays answerable in the terminal (P1 (b)); main closes it sooner, once its
 * dialog is gone (P12).
 */
export const ANSWER_TIMEOUT_S = 86_400;
