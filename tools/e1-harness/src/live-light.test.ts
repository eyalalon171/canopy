import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { replayLight, type LightPoint } from './checks.ts';
import type { ReceivedEvent } from './listener.ts';
import { LiveLight } from './live-light.ts';
import type { RegistryRecord } from './registry.ts';
import type { HookPayload } from './state.ts';

const ID = 'conversation';
const hook = (hook_event_name: string, rest: Partial<HookPayload> = {}): HookPayload => ({
  hook_event_name,
  session_id: ID,
  ...rest,
});

describe('LiveLight', () => {
  it("keeps a background agent's tool calls *background* after the turn ended (sprint 1.6)", () => {
    const light = new LiveLight();
    light.hook(0, hook('UserPromptSubmit', { prompt: 'go' }));
    light.hook(100, hook('Stop', { background_tasks: [{ type: 'agent', status: 'running' }] }));
    expect(light.light).toBe('background');
    expect(light.hook(200, hook('PreToolUse', { tool_name: 'Bash', agent_id: 'a1' }))).toBe(
      undefined,
    );
    expect(light.hook(300, hook('PostToolUse', { tool_name: 'Bash', agent_id: 'a1' }))).toBe(
      undefined,
    );
    expect(light.light).toBe('background');
  });

  it("returns to *background* when a background agent's prompt is answered (sprint 1.6)", () => {
    const light = new LiveLight();
    light.hook(0, hook('UserPromptSubmit', { prompt: 'go' }));
    light.hook(100, hook('Stop', { background_tasks: [{ type: 'agent', status: 'running' }] }));
    light.read(150, 'idle');
    light.hook(200, hook('PermissionRequest', { tool_name: 'Bash', agent_id: 'a1' }));
    light.read(250, 'waiting');
    expect(light.light).toBe('needs_you');
    expect(light.read(300, 'busy')).toEqual({ state: 'background', from: 'waiting' });
  });

  it('ends a wait on the registry going `waiting` → `busy`, not on a `busy` baseline (T1-8)', () => {
    const light = new LiveLight();
    light.hook(0, hook('UserPromptSubmit', { prompt: 'go' }));
    light.read(50, 'busy');
    light.hook(100, hook('PermissionRequest', { tool_name: 'Bash' }));
    // Still `busy` from before the prompt: no change, so the wait holds.
    expect(light.read(150, 'busy')).toBe(undefined);
    light.read(200, 'waiting');
    expect(light.read(250, 'busy')).toEqual({ state: 'working', from: 'waiting' });
  });

  it('keeps *needs you* through the asked call’s late `PreToolUse` (T1-10)', () => {
    const light = new LiveLight();
    light.hook(0, hook('UserPromptSubmit', { prompt: 'go' }));
    light.hook(
      100,
      hook('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'ls' } }),
    );
    light.hook(160, hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' } }));
    expect(light.light).toBe('needs_you');
  });

  it('takes the first read of a polling stretch as a baseline, and ends a turn on a change to `idle`', () => {
    const light = new LiveLight();
    light.hook(0, hook('UserPromptSubmit', { prompt: 'go' }));
    // A stale `idle` read just after the prompt: the baseline.
    expect(light.read(50, 'idle')).toBe(undefined);
    expect(light.read(100, 'busy')).toBe(undefined);
    expect(light.read(300, 'idle')).toEqual({ state: 'turn_ended', from: 'busy' });
  });

  it('ends a turn on an `idle` held for a second after the last hook (T1-6)', () => {
    const light = new LiveLight();
    light.hook(0, hook('UserPromptSubmit', { prompt: 'go' }));
    expect(light.read(200, 'idle')).toBe(undefined);
    expect(light.read(999, 'idle')).toBe(undefined);
    expect(light.read(1000, 'idle')).toEqual({ state: 'turn_ended', from: undefined });
  });

  it('reads the registry only while the light is working, background or needs you', () => {
    const light = new LiveLight();
    expect(light.isPolling).toBe(false);
    light.hook(0, hook('UserPromptSubmit', { prompt: 'go' }));
    light.read(50, 'busy');
    light.hook(100, hook('Stop'));
    expect(light.isPolling).toBe(false);
    expect(light.read(5000, 'idle')).toBe(undefined);
    expect(light.light).toBe('turn_ended');
    // A new turn starts a new stretch: its first read is a baseline again, not a change from the last one.
    light.hook(6000, hook('UserPromptSubmit', { prompt: 'again' }));
    expect(light.read(6050, 'idle')).toBe(undefined);
    expect(light.light).toBe('working');
  });

  it('is final once the process exits', () => {
    const light = new LiveLight();
    light.hook(0, hook('UserPromptSubmit', { prompt: 'go' }));
    expect(light.exit()).toBe('exited');
    expect(light.hook(100, hook('UserPromptSubmit', { prompt: 'again' }))).toBe(undefined);
  });
});

/**
 * The saved checks recordings (`checks.fixture.json`), polled live: the registry is read every `TICK_MS` as of that
 * moment, and every light change must match `replayLight`'s, the replay of the same recording, within a tick.
 */
describe('LiveLight on the saved checks recordings', () => {
  interface Fixture {
    readonly events: ReceivedEvent[];
    readonly registry: RegistryRecord[];
  }
  const here = dirname(fileURLToPath(import.meta.url));
  const fixture = JSON.parse(readFileSync(join(here, 'checks.fixture.json'), 'utf8')) as Record<
    string,
    Fixture
  >;
  const TICK_MS = 5;

  function polled(f: Fixture, id: string, pid: number): LightPoint[] {
    const hooks = f.events.filter((e) => e.payload.session_id === id);
    const reads = f.registry.filter((r) => r.pid === pid);
    const ats = [...hooks.map((e) => e.at), ...reads.map((r) => r.at)];
    const start = Math.min(...ats);
    const end = Math.max(...ats) + 2000;
    const light = new LiveLight();
    const points: LightPoint[] = [];
    let next = 0;
    for (let at = start; at <= end; at += TICK_MS) {
      for (; next < hooks.length && (hooks[next]?.at ?? Infinity) <= at; next++) {
        const event = hooks[next];
        if (event === undefined) continue;
        const state = light.hook(event.at, event.payload);
        if (state !== undefined) points.push({ at: event.at, state });
      }
      const entry = reads.filter((r) => r.at <= at).at(-1);
      if (entry?.entrySessionId !== id) continue;
      const change = light.read(at, entry.status);
      if (change !== undefined) points.push({ at, state: change.state });
    }
    return points;
  }

  const sessions = Object.entries(fixture).flatMap(([scenario, f]) =>
    [...new Set(f.events.map((e) => e.payload.session_id))].flatMap((id) => {
      const pid = f.registry.find((r) => r.entrySessionId === id)?.pid;
      return pid === undefined ? [] : [{ scenario, f, id, pid }];
    }),
  );

  it('has sessions to compare', () => {
    expect(sessions.length).toBeGreaterThan(5);
  });

  it.each(sessions.map((s) => [`${s.scenario} ${s.id.slice(0, 8)}`, s] as const))(
    '%s',
    (_, { f, id, pid }) => {
      const replayed = replayLight(f.events, f.registry, id, pid);
      const live = polled(f, id, pid);
      expect(live.map((p) => p.state)).toEqual(replayed.map((p) => p.state));
      live.forEach((p, i) => {
        expect(Math.abs(p.at - (replayed[i]?.at ?? Infinity))).toBeLessThanOrEqual(TICK_MS);
      });
    },
  );
});
