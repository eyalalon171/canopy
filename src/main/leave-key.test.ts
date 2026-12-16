import { describe, expect, it } from 'vitest';

import { isLeaveKey } from './leave-key';

const period = {
  type: 'keyDown',
  key: '.',
  code: 'Period',
  meta: true,
  control: false,
  alt: false,
  shift: false,
  isAutoRepeat: false,
};
const escape = { ...period, key: 'Escape', code: 'Escape' };

describe('isLeaveKey (T7-28)', () => {
  it('takes ⌘. and ⌘Esc, each by its key or by its physical code alone', () => {
    for (const key of [period, escape]) {
      expect(isLeaveKey(key)).toBe(true);
      expect(isLeaveKey({ ...key, key: 'Unidentified' })).toBe(true);
      expect(isLeaveKey({ ...key, code: '' })).toBe(true);
    }
  });

  it('leaves plain Esc and . to the session, and either with another modifier, a repeat or a key-up alone', () => {
    for (const key of [period, escape]) {
      expect(isLeaveKey({ ...key, meta: false })).toBe(false);
      expect(isLeaveKey({ ...key, control: true })).toBe(false);
      expect(isLeaveKey({ ...key, alt: true })).toBe(false);
      expect(isLeaveKey({ ...key, shift: true })).toBe(false);
      expect(isLeaveKey({ ...key, isAutoRepeat: true })).toBe(false);
      expect(isLeaveKey({ ...key, type: 'keyUp' })).toBe(false);
    }
    expect(isLeaveKey({ ...period, key: 'Enter', code: 'Enter' })).toBe(false);
  });
});
