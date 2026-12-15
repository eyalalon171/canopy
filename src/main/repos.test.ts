/** The checks main makes for the window, against real git (`test-git.ts`) and a real repo store. */
import { mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it } from 'vitest';

import { RepoStore } from './repo-store';
import {
  addFromFolder,
  addWorktreeRow,
  checkWorktreeName,
  createWorktreeFor,
  forgetWorktree,
  inFolder,
  isCreateWorktreeRequest,
  markWorktree,
  repoWorktrees,
  sessionFolder,
  setCollapsed,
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
      repo: {
        path: repo,
        name: 'app',
        worktrees: 'ask',
        found: 'show',
        collapsed: false,
        collapsedGroups: [],
        plan: { kind: 'none' },
      },
    });
    await store.setWorktrees(repo, 'never');
    expect(await addFromFolder(store, repo)).toEqual({
      kind: 'picked',
      repo: {
        path: repo,
        name: 'app',
        worktrees: 'never',
        found: 'show',
        collapsed: false,
        collapsedGroups: [],
        plan: { kind: 'none' },
      },
      note: 'app is already in the list.',
    });
  });

  it("adds a worktree's repo instead of the worktree, and names the worktree", async () => {
    await createWorktree(repo, 'fix', 'HEAD');
    expect(await addFromFolder(store, join(dir, 'app-fix'))).toEqual({
      kind: 'picked',
      repo: {
        path: repo,
        name: 'app',
        worktrees: 'ask',
        found: 'show',
        collapsed: false,
        collapsedGroups: [],
        plan: { kind: 'none' },
      },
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
    // Canopy made it for a session, so it's in the sidebar at once (sprint 2.4, P8).
    expect(store.marks(repo)?.added).toEqual([join(dir, 'app-fix')]);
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

describe('repoWorktrees and markWorktree (sprint 2.4, P8)', () => {
  it('marks each worktree found in git new until it is added or dismissed', async () => {
    await store.add({ path: repo, name: 'app' });
    sh(repo, 'worktree', 'add', '-q', '-b', 'fix', join(dir, 'app-fix'));
    sh(repo, 'worktree', 'add', '-q', '--detach', join(dir, 'app-try'));
    const fix = join(dir, 'app-fix');
    const tryIt = join(dir, 'app-try');
    expect(await repoWorktrees(store, repo)).toEqual([
      { path: fix, name: 'app-fix', branch: 'fix', mark: 'new' },
      { path: tryIt, name: 'app-try', branch: undefined, mark: 'new' },
    ]);
    expect(await markWorktree(store, repo, fix, 'added')).toBe(true);
    expect(await markWorktree(store, repo, tryIt, 'dismissed')).toBe(true);
    expect((await repoWorktrees(store, repo))?.map((w) => w.mark)).toEqual(['added', 'dismissed']);
  });

  it('keeps an added worktree removed by hand, as gone, until it is dismissed', async () => {
    await store.add({ path: repo, name: 'app' });
    const fix = join(dir, 'app-fix');
    sh(repo, 'worktree', 'add', '-q', '-b', 'fix', fix);
    await markWorktree(store, repo, fix, 'added');
    rmSync(fix, { recursive: true });
    expect(await repoWorktrees(store, repo)).toEqual([
      { path: fix, name: 'app-fix', branch: 'fix', missing: true, mark: 'added' },
    ]);
    // Once git forgets it too, it's still listed, gone, so its sessions keep a row.
    sh(repo, 'worktree', 'prune');
    expect(await repoWorktrees(store, repo)).toEqual([
      { path: fix, name: 'app-fix', branch: undefined, missing: true, mark: 'added' },
    ]);
    expect(await markWorktree(store, repo, fix, 'added')).toBe(false);
    expect(await markWorktree(store, repo, fix, 'dismissed')).toBe(true);
    expect(await repoWorktrees(store, repo)).toEqual([]);
    // Hidden, it leaves no mark behind for a worktree later made at its path (T1-15).
    expect(store.marks(repo)).toEqual({ added: [], dismissed: [] });
  });

  it('forgets a dismissed worktree once git does, so one made again at its path is new (T1-15, #43)', async () => {
    await store.add({ path: repo, name: 'app' });
    const fix = join(dir, 'app-fix');
    sh(repo, 'worktree', 'add', '-q', '-b', 'fix', fix);
    expect(await markWorktree(store, repo, fix, 'dismissed')).toBe(true);
    // Its folder deleted by hand, git still lists it: it stays dismissed.
    rmSync(fix, { recursive: true });
    expect((await repoWorktrees(store, repo))?.map((w) => w.mark)).toEqual(['dismissed']);
    sh(repo, 'worktree', 'prune');
    expect(await repoWorktrees(store, repo)).toEqual([]);
    expect(store.marks(repo)).toEqual({ added: [], dismissed: [] });
    sh(repo, 'worktree', 'add', '-q', '-b', 'fix-2', fix);
    expect(await repoWorktrees(store, repo)).toEqual([
      { path: fix, name: 'app-fix', branch: 'fix-2', mark: 'new' },
    ]);
  });

  it('adds a worktree made again at a dismissed one’s path at once, for a repo set to (T1-15, #43)', async () => {
    await store.add({ path: repo, name: 'app' });
    await store.setFound(repo, 'add');
    const fix = join(dir, 'app-fix');
    sh(repo, 'worktree', 'add', '-q', '-b', 'fix', fix);
    expect(await markWorktree(store, repo, fix, 'dismissed')).toBe(true);
    sh(repo, 'worktree', 'remove', fix);
    expect(await repoWorktrees(store, repo)).toEqual([]);
    sh(repo, 'worktree', 'add', '-q', '-b', 'fix-2', fix);
    expect((await repoWorktrees(store, repo))?.map((w) => w.mark)).toEqual(['added']);
    expect(store.marks(repo)).toEqual({ added: [fix], dismissed: [] });
  });

  it('adds new ones at once for a repo set to, but not dismissed or gone ones', async () => {
    await store.add({ path: repo, name: 'app' });
    const [one, two, gone] = ['one', 'two', 'gone'].map((n) => join(dir, `app-${n}`));
    for (const [n, folder] of [
      ['one', one],
      ['two', two],
      ['gone', gone],
    ] as const) {
      sh(repo, 'worktree', 'add', '-q', '-b', n, folder ?? '');
    }
    await markWorktree(store, repo, two ?? '', 'dismissed');
    rmSync(gone ?? '', { recursive: true });
    await store.setFound(repo, 'add');
    expect((await repoWorktrees(store, repo))?.map((w) => [w.name, w.mark])).toEqual([
      ['app-gone', 'new'],
      ['app-one', 'added'],
      ['app-two', 'dismissed'],
    ]);
    expect(store.marks(repo)?.added).toEqual([one]);
  });

  it("refuses a folder that isn't one of the repo's worktrees, and a repo not listed", async () => {
    sh(repo, 'worktree', 'add', '-q', '-b', 'fix', join(dir, 'app-fix'));
    expect(await repoWorktrees(store, repo)).toBeUndefined();
    expect(await markWorktree(store, repo, join(dir, 'app-fix'), 'added')).toBe(false);
    await store.add({ path: repo, name: 'app' });
    mkdirSync(join(dir, 'elsewhere'));
    for (const folder of [join(dir, 'elsewhere'), repo, join(repo, 'src')]) {
      expect(await markWorktree(store, repo, folder, 'added'), folder).toBe(false);
      expect(await markWorktree(store, repo, folder, 'dismissed'), folder).toBe(false);
    }
    expect(store.marks(repo)).toEqual({ added: [], dismissed: [] });
  });
});

describe('setCollapsed (sprint 2.4, P13)', () => {
  it("collapses a repo, its own folder's sessions, or a worktree's, but no other folder", async () => {
    expect(await setCollapsed(store, repo, true)).toBe(false);
    await store.add({ path: repo, name: 'app' });
    const fix = join(dir, 'app-fix');
    sh(repo, 'worktree', 'add', '-q', '-b', 'fix', fix);
    expect(await setCollapsed(store, repo, true)).toBe(true);
    expect(await setCollapsed(store, repo, true, repo)).toBe(true);
    expect(await setCollapsed(store, repo, true, fix)).toBe(true);
    mkdirSync(join(dir, 'elsewhere'));
    expect(await setCollapsed(store, repo, true, join(dir, 'elsewhere'))).toBe(false);
    expect(await store.get(repo)).toMatchObject({ collapsed: true, collapsedGroups: [repo, fix] });
    // Expanding always works, so a folder since gone can't stay collapsed for ever.
    rmSync(fix, { recursive: true });
    sh(repo, 'worktree', 'prune');
    expect(await setCollapsed(store, repo, false, fix)).toBe(true);
    expect((await store.get(repo))?.collapsedGroups).toEqual([repo]);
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

describe('a repo listed through a linked folder (T5-85)', () => {
  // As macOS's `/var/folders/…`, a link to `/private/var/…`: git spells the repo's worktrees by their real paths.
  let linked = '';
  beforeEach(async () => {
    symlinkSync(dir, join(dir, 'via'));
    linked = join(dir, 'via', 'app');
    await store.add({ path: linked, name: 'app' });
  });

  it('starts a session in a worktree made for it, and shows it once, added, as made', async () => {
    const baseCommit = sh(repo, 'rev-parse', 'HEAD');
    const made = await createWorktreeFor(store, { repoPath: linked, name: 'fix', baseCommit });
    const folder = join(dir, 'via', 'app-fix');
    expect(made).toMatchObject({ kind: 'created', worktree: { path: folder } });
    expect(await sessionFolder(store, linked, folder)).toEqual({
      kind: 'ok',
      folder,
      branch: 'fix',
    });
    // git's own spelling of it, and of the repo's own folder, as an existing worktree's start sends them.
    expect(await sessionFolder(store, linked, join(dir, 'app-fix'))).toMatchObject({ kind: 'ok' });
    expect(await sessionFolder(store, linked, repo)).toEqual({
      kind: 'ok',
      folder: linked,
      branch: 'main',
    });
    expect(await repoWorktrees(store, linked)).toEqual([
      { path: folder, name: 'app-fix', branch: 'fix', mark: 'added' },
    ]);
    expect(await setCollapsed(store, linked, true, folder)).toBe(true);
  });

  it('marks a worktree by either spelling once, and forgets a dismissed one git no longer lists', async () => {
    await createWorktree(repo, 'fix', 'HEAD');
    const folder = join(dir, 'via', 'app-fix');
    expect(await markWorktree(store, linked, folder, 'dismissed')).toBe(true);
    expect(await markWorktree(store, linked, join(dir, 'app-fix'), 'added')).toBe(true);
    expect(store.marks(linked)).toEqual({ added: [folder], dismissed: [] });
    expect(await markWorktree(store, linked, folder, 'dismissed')).toBe(true);
    expect(await repoWorktrees(store, linked)).toEqual([
      { path: folder, name: 'app-fix', branch: 'fix', mark: 'dismissed' },
    ]);
    sh(repo, 'worktree', 'remove', join(dir, 'app-fix'));
    expect(await repoWorktrees(store, linked)).toEqual([]);
    expect(store.marks(linked)).toEqual({ added: [], dismissed: [] });
  });

  it('finds the sessions in a worktree, and forgets its mark, by git’s spelling of it (remove_worktree)', async () => {
    const baseCommit = sh(repo, 'rev-parse', 'HEAD');
    await createWorktreeFor(store, { repoPath: linked, name: 'fix', baseCommit });
    const folder = join(dir, 'via', 'app-fix');
    const sessions = [
      { id: 's1', folder },
      { id: 's2', folder: linked },
      { id: 's3', folder: join(dir, 'app-fix') },
    ];
    // `remove_worktree` and `start_session` name the folder as `git worktree list` does.
    const gits = join(dir, 'app-fix');
    expect((await inFolder(sessions, gits)).map((s) => s.id)).toEqual(['s1', 's3']);
    expect((await inFolder(sessions, folder)).map((s) => s.id)).toEqual(['s1', 's3']);
    sh(repo, 'worktree', 'remove', gits);
    expect(await forgetWorktree(store, linked, gits)).toBe(true);
    expect(store.marks(linked)).toEqual({ added: [], dismissed: [] });
    expect(await repoWorktrees(store, linked)).toEqual([]);
  });

  it('adds a worktree a session starts in by the spelling its row has, so it shows once (T5-92)', async () => {
    // start_session makes a worktree by the listed spelling, and names an existing one by git's.
    await createWorktree(repo, 'fix', 'HEAD');
    const folder = join(dir, 'via', 'app-fix');
    const gits = join(dir, 'app-fix');
    expect(await addWorktreeRow(store, linked, folder)).toBe(folder);
    expect(await addWorktreeRow(store, linked, gits)).toBe(folder);
    expect(store.marks(linked)).toEqual({ added: [folder], dismissed: [] });
    expect(await repoWorktrees(store, linked)).toEqual([
      { path: folder, name: 'app-fix', branch: 'fix', mark: 'added' },
    ]);
    // A dismissed one is added again, in its mark's spelling.
    expect(await markWorktree(store, linked, folder, 'dismissed')).toBe(true);
    expect(await addWorktreeRow(store, linked, gits)).toBe(folder);
    expect(store.marks(linked)).toEqual({ added: [folder], dismissed: [] });
  });

  it('offers each worktree to New session in the spelling its row has (T5-94)', async () => {
    await createWorktree(repo, 'fix', 'HEAD');
    await createWorktree(repo, 'other', 'HEAD');
    const folder = join(dir, 'via', 'app-fix');
    expect(await addWorktreeRow(store, linked, folder)).toBe(folder);
    const options = await worktreeOptions(store, linked);
    // A marked one by its mark's spelling; an unmarked one, which has no row yet, by git's.
    expect(options?.worktrees).toEqual([
      { path: folder, name: 'app-fix', branch: 'fix' },
      { path: join(dir, 'app-other'), name: 'app-other', branch: 'other' },
    ]);
  });

  it('still refuses a folder that is no worktree of the repo', async () => {
    mkdirSync(join(dir, 'elsewhere'));
    expect(await sessionFolder(store, linked, join(dir, 'via', 'elsewhere'))).toMatchObject({
      kind: 'refused',
    });
  });
});
