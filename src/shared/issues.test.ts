import { describe, expect, it } from 'vitest';

import type { Overlaid, PlanSprint, PlanTask, RepoPlan } from './plan';
import { namedIssues } from './issues';

const task = (id: string, issues?: number[]): PlanTask => ({
  id,
  phase: '2',
  text: id,
  status: { mark: 'planned', note: '' },
  next: '',
  ...(issues === undefined ? {} : { issues }),
  line: 1,
});
const sprint = (id: string, issues?: number[]): PlanSprint => ({
  id,
  slug: 's',
  phase: '2',
  status: { mark: 'planned', note: '' },
  notes: '',
  branch: `sprint-${id}-s`,
  ...(issues === undefined ? {} : { issues }),
  line: 1,
});
const base = <T>(row: T, change?: Overlaid<T>['change']): Overlaid<T> => ({
  row,
  branches: change === undefined ? [] : ['b'],
  ...(change === undefined ? {} : { change }),
});

describe('namedIssues', () => {
  it('maps each issue to the sprints and tasks that name it, not deleted rows', () => {
    const plan: RepoPlan = {
      kind: 'plan',
      path: 'docs/roadmap.md',
      repo: '/r',
      base: 'main',
      branches: [],
      phases: [],
      sprints: [base(sprint('2.4', [12])), base(sprint('2.5'))],
      tasks: [
        base(task('T2-7', [12, 15])),
        base(task('T2-7', [12, 15]), 'changed'),
        base(task('T2-8', [20]), 'deleted'),
      ],
      deferred: [],
      changelog: [],
      problems: [],
    };
    expect([...namedIssues(plan)]).toEqual([
      [12, ['2.4', 'T2-7']],
      [15, ['T2-7']],
    ]);
    expect(namedIssues(undefined).size).toBe(0);
  });
});
