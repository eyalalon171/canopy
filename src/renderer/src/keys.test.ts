import { describe, expect, it } from 'vitest';

import { isShiftEnter, SHIFT_ENTER } from './keys';

const key = (
  key: string,
  mods: Partial<Record<'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey', boolean>> = {},
) => ({
  key,
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  ...mods,
});

describe('isShiftEnter', () => {
  it('is Shift+Enter alone', () => {
    expect(isShiftEnter(key('Enter', { shiftKey: true }))).toBe(true);
  });

  it('leaves Enter, and Enter with another modifier, to xterm', () => {
    expect(isShiftEnter(key('Enter'))).toBe(false);
    expect(isShiftEnter(key('Enter', { shiftKey: true, metaKey: true }))).toBe(false);
    expect(isShiftEnter(key('Enter', { shiftKey: true, altKey: true }))).toBe(false);
    expect(isShiftEnter(key('Enter', { shiftKey: true, ctrlKey: true }))).toBe(false);
    expect(isShiftEnter(key('a', { shiftKey: true }))).toBe(false);
  });
});

describe('SHIFT_ENTER', () => {
  it('is ESC CR, which Claude Code reads as a new line (sprint 2.4 Log)', () => {
    expect(SHIFT_ENTER).toBe('\x1b\r');
  });
});
