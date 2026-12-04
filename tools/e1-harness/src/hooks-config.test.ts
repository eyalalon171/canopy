import { describe, expect, it } from 'vitest';

import { buildHookSettings, OBSERVED_EVENTS, shellQuote } from './hooks-config.ts';

describe('buildHookSettings', () => {
  it('registers every observed event with an http handler', () => {
    const settings = buildHookSettings({
      kind: 'http',
      url: 'http://127.0.0.1:1/hook',
      timeoutSeconds: 2,
    });
    expect(Object.keys(settings.hooks).sort()).toEqual([...OBSERVED_EVENTS].sort());
    expect(settings.hooks['Stop']).toEqual([
      { hooks: [{ type: 'http', url: 'http://127.0.0.1:1/hook', timeout: 2 }] },
    ]);
  });

  it('uses matcher "*" only on events that take a matcher', () => {
    const settings = buildHookSettings({ kind: 'command', command: 'x' });
    expect(settings.hooks['PreToolUse']?.[0]?.matcher).toBe('*');
    expect(settings.hooks['UserPromptSubmit']?.[0]).not.toHaveProperty('matcher');
  });

  it('makes command handlers async, so they never block Claude', () => {
    const settings = buildHookSettings({ kind: 'command', command: 'node emit.ts' });
    expect(settings.hooks['PermissionRequest']?.[0]?.hooks[0]).toEqual({
      type: 'command',
      command: 'node emit.ts',
      async: true,
    });
  });
});

describe('shellQuote', () => {
  it('quotes spaces and single quotes', () => {
    expect(shellQuote("/a b/it's")).toBe(`'/a b/it'\\''s'`);
  });
});

describe('buildHookSettings with both transports', () => {
  it('puts one handler per transport in each group', () => {
    const settings = buildHookSettings([
      { kind: 'http', url: 'http://127.0.0.1:1/hook', timeoutSeconds: 2 },
      { kind: 'command', command: 'node emit.ts' },
    ]);
    expect(settings.hooks['Stop']?.[0]?.hooks.map((h) => h.type)).toEqual(['http', 'command']);
  });
});
