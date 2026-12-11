import { describe, expect, it } from 'vitest';

import { MainStarts, TICKET_MS } from './main-starts';

const START = {
  repoPath: '/w/canopy',
  folder: '/w/canopy-t1',
  name: 'canopy-t1',
  prompt: '/task start T1-1',
};

describe('MainStarts', () => {
  it('hands a start back once for its ticket', () => {
    let n = 0;
    const starts = new MainStarts(
      () => 0,
      () => `t${String(++n)}`,
    );
    const ticket = starts.add(START);
    expect(ticket).toBe('t1');
    expect(starts.take(ticket)).toEqual(START);
    expect(starts.take(ticket)).toBeUndefined();
    expect(starts.take('nope')).toBeUndefined();
  });

  it('forgets a ticket the window never handed back', () => {
    let now = 0;
    const starts = new MainStarts(
      () => now,
      () => 't',
    );
    const ticket = starts.add(START);
    now = TICKET_MS + 1;
    expect(starts.take(ticket)).toBeUndefined();
  });
});

describe('MainStarts outcomes (sprint 5.17, P3)', () => {
  it('answers how a ticket’s start went once the window settles it', async () => {
    const starts = new MainStarts(
      () => 0,
      () => 't1',
    );
    const ticket = starts.add(START);
    const outcome = starts.outcome(ticket);
    expect(starts.take(ticket)).toEqual(START);
    starts.settle(ticket, { kind: 'started', sessionId: 's1', name: 'canopy-t1' });
    expect(await outcome).toEqual({ kind: 'started', sessionId: 's1', name: 'canopy-t1' });
    expect(await starts.outcome('nope')).toEqual({
      kind: 'failed',
      reason: 'the start is no longer waiting',
    });
  });

  it('fails a ticket the window never handed back', async () => {
    let now = 0;
    let n = 0;
    const starts = new MainStarts(
      () => now,
      () => `t${String(++n)}`,
    );
    const outcome = starts.outcome(starts.add(START));
    now = TICKET_MS + 1;
    starts.add(START);
    expect(await outcome).toEqual({ kind: 'failed', reason: 'Canopy’s window never started it' });
  });
});
