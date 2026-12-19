import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { Ask } from '../../shared/asks';
import { AskList, MAX_ASKS_PER_SESSION, type AskHow } from '../asks/list';
import { FULL_AUTO_CHOICE, MODE_TABLE, MODES_STILL, SEMI_AUTO_CHOICE } from '../../shared/modes'; // sprint 7.6; 7.4: the menu
import { shownFolder } from '../asks/shown-path';
import { expectTrimmed } from '../asks/test-text';
import { gitRun, linksInto, type RemoveWorld } from '../asks/remove-worktree';
import type { StartWorld } from '../asks/start-session';
import type { MainStart } from '../main-starts';
import { commit, sh, useTempRepo } from '../test-git';
import { listWorktrees, type Worktree } from '../worktrees';
// `tools` first, as main loads them: it spreads `ACTION_TOOLS`, and `action-tools` imports from it.
import './tools';
import {
  callActionTool,
  heldWhy,
  ISSUES_OFF_BAND,
  keptLine,
  MAX_BATCH,
  type ActionModel,
  type ActionToolsWorld,
} from './action-tools';
import type { DirectoryEntry } from './directory';
import type { RepoPlan } from '../../shared/plan';

const paths = useTempRepo();

/** The repo's plan: T1-1 to T1-3 open (T5-27). */
const PLAN: RepoPlan = {
  kind: 'plan',
  repo: '/r',
  path: 'docs/roadmap.md',
  base: 'main',
  branches: [],
  phases: [],
  sprints: [],
  tasks: [1, 2, 3].map((n) => ({
    row: {
      id: `T1-${String(n)}`,
      phase: '1',
      text: `Add line ${String(n)}`,
      status: { mark: 'planned', note: '' },
      next: '',
      line: n,
    },
    branches: [],
  })),
  deferred: [],
  changelog: [],
  problems: [],
};

const entry = (id: string, name: string, extra: Partial<DirectoryEntry> = {}): DirectoryEntry => ({
  id,
  repoPath: paths.repo,
  folder: `${paths.repo}-${name}`,
  branch: `task-${name}`,
  name,
  state: 'idle',
  startedAt: 1,
  ...extra,
});

/** The repo, its sessions, and main as the batch tools see it: git is real for removals; the rest is logged. */
function setup() {
  const done: string[] = [];
  const notices: [string, string][] = [];
  /** T5-104: each session ended, with how its ask ran, by the end tools and by a removal. */
  const hows: [string, AskHow | undefined][] = [];
  const sessions: DirectoryEntry[] = [
    entry('lead', 'lead', { folder: paths.repo, branch: 'main' }),
    entry('s1', 'one'),
    entry('s2', 'two'),
  ];
  const taken = new Set(['task-taken']);
  /** The repo's linked worktrees, as `where: worktree` finds them. */
  const trees: Worktree[] = [];
  const start: StartWorld = {
    checkPrompt: () => undefined,
    defaultBase: () =>
      Promise.resolve({
        label: 'origin/main',
        ref: 'r',
        commit: 'c0ffee',
        short: 'c0ffee',
        time: 0,
      }),
    checkName: (_repo, name) =>
      Promise.resolve(taken.has(name) ? `A branch named “${name}” already exists.` : undefined),
    worktreeFolder: (repoPath, name) => `${repoPath}-${name}`,
    listWorktrees: () => Promise.resolve(trees),
    sessionsIn: (folder) =>
      Promise.resolve(
        sessions.filter((s) => s.folder === folder).map((s) => ({ id: s.id, name: s.name ?? '' })),
      ),
    plan: () => Promise.resolve(PLAN),
    localBranches: () => Promise.resolve(['main']),
    createWorktree: (_repo, name, _base, folder) => {
      if (taken.has(name)) return Promise.resolve({ kind: 'refused', reason: `${name} is taken` });
      done.push(`create ${name} at ${folder}`);
      return Promise.resolve({ kind: 'created', path: folder, branch: name });
    },
    madeWorktree: () => undefined,
    addWorktree: (_repo, folder) => Promise.resolve(folder),
    startFromMain: (s: MainStart) => {
      done.push(`start in ${s.folder}${s.send === true ? `, sending "${s.prompt ?? ''}"` : ''}`);
      return Promise.resolve({ kind: 'started', sessionId: `id-${s.folder}`, name: 'new' });
    },
  };
  const remove: RemoveWorld = {
    listWorktrees,
    git: gitRun,
    linksInto,
    prMerged: () => Promise.resolve('off'),
    running: (folder) =>
      Promise.resolve(
        sessions.filter((s) => s.folder === folder).map((s) => ({ id: s.id, name: s.name ?? '' })),
      ),
    endSession: (id, how) => {
      hows.push([id, how]);
      return Promise.resolve();
    },
    forget: () => Promise.resolve(),
  };
  let asked = 0;
  const asks = new AskList({
    now: () => 0,
    newId: () => `ask-${String(++asked)}`,
    changed: () => undefined,
    notify: (id, text) => {
      notices.push([id, text]);
      return Promise.resolve();
    },
  });
  const world: ActionToolsWorld = {
    actions: {
      asks,
      start,
      remove,
      endSession: (id, how) => {
        done.push(`end ${id}`);
        hows.push([id, how]);
        sessions.splice(
          sessions.findIndex((s) => s.id === id),
          1,
        );
        return Promise.resolve();
      },
      show: {} as never,
      offer: () => true,
      rename: () => Promise.resolve(),
    },
    sessions: () => sessions,
    repos: () => Promise.resolve([{ name: 'app', path: paths.repo, plan: { kind: 'none' } }]),
  };
  const call = (name: string, args: Record<string, unknown>) =>
    callActionTool(world, 'lead', name, args) ?? Promise.reject(new Error('no tool'));
  return { call, asks, done, notices, hows, taken, sessions, trees, world };
}

const only = (asks: AskList): Ask => {
  const [ask] = asks.list();
  if (ask === undefined) throw new Error('no ask');
  return ask;
};

