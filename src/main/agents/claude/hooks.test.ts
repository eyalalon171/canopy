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
      [SOCKET_ENV]: '/run/h.sock',
    });
  });
});
