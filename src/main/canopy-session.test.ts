import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  CanopySessionStore,
  canopySessionFolder,
  canopySessionOn,
  makeCanopySessionFolder,
} from './canopy-session';

let dir = '';
let file = '';

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'canopy-session-'));
  file = join(dir, 'canopy-session.json');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

async function loaded(): Promise<CanopySessionStore> {
  const store = new CanopySessionStore(file);
  await store.load();
  return store;
}

describe("Canopy's own session (sprint 7.3, P2)", () => {
  it('is on unless CANOPY_NO_SESSION is 1, in its own folder of the data folder, made private', async () => {
    expect(canopySessionOn({})).toBe(true);
    expect(canopySessionOn({ CANOPY_NO_SESSION: '' })).toBe(true);
    expect(canopySessionOn({ CANOPY_NO_SESSION: '1' })).toBe(false);
    const folder = canopySessionFolder(dir);
    expect(folder).toBe(join(dir, 'canopy-session'));
    await makeCanopySessionFolder(folder);
    await makeCanopySessionFolder(folder); // already there
    expect(statSync(folder).mode & 0o777).toBe(0o700);
  });

  it('starts new until its first prompt, then resumes the same conversation at the next launch', async () => {
    const first = await loaded();
    expect(first.next()).toEqual({ kind: 'new' });
    await first.started('a', false);
    expect(first.is('a')).toBe(true);
    // No prompt yet: `--resume` would find no conversation.
    expect((await loaded()).next()).toEqual({ kind: 'new' });
    await first.prompted('a');
    await first.flush();
    const second = await loaded();
    expect(second.next()).toEqual({ kind: 'resume', id: 'a' });
    await second.started('a', true);
    second.conversationStarted('a');
    await second.exited('a');
    expect((await loaded()).next()).toEqual({ kind: 'resume', id: 'a' });
  });

  it('resumes the conversation it switched to, and its own again once it switches back', async () => {
    const store = await loaded();
    await store.started('a', false);
    await store.prompted('a');
    await store.conversation('a', 'b');
    await store.flush();
    expect((await loaded()).next()).toEqual({ kind: 'resume', id: 'a', conversationId: 'b' });
    await store.conversation('a', 'a');
    await store.flush();
    expect((await loaded()).next()).toEqual({ kind: 'resume', id: 'a' });
  });

  it('starts new after a resume that ended before its conversation started, but not after a quit', async () => {
    const store = await loaded();
    await store.started('a', false);
    await store.prompted('a');
    const quitting = await loaded();
    await quitting.started('a', true);
    quitting.closing();
    await quitting.exited('a');
    expect((await loaded()).next()).toEqual({ kind: 'resume', id: 'a' });

    const gone = await loaded();
    await gone.started('a', true);
    await gone.exited('a'); // no SessionStart: the conversation is gone
    await gone.flush();
    expect((await loaded()).next()).toEqual({ kind: 'new' });
  });

  it('starts new after the user’s New conversation, then resumes the new one, not the old (T5-120)', async () => {
    const store = await loaded();
    await store.started('a', false);
    await store.prompted('a');
    await store.conversation('a', 'b');
    store.conversationStarted('a');
    // Saved at once: a quit before the new one starts doesn't resume the old one either.
    await store.fresh();
    await store.flush();
    expect((await loaded()).next()).toEqual({ kind: 'new' });
    expect(store.next()).toEqual({ kind: 'new' });
    // The old one's end changes nothing more; the new one is kept in its place.
    await store.exited('a');
    await store.started('c', false);
    await store.prompted('c');
    await store.flush();
    expect((await loaded()).next()).toEqual({ kind: 'resume', id: 'c' });
  });

  it('ignores another session, and reads a file it can’t as a new session', async () => {
    const store = await loaded();
    await store.started('a', false);
    await store.prompted('other');
    await store.exited('other');
    expect(store.is('a')).toBe(true);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      version: 1,
      id: 'a',
      resumable: false,
    });
    writeFileSync(file, '{"version":1}');
    expect((await loaded()).next()).toEqual({ kind: 'new' });
  });
});