describe('start_sessions (sprint 5.17, P2, P3)', () => {
  it(`refuses an empty batch and one of more than ${String(MAX_BATCH)}`, async () => {
    const { call, asks } = setup();
    expect(await call('start_sessions', { sessions: [] })).toMatchObject({ kind: 'error' });
    const thirteen = Array.from({ length: 13 }, (_, n) => ({
      where: 'new_worktree',
      branch: `task-t1-${String(n)}-x`,
    }));
    expect(await call('start_sessions', { sessions: thirteen })).toMatchObject({
      kind: 'error',
      message: expect.stringContaining('at most 12') as unknown,
    });
    expect(asks.list()).toEqual([]);
  });

  it('counts a batch as one of the caller’s five waiting asks', async () => {
    const { call, asks } = setup();
    const batch = (n: number) => ({
      sessions: [1, 2, 3].map((m) => ({
        where: 'new_worktree',
        branch: `task-t${String(n)}-${String(m)}-x`,
      })),
    });
    for (const n of [1, 2, 3, 4, 5])
      expect(await call('start_sessions', batch(n))).toMatchObject({ kind: 'ok' });
    expect(asks.list()).toHaveLength(MAX_ASKS_PER_SESSION);
    expect(await call('start_sessions', batch(6))).toMatchObject({
      kind: 'error',
      message: expect.stringContaining('5 of your asks already wait') as unknown,
    });
  });

  it('refuses a batch whole when any entry fails, naming each problem, with nothing made', async () => {
    const { call, asks, done } = setup();
    const answer = await call('start_sessions', {
      sessions: [
        { where: 'new_worktree', branch: 'task-t1-1-a' },
        { where: 'new_worktree', branch: 'task-taken' },
        { where: 'somewhere' },
        { where: 'new_worktree', branch: 'task-t1-1-a' },
      ],
    });
    expect(answer).toEqual({
      kind: 'error',
      message: [
        'Nothing was asked; fix these and ask again:',
        'Entry 2: A branch named “task-taken” already exists.',
        'Entry 3: `where` is `folder`, `new_worktree` or `worktree`.',
        'Entries 1 and 4 both make the branch task-t1-1-a.',
        `Entries 1 and 4 both make the folder ${paths.repo}-t1-1.`,
      ].join('\n'),
    });
    expect(asks.list()).toEqual([]);
    expect(done).toEqual([]);
  });

  it('refuses two entries in one existing worktree, and names a session already running in one (T5-32)', async () => {
    const { call, asks, done, trees } = setup();
    const linked = (name: string): Worktree => ({
      path: `${paths.repo}-${name}`,
      branch: `task-${name}`,
      head: 'abc',
      main: false,
      bare: false,
      missing: false,
    });
    trees.push(linked('one'), linked('free'));
    expect(
      await call('start_sessions', {
        sessions: [
          { where: 'worktree', branch: 'task-one', prompt: 'go' },
          { where: 'worktree', branch: 'task-one', prompt: 'go again' },
        ],
      }),
    ).toEqual({
      kind: 'error',
      message: [
        'Nothing was asked; fix these and ask again:',
        `Entries 1 and 2 both start a session in the worktree ${paths.repo}-one.`,
      ].join('\n'),
    });
    expect(asks.list()).toEqual([]);

    // A session runs in task-one's worktree (s1, "one"): the row says so, and confirming still starts one beside it.
    expect(
      await call('start_sessions', {
        sessions: [
          { where: 'worktree', branch: 'task-one', prompt: 'go' },
          { where: 'worktree', branch: 'task-free', prompt: 'go' },
        ],
      }),
    ).toMatchObject({ kind: 'ok' });
    const [busy, free] = only(asks).rows;
    expect(busy?.details).toEqual([
      `Folder: ${shownFolder(`${paths.repo}-one`)}`,
      'A session runs here already: one (id `s1`). Confirming starts a second one beside it.',
    ]);
    expect(free?.details).toEqual([`Folder: ${shownFolder(`${paths.repo}-free`)}`]);
    expect(done).toEqual([]);
  });

  it('names each plan item’s branch and folder as Start does, and refuses one item twice (T5-27)', async () => {
    const { call, asks, done } = setup();
    expect(
      await call('start_sessions', {
        sessions: [
          { item: 'T1-1', prompt: '/canopy:task start T1-1' },
          { item: 'T1-2', where: 'new_worktree' },
        ],
      }),
    ).toMatchObject({ kind: 'ok' });
    const ask = only(asks);
    expect(ask.rows.map((r) => [r.title, r.details])).toEqual([
      [
        'A new worktree app-t1-1 on task-t1-1-add-line-1, from origin/main',
        [
          'For T1-1: Add line 1',
          'New branch task-t1-1-add-line-1, from origin/main (c0ffee)',
          `Folder: ${shownFolder(`${paths.repo}-t1-1`)}`,
        ],
      ],
      [
        'A new worktree app-t1-2 on task-t1-2-add-line-2, from origin/main',
        [
          'For T1-2: Add line 2',
          'New branch task-t1-2-add-line-2, from origin/main (c0ffee)',
          `Folder: ${shownFolder(`${paths.repo}-t1-2`)}`,
        ],
      ],
    ]);
    await asks.confirm(ask.id, ['row-1']);
    expect(done).toEqual([
      `create task-t1-1-add-line-1 at ${paths.repo}-t1-1`,
      `start in ${paths.repo}-t1-1, sending "/canopy:task start T1-1"`,
    ]);

    expect(
      await call('start_sessions', { sessions: [{ item: 'T1-3' }, { item: 'T1-3' }] }),
    ).toMatchObject({
      kind: 'error',
      message: expect.stringContaining(
        'Entries 1 and 2 both make the branch task-t1-3-add-line-3.',
      ) as unknown,
    });
  });

  it('passes start_session’s item through (T5-27)', async () => {
    const { call, asks } = setup();
    expect(await call('start_session', { item: 'T1-1' })).toMatchObject({ kind: 'ok' });
    expect(only(asks).details).toContain(`Folder: ${shownFolder(`${paths.repo}-t1-1`)}`);
    expect(await call('start_session', { item: 'T1-1', branch: 'task/T1-1' })).toMatchObject({
      kind: 'error',
      message: expect.stringContaining('not both') as unknown,
    });
  });

  it('asks once, a row per entry with its first command, and starts only the ticked rows', async () => {
    const { call, asks, done, notices } = setup();
    expect(
      await call('start_sessions', {
        sessions: [
          { where: 'new_worktree', branch: 'task-t1-1-a', prompt: '/task start T1-1' },
          { where: 'new_worktree', branch: 'sprint-1.2-b', prompt: '/sprint-start 1.2' },
          { where: 'new_worktree', branch: 'feat-c' },
        ],
      }),
    ).toMatchObject({ kind: 'ok' });
    const ask = only(asks);
    expect(ask.kind).toBe('start_sessions');
    expect(ask.title).toBe('Start 3 sessions');
    expect(ask.rows.map((r) => [r.id, r.title, r.prompt])).toEqual([
      ['row-1', 'A new worktree app-t1-1 on task-t1-1-a, from origin/main', '/task start T1-1'],
      ['row-2', 'A new worktree app-1.2 on sprint-1.2-b, from origin/main', '/sprint-start 1.2'],
      ['row-3', 'A new worktree app-feat-c on feat-c, from origin/main', undefined],
    ]);
    expect(done).toEqual([]);

    await asks.confirm(ask.id, ['row-1', 'row-3']);
    expect(done).toEqual([
      `create task-t1-1-a at ${paths.repo}-t1-1`,
      `start in ${paths.repo}-t1-1, sending "/task start T1-1"`,
      `create feat-c at ${paths.repo}-feat-c`,
      `start in ${paths.repo}-feat-c`,
    ]);
    expect(notices).toHaveLength(1);
    const [to, text] = notices[0] ?? [];
    expect(to).toBe('lead');
    expect(text).toContain(
      `1. A new worktree app-t1-1 on task-t1-1-a, from origin/main: a session in a new worktree, ${paths.repo}-t1-1,`,
    );
    expect(text).toContain(`started as new (id \`id-${paths.repo}-t1-1\`)`);
    expect(text).toContain(
      '2. A new worktree app-1.2 on sprint-1.2-b, from origin/main: unticked by the user',
    );
    expect(text).toContain(
      `3. A new worktree app-feat-c on feat-c, from origin/main: a session in a new worktree`,
    );
  });

  it('fails a row alone when its branch was taken between the ask and Confirm', async () => {
    const { call, asks, done, notices, taken } = setup();
    await call('start_sessions', {
      sessions: [
        { where: 'new_worktree', branch: 'task-t1-1-a' },
        { where: 'new_worktree', branch: 'task-t1-2-b' },
      ],
    });
    taken.add('task-t1-1-a');
    await asks.confirm(only(asks).id, ['row-1', 'row-2']);
    expect(done).toEqual([
      `create task-t1-2-b at ${paths.repo}-t1-2`,
      `start in ${paths.repo}-t1-2`,
    ]);
    expect(notices[0]?.[1]).toContain(
      '1. A new worktree app-t1-1 on task-t1-1-a, from origin/main: failed: task-t1-1-a is taken',
    );
  });

  it('declined, makes nothing', async () => {
    const { call, asks, done } = setup();
    await call('start_sessions', { sessions: [{ where: 'new_worktree', branch: 'task-t1-1-a' }] });
    await asks.decline(only(asks).id);
    expect(done).toEqual([]);
  });
});

