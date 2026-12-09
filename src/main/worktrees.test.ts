/** Against real git in temporary folders, with the user's own git config kept out (`test-git.ts`). */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it } from 'vitest';

import { currentBranch } from './git';
import { commit, sh, useTempRepo } from './test-git';
import {
  baseFor,
  checkName,
  checkoutWorktree,
  createWorktree,
  defaultBase,
  folderBase,
  listWorktrees,
  localBranches,
  parseWorktreeList,
  resolveRepo,
  suggestName,
  worktreeFolder,
} from './worktrees';

const paths = useTempRepo();
let dir = '';
let repo = '';
beforeEach(() => {
  ({ dir, repo } = paths);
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

describe('folderBase and baseFor (sprint 2.4, P4)', () => {
  it("takes the branch checked out in the repo's folder, whatever origin/HEAD says", async () => {
    const work = cloneViaOrigin();
    sh(work, 'switch', '-q', '-c', 'develop');
    commit(work, 'on develop');
    const folder = await folderBase(work);
    expect(folder?.label).toBe('develop');
    expect(folder?.commit).toBe(sh(work, 'rev-parse', 'HEAD'));
    expect((await baseFor(work, 'folder-branch'))?.label).toBe('develop');
    expect((await baseFor(work, 'default-branch'))?.label).toBe('origin/main');
  });

  it('says HEAD when detached, and gives nothing for a repo with no commits', async () => {
    sh(repo, 'switch', '-q', '--detach');
    expect((await folderBase(repo))?.label).toBe('HEAD');
    const empty = join(dir, 'empty');
    mkdirSync(empty);
    sh(empty, 'init', '-q', '-b', 'main');
    expect(await folderBase(empty)).toBeUndefined();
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

describe('checkoutWorktree (sprint 5.2, P2)', () => {
  it('checks out an existing branch with no worktree in <repo>-<branch>, where it was, not cut again', async () => {
    sh(repo, 'branch', 'sprint-5.2-start-from-plan');
    commit(repo, 'two');
    const at = sh(repo, 'rev-parse', 'sprint-5.2-start-from-plan');
    expect(await localBranches(repo)).toEqual(['main', 'sprint-5.2-start-from-plan']);
    const result = await checkoutWorktree(repo, 'sprint-5.2-start-from-plan');
    const folder = join(dir, 'app-sprint-5.2-start-from-plan');
    expect(result).toEqual({ kind: 'created', path: folder, branch: 'sprint-5.2-start-from-plan' });
    expect(await currentBranch(folder)).toBe('sprint-5.2-start-from-plan');
    expect(sh(folder, 'rev-parse', 'HEAD')).toBe(at);
  });

  it('refuses a branch that is checked out already, one that is missing, and a taken folder', async () => {
    expect(await checkoutWorktree(repo, 'main')).toEqual({
      kind: 'refused',
      reason: '“main” is already checked out.',
    });
    expect(await checkoutWorktree(repo, 'nope')).toEqual({
      kind: 'refused',
      reason: 'There’s no branch named “nope”.',
    });
    expect(await checkoutWorktree(repo, '-x')).toMatchObject({ kind: 'refused' });
    sh(repo, 'branch', 'taken');
    mkdirSync(join(dir, 'app-taken'));
    expect(await checkoutWorktree(repo, 'taken')).toEqual({
      kind: 'refused',
      reason: 'A folder named “app-taken” already exists beside the repo.',
    });
  });

  it('refuses a branch still held by a worktree whose folder was deleted, naming it and the prune (sprint 5.5)', async () => {
    sh(repo, 'worktree', 'add', '-q', '-b', 'held', join(dir, 'app-held'));
    rmSync(join(dir, 'app-held'), { recursive: true });
    expect(await checkoutWorktree(repo, 'held')).toEqual({
      kind: 'refused',
      reason:
        'held is still checked out in app-held, a folder that’s gone: git worktree prune clears it.',
    });
    sh(repo, 'worktree', 'prune');
    expect(await checkoutWorktree(repo, 'held')).toMatchObject({ kind: 'created', branch: 'held' });
  });

  it('cuts a new branch for an item whose branch does not exist yet, at the base', async () => {
    const base = await defaultBase(repo);
    const result = await createWorktree(repo, 'task-t1-10-permission-light', base?.commit ?? '');
    expect(result).toMatchObject({ kind: 'created', branch: 'task-t1-10-permission-light' });
  });
});

describe('a folder named apart from the branch (sprint 5.5, P5)', () => {
  it('cuts the branch into the folder given, as a plan item’s id names it', async () => {
    const folder = worktreeFolder(repo, 't1-11');
    const result = await createWorktree(repo, 'task-t1-11-make-pnpm-e1-watch', 'HEAD', folder);
    expect(result).toEqual({
      kind: 'created',
      path: join(dir, 'app-t1-11'),
      branch: 'task-t1-11-make-pnpm-e1-watch',
    });
    expect(await currentBranch(folder)).toBe('task-t1-11-make-pnpm-e1-watch');
    expect(existsSync(join(dir, 'app-task-t1-11-make-pnpm-e1-watch'))).toBe(false);
  });

  it('checks an existing branch out into the folder given', async () => {
    sh(repo, 'branch', 'sprint-5.5-task-start');
    const folder = worktreeFolder(repo, '5.5');
    expect(await checkoutWorktree(repo, 'sprint-5.5-task-start', folder)).toEqual({
      kind: 'created',
      path: join(dir, 'app-5.5'),
      branch: 'sprint-5.5-task-start',
    });
  });

  it('refuses an existing folder by its name, making no branch and touching nothing', async () => {
    mkdirSync(join(dir, 'app-t1-12'));
    writeFileSync(join(dir, 'app-t1-12', 'mine.txt'), 'keep');
    const folder = worktreeFolder(repo, 't1-12');
    expect(await createWorktree(repo, 'task-t1-12-x', 'HEAD', folder)).toEqual({
      kind: 'refused',
      reason: 'A folder named “app-t1-12” already exists beside the repo.',
    });
    expect(sh(repo, 'branch', '--list', 'task-t1-12-x')).toBe('');
    sh(repo, 'branch', 'task-t1-12-y');
    expect(await checkoutWorktree(repo, 'task-t1-12-y', folder)).toEqual({
      kind: 'refused',
      reason: 'A folder named “app-t1-12” already exists beside the repo.',
    });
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
