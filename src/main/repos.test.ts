/** The checks main makes for the window, against real git (`test-git.ts`) and a real repo store. */
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it } from 'vitest';

import { RepoStore } from './repo-store';
import {
  addFromFolder,
  checkWorktreeName,
  createWorktreeFor,
  isCreateWorktreeRequest,
  sessionFolder,
  worktreeOptions,
} from './repos';
import { commit, sh, useTempRepo } from './test-git';
import { createWorktree } from './worktrees';

const paths = useTempRepo();
let dir = '';
let repo = '';
let store: RepoStore;
beforeEach(async () => {
  ({ dir, repo } = paths);
  store = new RepoStore(join(dir, 'data', 'repos.json'));
  await store.load();
});

describe('addFromFolder', () => {
  it('adds a repo, and says so when it was listed already', async () => {
    expect(await addFromFolder(store, repo)).toEqual({
      kind: 'picked',
      repo: { path: repo, name: 'app', worktrees: 'ask' },
    });
    await store.setWorktrees(repo, 'never');
    expect(await addFromFolder(store, repo)).toEqual({
      kind: 'picked',
      repo: { path: repo, name: 'app', worktrees: 'never' },
      note: 'app is already in the list.',
    });
  });

  it("adds a worktree's repo instead of the worktree, and names the worktree", async () => {
    await createWorktree(repo, 'fix', 'HEAD');
    expect(await addFromFolder(store, join(dir, 'app-fix'))).toEqual({
      kind: 'picked',
      repo: { path: repo, name: 'app', worktrees: 'ask' },
      note: 'Added app; app-fix is one of its worktrees.',
    });
    expect(await addFromFolder(store, join(dir, 'app-fix'))).toMatchObject({
      note: 'app-fix is a worktree of app, which is already in the list.',
    });
    expect((await store.list()).map((r) => r.path)).toEqual([repo]);
  });

  it('refuses a folder outside git', async () => {
    mkdirSync(join(dir, 'plain'));
    expect(await addFromFolder(store, join(dir, 'plain'))).toEqual({
      kind: 'refused',
      reason: "plain isn't a git repository.",
    });
  });
});

describe('worktreeOptions', () => {
  it("offers the repo's worktrees (not its own folder), the base and a free name", async () => {
    await store.add({ path: repo, name: 'app' });
    await createWorktree(repo, 'session-2', 'HEAD');
    await createWorktree(repo, 'gone', 'HEAD');
    rmSync(join(dir, 'app-gone'), { recursive: true });
    const options = await worktreeOptions(store, repo);
    expect([...(options?.worktrees ?? [])].sort((a, b) => a.name.localeCompare(b.name))).toEqual([
      { path: join(dir, 'app-gone'), name: 'app-gone', branch: 'gone', missing: true },
      { path: join(dir, 'app-session-2'), name: 'app-session-2', branch: 'session-2' },
    ]);
    expect(options?.base).toMatchObject({ label: 'main', commit: sh(repo, 'rev-parse', 'HEAD') });
    expect(options?.suggestedName).toBe('session-3');
  });

  it('offers nothing for a repo that is not listed, or whose folder is gone', async () => {
    expect(await worktreeOptions(store, repo)).toBeUndefined();
    await store.add({ path: repo, name: 'app' });
    rmSync(repo, { recursive: true });
    expect(await worktreeOptions(store, repo)).toBeUndefined();
  });
});

describe('createWorktreeFor', () => {
  it('creates a worktree for a listed repo at the base the dialog showed', async () => {
    await store.add({ path: repo, name: 'app' });
    const base = sh(repo, 'rev-parse', 'HEAD');
    commit(repo, 'two');
    const request = { repoPath: repo, name: 'fix', baseCommit: base };
    expect(isCreateWorktreeRequest(request)).toBe(true);
    expect(await createWorktreeFor(store, request)).toEqual({
      kind: 'created',
      worktree: { path: join(dir, 'app-fix'), name: 'app-fix', branch: 'fix' },
    });
    expect(sh(join(dir, 'app-fix'), 'rev-parse', 'HEAD')).toBe(base);
  });

  it('refuses a repo that is not listed, and a taken name', async () => {
    const base = sh(repo, 'rev-parse', 'HEAD');
    expect(await createWorktreeFor(store, { repoPath: repo, name: 'x', baseCommit: base })).toEqual(
      { kind: 'refused', reason: 'The repo is no longer in the list.' },
    );
    await store.add({ path: repo, name: 'app' });
    sh(repo, 'branch', 'x');
    expect(await checkWorktreeName(store, repo, 'x')).toBe('A branch named “x” already exists.');
    expect(await createWorktreeFor(store, { repoPath: repo, name: 'x', baseCommit: base })).toEqual(
      { kind: 'refused', reason: 'A branch named “x” already exists.' },
    );
  });

  it('accepts only a full commit id as the base', () => {
    const ok = { repoPath: '/r', name: 'n', baseCommit: 'a'.repeat(40) };
    expect(isCreateWorktreeRequest(ok)).toBe(true);
    for (const baseCommit of ['HEAD', 'main', 'abc1234', `--${'a'.repeat(38)}`, 'A'.repeat(40)]) {
      expect(isCreateWorktreeRequest({ ...ok, baseCommit }), baseCommit).toBe(false);
    }
    expect(isCreateWorktreeRequest({ ...ok, name: 3 })).toBe(false);
  });
});

describe('sessionFolder', () => {
  it("allows the repo's own folder and its worktrees, with their branches", async () => {
    await store.add({ path: repo, name: 'app' });
    await createWorktree(repo, 'fix', 'HEAD');
    expect(await sessionFolder(store, repo)).toEqual({ kind: 'ok', folder: repo, branch: 'main' });
    expect(await sessionFolder(store, repo, join(dir, 'app-fix'))).toEqual({
      kind: 'ok',
      folder: join(dir, 'app-fix'),
      branch: 'fix',
    });
    sh(join(dir, 'app-fix'), 'switch', '-q', '--detach');
    expect(await sessionFolder(store, repo, join(dir, 'app-fix'))).toMatchObject({
      branch: undefined,
    });
  });

  it('refuses a repo not listed, a folder that is not its worktree, and a worktree that is gone', async () => {
    expect(await sessionFolder(store, repo)).toMatchObject({ kind: 'refused' });
    await store.add({ path: repo, name: 'app' });
    mkdirSync(join(dir, 'elsewhere'));
    expect(await sessionFolder(store, repo, join(dir, 'elsewhere'))).toEqual({
      kind: 'refused',
      reason: "elsewhere isn't a worktree of app.",
    });
    expect(await sessionFolder(store, repo, join(repo, 'src'))).toMatchObject({ kind: 'refused' });
    await createWorktree(repo, 'gone', 'HEAD');
    rmSync(join(dir, 'app-gone'), { recursive: true });
    expect(await sessionFolder(store, repo, join(dir, 'app-gone'))).toEqual({
      kind: 'refused',
      reason: 'app-gone is gone.',
    });
  });
});
