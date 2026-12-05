import { describe, expect, it } from 'vitest';

import type { SessionExit, SessionState } from '../shared/api';
import type { AgentAdapter, SessionEvents } from './agents';
import { Sessions } from './sessions';

/**
 * A stand-in adapter that runs /bin/sh and turns `{"session_id", "state"}` payloads into states, so the session
 * plumbing is tested without `claude`.
 */
function fakeAdapter(): AgentAdapter & { exits: string[]; launches: [string, boolean][] } {
  const exits: string[] = [];
  const launches: [string, boolean][] = [];
  const watchers = new Map<string, SessionEvents>();
  return {
    exits,
    launches,
    id: 'fake',
    name: 'Fake Agent',
    command: 'sh',
    prepare: () => Promise.resolve(),
    launch: (sessionId, _env, options) => {
      launches.push([sessionId, options?.resume === true]);
      return {
        args: ['-c', 'echo ready; read line; echo "got $line"; exit 3'],
        env: { PATH: '/bin:/usr/bin' },
      };
    },
    openElsewhere: () => Promise.resolve(false),
    sessionOf: (payload) =>
      typeof payload['session_id'] === 'string' ? payload['session_id'] : undefined,
    watch: (sessionId, _pid, events) => {
      watchers.set(sessionId, events);
      return {
        hook: (payload) => {
          if (typeof payload['state'] === 'string') events.state(payload['state'] as SessionState);
          if (typeof payload['prompt'] === 'string') events.prompt(payload['prompt']);
        },
        exit: () => {
          exits.push(sessionId);
          events.state('exited');
        },
        dispose: () => undefined,
      };
    },
  };
}

function recorder() {
  const log = {
    data: new Map<string, string>(),
    states: [] as [string, SessionState][],
    prompts: [] as [string, string][],
    exits: [] as SessionExit[],
  };
  return {
    log,
    sink: {
      data: (id: string, d: string) => log.data.set(id, (log.data.get(id) ?? '') + d),
      state: (id: string, s: SessionState) => log.states.push([id, s]),
      prompt: (id: string, t: string) => log.prompts.push([id, t]),
      usage: () => undefined,
      exit: (e: SessionExit) => log.exits.push(e),
    },
  };
}

describe('Sessions', () => {
  it('runs several sessions, each with its own output, states and exit', async () => {
    const adapter = fakeAdapter();
    const { log, sink } = recorder();
    const sessions = new Sessions(adapter, sink, () => Promise.resolve('/bin/sh'));
    const a = await sessions.start({ cwd: '/', cols: 80, rows: 24 });
    const b = await sessions.start({ cwd: '/', cols: 80, rows: 24 });
    if (a.kind !== 'started' || b.kind !== 'started') throw new Error('not started');
    expect(a.sessionId).not.toBe(b.sessionId);

    sessions.hook({ session_id: a.sessionId, state: 'working', prompt: 'hello' });
    sessions.hook({ session_id: 'unknown', state: 'working' });
    expect(log.states).toEqual([[a.sessionId, 'working']]);
    expect(log.prompts).toEqual([[a.sessionId, 'hello']]);
    expect(sessions.busyCount()).toBe(1);

    await expect.poll(() => log.data.get(a.sessionId)).toContain('ready');
    sessions.write(a.sessionId, 'one\r');
    await expect.poll(() => log.exits.map((e) => e.sessionId)).toEqual([a.sessionId]);
    expect(log.data.get(a.sessionId)).toContain('got one');
    expect(log.exits[0]?.exitCode).toBe(3);
    // The exit is final whatever the hooks said, and the session is gone.
    expect(adapter.exits).toEqual([a.sessionId]);
    expect(log.states.at(-1)).toEqual([a.sessionId, 'exited']);
    expect(sessions.has(a.sessionId)).toBe(false);
    expect(sessions.busyCount()).toBe(0);

    await sessions.stop(b.sessionId);
    expect(log.exits.map((e) => e.sessionId)).toEqual([a.sessionId, b.sessionId]);
  });

  it("says so when the agent's command isn't found", async () => {
    const { sink } = recorder();
    const sessions = new Sessions(fakeAdapter(), sink, () => Promise.resolve(undefined));
    expect(await sessions.start({ cwd: '/', cols: 80, rows: 24 })).toEqual({
      kind: 'failed',
      reason: "Couldn't find `sh` on your PATH. Is Fake Agent installed?",
    });
  });

  it('reopens a saved conversation under its own id, once at a time', async () => {
    const adapter = fakeAdapter();
    const { sink } = recorder();
    const sessions = new Sessions(adapter, sink, () => Promise.resolve('/bin/sh'));
    const id = '33333333-3333-4333-8333-333333333333';
    expect(await sessions.start({ cwd: '/', cols: 80, rows: 24, resumeId: id })).toEqual({
      kind: 'started',
      sessionId: id,
    });
    expect(await sessions.start({ cwd: '/', cols: 80, rows: 24, resumeId: id })).toEqual({
      kind: 'failed',
      reason: 'That session is already running.',
    });
    await sessions.start({ cwd: '/', cols: 80, rows: 24 });
    expect(adapter.launches.map(([, resume]) => resume)).toEqual([true, false]);
    expect(adapter.launches[0]?.[0]).toBe(id);
    await sessions.stopAll();
  });

  it('stops every session', async () => {
    const { log, sink } = recorder();
    const sessions = new Sessions(fakeAdapter(), sink, () => Promise.resolve('/bin/sh'));
    await sessions.start({ cwd: '/', cols: 80, rows: 24 });
    await sessions.start({ cwd: '/', cols: 80, rows: 24 });
    await sessions.stopAll();
    expect(log.exits).toHaveLength(2);
  });
});
