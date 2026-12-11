import { describe, expect, it } from 'vitest';

import type { Repo } from '../../shared/api';
import type { Overlaid, PlanSprint, PlanTask, RepoPlan } from '../../shared/plan';
import {
  planTabs,
  tabBody,
  watchesPlanPath,
  canStartSprint,
  canStartTask,
  inlinePieces,
  isRow,
  openSprints,
  refusedOnError,
  splitDone,
  splitTasks,
  sprintTree,
  sprintSessions,
  taskSessions,
  type PlanSession,
} from './plans-view';

const sprint = (
  id: string,
  mark: PlanSprint['status']['mark'],
  extra: Partial<PlanSprint> = {},
): PlanSprint => ({
  id,
  slug: 's',
  phase: id.split('.')[0] ?? '',
  status: { mark, note: '' },
  notes: '',
  branch: `sprint-${id}-s`,
  line: 1,
  ...extra,
});

const task = (id: string, mark: PlanTask['status']['mark']): PlanTask => ({
  id,
  phase: '2',
  text: id,
  status: { mark, note: '' },
  next: '',
  line: 1,
});

const base = <T>(row: T): Overlaid<T> => ({ row, branches: [] });

describe('inline Markdown', () => {
  it('splits code, bold, emphasis and links, keeping a link’s text only', () => {
    expect(
      inlinePieces('Run `pnpm e1` on **every** *Files* tab, see [ADR 0013](adr/x.md)'),
    ).toEqual([
      { kind: 'text', text: 'Run ' },
      { kind: 'code', text: 'pnpm e1' },
      { kind: 'text', text: ' on ' },
      { kind: 'strong', text: 'every' },
      { kind: 'text', text: ' ' },
      { kind: 'em', text: 'Files' },
      { kind: 'text', text: ' tab, see ADR 0013' },
    ]);
  });

  it('drops emphasis inside bold, which the view doesn’t nest', () => {
    expect(inlinePieces('**P1: a *Plans* view**')).toEqual([
      { kind: 'strong', text: 'P1: a Plans view' },
    ]);
  });

  it('leaves snake_case and lone stars alone', () => {
    expect(inlinePieces('a_b_c and 2 * 3')).toEqual([{ kind: 'text', text: 'a_b_c and 2 * 3' }]);
  });
});

describe('marks and lists', () => {
  const sessions: PlanSession[] = [
    { key: 's1', repoPath: '/r', branch: 'sprint-5.1-s', light: 'working', label: 'a' },
    { key: 's2', repoPath: '/r', branch: 'task-t2-16-wrap', light: 'idle', label: 'b' },
    { key: 's3', repoPath: '/other', branch: 'sprint-5.1-s', light: 'idle', label: 'c' },
  ];

  it('marks a session started from an item, whatever its branch (sprint 5.2, P1)', () => {
    const started: PlanSession[] = [
      {
        key: 's4',
        repoPath: '/r',
        branch: 'main',
        light: 'idle',
        label: 'd',
        item: { kind: 'sprint', id: '5.2' },
      },
      {
        key: 's5',
        repoPath: '/r',
        branch: 'main',
        light: 'idle',
        label: 'e',
        item: { kind: 'task', id: 'T2-9' },
      },
    ];
    expect(sprintSessions('/r', sprint('5.2', 'planned'), started).map((s) => s.label)).toEqual([
      'd',
    ]);
    expect(taskSessions('/r', task('T2-9', 'planned'), started).map((s) => s.label)).toEqual(['e']);
    expect(sprintSessions('/r', sprint('5.3', 'planned'), started)).toEqual([]);
  });

  it('starts sprints that aren’t done or dropped, and open tasks, never a deleted row', () => {
    expect(canStartSprint(base(sprint('5.2', 'planned')))).toBe(true);
    expect(canStartSprint(base(sprint('5.2', 'on-hold')))).toBe(true);
    expect(canStartSprint(base(sprint('5.1', 'done')))).toBe(false);
    expect(canStartSprint(base(sprint('5.1', 'dropped')))).toBe(false);
    expect(canStartSprint({ ...base(sprint('5.2', 'planned')), change: 'deleted' })).toBe(false);
    expect(canStartTask(base(task('T2-1', 'in-progress')))).toBe(true);
    expect(canStartTask(base(task('T2-1', 'done')))).toBe(false);
    expect(
      canStartTask({ ...base(task('T2-1', 'planned')), change: 'deleted', branches: ['b'] }),
    ).toBe(false);
  });

  it('marks the sessions on a sprint’s or a task’s branch, in the same repo only', () => {
    expect(
      sprintSessions('/r', sprint('5.1', 'in-progress'), sessions).map((s) => s.label),
    ).toEqual(['a']);
    expect(taskSessions('/r', task('T2-16', 'planned'), sessions).map((s) => s.label)).toEqual([
      'b',
    ]);
    expect(taskSessions('/r', task('T2-1', 'planned'), sessions)).toEqual([]);
  });

  it('folds away done and dropped tasks, unless a branch changed them (T5-7)', () => {
    const { closed, open } = splitTasks([
      base(task('T2-1', 'done')),
      base(task('T2-2', 'planned')),
      base(task('T2-3', 'dropped')),
      base(task('T2-4', 'on-hold')),
      base(task('T2-5', 'in-progress')),
      { row: task('T2-6', 'done'), change: 'changed' as const, branches: ['task-t2-6-x'] },
      { row: task('T2-7', 'dropped'), change: 'deleted' as const, branches: ['x'] },
    ]);
    expect(closed.map((t) => t.row.id)).toEqual(['T2-1', 'T2-3']);
    expect(open.map((t) => t.row.id)).toEqual(['T2-2', 'T2-4', 'T2-5', 'T2-6', 'T2-7']);
  });

  it('keeps open sprints with progress', () => {
    const progress = { done: 0, total: 2 };
    const sprints = [
      base(sprint('1.1', 'done', { progress, file: 'f' })),
      base(sprint('1.2', 'in-progress', { progress, file: 'f' })),
      base(sprint('1.3', 'planned', { progress, file: 'f' })),
      base(sprint('1.4', 'planned')),
      {
        row: sprint('1.5', 'in-progress', { progress, file: 'f' }),
        change: 'deleted' as const,
        branches: ['x'],
      },
    ];
    expect(openSprints(sprints).map((s) => s.row.id)).toEqual(['1.2', '1.3']);
  });

  it('folds away done sprints, unless a branch changed them', () => {
    const changed = { row: sprint('1.2', 'done'), change: 'changed' as const, branches: ['x'] };
    const { done, rest } = splitDone([
      base(sprint('1.1', 'done')),
      changed,
      base(sprint('1.3', 'planned')),
    ]);
    expect(done.map((s) => s.row.id)).toEqual(['1.1']);
    expect(rest.map((s) => s.row.id)).toEqual(['1.2', '1.3']);
  });
});

