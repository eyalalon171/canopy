import { describe, expect, it } from 'vitest';

import {
  ANSWER_COMMAND,
  ANSWER_TIMEOUT_S,
  API_BRIDGE_COMMAND,
  API_SECRET_ENV,
  API_SOCKET_ENV,
  apiMcpConfig,
  buildHookSettings,
  claudeArgs,
  claudeEnv,
  FORWARD_COMMAND,
  INBOX_ENV,
  OBSERVED_EVENTS,
  SESSION_ENV,
  SESSION_START_COMMAND,
  SOCKET_ENV,
  TASK_TOOLS_ENV,
} from './hooks';

describe('buildHookSettings', () => {
  const settings = buildHookSettings();

  it('has one async command hook per observed event, forwarding with nc', () => {
    expect(Object.keys(settings.hooks).sort()).toEqual([...OBSERVED_EVENTS].sort());
    for (const [event, groups] of Object.entries(settings.hooks)) {
      expect(groups).toHaveLength(1);
      // `SessionStart`'s forwarder also reports the inbox (sprint 5.4, P6).
      const command = event === 'SessionStart' ? SESSION_START_COMMAND : FORWARD_COMMAND;
      expect(groups[0]?.hooks).toEqual([{ type: 'command', command, async: true }]);
    }
  });

  it("reports the inbox from SessionStart's environment, and never reads the token beside it", () => {
    expect(SESSION_START_COMMAND).toContain(`$${INBOX_ENV}`);
    expect(SESSION_START_COMMAND).toContain(`nc -U "$${SOCKET_ENV}"`);
    expect(SESSION_START_COMMAND).not.toContain('TOKEN');
  });

  it("allows the session API's tools, and denies Claude Code's own messaging, only when the session has the API (sprint 5.4, P4; 5.6)", () => {
    expect(settings).not.toHaveProperty('permissions');
    expect(buildHookSettings(undefined, ['sessions', 'plan', 'message']).permissions).toEqual({
      allow: ['mcp__canopy__sessions', 'mcp__canopy__plan', 'mcp__canopy__message'],
      deny: ['SendMessage', 'ListAgents'],
    });
  });

  it("reads the socket and Canopy's id from the environment, never a decision-returning handler", () => {
    expect(FORWARD_COMMAND).toContain(`nc -U "$${SOCKET_ENV}"`);
    expect(FORWARD_COMMAND).toContain(`"$${SESSION_ENV}"`);
    const json = JSON.stringify(settings);
    expect(json).not.toMatch(/decision|permissionDecision|"http"/);
  });

  // Sprint 7.1 (P3): Claude's task list, for Fly's feed, forwarded as every other hook is: async, so it changes no light.
  it('forwards TaskCreated and TaskCompleted as async hooks with no matcher (sprint 7.1)', () => {
    for (const event of ['TaskCreated', 'TaskCompleted']) {
      expect(settings.hooks[event]).toEqual([
        { hooks: [{ type: 'command', command: FORWARD_COMMAND, async: true }] },
      ]);
    }
  });

  // Sprint 7.2 (P3): with the API's secret, PermissionRequest also runs the answering hook, synchronous, for a day.
  it('adds the answering hook beside the forwarder only for a session with the API (sprint 7.2)', () => {
    expect(JSON.stringify(settings)).not.toContain('canopy_answer');
    expect(buildHookSettings(undefined, ['sessions']).hooks['PermissionRequest']).toEqual([
      {
        matcher: '*',
        hooks: [
          { type: 'command', command: FORWARD_COMMAND, async: true },
          { type: 'command', command: ANSWER_COMMAND, timeout: ANSWER_TIMEOUT_S },
        ],
      },
    ]);
    expect(ANSWER_TIMEOUT_S).toBe(86_400);
    // Every other event stays one async forwarder.
    expect(buildHookSettings(undefined, ['sessions']).hooks['PreToolUse']).toEqual(
      settings.hooks['PreToolUse'],
    );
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

  it("passes a first prompt last, after the user's arguments and a `--`, and none with a resume (sprint 5.21, P1, P5, P6)", () => {
    const prompt = '-x "quoted" $HOME `ticks` /canopy:task start T1-3';
    expect(
      claudeArgs('/s.json', 'abc', undefined, ['--add-dir', '/a', '/b'], undefined, {}, prompt),
    ).toEqual([
      '--settings',
      '/s.json',
      '--session-id',
      'abc',
      '--add-dir',
      '/a',
      '/b',
      '--',
      prompt,
    ]);
    expect(claudeArgs('/s.json', 'abc', 'abc', [], undefined, {}, prompt)).toEqual([
      '--settings',
      '/s.json',
      '--resume',
      'abc',
    ]);
  });

  it("passes the repo's permission mode after the user's arguments, so it wins, and before a first prompt (sprint 7.5, P2, P3)", () => {
    expect(
      claudeArgs(
        '/s.json',
        'abc',
        undefined,
        ['--permission-mode', 'auto'],
        undefined,
        {},
        'hello there',
        'acceptEdits',
      ),
    ).toEqual([
      '--settings',
      '/s.json',
      '--session-id',
      'abc',
      '--permission-mode',
      'auto',
      '--permission-mode',
      'acceptEdits',
      '--',
      'hello there',
    ]);
    expect(claudeArgs('/s.json', 'abc', 'def', [], undefined, {}, undefined, 'manual')).toEqual([
      '--settings',
      '/s.json',
      '--resume',
      'def',
      '--permission-mode',
      'manual',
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

describe('the session API (sprint 5.4)', () => {
  it('names one stdio server, a bridge of sh and nc that reads every value from the environment', () => {
    expect(JSON.parse(apiMcpConfig())).toEqual({
      mcpServers: { canopy: { type: 'stdio', command: 'sh', args: ['-c', API_BRIDGE_COMMAND] } },
    });
    expect(API_BRIDGE_COMMAND).toContain(`"$${SESSION_ENV}" "$${API_SECRET_ENV}"`);
    expect(API_BRIDGE_COMMAND).toContain(`nc -U "$${API_SOCKET_ENV}"`);
  });

  it("passes the MCP config before a flag of its own, and the name before the user's arguments", () => {
    expect(
      claudeArgs('/s.json', 'abc', undefined, ['--model', 'haiku'], '/app/plugin', {
        mcpConfig: '{"mcpServers":{}}',
        name: 'app-5.4',
      }),
    ).toEqual([
      '--settings',
      '/s.json',
      '--mcp-config',
      '{"mcpServers":{}}',
      '--session-id',
      'abc',
      '--plugin-dir',
      '/app/plugin',
      '-n',
      'app-5.4',
      '--model',
      'haiku',
    ]);
    expect(claudeArgs('/s.json', 'abc', 'def', [], undefined, { name: 'app-5.4' })).toEqual([
      '--settings',
      '/s.json',
      '--resume',
      'def',
      '-n',
      'app-5.4',
    ]);
  });

  it("sets the API's socket and secret, and never inherits an enclosing session's", () => {
    const base = { PATH: '/bin', [API_SOCKET_ENV]: '/outer.sock', [API_SECRET_ENV]: 'outer' };
    const without = claudeEnv(base, '/h.sock', 'k1');
    expect(without).not.toHaveProperty(API_SOCKET_ENV);
    expect(without).not.toHaveProperty(API_SECRET_ENV);
    const own = claudeEnv(base, '/h.sock', 'k1', undefined, {
      socketPath: '/run/api.sock',
      secret: 's1',
    });
    expect(own[API_SOCKET_ENV]).toBe('/run/api.sock');
    expect(own[API_SECRET_ENV]).toBe('s1');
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

  // Sprint 7.1 (P10; ADR 0015 amended): on by default, nothing under *use when present*, never over the user's value.
  it("turns Claude's task tools on when asked, and keeps the user's own value either way (sprint 7.1)", () => {
    expect(claudeEnv({ PATH: '/bin' }, '/s', 'k', undefined, undefined, true)[TASK_TOOLS_ENV]).toBe(
      '1',
    );
    expect(claudeEnv({ PATH: '/bin' }, '/s', 'k')).not.toHaveProperty(TASK_TOOLS_ENV);
    for (const taskTools of [true, false]) {
      const env = claudeEnv(
        { PATH: '/bin', [TASK_TOOLS_ENV]: '0', CLAUDE_CODE_ENTRYPOINT: 'cli' },
        '/s',
        'k',
        undefined,
        undefined,
        taskTools,
      );
      expect(env[TASK_TOOLS_ENV]).toBe('0');
      expect(env).not.toHaveProperty('CLAUDE_CODE_ENTRYPOINT');
    }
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
