import { describe, expect, it } from 'vitest';

import type { FoundWorktrees } from '../shared/api';
import type { PlanItemRef } from '../shared/start';
import {
  ASKED_HOLD_MS,
  itemRefOf,
  WorktreeSessions,
  type WorktreeListing,
  type WorktreeStart,
} from './worktree-sessions';

const REPO = '/r/app';

/** A world with one repo, whose reads return `listings` in turn; it records the starts asked for. */
function world(
  options: {
    found?: FoundWorktrees;
    on?: boolean;
    running?: string[];
    made?: string[];
    branches?: Record<string, string>;
    /** Items the plan has: a prompt is typed only for these. */
    plan?: string[];
  } = {},
) {
  const starts: WorktreeStart[] = [];
  const listings: WorktreeListing[] = [];
  let now = 0;
  const repo = {
    path: REPO,
    found: options.found ?? 'add',
    newWorktreeSession: options.on ?? true,
  };
  const sessions = new WorktreeSessions({
    repos: () => [repo],
    read: (_path, observe) => {
      const next = listings.shift();
      if (next !== undefined) observe(next);
      return Promise.resolve();
    },
    runningIn: (folder) => (options.running ?? []).includes(folder),
    madeByCanopy: (folder) => (options.made ?? []).includes(folder),
    branch: (folder) => Promise.resolve(options.branches?.[folder]),
    prompt: (_repo, item: PlanItemRef) =>
      Promise.resolve(
        (options.plan ?? []).includes(item.id)
          ? item.kind === 'sprint'
            ? `/sprint-start ${item.id}`
            : `/task start ${item.id}`
          : undefined,
      ),
    start: (start) => starts.push(start),
    now: () => now,
  });
  return {
    sessions,
    starts,
    repo,
    /** Queues a read's result for the next tick. */
    lists: (listing: WorktreeListing) => listings.push(listing),
    later: (ms: number) => {
      now += ms;
    },
  };
}

describe('itemRefOf', () => {
  it("names the item of a sprint's or task's branch, and nothing on any other (5.14, P4)", () => {
    expect(itemRefOf('sprint-5.14-session-names')).toEqual({ kind: 'sprint', id: '5.14' });
    expect(itemRefOf('task-t9-9-a-fix')).toEqual({ kind: 'task', id: 'T9-9' });
    expect(itemRefOf('feature/x')).toBeUndefined();
  });

  it('names a keyed plan’s item by its bare id and key, as Start names it (sprint 5.13)', () => {
    expect(itemRefOf('sprint-ops-1.2-restore-drill')).toEqual({
      kind: 'sprint',
      id: '1.2',
      key: 'ops',
    });
    expect(itemRefOf('task-ops-t1-3-alert')).toEqual({ kind: 'task', id: 'T1-3', key: 'ops' });
  });
});

describe('WorktreeSessions (sprint 5.14, P4)', () => {
  it('starts a session in a worktree added at once after the first read, with its item typed', async () => {
    const w = world({ branches: { '/r/app-t9': 'task-t9-9-a-fix' }, plan: ['T9-9'] });
    w.lists({ listed: ['/r/app-old'], added: ['/r/app-old'] });
    w.lists({ listed: ['/r/app-old', '/r/app-t9'], added: ['/r/app-t9'] });
    await w.sessions.tick();
    // The first read on launch only learns what's there: no session for the worktree found then.
    expect(w.starts).toEqual([]);
    await w.sessions.tick();
    expect(w.starts).toEqual([
      { repoPath: REPO, folder: '/r/app-t9', prompt: '/task start T9-9', select: false },
    ]);
  });

  it("learns from the window's reads as from its own", async () => {
    const w = world({ branches: { '/r/app-5': 'sprint-5.14-names' }, plan: ['5.14'] });
    await w.sessions.observe(REPO, { listed: [], added: [] });
    await w.sessions.observe(REPO, { listed: ['/r/app-5'], added: ['/r/app-5'] });
    expect(w.starts).toEqual([
      { repoPath: REPO, folder: '/r/app-5', prompt: '/sprint-start 5.14', select: false },
    ]);
  });

  it('types nothing on another branch, or when the plan is off or has no such item', async () => {
    const w = world({
      branches: { '/r/a': 'fix-scroll', '/r/b': 'task-t9-8-gone' },
      plan: [],
    });
    await w.sessions.observe(REPO, { listed: [], added: [] });
    await w.sessions.observe(REPO, {
      listed: ['/r/a', '/r/b', '/r/c'],
      added: ['/r/a', '/r/b', '/r/c'],
    });
    expect(w.starts).toEqual([
      { repoPath: REPO, folder: '/r/a', select: false },
      { repoPath: REPO, folder: '/r/b', select: false },
      { repoPath: REPO, folder: '/r/c', select: false }, // detached: no branch
    ]);
  });

  it('starts none for a worktree listed before, when the repo starts adding found ones', async () => {
    const w = world();
    await w.sessions.observe(REPO, { listed: ['/r/a'], added: [] });
    await w.sessions.observe(REPO, { listed: ['/r/a'], added: ['/r/a'] });
    expect(w.starts).toEqual([]);
  });

  it('starts none where a session runs, in a worktree Canopy made, or with the setting off', async () => {
    const w = world({ running: ['/r/a'], made: ['/r/b'] });
    await w.sessions.observe(REPO, { listed: [], added: [] });
    await w.sessions.observe(REPO, { listed: ['/r/a', '/r/b'], added: ['/r/a', '/r/b'] });
    expect(w.starts).toEqual([]);

    const off = world({ on: false });
    await off.sessions.observe(REPO, { listed: [], added: [] });
    await off.sessions.observe(REPO, { listed: ['/r/c'], added: ['/r/c'] });
    await off.sessions.addedByHand(REPO, '/r/d');
    expect(off.starts).toEqual([]);
  });

  it('reads only repos that add found worktrees at once, with the setting on', async () => {
    for (const w of [world({ found: 'show' }), world({ on: false })]) {
      w.lists({ listed: [], added: [] });
      w.lists({ listed: ['/r/a'], added: ['/r/a'] });
      await w.sessions.tick();
      await w.sessions.tick();
      expect(w.starts).toEqual([]);
    }
  });

  it("starts one for the found row's Add, once while the window starts it", async () => {
    const w = world({ found: 'show', branches: { '/r/a': 'other' } });
    await w.sessions.addedByHand(REPO, '/r/a');
    await w.sessions.addedByHand(REPO, '/r/a');
    expect(w.starts).toEqual([{ repoPath: REPO, folder: '/r/a' }]);
    // Long after, with none running there (its session ended), a new Add starts one again.
    w.later(ASKED_HOLD_MS);
    await w.sessions.addedByHand(REPO, '/r/a');
    expect(w.starts).toHaveLength(2);
  });

  it('learns again after the repo is removed', async () => {
    const w = world();
    await w.sessions.observe(REPO, { listed: [], added: [] });
    w.sessions.forget(REPO);
    await w.sessions.observe(REPO, { listed: ['/r/a'], added: ['/r/a'] });
    expect(w.starts).toEqual([]);
  });
});
