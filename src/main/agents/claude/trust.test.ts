import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { normalize, showsTrustPrompt, TRUST_TAIL } from './trust';

const fixture = JSON.parse(
  readFileSync(new URL('trust.fixture.json', import.meta.url), 'utf8'),
) as {
  readonly writes: readonly string[];
  readonly exit: readonly string[];
};

describe('showsTrustPrompt (T1-18)', () => {
  // The real writes (2.1.346): each word placed with a cursor move, and a control sequence split across two writes.
  it('finds the prompt in its real output once its option is drawn, and not before', () => {
    let tail = '';
    const seen = fixture.writes.map((write) => {
      tail = (tail + write).slice(-TRUST_TAIL);
      return showsTrustPrompt(tail);
    });
    expect(seen).toEqual([false, false, false, false, true, true, true]);
    expect(fixture.writes.join('').length).toBeLessThan(TRUST_TAIL);
  });

  it('reads the words the terminal shows, with no controls and no spaces', () => {
    expect(normalize('\x1b[4GYes,\x1b[9GI\x1b[11Gtrust\x1b[17Gthis\x1b[22Gfolder\r\r\n')).toBe(
      'Yes,Itrustthisfolder',
    );
    expect(
      normalize('\x1b]8;id=x;https://example.com\x07guide\x1b]8;;\x07\x1b(B\x0f\x1b7\x1b8'),
    ).toBe('guide');
  });

  it('still finds it wrapped by a narrow terminal', () => {
    expect(showsTrustPrompt('\x1b[4GYes, I trust\r\r\n\x1b[4Gthis folder')).toBe(true);
  });

  it("doesn't find it in what No, exit prints, nor in other text", () => {
    expect(showsTrustPrompt(fixture.exit.join(''))).toBe(false);
    expect(showsTrustPrompt('❯ No, exit\r\n  Yes, I trust')).toBe(false);
    expect(showsTrustPrompt('fake agent ready (session 1)\r\n> ')).toBe(false);
  });
});
