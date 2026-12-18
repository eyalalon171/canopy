/**
 * T7-51: the guard for the class `activity-rows`. Every channel the window sends main is listed in `WINDOW_CHANNELS`,
 * and each act listed with a row is driven to it: through its own module's handler here, or by the e2e spec named.
 */
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { IpcMainInvokeEvent } from 'electron';
import { afterEach, describe, expect, it } from 'vitest';

import * as api from '../../shared/api';
import {
  ASK_CHANNELS,
  BATCH_CHANNELS,
  CHANNELS,
  FLY_ANSWER_CHANNELS,
  FLY_CHANNELS,
  FLY_SEEN_CHANNELS,
  MESSAGE_CHANNELS,
  type MessageEntry,
} from '../../shared/api';
import type { TurnRecord, WindowAction } from '../../shared/activity';
import { registerAsks } from '../asks/ipc';
import { registerBatch } from '../batch/ipc';
import { registerFly } from '../fly/ipc';
import { registerMessages } from '../messages/ipc';
import { MESSAGES_VERSION } from '../messages/store';
import { isRowAct, WINDOW_CHANNELS } from './window-actions';

const ROOT = new URL('../../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), 'utf8');

type Listener = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown;
const EVENT = {} as IpcMainInvokeEvent;

/** A fake `ipcMain`: the handlers a module registered, called as the window calls them. */
function ipc() {
  const handlers = new Map<string, Listener>();
  return {
    handle: (channel: string, listener: Listener) => {
      handlers.set(channel, listener);
    },
    call: (channel: string, ...args: unknown[]) => {
      const handler = handlers.get(channel);
      if (handler === undefined) throw new Error(`nothing handles ${channel}`);
      return handler(EVENT, ...args);
    },
  };
}

/** Each channel the preload sends main, by its value, from its `ipcRenderer` calls. */
function preloadChannels(): string[] {
  const source = read('src/preload/index.ts');
  const calls = source.match(/ipcRenderer\.(?:invoke|send|sendSync)\(/g) ?? [];
  const named = [...source.matchAll(/ipcRenderer\.(?:invoke|send|sendSync)\(\s*([A-Z_]+)\.(\w+)/g)];
  // A call this can't read (a variable channel) would escape the guard: each must name a group's key.
  expect(named).toHaveLength(calls.length);
  const groups = api as unknown as Record<string, Record<string, unknown> | undefined>;
  return [
    ...new Set(
      named.map(([, group = '', key = '']) => {
        const value = groups[group]?.[key];
        if (typeof value !== 'string') throw new Error(`${group}.${key} isn't a channel`);
        return value;
      }),
    ),
  ];
}

const folders: string[] = [];
afterEach(async () => {
  for (const f of folders.splice(0)) await rm(f, { recursive: true, force: true });
});
async function tempFile(name: string, text?: string): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'canopy-acts-'));
  folders.push(folder);
  const file = join(folder, name);
  if (text !== undefined) await writeFile(file, text);
  return file;
}

// ---------------------------------------------------------------------------------------------------------------------
// The drivers: each act listed with `test: 'unit'`, taken through its module's handler as the window takes it, and the
// Window rows that module asked main to write.

async function asks(channel: string): Promise<WindowAction[]> {
  const fake = ipc();
  const rows: WindowAction[] = [];
  const list = registerAsks({
    handle: fake.handle,
    fromOurWindow: () => true,
    send: () => undefined,
    notify: () => Promise.resolve(),
    answered: (answer) => rows.push(answer.action),
  });
  const added = list.add(
    { sessionId: 's1', name: 'Session 1', repoPath: '/w/app' },
    {
      kind: 'end_session',
      title: 'End app-T1-2',
      details: [],
      act: () => Promise.resolve('Ended.'),
    },
  );
  if (added.kind !== 'asked') throw new Error(added.reason);
  await fake.call(channel, added.ask.id, []);
  return rows;
}

async function lead(): Promise<WindowAction[]> {
  const fake = ipc();
  const rows: WindowAction[] = [];
  const batch = await registerBatch({
    handle: fake.handle,
    fromOurWindow: () => true,
    send: () => undefined,
    file: await tempFile('batch.json'),
    members: () => [{ sessionId: 's1', repoPath: '/w/app', running: true, name: 'Session 1' }],
    plan: () => undefined,
    // The repo has an `origin/main`, so a lead may be marked before its batch (T5-28); nothing else answers.
    git: (_folder, args) =>
      Promise.resolve(
        args.some((a) => a.startsWith('refs/remotes/origin/main')) ? 'a'.repeat(40) : undefined,
      ),
    notify: () => Promise.resolve(),
    realpath: (path) => Promise.resolve(path),
    note: () => undefined,
    leadChanged: () => rows.push('lead'),
    run: () => Promise.resolve({ code: 1, stdout: '', stderr: '' }),
  });
  // Marked, then cleared: a row each.
  expect(await fake.call(BATCH_CHANNELS.coordinator, '/w/app', 's1')).toBe(true);
  expect(await fake.call(BATCH_CHANNELS.coordinator, '/w/app', null)).toBe(true);
  await batch.flush();
  return rows;
}

const entry = (id: string, status: MessageEntry['status']): MessageEntry => ({
  id,
  at: 1,
  from: { sessionId: 's1', name: 'Session 1', repoPath: '/w/app' },
  to: { sessionId: 's2', name: 'Session 2', repoPath: '/w/app' },
  text: 'hello',
  status,
});

