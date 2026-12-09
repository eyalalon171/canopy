import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { MessageEntry, MessageStatus } from '../../shared/api';
import { KEEP_MS, kept, MessageStore } from './store';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;

function entry(id: string, status: MessageStatus, settledAt?: number): MessageEntry {
  return {
    id,
    at: 1,
    from: { sessionId: 'a', name: 'canopy-5.6', repoPath: '/w/canopy', branch: 'main' },
    to: { sessionId: 'b', name: 'canopy-5.3', repoPath: '/w/canopy' },
    text: 'hello',
    status,
    ...(settledAt === undefined ? {} : { settledAt }),
  };
}

describe('kept', () => {
  it('keeps settled entries for 30 days, and unsettled ones until the user settles them', () => {
    expect(kept(entry('a', 'delivered', NOW - KEEP_MS), NOW)).toBe(true);
    expect(kept(entry('b', 'delivered', NOW - KEEP_MS - 1), NOW)).toBe(false);
    expect(kept(entry('c', 'declined', NOW - 40 * DAY), NOW)).toBe(false);
    for (const status of ['held', 'pending', 'queued'] as const) {
      expect(kept(entry(status, status), NOW)).toBe(true);
    }
  });
});

describe('MessageStore', () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it('saves the log and reads it back without what is past keeping', async () => {
    dir = mkdtempSync(join(tmpdir(), 'cnp-messages-'));
    const file = join(dir, 'messages.json');
    const store = new MessageStore(file, () => NOW);
    expect(await store.load()).toEqual([]);
    await store.save([
      entry('old', 'delivered', NOW - 31 * DAY),
      entry('recent', 'delivered', NOW - DAY),
      entry('waiting', 'queued'),
    ]);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ version: 1 });
    const again = await new MessageStore(file, () => NOW).load();
    expect(again.map((e) => e.id)).toEqual(['recent', 'waiting']);
  });

  it('sets a file it can not read aside, and says so', async () => {
    dir = mkdtempSync(join(tmpdir(), 'cnp-messages-'));
    const file = join(dir, 'messages.json');
    writeFileSync(file, '{"version":1,"messages":[{"id":3}]}');
    const store = new MessageStore(file, () => NOW);
    expect(await store.load()).toEqual([]);
    expect(store.warning).toMatch(/set aside/);
  });

  it("leaves a newer Canopy's file alone", async () => {
    dir = mkdtempSync(join(tmpdir(), 'cnp-messages-'));
    const file = join(dir, 'messages.json');
    writeFileSync(file, '{"version":2,"messages":"other"}');
    const store = new MessageStore(file, () => NOW);
    expect(await store.load()).toEqual([]);
    await store.save([entry('x', 'queued')]);
    expect(readFileSync(file, 'utf8')).toBe('{"version":2,"messages":"other"}');
    expect(store.warning).toMatch(/newer version/);
  });
});
