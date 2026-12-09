/**
 * `pnpm e1 watch`: the light, live, for sessions you drive yourself (sprint 0.2 manual verification).
 *
 * Starts the listener, writes a hook settings file, and prints the command to start `claude` with it in another
 * terminal. Then prints every light change for every session that reports in, by the rule Canopy runs (ADR 0003):
 * each conversation's hooks and registry reads go through `LiveLight`, which keeps the state and polls as the adapter
 * does (T1-11).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { now } from './clock.ts';
import type { Listener } from './listener.ts';
import { LiveLight } from './live-light.ts';
import type { SignalState } from './state.ts';

const DOTS: Record<SignalState, string> = {
  idle: '⚪ idle',
  working: '🔵 working',
  background: '🔷 background',
  needs_you: '🔴 needs you',
  turn_ended: '🟢 finished',
  exited: '⚫ exited',
};

const SESSIONS_DIR = join(homedir(), '.claude', 'sessions');
/** How often the registry is read; the adapter polls at 250 ms, E1 at 200. */
const POLL_MS = 200;

interface Entry {
  readonly pid: number;
  readonly status: string;
}

/**
 * Each conversation's registry entry, by its `sessionId`, and every pid with an entry. Reads only `<pid>.json` files
 * and their `sessionId` / `status` fields.
 */
function readRegistry(): { entries: Map<string, Entry>; pids: Set<number> } {
  const entries = new Map<string, Entry>();
  const pids = new Set<number>();
  let files: string[];
  try {
    files = readdirSync(SESSIONS_DIR).filter((f) => /^\d+\.json$/.test(f));
  } catch {
    return { entries, pids };
  }
  for (const file of files) {
    const pid = Number(file.slice(0, -'.json'.length));
    pids.add(pid);
    try {
      const data = JSON.parse(readFileSync(join(SESSIONS_DIR, file), 'utf8')) as {
        sessionId?: unknown;
        status?: unknown;
      };
      if (typeof data.sessionId === 'string' && typeof data.status === 'string') {
        entries.set(data.sessionId, { pid, status: data.status });
      }
    } catch {
      // A file being rewritten; the next poll reads it.
    }
  }
  return { entries, pids };
}

export function watch(listener: Listener, settingsPath: string, socketPath: string): void {
  const lights = new Map<string, LiveLight>();
  /** The pid whose entry last held each conversation. */
  const pidOf = new Map<string, number>();
  /** Conversations their process left for another (`/resume`, `/clear`): late hooks for them are ignored. */
  const left = new Set<string>();

  const show = (sessionId: string, state: SignalState | undefined, why: string): void => {
    if (state === undefined) return;
    const time = new Date().toLocaleTimeString();
    console.log(`${time}  ${sessionId.slice(0, 8)}  ${DOTS[state].padEnd(14)} ← ${why}`);
  };

  listener.subscribe((event) => {
    if (event.transport !== 'command') return;
    const id = event.payload.session_id;
    if (left.has(id)) return;
    let light = lights.get(id);
    if (light === undefined) {
      light = new LiveLight();
      lights.set(id, light);
    }
    const detail = event.payload.tool_name ?? event.payload.notification_type ?? '';
    show(
      id,
      light.hook(event.at, event.payload),
      `hook ${event.payload.hook_event_name} ${detail}`.trim(),
    );
  });

  setInterval(() => {
    const at = now();
    const { entries, pids } = readRegistry();
    for (const [id, light] of lights) {
      const entry = entries.get(id);
      if (entry !== undefined) {
        pidOf.set(id, entry.pid);
        const change = light.read(at, entry.status);
        show(
          id,
          change?.state,
          change?.from === undefined
            ? `registry ${entry.status} held with no hook (an Esc before the prompt's hook)`
            : `registry ${change.from} → ${entry.status} (no hook: an interrupt or an answer)`,
        );
        continue;
      }
      const pid = pidOf.get(id);
      if (pid === undefined) continue;
      pidOf.delete(id);
      lights.delete(id);
      if (pids.has(pid)) {
        // The process holds another conversation now; its hooks report it under the new id.
        left.add(id);
        console.log(
          `${new Date().toLocaleTimeString()}  ${id.slice(0, 8)}  left for another conversation`,
        );
      } else {
        show(id, light.exit(), 'registry entry gone (process ended)');
      }
    }
  }, POLL_MS);

  console.log(
    [
      '',
      'Start a session in another terminal, in any folder you trust:',
      '',
      `  CANOPY_HOOK_SOCKET='${socketPath}' claude --settings '${settingsPath}' --permission-mode default`,
      '',
      'Then prompt it, approve a tool, answer a question, press Esc mid-turn, and /exit — and watch the light here.',
      'Ctrl-C stops watching.',
      '',
    ].join('\n'),
  );
}
