import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { ShellExit } from '../shared/api';
import { API_SECRET_ENV, API_SOCKET_ENV } from './agents/claude/commands';
import { claudeEnv } from './agents/claude/hooks';
import { USER_STATUSLINE_ENV } from './agents/claude/statusline';
import { foregroundGroups, shellCommand, shellEnv, Shells } from './shells';

describe('shellEnv', () => {
  it("keeps Canopy's environment, minus an enclosing Claude Code session and VS Code's terminal", () => {
    const env = shellEnv({
      PATH: '/bin',
      HOME: '/h',
      SHELL: '/bin/zsh',
      CLAUDECODE: '1',
      CLAUDE_CODE_ENTRYPOINT: 'cli',
      TERM_PROGRAM: 'vscode',
      TERM_PROGRAM_VERSION: '1.0',
      VSCODE_GIT_IPC_HANDLE: '/x',
      TERM: 'dumb',
      EMPTY: undefined,
    });
    expect(env).toEqual({
      PATH: '/bin',
      HOME: '/h',
      SHELL: '/bin/zsh',
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
    });
  });

  it("drops an enclosing Canopy session's API and status line, as claudeEnv does (T4-22)", () => {
    const enclosing = {
      PATH: '/bin',
      [API_SOCKET_ENV]: '/outer/api.sock',
      [API_SECRET_ENV]: 'c'.repeat(64),
      [USER_STATUSLINE_ENV]: 'outer-line',
    };
    expect(shellEnv(enclosing)).toEqual({
      PATH: '/bin',
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
    });
    for (const key of [API_SOCKET_ENV, API_SECRET_ENV, USER_STATUSLINE_ENV]) {
      expect(claudeEnv(enclosing, '/s', 'k1')).not.toHaveProperty(key);
    }
  });
});

describe('shellCommand', () => {
  it("runs the user's shell as a login shell", () => {
    expect(shellCommand({ SHELL: '/bin/zsh' })).toEqual({ file: '/bin/zsh', args: ['-l'] });
  });

  it('falls back to /bin/sh when SHELL is unset or not an absolute path', () => {
    expect(shellCommand({}).file).toBe('/bin/sh');
    expect(shellCommand({ SHELL: 'zsh' }).file).toBe('/bin/sh');
  });
});

describe('foregroundGroups', () => {
  it('reads a process group from the real ps, and nothing for no pids', async () => {
    expect(await foregroundGroups([])).toEqual(new Map());
    const groups = await foregroundGroups([process.pid]);
    expect(groups?.has(process.pid)).toBe(true);
  });
});

/** Real shells (`/bin/sh -l`) in a temporary folder, with what they send kept for the test. */
function harness() {
  const output = new Map<string, string>();
  const exits: ShellExit[] = [];
  const programs: [string, string | undefined][] = [];
  const shells = new Shells(
    {
      data: (id, data) => output.set(id, (output.get(id) ?? '') + data),
      exit: (exit) => exits.push(exit),
      program: (id, program) => programs.push([id, program]),
    },
    { PATH: '/usr/bin:/bin', HOME: tmpdir(), SHELL: '/bin/sh', PS1: 'ready$ ' },
    100,
  );
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'canopy-shell-')));
  const open = (sessionId = 's1') => {
    const result = shells.open({ sessionId, cwd, cols: 80, rows: 24 });
    if (result.kind !== 'opened') throw new Error(result.reason);
    return result.shellId;
  };
  const out = (id: string) => output.get(id) ?? '';
  return { shells, exits, programs, cwd, open, out };
}

describe('Shells', () => {
  let current: ReturnType<typeof harness> | undefined;
  afterEach(async () => {
    await current?.shells.endAll();
    current = undefined;
  });

  it("runs the shell in the session's folder", async () => {
    current = harness();
    const { open, out, cwd, shells } = current;
    const id = open();
    shells.write(id, 'pwd\r');
    await expect.poll(() => out(id)).toContain(cwd);
  });

  it('tells a running command from the prompt, and ignores a background job', async () => {
    current = harness();
    const { open, shells, programs } = current;
    const id = open();
    await expect.poll(() => shells.running(id)).toBeUndefined();
    shells.write(id, 'sleep 30\r');
    await expect.poll(() => shells.running(id)).toBe('sleep');
    await expect.poll(() => programs).toContainEqual([id, 'sleep']);
    shells.write(id, '\x03');
    await expect.poll(() => shells.running(id)).toBeUndefined();
    await expect.poll(() => programs.at(-1)).toEqual([id, undefined]);
    shells.write(id, 'sleep 30 &\r');
    await new Promise((r) => setTimeout(r, 300));
    expect(await shells.running(id)).toBeUndefined();
  });

  it('lists the busy shells of all sessions', async () => {
    current = harness();
    const { open, shells } = current;
    const idle = open('s1');
    const busy = open('s2');
    shells.write(busy, 'sleep 30\r');
    await expect.poll(() => shells.busy()).toEqual([{ shellId: busy, program: 'sleep' }]);
    expect(await shells.busy([idle])).toEqual([]);
  });

  it("ends a session's shells and only those, and reports each end", async () => {
    current = harness();
    const { open, shells, exits } = current;
    const a = open('s1');
    const b = open('s1');
    const other = open('s2');
    expect(shells.ofSession('s1').sort()).toEqual([a, b].sort());
    await shells.endSession('s1');
    await expect.poll(() => exits.map((e) => e.shellId).sort()).toEqual([a, b].sort());
    expect(exits.every((e) => e.sessionId === 's1')).toBe(true);
    expect(shells.has(other)).toBe(true);
    expect(shells.ofSession('s1')).toEqual([]);
  });

  it('reports a shell that exits on its own', async () => {
    current = harness();
    const { open, shells, exits } = current;
    const id = open();
    shells.write(id, 'exit 4\r');
    await expect
      .poll(() => exits)
      .toEqual([{ shellId: id, sessionId: 's1', exitCode: 4, signal: undefined }]);
    expect(shells.has(id)).toBe(false);
  });

  it('closes one shell even with a command running in it', async () => {
    current = harness();
    const { open, shells, exits } = current;
    const id = open();
    shells.write(id, 'sleep 30\r');
    await expect.poll(() => shells.running(id)).toBe('sleep');
    await shells.close(id);
    expect(shells.has(id)).toBe(false);
    expect(exits.map((e) => e.shellId)).toEqual([id]);
  });

  it('refuses a folder that is gone', () => {
    current = harness();
    const result = current.shells.open({
      sessionId: 's1',
      cwd: '/no/such/folder',
      cols: 80,
      rows: 24,
    });
    expect(result).toEqual({ kind: 'failed', reason: 'The folder /no/such/folder is gone.' });
    expect(current.shells.ofSession('s1')).toEqual([]);
  });
});
