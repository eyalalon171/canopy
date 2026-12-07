import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { browserUrl, LINK_TEXT_CAP, resolveTerminalPath } from './terminal-links';

/** A temporary layout: a session's folder `app`, a file beside it, and a home folder. */
let dir = '';
let folder = '';
let home = '';

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'canopy-links-')));
  folder = join(dir, 'app');
  home = join(dir, 'home');
  mkdirSync(join(folder, 'src'), { recursive: true });
  mkdirSync(join(folder, '.git'));
  mkdirSync(join(home, '.claude', 'plans'), { recursive: true });
  writeFileSync(join(folder, 'src', 'a.ts'), 'a');
  writeFileSync(join(folder, 'notes with space.md'), 'n');
  writeFileSync(join(folder, '.git', 'config'), '');
  writeFileSync(join(dir, 'outside.md'), 'o');
  writeFileSync(join(home, '.claude', 'plans', 'plan.md'), 'p');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('resolveTerminalPath', () => {
  it('returns a path inside the folder relative to it, read against the folder when relative', async () => {
    expect(await resolveTerminalPath(folder, 'src/a.ts', home)).toEqual({
      kind: 'inside',
      path: 'src/a.ts',
      folder: false,
    });
    expect(await resolveTerminalPath(folder, join(folder, 'src', 'a.ts'), home)).toEqual({
      kind: 'inside',
      path: 'src/a.ts',
      folder: false,
    });
    expect(await resolveTerminalPath(folder, 'notes with space.md', home)).toEqual({
      kind: 'inside',
      path: 'notes with space.md',
      folder: false,
    });
  });

  it('marks folders inside, the session’s own included', async () => {
    expect(await resolveTerminalPath(folder, 'src', home)).toEqual({
      kind: 'inside',
      path: 'src',
      folder: true,
    });
    expect(await resolveTerminalPath(folder, folder, home)).toEqual({
      kind: 'inside',
      path: '',
      folder: true,
    });
  });

  it('never offers anything under .git', async () => {
    expect(await resolveTerminalPath(folder, '.git/config', home)).toEqual({ kind: 'none' });
    expect(await resolveTerminalPath(folder, '.git', home)).toEqual({ kind: 'none' });
  });

  it('takes a file that leaves the folder, through .. or a link, as outside', async () => {
    const outside = { kind: 'outside', file: join(dir, 'outside.md') };
    expect(await resolveTerminalPath(folder, '../outside.md', home)).toEqual(outside);
    expect(await resolveTerminalPath(folder, 'src/../../outside.md', home)).toEqual(outside);
    symlinkSync(join(dir, 'outside.md'), join(folder, 'leaves.md'));
    expect(await resolveTerminalPath(folder, 'leaves.md', home)).toEqual(outside);
    expect(await resolveTerminalPath(folder, join(dir, 'outside.md'), home)).toEqual(outside);
  });

  it('follows a link that stays inside to its target', async () => {
    symlinkSync(join(folder, 'src', 'a.ts'), join(folder, 'stays.ts'));
    expect(await resolveTerminalPath(folder, 'stays.ts', home)).toEqual({
      kind: 'inside',
      path: 'src/a.ts',
      folder: false,
    });
  });

  it('expands ~ to the home folder', async () => {
    expect(await resolveTerminalPath(folder, '~/.claude/plans/plan.md', home)).toEqual({
      kind: 'outside',
      file: join(home, '.claude', 'plans', 'plan.md'),
    });
    // ~user isn't expanded: it's read as a relative name, which doesn't exist.
    expect(await resolveTerminalPath(folder, '~other/plan.md', home)).toEqual({ kind: 'none' });
  });

  it('offers only regular files outside: no folder, no device', async () => {
    expect(await resolveTerminalPath(folder, dir, home)).toEqual({ kind: 'none' });
    expect(await resolveTerminalPath(folder, '~', home)).toEqual({ kind: 'none' });
    expect(await resolveTerminalPath(folder, '/dev/null', home)).toEqual({ kind: 'none' });
  });

  it('refuses what doesn’t exist, control characters, overlong text and a relative path with no folder', async () => {
    expect(await resolveTerminalPath(folder, 'src/missing.ts', home)).toEqual({ kind: 'none' });
    expect(await resolveTerminalPath(folder, '', home)).toEqual({ kind: 'none' });
    expect(await resolveTerminalPath(folder, 'src/a.ts\u0000', home)).toEqual({ kind: 'none' });
    expect(await resolveTerminalPath(folder, 'src/a.ts\n', home)).toEqual({ kind: 'none' });
    expect(await resolveTerminalPath(folder, 'a'.repeat(LINK_TEXT_CAP + 1), home)).toEqual({
      kind: 'none',
    });
    expect(await resolveTerminalPath(undefined, 'src/a.ts', home)).toEqual({ kind: 'none' });
  });

  it('still opens an absolute file in the editor when the session isn’t known', async () => {
    expect(await resolveTerminalPath(undefined, join(folder, 'src', 'a.ts'), home)).toEqual({
      kind: 'outside',
      file: join(folder, 'src', 'a.ts'),
    });
  });
});

describe('browserUrl', () => {
  it('allows http and https', () => {
    expect(browserUrl('https://example.com/docs?q=1')).toBe('https://example.com/docs?q=1');
    expect(browserUrl('http://localhost:5173/')).toBe('http://localhost:5173/');
    expect(browserUrl('HTTPS://Example.com')).toBe('https://example.com/');
  });

  it('refuses every other scheme, garbage and overlong text', () => {
    for (const bad of [
      'file:///etc/hosts',
      'javascript:alert(1)',
      'vscode://file/x',
      'data:text/html,hi',
      'mailto:a@example.com',
      'example.com',
      'https://',
      '',
      `https://example.com/${'a'.repeat(LINK_TEXT_CAP)}`,
      42,
      undefined,
    ]) {
      expect(browserUrl(bad)).toBeUndefined();
    }
  });
});