/** A linked worktree on `branch` with a commit of its own, beside the repo. */
function worktree(branch: string): string {
  const folder = join(paths.dir, `app-${branch}`);
  sh(paths.repo, 'worktree', 'add', '-q', '-b', branch, folder);
  commit(folder, `work-${branch}`);
  return folder;
}

describe('remove_worktrees (sprint 5.17, P7a)', () => {
  /** Three merged worktrees: origin/main holds each one's commit. */
  function merged(...branches: string[]): string[] {
    const folders = branches.map(worktree);
    for (const folder of folders)
      sh(paths.repo, 'merge', '-q', '--no-edit', sh(folder, 'rev-parse', 'HEAD'));
    sh(paths.repo, 'update-ref', 'refs/remotes/origin/main', sh(paths.repo, 'rev-parse', 'main'));
    writeFileSync(join(paths.repo, '.gitignore'), '');
    return folders;
  }

  it('refuses a batch with a dirty or unmerged worktree, naming it, with nothing removed', async () => {
    const [a, b] = merged('task-t1-1-a', 'task-t1-2-b');
    writeFileSync(join(b ?? '', `work-task-t1-2-b`), 'changed');
    worktree('task-t1-3-c'); // not merged
    const { call, asks } = setup();
    const answer = await call('remove_worktrees', {
      branches: ['task-t1-1-a', 'task-t1-2-b', 'task-t1-3-c'],
    });
    expect(answer).toMatchObject({ kind: 'error' });
    const message = (answer as { message: string }).message;
    expect(message).toContain('2 (task-t1-2-b): ');
    expect(message).toContain('uncommitted');
    expect(message).toContain('3 (task-t1-3-c): ');
    expect(message).not.toContain('1 (task-t1-1-a)');
    expect(asks.list()).toEqual([]);
    expect(existsSync(a ?? '')).toBe(true);
  });

  it('removes the ticked ones without force, deleting a branch only where its own tick is on', async () => {
    const [a, b, c] = merged('task-t1-1-a', 'task-t1-2-b', 'task-t1-3-c');
    const { call, asks, notices } = setup();
    await call('remove_worktrees', { branches: ['task-t1-1-a', 'task-t1-2-b', 'task-t1-3-c'] });
    const ask = only(asks);
    expect(ask.rows.map((r) => r.choices.map((ch) => [ch.id, ch.on]))).toEqual([
      [['row-1:delete-branch', false]],
      [['row-2:delete-branch', false]],
      [['row-3:delete-branch', false]],
    ]);
    await asks.confirm(ask.id, ['row-1', 'row-1:delete-branch', 'row-3']);
    expect([existsSync(a ?? ''), existsSync(b ?? ''), existsSync(c ?? '')]).toEqual([
      false,
      true,
      false,
    ]);
    const branches = sh(paths.repo, 'branch', '--format=%(refname:short)').split('\n');
    expect(branches).not.toContain('task-t1-1-a');
    expect(branches).toEqual(expect.arrayContaining(['task-t1-2-b', 'task-t1-3-c']));
    expect(notices[0]?.[1]).toContain(
      '2. app’s worktree on task-t1-2-b (app-task-t1-2-b): unticked by the user',
    );
  });

  it('gives a row with a merged copy on origin its own tick, and deletes only the copies ticked (T5-56)', async () => {
    const bare = join(paths.dir, 'origin.git');
    sh(paths.dir, 'init', '-q', '--bare', '-b', 'main', bare);
    sh(paths.repo, 'remote', 'add', 'origin', bare);
    const [a, b] = merged('task-t1-1-a', 'task-t1-2-b');
    sh(a ?? '', 'push', '-q', 'origin', 'task-t1-1-a');
    sh(b ?? '', 'push', '-q', 'origin', 'task-t1-2-b');
    const { call, asks, notices } = setup();
    await call('remove_worktrees', { branches: ['task-t1-1-a', 'task-t1-2-b'] });
    const ask = only(asks);
    expect(ask.rows.map((r) => r.choices.map((ch) => [ch.id, ch.on]))).toEqual([
      [
        ['row-1:delete-branch', false],
        ['row-1:delete-remote', false],
      ],
      [
        ['row-2:delete-branch', false],
        ['row-2:delete-remote', false],
      ],
    ]);
    await asks.confirm(ask.id, ['row-1', 'row-1:delete-remote', 'row-2']);
    expect(sh(bare, 'branch', '--format=%(refname:short)').split('\n')).toEqual(['task-t1-2-b']);
    expect(notices[0]?.[1]).toContain('Its copy on origin is deleted.');
    expect(notices[0]?.[1]).toContain('Its copy on origin is kept.');
  });
});

