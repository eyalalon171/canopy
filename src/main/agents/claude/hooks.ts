/**
 * Claude Code specifics for hooks (ADR 0003, ADR 0006): the settings file passed with `--settings`, and the launch
 * arguments. Used by the Claude adapter (`index.ts`) behind the boundary of ADR 0004.
 */

import { USER_STATUSLINE_ENV } from './statusline';

/** Events Canopy observes. Those that take a matcher get `*`. */
const MATCHER_EVENTS = [
  'SessionStart',
  'PreToolUse',
  'PermissionRequest',
  'PostToolUse',
  'PostToolUseFailure',
  'Notification',
  'StopFailure',
  'SessionEnd',
  // `/compact` (sprint 2.7): a compacting session shows *working*.
  'PreCompact',
] as const;
const PLAIN_EVENTS = ['UserPromptSubmit', 'Stop'] as const;

export const OBSERVED_EVENTS: readonly string[] = [...MATCHER_EVENTS, ...PLAIN_EVENTS];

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

/** The allow rules for the API's read tools: in default mode they run with no prompt (P1 trial). */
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

interface Handler {
  type: 'command';
  command: string;
  async: true;
}

interface MatcherGroup {
  matcher?: string;
  hooks: Handler[];
}

export interface HookSettings {
  hooks: Record<string, MatcherGroup[]>;
  /** The session API's read tools, allowed (sprint 5.4, P4). */
  permissions?: { allow: string[] };
  /** Canopy's status line (sprint 2.1, ADR 0011). */
  statusLine?: { type: 'command'; command: string; padding?: number; refreshInterval?: number };
}

export function buildHookSettings(
  statusLine?: HookSettings['statusLine'],
  /** The session API's tools to allow (sprint 5.4); none when the session has no API. */
  apiTools: readonly string[] = [],
): HookSettings {
  const handler: Handler = { type: 'command', command: FORWARD_COMMAND, async: true };
  const start: Handler = { type: 'command', command: SESSION_START_COMMAND, async: true };
  const hooks: Record<string, MatcherGroup[]> = {};
  for (const event of MATCHER_EVENTS) {
    hooks[event] = [{ matcher: '*', hooks: [event === 'SessionStart' ? start : handler] }];
  }
  for (const event of PLAIN_EVENTS) hooks[event] = [{ hooks: [handler] }];
  return {
    hooks,
    ...(statusLine === undefined ? {} : { statusLine }),
    ...(apiTools.length === 0 ? {} : { permissions: { allow: apiAllowRules(apiTools) } }),
  };
}

/**
 * Arguments for `claude`. A new session's conversation gets Canopy's id. No `--permission-mode`: the user's own
 * settings decide (T1-4, maintainer 2026-12-04).
 *
 * The workflow plugin (sprint 5.3): `--plugin-dir <dir>` loads it for this session only, beside `--settings`, and
 * changes no file. On 2.1.339 it loads with no prompt of its own, the user's plugins and MCP servers still load, and
 * it stays loaded through `/clear`, `/compact`, `/resume` and `--resume` (sprint 5.3 Log). It's passed on a reopen
 * too: `--resume` doesn't remember it.
 *
 * The session API (sprint 5.4, P4): `--mcp-config <JSON>` adds Canopy's MCP server for this session only; the user's
 * own servers still load (P1 trial). `-n <name>` names the session (P5): Claude Code shows it in `/status`, on the input
 * box and to other sessions' `ListAgents`, and a message sent to the name arrives (P1 trial).
 *
 * Resuming (sprint 1.5): `--resume <id>` opens the saved conversation and keeps its id in every hook and in the
 * registry, unless `--fork-session` is passed (trial on 2.1.337, sprint 1.5 Log). An id with no conversation prints
 * "No conversation found with session ID: <id>" and exits with code 1. The conversation resumed may not be Canopy's
 * id: the session may have switched to another one (sprint 2.1, P13).
 */
export function claudeArgs(
  settingsPath: string,
  sessionId: string,
  resumeConversation?: string,
  extraArgs: readonly string[] = [],
  /** Canopy's workflow plugin, when the session's repo has it on (sprint 5.3). */
  pluginDir?: string,
  /** The session API (sprint 5.4): its MCP config and the session's name, when Canopy gives them. */
  api: { readonly mcpConfig?: string; readonly name?: string } = {},
): string[] {
  // `--mcp-config` takes several values: a flag of Canopy's always follows it, so nothing after it is read as one.
  const mcp = api.mcpConfig === undefined ? [] : ['--mcp-config', api.mcpConfig];
  const own =
    resumeConversation === undefined
      ? ['--settings', settingsPath, ...mcp, '--session-id', sessionId]
      : ['--settings', settingsPath, ...mcp, '--resume', resumeConversation];
  const plugin = pluginDir === undefined ? [] : ['--plugin-dir', pluginDir];
  const name = api.name === undefined ? [] : ['-n', api.name];
  return [...own, ...plugin, ...name, ...extraArgs];
}

/** Variables of VS Code's own terminal, inherited when Canopy is started from one. */
function fromVsCodeTerminal(key: string): boolean {
  return key === 'TERM_PROGRAM' || key === 'TERM_PROGRAM_VERSION' || key.startsWith('VSCODE_');
}

/**
 * The environment for a session: the user's, minus variables that would make `claude` think it runs inside another
 * Claude Code session (when Canopy itself was started from one), plus the socket path and terminal capabilities.
 *
 * No IDE link (sprint 1.5, maintainer 2026-12-05). Started from a VS Code terminal, Canopy would pass on
 * `TERM_PROGRAM=vscode`. Claude then believes it runs in VS Code's terminal and connects to whichever VS Code window has
 * the folder open, showing that window's open file ("In Untitled-2"). So VS Code's terminal variables are dropped,
 * since Canopy's terminal isn't VS Code's. `CLAUDE_CODE_AUTO_CONNECT_IDE=false` also keeps a user's `autoConnectIde`
 * setting from linking a Canopy session to an editor; `/ide` in the session still connects on purpose. Checked on
 * 2.1.337 with `/status`: with either change, Claude makes no attempt to connect.
 */
export function claudeEnv(
  base: Readonly<Record<string, string | undefined>>,
  socketPath: string,
  /** Canopy's id for the session, which tags every report (sprint 2.1, P13). */
  sessionId: string,
  /** The user's own status line command, which Canopy's runs (sprint 2.1, ADR 0011). */
  userStatusLine?: string,
  /** The session API's socket and this session's secret (sprint 5.4). */
  api?: { readonly socketPath: string; readonly secret: string },
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(base)) {
    if (value === undefined) continue;
    if (key === 'CLAUDECODE' || key.startsWith('CLAUDE_CODE_') || fromVsCodeTerminal(key)) continue;
    // Never one inherited from an enclosing Canopy session: only the user's own, found for this session. Nor an
    // enclosing session's API, which would let this one call it under the other's name.
    if (key === USER_STATUSLINE_ENV || key === API_SOCKET_ENV || key === API_SECRET_ENV) continue;
    env[key] = value;
  }
  if (api !== undefined) {
    env[API_SOCKET_ENV] = api.socketPath;
    env[API_SECRET_ENV] = api.secret;
  }
  if (userStatusLine !== undefined) env[USER_STATUSLINE_ENV] = userStatusLine;
  env['TERM'] = 'xterm-256color';
  env['COLORTERM'] = 'truecolor';
  env['CLAUDE_CODE_AUTO_CONNECT_IDE'] = 'false';
  env[SOCKET_ENV] = socketPath;
  env[SESSION_ENV] = sessionId;
  return env;
}