async function messages(channel: string, ...args: unknown[]): Promise<WindowAction[]> {
  const fake = ipc();
  const rows: WindowAction[] = [];
  const entries = [entry('h1', 'held'), entry('q1', 'queued'), entry('q2', 'queued')];
  const center = await registerMessages({
    handle: fake.handle,
    fromOurWindow: () => true,
    send: () => undefined,
    file: await tempFile(
      'messages.json',
      JSON.stringify({ version: MESSAGES_VERSION, messages: entries }),
    ),
    running: () => [],
    saved: () => [],
    repoName: (path) => Promise.resolve(path),
    inboxOf: () => undefined,
    deliver: () => Promise.resolve(),
    leadsBatch: () => undefined,
    answered: (answer) => rows.push(answer.action),
  });
  await fake.call(channel, ...args);
  await center.flush();
  return rows;
}

const TURN: TurnRecord = {
  id: 't1',
  startedAt: 1,
  endedAt: 2,
  prompt: 'fix it',
  reply: 'Fixed.',
  tools: [],
  calls: [],
  files: [],
  ending: 'done',
  from: 'user',
};

/** A card action on *Fly* (T7-20): its call, then the window's word on it, which writes the row. */
async function fly(
  call: (fake: ReturnType<typeof ipc>, card: string) => unknown,
  action: string,
): Promise<WindowAction[]> {
  const fake = ipc();
  const rows: WindowAction[] = [];
  const registered = registerFly({
    handle: fake.handle,
    fromOurWindow: () => true,
    send: () => undefined,
    session: () => undefined,
    canopyItem: () => undefined,
    state: () => undefined,
    sendInput: () => Promise.resolve('gone' as const),
    // `main/index.ts` writes each as a Window row with the action `fly`.
    logAction: () => rows.push('fly'),
  });
  registered.queue.turn('s1', TURN);
  registered.queue.state('s1', action === 'allow' ? 'needs_you' : 'turn_ended');
  const card = registered.queue.cards()[0]?.id ?? '';
  await call(fake, card);
  await fake.call(CHANNELS.flyLogAction, card, action, 'click');
  return rows;
}

const DRIVERS: Readonly<Record<string, () => Promise<WindowAction[]>>> = {
  [ASK_CHANNELS.confirm]: () => asks(ASK_CHANNELS.confirm),
  [ASK_CHANNELS.decline]: () => asks(ASK_CHANNELS.decline),
  [BATCH_CHANNELS.coordinator]: lead,
  [MESSAGE_CHANNELS.deliver]: () => messages(MESSAGE_CHANNELS.deliver, 'h1'),
  [MESSAGE_CHANNELS.decline]: () => messages(MESSAGE_CHANNELS.decline, 'h1'),
  // One delivered, then none: the row's action follows the choice.
  [MESSAGE_CHANNELS.answerQueued]: async () => [
    ...(await messages(MESSAGE_CHANNELS.answerQueued, 's2', ['q1'])),
    ...(await messages(MESSAGE_CHANNELS.answerQueued, 's2', [])),
  ],
  [FLY_CHANNELS.notYet]: () => fly((f, card) => f.call(FLY_CHANNELS.notYet, card), 'not-yet'),
  [FLY_SEEN_CHANNELS.seen]: () => fly((f, card) => f.call(FLY_SEEN_CHANNELS.seen, card), 'seen'),
  [FLY_ANSWER_CHANNELS.answer]: () =>
    fly((f, card) => f.call(FLY_ANSWER_CHANNELS.answer, card, 'r1', { kind: 'allow' }), 'allow'),
  [FLY_ANSWER_CHANNELS.send]: () =>
    fly((f, card) => f.call(FLY_ANSWER_CHANNELS.send, card, 'go on'), 'reply'),
  // An *Open* that calls nothing else in main.
  [CHANNELS.flyLogAction]: () => fly(() => undefined, 'open'),
};

describe('the window’s acts and their Activity rows (T7-51)', () => {
  it('lists every channel the window sends main, and none it doesn’t', () => {
    const sent = preloadChannels().sort();
    expect(sent.length).toBeGreaterThan(90);
    expect(Object.keys(WINDOW_CHANNELS).sort()).toEqual(sent);
  });

  const acts = Object.entries(WINDOW_CHANNELS).flatMap(([channel, listed]) =>
    isRowAct(listed) ? [{ channel, ...listed }] : [],
  );

  it('drives each act the unit test owns, and has no driver for anything else', () => {
    const unit = acts.filter((a) => a.test === 'unit').map((a) => a.channel);
    expect(Object.keys(DRIVERS).sort()).toEqual(unit.sort());
  });

  it.each(acts.filter((a) => a.test === 'unit'))(
    '$channel writes its Window rows',
    async ({ channel, rows }) => {
      const driver = DRIVERS[channel];
      if (driver === undefined) throw new Error(`no driver for ${channel}`);
      const written = await driver();
      expect(written.length).toBeGreaterThan(0);
      expect([...new Set(written)].sort()).toEqual([...rows].sort());
    },
  );

  it.each(acts.flatMap((a) => (a.test === 'unit' ? [] : [{ channel: a.channel, ...a.test }])))(
    '$channel is driven to its row by $e2e',
    ({ e2e, text }) => {
      expect(read(e2e)).toContain(text);
    },
  );
});
