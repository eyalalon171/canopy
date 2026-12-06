import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { isUsageRange, UsageStore } from './usage-store';

let dir: string;
let file: string;
const NOW = new Date(2026, 11, 6, 12).getTime();

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'canopy-usage-'));
  file = join(dir, 'usage.json');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('UsageStore (ADR 0008 rules)', () => {
  it('starts empty with no file, and saves what the ledger recorded, readable only by the user', async () => {
    const store = new UsageStore(file, () => NOW);
    await store.load();
    store.ledger.started('s1', '/repos/a', NOW - 60_000);
    store.ledger.cost('s1', 'c1', 0, NOW);
    await store.close();
    const saved = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    expect(saved['version']).toBe(1);
    expect(saved['conversations']).toEqual({ c1: { costUsd: 0, at: NOW } });
    expect((statSync(file).mode & 0o777).toString(8)).toBe('600');

    const again = new UsageStore(file, () => NOW);
    await again.load();
    expect(again.summary(7).sessions.map((s) => s.sessionId)).toEqual(['s1']);
  });

  it('sets a corrupt file aside and says so', async () => {
    writeFileSync(file, '{"version":1,"sessions":[]}');
    const store = new UsageStore(file, () => NOW);
    await store.load();
    expect(store.summary(7).warning).toMatch(/set aside as usage\.json\.corrupt-/);
    expect(readdirSync(dir).some((f) => f.startsWith('usage.json.corrupt-'))).toBe(true);
  });

  it("leaves a newer version's file alone and never saves over it", async () => {
    const newer = '{"version":2,"anything":true}';
    writeFileSync(file, newer);
    const store = new UsageStore(file, () => NOW);
    await store.load();
    store.ledger.started('s1', '/repos/a', NOW);
    await store.close();
    expect(readFileSync(file, 'utf8')).toBe(newer);
    expect(store.summary(7).warning).toMatch(/newer version/);
  });
});

describe('isUsageRange', () => {
  it('takes only the ranges the view offers', () => {
    for (const range of [7, 30, 90, 'all']) expect(isUsageRange(range)).toBe(true);
    for (const range of [0, 1, '7', 365, null, undefined, {}])
      expect(isUsageRange(range)).toBe(false);
  });
});
