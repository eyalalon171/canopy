import { describe, expect, it } from 'vitest';

import { ASK_CHANNELS } from '../../shared/api';
import type { Ask } from '../../shared/asks';
import { answerText, registerAsks, type AskAnswer } from './ipc';

const CALLER: Ask['caller'] = { sessionId: 's1', name: 'app-lead', repoPath: '/w/app' };

/** The asks' IPC with a fake `ipcMain`: its handlers, and what it logged for *Activity*. */
function setup() {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const answered: AskAnswer[] = [];
  const asks = registerAsks({
    handle: (channel, listener) => {
      handlers.set(channel, listener as (event: unknown, ...args: unknown[]) => unknown);
    },
    fromOurWindow: () => true,
    send: () => undefined,
    notify: () => Promise.resolve(),
    answered: (answer) => answered.push(answer),
  });
  const call = (channel: string, ...args: unknown[]) => handlers.get(channel)?.({}, ...args);
  return { asks, answered, call };
}

describe("the asks' *Activity* lines (sprint 5.19, P4)", () => {
  it('logs one line for a Confirm, with the rows left on, and one for a Decline', async () => {
    const { asks, answered, call } = setup();
    const one = asks.add(CALLER, {
      kind: 'end_session',
      title: 'End app-T1-2',
      details: [],
      act: () => Promise.resolve('Ended.'),
    });
    const two = asks.add(CALLER, {
      kind: 'end_session',
      title: 'End app-T1-3',
      details: [],
      act: () => Promise.resolve('Ended.'),
    });
    if (one.kind !== 'asked' || two.kind !== 'asked') throw new Error('not asked');
    expect(await call(ASK_CHANNELS.confirm, one.ask.id, [])).toBe(true);
    expect(await call(ASK_CHANNELS.decline, two.ask.id)).toBe(true);
    // An ask no longer waiting logs nothing.
    expect(await call(ASK_CHANNELS.decline, two.ask.id)).toBe(false);
    expect(answered).toEqual([
      {
        action: 'confirm',
        sessionId: 's1',
        repoPath: '/w/app',
        text: 'Confirm: End app-T1-2, asked by app-lead',
      },
      {
        action: 'decline',
        sessionId: 's1',
        repoPath: '/w/app',
        text: 'Decline: End app-T1-3, asked by app-lead',
      },
    ]);
  });

  // T5-154 (class `mode-wording`): the line names the batch's own mode.
  for (const [mode, label] of [
    ['semi-auto', 'Semi-auto'],
    ['full-auto', 'Full-auto'],
  ] as const) {
    it(`logs a ${mode} ask that ran with no Confirm, in its mode`, async () => {
      const { asks, answered } = setup();
      await asks.run(
        CALLER,
        {
          kind: 'end_session',
          title: 'End app-T1-2',
          details: [],
          act: () => Promise.resolve('Ended.'),
        },
        mode,
      );
      expect(answered).toHaveLength(1);
      expect(answered[0]).toMatchObject({ action: 'ran', sessionId: 's1', repoPath: '/w/app' });
      expect(answered[0]?.text).toBe(`${label}, no Confirm: app-lead asked "End app-T1-2". Ended.`);
    });
  }

  it("names the rows a batch's Confirm left on", () => {
    const ask = {
      title: 'Start 3 sessions',
      caller: CALLER,
      rows: [{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }],
    } as unknown as Ask;
    expect(answerText(ask, 'confirm', ['r1', 'r3', 'choice'])).toBe(
      'Confirm: Start 3 sessions (2 of 3 rows on), asked by app-lead',
    );
    expect(answerText(ask, 'decline', [])).toBe('Decline: Start 3 sessions, asked by app-lead');
  });
});
