import { describe, expect, it, vi } from 'vitest';

import type { RepoBatch, TrainView } from '../../shared/batch';
import { WORKER_RULES } from '../asks/adopt';
import { AskList, ranBy } from '../asks/list';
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
    // Sprint 5.24: the lead, and adopt as an ask.
    leadOf: () => ({ id: 'lead', name: 'Session 1' }),
    adoptCheck: (...args) => {
      calls.train.push(['adoptCheck', ...args]);
      if (args[2] === '5.7') return Promise.resolve({ kind: 'already', branch: args[2] });
      if (args[2] === 'T9-9')
        return Promise.resolve({ kind: 'error', message: 'T9-9 is no branch.' });
      return Promise.resolve({
        kind: 'ok',
        branch: 'task-t2-30-api-light',
        sessions: [{ id: 'peer', name: 'Session 3' }],
        ...(args[3] === undefined ? {} : { after: 'sprint-5.7-merge-order' }),
        place: args[3] === undefined ? "last before the lead's plan branch" : 'after 5.7',
      });
    },
    adopt: (...args) => {
      calls.train.push(['adopt', ...args]);
      return Promise.resolve({
        kind: 'ok',
        branch: 'task-t2-30-api-light',
        place: 'after 5.7: 2 of 3 in the train',
      });
    },
    batchOf: () => BATCH,
    check: () => Promise.resolve(),
    report: (...args) => {
      calls.report.push(args);
      return Promise.resolve({ kind: 'ok', sha: 'a'.repeat(40) });
    },
    mergeAfter: (...args) => {
      calls.after.push(args);
      return Promise.resolve({ kind: 'ok', on: args[2] }); // T5-118 (T5-117): the name kept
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

  it("names the repo's lead, marking it for the lead itself (sprint 5.24, P5)", async () => {
    const { world: w } = world();
    expect(await call(w, 'me', 'batch', {})).toMatchObject({
      value: { lead: { id: 'lead', name: 'Session 1' } },
    });
    expect(await call(w, 'lead', 'batch', {})).toMatchObject({
      value: { lead: { id: 'lead', name: 'Session 1', you: true } },
    });
    const none: BatchToolsWorld = {
      ...w,
      batch: { ...(w.batch as BatchModel), leadOf: () => undefined },
    };
    const answer = await call(none, 'me', 'batch', {});
    expect(answer).toMatchObject({ kind: 'ok' });
    expect((answer as { value: object }).value).not.toHaveProperty('lead');
  });

  it('names the lead of a repo whose batch has no branch yet, with its mode (T5-100)', async () => {
    const { world: w } = world();
    const empty: BatchToolsWorld = {
      ...w,
      batch: { ...(w.batch as BatchModel), batchOf: () => undefined, modeOf: () => 'semi-auto' },
    };
    expect(await call(empty, 'me', 'batch', {})).toEqual({
      kind: 'ok',
      value: {
        repo: 'canopy',
        lead: { id: 'lead', name: 'Session 1' },
        mode: 'semi-auto',
        branches: [],
        note: 'No branch in the batch yet: the repo has a lead, and its batch has no open sprint or task branch with a session.',
      },
    });
    // With no lead either, the note says there's no batch, and no lead or mode is named.
    const none: BatchToolsWorld = {
      ...empty,
      batch: { ...(empty.batch as BatchModel), leadOf: () => undefined },
    };
    const answer = await call(none, 'me', 'batch', {});
    expect((answer as { value: object }).value).not.toHaveProperty('lead');
    expect((answer as { value: object }).value).not.toHaveProperty('mode');
    expect(answer).toMatchObject({
      value: { note: expect.stringMatching(/^No batch:/) as unknown },
    });
  });

  // T5-133: a read just after a start's Confirm listed only the branches whose sessions had started.
  it('lists a confirmed start’s rows still starting, and its asker as the lead before any joined (T5-133)', async () => {
    const { world: w } = world();
    const starting = { lead: 'lead', names: ['task-t1-4-x', 'T1-5'] };
    const why =
      "its session is starting, from the user's confirmed start: it joins the batch once it runs";
    const rows = [
      { branch: 'task-t1-4-x', state: 'starting', reason: why },
      { item: 'T1-5', state: 'starting', reason: why },
    ];
    const both: BatchToolsWorld = {
      ...w,
      batch: { ...(w.batch as BatchModel), startingOf: () => starting, modeOf: () => 'semi-auto' },
    };
    expect(await call(both, 'me', 'batch', {})).toMatchObject({
      value: { mode: 'semi-auto', starting: rows },
    });
    expect(await call(both, 'lead', 'train', {})).toMatchObject({
      value: { mode: 'semi-auto', starting: rows, you: 'lead' },
    });

    // Before any branch joined: no batch and no train yet, and no lead but the start's asker.
    const before: BatchToolsWorld = {
      ...both,
      batch: {
        ...(both.batch as BatchModel),
        batchOf: () => undefined,
        trainOf: () => undefined,
        leadOf: () => undefined,
      },
    };
    expect(await call(before, 'me', 'batch', {})).toEqual({
      kind: 'ok',
      value: {
        repo: 'canopy',
        lead: { id: 'lead', name: 'Session 1' },
        mode: 'semi-auto',
        branches: rows,
        note: "The user confirmed the batch's start: its branches join as their sessions start.",
      },
    });
    expect(await call(before, 'lead', 'train', {})).toEqual({
      kind: 'ok',
      value: {
        repo: 'canopy',
        state: 'building',
        lead: 'lead',
        cars: [],
        reason: '0 of 2 ready; 2 still starting',
        mode: 'semi-auto',
        starting: rows,
        you: 'lead',
      },
    });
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

  it('makes adopt an ask with its boundary and place, which acts only on Confirm (sprint 5.24, P1, P2)', async () => {
    const { world: w, calls } = world();
    const told: { to: string; text: string }[] = [];
    const asks = new AskList({
      now: () => 1,
      newId: () => 'ask-1',
      changed: () => undefined,
      notify: (to, text) => {
        told.push({ to, text });
        return Promise.resolve();
      },
    });
    const lead: BatchToolsWorld = { ...w, asks };
    const adopt = (caller: string, args: Record<string, unknown>) =>
      call(lead, caller, 'train', { action: 'adopt', ...args });
    // The refusals at the call, before any ask.
    expect(await refusal(adopt('me', { branch: 'T2-30', boundary: 'b' }))).toContain(
      "Only this repo's lead",
    );
    expect(await refusal(adopt('lead', { boundary: 'b' }))).toContain('`branch`');
    expect(await refusal(adopt('lead', { branch: 'T2-30', boundary: '  ' }))).toContain(
      '`boundary`',
    );
    expect(await refusal(adopt('lead', { branch: 'T2-30', boundary: 'x'.repeat(8193) }))).toContain(
      '8 KiB',
    );
    expect(await refusal(adopt('lead', { branch: 'T9-9', boundary: 'b' }))).toBe(
      'T9-9 is no branch.',
    );
    expect(await refusal(adopt('lead', { branch: 'T2-30', boundary: 'b', repo: 'x' }))).toContain(
      'own repo only',
    );
    expect(await adopt('lead', { branch: '5.7', boundary: 'b' })).toEqual({
      kind: 'ok',
      value: { branch: '5.7', note: 'In the batch already: nothing was asked.' },
    });
    expect(asks.list()).toEqual([]);

    const boundary = 'Own src/x.ts. Run pnpm e2e e2e/x.spec.ts under the lock.';
    expect(await adopt('lead', { branch: 'T2-30', boundary, after: '5.7' })).toMatchObject({
      kind: 'ok',
      value: { waiting: "the user's OK in Canopy: Adopt T2-30 into its batch" },
    });
    expect(asks.list()).toEqual([
      expect.objectContaining({
        kind: 'adopt',
        caller: { sessionId: 'lead', name: 'Session 1', repoPath: '/w/canopy' },
        title: 'Adopt T2-30 into its batch',
        details: [
          'Branch task-t2-30-api-light, its session Session 3',
          'Place in the train: after 5.7',
        ],
        notes: [
          'Its worker will commit, push its own branch and open its draft PR with no ask, as the batch’s start allows.',
        ],
        text: { label: 'Boundary', body: boundary },
      }),
    ]);
    // Nothing acted before Confirm.
    expect(calls.train.filter((c) => c[0] === 'adopt')).toEqual([]);
    // What the window shows has no absolute path (the caller's repo shows by its name).
    const shown = asks.list()[0];
    expect(JSON.stringify([shown?.title, shown?.details, shown?.notes, shown?.text])).not.toContain(
      '/w/',
    );

    await asks.confirm('ask-1', []);
    const acted = calls.train.filter((c) => c[0] === 'adopt');
    expect(acted).toHaveLength(1);
    expect(acted[0]?.slice(1, 5)).toEqual([
      '/w/canopy',
      'lead',
      'task-t2-30-api-light',
      'sprint-5.7-merge-order',
    ]);
    const handover = String(acted[0]?.[5]);
    expect(handover).toContain(`The lead's boundary:\n\n${boundary}\n\n`);
    for (const rule of WORKER_RULES) expect(handover).toContain(`- ${rule}`);
    expect(told).toEqual([
      {
        to: 'lead',
        text: "The user confirmed: T2-30 is adopted into your batch, after 5.7: 2 of 3 in the train. Its session has your boundary and Canopy's rules.",
      },
    ]);
    const train = BATCH_TOOLS.find((t) => t.name === 'train');
    expect(JSON.stringify(train?.inputSchema)).toContain('boundary');
  });

  it('acts on nothing when the adopt ask is declined (sprint 5.24, P2)', async () => {
    const { world: w, calls } = world();
    const told: string[] = [];
    const asks = new AskList({
      now: () => 1,
      newId: () => 'ask-1',
      changed: () => undefined,
      notify: (_to, text) => {
        told.push(text);
        return Promise.resolve();
      },
    });
    await call({ ...w, asks }, 'lead', 'train', {
      action: 'adopt',
      branch: 'T2-30',
      boundary: 'b',
    });
    await asks.decline('ask-1');
    expect(calls.train.filter((c) => c[0] === 'adopt')).toEqual([]);
    expect(told).toEqual(['The user declined "Adopt T2-30 into its batch". Nothing was done.']);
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

describe('train adopt in a semi-auto batch (sprint 7.6, P4)', () => {
  // T5-154 (class `mode-wording`): a full-auto batch's adoption names full-auto, in the answer and the notice.
  for (const mode of ['semi-auto', 'full-auto'] as const)
    it(`adopts with no Confirm when the lead’s batch is ${mode}, and tells the worker so`, async () => {
      const { world: w, calls } = world();
      const told: { to: string; text: string }[] = [];
      const asks = new AskList({
        now: () => 1,
        newId: () => 'ask-1',
        changed: () => undefined,
        notify: (to, text) => {
          told.push({ to, text });
          return Promise.resolve();
        },
      });
      const covered: unknown[] = [];
      const batch: BatchModel = {
        ...(w.batch as BatchModel),
        modeOf: () => mode,
        semiAutoCovers: (...args) => {
          covered.push(args);
          return args[0] === 'lead' ? mode : undefined;
        },
      };
      const lead: BatchToolsWorld = { ...w, batch, asks };
      expect(
        await call(lead, 'lead', 'train', { action: 'adopt', branch: 'T2-30', boundary: 'b' }),
      ).toEqual({
        kind: 'ok',
        value: {
          ran: 'with no Confirm: Adopt T2-30 into its batch',
          next: `Your batch is ${mode}, by the user's choice at its start. The outcome comes as a notice from Canopy.`,
        },
      });
      expect(covered).toEqual([['lead', '/w/canopy', { kind: 'adopt' }]]);
      expect(asks.list()).toEqual([]);
      await vi.waitFor(() => {
        expect(told).toHaveLength(1);
      });
      const acted = calls.train.filter((c) => c[0] === 'adopt');
      expect(acted).toHaveLength(1);
      expect(String(acted[0]?.[5])).toContain(
        `with no Confirm: the user made the batch ${mode} at its start`,
      );
      expect(told[0]?.text).toContain(ranBy(mode));
      // The batch read names its mode.
      const read = await call(lead, 'me', 'batch', {});
      expect(JSON.stringify(read)).toContain(`"mode":"${mode}"`);
    });
});

// T5-155: a full-auto merge needs the repo's Issues on, and `batch` says so, plainly when it's off.
describe('batch in a full-auto batch names the Issues its merge needs (T5-155)', () => {
  for (const issues of [true, false]) {
    it(`says the repo's Issues is ${issues ? 'on' : 'off'}`, async () => {
      const { world: w } = world();
      const full: BatchToolsWorld = {
        ...w,
        batch: { ...(w.batch as BatchModel), modeOf: () => 'full-auto' },
        repos: () => Promise.resolve([{ ...REPO, issues }]),
      };
      const read = await call(full, 'me', 'batch', {});
      expect(read).toMatchObject({
        kind: 'ok',
        value: {
          mode: 'full-auto',
          merge: issues
            ? "A full-auto merge runs through the user's gh or glab, which needs Canopy's own Issues setting for this repo (in Canopy's window: Settings → the repo → Issues; not GitHub's or GitLab's issues) on: it is on."
            : "Canopy's own Issues setting for this repo (in Canopy's window: Settings → the repo → Issues; not GitHub's or GitLab's issues) is off, so a full-auto `merge` would stop at its first pull request: ask the user to turn it on there before the merge.",
        },
      });
    });
  }

  it('says nothing of Issues in a semi-auto batch', async () => {
    const { world: w } = world();
    const semi: BatchToolsWorld = {
      ...w,
      batch: { ...(w.batch as BatchModel), modeOf: () => 'semi-auto' },
    };
    const read = await call(semi, 'me', 'batch', {});
    expect(JSON.stringify(read)).not.toContain('"merge"');
  });
});

describe('merge (sprint 7.4, P7)', () => {
  it('passes the caller and its repo to the train’s merge, takes no arguments, and says where the outcome comes', async () => {
    const { world: w } = world();
    const calls: unknown[][] = [];
    const batch: BatchModel = {
      ...(w.batch as BatchModel),
      mergeTrain: (...args) => {
        calls.push(args);
        return Promise.resolve(
          args[1] === 'lead'
            ? { kind: 'ok', cars: ['sprint-5.7-merge-order'] }
            : {
                kind: 'error',
                message: "Only the running lead of this repo's batch merges its train.",
              },
        );
      },
    };
    const lead: BatchToolsWorld = { ...w, batch };
    expect(await call(lead, 'lead', 'merge', {})).toEqual({
      kind: 'ok',
      value: {
        merging: ['sprint-5.7-merge-order'],
        note: 'Merging in this order; the outcome comes as a notice from Canopy.',
      },
    });
    expect(calls).toEqual([['/w/canopy', 'lead']]);
    expect(await refusal(call(lead, 'me', 'merge', {}))).toBe(
      "Only the running lead of this repo's batch merges its train.",
    );
    expect(await refusal(call(lead, 'lead', 'merge', { repo: 'x' }))).toBe(
      '`merge` takes no arguments.',
    );
    expect(await refusal(call(w, 'lead', 'merge', {}))).toBe("Canopy can't merge here.");
    expect(BATCH_TOOLS.find((t) => t.name === 'merge')?.inputSchema).toMatchObject({
      additionalProperties: false,
    });
  });
});
