import { describe, expect, it } from 'vitest';

import type { RepoBatch, TrainView } from '../../shared/batch';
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
  /** Sprint 5.18: the train calls. */
  train: unknown[][];
}

/** The repo's train (sprint 5.18), led by `lead`. */
const TRAIN: TrainView = {
  state: 'built',
  lead: 'lead',
  commit: 'c'.repeat(40),
  cars: ['sprint-5.7-merge-order', 'task-t2-30-api-light'],
  reason: 'built as ccccccc',
};

function world(): { world: BatchToolsWorld; calls: Calls } {
  const calls: Calls = { report: [], after: [], train: [] };
  const batch: BatchModel = {
    coordinatorOf: () => 'lead',
    trainOf: () => TRAIN,
    trainBuild: (...args) => {
      calls.train.push(['build', ...args]);
      return Promise.resolve({ kind: 'ok', train: TRAIN });
    },
    trainDrop: (...args) => {
      calls.train.push(['drop', ...args]);
      return Promise.resolve({ kind: 'ok', dropped: [args[2]] });
    },
    trainReport: (...args) => {
      calls.train.push(['report', ...args]);
      return Promise.resolve({ kind: 'ok', sha: 'c'.repeat(40) });
    },
    trainOwn: (...args) => {
      calls.train.push(['own', ...args]);
      return Promise.resolve({ kind: 'ok', branch: args[2] });
    },
    trainAdopt: (...args) => {
      calls.train.push(['adopt', ...args]);
      return Promise.resolve({ kind: 'ok', branch: 'task-t2-30-api-light' });
    },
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
        entry('lead', 'plan-2026-12-12'),
        entry('other', 'main'),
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
      await refusal(call(w, 'other', 'gate', { result: 'passed', commit: 'abc1234' })),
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

  it("routes the lead's gate on the train's commit to the train, and its plan branch's check to its branch (5.18)", async () => {
    const { world: w, calls } = world();
    expect(await call(w, 'lead', 'gate', { result: 'passed', commit: 'ccccccc' })).toMatchObject({
      kind: 'ok',
      value: { train: 'c'.repeat(40), state: 'built' },
    });
    expect(calls.train).toEqual([['report', '/w/canopy', 'lead', 'gate', 'passed', 'ccccccc']]);
    await call(w, 'lead', 'gate', { result: 'passed', commit: 'abc1234', kind: 'check' });
    expect(calls.report).toEqual([['/w/canopy', 'plan-2026-12-12', 'check', 'passed', 'abc1234']]);
    // Another session's gate on the train's commit is its own branch's report, which the service refuses.
    await call(w, 'me', 'gate', { result: 'passed', commit: 'ccccccc' });
    expect(calls.train).toHaveLength(1);
  });

  it("reads the train for anyone, and builds or drops for the repo's lead only (5.18)", async () => {
    const { world: w, calls } = world();
    expect(await call(w, 'me', 'train', {})).toMatchObject({
      kind: 'ok',
      value: { repo: 'canopy', state: 'built', cars: TRAIN.cars },
    });
    expect(await call(w, 'lead', 'train', { action: 'read' })).toMatchObject({
      value: { you: 'lead' },
    });
    expect(await refusal(call(w, 'me', 'train', { action: 'build' }))).toContain(
      "Only this repo's lead",
    );
    expect(await call(w, 'lead', 'train', { action: 'build', branches: ['5.7'] })).toMatchObject({
      kind: 'ok',
      value: { state: 'built' },
    });
    expect(
      await refusal(call(w, 'lead', 'train', { action: 'build', branches: 'T2-30' })),
    ).toContain('`branches`');
    expect(await refusal(call(w, 'lead', 'train', { action: 'drop', branch: 'T2-30' }))).toContain(
      'reason',
    );
    expect(
      await call(w, 'lead', 'train', { action: 'drop', branch: 'T2-30', reason: 'its e2e failed' }),
    ).toMatchObject({ kind: 'ok', value: { dropped: ['T2-30'] } });
    expect(await refusal(call(w, 'lead', 'train', { action: 'merge' }))).toContain('`action`');
    expect(calls.train).toEqual([
      ['build', '/w/canopy', 'lead', ['5.7']],
      ['drop', '/w/canopy', 'lead', 'T2-30', 'its e2e failed'],
    ]);
  });

  it("names the lead's plan branch with `own`, and takes its check by `branch` from a lead on main (5.22, P1, P2)", async () => {
    const { world: w, calls } = world();
    const planned: TrainView = { ...TRAIN, plan: 'plan-2026-12-13' };
    const lead: BatchToolsWorld = {
      ...w,
      batch: { ...(w.batch as BatchModel), trainOf: () => planned },
      sessions: () => [entry('lead', 'main'), entry('me', 'sprint-5.7-merge-order')],
    };
    expect(
      await call(lead, 'lead', 'train', { action: 'own', branch: 'plan-2026-12-13' }),
    ).toMatchObject({ kind: 'ok', value: { plan: 'plan-2026-12-13' } });
    expect(await refusal(call(lead, 'lead', 'train', { action: 'own' }))).toContain('`branch`');
    expect(
      await refusal(call(lead, 'me', 'train', { action: 'own', branch: 'plan-2026-12-13' })),
    ).toContain("Only this repo's lead");
    expect(calls.train).toEqual([['own', '/w/canopy', 'lead', 'plan-2026-12-13']]);

    await call(lead, 'lead', 'gate', {
      result: 'passed',
      commit: 'abc1234',
      kind: 'check',
      branch: 'plan-2026-12-13',
    });
    expect(calls.report).toEqual([['/w/canopy', 'plan-2026-12-13', 'check', 'passed', 'abc1234']]);
    // Any other branch from the lead, and the named one from anyone else, are refused.
    expect(
      await refusal(
        call(lead, 'lead', 'gate', { result: 'passed', commit: 'abc1234', branch: 'plan-old' }),
      ),
    ).toContain('only a sprint or task branch');
    expect(
      await refusal(
        call(lead, 'me', 'gate', { result: 'passed', commit: 'abc', branch: 'plan-2026-12-13' }),
      ),
    ).toContain('your own branch');
    expect(calls.report).toHaveLength(1);
  });

  it('adopts a branch into the batch for the lead alone, named by item or branch (T5-59)', async () => {
    const { world: w, calls } = world();
    expect(await call(w, 'lead', 'train', { action: 'adopt', branch: 'T2-30' })).toMatchObject({
      kind: 'ok',
      value: { adopted: 'task-t2-30-api-light' },
    });
    expect(await refusal(call(w, 'lead', 'train', { action: 'adopt' }))).toContain('`branch`');
    expect(await refusal(call(w, 'me', 'train', { action: 'adopt', branch: 'T2-30' }))).toContain(
      "Only this repo's lead",
    );
    expect(
      await refusal(call(w, 'lead', 'train', { action: 'adopt', branch: 'T2-30', repo: 'x' })),
    ).toContain('own repo only');
    expect(calls.train).toEqual([['adopt', '/w/canopy', 'lead', 'T2-30']]);
    const train = BATCH_TOOLS.find((t) => t.name === 'train');
    expect(JSON.stringify(train?.inputSchema)).toContain('adopt');
  });

  it('passes a withdrawn gate on to the branch or the train (5.22, P7)', async () => {
    const { world: w, calls } = world();
    await call(w, 'me', 'gate', { result: 'withdrawn', commit: 'abc1234' });
    await call(w, 'lead', 'gate', { result: 'withdrawn', commit: 'ccccccc' });
    expect(calls.report).toEqual([
      ['/w/canopy', 'sprint-5.7-merge-order', 'gate', 'withdrawn', 'abc1234'],
    ]);
    expect(calls.train).toEqual([['report', '/w/canopy', 'lead', 'gate', 'withdrawn', 'ccccccc']]);
    const gate = BATCH_TOOLS.find((t) => t.name === 'gate');
    expect(JSON.stringify(gate?.inputSchema)).toContain('withdrawn');
  });

  it('answers undefined for a tool that is not one of its own', () => {
    expect(callBatchTool(world().world, 'me', 'sessions', {})).toBeUndefined();
  });
});
