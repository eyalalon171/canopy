import { describe, expect, it } from 'vitest';

import {
  checkClaudeArgs,
  checkClaudePermissionMode,
  checkClaudePrompt,
  withAppendedLine,
} from './args';

describe('checkClaudeArgs', () => {
  it('allows flags that leave Canopy able to follow the session', () => {
    expect(checkClaudeArgs([])).toBeUndefined();
    expect(checkClaudeArgs(['--model', 'sonnet', '--effort', 'high'])).toBeUndefined();
    // Both keep the hooks passed with --settings (trial, sprint 2.4 Log).
    expect(checkClaudeArgs(['--restricted'])).toBeUndefined();
    expect(checkClaudeArgs(['--setting-sources', 'user'])).toBeUndefined();
  });

  it("refuses Canopy's own flags and those that change the id", () => {
    expect(checkClaudeArgs(['--session-id', 'x'])).toMatch(/^--session-id: Canopy sets it/);
    expect(checkClaudeArgs(['-r'])).toMatch(/^-r: /);
    expect(checkClaudeArgs(['--resume=abc'])).toMatch(/^--resume: /);
    expect(checkClaudeArgs(['--fork-session'])).toMatch(/lose track/);
  });

  it("refuses the session API's flags, with the reason (sprint 5.4, P4)", () => {
    expect(checkClaudeArgs(['--mcp-config', '{}'])).toBe(
      "--mcp-config: Canopy sets it itself, to give the session Canopy's API.",
    );
    expect(checkClaudeArgs(['--mcp-config=servers.json'])).toMatch(/^--mcp-config: /);
    expect(checkClaudeArgs(['-n', 'mine'])).toBe(
      '-n: Canopy sets it itself, to name sessions started from the plan.',
    );
    expect(checkClaudeArgs(['--name=mine'])).toMatch(/^--name: Canopy sets it itself/);
    // It keeps the servers --mcp-config names, so Canopy's stays.
    expect(checkClaudeArgs(['--strict-mcp-config'])).toBeUndefined();
  });

  it('refuses flags that skip the hooks (trial, sprint 2.4 Log)', () => {
    expect(checkClaudeArgs(['--model', 'sonnet', '--bare'])).toBe(
      "--bare: It skips Canopy's hooks, so the lights would stop working.",
    );
    expect(checkClaudeArgs(['--safe-mode'])).toMatch(/hooks/);
  });

  it('refuses flags that leave the terminal, stop saving, or exit at once', () => {
    expect(checkClaudeArgs(['-p'])).toMatch(/outside Canopy's terminal/);
    expect(checkClaudeArgs(['--worktree', 'x'])).toMatch(/outside/);
    expect(checkClaudeArgs(['--no-session-persistence'])).toMatch(/reopen/);
    expect(checkClaudeArgs(['--version'])).toMatch(/exit/);
  });
});

describe('checkClaudePrompt (sprint 5.21, P6a)', () => {
  it('refuses one bare word, which claude could read as a command of its own', () => {
    for (const word of ['update', 'doctor', 'mcp', 'go', 'setup-token', 'T1_2'])
      expect(checkClaudePrompt(word)).toContain('one word');
  });

  it('takes a slash command, several words, or one word with other characters', () => {
    for (const prompt of [
      '/canopy:task start T1-3',
      '/clear',
      'update the readme',
      'update.',
      '-x reply',
      '"quoted" $HOME `ticks`',
    ])
      expect(checkClaudePrompt(prompt)).toBeUndefined();
  });
});

describe('checkClaudePermissionMode (sprint 7.5, P2)', () => {
  it('passes the offered modes and refuses any other, which would make claude exit', () => {
    for (const mode of ['manual', 'acceptEdits', 'auto'])
      expect(checkClaudePermissionMode(mode)).toBeUndefined();
    for (const mode of ['plan', 'dontAsk', 'bypassPermissions', 'default', 'bogus', ''])
      expect(checkClaudePermissionMode(mode)).toMatch(/isn't a permission mode/);
  });
});

describe('withAppendedLine (T5-116)', () => {
  const line = 'Ask with options.';

  it("appends the line after the user's own arguments", () => {
    expect(withAppendedLine(['--add-dir', '/a', '/b'], line)).toEqual([
      '--add-dir',
      '/a',
      '/b',
      '--append-system-prompt',
      line,
    ]);
    expect(withAppendedLine([], line)).toEqual(['--append-system-prompt', line]);
  });

  it("keeps a user's own --append-system-prompt, after the line in the one flag", () => {
    expect(
      withAppendedLine(['--append-system-prompt', 'End with KIWI.', '--verbose'], line),
    ).toEqual(['--verbose', '--append-system-prompt', `${line}\n\nEnd with KIWI.`]);
    expect(withAppendedLine(['--append-system-prompt=End with KIWI.'], line)).toEqual([
      '--append-system-prompt',
      `${line}\n\nEnd with KIWI.`,
    ]);
  });

  it('keeps only the last of several, as claude does', () => {
    expect(
      withAppendedLine(['--append-system-prompt', 'first', '--append-system-prompt=second'], line),
    ).toEqual(['--append-system-prompt', `${line}\n\nsecond`]);
  });

  it('drops a trailing flag with no value, and leaves the file flag alone', () => {
    expect(withAppendedLine(['--append-system-prompt'], line)).toEqual([
      '--append-system-prompt',
      line,
    ]);
    expect(withAppendedLine(['--append-system-prompt-file', '/p.txt'], line)).toEqual([
      '--append-system-prompt-file',
      '/p.txt',
      '--append-system-prompt',
      line,
    ]);
  });
});
