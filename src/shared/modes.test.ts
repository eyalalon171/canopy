import { describe, expect, it } from 'vitest';

import {
  choicesOfMode,
  FULL_AUTO_CHOICE,
  isBatchMode,
  isMode,
  modeOfChoices,
  MODES,
  presetMode,
  SEMI_AUTO_CHOICE,
} from './modes';

describe('modes (sprint 7.4, P3)', () => {
  it('has three, of which two a batch keeps', () => {
    expect(MODES).toEqual(['manual', 'semi-auto', 'full-auto']);
    expect(MODES.every(isMode)).toBe(true);
    expect(isMode('auto')).toBe(false);
    expect(isBatchMode('full-auto')).toBe(true);
    expect(isBatchMode('semi-auto')).toBe(true);
    expect(isBatchMode('manual')).toBe(false);
  });

  it('reads the menu from its two choices, and back', () => {
    expect(modeOfChoices(new Set())).toBe('manual');
    expect(modeOfChoices(new Set([SEMI_AUTO_CHOICE]))).toBe('semi-auto');
    expect(modeOfChoices(new Set([SEMI_AUTO_CHOICE, FULL_AUTO_CHOICE]))).toBe('full-auto');
    // Full-auto alone still means full-auto: it covers all semi-auto does.
    expect(modeOfChoices(new Set([FULL_AUTO_CHOICE]))).toBe('full-auto');
    for (const mode of MODES) expect(modeOfChoices(new Set(choicesOfMode(mode)))).toBe(mode);
  });

  it('pre-sets from the repo’s own mode, else the default', () => {
    expect(presetMode(undefined, 'full-auto')).toBe('full-auto');
    expect(presetMode('default', 'semi-auto')).toBe('semi-auto');
    expect(presetMode('full-auto', 'manual')).toBe('full-auto');
  });
});
