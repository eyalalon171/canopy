/** Main's reopen checks, against real git (`test-git.ts`) and real stores. */
import { rmSync } from 'node:fs';
import { basename, join } from 'node:path';

import { beforeEach, describe, expect, it } from 'vitest';

import { checkReopen, savedForWindow, type ReopenDeps } from './reopen';
import { RepoStore } from './repo-store';
import { SessionStore } from './session-store';
import { commit, useTempRepo } from './test-git';
import { createWorktree } from './worktrees';

const ID = '44444444-4444-4444-8444-444444444444';
const paths = useTempRepo();
let repo = '';
let deps: ReopenDeps;
let running: Set<string>;
let elsewhere: Set<string>;

async function save(folder: string, agent = 'claude'): Promise<void> {
  await deps.saved.started({ id: ID, agent, repoPath: repo, folder, branch: 'main', startedAt: 1 });
  await deps.saved.prompted(ID, 'fix the cart', 2);
  await deps.saved.exited(ID, 3);
}

beforeEach(async () => {
  const { dir } = paths;
  repo = paths.repo;
  commit(repo, 'a.txt');
  const repos = new RepoStore(join(dir, 'data', 'repos.json'));
  await repos.load();
  await repos.add({ path: repo, name: 'app' });
  const saved = new SessionStore(join(dir, 'data', 'sessions.json'));
  await saved.load();
  running = new Set();
  elsewhere = new Set();
  deps = {
    repos,
    saved,
    agent: 'claude',
    running: (id) => running.has(id),
    openElsewhere: (id) => Promise.resolve(elsewhere.has(id)),
  };
});

describe('checkReopen', () => {
  it('reopens a saved session in its own folder, on the branch there now', async () => {
    await save(repo);
    expect(await checkReopen(deps, ID)).toMatchObject({
      kind: 'ok',
      folder: repo,
      branch: 'main',
      session: { label: 'fix the cart' },
    });
  });

  it('reopens one saved in a worktree there', async () => {
    const made = await createWorktree(repo, 'feat', commit(repo, 'b.txt'));
    if (made.kind !== 'created') throw new Error(made.reason);
    await save(made.path);
    expect(await checkReopen(deps, ID)).toMatchObject({
      kind: 'ok',
      folder: made.path,
      branch: 'feat',
    });
  });

  it('refuses an id it never saved, and one running now', async () => {
    expect(await checkReopen(deps, ID)).toEqual({
      kind: 'refused',
      reason: "That session isn't remembered.",
    });
    await save(repo);
    running.add(ID);
    expect(await checkReopen(deps, ID)).toEqual({
      kind: 'refused',
      reason: '“fix the cart” is already running.',
    });
  });

  it('refuses one another process is running, and one from another agent', async () => {
    await save(repo);
    elsewhere.add(ID);
    expect(await checkReopen(deps, ID)).toEqual({
      kind: 'refused',
      reason: '“fix the cart” is open in another terminal. Close it there first.',
    });
    expect(await checkReopen({ ...deps, agent: 'other' }, ID)).toEqual({
      kind: 'refused',
      reason: '“fix the cart” was run by another agent.',
    });
  });

  it('checks the conversation it would resume, not its first, for another process (P13)', async () => {
    await save(repo);
    await deps.saved.conversation(ID, 'c-later');
    elsewhere.add(ID);
    expect(await checkReopen(deps, ID)).toMatchObject({ kind: 'ok' });
    elsewhere.add('c-later');
    expect(await checkReopen(deps, ID)).toMatchObject({ kind: 'refused' });
  });

  it('refuses a folder that is gone, or no longer one of the repo’s worktrees, or a repo not listed', async () => {
    const made = await createWorktree(repo, 'feat', commit(repo, 'b.txt'));
    if (made.kind !== 'created') throw new Error(made.reason);
    await save(made.path);
    rmSync(made.path, { recursive: true });
    expect(await checkReopen(deps, ID)).toEqual({ kind: 'refused', reason: 'app-feat is gone.' });
    await deps.saved.forget(ID);
    await save(paths.dir);
    expect(await checkReopen(deps, ID)).toEqual({
      kind: 'refused',
      reason: `${basename(paths.dir)} isn't a worktree of app.`,
    });
    await deps.repos.remove(repo);
    expect(await checkReopen(deps, ID)).toEqual({
      kind: 'refused',
      reason: "app isn't in the list, or its folder is gone.",
    });
  });
});

describe('savedForWindow', () => {
  it('lists saved sessions not running now, marking those whose folder is gone', async () => {
    const made = await createWorktree(repo, 'feat', commit(repo, 'b.txt'));
    if (made.kind !== 'created') throw new Error(made.reason);
    const other = '55555555-5555-4555-8555-555555555555';
    await save(repo);
    await deps.saved.started({
      id: other,
      agent: 'claude',
      repoPath: repo,
      folder: made.path,
      branch: 'feat',
      startedAt: 5,
    });
    await deps.saved.prompted(other, 'in the worktree', 6);
    rmSync(made.path, { recursive: true });

    const listed = await savedForWindow(deps.saved, () => false);
    expect(listed.sessions.map((s) => [s.label, s.gone])).toEqual([
      ['fix the cart', undefined],
      ['in the worktree', true],
    ]);
    expect(listed).not.toHaveProperty('warning');
    expect((await savedForWindow(deps.saved, (id) => id === ID)).sessions.map((s) => s.id)).toEqual(
      [other],
    );
  });

  it('marks every session of a repo whose folder is gone', async () => {
    await save(repo);
    rmSync(repo, { recursive: true });
    expect((await savedForWindow(deps.saved, () => false)).sessions[0]?.gone).toBe(true);
  });
});
