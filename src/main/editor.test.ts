import { describe, expect, it } from 'vitest';

import { findVsCode, launch, vsCodeLaunch } from './editor';

describe('vsCodeLaunch', () => {
  it('opens the app with `open -a` on macOS', () => {
    expect(vsCodeLaunch('darwin', { app: '/Applications/VS Code.app' }, '/w/repo-x')).toEqual({
      file: '/usr/bin/open',
      args: ['-a', '/Applications/VS Code.app', '/w/repo-x'],
    });
  });

  it('uses the `code` command elsewhere, or on a Mac with no app found', () => {
    const launchFor = { file: '/usr/bin/code', args: ['/w/repo'] };
    expect(vsCodeLaunch('linux', { code: '/usr/bin/code' }, '/w/repo')).toEqual(launchFor);
    expect(vsCodeLaunch('darwin', { code: '/usr/bin/code' }, '/w/repo')).toEqual(launchFor);
  });

  it('has nothing to run when VS Code was not found', () => {
    expect(vsCodeLaunch('darwin', {}, '/w')).toBeUndefined();
    expect(vsCodeLaunch('linux', { app: '/Applications/VS Code.app' }, '/w')).toBeUndefined();
  });
});

describe('findVsCode', () => {
  const none = () => Promise.resolve(undefined);

  it('finds the app by its vscode:// links on macOS, without looking for `code`', async () => {
    const asked: string[] = [];
    const found = await findVsCode(
      'darwin',
      (url) => {
        asked.push(url);
        return Promise.resolve('/Applications/Visual Studio Code.app');
      },
      () => Promise.reject(new Error('not expected')),
    );
    expect(found).toEqual({ app: '/Applications/Visual Studio Code.app' });
    expect(asked).toEqual(['vscode://']);
  });

  it('falls back to `code`, and finds nothing when neither is there', async () => {
    const code = () => Promise.resolve('/usr/local/bin/code');
    expect(await findVsCode('darwin', none, code)).toEqual({ code: '/usr/local/bin/code' });
    expect(await findVsCode('linux', none, code)).toEqual({ code: '/usr/local/bin/code' });
    expect(await findVsCode('linux', none, none)).toEqual({});
  });
});

describe('launch', () => {
  it('runs the command and reports whether it worked', async () => {
    expect(await launch({ file: '/usr/bin/true', args: [] }, {})).toBe(true);
    expect(await launch({ file: '/usr/bin/false', args: [] }, {})).toBe(false);
  });
});
