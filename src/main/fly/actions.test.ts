/** T7-20: Fly's card actions as *Activity* rows, written from main's record of each call. */
import { describe, expect, it } from 'vitest';

import { actionText, FLY_DID_MS, FlyActions, type FlyAbout } from './actions';

function setup(cards: Record<string, FlyAbout> = {}) {
  const rows: { sessionId: string; text: string }[] = [];
  let now = 1_000;
  const actions = new FlyActions({
    about: (id) => cards[id],
    log: (sessionId, text) => {
      rows.push({ sessionId, text });
    },
    now: () => now,
  });
  return {
    actions,
    rows,
    later: (ms: number) => {
      now += ms;
    },
  };
}

const NEEDS: FlyAbout = { sessionId: 's1', kind: 'needs-you' };
const ENDED: FlyAbout = { sessionId: 's2', kind: 'turn-ended' };

describe('actionText', () => {
  it('names the action, how it was given, the card and what main did', () => {
    expect(actionText('approve-edits', 'key', 'needs-you', 'the hook answered')).toBe(
      'Approve, and accept edits (by key) on a needs you card: the hook answered',
    );
    expect(actionText('open', 'click', 'ask', 'the window showed the session')).toBe(
      'Open (by click) on an ask card: the window showed the session',
    );
  });
});

describe('FlyActions', () => {
  it('writes the row from the call’s record, read before the card went, and takes the record', () => {
    const { actions, rows } = setup();
    actions.did('ended:s2:t1', ENDED, ['open', 'seen'], 'the card dropped, its turn seen');
    expect(actions.logged('ended:s2:t1', 'open', 'click')).toBe(true);
    expect(rows).toEqual([
      {
        sessionId: 's2',
        text: 'Open (by click) on a turn ended card: the card dropped, its turn seen',
      },
    ]);
    // Taken: a second word on it finds neither the record nor the card.
    expect(actions.logged('ended:s2:t1', 'open', 'click')).toBe(false);
    expect(rows).toHaveLength(1);
  });

  it('never uses a record of another action: an answer’s for an Open of the same card', () => {
    const { actions, rows } = setup({ 'needs:s1:1': NEEDS });
    actions.did('needs:s1:1', NEEDS, ['allow'], 'refused: A different request waits now.');
    expect(actions.logged('needs:s1:1', 'open', 'key')).toBe(true);
    expect(actions.logged('needs:s1:1', 'deny', 'key')).toBe(true);
    expect(rows.map((r) => r.text)).toEqual([
      'Open (by key) on a needs you card: the window showed the session',
      'Deny (by key) on a needs you card: no call of it reached main',
    ]);
  });

  it('lets a record go stale after a minute', () => {
    const { actions, rows, later } = setup();
    actions.did('needs:s1:1', NEEDS, ['allow'], 'the hook answered');
    later(FLY_DID_MS + 1);
    expect(actions.logged('needs:s1:1', 'allow', 'click')).toBe(true);
    expect(rows[0]?.text).toBe('Allow (by click) on a needs you card: no call of it reached main');
  });

  it('words a failed setup’s Open as its Setup tab, and logs nothing for a card main never knew', () => {
    const { actions, rows } = setup({ 'setup:s3': { sessionId: 's3', kind: 'setup-failed' } });
    expect(actions.logged('setup:s3', 'open', 'click')).toBe(true);
    expect(actions.logged('needs:s9:1', 'open', 'click')).toBe(false);
    actions.did('needs:s9:2', undefined, ['allow'], 'the hook answered');
    expect(actions.logged('needs:s9:2', 'allow', 'click')).toBe(false);
    expect(rows).toEqual([
      {
        sessionId: 's3',
        text: 'Open (by click) on a setup failed card: the window showed its Setup tab',
      },
    ]);
  });
});
