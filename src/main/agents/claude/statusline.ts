/**
 * Usage from Claude Code's status line (ADR 0011, sprint 2.1, P9). Claude Code runs a session's `statusLine` command
 * at start and after each reply, with a JSON object on stdin that holds the session's context use and cost and, for
 * subscribers, the plan's limits (`rate_limits`). Canopy passes its own command with `--settings`:
 *
 * - it sends the JSON to Canopy's hook socket, wrapped as `{"canopy_status": …}` so it can't be taken for a hook;
 * - it runs the user's own status line command with the same input, so the terminal shows what it shows outside
 *   Canopy. A `statusLine` passed with `--settings` replaces the user's (trial on 2.1.337, sprint 2.1 Log), so Canopy
 *   reads the user's from Claude Code's settings files, read-only, and hands it over in an environment variable.
 *
 * Measured on 2.1.337 (sprint 2.1 Log): before the first reply `context_window.used_percentage` is null, the cost 0
 * and `rate_limits` absent; after it, `rate_limits.five_hour` and `seven_day` carry `used_percentage` and
 * `resets_at` (seconds since 1970).
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import type {
  PlanLimit,
  PlanLimits,
  ReviewState,
  SessionPullRequest,
  SessionUsage,
} from '../../../shared/api';
import { browserUrl } from '../../terminal-links';

/** The environment variable that carries the user's own status line command to Canopy's. */
export const USER_STATUSLINE_ENV = 'CANOPY_USER_STATUSLINE';

/** The key Canopy's status line wraps the JSON in, on the hook socket, beside `canopy_session` (sprint 2.1, P13). */
export const STATUS_KEY = 'canopy_status';

/**
 * Canopy's status line command, as a script. The JSON goes to the socket in the background, so a slow or missing
 * socket never holds up the status line; then the user's command (if any) runs with the same input, through `sh -c`,
 * and its output is the status line. Tested against the real `nc` and `sh`.
 */
export const STATUSLINE_SCRIPT = `#!/bin/sh
# Canopy's status line (ADR 0011): forwards Claude Code's status JSON to Canopy, then shows the user's own.
input=$(cat)
( printf '{"canopy_session":"%s","${STATUS_KEY}":%s}' "$CANOPY_SESSION" "$input" | nc -U "$CANOPY_HOOK_SOCKET" >/dev/null 2>&1 & )
if [ -n "\${${USER_STATUSLINE_ENV}:-}" ]; then
  printf '%s' "$input" | sh -c "$${USER_STATUSLINE_ENV}"
fi
`;

/** The parts of a user's `statusLine` setting Canopy carries over. */
export interface UserStatusLine {
  readonly command: string;
  readonly padding?: number;
  readonly refreshInterval?: number;
}

/** Claude Code's settings folder: `$CLAUDE_CONFIG_DIR`, or `~/.claude`. */
export function configDir(env: Readonly<Record<string, string | undefined>>): string {
  const config = env['CLAUDE_CONFIG_DIR'];
  return config !== undefined && config !== '' ? config : join(homedir(), '.claude');
}

/**
 * The settings files that can hold a session's `statusLine`, strongest first, as Claude Code ranks them: the
 * folder's local and shared project settings, then the user's.
 */
export function settingsFiles(
  folder: string,
  env: Readonly<Record<string, string | undefined>>,
): string[] {
  return [
    join(folder, '.claude', 'settings.local.json'),
    join(folder, '.claude', 'settings.json'),
    join(configDir(env), 'settings.json'),
  ];
}

function asStatusLine(value: unknown): UserStatusLine | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  if (v['type'] !== 'command' || typeof v['command'] !== 'string' || v['command'].trim() === '') {
    return undefined;
  }
  const padding = v['padding'];
  const refreshInterval = v['refreshInterval'];
  return {
    command: v['command'],
    ...(typeof padding === 'number' ? { padding } : {}),
    ...(typeof refreshInterval === 'number' && refreshInterval >= 1 ? { refreshInterval } : {}),
  };
}

/**
 * The user's own status line: the first `statusLine` found in `files`, read-only. Only that key is used. A file that's
 * missing or isn't valid JSON is skipped, as if it had none.
 */
