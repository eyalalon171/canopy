import { describe, expect, it } from 'vitest';

import type { BatchBranch, RepoBatch, TrainView } from '../../shared/batch';
import {
  batchBranch,
  batchMenu,
  cardMenu,
  chipClass,
  chipText,
  isCoordinator,
  trainLabel,
  waitingMark,
  withBatch,
  type BatchMap,
} from './batch-view';

function branch(over: Partial<BatchBranch> = {}): BatchBranch {
  return {
    branch: 'task-t1-2-b',
    item: 'T1-2',
    state: 'working',
    waitsOn: [],
    reason: 'no gate on its head yet',
    sessionIds: ['s-b'],
    after: [],
    held: false,
    ahead: false,
    ...over,
  };
}

const BATCH: RepoBatch = {
  repoPath: '/w/app',
  base: 'main',
  baseSha: 'a'.repeat(40),
  branches: [branch()],
};

describe('withBatch and batchBranch', () => {
  it('keeps a repo’s batch, finds a branch in it, and drops a batch that emptied', () => {
    let map: BatchMap = new Map();
    map = withBatch(map, BATCH);
    expect(batchBranch(map, '/w/app', 'task-t1-2-b')?.branch.item).toBe('T1-2');
    expect(batchBranch(map, '/w/app', 'main')).toBeUndefined();
    expect(batchBranch(map, '/w/app', undefined)).toBeUndefined();
    map = withBatch(map, { ...BATCH, branches: [] });
    expect(map.size).toBe(0);
  });

  it('keeps a repo with a lead and no batch, so its card stays the lead’s, until the lead goes (T5-93)', () => {
    const leadOnly: RepoBatch = {
      repoPath: '/w/app',
      base: '',
      baseSha: '',
      branches: [],
      coordinator: 's-main',
    };
    let map: BatchMap = withBatch(new Map([['/w/app', BATCH]]), leadOnly);
    expect(isCoordinator(map, '/w/app', 's-main')).toBe(true);
    expect(isCoordinator(map, '/w/app', 's-b')).toBe(false);
    expect(batchBranch(map, '/w/app', 'task-t1-2-b')).toBeUndefined();
    map = withBatch(map, { repoPath: '/w/app', base: '', baseSha: '', branches: [] });
    expect(map.size).toBe(0);
  });
});

describe('chipText', () => {
  it('gives the place and state, and nothing for a branch still being worked on', () => {
    expect(chipText(branch({ state: 'clear', place: 1 }), 'main')).toBe('1 · clear');
    expect(chipText(branch({ state: 'needs-main', place: 2 }), 'main')).toBe('2 · needs main');
    expect(chipText(branch({ state: 'waiting', place: 3 }), 'main')).toBe('3 · waits');
    expect(chipText(branch({ state: 'gating' }), 'main')).toBe('gating');
    expect(chipText(branch({ state: 'held' }), 'main')).toBe('held');
    expect(chipText(branch({ state: 'merged' }), 'trunk')).toBe('merged');
    expect(chipText(branch(), 'main')).toBeUndefined();
  });
});

describe('batchMenu', () => {
  it('gives the reason, greyed, then Hold and Put ahead, or their undoing', () => {
    expect(batchMenu(branch())).toEqual([
      { id: 'reason', label: 'task-t1-2-b: no gate on its head yet', enabled: false },
      { id: 'hold', label: 'Hold — no clear until released' },
      { id: 'ahead', label: 'Put ahead — clear first once ready' },
    ]);
    expect(batchMenu(branch({ held: true, ahead: true })).map((i) => i.id)).toEqual([
      'reason',
      'release',
      'not-ahead',
    ]);
    expect(batchMenu(branch({ state: 'merged' })).map((i) => i.id)).toEqual(['reason']);
  });
});