describe('sprints under the sprint they extend (sprint 5.15, P5)', () => {
  // The spike's plan, in queue order: 2.4 is done with open sprints under it, 2.7.1 has no 2.7 listed, 2.5.1 a branch
  // added, 2.4.3 is a done sprint under 2.4.
  const plan = [
    base(sprint('2.3', 'done')),
    base(sprint('2.4', 'done')),
    base(sprint('2.5', 'in-progress')),
    base(sprint('2.4.1', 'in-progress')),
    base(sprint('2.6', 'planned')),
    base(sprint('2.4.2', 'planned')),
    base(sprint('2.4.1.1', 'planned')),
    base(sprint('2.7.1', 'planned')),
    { row: sprint('2.5.1', 'planned'), change: 'added' as const, branches: ['sprint-2.5.1-x'] },
    base(sprint('2.4.3', 'done')),
  ];
  const shown = (tree: ReturnType<typeof sprintTree>) =>
    tree.rows.map((r) => `${'  '.repeat(r.depth)}${r.sprint.row.id}${r.dim ? ' dim' : ''}`);

  it('groups each sprint under its parent, which keeps its queue place; done ones fold', () => {
    const tree = sprintTree(plan, false);
    expect(shown(tree)).toEqual([
      '2.4 dim',
      '  2.4.1',
      '    2.4.1.1',
      '  2.4.2',
      '2.5',
      '  2.5.1',
      '2.6',
      '2.7.1',
    ]);
    expect(tree.folded.map((s) => s.row.id)).toEqual(['2.3', '2.4.3']);
  });

  it('unfolded, puts done top-level rows first, and a done sprint under its parent', () => {
    expect(shown(sprintTree(plan, true))).toEqual([
      '2.3',
      '2.4 dim',
      '  2.4.1',
      '    2.4.1.1',
      '  2.4.2',
      '  2.4.3',
      '2.5',
      '  2.5.1',
      '2.6',
      '2.7.1',
    ]);
  });

  it('takes the nearest listed ancestor as the parent', () => {
    const tree = sprintTree(
      [base(sprint('3.1', 'planned')), base(sprint('3.1.2.1', 'planned'))],
      false,
    );
    expect(shown(tree)).toEqual(['3.1', '  3.1.2.1']);
  });

  it('folds a done sprint with every sprint under it done, children and all', () => {
    const tree = sprintTree(
      [base(sprint('2.4', 'done')), base(sprint('2.4.1', 'done')), base(sprint('2.5', 'planned'))],
      false,
    );
    expect(shown(tree)).toEqual(['2.5']);
    expect(tree.folded.map((s) => s.row.id)).toEqual(['2.4', '2.4.1']);
    const done = [base(sprint('2.4', 'done')), base(sprint('2.4.1', 'done'))];
    expect(shown(sprintTree(done, true))).toEqual(['2.4', '  2.4.1']);
  });

  it('keeps a row two branches changed differently twice, its children after both', () => {
    const tree = sprintTree(
      [
        { row: sprint('2.4', 'in-progress'), change: 'changed' as const, branches: ['a'] },
        { row: sprint('2.4', 'dropped'), change: 'changed' as const, branches: ['b'] },
        base(sprint('2.4.1', 'planned')),
      ],
      false,
    );
    expect(shown(tree)).toEqual(['2.4', '2.4', '  2.4.1']);
  });

  it('leaves a plan with no deeper ids as before', () => {
    const flat = [
      base(sprint('1.1', 'done')),
      base(sprint('1.2', 'planned')),
      base(sprint('1.3', 'done')),
    ];
    const { done, rest } = splitDone(flat);
    expect(sprintTree(flat, false).rows.map((r) => r.sprint)).toEqual(rest);
    expect(sprintTree(flat, false).folded).toEqual(done);
    expect(sprintTree(flat, true).rows.map((r) => r.sprint)).toEqual([...done, ...rest]);
  });
});