describe('end_sessions (sprint 5.17, P7a)', () => {
  it('refuses a batch naming a session that isn’t running, and ends the ticked ones, the asker last', async () => {
    const { call, asks, done } = setup();
    expect(await call('end_sessions', { sessions: ['one', 'nobody'] })).toMatchObject({
      kind: 'error',
      message: expect.stringContaining('2: No session running in your repo is nobody') as unknown,
    });
    expect(asks.list()).toEqual([]);
    await call('end_sessions', { sessions: ['you', 'one', 'two'] });
    const ask = only(asks);
    expect(ask.rows.map((r) => r.title)).toEqual(['one', 'two', 'lead, the session asking']);
    await asks.confirm(ask.id, ['row-1', 'row-3']);
    expect(done).toEqual(['end s1', 'end lead']);
  });

  it('finds a session with no name by its Session N or its label, and calls it Session N (T5-23)', async () => {
    const { call, asks, sessions } = setup();
    const unnamed: DirectoryEntry = {
      id: 's3',
      repoPath: paths.repo,
      folder: `${paths.repo}-x`,
      branch: 'task-x',
      state: 'idle',
      startedAt: 1,
      number: 3,
      label: 'fix the scroll',
    };
    sessions.push(unnamed);
    await call('end_sessions', { sessions: ['Session 3'] });
    expect(only(asks).rows.map((r) => r.title)).toEqual(['Session 3']);
    await asks.decline(only(asks).id);
    await call('end_sessions', { sessions: ['fix the scroll'] });
    expect(only(asks).rows.map((r) => r.title)).toEqual(['Session 3']);
  });
});

describe('every ask’s text, trimmed (sprint 5.25, P3)', () => {
  it('holds no absolute path and has one-line titles, for each kind', async () => {
    const folder = worktree('task-t1-9-z');
    sh(paths.repo, 'merge', '-q', '--no-edit', sh(folder, 'rev-parse', 'HEAD'));
    sh(paths.repo, 'update-ref', 'refs/remotes/origin/main', sh(paths.repo, 'rev-parse', 'main'));
    writeFileSync(join(paths.repo, '.gitignore'), '');
    const { call, asks } = setup();
    const calls: [string, Record<string, unknown>][] = [
      ['start_session', { where: 'folder', prompt: 'go' }],
      [
        'start_sessions',
        {
          sessions: [
            { item: 'T1-1', prompt: 'go' },
            { where: 'new_worktree', branch: 'feat-c' },
          ],
        },
      ],
      ['remove_worktree', { branch: 'task-t1-9-z' }],
      ['end_session', { session: 'one' }],
      ['end_sessions', { sessions: ['one', 'two'] }],
    ];
    for (const [name, args] of calls) {
      expect(await call(name, args), name).toMatchObject({ kind: 'ok' });
      const ask = only(asks);
      expectTrimmed(ask, paths.repo);
      await asks.decline(ask.id);
    }
    // The same ask's `remove_worktrees` row (P3: its details behind *Details*).
    await call('remove_worktrees', { branches: ['task-t1-9-z'] });
    expectTrimmed(only(asks), paths.repo);
    expect(only(asks).rows[0]?.title).toBe('app’s worktree on task-t1-9-z (app-task-t1-9-z)');
  });
});

// Sprint 5.24 (P7): an end the repo's lead asked for names the branches waiting on it, which hear nothing.
describe("the lead's end asks (sprint 5.24, P7)", () => {
  it('names the waiters in the outcome, and lets the notices go again when the end fails', async () => {
    const { call, asks, notices, hows, world } = setup();
    const actions = world.actions as ActionModel;
    const quiet: string[] = [];
    actions.leadEnds = (caller, id) => {
      if (caller !== 'lead') return undefined;
      quiet.push(id);
      return id === 's1' ? ['T5-2', 'T5-3'] : [];
    };
    actions.leadEndFailed = (id) => {
      quiet.splice(quiet.indexOf(id), 1);
    };
    await call('end_session', { session: 'one' });
    await asks.confirm(only(asks).id, []);
    expect(notices.at(-1)).toEqual([
      'lead',
      'The user confirmed: one is ended. T5-2, T5-3 wait on its branch, told nothing.',
    ]);
    await call('end_sessions', { sessions: ['two'] });
    await asks.confirm(only(asks).id, ['row-1']);
    expect(notices.at(-1)?.[1]).toBe('The user confirmed "End 1 session":\n1. two: two is ended.');
    expect(quiet).toEqual(['s1', 's2']);
    // T5-104: main hears each end was confirmed, for its *Activity* line.
    expect(hows).toEqual([
      ['s1', 'confirmed'],
      ['s2', 'confirmed'],
    ]);
  });
});

