import { homedir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import type { MainStart, MainStartOutcome } from '../main-starts';
import { commit, sh, useTempRepo } from '../test-git';
import type { Worktree } from '../worktrees';
import {
  branchItem,
  type PlanMark,
  type PlanSprint,
  type PlanTask,
  type RepoPlan,
} from '../../shared/plan';
import { gitRun } from './remove-worktree';
import {
  checkStart,
  DELETE_ORIGIN,
  PROMPT_MAX_BYTES,
  promptProblem,
  startAsk,
  type StartWorld,
} from './start-session';
import { expectTrimmed } from './test-text';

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

const status = (mark: PlanMark) => ({ mark, note: '' });
const task = (id: string, text: string, mark: PlanMark = 'planned'): PlanTask => ({
  id,
  phase: '1',
  text,
  status: status(mark),
  next: '',
  line: 1,
});
const sprint: PlanSprint = {
  id: '5.2',
  slug: 'start-from-plan',
  phase: '5',
  status: status('in-progress'),
  notes: '',
  branch: 'sprint-5.2-start-from-plan',
  line: 2,
};
/** The repo's plan, and one keyed `ops` (sprint 5.13). */
function plan(key?: string): RepoPlan {
  const tasks =
    key === undefined
      ? [task('T1-1', 'Add line 1 to the *file*'), task('T1-2', 'Done already', 'done')]
      : [task('T1-3', 'Rotate the logs')];
  return {
    kind: 'plan',
    repo: '/w/app',
    path: key === undefined ? 'docs/roadmap.md' : 'ops/roadmap.md',
    ...(key === undefined ? {} : { key }),
    base: 'main',
    branches: [],
    phases: [],
    sprints: key === undefined ? [{ row: sprint, branches: [] }] : [],
    tasks: tasks.map((row) => ({ row, branches: [] })),
    deferred: [],
    changelog: [],
    problems: [],
  };
}

function world(overrides: Partial<StartWorld> = {}) {
  const started: MainStart[] = [];
  const made: string[] = [];
  const added: string[] = [];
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
    sessionsIn: () => Promise.resolve([]),
    plan: (_repo, key) =>
      Promise.resolve(key === undefined || key === 'ops' ? plan(key) : undefined),
    localBranches: () => Promise.resolve(['main', 'task-t1']),
    createWorktree: (repoPath, name, base, folder) => {
      created.push([repoPath, name, base, folder]);
      return Promise.resolve({ kind: 'created', path: folder, branch: name });
    },
    madeWorktree: (path) => {
      made.push(path);
    },
    addWorktree: (_repo, folder) => {
      added.push(folder);
      return Promise.resolve(folder);
    },
    startFromMain: (start) => {
      started.push(start);
      return Promise.resolve<MainStartOutcome>({
        kind: 'started',
        sessionId: `s${String(started.length)}`,
        name: `app-${String(started.length)}`,
      });
    },
    checkPrompt: (prompt) => (prompt === 'update' ? 'one word' : undefined),
    ...overrides,
  };
  return { w, started, made, added, created, checked };
}

