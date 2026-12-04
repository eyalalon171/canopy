/**
 * Claude Code's session registry: each interactive session writes `~/.claude/sessions/<pid>.json` with a `status`
 * field. Undocumented (ADR 0003 treats it as an unstable, read-only fallback); E1 samples it to diagnose what hooks
 * miss. Only `<pid>.json` and its `status` are read — never the `.key` files beside it.
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { now } from './clock.ts';
import type { SignalState } from './state.ts';

export interface RegistryRecord {
  readonly at: number;
  readonly label: string;
  readonly sessionId: string;
  readonly pid: number;
  /** The raw `status` value, or `missing` when the file is absent or unreadable. */
  readonly status: string;
}

const SESSIONS_DIR = join(homedir(), '.claude', 'sessions');

function readStatus(pid: number): string {
  try {
    const data = JSON.parse(readFileSync(join(SESSIONS_DIR, `${String(pid)}.json`), 'utf8')) as {
      status?: unknown;
    };
    return typeof data.status === 'string' ? data.status : 'unknown';
  } catch {
    return 'missing';
  }
}

/** Polls one session's registry entry and reports every change of `status`. Returns a stop function. */
export function watchRegistry(
  pid: number,
  sessionId: string,
  label: string,
  onChange: (record: RegistryRecord) => void,
  intervalMs = 200,
): () => void {
  let last: string | undefined;
  const tick = (): void => {
    const status = readStatus(pid);
    if (status !== last) {
      last = status;
      onChange({ at: now(), label, sessionId, pid, status });
    }
  };
  tick();
  const timer = setInterval(tick, intervalMs);
  return () => {
    clearInterval(timer);
  };
}

/** How a registry status maps to a light, where it says anything. Unknown values say nothing. */
export function registryState(status: string): SignalState | undefined {
  switch (status) {
    case 'busy':
      return 'working';
    case 'idle':
      return 'turn_ended';
    case 'waiting':
    case 'needs_input':
    case 'blocked':
      return 'needs_you';
    case 'missing':
      return 'exited';
    default:
      return undefined;
  }
}