describe('a busy Start (T5-5)', () => {
  const row = { repoPath: '/r', item: { kind: 'task', id: 'T1-2' } } as const;

  it('matches only the same item of the same repo', () => {
    expect(isRow(row, '/r', { kind: 'task', id: 'T1-2' })).toBe(true);
    expect(isRow(row, '/other', { kind: 'task', id: 'T1-2' })).toBe(false);
    expect(isRow(row, '/r', { kind: 'task', id: 'T1-3' })).toBe(false);
    expect(isRow(row, '/r', { kind: 'sprint', id: 'T1-2' })).toBe(false);
    expect(isRow(undefined, '/r', { kind: 'task', id: 'T1-2' })).toBe(false);
  });

  it('turns a call that throws into a refusal with its message', async () => {
    await expect(refusedOnError(Promise.resolve({ kind: 'places' }))).resolves.toEqual({
      kind: 'places',
    });
    await expect(refusedOnError(Promise.reject(new Error('gone')))).resolves.toEqual({
      kind: 'refused',
      reason: 'Couldn’t start: gone',
    });
  });
});

// Sprint 5.9: a tab per repo, and *Start a plan*.
describe('tabs and what each shows', () => {
  const repo = (path: string, extra: Partial<Repo> = {}): Repo => ({
    path,
    name: path.slice(1),
    worktrees: 'ask',
    found: 'show',
    collapsed: false,
    collapsedGroups: [],
    plan: { kind: 'none' },
    ...extra,
  });
  const source = { kind: 'canopy', path: 'docs/roadmap.md' } as const;
  const loaded: RepoPlan = {
    kind: 'plan',
    path: 'docs/roadmap.md',
    repo: '/a',
    base: 'main',
    branches: [],
    phases: [],
    sprints: [],
    tasks: [],
    deferred: [],
    changelog: [],
    problems: [],
  };
  const missing: RepoPlan = {
    kind: 'missing',
    repo: '/a',
    path: 'docs/roadmap.md',
    reason: 'docs/roadmap.md isn’t there on main.',
  };

  it('gives every repo whose folder is there a tab, with a plan source or not', () => {
    const repos = [repo('/a'), repo('/b', { plan: source }), repo('/c', { missing: true })];
    expect(planTabs(repos).map((r) => r.path)).toEqual(['/a', '/b']);
  });

  it('shows No plan yet for a repo with no source, by what its default path holds', () => {
    expect(tabBody(repo('/a'), undefined, 'none')).toEqual({ kind: 'no-plan', state: 'none' });
    expect(tabBody(repo('/a'), undefined, 'format')).toEqual({ kind: 'no-plan', state: 'format' });
    expect(tabBody(repo('/a'), undefined, 'other')).toEqual({ kind: 'no-plan', state: 'other' });
    expect(tabBody(repo('/a'), undefined, undefined)).toEqual({
      kind: 'no-plan',
      state: undefined,
    });
  });

  it('shows the plan, or waits for it, once the source is on', () => {
    expect(tabBody(repo('/a', { plan: source }), loaded, undefined)).toEqual({
      kind: 'plan',
      plan: loaded,
    });
    expect(tabBody(repo('/a', { plan: source }), undefined, undefined)).toEqual({
      kind: 'loading',
    });
  });

  it('offers Start a plan for a missing file only when nothing is at its path', () => {
    const on = repo('/a', { plan: source });
    expect(tabBody(on, missing, 'none')).toEqual({ kind: 'missing', plan: missing, start: true });
    expect(tabBody(on, missing, 'other')).toEqual({ kind: 'missing', plan: missing, start: false });
    expect(tabBody(on, missing, undefined)).toEqual({
      kind: 'missing',
      plan: missing,
      start: false,
    });
  });

  it('asks main what the plan path holds only for a tab with no plan to show', () => {
    expect(watchesPlanPath({ kind: 'no-plan', state: 'none' })).toBe(true);
    expect(watchesPlanPath({ kind: 'missing', plan: missing, start: true })).toBe(true);
    expect(watchesPlanPath({ kind: 'plan', plan: loaded })).toBe(false);
    expect(watchesPlanPath({ kind: 'loading' })).toBe(false);
  });
});
