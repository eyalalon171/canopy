import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SessionStore, type StartedSession } from './session-store';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

describe('SessionStore', () => {
  let dir = '';
  let file = '';

  const start = (id: string, extra: Partial<StartedSession> = {}): StartedSession => ({
    id,
    agent: 'claude',
    repoPath: '/work/app',
    folder: '/work/app',
    branch: 'main',
    startedAt: 1000,
    ...extra,
  });

  const onDisk = (): unknown => JSON.parse(readFileSync(file, 'utf8'));

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'canopy-sessions-'));
    file = join(dir, 'data', 'sessions.json');
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('starts empty when there is no file', async () => {
    expect(await new SessionStore(file).load()).toEqual({ sessions: [] });
  });

  it('saves nothing until the first prompt: an empty session has nothing to resume', async () => {
    const store = new SessionStore(file);
    await store.load();
    await store.started(start(A));
    await store.prompted(A, '   ', 1500);
    await store.turnEnded(A, 'main', 1600);
    await store.exited(A, 1700);
    expect(store.list()).toEqual([]);
    expect(() => statSync(file)).toThrow();
  });

  it('keeps a session across a restart, labelled by its first prompt, privately', async () => {
    const store = new SessionStore(file);
    await store.load();
    await store.started(start(A, { folder: '/work/app-session-2', branch: 'session-2' }));
    await store.prompted(A, 'fix the\ncart total', 2000);
    await store.prompted(A, 'and the tax', 3000);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(onDisk()).toEqual({
      version: 1,
      sessions: [
        {
          id: A,
          agent: 'claude',
          repoPath: '/work/app',
          folder: '/work/app-session-2',
          label: 'fix the cart total',
          branch: 'session-2',
          startedAt: 1000,
          since: 2000,
          open: true,
        },
      ],
    });

    const again = await new SessionStore(file).load();
    expect(again.sessions.map((s) => s.label)).toEqual(['fix the cart total']);
    expect(readdirSync(join(dir, 'data'))).toEqual(['sessions.json']);
  });

  it('records each turn end: the branch it is on now, and when', async () => {
    const store = new SessionStore(file);
    await store.load();
    await store.started(start(A));
    await store.prompted(A, 'go', 1100);
    await store.turnEnded(A, 'from-claude', 1200);
    expect(store.get(A)).toMatchObject({ branch: 'from-claude', since: 1200 });
    await store.turnEnded(A, undefined, 1300);
    const detached = store.get(A);
    expect(detached).toMatchObject({ since: 1300 });
    expect(detached).not.toHaveProperty('branch');
  });

  it('keeps the branch read before the first prompt', async () => {
    const store = new SessionStore(file);
    await store.load();
    await store.started(start(A));
    await store.turnEnded(A, 'switched', 1100);
    await store.prompted(A, 'go', 1200);
    expect(store.get(A)?.branch).toBe('switched');
  });

  it('keeps an ended session, no longer open', async () => {
    const store = new SessionStore(file);
    await store.load();
    await store.started(start(A));
    await store.prompted(A, 'go', 1100);
    await store.exited(A, 1900);
    expect(store.get(A)).toMatchObject({ open: false, since: 1900 });
    expect((await new SessionStore(file).load()).sessions).toHaveLength(1);
  });

  it('keeps sessions open when Canopy quits, ignoring the ends quitting causes', async () => {
    const store = new SessionStore(file);
    await store.load();
    await store.started(start(A));
    await store.prompted(A, 'one', 1100);
    await store.started(start(B, { startedAt: 1050 }));
    await store.prompted(B, 'two', 1150);
    await store.exited(B, 1200);
    await store.closing([A], 5000);
    await store.exited(A, 5001);
    await store.flush();
    const after = await new SessionStore(file).load();
    expect(after.sessions.map((s) => [s.id, s.open, s.since])).toEqual([
      [A, true, 5000],
      [B, false, 1200],
    ]);
  });

  it('lists sessions in the order they started, not the order of their first prompts', async () => {
    const store = new SessionStore(file);
    await store.load();
    await store.started(start(A, { startedAt: 2000 }));
    await store.started(start(B, { startedAt: 1000 }));
    await store.prompted(A, 'second', 2100);
    await store.prompted(B, 'first', 2200);
    expect(store.list().map((s) => s.label)).toEqual(['first', 'second']);
  });

  it('opens a saved session again when it is reopened, keeping its place and label', async () => {
    const first = new SessionStore(file);
    await first.load();
    await first.started(start(A));
    await first.prompted(A, 'go', 1100);
    await first.exited(A, 1200);

    const store = new SessionStore(file);
    await store.load();
    await store.started(start(A, { startedAt: 9000, branch: 'later' }));
    expect(store.get(A)).toMatchObject({
      label: 'go',
      startedAt: 1000,
      open: true,
      since: 9000,
      branch: 'later',
    });
  });

  it('counts sessions left open as ended once the offer to reopen is dismissed, but not running ones', async () => {
    const first = new SessionStore(file);
    await first.load();
    await first.started(start(A));
    await first.prompted(A, 'one', 1100);
    await first.closing([A], 2000);

    const store = new SessionStore(file);
    await store.load();
    await store.started(start(B, { startedAt: 3000 }));
    await store.prompted(B, 'two', 3100);
    await store.dismiss([B]);
    expect(store.list().map((s) => [s.id, s.open, s.since])).toEqual([
      [A, false, 2000],
      [B, true, 3100],
    ]);
  });

  it('records the conversation a session switched to, for reopening (sprint 2.1, P13)', async () => {
    const store = new SessionStore(file);
    await store.load();
    // Switched before its first prompt (a /resume at once): kept until the session is saved.
    await store.started(start(A));
    await store.conversation(A, 'c-resumed');
    await store.prompted(A, 'go on', 1500);
    // Switched after it was saved; switching back to its own id drops the field.
    await store.started(start(B));
    await store.prompted(B, 'first', 1500);
    await store.conversation(B, 'c-cleared');
    await store.flush();
    expect(store.get(A)?.conversationId).toBe('c-resumed');
    expect(store.get(B)?.conversationId).toBe('c-cleared');
    const again = new SessionStore(file);
    await again.load();
    expect(again.get(B)).toMatchObject({ id: B, conversationId: 'c-cleared', label: 'first' });
    await again.conversation(B, B);
    expect(again.get(B)).not.toHaveProperty('conversationId');
  });

  it('keeps the name Canopy gave a session, across a restart, and none when it gave none (sprint 5.4, P5)', async () => {
    const store = new SessionStore(file);
    await store.load();
    await store.started(start(A, { name: 'app-5.4' }));
    await store.prompted(A, 'start the sprint', 1500);
    await store.started(start(B));
    await store.prompted(B, 'by hand', 1500);
    await store.flush();
    const again = new SessionStore(file);
    await again.load();
    expect(again.get(A)).toMatchObject({ name: 'app-5.4', label: 'start the sprint' });
    expect(again.get(B)).not.toHaveProperty('name');
  });

  it("keeps a session's Session N across a restart, and numbers one an older Canopy saved (T5-23)", async () => {
    const store = new SessionStore(file);
    await store.load();
    await store.started(start(A, { number: 3 }));
    await store.prompted(A, 'first', 1500);
    await store.flush();
    const again = new SessionStore(file);
    await again.load();
    expect(again.get(A)).toMatchObject({ number: 3, label: 'first' });
    // A reopen takes the number the window gives it.
    await again.started(start(A, { number: 5, startedAt: 3000 }));
    expect(again.get(A)).toMatchObject({ number: 5, open: true });

    const old = { agent: 'claude', folder: '/work/app', label: 'old', since: 1, open: false };
    mkdirSync(join(dir, 'data'), { recursive: true });
    writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        sessions: [
          { ...old, id: 'x', repoPath: '/work/app', startedAt: 1 },
          { ...old, id: 'y', repoPath: '/work/app', startedAt: 2, number: 4 },
          { ...old, id: 'z', repoPath: '/work/site', startedAt: 3 },
        ],
      }),
    );
    const older = new SessionStore(file);
    await older.load();
    expect(older.list().map((s) => [s.id, s.number])).toEqual([
      ['x', 5],
      ['y', 4],
      ['z', 1],
    ]);
  });

  it('forgets a session, or every session of a repo', async () => {
    const store = new SessionStore(file);
    await store.load();
    await store.started(start(A));
    await store.prompted(A, 'one', 1100);
    await store.started(start(B, { repoPath: '/work/lib', folder: '/work/lib' }));
    await store.prompted(B, 'two', 1100);
    await store.forgetRepo('/work/app');
    expect(store.list().map((s) => s.id)).toEqual([B]);
    await store.forget(B);
    expect(onDisk()).toEqual({ version: 1, sessions: [] });
  });

  it('sets a corrupt file aside and starts empty', async () => {
    mkdirSync(join(dir, 'data'));
    writeFileSync(file, '{"version":1,"sessions":[{"id":3}]}');
    const loaded = await new SessionStore(file).load();
    expect(loaded.sessions).toEqual([]);
    expect(loaded.warning).toMatch(/set aside as sessions\.json\.corrupt-/);
    expect(readdirSync(join(dir, 'data')).some((f) => f.startsWith('sessions.json.corrupt-'))).toBe(
      true,
    );
  });

  it('leaves a newer version alone and never saves over it', async () => {
    mkdirSync(join(dir, 'data'));
    const newer = '{"version":99,"sessions":"something else"}';
    writeFileSync(file, newer);
    const store = new SessionStore(file);
    const loaded = await store.load();
    expect(loaded.warning).toMatch(/newer version/);
    await store.started(start(A));
    await store.prompted(A, 'go', 1100);
    expect(readFileSync(file, 'utf8')).toBe(newer);
  });
});
