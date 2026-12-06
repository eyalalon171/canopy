import { describe, expect, it } from 'vitest';

import { loginShellPath, needsLoginShellPath, type RunProgram } from './find-executable';

describe('loginShellPath', () => {
  it('asks the login shell, interactive, for its PATH', async () => {
    const calls: { file: string; args: string[] }[] = [];
    const runIt: RunProgram = (file, args) => {
      calls.push({ file, args });
      return Promise.resolve('\n__CANOPY_PATH__/opt/homebrew/bin:/usr/bin:/bin\n');
    };
    expect(await loginShellPath({ SHELL: '/bin/zsh' }, runIt)).toBe(
      '/opt/homebrew/bin:/usr/bin:/bin',
    );
    expect(calls[0]?.file).toBe('/bin/zsh');
    expect(calls[0]?.args.slice(0, 3)).toEqual(['-l', '-i', '-c']);
  });

  it('skips what startup files print around it', async () => {
    const runIt: RunProgram = () => Promise.resolve('Welcome back!\n__CANOPY_PATH__/a:/b\nbye\n');
    expect(await loginShellPath({ SHELL: '/bin/bash' }, runIt)).toBe('/a:/b');
  });

  it('uses /bin/sh when SHELL is missing or not absolute', async () => {
    const files: string[] = [];
    const runIt: RunProgram = (file) => {
      files.push(file);
      return Promise.resolve('__CANOPY_PATH__/usr/bin');
    };
    await loginShellPath({}, runIt);
    await loginShellPath({ SHELL: 'zsh' }, runIt);
    expect(files).toEqual(['/bin/sh', '/bin/sh']);
  });

  it('gives nothing when the shell fails, times out or prints no PATH', async () => {
    expect(await loginShellPath({}, () => Promise.reject(new Error('timed out')))).toBeUndefined();
    expect(await loginShellPath({}, () => Promise.resolve('no marker here\n'))).toBeUndefined();
    expect(await loginShellPath({}, () => Promise.resolve('__CANOPY_PATH__\n'))).toBeUndefined();
  });

  it('reads a real shell', async () => {
    const path = await loginShellPath({ SHELL: '/bin/sh' });
    expect(path).toContain('/usr/bin');
  });
});

describe('needsLoginShellPath', () => {
  it('only when not started from a terminal', () => {
    expect(needsLoginShellPath({})).toBe(true);
    expect(needsLoginShellPath({ TERM: '' })).toBe(true);
    expect(needsLoginShellPath({ TERM: 'xterm-256color' })).toBe(false);
  });
});
