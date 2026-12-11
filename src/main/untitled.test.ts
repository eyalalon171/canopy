import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { isUntitledTabs, UNTITLED_LIMITS, UntitledKeeper } from './untitled';

const saved = (id: string) => id !== 'unsaved';

describe('UntitledKeeper', () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });
  const fileIn = () => {
    dir = mkdtempSync(join(tmpdir(), 'cnp-untitled-'));
    return join(dir, 'untitled.json');
  };

  it('keeps tabs with text, writes them, and reads them back', async () => {
    const file = fileIn();
    const keeper = new UntitledKeeper(file, 10_000);
    await keeper.load(saved);
    const tabs = [
      { number: 1, text: '# notes' },
      { number: 2, text: '' },
    ];
    expect(keeper.keep('s1', tabs, true)).toEqual({ kind: 'kept' });
    await keeper.flush();
    const again = new UntitledKeeper(file);
    await again.load(saved);
    expect(again.list()).toEqual([{ sessionId: 's1', tabs: [{ number: 1, text: '# notes' }] }]);
  });

  it('writes a moment after the last change', async () => {
    const file = fileIn();
    const keeper = new UntitledKeeper(file, 20);
    await keeper.load(saved);
    keeper.keep('s1', [{ number: 1, text: 'a' }], true);
    expect(readdirSync(dir ?? '')).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 60));
    await keeper.flush();
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      version: 1,
      sessions: [{ sessionId: 's1', tabs: [{ number: 1, text: 'a' }] }],
    });
  });

  it('drops a session with no text left, and a removed one', async () => {
    const keeper = new UntitledKeeper(fileIn(), 10_000);
    await keeper.load(saved);
    keeper.keep('s1', [{ number: 1, text: 'a' }], true);
    keeper.keep('s2', [{ number: 1, text: 'b' }], true);
    keeper.keep('s1', [], true);
    keeper.forget('s2');
    expect(keeper.list()).toEqual([]);
    await keeper.flush();
  });

  it('refuses a session main doesn’t know, and a list that isn’t one', async () => {
    const keeper = new UntitledKeeper(fileIn(), 10_000);
    await keeper.load(saved);
    expect(keeper.keep('s9', [{ number: 1, text: 'a' }], false).kind).toBe('refused');
    expect(keeper.keep('s1', [{ number: 0, text: 'a' }], true).kind).toBe('refused');
    expect(keeper.keep('s1', 'text', true).kind).toBe('refused');
    expect(keeper.list()).toEqual([]);
  });

  it('keeps nothing of a session too large to keep, and names its tabs at quit', async () => {
    const keeper = new UntitledKeeper(fileIn(), 10_000);
    await keeper.load(saved);
    keeper.keep('s1', [{ number: 1, text: 'small' }], true);
    const big = 'x'.repeat(UNTITLED_LIMITS.tabBytes + 1);
    expect(keeper.keep('s1', [{ number: 2, text: big }], true)).toEqual({
      kind: 'refused',
      reason: 'Too large to keep across a restart.',
    });
    expect(keeper.list()).toEqual([]);
    expect(keeper.lostAtQuit(saved)).toEqual(['Untitled-2']);
    // Smaller again: kept, and no longer named.
    keeper.keep('s1', [{ number: 2, text: 'ok' }], true);
    expect(keeper.lostAtQuit(saved)).toEqual([]);
    await keeper.flush();
  });

  it('holds every session to the total', async () => {
    const keeper = new UntitledKeeper(fileIn(), 10_000);
    await keeper.load(saved);
    const share = 'x'.repeat(UNTITLED_LIMITS.tabBytes);
    const tabs = Array.from({ length: 8 }, (_, i) => ({ number: i + 1, text: share }));
    expect(keeper.keep('s1', tabs, true).kind).toBe('kept');
    expect(keeper.keep('s2', [{ number: 1, text: 'one more' }], true).kind).toBe('refused');
    await keeper.flush();
  });

  it('names at quit the tabs of a session that won’t come back, and drops them on the next start', async () => {
    const file = fileIn();
    const keeper = new UntitledKeeper(file, 10_000);
    await keeper.load(saved);
    keeper.keep('unsaved', [{ number: 3, text: 'lost' }], true);
    keeper.keep('s1', [{ number: 1, text: 'kept' }], true);
    expect(keeper.lostAtQuit(saved)).toEqual(['Untitled-3']);
    await keeper.flush();
    const again = new UntitledKeeper(file);
    await again.load(saved);
    expect(again.list().map((entry) => entry.sessionId)).toEqual(['s1']);
    await again.flush();
    const written = JSON.parse(readFileSync(file, 'utf8')) as { sessions: unknown[] };
    expect(written.sessions).toHaveLength(1);
  });

  it('sets a corrupt file aside and leaves a newer one alone', async () => {
    const file = fileIn();
    writeFileSync(file, '{"version":1,"sessions":[{"sessionId":3}]}');
    const keeper = new UntitledKeeper(file);
    await keeper.load(saved);
    expect(keeper.warning).toContain('set aside');
    writeFileSync(file, '{"version":2,"sessions":[]}');
    const newer = new UntitledKeeper(file);
    await newer.load(saved);
    expect(newer.warning).toContain('newer version');
  });
});

describe('isUntitledTabs', () => {
  it('takes numbered tabs, each number once', () => {
    expect(isUntitledTabs([{ number: 1, text: '' }])).toBe(true);
    expect(
      isUntitledTabs([
        { number: 1, text: 'a' },
        { number: 1, text: 'b' },
      ]),
    ).toBe(false);
    expect(isUntitledTabs([{ number: 1.5, text: 'a' }])).toBe(false);
  });
});
