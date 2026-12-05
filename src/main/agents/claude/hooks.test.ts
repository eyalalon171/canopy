import { describe, expect, it } from 'vitest';

import {
  buildHookSettings,
  claudeArgs,
  claudeEnv,
  FORWARD_COMMAND,
  OBSERVED_EVENTS,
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

  it('reads the socket from the environment, never a decision-returning handler', () => {
    expect(FORWARD_COMMAND).toBe(`nc -U "$${SOCKET_ENV}"`);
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
    expect(claudeArgs('/s.json', 'abc', true)).toEqual([
      '--settings',
      '/s.json',
      '--resume',
      'abc',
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
    );
    expect(env).toEqual({
      PATH: '/bin',
      HOME: '/h',
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
      CLAUDE_CODE_AUTO_CONNECT_IDE: 'false',
      [SOCKET_ENV]: '/run/h.sock',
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
    );
    expect(Object.keys(env).sort()).toEqual([
      'CANOPY_HOOK_SOCKET',
      'CLAUDE_CODE_AUTO_CONNECT_IDE',
      'COLORTERM',
      'PATH',
      'TERM',
    ]);
    expect(env['CLAUDE_CODE_AUTO_CONNECT_IDE']).toBe('false');
  });

  it("passes the user's own status line, never one inherited from an enclosing session", () => {
    const base = { PATH: '/bin', CANOPY_USER_STATUSLINE: 'inherited' };
    expect(claudeEnv(base, '/s')).not.toHaveProperty('CANOPY_USER_STATUSLINE');
    expect(claudeEnv(base, '/s', 'mine')['CANOPY_USER_STATUSLINE']).toBe('mine');
  });
});
