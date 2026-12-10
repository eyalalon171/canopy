import { describe, expect, it } from 'vitest';

import { allowedTools, CONFIRMED_TOOLS, TOOLS } from './tools';

describe('allowedTools', () => {
  it('allows every tool but those confirmed in the window (sprint 5.11)', () => {
    const allowed = allowedTools();
    for (const name of CONFIRMED_TOOLS) expect(allowed).not.toContain(name);
    expect(allowed).toEqual(TOOLS.map((t) => t.name).filter((n) => !CONFIRMED_TOOLS.has(n)));
    expect(allowed).toEqual(expect.arrayContaining(['sessions', 'repos', 'plan', 'message']));
  });
});
