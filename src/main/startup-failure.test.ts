import { describe, expect, it } from 'vitest';

import { startupFailure } from './startup-failure';

describe('startupFailure', () => {
  it('names the step that failed and the error’s message', () => {
    const failure = startupFailure(
      'opening the hook socket',
      new Error('hook socket path is too long for a Unix socket: /a/long/path'),
    );
    expect(failure.title).toBe("Canopy couldn't start");
    expect(failure.detail).toBe(
      'While opening the hook socket: hook socket path is too long for a Unix socket: /a/long/path\n\n' +
        'Canopy will quit.',
    );
  });

  it('says what was thrown when it isn’t an Error', () => {
    expect(startupFailure('loading saved data', 'disk full').detail).toContain(
      'While loading saved data: disk full',
    );
  });
});