// Sprint 7.3 (P3, P4): Canopy's own session belongs to no repo, starts a repo's lead and never is one.
describe("Canopy's own session's starts (sprint 7.3)", () => {
  function canopySetup(workflow: boolean, lead?: string) {
    const s = setup();
    s.sessions.push(
      entry('canopy', 'Canopy', {
        repoPath: '/data/canopy-session',
        folder: '/data/canopy-session',
        branch: undefined,
        canopy: true,
      }),
    );
    const actions = s.world.actions;
    if (actions === undefined) throw new Error('no actions');
    const world: ActionToolsWorld = {
      ...s.world,
      actions: {
        ...actions,
        runningLead: (repoPath) => (repoPath === paths.repo ? lead : undefined),
      },
      repos: () =>
        Promise.resolve([{ name: 'app', path: paths.repo, plan: { kind: 'none' }, workflow }]),
    };
    const as = (caller: string) => (name: string, args: Record<string, unknown>) =>
      callActionTool(world, caller, name, args) ?? Promise.reject(new Error('no tool'));
    return { ...s, canopy: as('canopy'), lead: as('lead') };
  }

  it('names a repo, since it has none', async () => {
    const { canopy, asks } = canopySetup(true);
    const refused = {
      kind: 'error',
      message: expect.stringContaining("Canopy's own session belongs to no repo") as unknown,
    };
    expect(await canopy('start_session', { where: 'folder' })).toMatchObject(refused);
    expect(
      await canopy('start_sessions', { sessions: [{ where: 'folder', prompt: 'do two things' }] }),
    ).toMatchObject({
      kind: 'error',
      message: expect.stringContaining(
        "Entry 1: Canopy's own session belongs to no repo",
      ) as unknown,
    });
    expect(asks.list()).toEqual([]);
  });

  it("asks to start /canopy:batch in a repo's own folder, waiting for the user's Confirm", async () => {
    const { canopy, asks, done } = canopySetup(true);
    expect(
      await canopy('start_session', {
        repo: 'app',
        where: 'folder',
        prompt: '/canopy:batch T1-1 T1-2',
      }),
    ).toMatchObject({ kind: 'ok' });
    const ask = only(asks);
    expect(ask).toMatchObject({
      caller: { sessionId: 'canopy', name: 'Canopy' },
      title: 'Start a session in app’s own folder',
      prompt: '/canopy:batch T1-1 T1-2',
    });
    expect(done).toEqual([]);
  });

  it('asks nothing for a workflow command in a repo whose Workflow plugin is off', async () => {
    const { canopy, asks } = canopySetup(false);
    expect(
      await canopy('start_session', { repo: 'app', where: 'folder', prompt: '/canopy:batch T1-1' }),
    ).toEqual({
      kind: 'error',
      message:
        "app's Workflow plugin is off, so /canopy:batch wouldn't run there: nothing was asked. The user turns it on in Canopy's Settings.",
    });
    expect(asks.list()).toEqual([]);
  });

  it("refuses a /canopy:batch start while the repo's lead runs, for any caller, and asks nothing (T5-100)", async () => {
    const { canopy, lead, asks } = canopySetup(true, 'canopy-lead');
    const why =
      "canopy-lead leads app's batch and runs now, and a second session for a batch would lead nothing while it runs. Message canopy-lead instead, or ask the user, who can end it or pick *No lead* on its card first.";
    expect(
      await canopy('start_session', { repo: 'app', where: 'folder', prompt: '/canopy:batch T1-1' }),
    ).toEqual({ kind: 'error', message: `Nothing was asked: ${why}` });
    expect(
      await lead('start_sessions', {
        sessions: [
          { where: 'new_worktree', branch: 'task-t1-8-x', prompt: 'build it now' },
          { where: 'new_worktree', branch: 'task-t1-9-x', prompt: '/canopy:batch T1-9' },
        ],
      }),
    ).toEqual({
      kind: 'error',
      message: `Nothing was asked; fix these and ask again:\nEntry 2: ${why}`,
    });
    expect(asks.list()).toEqual([]);
    // Another first command is asked as before.
    await canopy('start_session', { repo: 'app', where: 'folder', prompt: 'prompt hello there' });
    expect(only(asks).details.join(' ')).not.toContain('canopy-lead');
  });
});

describe('a `/canopy:` first command names a skill of the plugin (T5-134, #222)', () => {
  const skills = ['batch', 'plan-batch', 'plan-init', 'sprint-plan', 'sprint-start', 'task'].map(
    (name) => ({ name, use: `Use ${name}`, manual: false }),
  );
  function skillSetup(workflow: boolean) {
    const s = setup();
    s.sessions.push(
      entry('canopy', 'Canopy', {
        repoPath: '/data/canopy-session',
        folder: '/data/canopy-session',
        branch: undefined,
        canopy: true,
      }),
    );
    const world: ActionToolsWorld = {
      ...s.world,
      skills,
      repos: () =>
        Promise.resolve([{ name: 'app', path: paths.repo, plan: { kind: 'none' }, workflow }]),
    };
    const as = (caller: string) => (name: string, args: Record<string, unknown>) =>
      callActionTool(world, caller, name, args) ?? Promise.reject(new Error('no tool'));
    return { ...s, canopy: as('canopy'), lead: as('lead') };
  }
  const names =
    'The skills: `/canopy:batch`, `/canopy:plan-batch`, `/canopy:plan-init`, `/canopy:sprint-plan`, `/canopy:sprint-start`, `/canopy:task`.';

  it("refuses an unknown name for Canopy's own session, naming the nearest skill, and asks nothing", async () => {
    const { canopy, asks } = skillSetup(true);
    expect(
      await canopy('start_session', { repo: 'app', where: 'folder', prompt: '/canopy:plan init' }),
    ).toEqual({
      kind: 'error',
      message: `\`/canopy:plan\` is none of Canopy's workflow skills, and its session would stop on Claude Code's Unknown command: nothing was asked. Did you mean \`/canopy:plan-init\`? ${names}`,
    });
    expect(asks.list()).toEqual([]);
  });

  it("refuses one entry of a repo session's start_sessions, and the batch with it", async () => {
    const { lead, asks } = skillSetup(true);
    expect(
      await lead('start_sessions', {
        sessions: [
          { item: 'T1-1', where: 'new_worktree', prompt: '/canopy:task start T1-1' },
          { item: 'T1-2', where: 'new_worktree', prompt: '/canopy:tasks start T1-2' },
          { item: 'T1-3', where: 'new_worktree', prompt: '/canopy:sprint 1.2' },
        ],
      }),
    ).toEqual({
      kind: 'error',
      message: expect.stringMatching(
        /^Nothing was asked; fix these and ask again:\nEntry 2: `\/canopy:tasks` is none of .* Did you mean `\/canopy:task`\? .*\nEntry 3: `\/canopy:sprint` is none of .* Did you mean `\/canopy:sprint-plan` or `\/canopy:sprint-start`\? /s,
      ) as unknown,
    });
    expect(asks.list()).toEqual([]);
  });

  it('asks a known skill, and any prompt that names none', async () => {
    const { lead, asks } = skillSetup(true);
    expect(
      await lead('start_session', {
        item: 'T1-1',
        where: 'new_worktree',
        prompt: '/canopy:plan-init docs/roadmap.md',
      }),
    ).toMatchObject({ kind: 'ok' });
    expect(
      await lead('start_session', { item: 'T1-2', where: 'new_worktree', prompt: 'fix the typo' }),
    ).toMatchObject({ kind: 'ok' });
    expect(asks.list()).toHaveLength(2);
  });

  it("checks nothing in a repo whose Workflow plugin is off: its sessions get no plugin of Canopy's", async () => {
    const { lead, canopy, asks } = skillSetup(false);
    expect(
      await lead('start_session', {
        item: 'T1-1',
        where: 'new_worktree',
        prompt: '/canopy:mine x',
      }),
    ).toMatchObject({ kind: 'ok' });
    expect(asks.list()).toHaveLength(1);
    // Canopy's own session is refused there for the plugin, as before.
    expect(
      await canopy('start_session', { repo: 'app', where: 'folder', prompt: '/canopy:plan init' }),
    ).toMatchObject({
      kind: 'error',
      message: expect.stringContaining('Workflow plugin is off') as unknown,
    });
  });
});

