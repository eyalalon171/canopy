/**
 * Against real git in temporary folders (CLAUDE.md: test against the real tool). The user's own git config is kept
 * out, so their hooks or default branch can't change the result.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { currentBranch } from './git';
import {
  checkName,
  createWorktree,
  defaultBase,
  listWorktrees,
  parseWorktreeList,
  resolveRepo,
  suggestName,
  worktreeFolder,
} from './worktrees';

const saved = { ...process.env };
beforeAll(() => {
  const empty = join(mkdtempSync(join(tmpdir(), 'canopy-gitconfig-')), 'config');
  writeFileSync(empty, '');
  process.env['GIT_CONFIG_GLOBAL'] = empty;
  process.env['GIT_CONFIG_NOSYSTEM'] = '1';
  process.env['GIT_AUTHOR_NAME'] = 'Test';
  process.env['GIT_AUTHOR_EMAIL'] = 'test@example.com';
  process.env['GIT_COMMITTER_NAME'] = 'Test';
  process.env['GIT_COMMITTER_EMAIL'] = 'test@example.com';
});
afterAll(() => {
  process.env = saved;
});

function sh(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
}

function commit(cwd: string, file: string): string {
  writeFileSync(join(cwd, file), file);
  sh(cwd, 'add', file);
  sh(cwd, 'commit', '-q', '-m', file);
  return sh(cwd, 'rev-parse', 'HEAD');
}

let dir = '';
let repo = '';

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'canopy-wt-')));
  repo = join(dir, 'app');
  mkdirSync(repo);
  sh(repo, 'init', '-q', '-b', 'main');
  commit(repo, 'one');
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** A clone of `repo` through a bare "origin", so `origin/HEAD` is set as `git clone` sets it. */
function cloneViaOrigin(): string {
  sh(dir, 'clone', '-q', '--bare', repo, join(dir, 'origin.git'));
  sh(dir, 'clone', '-q', join(dir, 'origin.git'), join(dir, 'work'));
  return join(dir, 'work');
}

describe('defaultBase', () => {
  it('uses origin/HEAD, not the local branch, and fetches nothing', async () => {
    const work = cloneViaOrigin();
    const originMain = sh(work, 'rev-parse', 'origin/main');
    commit(work, 'local-only');
    // A commit on origin after the clone: without a fetch it must not be used.
    commit(repo, 'two');
    sh(repo, 'push', '-q', join(dir, 'origin.git'), 'main');
    const base = await defaultBase(work);
    expect(base?.label).toBe('origin/main');
    expect(base?.commit).toBe(originMain);
    expect(base?.short).toBe(originMain.slice(0, base?.short.length));
    expect(base?.time).toBeGreaterThan(0);
  });

  it('falls back to a local main or master when there is no remote', async () => {
    sh(repo, 'switch', '-q', '-c', 'feature');
    commit(repo, 'feature');
    expect((await defaultBase(repo))?.label).toBe('main');
    sh(repo, 'branch', '-q', '-m', 'main', 'master');
    expect((await defaultBase(repo))?.label).toBe('master');
  });

  it("falls back to the folder's branch, or HEAD when detached", async () => {
    sh(repo, 'branch', '-q', '-m', 'main', 'trunk');
    expect((await defaultBase(repo))?.label).toBe('trunk');
    sh(repo, 'switch', '-q', '--detach');
    const base = await defaultBase(repo);
    expect(base?.label).toBe('HEAD');
    expect(base?.commit).toBe(sh(repo, 'rev-parse', 'HEAD'));
  });

  it('gives nothing for a repo with no commits', async () => {
    const empty = join(dir, 'empty');
    mkdirSync(empty);
    sh(empty, 'init', '-q', '-b', 'main');
    expect(await defaultBase(empty)).toBeUndefined();
  });
});

