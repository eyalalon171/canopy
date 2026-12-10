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
