import { describe, expect, it } from 'vitest';

import type { RepoBatch } from '../../shared/batch';
import { BATCH_TOOLS, callBatchTool, type BatchModel, type BatchToolsWorld } from './batch-tools';
import type { DirectoryEntry } from './directory';
import { TOOLS, type ToolAnswer } from './tools';

const REPO = { name: 'canopy', path: '/w/canopy', plan: { kind: 'none' as const } };

function entry(id: string, branch?: string): DirectoryEntry {
  return {
    id,
    repoPath: REPO.path,
    folder: `/w/${id}`,
    ...(branch === undefined ? {} : { branch }),
    number: 1,
    state: 'idle',
    startedAt: 1,
  } as DirectoryEntry;
}

const BATCH: RepoBatch = {
  repoPath: REPO.path,
  base: 'main',
  baseSha: 'b'.repeat(40),
  branches: [
    {
      branch: 'sprint-5.7-merge-order',
      item: '5.7',
      state: 'clear',
      place: 1,
      waitsOn: [],
      reason: 'gate green',
      sessionIds: ['me'],
      after: [],
      held: false,
      ahead: false,
    },
  ],
};

interface Calls {
  report: unknown[][];
  after: unknown[][];
}

function world(): { world: BatchToolsWorld; calls: Calls } {
  const calls: Calls = { report: [], after: [] };
  const batch: BatchModel = {
    batchOf: () => BATCH,
    check: () => Promise.resolve(),
    report: (...args) => {
      calls.report.push(args);
      return Promise.resolve({ kind: 'ok', sha: 'a'.repeat(40) });
    },
    mergeAfter: (...args) => {
      calls.after.push(args);
      return Promise.resolve();
    },
  };
  return {
    calls,
    world: {
      batch,
      sessions: () => [
        entry('me', 'sprint-5.7-merge-order'),
        entry('peer', 'task-t2-30-api-light'),
        entry('lead', 'main'),
      ],
      repos: () => Promise.resolve([REPO]),
    },
  };
}

/** The message of a refused call. */
async function refusal(answer: Promise<ToolAnswer>): Promise<string> {
  const a = await answer;
  if (a.kind !== 'error') throw new Error('the call was not refused');
  return a.message;
}

function call(w: BatchToolsWorld, caller: string, name: string, args: Record<string, unknown>) {
  const answer = callBatchTool(w, caller, name, args);
  if (answer === undefined) throw new Error(`${name} isn't a batch tool`);
  return answer;
}

describe('the batch tools', () => {
  it('are listed among the session API tools, and only `batch` reads', () => {
    expect(TOOLS.map((t) => t.name)).toEqual(
      expect.arrayContaining(['batch', 'gate', 'merge_after']),
    );
    expect(BATCH_TOOLS.filter((t) => t.annotations.readOnlyHint).map((t) => t.name)).toEqual([
      'batch',
    ]);
  });

  it("reads the caller's repo's batch, marking the caller", async () => {
    const { world: w } = world();
    const answer = await call(w, 'me', 'batch', {});
    expect(answer.kind).toBe('ok');
    const value = (answer as { value: { repo: string; branches: { sessions: unknown[] }[] } })
      .value;
    expect(value.repo).toBe('canopy');
    expect(value.branches[0]?.sessions).toEqual([{ id: 'me', name: 'Session 1', you: true }]);
    expect(await call(w, 'me', 'batch', { repo: 'nowhere' })).toMatchObject({ kind: 'error' });
  });

  it("reports a gate for the caller's own branch only", async () => {
    const { world: w, calls } = world();
    expect(await call(w, 'me', 'gate', { result: 'passed', commit: 'abc1234' })).toMatchObject({
      kind: 'ok',
      value: { branch: 'sprint-5.7-merge-order', state: 'clear' },
    });
    expect(calls.report).toEqual([
      ['/w/canopy', 'sprint-5.7-merge-order', 'gate', 'passed', 'abc1234'],
    ]);
    expect(
      await refusal(
        call(w, 'me', 'gate', {
          result: 'passed',
          commit: 'abc1234',
          branch: 'task-t2-30-api-light',
        }),
      ),
    ).toContain('your own branch');
    expect(
      await refusal(call(w, 'lead', 'gate', { result: 'passed', commit: 'abc1234' })),
    ).toContain('only a sprint or task branch');
    expect(await call(w, 'stranger', 'gate', { result: 'passed', commit: 'abc' })).toMatchObject({
      kind: 'error',
    });
    expect(await call(w, 'me', 'gate', { result: 'maybe', commit: 'abc' })).toMatchObject({
      kind: 'error',
    });
    expect(calls.report).toHaveLength(1);
  });

  it("declares and drops a merges-after for the caller's own branch only, with a reason", async () => {
    const { world: w, calls } = world();
    expect(
      await call(w, 'me', 'merge_after', { after: 'T2-30', reason: 'it adds to tools.ts first' }),
    ).toMatchObject({ kind: 'ok', value: { mergesAfter: 'T2-30' } });
    expect(await call(w, 'me', 'merge_after', { after: 'T2-30', drop: true })).toMatchObject({
      kind: 'ok',
      value: { dropped: 'T2-30' },
    });
    expect(await refusal(call(w, 'me', 'merge_after', { after: 'T2-30' }))).toContain('reason');
    expect(
      await refusal(
        call(w, 'peer', 'merge_after', {
          after: '2.14',
          reason: 'x',
          branch: 'sprint-5.7-merge-order',
        }),
      ),
    ).toContain('your own branch');
    expect(await call(w, 'me', 'merge_after', { after: '5.7', reason: 'x' })).toMatchObject({
      kind: 'error',
    });
    expect(calls.after).toEqual([
      ['/w/canopy', 'sprint-5.7-merge-order', 'T2-30', 'it adds to tools.ts first'],
      ['/w/canopy', 'sprint-5.7-merge-order', 'T2-30', undefined],
    ]);
  });

  it('answers undefined for a tool that is not one of its own', () => {
    expect(callBatchTool(world().world, 'me', 'sessions', {})).toBeUndefined();
  });
});
