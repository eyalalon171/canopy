/** Fly's calls from the window (sprint 7.1, P9), each checked in main: T7-13's *Open* and *Mark seen* of a card. */
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import { describe, expect, it } from 'vitest';

import { FLY_ANSWER_CHANNELS, FLY_SEEN_CHANNELS } from '../../shared/api';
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

function setup() {
  const handlers = new Map<string, (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown>();
  const fly = registerFly({
    handle: (channel, listener) => {
      handlers.set(channel, listener);
    },
    fromOurWindow: (event: IpcMainInvokeEvent | IpcMainEvent) =>
      (event as unknown as { ours: boolean }).ours,
    send: () => undefined,
    session: () => undefined,
    canopyItem: () => undefined,
    state: () => undefined, // 7.2
    sendInput: () => Promise.resolve('gone' as const),
  });
  const seen = (event: IpcMainInvokeEvent, id: unknown) =>
    handlers.get(FLY_SEEN_CHANNELS.seen)?.(event, id);
  // 7.2: the answer and the prompt, as the window sends them.
  const answer = (event: IpcMainInvokeEvent, ...args: unknown[]) =>
    handlers.get(FLY_ANSWER_CHANNELS.answer)?.(event, ...args);
  const sendPrompt = (event: IpcMainInvokeEvent, ...args: unknown[]) =>
    handlers.get(FLY_ANSWER_CHANNELS.send)?.(event, ...args);
  return { fly, seen, answer, sendPrompt };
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
