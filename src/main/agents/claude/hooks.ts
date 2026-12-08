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

/**
 * The forwarder every hook runs: the payload arrives on stdin, is wrapped as `{"canopy_session": …, "hook": …}`, and
 * `nc` sends it to Canopy's socket, one connection per event. ~5 ms per event on macOS and no Node needed (sprint 1.1
 * Log). `nc` prints nothing because Canopy never replies, so the hook can't return a decision; a missing socket only
 * makes `nc` fail, which an async hook ignores. Canopy's id is a UUID it made, so it needs no escaping.
 */
export const FORWARD_COMMAND = `{ printf '{"${ENVELOPE_SESSION_KEY}":"%s","hook":' "$${SESSION_ENV}"; cat; printf '}'; } | nc -U "$${SOCKET_ENV}"`;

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
  /** Canopy's status line (sprint 2.1, ADR 0011). */
  statusLine?: { type: 'command'; command: string; padding?: number; refreshInterval?: number };
}

export function buildHookSettings(statusLine?: HookSettings['statusLine']): HookSettings {
  const handler: Handler = { type: 'command', command: FORWARD_COMMAND, async: true };
  const hooks: Record<string, MatcherGroup[]> = {};
  for (const event of MATCHER_EVENTS) hooks[event] = [{ matcher: '*', hooks: [handler] }];
  for (const event of PLAIN_EVENTS) hooks[event] = [{ hooks: [handler] }];
  return statusLine === undefined ? { hooks } : { hooks, statusLine };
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
): string[] {
  const own =
    resumeConversation === undefined
      ? ['--settings', settingsPath, '--session-id', sessionId]
      : ['--settings', settingsPath, '--resume', resumeConversation];
  const plugin = pluginDir === undefined ? [] : ['--plugin-dir', pluginDir];
  return [...own, ...plugin, ...extraArgs];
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
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(base)) {
    if (value === undefined) continue;
    if (key === 'CLAUDECODE' || key.startsWith('CLAUDE_CODE_') || fromVsCodeTerminal(key)) continue;
    // Never one inherited from an enclosing Canopy session: only the user's own, found for this session.
    if (key === USER_STATUSLINE_ENV) continue;
    env[key] = value;
  }
  if (userStatusLine !== undefined) env[USER_STATUSLINE_ENV] = userStatusLine;
  env['TERM'] = 'xterm-256color';
  env['COLORTERM'] = 'truecolor';
  env['CLAUDE_CODE_AUTO_CONNECT_IDE'] = 'false';
  env[SOCKET_ENV] = socketPath;
  env[SESSION_ENV] = sessionId;
  return env;
}
