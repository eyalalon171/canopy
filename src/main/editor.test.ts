import { chmod, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { customLaunch, editorLaunch, findEditor, launch } from './editor';

const none = () => Promise.resolve(undefined);

describe('editorLaunch', () => {
  it('opens the app with `open -a` on macOS', () => {
    expect(editorLaunch('darwin', { app: '/Applications/VS Code.app' }, '/w/repo-x')).toEqual({
      file: '/usr/bin/open',
      args: ['-a', '/Applications/VS Code.app', '/w/repo-x'],
    });
  });

  it('uses the command elsewhere, or on a Mac with no app found', () => {
    const launchFor = { file: '/usr/bin/zed', args: ['/w/repo'] };
    expect(editorLaunch('linux', { command: '/usr/bin/zed' }, '/w/repo')).toEqual(launchFor);
    expect(editorLaunch('darwin', { command: '/usr/bin/zed' }, '/w/repo')).toEqual(launchFor);
  });

  it('has nothing to run when the editor was not found', () => {
    expect(editorLaunch('darwin', {}, '/w')).toBeUndefined();
    expect(editorLaunch('linux', { app: '/Applications/VS Code.app' }, '/w')).toBeUndefined();
  });
});

describe('findEditor', () => {
  it("finds each editor's app by its links on macOS, without looking for its command", async () => {
    const asked: string[] = [];
    const appFor = (url: string) => {
      asked.push(url);
      return Promise.resolve(`/Applications/${url}.app`);
    };
    const notExpected = () => Promise.reject(new Error('not expected'));
    expect(await findEditor('darwin', 'vscode', appFor, notExpected)).toEqual({
      app: '/Applications/vscode://.app',
    });
    await findEditor('darwin', 'cursor', appFor, notExpected);
    await findEditor('darwin', 'zed', appFor, notExpected);
    expect(asked).toEqual(['vscode://', 'cursor://', 'zed://']);
  });

  it('falls back to its command, and finds nothing when neither is there', async () => {
    const asked: string[] = [];
    const which = (command: string) => {
      asked.push(command);
      return Promise.resolve(`/usr/local/bin/${command}`);
    };
    expect(await findEditor('darwin', 'vscode', none, which)).toEqual({
      command: '/usr/local/bin/code',
    });
    expect(await findEditor('linux', 'zed', none, which)).toEqual({
      command: '/usr/local/bin/zed',
    });
    expect(asked).toEqual(['code', 'zed']);
    expect(await findEditor('linux', 'cursor', none, none)).toEqual({});
  });
});

describe('customLaunch', () => {
  it('splits the command without a shell, finds the program, and adds the folder last', async () => {
    const which = (command: string) =>
      Promise.resolve(command === 'subl' ? '/opt/bin/subl' : undefined);
    expect(await customLaunch(`subl --new-window "a b"`, '/w/repo', which)).toEqual({
      kind: 'ok',
      launch: { file: '/opt/bin/subl', args: ['--new-window', 'a b', '/w/repo'] },
    });
    expect(await customLaunch('nope', '/w', which)).toEqual({
      kind: 'error',
      reason: "`nope` wasn't found on your PATH.",
    });
  });

  it('takes an absolute path to an executable file, and refuses anything else', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'canopy-editor-'));
    const program = join(dir, 'my editor');
    await writeFile(program, '#!/bin/sh\n');
    await chmod(program, 0o755);
    expect(await customLaunch(`'${program}' -w`, '/w', none)).toEqual({
      kind: 'ok',
      launch: { file: program, args: ['-w', '/w'] },
    });
    await chmod(program, 0o644);
    expect(await customLaunch(`'${program}'`, '/w', none)).toMatchObject({ kind: 'error' });
    expect(await customLaunch(dir, '/w', none)).toMatchObject({ kind: 'error' });
    expect(await customLaunch('bin/x', '/w', none)).toMatchObject({ kind: 'error' });
    expect(await customLaunch('', '/w', none)).toEqual({
      kind: 'error',
      reason: 'Name a program to run.',
    });
    expect(await customLaunch('"open', '/w', none)).toMatchObject({ kind: 'error' });
  });
});

describe('launch', () => {
  it('runs the command and reports whether it worked', async () => {
    expect(await launch({ file: '/usr/bin/true', args: [] }, {})).toBe(true);
    expect(await launch({ file: '/usr/bin/false', args: [] }, {})).toBe(false);
  });
});
