import { describe, expect, it } from 'vitest';

import type { Plan, PlanTask } from '../../shared/plan';
import { overlay, type BranchPlan } from './overlay';

const task = (id: string, mark: PlanTask['status']['mark'] = 'planned', next = ''): PlanTask => ({
  id,
  phase: '1',
  text: `Task ${id}`,
  status: { mark, note: '' },
  next,
  line: 1,
});

const plan = (tasks: PlanTask[], extra: Partial<Plan> = {}): Plan => ({
  phases: [],
  sprints: [],
  tasks,
  deferred: [],
  changelog: [],
  problems: [],
  ...extra,
});

const branch = (name: string, own: Plan, ancestor: Plan | undefined): BranchPlan => ({
  branch: { name },
  plan: own,
  ancestor,
});

const summary = (rows: ReturnType<typeof overlay>) =>
  rows.tasks.map(
    (t) =>
      `${t.row.id} ${t.row.status.mark}${t.change ? ` ${t.change} ${t.branches.join('+')}` : ''}`,
  );

describe('overlays', () => {
  const ancestor = plan([task('T1-1'), task('T1-2'), task('T1-3')]);

  it('shows a changed, an added and a deleted row, tagged with the branch', () => {
    const own = plan([task('T1-1', 'done'), task('T1-3'), task('T1-4')]);
    const result = overlay('/r', 'main', ancestor, [branch('feat', own, ancestor)]);
    expect(summary(result)).toEqual([
      'T1-1 done changed feat',
      'T1-2 planned deleted feat',
      'T1-3 planned',
      'T1-4 planned added feat',
    ]);
  });

  it('shows a row two branches changed differently twice, and once when they agree', () => {
    const a = plan([task('T1-1', 'done'), task('T1-2', 'in-progress'), task('T1-3')]);
    const b = plan([task('T1-1', 'dropped'), task('T1-2', 'in-progress'), task('T1-3')]);
    const result = overlay('/r', 'main', ancestor, [
      branch('a', a, ancestor),
      branch('b', b, ancestor),
    ]);
    expect(summary(result)).toEqual([
      'T1-1 done changed a',
      'T1-1 dropped changed b',
      'T1-2 in-progress changed a+b',
      'T1-3 planned',
    ]);
  });

  it('measures a branch against its merge base: what the default branch did since isn’t undone', () => {
    // main finished T1-1 after the branch was cut; the branch only touched T1-3.
    const main = plan([task('T1-1', 'done'), task('T1-2'), task('T1-3')]);
    const own = plan([task('T1-1'), task('T1-2'), task('T1-3', 'in-progress')]);
    const result = overlay('/r', 'main', main, [branch('old', own, ancestor)]);
    expect(summary(result)).toEqual(['T1-1 done', 'T1-2 planned', 'T1-3 in-progress changed old']);
  });

  it('a row the default branch already has the same way, or already deleted, is no overlay', () => {
    const main = plan([task('T1-1', 'done'), task('T1-3')]);
    const own = plan([task('T1-1', 'done'), task('T1-3')]);
    expect(summary(overlay('/r', 'main', main, [branch('x', own, ancestor)]))).toEqual([
      'T1-1 done',
      'T1-3 planned',
    ]);
  });

  it('puts an added row after the row before it on its branch', () => {
    const own = plan([task('T1-0'), task('T1-1'), task('T1-9'), task('T1-2'), task('T1-3')]);
    expect(summary(overlay('/r', 'main', ancestor, [branch('x', own, ancestor)]))).toEqual([
      'T1-0 planned added x',
      'T1-1 planned',
      'T1-9 planned added x',
      'T1-2 planned',
      'T1-3 planned',
    ]);
  });

  it('a branch with no plan at its merge base adds every row main lacks', () => {
    const own = plan([task('T1-1'), task('T1-7')]);
    expect(summary(overlay('/r', 'main', ancestor, [branch('x', own, undefined)]))).toEqual([
      'T1-1 planned',
      'T1-7 planned added x',
      'T1-2 planned',
      'T1-3 planned',
    ]);
  });

  it('a row a branch broke is a problem, not a deleted row', () => {
    const own = plan([task('T1-1'), task('T1-3')], {
      problems: [{ file: 'r.md', line: 5, message: 'bad', cells: ['T1-2', 'Task T1-2'] }],
    });
    const result = overlay('/r', 'main', ancestor, [branch('x', own, ancestor)]);
    expect(summary(result)).toEqual(['T1-1 planned', 'T1-2 planned', 'T1-3 planned']);
    expect(result.problems.map((p) => p.branch)).toEqual(['x']);
  });

  it('tags a branch’s new problems and leaves out ones it inherited', () => {
    const old = { file: 'docs/roadmap.md', line: 3, message: 'old' };
    const fresh = { file: 'docs/roadmap.md', line: 9, message: 'new' };
    const base = plan([], { problems: [] });
    const anc = plan([], { problems: [old] });
    const own = plan([], { problems: [{ ...old, line: 4 }, fresh] });
    const result = overlay('/r', 'main', base, [branch('x', own, anc)]);
    expect(result.problems).toEqual([{ ...fresh, branch: 'x' }]);
  });

  it('ignores a sprint’s place in the queue when comparing', () => {
    const sprint = (id: string, queue: number) => ({
      id,
      slug: 's',
      phase: '1',
      status: { mark: 'planned' as const, note: '' },
      notes: '',
      queue,
      branch: `sprint-${id}-s`,
      line: queue + 10,
    });
    const anc = plan([], { sprints: [sprint('1.1', 0), sprint('1.2', 1)] });
    const own = plan([], { sprints: [sprint('1.0', 0), sprint('1.1', 1), sprint('1.2', 2)] });
    const result = overlay('/r', 'main', anc, [branch('x', own, anc)]);
    expect(result.sprints.map((s) => `${s.row.id}${s.change ? ` ${s.change}` : ''}`)).toEqual([
      '1.0 added',
      '1.1',
      '1.2',
    ]);
  });

  it('a branch on a deeper sprint changes that row only, never the one it extends (sprint 5.15)', () => {
    const sprint = (id: string, mark: 'planned' | 'in-progress', queue: number) => ({
      id,
      slug: 's',
      phase: '2',
      status: { mark, note: '' },
      notes: '',
      queue,
      branch: `sprint-${id}-s`,
      line: queue + 10,
    });
    const anc = plan([], { sprints: [sprint('2.4', 'planned', 0), sprint('2.4.1', 'planned', 1)] });
    const own = plan([], {
      sprints: [
        sprint('2.4', 'planned', 0),
        sprint('2.4.1', 'in-progress', 1),
        sprint('2.4.1.1', 'planned', 2),
      ],
    });
    const result = overlay('/r', 'main', anc, [branch('sprint-2.4.1-s', own, anc)]);
    expect(
      result.sprints.map(
        (s) =>
          `${s.row.id} ${s.row.status.mark}${s.change ? ` ${s.change} ${s.branches.join('+')}` : ''}`,
      ),
    ).toEqual([
      '2.4 planned',
      '2.4.1 in-progress changed sprint-2.4.1-s',
      '2.4.1.1 planned added sprint-2.4.1-s',
    ]);
  });
});
