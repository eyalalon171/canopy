/**
 * Claude Code specifics for hooks (ADR 0003, ADR 0006): the settings file passed with `--settings`, and the launch
 * arguments. Used by the Claude adapter (`index.ts`) behind the boundary of ADR 0004.
 */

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
] as const;
const PLAIN_EVENTS = ['UserPromptSubmit', 'Stop'] as const;

export const OBSERVED_EVENTS: readonly string[] = [...MATCHER_EVENTS, ...PLAIN_EVENTS];

/** The environment variable that carries the socket path to each hook. */
export const SOCKET_ENV = 'CANOPY_HOOK_SOCKET';

/**
 * The forwarder every hook runs: the payload arrives on stdin and `nc` sends it to Canopy's socket, one connection per
 * event. ~5 ms per event on macOS and no Node needed (sprint 1.1 Log). `nc` prints nothing because Canopy never
 * replies, so the hook can't return a decision; a missing socket only makes `nc` fail, which an async hook ignores.
 */
export const FORWARD_COMMAND = `nc -U "$${SOCKET_ENV}"`;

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
}

export function buildHookSettings(): HookSettings {
  const handler: Handler = { type: 'command', command: FORWARD_COMMAND, async: true };
  const hooks: Record<string, MatcherGroup[]> = {};
  for (const event of MATCHER_EVENTS) hooks[event] = [{ matcher: '*', hooks: [handler] }];
  for (const event of PLAIN_EVENTS) hooks[event] = [{ hooks: [handler] }];
  return { hooks };
}

/**
 * Arguments for `claude`. Canopy picks the session id, so hook payloads map straight to its session. No
 * `--permission-mode`: the user's own settings decide (T1-4, maintainer 2026-12-04).
 *
 * Resuming (sprint 1.5): `--resume <id>` opens the saved conversation and keeps its id in every hook and in the
 * registry, unless `--fork-session` is passed (trial on 2.1.337, sprint 1.5 Log). An id with no conversation prints
 * "No conversation found with session ID: <id>" and exits with code 1.
 */
export function claudeArgs(settingsPath: string, sessionId: string, resume = false): string[] {
  return ['--settings', settingsPath, resume ? '--resume' : '--session-id', sessionId];
}

/**
 * The environment for a session: the user's, minus variables that would make `claude` think it runs inside another
 * Claude Code session (when Canopy itself was started from one), plus the socket path and terminal capabilities.
 */
export function claudeEnv(
  base: Readonly<Record<string, string | undefined>>,
  socketPath: string,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(base)) {
    if (value === undefined) continue;
    if (key === 'CLAUDECODE' || key.startsWith('CLAUDE_CODE_')) continue;
    env[key] = value;
  }
  env['TERM'] = 'xterm-256color';
  env['COLORTERM'] = 'truecolor';
  env[SOCKET_ENV] = socketPath;
  return env;
}