export function userStatusLine(files: readonly string[]): UserStatusLine | undefined {
  for (const file of files) {
    let settings: unknown;
    try {
      settings = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      continue;
    }
    if (typeof settings !== 'object' || settings === null) continue;
    if (!('statusLine' in settings)) continue;
    // A statusLine that isn't a command (or is malformed) still wins over weaker files, as it would in Claude Code.
    return asStatusLine((settings as Record<string, unknown>)['statusLine']);
  }
  return undefined;
}

/** The `statusLine` setting Canopy passes: its own script, with the user's padding and refresh interval. */
export function statusLineSetting(
  scriptPath: string,
  user: UserStatusLine | undefined,
): { type: 'command'; command: string; padding?: number; refreshInterval?: number } {
  return {
    type: 'command',
    command: `sh "${scriptPath}"`,
    ...(user?.padding === undefined ? {} : { padding: user.padding }),
    ...(user?.refreshInterval === undefined ? {} : { refreshInterval: user.refreshInterval }),
  };
}

function finite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function limit(value: unknown): PlanLimit | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  const used = finite(v['used_percentage']);
  const resets = finite(v['resets_at']);
  if (used === undefined || resets === undefined) return undefined;
  return { usedPercent: used, resetsAt: resets * 1000 };
}

/** The session and the status JSON a wrapped status line payload carries, or undefined if it isn't one. */
export function statusOf(
  payload: Readonly<Record<string, unknown>>,
): { sessionId: string; status: Readonly<Record<string, unknown>> } | undefined {
  const status = payload[STATUS_KEY];
  if (typeof status !== 'object' || status === null || Array.isArray(status)) return undefined;
  const sessionId = (status as Record<string, unknown>)['session_id'];
  if (typeof sessionId !== 'string') return undefined;
  return { sessionId, status: status as Readonly<Record<string, unknown>> };
}

/**
 * How far below its auto-compact window a session compacts on its own, in tokens (sprint 2.11 trial on 2.1.339,
 * sprint Log): with a 100k window it compacted between 66.2k and 70.3k tokens, with 150k between 115.8k and 119.9k,
 * and the docs give 367K of a 400K window. A fixed % fits none of them; the window less about 33k fits all three.
 */
export const AUTOCOMPACT_BUFFER_TOKENS = 33_000;

/** Claude Code's setting of the % of the auto-compact window at which it compacts, 1–100 (docs, read 2026-12-08). */
export const AUTOCOMPACT_PCT_ENV = 'CLAUDE_AUTOCOMPACT_PCT_OVERRIDE';

/**
 * The override of where sessions compact, from an environment, or undefined. `sessionCompactOverride` picks which
 * environment counts.
 */
export function compactOverride(
  env: Readonly<Record<string, string | undefined>>,
): number | undefined {
  const raw = env[AUTOCOMPACT_PCT_ENV];
  if (raw === undefined || raw.trim() === '') return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 1 && value <= 100 ? value : undefined;
}

/**
 * The value a settings file's `env` gives the override, read-only, or undefined if it gives none. Only that one key is
 * read. Claude Code passes a number on as its string (T2-26 trial on 2.1.340: `55` won over another file's `"70"`).
 */
