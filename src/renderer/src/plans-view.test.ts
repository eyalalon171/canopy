import { describe, expect, it } from 'vitest';

import type { Overlaid, PlanSprint, PlanTask } from '../../shared/plan';
import {
  canStartSprint,
  canStartTask,
  inlinePieces,
  isRow,
  openSprints,
  refusedOnError,
  splitDone,
  splitTasks,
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
