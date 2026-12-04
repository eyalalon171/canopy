/**
 * `pnpm e1 watch`: the light, live, for sessions you drive yourself (sprint 0.2 manual verification).
 *
 * Starts the listener, writes a hook settings file, and prints the command to start `claude` with it in another
 * terminal. Then prints every light change for every session that reports in, using the rule Canopy uses
 * (ADR 0003): command hooks drive the light; the registry ends a turn the hooks still show as working.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import type { Listener } from './listener.ts';
import { combinedState, nextState, registryState, type SignalState } from './state.ts';

const DOTS: Record<SignalState, string> = {
  idle: '⚪ idle',
  working: '🔵 working',
  background: '🔷 background',
  needs_you: '🔴 needs you',
  turn_ended: '🟢 finished',
  exited: '⚫ exited',
};

const SESSIONS_DIR = join(homedir(), '.claude', 'sessions');

/** Registry status per session id. Reads only `<pid>.json` files and their `sessionId` / `status` fields. */
function readRegistry(): Map<string, string> {
  const statuses = new Map<string, string>();
  let files: string[];
  try {
    files = readdirSync(SESSIONS_DIR).filter((f) => /^\d+\.json$/.test(f));
  } catch {
    return statuses;
  }
  for (const file of files) {
    try {
      const data = JSON.parse(readFileSync(join(SESSIONS_DIR, file), 'utf8')) as {
        sessionId?: unknown;
        status?: unknown;
      };
      if (typeof data.sessionId === 'string' && typeof data.status === 'string') {
        statuses.set(data.sessionId, data.status);
      }
    } catch {
      // A file being rewritten; the next poll reads it.
    }
  }
  return statuses;
}

export function watch(listener: Listener, settingsPath: string, socketPath: string): void {
  const states = new Map<string, SignalState>();
  const lastRegistry = new Map<string, string>();

  const show = (sessionId: string, state: SignalState, why: string): void => {
    if (states.get(sessionId) === state) return;
    states.set(sessionId, state);
    const time = new Date().toLocaleTimeString();
    console.log(`${time}  ${sessionId.slice(0, 8)}  ${DOTS[state].padEnd(14)} ← ${why}`);
  };

  listener.subscribe((event) => {
    if (event.transport !== 'command') return;
    const id = event.payload.session_id;
    const prev = states.get(id) ?? 'idle';
    const detail = event.payload.tool_name ?? event.payload.notification_type ?? '';
    show(
      id,
      nextState(prev, event.payload),
      `hook ${event.payload.hook_event_name} ${detail}`.trim(),
    );
  });

  setInterval(() => {
    const registry = readRegistry();
    for (const [id, status] of registry) {
      if (!states.has(id) || lastRegistry.get(id) === status) continue;
      lastRegistry.set(id, status);
      const current = states.get(id) ?? 'idle';
      const proposed = registryState(status);
      if (proposed === undefined) continue;
      const next = combinedState(current, 'registry', proposed);
      if (next !== current) show(id, next, `registry ${status} (no hook: an interrupt)`);
    }
    for (const id of states.keys()) {
      if (!registry.has(id) && lastRegistry.has(id) && states.get(id) !== 'exited') {
        lastRegistry.delete(id);
        show(id, 'exited', 'registry entry gone (process ended)');
      }
    }
  }, 200);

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
