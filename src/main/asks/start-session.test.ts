import { describe, expect, it, vi } from 'vitest';

import type { MainStart, MainStartOutcome } from '../main-starts';
import type { Worktree } from '../worktrees';
import {
  checkStart,
  PROMPT_MAX_BYTES,
  promptProblem,
  startAsk,
  type StartWorld,
} from './start-session';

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
  const created: [string, string, string, string][] = [];
  const checked: [string, string][] = [];
  const w: StartWorld = {
    defaultBase: () =>
      Promise.resolve({
        label: 'origin/main',
        ref: 'refs/remotes/origin/main',
        commit: 'c0ffee1234',
        short: 'c0ffee1',
        time: 0,
      }),
    checkName: (_repo, name, folder) => {
      checked.push([name, folder]);
      return Promise.resolve(undefined);
    },
    worktreeFolder: (repoPath, name) => `${repoPath}-${name}`,
    listWorktrees: () =>
      Promise.resolve([tree('/w/app', 'main', { main: true }), tree('/w/app-t1', 'task-t1')]),
    sessionsIn: () => [],
    createWorktree: (repoPath, name, base, folder) => {
      created.push([repoPath, name, base, folder]);
      return Promise.resolve({ kind: 'created', path: folder, branch: name });
    },
    madeWorktree: (path) => {
      made.push(path);
    },
    startFromMain: (start) => {
      started.push(start);
      return Promise.resolve<MainStartOutcome>({
        kind: 'started',
        sessionId: `s${String(started.length)}`,
        name: `app-${String(started.length)}`,
      });
    },
    ...overrides,
  };
  return { w, started, made, created, checked };
}

async function ask(w: StartWorld, args: Record<string, unknown>) {
  const spec = await startAsk(
    w,
    REPO,
    { where: args['where'], branch: args['branch'], prompt: args['prompt'] },
    'asker',
  );
  if (typeof spec === 'string') throw new Error(spec);
  return spec;
}

describe('start_session', () => {
  it('makes nothing until Confirm, then a worktree from the default branch and a session that sends its prompt', async () => {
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
      'Its first command, sent once Claude is ready and any setup script has passed: /task start T2',
    ]);
    expect([started, made, created]).toEqual([[], [], []]);
    const outcome = await spec.act(new Set());
    expect(created).toEqual([['/w/app', 'task-t2', 'c0ffee1234', '/w/app-task-t2']]);
    expect(made).toEqual(['/w/app-task-t2']);
    // Sprint 5.17, P4: sent, and the asker told if it isn't.
    expect(started).toEqual([
      {
        repoPath: '/w/app',
        folder: '/w/app-task-t2',
        prompt: '/task start T2',
        send: true,
        askedBy: 'asker',
      },
    ]);
    expect(outcome).toBe(
      'The user confirmed a session in a new worktree, /w/app-task-t2, on a new branch task-t2 from origin/main ' +
        '(c0ffee1): started as app-1 (id `s1`); its first command is sent once Claude is ready and any setup script ' +
        'has passed.',
    );
  });

  it("refuses a new worktree's taken name before asking", async () => {
    const { w } = world({
      checkName: () => Promise.resolve('A branch named “task-t2” already exists.'),
    });
    expect(
      await startAsk(
        w,
        REPO,
        { where: 'new_worktree', branch: 'task-t2', prompt: undefined },
        'asker',
      ),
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

  it('names the sessions already running in the worktree, and still starts one beside them on Confirm (T5-32)', async () => {
    const running = [{ id: 'auto', name: 'app-T1-1' }];
    const { w, started } = world({
      sessionsIn: (folder) => (folder === '/w/app-t1' ? running : []),
    });
    const one = await ask(w, { where: 'worktree', branch: 'task-t1', prompt: 'go' });
    expect(one.details).toContain(
      'A session runs here already: app-T1-1 (id `auto`). Confirming starts a second one beside it.',
    );
    running.push({ id: 'other', name: 'Session 3' });
    expect((await ask(w, { where: 'worktree', branch: 'task-t1' })).details).toContain(
      'Sessions run here already: app-T1-1 (id `auto`), Session 3 (id `other`). Confirming starts another beside them.',
    );
    await one.act(new Set());
    expect(started).toHaveLength(1);
  });

  it('names no session when none runs in the worktree', async () => {
    const { w } = world();
    expect((await ask(w, { where: 'worktree', branch: 'task-t1' })).details).toEqual([
      'Folder: /w/app-t1',
      'No first command.',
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
    expect(await startAsk(w, REPO, args('nope'), 'asker')).toBe(
      'No worktree of this repo has nope checked out.',
    );
    expect(await startAsk(w, REPO, args('main'), 'asker')).toContain('use `where: folder`');
    expect(await startAsk(w, REPO, args('gone'), 'asker')).toBe(
      'The worktree on gone is gone from disk.',
    );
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
      startAsk(
        w,
        REPO,
        { where: args['where'], branch: args['branch'], prompt: args['prompt'] },
        'asker',
      );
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
    const startFromMain = vi.fn(() =>
      Promise.resolve<MainStartOutcome>({ kind: 'started', sessionId: 's' }),
    );
    const { w } = world({ startFromMain });
    await ask(w, { prompt: 'hello' });
    expect(startFromMain).not.toHaveBeenCalled();
  });
});

describe('start_session’s new worktree folder (sprint 5.17, P7)', () => {
  it('names a plan item’s branch by its id, as Start does, and any other by the branch', async () => {
    const { w, checked } = world();
    for (const branch of [
      'task-t5-19-unique-names',
      'sprint-5.12-batch-coordination',
      'sprint-2.4.1-x',
      'feat/login',
    ]) {
      const entry = await checkStart(
        w,
        REPO,
        { where: 'new_worktree', branch, prompt: undefined },
        'a',
      );
      if (typeof entry === 'string') throw new Error(entry);
    }
    expect(checked).toEqual([
      ['task-t5-19-unique-names', '/w/app-t5-19'],
      ['sprint-5.12-batch-coordination', '/w/app-5.12'],
      ['sprint-2.4.1-x', '/w/app-2.4.1'],
      ['feat/login', '/w/app-feat/login'],
    ]);
  });
});

describe('a start that fails in the window', () => {
  it('says so, keeping the worktree it made', async () => {
    const { w } = world({
      startFromMain: () =>
        Promise.resolve({ kind: 'failed', reason: 'Canopy’s window never started it' }),
    });
    const spec = await ask(w, { where: 'new_worktree', branch: 'task-t2' });
    await expect(spec.act(new Set())).rejects.toThrow(
      'the worktree /w/app-task-t2 was made, but Canopy’s window never started it',
    );
  });
});
