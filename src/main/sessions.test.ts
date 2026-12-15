import { describe, expect, it } from 'vitest';

import type { ConversationStart, SessionExit, SessionLink, SessionState } from '../shared/api';
import type { AgentAdapter, SessionEvents } from './agents';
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
  /** Each launch's first prompt (sprint 5.21). */
  prompts: [string, string | undefined][];
} {
  const exits: string[] = [];
  const launches: [string, string | undefined][] = [];
  const extraArgs: (readonly string[] | undefined)[] = [];
  const api: [string | undefined, string | undefined][] = [];
  const watched: [string, string | undefined][] = [];
  const prompts: [string, string | undefined][] = [];
  const watchers = new Map<string, SessionEvents>();
  const waiting = new Map<string, () => void>();
  return {
    ready: (sessionId) => waiting.get(sessionId)?.(),
    exits,
    launches,
    extraArgs,
    api,
    watched,
    prompts,
    events: watchers,
    id: 'fake',
    name: 'Fake Agent',
    command: 'sh',
    checkArgs: () => undefined,
    checkPrompt: () => undefined,
    prepare: () => Promise.resolve(),
    launch: (sessionId, _env, options) => {
      launches.push([sessionId, options?.resume]);
      extraArgs.push(options?.extraArgs);
      api.push([options?.apiSecret, options?.name]);
      prompts.push([sessionId, options?.prompt]);
      return {
        args: ['-c', script],
        env: { PATH: '/bin:/usr/bin' },
      };
    },
    openElsewhere: () => Promise.resolve(false),
    typeInput: (write, text) => Promise.resolve(write(text)),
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
      turn: () => undefined,
      fly: () => undefined,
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
        verify: () => false, // 7.2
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

  it('types a prompt through the adapter once ready, unsent, and gives up when the session ends first (5.17, P4; T5-55)', async () => {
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
    expect(await sessions.typeInto(a.sessionId, 'go')).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(log.data.get(a.sessionId)).not.toContain('got go'); // T5-55: typed, never sent
    sessions.write(a.sessionId, '\r');
    await expect.poll(() => log.data.get(a.sessionId)).toContain('got go');

    const never = sessions.whenReady(b.sessionId);
    await sessions.stop(b.sessionId);
    expect(await never).toBe(false);
    expect(await sessions.typeInto(b.sessionId, 'late')).toBe(false);
  });

  it("says so when the agent's command isn't found", async () => {
    const { sink } = recorder();
    const sessions = new Sessions(fakeAdapter(), sink, () => Promise.resolve(undefined));
    expect(await sessions.start({ cwd: '/', cols: 80, rows: 24 })).toEqual({
      kind: 'failed',
      reason: "Couldn't find sh on your PATH. Is Fake Agent installed?",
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

  it('passes a first prompt at launch, and never with a resume (sprint 5.21, P1, P5)', async () => {
    const adapter = fakeAdapter();
    const { sink } = recorder();
    const sessions = new Sessions(adapter, sink, () => Promise.resolve('/bin/sh'));
    const a = await sessions.start({ cwd: '/', cols: 80, rows: 24, prompt: '/task start T1-1' });
    if (a.kind !== 'started') throw new Error('not started');
    await sessions.stop(a.sessionId);
    await expect.poll(() => sessions.has(a.sessionId)).toBe(false);
    await sessions.start({ cwd: '/', cols: 80, rows: 24, resumeId: a.sessionId, prompt: 'again' });
    expect(adapter.prompts).toEqual([
      [a.sessionId, '/task start T1-1'],
      [a.sessionId, undefined],
    ]);
    await sessions.stopAll();
  });

  it('holds a session with no agent until its launch, with the prompt the launch gives and its latest size (sprint 5.21, P2)', async () => {
    const adapter = fakeAdapter('echo ready; stty size; read line; echo "got $line"');
    const { log, sink } = recorder();
    const sessions = new Sessions(adapter, sink, () => Promise.resolve('/bin/sh'));
    const a = await sessions.start({ cwd: '/', cols: 80, rows: 24, hold: true });
    if (a.kind !== 'started') throw new Error('not started');
    expect(adapter.launches).toEqual([]);
    expect(sessions.has(a.sessionId)).toBe(true);
    expect(sessions.isHeld(a.sessionId)).toBe(true);
    expect(sessions.runningIn('/')).toBe(true);
    expect(sessions.runningIn('/elsewhere')).toBe(false);
    expect(sessions.typeWhenReady(a.sessionId, 'later')).toBe(true);
    sessions.resize(a.sessionId, 100, 30);
    sessions.write(a.sessionId, 'dropped\r');
    expect(sessions.launch(a.sessionId, '/sprint-start 5.21')).toBe(true);
    expect(sessions.launch(a.sessionId, 'twice')).toBe(false);
    expect(sessions.isHeld(a.sessionId)).toBe(false);
    expect(adapter.prompts).toEqual([[a.sessionId, '/sprint-start 5.21']]);
    await expect.poll(() => log.data.get(a.sessionId)).toContain('30 100');
    adapter.ready(a.sessionId);
    // The keys written while held never reached the agent; the prompt typed when ready did.
    await expect.poll(() => log.data.get(a.sessionId)).toContain('later');
    expect(log.data.get(a.sessionId)).not.toContain('dropped');
    await sessions.stopAll();
  });

  it('launches a held session with no prompt when the launch gives none (sprint 5.21, P3)', async () => {
    const adapter = fakeAdapter();
    const { sink } = recorder();
    const sessions = new Sessions(adapter, sink, () => Promise.resolve('/bin/sh'));
    const a = await sessions.start({ cwd: '/', cols: 80, rows: 24, hold: true, prompt: 'ignored' });
    if (a.kind !== 'started') throw new Error('not started');
    expect(sessions.launch(a.sessionId)).toBe(true);
    expect(adapter.prompts).toEqual([[a.sessionId, undefined]]);
    await sessions.stopAll();
  });

  it('ends a held session with no agent started, and what waits on it gives up (sprint 5.21, P4)', async () => {
    const adapter = fakeAdapter();
    const { log, sink } = recorder();
    const sessions = new Sessions(adapter, sink, () => Promise.resolve('/bin/sh'));
    const a = await sessions.start({ cwd: '/', cols: 80, rows: 24, hold: true });
    const b = await sessions.start({ cwd: '/', cols: 80, rows: 24, hold: true });
    if (a.kind !== 'started' || b.kind !== 'started') throw new Error('not started');
    const ready = sessions.whenReady(a.sessionId);
    await sessions.stop(a.sessionId);
    expect(await ready).toBe(false);
    expect(sessions.has(a.sessionId)).toBe(false);
    expect(sessions.launch(a.sessionId, 'late')).toBe(false);
    await sessions.stopAll();
    expect(log.exits).toEqual([
      { sessionId: a.sessionId, exitCode: 0, signal: undefined },
      { sessionId: b.sessionId, exitCode: 0, signal: undefined },
    ]);
    expect(adapter.launches).toEqual([]);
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

// Sprint 7.2 (P3): an answering hook's payload, held for Fly only for a running session with its own secret.
describe('Sessions.answering (sprint 7.2)', () => {
  function answeringAdapter() {
    const adapter = fakeAdapter('read line');
    return Object.assign(adapter, {
      answering: (p: Readonly<Record<string, unknown>>) =>
        p['answer'] === true ? { secret: String(p['secret']) } : undefined,
      answerRequest: (p: Readonly<Record<string, unknown>>) =>
        p['known'] === true
          ? {
              key: 'k',
              dialog: { kind: 'plan' as const, plan: 'p' },
              rules: [],
              reply: () => undefined,
            }
          : undefined,
    });
  }

  function held() {
    const replies: (string | undefined)[] = [];
    const waiter = {
      replies,
      reply: (o?: string) => replies.push(o),
      closed: false,
      onClose: () => undefined,
    };
    return { waiter, connection: { hold: () => waiter } };
  }

  it('hands a known request of a running session with its secret to the sink, and answers any other at once', async () => {
    const adapter = answeringAdapter();
    const { sink } = recorder();
    const waits: string[] = [];
    const sessions = new Sessions(
      adapter,
      { ...sink, waiting: (id: string) => waits.push(id) },
      () => Promise.resolve('/bin/sh'),
      {},
      () => ({}),
      { issue: () => 'good', forget: () => undefined, verify: (_id, s) => s === 'good' },
    );
    const a = await sessions.start({ cwd: '/', cols: 80, rows: 24 });
    if (a.kind !== 'started') throw new Error('not started');
    const base = { session_id: a.sessionId, answer: true, known: true };

    const ok = held();
    expect(sessions.answering({ ...base, secret: 'good' }, ok.connection)).toBe(true);
    expect(waits).toEqual([a.sessionId]);
    expect(ok.waiter.replies).toEqual([]);

    for (const payload of [
      { ...base, secret: 'bad' },
      { ...base, secret: 'good', known: false },
      { ...base, secret: 'good', session_id: 'not-running' },
    ]) {
      const refused = held();
      expect(sessions.answering(payload, refused.connection)).toBe(true);
      expect(refused.waiter.replies).toEqual([undefined]);
    }
    expect(waits).toEqual([a.sessionId]);

    // A report is not an answering hook's: it goes on to the watcher.
    expect(sessions.answering({ session_id: a.sessionId }, held().connection)).toBe(false);
    await sessions.stop(a.sessionId);
  });
});
