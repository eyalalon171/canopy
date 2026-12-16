/** Fly's calls from the window (sprint 7.1, P9), each checked in main: T7-13's *Open* and *Mark seen* of a card. */
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import { describe, expect, it } from 'vitest';

import { CHANNELS, FLY_ANSWER_CHANNELS, FLY_CHANNELS, FLY_SEEN_CHANNELS } from '../../shared/api';
import type { TurnRecord } from '../../shared/activity';
import { registerFly } from './ipc';

const OURS = { ours: true } as unknown as IpcMainInvokeEvent;
const OTHER = { ours: false } as unknown as IpcMainInvokeEvent;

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

function setup(canopyItem: (key: string) => string | undefined = () => undefined) {
  const rows: { sessionId: string; text: string }[] = [];
  const handlers = new Map<string, (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown>();
  const fly = registerFly({
    handle: (channel, listener) => {
      handlers.set(channel, listener);
    },
    fromOurWindow: (event: IpcMainInvokeEvent | IpcMainEvent) =>
      (event as unknown as { ours: boolean }).ours,
    send: () => undefined,
    session: () => undefined,
    canopyItem,
    state: () => undefined, // 7.2
    sendInput: () => Promise.resolve('gone' as const),
    logAction: (sessionId, text) => {
      rows.push({ sessionId, text }); // T7-20
    },
  });
  const seen = (event: IpcMainInvokeEvent, id: unknown) =>
    handlers.get(FLY_SEEN_CHANNELS.seen)?.(event, id);
  // 7.2: the answer and the prompt, as the window sends them.
  const answer = (event: IpcMainInvokeEvent, ...args: unknown[]) =>
    handlers.get(FLY_ANSWER_CHANNELS.answer)?.(event, ...args);
  const sendPrompt = (event: IpcMainInvokeEvent, ...args: unknown[]) =>
    handlers.get(FLY_ANSWER_CHANNELS.send)?.(event, ...args);
  // T7-20: *Not yet*, and the window's word on an action.
  const notYet = (event: IpcMainInvokeEvent, id: unknown) =>
    handlers.get(FLY_CHANNELS.notYet)?.(event, id);
  const log = (event: IpcMainInvokeEvent, ...args: unknown[]) =>
    handlers.get(CHANNELS.flyLogAction)?.(event, ...args);
  return { fly, seen, answer, sendPrompt, notYet, log, rows };
}

describe('Fly IPC: a turn-ended card seen (T7-13)', () => {
  it("drops the card by its id from Canopy's window, whatever the session does", () => {
    const { fly, seen } = setup();
    fly.queue.turn('s1', TURN);
    fly.queue.state('s1', 'working');
    expect(seen(OURS, 'ended:s1:t1')).toBe(true);
    expect(fly.queue.cards()).toEqual([]);
  });

  it("refuses another window, an id that isn't a card's, and a card of another kind", () => {
    const { fly, seen } = setup();
    fly.queue.turn('s1', TURN);
    fly.queue.state('s2', 'needs_you');
    expect(seen(OTHER, 'ended:s1:t1')).toBe(false);
    expect(seen(OURS, '../ended')).toBe(false);
    expect(seen(OURS, 42)).toBe(false);
    const needs = fly.queue.cards().find((c) => c.kind === 'needs-you');
    expect(seen(OURS, needs?.id)).toBe(false);
    expect(fly.queue.cards()).toHaveLength(2);
  });
});

describe('Fly IPC: answers and prompts (sprint 7.2, P9)', () => {
  it('refuses another window, and a card, request or choice of the wrong shape, with nothing sent', () => {
    const { answer } = setup();
    expect(answer(OTHER, 'needs:s1:1', 'r1', { kind: 'allow' })).toMatchObject({ ok: false });
    expect(answer(OURS, '../x', 'r1', { kind: 'allow' })).toMatchObject({ ok: false });
    expect(answer(OURS, 'needs:s1:1', 'r 1', { kind: 'allow' })).toMatchObject({ ok: false });
    for (const choice of [
      { kind: 'allow', extra: 1 },
      { kind: 'keystrokes', keys: '\r' },
      { kind: 'rule', index: -1 },
      { kind: 'keep-planning', feedback: 'a\u0007b' },
      { kind: 'answers', answers: 'Red' },
      '{"hookSpecificOutput":{}}',
    ]) {
      expect(answer(OURS, 'needs:s1:1', 'r1', choice)).toEqual({
        ok: false,
        reason: 'That isn’t an answer Fly takes.',
      });
    }
  });

  it('refuses a prompt over 8 KiB in main, whatever the window checked', async () => {
    const { fly, sendPrompt } = setup();
    fly.queue.turn('s1', TURN);
    await expect(sendPrompt(OURS, 'ended:s1:t1', 'x'.repeat(8 * 1024 + 1))).resolves.toMatchObject({
      ok: false,
      reason: expect.stringContaining('8 KiB') as string,
    });
    await expect(sendPrompt(OTHER, 'ended:s1:t1', 'hi')).resolves.toMatchObject({ ok: false });
  });
});

describe('Fly IPC: each card action a row in Activity (T7-20)', () => {
  it('writes what main did with the card, after its call, with the key or click the window names', () => {
    const { fly, seen, log, rows } = setup();
    fly.queue.turn('s1', TURN);
    fly.queue.state('s1', 'turn_ended');
    expect(seen(OURS, 'ended:s1:t1')).toBe(true);
    expect(log(OURS, 'ended:s1:t1', 'seen', 'key')).toBe(true);
    expect(rows).toEqual([
      {
        sessionId: 's1',
        text: 'Mark seen (by key) on a turn ended card: the card dropped, its turn seen',
      },
    ]);
  });

  it('words a refused answer and prompt with main’s reason, never the window’s', async () => {
    const { fly, answer, sendPrompt, log, rows } = setup();
    fly.queue.state('s1', 'needs_you');
    const needs = fly.queue.cards()[0]?.id ?? '';
    answer(OURS, needs, 'r1', { kind: 'deny' });
    expect(log(OURS, needs, 'deny', 'click')).toBe(true);
    fly.queue.turn('s2', TURN);
    await sendPrompt(OURS, 'ended:s2:t1', 'go on');
    expect(log(OURS, 'ended:s2:t1', 'reply', 'key')).toBe(true);
    expect(rows.map((r) => r.text)).toEqual([
      'Deny (by click) on a needs you card: refused: The session isn’t waiting on this any more.',
      'Reply (by key) on a turn ended card: refused: The session isn’t waiting for a prompt any more.',
    ]);
  });

  it('puts a Canopy item off and logs it by its kind', () => {
    const { notYet, log, rows } = setup((key) => (key === 'ask:a1' ? 's3' : undefined));
    expect(notYet(OURS, 'ask:a1')).toBe(true);
    expect(log(OURS, 'ask:a1', 'not-yet', 'key')).toBe(true);
    expect(rows).toEqual([
      { sessionId: 's3', text: 'Not yet (by key) on an ask card: the card put in Later' },
    ]);
  });

  it('refuses another window, and an id, action or how of the wrong shape, with no row', () => {
    const { fly, log, rows } = setup();
    fly.queue.state('s1', 'needs_you');
    const needs = fly.queue.cards()[0]?.id ?? '';
    expect(log(OTHER, needs, 'open', 'click')).toBe(false);
    expect(log(OURS, '../x', 'open', 'click')).toBe(false);
    expect(log(OURS, needs, 'merge', 'click')).toBe(false);
    expect(log(OURS, needs, 'open', 'voice')).toBe(false);
    expect(log(OURS, 'needs:s9:1', 'open', 'click')).toBe(false);
    expect(rows).toEqual([]);
  });
});
