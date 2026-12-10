import { describe, expect, it } from 'vitest';
import {
  branchItem,
  branchTiedTo,
  keyedId,
  planKeyProblem,
  splitKeyedId,
  sprintBranch,
  suggestPlanKey,
  taskBranchPrefix,
} from './plan';

describe('planKeyProblem', () => {
  it('takes lowercase letters and digits starting with a letter, at most 10', () => {
    for (const key of ['ops', 'o', 'ops2', 'abcdefghij'])
      expect(planKeyProblem(key)).toBeUndefined();
  });

  it('refuses an empty, long, uppercase, punctuated or digit-first key', () => {
    for (const key of ['', 'abcdefghijk', 'Ops', 'op-s', 'op.s', '2ops', 'op s'])
      expect(planKeyProblem(key)).toBeDefined();
  });

  it('refuses a key that looks like a task’s phase', () => {
    for (const key of ['t1', 't12']) expect(planKeyProblem(key)).toContain('task');
    expect(planKeyProblem('t')).toBeUndefined();
    expect(planKeyProblem('t1x')).toBeUndefined();
  });
});

describe('keyed ids', () => {
  it('writes a keyed plan’s id with its key, the first plan’s bare', () => {
    expect(keyedId('1.2', 'ops')).toBe('ops-1.2');
    expect(keyedId('T1-3', 'ops')).toBe('ops-T1-3');
    expect(keyedId('1.2')).toBe('1.2');
  });

  it('splits a keyed or bare id, and refuses anything else', () => {
    expect(splitKeyedId('ops-1.2')).toEqual({ key: 'ops', id: '1.2' });
    expect(splitKeyedId('ops-T1-3')).toEqual({ key: 'ops', id: 'T1-3' });
    expect(splitKeyedId('1.2')).toEqual({ id: '1.2' });
    expect(splitKeyedId('T1-3')).toEqual({ id: 'T1-3' });
    for (const text of ['ops:1.2', 'Ops-1.2', 'ops-', 'ops-1', 't1-3', 'ops-t1-3', ''])
      expect(splitKeyedId(text)).toBeUndefined();
  });
});

describe('branch names', () => {
  it('names a keyed plan’s branches with its key, and the first plan’s as before', () => {
    expect(sprintBranch('1.2', 'two plans', 'ops')).toBe('sprint-ops-1.2-two-plans');
    expect(sprintBranch('1.2', 'two plans')).toBe('sprint-1.2-two-plans');
    expect(taskBranchPrefix('T1-3', 'ops')).toBe('task-ops-t1-3-');
    expect(taskBranchPrefix('T1-3')).toBe('task-t1-3-');
  });

  it('never takes a keyed task branch for the bare task of the same id', () => {
    const bare = taskBranchPrefix('T1-3');
    for (const key of ['ops', 't', 'tools', 't1x'])
      expect(`${taskBranchPrefix('T1-3', key)}fix`.startsWith(bare)).toBe(false);
  });

  it('ties a branch to its plan by its key, and a branch with none to the first plan', () => {
    expect(branchItem('sprint-5.7-merge-order')).toEqual({ id: '5.7' });
    expect(branchItem('task-t2-30-api-light')).toEqual({ id: 'T2-30' });
    expect(branchItem('sprint-ops-1.2-two-plans')).toEqual({ key: 'ops', id: '1.2' });
    expect(branchItem('task-ops-t1-3-fix')).toEqual({ key: 'ops', id: 'T1-3' });
    expect(branchItem('task-t1x-t1-3-fix')).toEqual({ key: 't1x', id: 'T1-3' });
    expect(branchItem('task-t1-3-ops-fix')).toEqual({ id: 'T1-3' });
    expect(branchItem('sprint-1.2-ops-x')).toEqual({ id: '1.2' });
  });

  it('reads the names it writes back to the same item', () => {
    expect(branchItem(sprintBranch('1.2', 'x', 'ops'))).toEqual({ key: 'ops', id: '1.2' });
    expect(branchItem(`${taskBranchPrefix('T1-3', 'ops')}x`)).toEqual({ key: 'ops', id: 'T1-3' });
  });

  it('ties no other branch', () => {
    for (const branch of [
      'main',
      'feature-x',
      'sprint-x',
      'sprint-Ops-1.2-x',
      'task-ops-3-x',
      'plan-2026-12-10',
    ])
      expect(branchItem(branch)).toBeUndefined();
  });
});

describe('suggestPlanKey (sprint 5.13, P2)', () => {
  it('offers the file’s name without .md and *roadmap*, else its folder’s', () => {
    expect(suggestPlanKey('docs/ops-roadmap.md', [])).toBe('ops');
    expect(suggestPlanKey('ops/roadmap.md', [])).toBe('ops');
    expect(suggestPlanKey('docs/Infra_Plan.md', [])).toBe('infraplan');
    expect(suggestPlanKey('2026-plan.md', [])).toBe('plan');
  });

  it('offers plan2, plan3… when the name gives no key or a taken one', () => {
    expect(suggestPlanKey('roadmap.md', [])).toBe('plan2');
    expect(suggestPlanKey('ops/roadmap.md', ['ops'])).toBe('plan2');
    expect(suggestPlanKey('t1/roadmap.md', ['plan2'])).toBe('plan3');
  });
});

describe('branchTiedTo (sprint 5.13, P3)', () => {
  const keys = ['ops'];
  it('ties a keyed item’s branch to its plan only, and a bare item’s to the first only', () => {
    expect(branchTiedTo('sprint-ops-1.2-x', 'ops', keys)).toBe(true);
    expect(branchTiedTo('sprint-ops-1.2-x', undefined, keys)).toBe(false);
    expect(branchTiedTo('task-t1-3-x', undefined, keys)).toBe(true);
    expect(branchTiedTo('task-t1-3-x', 'ops', keys)).toBe(false);
  });

  it('ties any other branch, or one with a key no plan has, to every plan', () => {
    for (const branch of ['notes', 'plan-2026-12-10', 'sprint-infra-1.2-x']) {
      expect(branchTiedTo(branch, undefined, keys)).toBe(true);
      expect(branchTiedTo(branch, 'ops', keys)).toBe(true);
    }
  });
});
