import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { WindowRow } from '../../shared/activity';
import { ActivityStore, dayOf, FLUSH_MS, oldestDay } from './store';

const DAY = 24 * 60 * 60 * 1000;
/** Noon, local time, so a day's arithmetic never crosses midnight. */
const NOON = new Date(2026, 11, 14, 12, 0, 0).getTime();

function row(id: string, at: number, text = 'x'): WindowRow {
  return { kind: 'window', id, at, action: 'started', text };
}

describe('ActivityStore (sprint 5.19, P5)', () => {
  let dir = '';
  let now = NOON;
  const store = () => new ActivityStore(dir, () => now);

  beforeEach(() => {
    dir = join(mkdtempSync(join(tmpdir(), 'canopy-activity-')), 'activity');
    now = NOON;
  });
  afterEach(() => {
    vi.useRealTimers();
    rmSync(join(dir, '..'), { recursive: true, force: true });
  });

  it('appends rows to a file a day, headed by its version, private, and reads them back newest first', async () => {
    const s = store();
    await s.load();
    s.add(row('a', NOON - DAY));
    s.add(row('b', NOON));
    s.add(row('c', NOON + 1000));
    await s.flush();
    expect(readdirSync(dir).sort()).toEqual([`${dayOf(NOON - DAY)}.jsonl`, `${dayOf(NOON)}.jsonl`]);
    const today = readFileSync(join(dir, `${dayOf(NOON)}.jsonl`), 'utf8').split('\n');
    expect(today[0]).toBe('{"version":1}');
    expect(statSync(dir).mode & 0o777).toBe(0o700);
    expect(statSync(join(dir, `${dayOf(NOON)}.jsonl`)).mode & 0o777).toBe(0o600);
    expect(await s.days()).toEqual([dayOf(NOON), dayOf(NOON - DAY)]);
    const fresh = store();
    await fresh.load();
    expect((await fresh.rows(dayOf(NOON))).map((r) => r.id)).toEqual(['c', 'b']);
  });

  it('keeps the last report of a row under its id', async () => {
    const s = store();
    await s.load();
    s.add(row('a', NOON, 'first'));
    await s.flush();
    s.add(row('a', NOON, 'second'));
    expect(await s.rows(dayOf(NOON))).toEqual([row('a', NOON, 'second')]);
    await s.flush();
    expect(await store().rows(dayOf(NOON))).toEqual([row('a', NOON, 'second')]);
  });

  it('leaves no file older than 30 days after a launch, and reads no row older than 30 days', async () => {
    const s = store();
    await s.load();
    for (let d = 0; d <= 40; d += 1) s.add(row(`d${String(d)}`, NOON - d * DAY));
    await s.flush();
    now = NOON + DAY; // a launch the next day
    const next = store();
    await next.load();
    const days = readdirSync(dir).map((n) => n.slice(0, 10));
    expect(days.every((d) => d >= oldestDay(now))).toBe(true);
    expect(days).toHaveLength(29); // the 29 days up to yesterday, of the 30 kept: today has none yet
    for (const day of await next.days()) {
      for (const r of await next.rows(day)) expect(now - r.at).toBeLessThan(30 * DAY);
    }
    expect(await next.rows(dayOf(NOON - 35 * DAY))).toEqual([]);
  });

  it('writes within a second of a row, and a crash before then loses only that second', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const s = store();
    await s.load();
    s.add(row('a', NOON));
    expect(readdirSync(dir)).toEqual([]);
    await vi.advanceTimersByTimeAsync(FLUSH_MS);
    vi.useRealTimers();
    await s.flush();
    s.add(row('lost', NOON + 500)); // never flushed: the crash
    expect((await store().rows(dayOf(NOON))).map((r) => r.id)).toEqual(['a']);
  });

  it('skips a line cut short, sets aside a file with no version, and leaves a newer one alone', async () => {
    await store().load();
    const today = join(dir, `${dayOf(NOON)}.jsonl`);
    writeFileSync(today, `{"version":1}\n${JSON.stringify(row('a', NOON))}\n{"kind":"win`);
    expect((await store().rows(dayOf(NOON))).map((r) => r.id)).toEqual(['a']);

    const yesterday = join(dir, `${dayOf(NOON - DAY)}.jsonl`);
    writeFileSync(yesterday, 'not json\n');
    const s = store();
    expect(await s.rows(dayOf(NOON - DAY))).toEqual([]);
    expect(readdirSync(dir).some((n) => n.startsWith(`${dayOf(NOON - DAY)}.jsonl.corrupt-`))).toBe(
      true,
    );
    expect(s.warning).toContain('set aside');

    const before = join(dir, `${dayOf(NOON - 2 * DAY)}.jsonl`);
    const newer = `{"version":2}\n{"something":"else"}\n`;
    writeFileSync(before, newer);
    const t = store();
    t.add(row('b', NOON - 2 * DAY));
    await t.flush();
    expect(readFileSync(before, 'utf8')).toBe(newer);
    expect(await t.rows(dayOf(NOON - 2 * DAY))).toEqual([]);
    expect(t.warning).toContain('newer version');
  });
  it('reads a row whose flush is still appending it, never neither (T4-39)', async () => {
    // The flake: the window read today's rows while a flush had taken them from those waiting but not yet appended
    // them, so the calls a turn made were in neither place, and its block showed none. The append is held here.
    let appending: () => void = () => undefined;
    const called = new Promise<void>((resolve) => {
      appending = resolve;
    });
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const s = new ActivityStore(
      dir,
      () => now,
      async (path, data, options) => {
        appending();
        await held;
        await appendFile(path, data, options);
      },
    );
    await s.load();
    s.add(row('call-1', NOON));
    const flushed = s.flush();
    await called;
    const read = s.rows(dayOf(NOON));
    // Long enough for a read to finish on its own; then the append ends.
    await Promise.race([read, new Promise((resolve) => setTimeout(resolve, 100))]);
    release();
    await flushed;
    expect((await read).map((r) => r.id)).toEqual(['call-1']);
  });
});