describe('createWorktree', () => {
  it('creates <repo>-<name> beside the repo on a new branch at the base, with no upstream', async () => {
    const work = cloneViaOrigin();
    const base = await defaultBase(work);
    const result = await createWorktree(work, 'fix-login', base?.commit ?? '');
    const folder = join(dir, 'work-fix-login');
    expect(result).toEqual({ kind: 'created', path: folder, branch: 'fix-login' });
    expect(await currentBranch(folder)).toBe('fix-login');
    expect(sh(folder, 'rev-parse', 'HEAD')).toBe(base?.commit);
    expect(() => sh(folder, 'rev-parse', '--abbrev-ref', 'fix-login@{upstream}')).toThrow();
  });

  it('puts a name with slashes in one folder', async () => {
    expect(worktreeFolder(repo, 'feat/login')).toBe(join(dir, 'app-feat-login'));
    const result = await createWorktree(repo, 'feat/login', 'HEAD');
    expect(result).toMatchObject({ kind: 'created', branch: 'feat/login' });
    expect(existsSync(join(dir, 'app-feat-login'))).toBe(true);
  });

  it('refuses an existing folder, leaving it untouched', async () => {
    mkdirSync(join(dir, 'app-taken'));
    writeFileSync(join(dir, 'app-taken', 'mine.txt'), 'keep');
    const result = await createWorktree(repo, 'taken', 'HEAD');
    expect(result).toEqual({
      kind: 'refused',
      reason: 'A folder named “app-taken” already exists beside the repo.',
    });
    expect(sh(repo, 'branch', '--list', 'taken')).toBe('');
  });

  it('refuses an existing branch, leaving it where it was', async () => {
    const before = sh(repo, 'rev-parse', 'HEAD');
    sh(repo, 'branch', 'taken');
    commit(repo, 'two');
    const result = await createWorktree(repo, 'taken', 'HEAD');
    expect(result).toEqual({ kind: 'refused', reason: 'A branch named “taken” already exists.' });
    expect(sh(repo, 'rev-parse', 'taken')).toBe(before);
    expect(existsSync(join(dir, 'app-taken'))).toBe(false);
  });

  it('refuses names git would not take as a branch, or would read otherwise', async () => {
    for (const name of ['', ' ', 'two words', 'a..b', '-f', '@{-1}', 'end.lock', 'x~1']) {
      expect(await checkName(repo, name), name).toBeDefined();
    }
    expect(await checkName(repo, 'fine-name')).toBeUndefined();
  });

  it('suggests the first free session-<n>, from 2', async () => {
    expect(await suggestName(repo)).toBe('session-2');
    await createWorktree(repo, 'session-2', 'HEAD');
    sh(repo, 'branch', 'session-3');
    mkdirSync(join(dir, 'app-session-4'));
    expect(await suggestName(repo)).toBe('session-5');
  });
});

describe('listWorktrees', () => {
  it("lists the repo's folder first, then each worktree with its branch, detached or missing", async () => {
    await createWorktree(repo, 'one-wt', 'HEAD');
    await createWorktree(repo, 'two-wt', 'HEAD');
    sh(join(dir, 'app-two-wt'), 'switch', '-q', '--detach');
    await createWorktree(repo, 'gone', 'HEAD');
    rmSync(join(dir, 'app-gone'), { recursive: true });

    const list = await listWorktrees(repo);
    expect(list[0]).toMatchObject({ path: repo, branch: 'main', main: true, missing: false });
    // git orders the linked ones itself; only the first place is promised.
    const linked = list.slice(1).sort((a, b) => a.path.localeCompare(b.path));
    expect(linked.map((w) => [w.path, w.branch, w.main, w.missing])).toEqual([
      [join(dir, 'app-gone'), 'gone', false, true],
      [join(dir, 'app-one-wt'), 'one-wt', false, false],
      [join(dir, 'app-two-wt'), undefined, false, false],
    ]);
    expect(linked[2]?.head).toBe(sh(repo, 'rev-parse', 'HEAD'));
  });

  it('parses a bare entry and paths with spaces', () => {
    const output = [
      'worktree /r/a b.git',
      'bare',
      '',
      'worktree /r/x y',
      'HEAD abc',
      'detached',
      '',
    ]
      .join('\0')
      .concat('\0');
    expect(parseWorktreeList(output)).toEqual([
      { path: '/r/a b.git', branch: undefined, head: undefined, bare: true },
      { path: '/r/x y', branch: undefined, head: 'abc', bare: false },
    ]);
  });
});

describe('resolveRepo', () => {
  it("gives a repo's own folder, from any folder inside it", async () => {
    mkdirSync(join(repo, 'src'));
    expect(await resolveRepo(join(repo, 'src'))).toEqual({ repo: { path: repo, name: 'app' } });
  });

  it("gives a linked worktree's repo, and names the worktree", async () => {
    await createWorktree(repo, 'fix', 'HEAD');
    expect(await resolveRepo(join(dir, 'app-fix'))).toEqual({
      repo: { path: repo, name: 'app' },
      worktree: join(dir, 'app-fix'),
    });
  });

  it("keeps a worktree of a bare repo as its own repo: there's no repo folder to add", async () => {
    sh(dir, 'clone', '-q', '--bare', repo, join(dir, 'bare.git'));
    sh(join(dir, 'bare.git'), 'worktree', 'add', '-q', join(dir, 'from-bare'), 'main');
    expect(await resolveRepo(join(dir, 'from-bare'))).toEqual({
      repo: { path: join(dir, 'from-bare'), name: 'from-bare' },
    });
  });

  it("gives nothing for a worktree whose repo folder was moved: git can't read it either", async () => {
    // The worktree's `.git` file points into the repo's `.git`, so git refuses it until `git worktree repair`.
    await createWorktree(repo, 'orphan', 'HEAD');
    execFileSync('mv', [repo, join(dir, 'moved')]);
    expect(await resolveRepo(join(dir, 'app-orphan'))).toBeUndefined();
  });

  it('gives nothing outside a git working tree', async () => {
    mkdirSync(join(dir, 'plain'));
    expect(await resolveRepo(join(dir, 'plain'))).toBeUndefined();
  });
});