async function ask(w: StartWorld, args: Record<string, unknown>) {
  const spec = await startAsk(
    w,
    REPO,
    { where: args['where'], branch: args['branch'], item: args['item'], prompt: args['prompt'] },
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
      'Folder: app-task-t2, in …/w',
    ]);
    // Sprint 5.25, P4: the first command is the ask's own, shown whole, not a detail line.
    expect(spec.prompt).toBe('/task start T2');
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
        '(c0ffee1): started as app-1 (id `s1`); Claude starts with its first command once any setup script has ' +
        'passed.',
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

  // T5-154 (class `mode-wording`): a worker started again with no Confirm says so in the batch's own mode, never that
  // the user confirmed.
  it('words a restart with no Confirm by the batch’s mode, full-auto too (T5-154)', async () => {
    const { w } = world();
    for (const mode of ['semi-auto', 'full-auto'] as const) {
      const outcome = await (
        await ask(w, { where: 'worktree', branch: 'task-t1' })
      ).act(new Set(), mode);
      expect(outcome).toMatch(
        new RegExp(
          `^Ran with no Confirm \\(your batch is ${mode}, by the user's choice at its start\\): `,
        ),
      );
    }
    expect(
      await (await ask(w, { where: 'worktree', branch: 'task-t1' })).act(new Set(), 'confirmed'),
    ).toMatch(/^The user confirmed /);
  });

  it('adds the worktree it starts in, and starts the session in the folder as the sidebar’s row spells it (T5-92)', async () => {
    // A repo listed through a link: git spells its worktrees by their real path, the row by the one Canopy made.
    const rows = new Map([
      ['/w/app-task-t2', '/link/app-task-t2'],
      ['/w/app-t1', '/link/app-t1'],
    ]);
    const { w, started, made, added } = world({
      addWorktree: (_repo, folder) => {
        added.push(folder);
        return Promise.resolve(rows.get(folder) ?? folder);
      },
    });
    await (await ask(w, { where: 'new_worktree', branch: 'task-t2' })).act(new Set());
    await (await ask(w, { where: 'worktree', branch: 'task-t1' })).act(new Set());
    expect(added).toEqual(['/w/app-task-t2', '/w/app-t1']);
    expect(made).toEqual(['/link/app-task-t2']);
    expect(started.map((s) => s.folder)).toEqual(['/link/app-task-t2', '/link/app-t1']);
  });

  it('names the sessions already running in the worktree, and still starts one beside them on Confirm (T5-32)', async () => {
    const running = [{ id: 'auto', name: 'app-T1-1' }];
    const { w, started } = world({
      sessionsIn: (folder) => Promise.resolve(folder === '/w/app-t1' ? running : []),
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
      'Folder: app-t1, in …/w',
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
    // 5.21, P6a: the agent's own refusal, before any ask.
    expect(await call({ prompt: 'update' })).toBe('one word');
    expect(await call({ prompt: 'update the readme' })).not.toBe('one word');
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

describe('start_session’s plan item (T5-27)', () => {
  const entry = async (w: StartWorld, args: Record<string, unknown>) =>
    checkStart(
      w,
      REPO,
      { where: args['where'], branch: args['branch'], item: args['item'], prompt: args['prompt'] },
      'a',
    );

  it('names a task’s, a sprint’s and a keyed task’s branch and folder as Start does', async () => {
    const { w, checked } = world();
    for (const item of ['T1-1', '5.2', 'ops-T1-3']) {
      const made = await entry(w, { item });
      if (typeof made === 'string') throw new Error(made);
      expect(made.where).toBe('new_worktree');
    }
    expect(checked).toEqual([
      ['task-t1-1-add-line-1', '/w/app-t1-1'],
      ['sprint-5.2-start-from-plan', '/w/app-5.2'],
      ['task-ops-t1-3-rotate-the-logs', '/w/app-ops-t1-3'],
    ]);
  });

  it('shows the item in the ask, and makes its branch and folder on Confirm', async () => {
    const { w, created, started } = world();
    const spec = await ask(w, { item: 'T1-1', prompt: '/task start T1-1' });
    expect(spec.details.slice(0, 3)).toEqual([
      'For T1-1: Add line 1 to the file',
      'New branch task-t1-1-add-line-1, from origin/main (c0ffee1)',
      'Folder: app-t1-1, in …/w',
    ]);
    await spec.act(new Set());
    expect(created).toEqual([['/w/app', 'task-t1-1-add-line-1', 'c0ffee1234', '/w/app-t1-1']]);
    expect(started[0]?.folder).toBe('/w/app-t1-1');
    // Sprint 5.18: an item's session joins its asker's batch; a branch named by hand doesn't.
    expect(started[0]?.joinsBatchOf).toBe('asker');
    await (await ask(w, { where: 'new_worktree', branch: 'task-t9-own' })).act(new Set());
    expect(started[1]?.joinsBatchOf).toBeUndefined();
  });

  it('takes a task’s branch already open, and refuses it as taken, saying where to start instead', async () => {
    const { w, checked } = world({
      localBranches: () => Promise.resolve(['main', 'task-t1-1-earlier-name']),
      checkName: (_repo, name, folder) => {
        checked.push([name, folder]);
        return Promise.resolve(`A branch named “${name}” already exists.`);
      },
    });
    const made = await entry(w, { item: 'T1-1' });
    expect(checked).toEqual([['task-t1-1-earlier-name', '/w/app-t1-1']]);
    expect(made).toBe(
      'T1-1: Add line 1 to the file: A branch named “task-t1-1-earlier-name” already exists. If a worktree has ' +
        'task-t1-1-earlier-name checked out, start there: `where: worktree`, `branch: task-t1-1-earlier-name`.',
    );
  });

  it('refuses an item that isn’t open, isn’t an id, has no plan, or comes with a branch or another place', async () => {
    const { w, checked } = world();
    expect(await entry(w, { item: 'T1-2' })).toContain('isn’t an open item of app’s plan');
    expect(await entry(w, { item: 'T9-9' })).toContain('T9-9 isn’t an open item');
    expect(await entry(w, { item: 'ops-T1-1' })).toContain('ops-T1-1 isn’t an open item');
    expect(await entry(w, { item: 'task/T1-1' })).toContain('`item` is a plan item’s id');
    expect(await entry(w, { item: 7 })).toContain('`item` is a plan item’s id');
    expect(await entry(w, { item: 'dev-T1-1' })).toBe(
      'app has no plan keyed dev that Canopy can read.',
    );
    expect(await entry(w, { item: 'T1-1', branch: 'task/T1-1' })).toContain('not both');
    expect(await entry(w, { item: 'T1-1', where: 'folder' })).toContain('`where: new_worktree`');
    expect(await entry(w, { item: 'T1-1', where: 'worktree' })).toContain('`where: new_worktree`');
    const none = world({ plan: () => Promise.resolve(undefined) });
    expect(await entry(none.w, { item: 'T1-1' })).toBe('app has no plan Canopy can read.');
    expect(checked).toEqual([]);
  });
});

describe('a start that joins no batch (T5-59)', () => {
  it('says why in its outcome', async () => {
    const { w } = world({
      startFromMain: () =>
        Promise.resolve<MainStartOutcome>({
          kind: 'started',
          sessionId: 's1',
          name: 'app-1',
          joinsNoBatch: "Session 4 leads this repo's batch, and only its asks join it",
        }),
    });
    const spec = await ask(w, { item: 'T1-1' });
    expect(await spec.act(new Set())).toMatch(
      /: started as app-1 \(id `s1`\); it joined no batch: Session 4 leads this repo's batch, and only its asks join it\.$/,
    );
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

describe('start_session’s text, trimmed (sprint 5.25, P3)', () => {
  const home = homedir();
  const repo = { name: 'app', path: join(home, 'w', 'app') };
  const at = (name: string) => join(home, 'w', name);

  function homeWorld(running: { id: string; name: string }[] = []) {
    return world({
      worktreeFolder: (_repo, name) => at(`app-${name}`),
      listWorktrees: () => Promise.resolve([tree(at('app-t1'), 'task-t1')]),
      sessionsIn: () => Promise.resolve(running),
    }).w;
  }

  it('names each folder by its name and from the home folder, with no absolute path and one-line titles', async () => {
    const w = homeWorld([{ id: 'auto', name: 'app-T1-1' }]);
    const asks = await Promise.all(
      [
        { where: 'folder' },
        { where: 'worktree', branch: 'task-t1', prompt: 'go' },
        { where: 'new_worktree', branch: 'task-t2', prompt: '/task start T2' },
        { item: 'T1-1' },
      ].map(async (args) => {
        const spec = await startAsk(w, repo, args as never, 'asker');
        if (typeof spec === 'string') throw new Error(spec);
        return spec;
      }),
    );
    for (const spec of asks) expectTrimmed(spec, home);
    expect(asks[0]?.details).toEqual(['Folder: app, in ~/w', 'No first command.']);
    expect(asks[2]?.details).toContain('Folder: app-task-t2, in ~/w');
  });

  it('gives a row a title that names its branch, base and folder, and the sessions already there', async () => {
    const w = homeWorld([{ id: 'auto', name: 'app-T1-1' }]);
    const made = await checkStart(
      w,
      repo,
      { where: 'new_worktree', branch: 'task-t2', prompt: undefined },
      'a',
    );
    const there = await checkStart(
      w,
      repo,
      { where: 'worktree', branch: 'task-t1', prompt: undefined },
      'a',
    );
    if (typeof made === 'string' || typeof there === 'string') throw new Error('refused');
    expect(made.title).toBe('A new worktree app-task-t2 on task-t2, from origin/main');
    expect(there.title).toBe('A session in app’s worktree on task-t1 (app-t1) · beside app-T1-1');
  });
});

// Sprint 5.24 (P10): a new branch whose name `origin` already has, as last fetched, against real git.
describe('a start on a name origin has (sprint 5.24, P10)', () => {
  const paths = useTempRepo();
  const planned = 'task-t1-1-add-line-1';

  /** A bare `origin` with `main`, and `planned` on it at `at` (main's commit when merged), fetched. */
  function originWith(at: 'merged' | 'unmerged'): string {
    const { dir, repo } = paths;
    sh(dir, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
    sh(repo, 'remote', 'add', 'origin', join(dir, 'origin.git'));
    sh(repo, 'push', '-q', 'origin', 'main');
    if (at === 'unmerged') {
      sh(repo, 'switch', '-q', '-c', 'work');
      commit(repo, 'late.ts');
      sh(repo, 'push', '-q', 'origin', `work:refs/heads/${planned}`);
      sh(repo, 'switch', '-q', 'main');
    } else sh(repo, 'push', '-q', 'origin', `main:refs/heads/${planned}`);
    sh(repo, 'fetch', '-q', 'origin');
    return sh(repo, 'rev-parse', `origin/${planned}`);
  }

  /** The stub world on the real repo, with real git and the local branches as taken names. */
  function realWorld() {
    const made = world({
      git: gitRun,
      checkName: (repoPath, name) =>
        Promise.resolve(
          sh(repoPath, 'branch', '--list', name) === '' ? undefined : `${name} is taken`,
        ),
    });
    return { ...made, repo: { name: 'app', path: paths.repo } };
  }

  const asked = async (w: StartWorld, repo: { name: string; path: string }) => {
    const spec = await startAsk(
      w,
      repo,
      { where: undefined, branch: undefined, item: 'T1-1', prompt: undefined },
      'a',
    );
    if (typeof spec === 'string') throw new Error(spec);
    return spec;
  };
  const onOrigin = (name: string) =>
    sh(join(paths.dir, 'origin.git'), 'branch', '--list', name) !== '';

  it('offers the tick for a merged copy, and deletes it and starts on the plan’s name when ticked', async () => {
    const sha = originWith('merged');
    const { w, created, repo } = realWorld();
    const spec = await asked(w, repo);
    expect(spec.choices).toEqual([
      {
        id: DELETE_ORIGIN,
        label: `Also delete its copy on origin with git push --delete (merged, at ${sha.slice(0, 7)})`,
        on: false,
      },
    ]);
    expect(spec.details).toContain(
      `origin has ${planned} already, merged (at ${sha.slice(0, 7)}): ticked below, that copy is deleted and the session starts on ${planned}; unticked, on ${planned}-2.`,
    );
    const outcome = await spec.act(new Set([DELETE_ORIGIN]));
    expect(onOrigin(planned)).toBe(false);
    expect(created.map((c) => c[1])).toEqual([planned]);
    expect(outcome).toContain(
      `on a new branch ${planned}, its merged copy on origin deleted, from`,
    );
  });

  it('keeps a copy pushed to since the ask, and falls back to -2', async () => {
    originWith('merged');
    const { w, created, repo } = realWorld();
    const spec = await asked(w, repo);
    // Someone pushes to origin's copy after the ask; this clone hasn't fetched it.
    sh(paths.dir, 'clone', '-q', join(paths.dir, 'origin.git'), 'other');
    const other = join(paths.dir, 'other');
    sh(other, 'switch', '-q', planned);
    commit(other, 'theirs.ts');
    sh(other, 'push', '-q', 'origin', planned);
    const outcome = await spec.act(new Set([DELETE_ORIGIN]));
    expect(onOrigin(planned)).toBe(true);
    expect(created.map((c) => c[1])).toEqual([`${planned}-2`]);
    expect(outcome).toContain(`in place of ${planned}, whose copy on origin is kept (`);
  });

  it('starts on -2 when the tick is left off, keeping the merged copy', async () => {
    originWith('merged');
    const first = realWorld();
    await (await asked(first.w, first.repo)).act(new Set());
    expect(first.created.map((c) => c[1])).toEqual([`${planned}-2`]);
    expect(onOrigin(planned)).toBe(true);
  });

  it('offers no tick for an unmerged copy, and skips a -2 that origin has', async () => {
    originWith('unmerged');
    sh(paths.repo, 'push', '-q', 'origin', `main:refs/heads/${planned}-2`);
    sh(paths.repo, 'fetch', '-q', 'origin');
    const { w, created, repo } = realWorld();
    const spec = await asked(w, repo);
    expect(spec.choices).toEqual([]);
    expect(spec.details).toContain(`New branch ${planned}-3, from origin/main (c0ffee1)`);
    await spec.act(new Set());
    expect(created.map((c) => c[1])).toEqual([`${planned}-3`]);
    expect(branchItem(`${planned}-3`)).toEqual({ id: 'T1-1' });
  });
});
