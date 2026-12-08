import { describe, expect, it } from 'vitest';

import {
  buildHookSettings,
  claudeArgs,
  claudeEnv,
  FORWARD_COMMAND,
  OBSERVED_EVENTS,
  SESSION_ENV,
  SOCKET_ENV,
} from './hooks';

describe('buildHookSettings', () => {
  const settings = buildHookSettings();

  it('has one async command hook per observed event, forwarding with nc', () => {
    expect(Object.keys(settings.hooks).sort()).toEqual([...OBSERVED_EVENTS].sort());
    for (const groups of Object.values(settings.hooks)) {
      expect(groups).toHaveLength(1);
      expect(groups[0]?.hooks).toEqual([
        { type: 'command', command: FORWARD_COMMAND, async: true },
      ]);
    }
  });

  it("reads the socket and Canopy's id from the environment, never a decision-returning handler", () => {
    expect(FORWARD_COMMAND).toContain(`nc -U "$${SOCKET_ENV}"`);
    expect(FORWARD_COMMAND).toContain(`"$${SESSION_ENV}"`);
    const json = JSON.stringify(settings);
    expect(json).not.toMatch(/decision|permissionDecision|"http"/);
  });

  it('matches every tool for events that take a matcher', () => {
    expect(settings.hooks['PreToolUse']?.[0]?.matcher).toBe('*');
    expect(settings.hooks['Stop']?.[0]?.matcher).toBeUndefined();
  });
});

describe('claudeArgs', () => {
  it('passes the settings file and the session id, and no permission mode (T1-4)', () => {
    expect(claudeArgs('/s.json', 'abc')).toEqual(['--settings', '/s.json', '--session-id', 'abc']);
  });

  it('resumes a saved conversation by its id, which keeps the id (sprint 1.5)', () => {
    expect(claudeArgs('/s.json', 'abc', 'abc')).toEqual([
      '--settings',
      '/s.json',
      '--resume',
      'abc',
    ]);
  });

  it('resumes the conversation the session switched to, not its first (sprint 2.1, P13)', () => {
    expect(claudeArgs('/s.json', 'abc', 'def')).toEqual([
      '--settings',
      '/s.json',
      '--resume',
      'def',
    ]);
  });

  it("loads Canopy's workflow plugin beside the settings, before the user's arguments (sprint 5.3)", () => {
    expect(claudeArgs('/s.json', 'abc', undefined, ['--model', 'haiku'], '/app/plugin')).toEqual([
      '--settings',
      '/s.json',
      '--session-id',
      'abc',
      '--plugin-dir',
      '/app/plugin',
      '--model',
      'haiku',
    ]);
    expect(claudeArgs('/s.json', 'abc', 'def', [], '/app/plugin')).toEqual([
      '--settings',
      '/s.json',
      '--resume',
      'def',
      '--plugin-dir',
      '/app/plugin',
    ]);
  });
});

describe('claudeEnv', () => {
  it('drops variables of an enclosing Claude Code session and adds the socket', () => {
    const env = claudeEnv(
      {
        PATH: '/bin',
        CLAUDECODE: '1',
        CLAUDE_CODE_ENTRYPOINT: 'cli',
        HOME: '/h',
        EMPTY: undefined,
      },
      '/run/h.sock',
      'k1',
    );
    expect(env).toEqual({
      PATH: '/bin',
      HOME: '/h',
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
      CLAUDE_CODE_AUTO_CONNECT_IDE: 'false',
      [SOCKET_ENV]: '/run/h.sock',
      [SESSION_ENV]: 'k1',
    });
  });

  it("doesn't link a session to an editor: no VS Code terminal variables, IDE auto-connect off", () => {
    const env = claudeEnv(
      {
        PATH: '/bin',
        TERM_PROGRAM: 'vscode',
        TERM_PROGRAM_VERSION: '1.0',
        VSCODE_GIT_IPC_HANDLE: '/x',
        CLAUDE_CODE_SSE_PORT: '1234',
        CLAUDE_CODE_AUTO_CONNECT_IDE: 'true',
      },
      '/run/h.sock',
      'k1',
    );
    expect(Object.keys(env).sort()).toEqual([
      'CANOPY_HOOK_SOCKET',
      'CANOPY_SESSION',
      'CLAUDE_CODE_AUTO_CONNECT_IDE',
      'COLORTERM',
      'PATH',
      'TERM',
    ]);
    expect(env['CLAUDE_CODE_AUTO_CONNECT_IDE']).toBe('false');
  });

  it("passes the user's own status line, never one inherited from an enclosing session", () => {
    const base = { PATH: '/bin', CANOPY_USER_STATUSLINE: 'inherited' };
    expect(claudeEnv(base, '/s', 'k1')).not.toHaveProperty('CANOPY_USER_STATUSLINE');
    expect(claudeEnv(base, '/s', 'k1', 'mine')['CANOPY_USER_STATUSLINE']).toBe('mine');
  });
});