describe('modes (sprint 7.6)', () => {
  const items = { sessions: [{ item: 'T1-1', prompt: 'build it now' }] };

  it('puts the mode menu on a start that makes a batch, pre-set, in its band (P3; 7.4: three modes)', async () => {
    const { call, asks, notices, world } = setup();
    const actions = world.actions as ActionModel;
    const set: string[] = [];
    actions.startMode = (caller, repoPath) =>
      caller === 'lead' && repoPath === paths.repo ? { preset: 'semi-auto' } : undefined;
    actions.setMode = (repoPath, caller, mode) => {
      set.push(`${repoPath} ${caller} ${mode}`);
      return Promise.resolve(true);
    };
    await call('start_sessions', items);
    const ask = only(asks);
    expect(ask.choices).toEqual([
      { id: SEMI_AUTO_CHOICE, label: 'Semi-auto', on: true },
      { id: FULL_AUTO_CHOICE, label: 'Full-auto', on: false },
    ]);
    expect(ask.band).toEqual({
      semi: SEMI_AUTO_CHOICE,
      full: FULL_AUTO_CHOICE,
      rows: MODE_TABLE,
      still: MODES_STILL,
      issuesOff: ISSUES_OFF_BAND, // T5-155: the repo's Issues is off
    });
    await asks.confirm(ask.id, ['row-1', SEMI_AUTO_CHOICE]);
    expect(set).toEqual([`${paths.repo} lead semi-auto`]);
    expect(notices.at(-1)?.[1]).toContain("Your batch is semi-auto, by the user's choice");
  });

  it('keeps full-auto when both are on, pre-set from full-auto, and tells the lead to merge and propose (7.4, P3)', async () => {
    const { call, asks, notices, world } = setup();
    const actions = world.actions as ActionModel;
    const set: string[] = [];
    actions.startMode = () => ({ preset: 'full-auto' });
    actions.setMode = (_repoPath, _caller, mode) => {
      set.push(mode);
      return Promise.resolve(true);
    };
    await call('start_sessions', items);
    const ask = only(asks);
    expect(ask.choices.map((c) => c.on)).toEqual([true, true]);
    await asks.confirm(ask.id, ['row-1', SEMI_AUTO_CHOICE, FULL_AUTO_CHOICE]);
    expect(set).toEqual(['full-auto']);
    const said = notices.at(-1)?.[1] ?? '';
    expect(said).toContain("Your batch is full-auto, by the user's choice");
    expect(said).toContain('call `merge` with no question');
    expect(said).toContain('`propose`');
    // T5-155: the repo's Issues is off, and the lead hears its merge would stop; T5-165: of Canopy's own setting.
    expect(said).toContain(
      "Canopy's own Issues setting for this repo (in Canopy's window: Settings → the repo → Issues; not GitHub's or GitLab's issues) is off, so a full-auto `merge` would stop at its first pull request: ask the user to turn it on there before the merge.",
    );
  });

  // T5-155 (decided by the maintainer): the start's menu and its outcome say a full-auto merge needs Issues on.
  it('says a full-auto merge needs the repo’s Issues on, and plainly when it’s off (T5-155)', async () => {
    const { call, asks, notices, world } = setup();
    const actions = world.actions as ActionModel;
    actions.startMode = () => ({ preset: 'full-auto' });
    actions.setMode = () => Promise.resolve(true);
    (world as { repos: ActionToolsWorld['repos'] }).repos = () =>
      Promise.resolve([{ name: 'app', path: paths.repo, plan: { kind: 'none' }, issues: true }]);
    await call('start_sessions', items);
    const ask = only(asks);
    expect(ask.band?.issuesOff).toBeUndefined(); // on: no warning
    expect(
      ask.band?.rows.find((r) => r.modes.length === 1 && r.text.includes('merges'))?.text,
    ).toBe(
      'merges the passed train, in order, with merge commits (needs Canopy’s Issues setting on for this repo)',
    );
    await asks.confirm(ask.id, ['row-1', SEMI_AUTO_CHOICE, FULL_AUTO_CHOICE]);
    expect(notices.at(-1)?.[1]).toContain(
      "A full-auto merge runs through the user's gh or glab, which needs Canopy's own Issues setting for this repo (in Canopy's window: Settings → the repo → Issues; not GitHub's or GitLab's issues) on: it is on.",
    );
    expect(ISSUES_OFF_BAND).toBe(
      'Canopy’s Issues setting for this repo (Settings → the repo) is off, so a full-auto merge would stop at its first pull request: turn it on there before the merge, or choose semi-auto.',
    );
  });

  // T5-154, the guard of the class `mode-wording`: the start's line names the mode the batch kept, never another.
  it('words the kept mode’s line by that mode, full-auto too (T5-154)', () => {
    for (const issues of [true, false]) {
      expect(keptLine('semi-auto', true, issues)).toMatch(/^Your batch is semi-auto, by /);
      expect(keptLine('semi-auto', true, issues)).toContain('the merge still ask');
      expect(keptLine('full-auto', true, issues)).toMatch(/^Your batch is full-auto, by /);
      expect(keptLine('full-auto', true, issues)).not.toContain('semi-auto');
      expect(keptLine('full-auto', false, issues)).toBe(
        'The user chose full-auto, but no branch joined a batch you lead: it stays manual.',
      );
    }
    expect(heldWhy('semi-auto', ['a: x', 'b: y'])).toContain('Your batch is semi-auto, but');
    expect(heldWhy('full-auto', ['a: x'])).toMatch(
      /^Your batch is full-auto, but .* a: x differs /,
    );
  });

  it('leaves the batch manual when the tick is off, and offers none when the start widens a batch (P3)', async () => {
    const { call, asks, notices, world } = setup();
    const actions = world.actions as ActionModel;
    let starts = true;
    const set: string[] = [];
    actions.startMode = () => (starts ? { preset: 'manual' } : undefined);
    actions.setMode = (repoPath) => {
      set.push(repoPath);
      return Promise.resolve(true);
    };
    await call('start_sessions', items);
    const ask = only(asks);
    expect(ask.choices[0]?.on).toBe(false);
    await asks.confirm(ask.id, ['row-1']);
    expect(set).toEqual([]);
    expect(notices.at(-1)?.[1]).not.toContain('semi-auto');

    starts = false;
    await call('start_sessions', { sessions: [{ item: 'T1-2', prompt: 'build it now' }] });
    expect(only(asks).band).toBeUndefined();
    expect(only(asks).choices).toEqual([]);
  });

  // T5-133: a `batch` or `train` read just after the Confirm listed only the sessions started so far, and the mode
  // before the tick applied: the batch hears the whole confirmed list and its tick before any session starts.
  it('tells the batch the confirmed rows and tick before the starts, and once they ended (T5-133)', async () => {
    const { call, asks, done, world } = setup();
    const actions = world.actions as ActionModel;
    const heard: string[] = [];
    actions.startMode = (caller) => (caller === 'lead' ? { preset: 'manual' } : undefined);
    actions.setMode = () => Promise.resolve(true);
    actions.startConfirmed = (repoPath, caller, names, mode) =>
      heard.push(
        `confirmed ${repoPath} ${caller} [${names.join(', ')}] ${String(mode)} after ${String(done.length)}`,
      );
    actions.startEnded = (repoPath, caller) =>
      heard.push(`ended ${repoPath} ${caller} after ${String(done.length)}`);
    await call('start_sessions', {
      sessions: [
        { item: 'T1-1', prompt: 'build it now' },
        { item: 'T1-2', prompt: 'build it now' },
      ],
    });
    const ask = only(asks);
    const branches = ask.rows.map((r) => /on (\S+),/.exec(r.title)?.[1]);
    // Row 2 unticked: only row 1 starts.
    await asks.confirm(ask.id, ['row-1', SEMI_AUTO_CHOICE]);
    expect(heard).toEqual([
      `confirmed ${paths.repo} lead [${String(branches[0])}] semi-auto after 0`,
      `ended ${paths.repo} lead after ${String(done.length)}`,
    ]);
    expect(done.length).toBeGreaterThan(0);

    // A start that widens a batch carries no tick: the batch keeps its mode.
    actions.startMode = () => undefined;
    heard.length = 0;
    const before = done.length;
    await call('start_session', { item: 'T1-3', prompt: 'build it now' });
    await asks.confirm(only(asks).id, []);
    expect(heard).toEqual([
      `confirmed ${paths.repo} lead [T1-3] undefined after ${String(before)}`,
      `ended ${paths.repo} lead after ${String(done.length)}`,
    ]);
  });

  // T5-154, the guard of the class `mode-wording`: each text naming the mode takes it from the batch, full-auto too.
  for (const mode of ['semi-auto', 'full-auto'] as const) {
    it(`runs an ask its ${mode} batch covers with no Confirm, and says so in its mode (P4, T5-154)`, async () => {
      const { call, asks, notices, hows, world, done } = setup();
      const actions = world.actions as ActionModel;
      const scopes: unknown[] = [];
      actions.semiAuto = (caller, _repo, scope) => {
        scopes.push(scope);
        return caller === 'lead' ? mode : undefined;
      };
      const answer = await call('end_sessions', { sessions: ['one', 'two'] });
      expect(answer).toEqual({
        kind: 'ok',
        value: {
          ran: 'with no Confirm: End 2 sessions',
          next: `Your batch is ${mode}, by the user's choice at its start. The outcome comes as a notice from Canopy.`,
        },
      });
      expect(scopes).toEqual([{ kind: 'end', sessionIds: ['s1', 's2'] }]);
      expect(asks.list()).toEqual([]);
      await expect.poll(() => notices.length).toBe(1);
      expect(done).toEqual(['end s1', 'end s2']);
      // T5-104: main hears no Confirm happened, so *Activity* names the batch's mode's lead's ask.
      expect(hows).toEqual([
        ['s1', mode],
        ['s2', mode],
      ]);
      expect(notices[0]?.[1]).toBe(
        `Ran with no Confirm (your batch is ${mode}, by the user's choice at its start) "End 2 sessions":\n1. one: one is ended.\n2. two: two is ended.`,
      );
      expect(asks.done().map((d) => d.title)).toEqual(['End 2 sessions']);
    });
  }

  it('keeps a removal with a changed local copy waiting for Confirm, alone or in a batch (T5-54)', async () => {
    const folder = worktree('task-t1-9-z');
    sh(folder, 'config', 'core.excludesFile', '/dev/null');
    writeFileSync(join(folder, '.gitignore'), '.env\n');
    sh(folder, 'add', '.gitignore');
    sh(folder, 'commit', '-q', '-m', 'ignore');
    sh(paths.repo, 'merge', '-q', '--no-edit', sh(folder, 'rev-parse', 'HEAD'));
    sh(paths.repo, 'update-ref', 'refs/remotes/origin/main', sh(paths.repo, 'rev-parse', 'main'));
    // Fixture values of the test's own: the worktree's copy changed.
    writeFileSync(join(paths.repo, '.env'), 'A=1');
    writeFileSync(join(folder, '.env'), 'A=2');
    const { call, asks, world } = setup();
    const scopes: unknown[] = [];
    (world.actions as ActionModel).semiAuto = (_caller, _repo, scope) => {
      scopes.push(scope);
      return 'full-auto';
    };
    // T5-159: each answer says it waits for the user after all, in the batch's mode, and names the copy.
    const why =
      "Your batch is full-auto, but this ask waits for the user's Confirm: task-t1-9-z: .env differs from the repo folder's, and a changed local copy is the user's to decide. Nothing ended your batch's mode.";
    for (const answer of [
      await call('remove_worktree', { branch: 'task-t1-9-z' }),
      await call('remove_worktrees', { branches: ['task-t1-9-z'] }),
    ])
      expect(answer).toMatchObject({
        kind: 'ok',
        value: { waiting: expect.any(String) as unknown, why },
      });
    expect(scopes).toHaveLength(2);
    expect(asks.list().map((a) => a.kind)).toEqual(['remove_worktree', 'remove_worktrees']);
    expect(asks.list()[1]?.rows[0]?.title).toContain('its .env differs from the repo folder’s');
    expect(asks.done()).toEqual([]);
    expect(existsSync(folder)).toBe(true);
  });

  it('tells main a session it ended ran with no Confirm, by `end_session` and by a removal (T5-104)', async () => {
    const folder = worktree('task-t1-9-z');
    sh(paths.repo, 'merge', '-q', '--no-edit', sh(folder, 'rev-parse', 'HEAD'));
    sh(paths.repo, 'update-ref', 'refs/remotes/origin/main', sh(paths.repo, 'rev-parse', 'main'));
    writeFileSync(join(paths.repo, '.gitignore'), '');
    const { call, notices, hows, sessions, world } = setup();
    (world.actions as ActionModel).semiAuto = (caller) =>
      caller === 'lead' ? 'full-auto' : undefined; // T5-154: its mode
    await call('end_session', { session: 'one' });
    await expect.poll(() => notices.length).toBe(1);
    sessions.push(entry('s9', 'nine', { folder, branch: 'task-t1-9-z' }));
    await call('remove_worktrees', { branches: ['task-t1-9-z'] });
    await expect.poll(() => notices.length).toBe(2);
    expect(existsSync(folder)).toBe(false);
    expect(hows).toEqual([
      ['s1', 'full-auto'],
      ['s9', 'full-auto'],
    ]);
  });

  it('waits for Confirm when the batch doesn’t cover it, and names each ask’s scope (P4)', async () => {
    const { call, asks, trees, world } = setup();
    const actions = world.actions as ActionModel;
    const scopes: unknown[] = [];
    actions.semiAuto = (_caller, _repo, scope) => {
      scopes.push(scope);
      return undefined;
    };
    trees.push({ path: `${paths.repo}-one`, branch: 'task-one' } as Worktree);
    await call('end_session', { session: 'one' });
    await call('start_session', { where: 'worktree', branch: 'task-one', prompt: 'go on please' });
    await call('start_sessions', {
      sessions: [{ where: 'worktree', branch: 'task-one', prompt: 'go on please' }],
    });
    expect(asks.list()).toHaveLength(3);
    expect(scopes).toEqual([
      { kind: 'end', sessionIds: ['s1'] },
      { kind: 'restart', branches: ['task-one'] },
      { kind: 'restart', branches: ['task-one'] },
    ]);
    // A new plan item's start is never the batch's to run with no Confirm: it names no scope.
    await call('start_sessions', items);
    expect(scopes).toHaveLength(3);
  });
});

