import { describe, expect, it } from 'vitest';

import { itemOf, workOut, type BranchFacts, type BranchVerdict } from './rule';

const NOW = 10_000;

/** A branch gated green on its head, `main` in it, waiting on nothing: clear on its own. */
function ready(branch: string, over: Partial<BranchFacts> = {}): BranchFacts {
  const head = over.head ?? `${branch}-head-sha`;
  return {
    branch,
    head,
    hasMain: true,
    merged: false,
    gate: { sha: head, result: 'passed', at: 100 },
    markdownSinceGate: false,
    unmet: [],
    held: false,
    ...over,
  };
}

function verdicts(branches: BranchFacts[]): Map<string, BranchVerdict> {
  return new Map(workOut({ base: 'main', branches, now: NOW }).map((v) => [v.branch, v]));
}

function state(branches: BranchFacts[], branch: string): BranchVerdict {
  const v = verdicts(branches).get(branch);
  if (v === undefined) throw new Error(`no verdict for ${branch}`);
  return v;
}

describe('itemOf', () => {
  it('names a sprint or task branch by its plan item', () => {
    expect(itemOf('sprint-5.7-merge-order')).toBe('5.7');
    expect(itemOf('task-t2-30-api-light')).toBe('T2-30');
    expect(itemOf('feature-x')).toBeUndefined();
  });

  it('names a keyed plan’s branch by its keyed item (sprint 5.13)', () => {
    expect(itemOf('sprint-ops-1.2-two-plans')).toBe('ops-1.2');
    expect(itemOf('task-ops-t1-3-fix')).toBe('ops-T1-3');
  });
});

describe('workOut', () => {
  it('clears a branch gated green on its head with main in it and nothing to wait for', () => {
    const v = state([ready('sprint-5.7-merge-order')], 'sprint-5.7-merge-order');
    expect(v.state).toBe('clear');
    expect(v.place).toBe(1);
    expect(v.reason).toContain('gate green on sprint-');
    expect(v.readySince).toBe(NOW);
  });

  it('keeps a branch working with no gate, a failed gate, or a gate on an older commit', () => {
    const { gate, ...ungated } = ready('a');
    expect(gate?.result).toBe('passed');
    expect(state([ungated], 'a')).toMatchObject({
      state: 'working',
      reason: 'no gate on its head yet',
    });
    expect(
      state([ready('a', { gate: { sha: 'a-head-sha', result: 'failed', at: 1 } })], 'a').state,
    ).toBe('working');
    const old = state([ready('a', { gate: { sha: 'old1234567', result: 'passed', at: 1 } })], 'a');
    expect(old.state).toBe('working');
    expect(old.reason).toContain('its gate was on old1234');
  });

  it('shows a gate running on the head as gating', () => {
    expect(
      state([ready('a', { gate: { sha: 'a-head-sha', result: 'running', at: 1 } })], 'a').state,
    ).toBe('gating');
  });

  it('keeps a gate on an older commit when only Markdown came after and a check passed on the head', () => {
    const facts = ready('a', {
      gate: { sha: 'old1234567', result: 'passed', at: 1 },
      markdownSinceGate: true,
    });
    expect(state([facts], 'a').state).toBe('working');
    expect(state([{ ...facts, check: { sha: 'a-head-sha', at: 2 } }], 'a').state).toBe('clear');
    // Code since the gate: the check doesn't keep it.
    expect(
      state([{ ...facts, markdownSinceGate: false, check: { sha: 'a-head-sha', at: 2 } }], 'a')
        .state,
    ).toBe('working');
  });

  it("needs main when the default branch's tip isn't in the head", () => {
    const v = state([ready('a', { hasMain: false })], 'a');
    expect(v.state).toBe('needs-main');
    expect(v.reason).toContain('bring main in');
  });

  it('waits on its unmet constraints before anything else, and names them', () => {
    const v = state(
      [
        ready('task-t3-5-icons', {
          hasMain: false,
          unmet: [{ on: '3.2', why: 'both edit src/cli.ts' }],
        }),
      ],
      'task-t3-5-icons',
    );
    expect(v.state).toBe('waiting');
    expect(v.waitsOn).toEqual([{ on: '3.2', why: 'both edit src/cli.ts' }]);
    expect(v.reason).toBe('waits on 3.2 (both edit src/cli.ts)');
  });

  it('clears one branch at a time: the one ready longest; the other waits on it', () => {
    const all = verdicts([
      ready('task-t1-2-b', { readySince: 50 }),
      ready('task-t1-1-a', { readySince: 20 }),
    ]);
    expect(all.get('task-t1-1-a')).toMatchObject({ state: 'clear', place: 1 });
    expect(all.get('task-t1-2-b')).toMatchObject({
      state: 'waiting',
      place: 2,
      waitsOn: [{ on: 'T1-1', why: 'clear to merge first' }],
    });
  });

  it('puts a branch it waits on first in the order', () => {
    const all = verdicts([
      ready('task-t3-5-icons', {
        gate: { sha: 'task-t3-5-icons-head-sha', result: 'passed', at: 1 },
        unmet: [{ on: '3.2', why: 'shared file' }],
      }),
      ready('sprint-3.2-forecast', { hasMain: false }),
    ]);
    expect(all.get('sprint-3.2-forecast')).toMatchObject({ state: 'needs-main', place: 1 });
    expect(all.get('task-t3-5-icons')).toMatchObject({ state: 'waiting', place: 2 });
  });

  it('never clears a held branch, and the next one goes instead', () => {
    const all = verdicts([
      ready('a', { readySince: 1, held: true }),
      ready('b', { readySince: 2 }),
    ]);
    expect(all.get('a')).toMatchObject({ state: 'held' });
    expect(all.get('a')?.place).toBeUndefined();
    expect(all.get('b')).toMatchObject({ state: 'clear', place: 1 });
  });

  it('clears a branch put ahead before one ready longer, once its own conditions are met', () => {
    const all = verdicts([
      ready('a', { readySince: 1 }),
      ready('b', { readySince: 2, aheadAt: 5 }),
    ]);
    expect(all.get('b')).toMatchObject({ state: 'clear', place: 1 });
    expect(all.get('a')).toMatchObject({ state: 'waiting', place: 2 });
    // Put ahead but not ready: the ready one is clear, and the other keeps its place first.
    const notReady = verdicts([
      ready('a', { readySince: 1 }),
      ready('b', { hasMain: false, aheadAt: 5 }),
    ]);
    expect(notReady.get('a')).toMatchObject({ state: 'clear' });
    expect(notReady.get('b')).toMatchObject({ state: 'needs-main', place: 1 });
  });

  it('shows a merged branch as merged, out of the order', () => {
    const v = state([ready('a', { merged: true })], 'a');
    expect(v).toMatchObject({ state: 'merged', reason: 'merged into main' });
    expect(v.place).toBeUndefined();
  });

  it('keeps when a branch first became ready, and forgets it when it stops being ready', () => {
    expect(state([ready('a', { readySince: 7 })], 'a').readySince).toBe(7);
    expect(state([ready('a', { readySince: 7, hasMain: false })], 'a').readySince).toBeUndefined();
  });
});
