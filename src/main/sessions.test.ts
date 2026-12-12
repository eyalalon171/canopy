import { describe, expect, it } from 'vitest';

import type { ConversationStart, SessionExit, SessionLink, SessionState } from '../shared/api';
import type { AgentAdapter, SendCheck, SessionEvents } from './agents';
import { Sessions } from './sessions';

/**
 * A stand-in adapter that runs /bin/sh and turns `{"session_id", "state"}` payloads into states, so the session
 * plumbing is tested without `claude`.
 */
function fakeAdapter(script = 'echo ready; read line; echo "got $line"; exit 3'): AgentAdapter & {
  exits: string[];
  launches: [string, string | undefined][];
  extraArgs: (readonly string[] | undefined)[];
  /** Each launch's API secret and name (sprint 5.4). */
  api: [string | undefined, string | undefined][];
  watched: [string, string | undefined][];
  events: Map<string, SessionEvents>;
  /** Says a session is ready for input, as the agent's signal would. */
  ready: (sessionId: string) => void;
  /** The check each `typeInput` got (T5-41), undefined for a prompt only typed. */
  checks: (SendCheck | undefined)[];
} {
  const checks: (SendCheck | undefined)[] = [];
  const exits: string[] = [];
  const launches: [string, string | undefined][] = [];
  const extraArgs: (readonly string[] | undefined)[] = [];
  const api: [string | undefined, string | undefined][] = [];
  const watched: [string, string | undefined][] = [];
  const watchers = new Map<string, SessionEvents>();
  const waiting = new Map<string, () => void>();
  return {
    ready: (sessionId) => waiting.get(sessionId)?.(),
    checks,
    exits,
    launches,
    extraArgs,
    api,
    watched,
    events: watchers,
    id: 'fake',
    name: 'Fake Agent',
    command: 'sh',
    checkArgs: () => undefined,
    prepare: () => Promise.resolve(),
    launch: (sessionId, _env, options) => {
      launches.push([sessionId, options?.resume]);
      extraArgs.push(options?.extraArgs);
      api.push([options?.apiSecret, options?.name]);
      return {
        args: ['-c', script],
        env: { PATH: '/bin:/usr/bin' },
      };
    },
    openElsewhere: () => Promise.resolve(false),
    typeInput: (write, text, send, check) => {
      checks.push(check);
      return Promise.resolve(write(text) && (!send || write('\r')));
    },
    sessionOf: (payload) =>
      typeof payload['session_id'] === 'string' ? payload['session_id'] : undefined,
    watch: (sessionId, _pid, events, conversationId) => {
      watchers.set(sessionId, events);
      watched.push([sessionId, conversationId]);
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
        whenReady: (onReady) => {
          waiting.set(sessionId, onReady);
        },
        waitsForInput: () => Promise.resolve(true),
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
    conversations: [] as [string, string][],
    inboxes: [] as [string, string][],
    links: [] as [string, SessionLink, string][],
    starts: [] as [string, ConversationStart][],
  };
  return {
    log,
    sink: {
      data: (id: string, d: string) => log.data.set(id, (log.data.get(id) ?? '') + d),
      state: (id: string, s: SessionState) => log.states.push([id, s]),
      prompt: (id: string, t: string) => log.prompts.push([id, t]),
      usage: () => undefined,
      conversation: (id: string, c: string) => log.conversations.push([id, c]),
      inbox: (id: string, path: string) => log.inboxes.push([id, path]),
      link: (id: string, l: SessionLink, url: string) => log.links.push([id, l, url]),
      conversationStart: (id: string, s: ConversationStart) => log.starts.push([id, s]),
      edit: () => undefined,
      exit: (e: SessionExit) => log.exits.push(e),
    },
  };
}

describe('Sessions', () => {
  it('gives each launch an API secret and its name, reports its inbox and conversation start, and forgets the secret at its exit (sprint 5.4, T2-29)', async () => {
    const adapter = fakeAdapter();
    const { log, sink } = recorder();
    const issued: string[] = [];
    const forgotten: string[] = [];
    const sessions = new Sessions(
      adapter,
      sink,
      () => Promise.resolve('/bin/sh'),
      {},
      () => ({}),
      {
        issue: (id) => {
          issued.push(id);
          return `secret-${id}`;
        },
        forget: (id) => forgotten.push(id),
      },
    );
    const a = await sessions.start({ cwd: '/', cols: 80, rows: 24, name: 'app-5.4' });
    if (a.kind !== 'started') throw new Error('not started');
    expect(issued).toEqual([a.sessionId]);
    expect(adapter.api).toEqual([[`secret-${a.sessionId}`, 'app-5.4']]);
    adapter.events.get(a.sessionId)?.inbox('/tmp/cc-socks/1.sock');
    expect(log.inboxes).toEqual([[a.sessionId, '/tmp/cc-socks/1.sock']]);
    // T2-29: the conversation it holds from its start, passed on with the session's id.
    adapter.events.get(a.sessionId)?.conversationStart('resumed');
    expect(log.starts).toEqual([[a.sessionId, 'resumed']]);
    await sessions.stop(a.sessionId);
    await expect.poll(() => forgotten).toEqual([a.sessionId]);
  });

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

  it('types a start prompt only once the agent says the session is ready, and never sends it (sprint 5.2)', async () => {
    const adapter = fakeAdapter();
    const { log, sink } = recorder();
    const sessions = new Sessions(adapter, sink, () => Promise.resolve('/bin/sh'));
    const a = await sessions.start({ cwd: '/', cols: 80, rows: 24 });
    if (a.kind !== 'started') throw new Error('not started');
    await expect.poll(() => log.data.get(a.sessionId)).toContain('ready');
    expect(sessions.typeWhenReady(a.sessionId, '/sprint-start 5.2')).toBe(true);
    expect(sessions.typeWhenReady('unknown', 'x')).toBe(false);
    // Not yet: the agent hasn't said so. The fake echoes what it's typed, so nothing shows.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(log.data.get(a.sessionId)).not.toContain('sprint-start');
    adapter.ready(a.sessionId);
    // Typed: the terminal echoes it. Not sent: the fake only answers a whole line.
    await expect.poll(() => log.data.get(a.sessionId)).toContain('/sprint-start 5.2');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(log.data.get(a.sessionId)).not.toContain('got ');
    sessions.write(a.sessionId, '\r');
    await expect.poll(() => log.data.get(a.sessionId)).toContain('got /sprint-start 5.2');
  });

  it("sends an ask's prompt through the adapter once ready, and gives up when the session ends first (5.17, P4)", async () => {
    const adapter = fakeAdapter();
    const { log, sink } = recorder();
    const sessions = new Sessions(adapter, sink, () => Promise.resolve('/bin/sh'));
    const a = await sessions.start({ cwd: '/', cols: 80, rows: 24 });
    const b = await sessions.start({ cwd: '/', cols: 80, rows: 24 });
    if (a.kind !== 'started' || b.kind !== 'started') throw new Error('not started');
    await expect.poll(() => log.data.get(a.sessionId)).toContain('ready');
    expect(await sessions.whenReady('unknown')).toBe(false);

    const ready = sessions.whenReady(a.sessionId);
    adapter.ready(a.sessionId);
    expect(await ready).toBe(true);
    expect(await sessions.typeInto(a.sessionId, 'go', true)).toBe(true);
    await expect.poll(() => log.data.get(a.sessionId)).toContain('got go');

    const never = sessions.whenReady(b.sessionId);
    await sessions.stop(b.sessionId);
    expect(await never).toBe(false);
    expect(await sessions.typeInto(b.sessionId, 'late', true)).toBe(false);
  });

  it("gives a sent prompt's typing the session's next submit and whether it waits at its input (T5-41)", async () => {
    const adapter = fakeAdapter('echo ready; while read line; do echo "got $line"; done');
    const { log, sink } = recorder();
    const sessions = new Sessions(adapter, sink, () => Promise.resolve('/bin/sh'));
    const a = await sessions.start({ cwd: '/', cols: 80, rows: 24 });
    if (a.kind !== 'started') throw new Error('not started');
    await expect.poll(() => log.data.get(a.sessionId)).toContain('ready');

    await sessions.typeInto(a.sessionId, 'typed', false);
    expect(adapter.checks).toEqual([undefined]);
    await sessions.typeInto(a.sessionId, 'sent', true);
    const check = adapter.checks[1];
    if (check === undefined) throw new Error('no check');
    expect(await check.waitsForInput()).toBe(true);

    const submitted = check.listen()(60_000);
    sessions.hook({ session_id: a.sessionId, prompt: 'sent' });
    expect(await submitted).toBe(true);
    expect(log.prompts).toEqual([[a.sessionId, 'sent']]);

    expect(await check.listen()(20)).toBe(false);

    const ended = check.listen()(60_000);
    await sessions.stop(a.sessionId);
    expect(await ended).toBe(false);
  });

  it("says so when the agent's command isn't found", async () => {
    const { sink } = recorder();
    const sessions = new Sessions(fakeAdapter(), sink, () => Promise.resolve(undefined));
    expect(await sessions.start({ cwd: '/', cols: 80, rows: 24 })).toEqual({
      kind: 'failed',
      reason: "Couldn't find `sh` on your PATH. Is Fake Agent installed?",
    });
  });

  it('runs the executable Settings name and passes their extra arguments, new and reopened (2.4, P7)', async () => {
    const { sink } = recorder();
    const adapter = fakeAdapter();
    const looked: string[] = [];
    const sessions = new Sessions(
      adapter,
      sink,
      (command) => {
        looked.push(command);
        return Promise.resolve(undefined);
      },
      process.env,
      () => ({ executable: '/bin/sh', extraArgs: ['--model', 'x'] }),
    );
    const started = await sessions.start({ cwd: '/', cols: 80, rows: 24 });
    expect(started.kind).toBe('started');
    await sessions.start({ cwd: '/', cols: 80, rows: 24, resumeId: 'saved-1' });
    expect(looked).toEqual([]);
    expect(adapter.extraArgs).toEqual([
      ['--model', 'x'],
      ['--model', 'x'],
    ]);
    await sessions.stopAll();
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
    expect(adapter.launches.map(([, resume]) => resume)).toEqual([id, undefined]);
    expect(adapter.launches[0]?.[0]).toBe(id);
    await sessions.stopAll();
  });

  it('reopens the conversation a session switched to, under its own id, and passes on later switches (P13)', async () => {
    const adapter = fakeAdapter();
    const { log, sink } = recorder();
    const sessions = new Sessions(adapter, sink, () => Promise.resolve('/bin/sh'));
    const id = '33333333-3333-4333-8333-333333333333';
    const other = '55555555-5555-4555-8555-555555555555';
    await sessions.start({ cwd: '/', cols: 80, rows: 24, resumeId: id, conversationId: other });
    expect(adapter.launches).toEqual([[id, other]]);
    expect(adapter.watched).toEqual([[id, other]]);
    adapter.events.get(id)?.conversation('66666666-6666-4666-8666-666666666666');
    expect(log.conversations).toEqual([[id, '66666666-6666-4666-8666-666666666666']]);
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