// T5-102: a `/canopy:batch` start while the repo's lead is closed with branches of its batch to merge is refused too.
describe('a /canopy:batch start beside a closed lead (T5-102)', () => {
  function closedSetup(closed: { name: string; left: number } | undefined) {
    const s = setup();
    const actions = s.world.actions;
    if (actions === undefined) throw new Error('no actions');
    const world: ActionToolsWorld = {
      ...s.world,
      actions: {
        ...actions,
        runningLead: () => undefined,
        closedLead: (repoPath) => (repoPath === paths.repo ? closed : undefined),
      },
      repos: () =>
        Promise.resolve([
          { name: 'app', path: paths.repo, plan: { kind: 'none' }, workflow: true },
        ]),
    };
    const lead = (name: string, args: Record<string, unknown>) =>
      callActionTool(world, 'lead', name, args) ?? Promise.reject(new Error('no tool'));
    return { ...s, lead };
  }

  it('refuses it, naming the closed lead and its branches left, and asks nothing', async () => {
    const { lead, asks } = closedSetup({ name: 'Session 4', left: 2 });
    const why =
      "Session 4 leads app's batch and is closed with 2 branches of it still to merge, and a second session for a batch would lead nothing until they merge. Ask the user, who can reopen Session 4, or pick *No lead* on its card first.";
    expect(await lead('start_session', { where: 'folder', prompt: '/canopy:batch T1-1' })).toEqual({
      kind: 'error',
      message: `Nothing was asked: ${why}`,
    });
    expect(
      await lead('start_sessions', {
        sessions: [{ where: 'folder', prompt: '/canopy:batch T1-9' }],
      }),
    ).toEqual({
      kind: 'error',
      message: `Nothing was asked; fix these and ask again:\nEntry 1: ${why}`,
    });
    expect(asks.list()).toEqual([]);
  });

  it('says one branch in the singular', async () => {
    const { lead } = closedSetup({ name: 'Session 4', left: 1 });
    expect(
      await lead('start_session', { where: 'folder', prompt: '/canopy:batch T1-1' }),
    ).toMatchObject({
      kind: 'error',
      message: expect.stringContaining('is closed with 1 branch of it still to merge') as unknown,
    });
  });

  it('asks as before with no closed lead holding the batch, and for any other first command', async () => {
    const free = closedSetup(undefined);
    expect(
      await free.lead('start_session', { where: 'folder', prompt: '/canopy:batch T1-1' }),
    ).toMatchObject({ kind: 'ok' });
    const held = closedSetup({ name: 'Session 4', left: 2 });
    expect(
      await held.lead('start_session', { where: 'folder', prompt: 'prompt hello there' }),
    ).toMatchObject({ kind: 'ok' });
  });
});
