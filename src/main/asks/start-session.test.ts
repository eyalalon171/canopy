import { describe, expect, it, vi } from 'vitest';

import type { MainStart } from '../main-starts';
import type { Worktree } from '../worktrees';
import { PROMPT_MAX_BYTES, promptProblem, startAsk, type StartWorld } from './start-session';

const REPO = { name: 'app', path: '/w/app' };

const tree = (path: string, branch: string, extra: Partial<Worktree> = {}): Worktree => ({
  path,
  branch,
  head: 'abc',
  main: false,
  bare: false,
  missing: false,
  ...extra,
});

function world(overrides: Partial<StartWorld> = {}) {
  const started: MainStart[] = [];
  const made: string[] = [];
  const created: [string, string, string][] = [];
  const w: StartWorld = {
    defaultBase: () =>
      Promise.resolve({
        label: 'origin/main',
        ref: 'refs/remotes/origin/main',
        commit: 'c0ffee1234',
        short: 'c0ffee1',
        time: 0,
      }),
    checkName: () => Promise.resolve(undefined),
    worktreeFolder: (repoPath, name) => `${repoPath}-${name}`,
    listWorktrees: () =>
      Promise.resolve([tree('/w/app', 'main', { main: true }), tree('/w/app-t1', 'task-t1')]),
    createWorktree: (repoPath, name, base) => {
      created.push([repoPath, name, base]);
      return Promise.resolve({ kind: 'created', path: `${repoPath}-${name}`, branch: name });
    },
    madeWorktree: (path) => {
      made.push(path);
    },
    startFromMain: (start) => {
      started.push(start);
    },
    ...overrides,
  };
  return { w, started, made, created };
}

async function ask(w: StartWorld, args: Record<string, unknown>) {
  const spec = await startAsk(w, REPO, {
    where: args['where'],
    branch: args['branch'],
    prompt: args['prompt'],
  });
  if (typeof spec === 'string') throw new Error(spec);
  return spec;
}

describe('start_session', () => {
  it('makes nothing until Confirm, then a worktree from the default branch and a session with its prompt', async () => {
    const { w, started, made, created } = world();
    const spec = await ask(w, {
      where: 'new_worktree',
      branch: 'task-t2',
      prompt: '/task start T2',
    });
    expect(spec.title).toBe('Start a session in a new worktree of app');
    expect(spec.details).toEqual([
      'New branch task-t2, from origin/main (c0ffee1)',
      'Folder: /w/app-task-t2',
      'Its prompt, typed and not sent: /task start T2',
    ]);
    expect([started, made, created]).toEqual([[], [], []]);
    const outcome = await spec.act(new Set());
    expect(created).toEqual([['/w/app', 'task-t2', 'c0ffee1234']]);
    expect(made).toEqual(['/w/app-task-t2']);
    expect(started).toEqual([
      { repoPath: '/w/app', folder: '/w/app-task-t2', prompt: '/task start T2' },
    ]);
    expect(outcome).toContain('/w/app-task-t2');
  });

  it("refuses a new worktree's taken name before asking", async () => {
    const { w } = world({
      checkName: () => Promise.resolve('A branch named “task-t2” already exists.'),
    });
    expect(
      await startAsk(w, REPO, { where: 'new_worktree', branch: 'task-t2', prompt: undefined }),
    ).toBe('A branch named “task-t2” already exists.');
  });

  it('fails on Confirm, starting nothing, when git refuses the worktree', async () => {
    const { w, started, made } = world({
      createWorktree: () => Promise.resolve({ kind: 'refused', reason: 'the folder exists' }),
    });
    const spec = await ask(w, { where: 'new_worktree', branch: 'task-t2' });
    await expect(spec.act(new Set())).rejects.toThrow('the folder exists');
    expect([started, made]).toEqual([[], []]);
  });

  it("starts in the repo's own folder, and in an existing worktree by its branch", async () => {
    const { w, started } = world();
    await (await ask(w, {})).act(new Set());
    await (await ask(w, { where: 'worktree', branch: 'task-t1' })).act(new Set());
    expect(started).toEqual([
      { repoPath: '/w/app', folder: '/w/app' },
      { repoPath: '/w/app', folder: '/w/app-t1' },
    ]);
  });

  it('refuses a worktree no folder has, the main folder, and a missing one', async () => {
    const { w } = world({
      listWorktrees: () =>
        Promise.resolve([
          tree('/w/app', 'main', { main: true }),
          tree('/w/app-gone', 'gone', { missing: true }),
        ]),
    });
    const args = (branch: string) => ({ where: 'worktree', branch, prompt: undefined });
    expect(await startAsk(w, REPO, args('nope'))).toBe(
      'No worktree of this repo has nope checked out.',
    );
    expect(await startAsk(w, REPO, args('main'))).toContain('use `where: folder`');
    expect(await startAsk(w, REPO, args('gone'))).toBe('The worktree on gone is gone from disk.');
  });

  it('refuses on Confirm when the worktree moved meanwhile', async () => {
    const trees = [tree('/w/app-t1', 'task-t1')];
    const { w, started } = world({ listWorktrees: () => Promise.resolve(trees) });
    const spec = await ask(w, { where: 'worktree', branch: 'task-t1' });
    trees[0] = tree('/w/elsewhere', 'task-t1');
    await expect(spec.act(new Set())).rejects.toThrow('no longer at /w/app-t1');
    expect(started).toEqual([]);
  });

  it('refuses bad arguments', async () => {
    const { w } = world();
    const call = (args: Record<string, unknown>) =>
      startAsk(w, REPO, { where: args['where'], branch: args['branch'], prompt: args['prompt'] });
    expect(await call({ where: 'elsewhere' })).toContain('`where`');
    expect(await call({ where: 'new_worktree' })).toContain('`branch`');
    expect(await call({ where: 'folder', branch: 'x' })).toContain('takes no `branch`');
    expect(await call({ prompt: '  ' })).toContain('empty');
    expect(await call({ prompt: 'two\nlines' })).toContain('one line');
  });
});

describe('promptProblem', () => {
  it('takes one line of up to 8 KiB, and nothing with control characters', () => {
    expect(promptProblem('/task start T5-19')).toBeUndefined();
    expect(promptProblem('é'.repeat(PROMPT_MAX_BYTES / 2))).toBeUndefined();
    expect(promptProblem('é'.repeat(PROMPT_MAX_BYTES / 2 + 1))).toContain('8 KiB');
    for (const bad of ['a\rb', 'a\nb', 'a\u001b[2Jb', 'a\u0003b', 'a\u007fb'])
      expect(promptProblem(bad)).toContain('one line');
  });
});

describe('the asks it makes', () => {
  it('never runs its act before Confirm', async () => {
    const startFromMain = vi.fn();
    const { w } = world({ startFromMain });
    await ask(w, { prompt: 'hello' });
    expect(startFromMain).not.toHaveBeenCalled();
  });
});