// Sprint 5.18 (P12): a branch in a lead's batch shows its place in the train and the train's state.
describe('a branch riding a train', () => {
  /** A train as main sends it; `built` false leaves out its commit, as before a build or after a conflict. */
  const train = (over: Partial<TrainView> = {}, built = true): TrainView => {
    const view: TrainView = {
      state: 'gating',
      lead: 's-lead',
      cars: ['task-t1-1-a', 'task-t1-2-b', 'plan-2026-12-12'],
      reason: 'gating on cccccccc',
      ...over,
    };
    return built ? { commit: 'c'.repeat(40), ...view } : view;
  };
  const riding = branch({ batched: true, state: 'ready', place: 2 });

  it('shows its place and the train’s state on the chip, coloured as that state', () => {
    expect(chipText(riding, 'main', train())).toBe('2 · gating');
    expect(chipClass(riding, train())).toBe('gating');
    expect(chipText(riding, 'main', train({ state: 'building' }, false))).toBe('2 · ready');
    expect(
      chipText(
        branch({ batched: true, state: 'clear', place: 2 }),
        'main',
        train({ state: 'passed' }),
      ),
    ).toBe('2 · clear');
    expect(chipClass(riding, train({ state: 'failed' }))).toBe('held');
    // Merged, held or still being worked on: the branch's own state, as outside a train.
    expect(chipText(branch({ batched: true, state: 'merged' }), 'main', train())).toBe('merged');
    expect(chipText(branch({ batched: true }), 'main', train())).toBeUndefined();
    // A branch outside the lead's batch keeps the 5.7 chip.
    expect(chipText(branch({ state: 'clear', place: 1 }), 'main', train())).toBe('1 · clear');
  });

  it('says which branch the train stopped on', () => {
    const stopped = train(
      {
        state: 'conflict',
        conflict: { branch: 'task-t1-2-b', with: 'task-t1-1-a', files: ['src/a.ts'] },
      },
      false,
    );
    expect(trainLabel(stopped, 'task-t1-2-b')).toBe('conflict');
    expect(trainLabel(stopped, 'task-t1-1-a')).toBe('stopped');
    expect(chipClass(riding, stopped)).toBe('needs-main');
  });

  it('gives the train’s commit and order in the menu, Hold, and no Put ahead', () => {
    expect(batchMenu(riding, train())).toEqual([
      { id: 'reason', label: 'task-t1-2-b: no gate on its head yet', enabled: false },
      {
        id: 'train',
        label: `Train ${'c'.repeat(12)}: task-t1-1-a → task-t1-2-b → plan-2026-12-12`,
        enabled: false,
      },
      { id: 'hold', label: 'Hold — out of the train until released' },
    ]);
    const stopped = batchMenu(
      riding,
      train(
        {
          state: 'conflict',
          conflict: { branch: 'task-t1-2-b', files: ['a', 'b', 'c', 'd'] },
        },
        false,
      ),
    ).map((i) => i.label);
    expect(stopped).toContain(
      'Train not built (conflict): task-t1-1-a → task-t1-2-b → plan-2026-12-12',
    );
    expect(stopped).toContain(
      'Stopped: task-t1-2-b conflicts with the default branch in a, b, c, …',
    );
  });
});

describe('waitingMark', () => {
  it('says what a waiting branch waits on, and that one needs main; nothing otherwise', () => {
    expect(
      waitingMark(
        branch({
          state: 'waiting',
          waitsOn: [
            { on: '2.14', why: 'depends_on' },
            { on: 'T1-1', why: 'both edit one file' },
            { on: '2.14', why: 'clear to merge first' },
          ],
        }),
        'main',
      ),
    ).toBe('waits on 2.14, T1-1 to merge');
    expect(waitingMark(branch({ state: 'needs-main' }), 'main')).toBe('needs main');
    expect(waitingMark(branch({ state: 'clear' }), 'main')).toBeUndefined();
    expect(waitingMark(branch(), 'main')).toBeUndefined();
  });
});

describe('cardMenu (T5-28)', () => {
  const lead = {
    id: 'coordinator',
    label: "Make this the repo's lead — its batch's events come here",
  };
  const noLead = { id: 'not-coordinator', label: 'No lead — branches merge one at a time' };
  it('offers the lead on a running card in a repo with an origin, batch or not', () => {
    const none: BatchMap = new Map();
    expect(cardMenu(none, '/w/app', 's-main', true, true)).toEqual([lead]);
    expect(cardMenu(none, '/w/app', 's-main', true, false)).toBeUndefined();
    const batches: BatchMap = new Map([['/w/app', BATCH]]);
    expect(cardMenu(batches, '/w/app', 's-main', true, true)).toEqual([lead]);
  });

  it('gives its undo on the lead’s own card, and nothing on an unnamed one', () => {
    const batches: BatchMap = new Map([['/w/app', { ...BATCH, coordinator: 's-main' }]]);
    expect(cardMenu(batches, '/w/app', 's-main', true, true)).toEqual([noLead]);
    expect(cardMenu(batches, '/w/app', 's-b', true, true)).toEqual([lead]);
    expect(cardMenu(batches, '/w/app', undefined, true, true)).toBeUndefined();
  });

  it('offers only No lead on a stopped lead’s card, and nothing on another stopped card (T5-112)', () => {
    const batches: BatchMap = new Map([['/w/app', { ...BATCH, coordinator: 's-main' }]]);
    expect(cardMenu(batches, '/w/app', 's-main', false, true)).toEqual([noLead]);
    // A lead kept in a repo whose `origin` went still gets its undo.
    expect(cardMenu(batches, '/w/app', 's-main', false, false)).toEqual([noLead]);
    expect(cardMenu(batches, '/w/app', 's-b', false, true)).toBeUndefined();
    expect(cardMenu(new Map(), '/w/app', 's-main', false, true)).toBeUndefined();
  });
});
