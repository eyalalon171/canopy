import { describe, expect, it } from 'vitest';

import { isPlanItemRef } from './start';

describe('isPlanItemRef', () => {
  it('takes a sprint or task id, bare, with a plan key or none (sprint 5.13)', () => {
    expect(isPlanItemRef({ kind: 'sprint', id: '1.2' })).toBe(true);
    expect(isPlanItemRef({ kind: 'task', id: 'T1-3', key: 'ops' })).toBe(true);
    expect(isPlanItemRef({ kind: 'sprint', id: 'ops-1.2' })).toBe(false);
    expect(isPlanItemRef({ kind: 'sprint', id: '1.2', key: 'Ops' })).toBe(false);
    expect(isPlanItemRef({ kind: 'sprint', id: '1.2', key: 't1' })).toBe(false);
    expect(isPlanItemRef({ kind: 'sprint', id: '1.2', key: '../x' })).toBe(false);
    expect(isPlanItemRef({ kind: 'task', id: 'T1-3', key: 3 })).toBe(false);
  });

  it('takes a sprint id with further levels (sprint 5.15, #65)', () => {
    expect(isPlanItemRef({ kind: 'sprint', id: '2.4.1' })).toBe(true);
    expect(isPlanItemRef({ kind: 'sprint', id: '2.4.1.2', key: 'ops' })).toBe(true);
    expect(isPlanItemRef({ kind: 'sprint', id: '2.4.' })).toBe(false);
    expect(isPlanItemRef({ kind: 'sprint', id: '2..4' })).toBe(false);
  });
});
