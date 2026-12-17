import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { BatchStore, isKeptBranch, isKeptTrain, type KeptBranch } from './store';

const KEPT: KeptBranch = {
  repoPath: '/w/canopy',
  branch: 'sprint-5.7-merge-order',
  gate: { sha: 'abc', result: 'passed', at: 5 },
  check: { sha: 'abd', at: 6 },
  after: [{ on: 'T2-30', why: 'it adds to tools.ts first', at: 3 }],
  heldAt: 7,
  aheadAt: 8,
  seenAhead: true,
  readySince: 9,
  told: ['clear:abc'],
};

describe('BatchStore', () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it('saves the kept branches and reads them back', async () => {
    dir = mkdtempSync(join(tmpdir(), 'cnp-batch-'));
    const file = join(dir, 'batch.json');
    const store = new BatchStore(file);
    expect(await store.load()).toEqual([]);
    await store.save([KEPT]);
    expect(await new BatchStore(file).load()).toEqual([KEPT]);
  });

  it('sets a corrupt file aside and starts empty, saying so', async () => {
    dir = mkdtempSync(join(tmpdir(), 'cnp-batch-'));
    const file = join(dir, 'batch.json');
    writeFileSync(file, '{"version":1,"branches":[{"branch":3}]}');
    const store = new BatchStore(file);
    expect(await store.load()).toEqual([]);
    expect(store.warning).toContain('set aside');
    expect(readdirSync(dir).some((f) => f.startsWith('batch.json.corrupt-'))).toBe(true);
  });

  it("leaves a newer Canopy's file alone", async () => {
    dir = mkdtempSync(join(tmpdir(), 'cnp-batch-'));
    const file = join(dir, 'batch.json');
    writeFileSync(file, '{"version":2,"branches":[]}');
    const store = new BatchStore(file);
    expect(await store.load()).toEqual([]);
    expect(store.warning).toContain('newer version');
  });
});

describe('isKeptBranch', () => {
  it('takes the shape it writes, and refuses a gate with an unknown result', () => {
    expect(isKeptBranch(KEPT)).toBe(true);
    expect(isKeptBranch({ ...KEPT, gate: { sha: 'a', result: 'maybe', at: 1 } })).toBe(false);
    expect(isKeptBranch({ ...KEPT, told: [1] })).toBe(false);
    // T5-129: the train's commit a car rode in with nothing to merge.
    expect(isKeptBranch({ ...KEPT, nothingToMerge: 'abe' })).toBe(true);
    expect(isKeptBranch({ ...KEPT, nothingToMerge: true })).toBe(false);
  });
});

// Sprint 7.4 (P3): a train keeps full-auto as it keeps semi-auto; `batch.json` stays version 1.
describe('isKeptTrain', () => {
  const TRAIN = { repoPath: '/w/app', lead: 's-lead', told: [] };
  it('takes no mode, semi-auto or full-auto, and nothing else', () => {
    expect(isKeptTrain(TRAIN)).toBe(true);
    expect(isKeptTrain({ ...TRAIN, mode: 'semi-auto' })).toBe(true);
    expect(isKeptTrain({ ...TRAIN, mode: 'full-auto' })).toBe(true);
    expect(isKeptTrain({ ...TRAIN, mode: 'manual' })).toBe(false);
    expect(isKeptTrain({ ...TRAIN, mode: 'turbo' })).toBe(false);
  });
});
