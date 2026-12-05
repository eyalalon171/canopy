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

import type { PlanLimit, PlanLimits, SessionUsage } from '../../../shared/api';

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
 * Canopy's usage from a status JSON: the session's context % (of the auto-compact limit, as Claude Code shows it) and
 * estimated cost, and the plan's limits when it has them (undefined otherwise: API-key users, or before a reply).
 */
export function usageFrom(status: Readonly<Record<string, unknown>>): {
  usage: SessionUsage;
  limits: PlanLimits | undefined;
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
  const usage: SessionUsage = {
    ...(contextPercent === undefined ? {} : { contextPercent }),
    ...(costUsd === undefined ? {} : { costUsd }),
  };
  const rates = status['rate_limits'];
  if (typeof rates !== 'object' || rates === null) return { usage, limits: undefined };
  const fiveHour = limit((rates as Record<string, unknown>)['five_hour']);
  const week = limit((rates as Record<string, unknown>)['seven_day']);
  return {
    usage,
    limits: {
      ...(fiveHour === undefined ? {} : { fiveHour }),
      ...(week === undefined ? {} : { week }),
    },
  };
}
