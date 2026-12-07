import { describe, expect, it } from 'vitest';

import type { Overlaid, PlanSprint, PlanTask } from '../../shared/plan';
import {
  inlinePieces,
  openSprints,
  openTasks,
  splitDone,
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
    { repoPath: '/r', branch: 'sprint-5.1-s', light: 'working', label: 'a' },
    { repoPath: '/r', branch: 'task-t2-16-wrap', light: 'idle', label: 'b' },
    { repoPath: '/other', branch: 'sprint-5.1-s', light: 'idle', label: 'c' },
  ];

  it('marks the sessions on a sprint’s or a task’s branch, in the same repo only', () => {
    expect(
      sprintSessions('/r', sprint('5.1', 'in-progress'), sessions).map((s) => s.label),
    ).toEqual(['a']);
    expect(taskSessions('/r', task('T2-16', 'planned'), sessions).map((s) => s.label)).toEqual([
      'b',
    ]);
    expect(taskSessions('/r', task('T2-1', 'planned'), sessions)).toEqual([]);
  });

  it('keeps open tasks, and open sprints with progress', () => {
    const tasks = [
      task('T2-1', 'done'),
      task('T2-2', 'planned'),
      task('T2-3', 'dropped'),
      task('T2-4', 'on-hold'),
    ];
    expect(openTasks(tasks.map(base)).map((t) => t.row.id)).toEqual(['T2-2', 'T2-4']);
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