function settingsOverride(file: string): string | undefined {
  let settings: unknown;
  try {
    settings = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
  if (typeof settings !== 'object' || settings === null) return undefined;
  const env = (settings as Record<string, unknown>)['env'];
  if (typeof env !== 'object' || env === null) return undefined;
  const value = (env as Record<string, unknown>)[AUTOCOMPACT_PCT_ENV];
  if (typeof value === 'string') return value;
  return typeof value === 'number' ? String(value) : undefined;
}

/**
 * The override a session runs with (ADR 0011, amended by T2-26): the first of `files` (strongest first, as
 * `settingsFiles` lists them) whose `env` sets it, else the environment Canopy starts the session with. A settings
 * file's `env` beats the launch environment, and the files merge key by key (T2-26 trial on 2.1.340).
 */
export function sessionCompactOverride(
  files: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
): number | undefined {
  for (const file of files) {
    const value = settingsOverride(file);
    if (value !== undefined) return compactOverride({ [AUTOCOMPACT_PCT_ENV]: value });
  }
  return compactOverride(env);
}

/**
 * Where the session compacts on its own, as a % of its auto-compact window, the scale `used_percentage` is on
 * (sprint 2.11, P9). The window isn't reported, but `used_percentage` is `total_input_tokens` over it (docs, and the
 * trial), so each report with both gives it. An override lowers the point; it never raises it past the default
 * (docs). Undefined when the report can't tell (no reply yet, or a report at 0 right after a compaction).
 */
export function compactPercent(
  context: Readonly<Record<string, unknown>>,
  override?: number,
): number | undefined {
  const used = finite(context['used_percentage']);
  const tokens = finite(context['total_input_tokens']);
  if (used === undefined || tokens === undefined || used <= 0 || tokens <= 0) return undefined;
  const window = (tokens * 100) / used;
  const point = Math.max(0, ((window - AUTOCOMPACT_BUFFER_TOKENS) * 100) / window);
  return override === undefined ? point : Math.min(point, override);
}

const REVIEW_STATES: readonly ReviewState[] = ['draft', 'pending', 'approved', 'changes_requested'];

/**
 * The open pull request the status line names (sprint 2.11, P6): `pr`, which mirrors the PR badge in Claude Code's
 * footer, with `number`, `url`, `review_state` (which may be absent on its own) and `kind: "mr"` for a GitLab merge
 * request (docs, read 2026-12-08). Absent until a PR is found and once it merges or closes. The trial on 2.1.339 saw
 * it 1.6 s after start, before any turn. Undefined unless the number is a positive integer and the URL one main may
 * open (`http` or `https`, ADR 0019).
 */
export function pullRequestFrom(
  status: Readonly<Record<string, unknown>>,
): { pullRequest: SessionPullRequest; url: string } | undefined {
  const pr = status['pr'];
  if (typeof pr !== 'object' || pr === null) return undefined;
  const v = pr as Record<string, unknown>;
  const number = v['number'];
  const url = v['url'];
  if (typeof number !== 'number' || !Number.isInteger(number) || number <= 0) return undefined;
  // Only what ADR 0019 lets main hand to the browser.
  const web = browserUrl(url);
  if (web === undefined) return undefined;
  const state = REVIEW_STATES.find((s) => s === v['review_state']);
  return {
    pullRequest: {
      number,
      kind: v['kind'] === 'mr' ? 'mr' : 'pr',
      ...(state === undefined ? {} : { reviewState: state }),
    },
    url: web,
  };
}

/**
 * Canopy's usage from a status JSON: the session's context % (of the auto-compact limit, as Claude Code shows it) and
 * estimated cost, and the plan's limits when it has them (undefined otherwise: API-key users, or before a reply).
 */
export function usageFrom(
  status: Readonly<Record<string, unknown>>,
  /** Where sessions compact, if Canopy's environment overrides it (`compactOverride`). */
  override?: number,
): {
  usage: SessionUsage;
  limits: PlanLimits | undefined;
  /** The address of `usage.pullRequest`, kept in main (sprint 2.11, P7). */
  pullRequestUrl?: string;
} {
  const context = status['context_window'];
  const cost = status['cost'];
  const contextPercent =
    typeof context === 'object' && context !== null
      ? finite((context as Record<string, unknown>)['used_percentage'])
      : undefined;
  const costUsd =
    typeof cost === 'object' && cost !== null
      ? finite((cost as Record<string, unknown>)['total_cost_usd'])
      : undefined;
  const point =
    typeof context === 'object' && context !== null
      ? compactPercent(context as Record<string, unknown>, override)
      : undefined;
  const pr = pullRequestFrom(status);
  const usage: SessionUsage = {
    ...(contextPercent === undefined ? {} : { contextPercent }),
    ...(costUsd === undefined ? {} : { costUsd }),
    ...(point === undefined ? {} : { compactPercent: point }),
    ...(pr === undefined ? {} : { pullRequest: pr.pullRequest }),
  };
  const url = pr === undefined ? {} : { pullRequestUrl: pr.url };
  const rates = status['rate_limits'];
  if (typeof rates !== 'object' || rates === null) return { usage, limits: undefined, ...url };
  const fiveHour = limit((rates as Record<string, unknown>)['five_hour']);
  const week = limit((rates as Record<string, unknown>)['seven_day']);
  return {
    usage,
    limits: {
      ...(fiveHour === undefined ? {} : { fiveHour }),
      ...(week === undefined ? {} : { week }),
    },
    ...url,
  };
}
