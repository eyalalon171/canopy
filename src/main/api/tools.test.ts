import { describe, expect, it } from 'vitest';

import { allowedTools, CONFIRMED_TOOLS, TOOLS } from './tools';

describe('allowedTools', () => {
  it('allows every tool but those confirmed in the window (sprint 5.11)', () => {
    const allowed = allowedTools();
    for (const name of CONFIRMED_TOOLS) expect(allowed).not.toContain(name);
    expect(allowed).toEqual(TOOLS.map((t) => t.name).filter((n) => !CONFIRMED_TOOLS.has(n)));
    expect(allowed).toEqual(expect.arrayContaining(['sessions', 'repos', 'plan', 'message']));
  });

  it('never allows a batch ask: each waits for the Confirm like its single one (sprint 5.17)', () => {
    const allowed = allowedTools();
    for (const name of ['start_sessions', 'remove_worktrees', 'end_sessions']) {
      expect(TOOLS.map((t) => t.name)).toContain(name);
      expect(allowed).not.toContain(name);
    }
  });
});
