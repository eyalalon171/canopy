import { describe, expect, it } from 'vitest';

import { claudeFirstRun, claudeSignedIn } from './first-run';

/** `claude auth status --json`'s replies, as measured on 2.1.346 (sprint 4.3 Log, P1 (a)). */
describe('claudeSignedIn', () => {
  it('reads loggedIn from the JSON, with the exit code it comes with', () => {
    expect(claudeSignedIn('{"loggedIn": true, "authMethod": "claude.ai"}', 0)).toBe(true);
    expect(claudeSignedIn('{"loggedIn": true, "authMethod": "api_key"}', 0)).toBe(true);
    expect(claudeSignedIn('{"loggedIn": false, "authMethod": "none"}', 1)).toBe(false);
  });

  it("can't tell from anything else", () => {
    expect(claudeSignedIn('Not logged in', 1)).toBeUndefined();
    expect(claudeSignedIn('', 0)).toBeUndefined();
    expect(claudeSignedIn('[true]', 0)).toBeUndefined();
    expect(claudeSignedIn('{"loggedIn": "yes"}', 0)).toBeUndefined();
    expect(claudeSignedIn('{"loggedIn": true}', 1)).toBeUndefined();
    expect(claudeSignedIn('{"loggedIn": false}', 2)).toBeUndefined();
  });

  it('runs fixed arguments, and offers the install script except on Windows', () => {
    expect(claudeFirstRun.signInArgs).toEqual(['auth', 'status', '--json']);
    expect(claudeFirstRun.install('darwin').command).toBe(
      'curl -fsSL https://claude.ai/install.sh | bash',
    );
    expect(claudeFirstRun.install('win32').command).toBeUndefined();
  });
});
