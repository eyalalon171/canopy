/**
 * Claude Code's session registry: each interactive session writes `~/.claude/sessions/<pid>.json` with a `status`
 * field. Undocumented (ADR 0003 treats it as an unstable, read-only fallback); E1 samples it to diagnose what hooks
 * miss. Only `<pid>.json` and its `status` are read — never the `.key` files beside it.
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { now } from './clock.ts';

export interface RegistryRecord {
  readonly at: number;
  readonly label: string;
  readonly sessionId: string;
  readonly pid: number;
  /** The raw `status` value, or `missing` when the file is absent or unreadable. */
  readonly status: string;
  /** The entry's own `sessionId`: the conversation the process holds, which `/resume` and `/clear` change. */
  readonly entrySessionId?: string;
}

const SESSIONS_DIR = join(homedir(), '.claude', 'sessions');

/** The entry's `status` and `sessionId` — the only fields read (ADR 0003). */
function readEntry(pid: number): { status: string; entrySessionId?: string } {
  try {
    const data = JSON.parse(readFileSync(join(SESSIONS_DIR, `${String(pid)}.json`), 'utf8')) as {
      status?: unknown;
      sessionId?: unknown;
    };
    const status = typeof data.status === 'string' ? data.status : 'unknown';
    return typeof data.sessionId === 'string'
      ? { status, entrySessionId: data.sessionId }
      : { status };
  } catch {
    return { status: 'missing' };
  }
}

/**
 * Polls one session's registry entry and reports every change of its `status` or `sessionId`. Returns a stop
 * function.
 */
export function watchRegistry(
  pid: number,
  sessionId: string,
  label: string,
  onChange: (record: RegistryRecord) => void,
  intervalMs = 200,
): () => void {
  let last: string | undefined;
  const tick = (): void => {
    const entry = readEntry(pid);
    const key = `${entry.status} ${entry.entrySessionId ?? ''}`;
    if (key !== last) {
      last = key;
      onChange({ at: now(), label, sessionId, pid, ...entry });
    }
  };
  tick();
  const timer = setInterval(tick, intervalMs);
  return () => {
    clearInterval(timer);
  };
}

/** How a registry status maps to a light, where it says anything: the adapter's mapping. */
export { registryState } from './state.ts';
