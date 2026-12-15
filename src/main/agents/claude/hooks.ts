/**
 * Claude Code specifics for hooks (ADR 0003, ADR 0006): the settings file passed with `--settings`, and the launch
 * arguments. Used by the Claude adapter (`index.ts`) behind the boundary of ADR 0004.
 */

import {
  ANSWER_COMMAND,
  ANSWER_TIMEOUT_S,
  API_SECRET_ENV,
  apiAllowRules,
  DENIED_TOOLS,
  API_SOCKET_ENV,
  FORWARD_COMMAND,
  SESSION_ENV,
  SESSION_START_COMMAND,
  SOCKET_ENV,
} from './commands';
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
// Sprint 7.1 (P3): Claude's task list, for Fly's feed. Async forwarders like the rest: they change no light.
const PLAIN_EVENTS = ['UserPromptSubmit', 'Stop', 'TaskCreated', 'TaskCompleted'] as const;

export const OBSERVED_EVENTS: readonly string[] = [...MATCHER_EVENTS, ...PLAIN_EVENTS];

export * from './commands';

type Handler =
  | { type: 'command'; command: string; async: true }
  // Sprint 7.2 (P3): the answering hook, synchronous, with its own timeout.
  | { type: 'command'; command: string; timeout: number };

interface MatcherGroup {
  matcher?: string;
  hooks: Handler[];
}

export interface HookSettings {
  hooks: Record<string, MatcherGroup[]>;
  /**
   * The session API's tools, allowed (sprint 5.4, P4); Claude Code's own messaging, denied (sprint 5.6, ADR 0022).
   */
  permissions?: { allow: string[]; deny: string[] };
  /** Canopy's status line (sprint 2.1, ADR 0011). */
  statusLine?: { type: 'command'; command: string; padding?: number; refreshInterval?: number };
}

export function buildHookSettings(
  statusLine?: HookSettings['statusLine'],
  /**
   * The session API's tools to allow (sprint 5.4); none when the session has no API. With them, Claude Code's own
   * `SendMessage` and `ListAgents` are denied (sprint 5.6).
   */
  apiTools: readonly string[] = [],
): HookSettings {
  const handler: Handler = { type: 'command', command: FORWARD_COMMAND, async: true };
  const start: Handler = { type: 'command', command: SESSION_START_COMMAND, async: true };
  const hooks: Record<string, MatcherGroup[]> = {};
  for (const event of MATCHER_EVENTS) {
    hooks[event] = [{ matcher: '*', hooks: [event === 'SessionStart' ? start : handler] }];
  }
  for (const event of PLAIN_EVENTS) hooks[event] = [{ hooks: [handler] }];
  // Sprint 7.2 (P3): a session with the API's secret gets the answering hook beside its forwarder, the one hook that
  // waits for main.
  if (apiTools.length > 0) {
    hooks['PermissionRequest'] = [
      {
        matcher: '*',
        hooks: [handler, { type: 'command', command: ANSWER_COMMAND, timeout: ANSWER_TIMEOUT_S }],
      },
    ];
  }
  return {
    hooks,
    ...(statusLine === undefined ? {} : { statusLine }),
    ...(apiTools.length === 0
      ? {}
      : { permissions: { allow: apiAllowRules(apiTools), deny: [...DENIED_TOOLS] } }),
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
  /**
   * The first prompt (sprint 5.21, P1), already passed by `checkClaudePrompt`: last, after a `--`, so neither a flag
   * of several values in the user's extra arguments (`--add-dir <dir>`) nor a leading `-` takes it (the sprint's
   * opening trial on 2.1.346). Never with a resume (P5).
   */
  prompt?: string,
  /**
   * The repo's permission mode (sprint 7.5, P2, P3), already passed by `checkClaudePermissionMode`: after the user's
   * extra arguments, so it wins over a `--permission-mode` there (the opening trial: given twice, the last wins).
   */
  permissionMode?: string,
): string[] {
  // `--mcp-config` takes several values: a flag of Canopy's always follows it, so nothing after it is read as one.
  const mcp = api.mcpConfig === undefined ? [] : ['--mcp-config', api.mcpConfig];
  const own =
    resumeConversation === undefined
      ? ['--settings', settingsPath, ...mcp, '--session-id', sessionId]
      : ['--settings', settingsPath, ...mcp, '--resume', resumeConversation];
  const plugin = pluginDir === undefined ? [] : ['--plugin-dir', pluginDir];
  const name = api.name === undefined ? [] : ['-n', api.name];
  const first = prompt === undefined || resumeConversation !== undefined ? [] : ['--', prompt];
  const mode = permissionMode === undefined ? [] : ['--permission-mode', permissionMode];
  return [...own, ...plugin, ...name, ...extraArgs, ...mode, ...first];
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
  /** Sprint 7.1 (P10): turn on Claude's task tools, unless the user's environment already sets them. */
  taskTools = false,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(base)) {
    if (value === undefined) continue;
    // Sprint 7.1 (P10): the user's own choice of task tools is theirs, kept whatever Canopy's setting says.
    if (key === TASK_TOOLS_ENV) {
      env[key] = value;
      continue;
    }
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
  if (taskTools && env[TASK_TOOLS_ENV] === undefined) env[TASK_TOOLS_ENV] = '1'; // 7.1
  return env;
}

/**
 * Claude Code's switch for its task tools (sprint 7.1, P2 on 2.1.346): with it `1`, a session has `TaskCreate`,
 * `TaskGet`, `TaskList` and `TaskUpdate` (behind ToolSearch), and the `TaskCreated` and `TaskCompleted` hooks fire;
 * its first screen and status line are the same. Without it, neither.
 */
export const TASK_TOOLS_ENV = 'CLAUDE_CODE_ENABLE_TODO_TOOLS';
