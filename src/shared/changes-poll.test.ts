import { describe, expect, it } from 'vitest';

import {
  CHANGES_POLL_ARG,
  CHANGES_POLL_MS,
  changesPollFromArgv,
  checkedPollMs,
} from './changes-poll';

describe('the window’s changes read (T4-31)', () => {
  it('takes a test interval of whole milliseconds, from 100 to the window’s own', () => {
    expect(checkedPollMs('500')).toBe(500);
    expect(checkedPollMs('100')).toBe(100);
    expect(checkedPollMs(String(CHANGES_POLL_MS))).toBe(CHANGES_POLL_MS);
  });

  it('refuses anything else', () => {
    for (const value of [
      undefined,
      '',
      '0',
      '99',
      '3001',
      '-500',
      '5e2',
      '500.5',
      ' 500',
      'abc',
      500,
    ]) {
      expect(checkedPollMs(value)).toBeUndefined();
    }
  });

  it('reads its argument, and keeps 3 s without one or with a bad one', () => {
    expect(changesPollFromArgv(['electron', `${CHANGES_POLL_ARG}500`])).toBe(500);
    expect(changesPollFromArgv(['electron'])).toBe(CHANGES_POLL_MS);
    expect(changesPollFromArgv([`${CHANGES_POLL_ARG}10`])).toBe(CHANGES_POLL_MS);
    expect(changesPollFromArgv([CHANGES_POLL_ARG])).toBe(CHANGES_POLL_MS);
  });
});
