import { describe, expect, it } from 'vitest';

import type { BatchBranch, RepoBatch } from '../../shared/batch';
import {
  batchBranch,
  batchMenu,
  chipText,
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
