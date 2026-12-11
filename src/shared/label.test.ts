import { describe, expect, it } from 'vitest';

import { isSessionNumber, shownName, unlabelled } from './label';

describe('shownName (sprint 5.10)', () => {
  it("is the session's Canopy name, else Session N as the sidebar says", () => {
    expect(shownName({ name: 'canopy-5.10', label: 'fix it', number: 2 })).toBe('canopy-5.10');
    expect(shownName({ number: 2 })).toBe('Session 2');
    expect(unlabelled(2)).toBe('Session 2');
  });

  it('keeps Session N once the first prompt labels the session (T5-23)', () => {
    expect(shownName({ label: 'fix it', number: 2 })).toBe('Session 2');
  });

  it('falls back to the label only with no number', () => {
    expect(shownName({ label: 'fix it' })).toBe('fix it');
    expect(shownName({})).toBe('Session');
  });
});

describe('isSessionNumber', () => {
  it('takes a whole number from 1', () => {
    expect(isSessionNumber(1)).toBe(true);
    for (const bad of [0, -1, 1.5, Number.NaN, Infinity, '2', undefined]) {
      expect(isSessionNumber(bad)).toBe(false);
    }
  });
});
