import { describe, expect, it } from 'vitest';

import { ApiCallers } from './callers';
import { freeName, SessionDirectory, takenNames } from './directory';
import { sessionName, worktreeSessionName } from './session-api';

describe('SessionDirectory', () => {
  it('keeps what main reports of each running session, oldest first, and drops one that ended', () => {
    let now = 100;
    const directory = new SessionDirectory(() => now);
    directory.started('b', { repoPath: '/r', folder: '/r', branch: 'main' });
    now = 50;
    directory.started('a', {
      repoPath: '/r',
      folder: '/r-wt',
      branch: 'sprint-5.4-api',
      item: { kind: 'sprint', id: '5.4' },
      name: 'r-5.4',
    });
    directory.state('a', 'working');
    directory.branch('b', 'feature');
    directory.pullRequest('a', { number: 7, kind: 'pr' }, 'https://example.test/pr/7');
    expect(directory.list().map((s) => s.id)).toEqual(['a', 'b']);
    expect(directory.list()[0]).toMatchObject({
      state: 'working',
      name: 'r-5.4',
      item: { kind: 'sprint', id: '5.4' },
      pullRequest: { number: 7, url: 'https://example.test/pr/7' },
    });
    expect(directory.list()[1]).toMatchObject({ state: 'idle', branch: 'feature' });
    directory.pullRequest('a', undefined, undefined);
    expect(directory.list()[0]).not.toHaveProperty('pullRequest');
    directory.ended('a');
    expect(directory.has('a')).toBe(false);
    expect(directory.list().map((s) => s.id)).toEqual(['b']);
  });

  it("keeps the window's light at rest only while main's state is the one it was worked out from (T2-30)", () => {
    const directory = new SessionDirectory();
    directory.started('a', { repoPath: '/r', folder: '/r', branch: 'main' });
    const light = () => directory.list()[0]?.windowLight;
    // A reopened session that had a turn: main says idle, the window *seen*.
    expect(directory.windowLight('a', 'idle', 'seen')).toBe(true);
    expect(light()).toBe('seen');
    // A new state: the light reported for the old one says nothing now, and a late report of it is refused.
    directory.state('a', 'working');
    expect(light()).toBeUndefined();
    expect(directory.windowLight('a', 'idle', 'seen')).toBe(false);
    directory.state('a', 'turn_ended');
    expect(light()).toBeUndefined();
    expect(directory.windowLight('a', 'turn_ended', 'finished')).toBe(true);
    expect(light()).toBe('finished');
    expect(directory.windowLight('a', 'turn_ended', 'seen')).toBe(true);
    expect(light()).toBe('seen');
  });

  it('refuses a light that doesn’t fit the state, a state at work, and a session that isn’t running (T2-30)', () => {
    const directory = new SessionDirectory();
    directory.started('a', { repoPath: '/r', folder: '/r', branch: 'main' });
    expect(directory.windowLight('a', 'idle', 'finished')).toBe(false);
    expect(directory.windowLight('a', 'idle', 'working')).toBe(false);
    expect(directory.windowLight('a', 'idle', 'toString')).toBe(false);
    directory.state('a', 'turn_ended');
    expect(directory.windowLight('a', 'turn_ended', 'idle')).toBe(false);
    directory.state('a', 'needs_you');
    expect(directory.windowLight('a', 'needs_you', 'seen')).toBe(false);
    expect(directory.windowLight('a', 'constructor', 'seen')).toBe(false);
    expect(directory.windowLight('b', 'idle', 'idle')).toBe(false);
    expect(directory.list()[0]?.windowLight).toBeUndefined();
    // Dropped with the session: a reopening under the same id starts without it.
    directory.state('a', 'idle');
    expect(directory.windowLight('a', 'idle', 'seen')).toBe(true);
    directory.ended('a');
    directory.started('a', { repoPath: '/r', folder: '/r', branch: 'main' });
    expect(directory.list()[0]?.windowLight).toBeUndefined();
  });

  it("labels a session by its first prompt, and keeps a reopened session's saved label", () => {
    const directory = new SessionDirectory();
    directory.started('a', { repoPath: '/r', folder: '/r', branch: undefined });
    directory.started('b', { repoPath: '/r', folder: '/r', branch: undefined, label: 'saved' });
    directory.prompt('a', '  ');
    directory.prompt('a', 'fix the build');
    directory.prompt('a', 'and then this');
    directory.prompt('b', 'a later prompt');
    expect(directory.list().map((s) => s.label)).toEqual(['fix the build', 'saved']);
  });

  it("keeps each running session's inbox in memory until it ends (P6)", () => {
    const directory = new SessionDirectory();
    directory.inbox('unknown', '/tmp/cc-socks/1.sock');
    expect(directory.inboxOf('unknown')).toBeUndefined();
    directory.started('a', { repoPath: '/r', folder: '/r', branch: undefined });
    directory.inbox('a', '/tmp/cc-socks/2.sock');
    expect(directory.inboxOf('a')).toBe('/tmp/cc-socks/2.sock');
    directory.ended('a');
    expect(directory.inboxOf('a')).toBeUndefined();
  });
});

describe('ApiCallers', () => {
  it("knows a session by its current secret only, until it's forgotten", () => {
    const callers = new ApiCallers();
    const first = callers.issue('a');
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(callers.verify('a', first)).toBe(true);
    expect(callers.verify('b', first)).toBe(false);
    expect(callers.verify('a', 'f'.repeat(64))).toBe(false);
    expect(callers.verify('a', 'not hex')).toBe(false);
    // A reopen gets a new secret: the old one no longer works.
    const second = callers.issue('a');
    expect(callers.verify('a', first)).toBe(false);
    expect(callers.verify('a', second)).toBe(true);
    callers.forget('a');
    expect(callers.verify('a', second)).toBe(false);
  });
});

describe('sessionName', () => {
  it('names a session from the plan `<repo>-<id>`, in plain characters (P5)', () => {
    expect(sessionName('canopy', { kind: 'sprint', id: '5.4' })).toBe('canopy-5.4');
    expect(sessionName('canopy', { kind: 'task', id: 'T5-7' })).toBe('canopy-T5-7');
    expect(sessionName('my app', { kind: 'sprint', id: '1.2' })).toBe('my-app-1.2');
  });

  it('names a keyed plan’s item by its keyed id (sprint 5.13)', () => {
    expect(sessionName('canopy', { kind: 'sprint', id: '1.2', key: 'ops' })).toBe('canopy-ops-1.2');
    expect(sessionName('canopy', { kind: 'task', id: 'T1-3', key: 'ops' })).toBe('canopy-ops-T1-3');
  });
});

describe('worktreeSessionName', () => {
  it("names a session in a worktree after its item on a sprint's or task's branch, as the plan's are (5.14, P2)", () => {
    expect(worktreeSessionName('canopy', 'sprint-5.14-session-names')).toBe('canopy-5.14');
    expect(worktreeSessionName('canopy', 'task-t1-15-dismissed-worktree')).toBe('canopy-T1-15');
    expect(worktreeSessionName('canopy', 'task-t1-15-dismissed-worktree')).toBe(
      sessionName('canopy', { kind: 'task', id: 'T1-15' }),
    );
  });

  it('names one on a deeper sprint’s branch by its id, as Start names it (sprint 5.15, #65)', () => {
    expect(worktreeSessionName('canopy', 'sprint-2.4.1-follow-up')).toBe('canopy-2.4.1');
    expect(worktreeSessionName('canopy', 'sprint-2.4.1-follow-up')).toBe(
      sessionName('canopy', { kind: 'sprint', id: '2.4.1' }),
    );
    expect(worktreeSessionName('canopy', 'sprint-ops-2.4.1.2-x')).toBe('canopy-ops-2.4.1.2');
  });

  it('names one on a keyed plan’s branch by its keyed id, as Start names it (sprint 5.13)', () => {
    expect(worktreeSessionName('canopy', 'sprint-ops-1.2-restore-drill')).toBe('canopy-ops-1.2');
    expect(worktreeSessionName('canopy', 'task-ops-t1-3-alert')).toBe(
      sessionName('canopy', { kind: 'task', id: 'T1-3', key: 'ops' }),
    );
  });

  it('names one on any other branch `<repo>-<branch>`, `/` made `-`', () => {
    expect(worktreeSessionName('canopy', 'fix-scroll')).toBe('canopy-fix-scroll');
    expect(worktreeSessionName('canopy', 'feature/new-pane')).toBe('canopy-feature-new-pane');
    expect(worktreeSessionName('my app', 'plan-2026-12-10')).toBe('my-app-plan-2026-12-10');
    // Not quite a sprint's or a task's branch: named after the branch.
    expect(worktreeSessionName('canopy', 'sprint-notes')).toBe('canopy-sprint-notes');
    expect(worktreeSessionName('canopy', 'task-t1-x')).toBe('canopy-task-t1-x');
  });

  it("leaves a detached HEAD's session to Claude Code's own name", () => {
    expect(worktreeSessionName('canopy', undefined)).toBeUndefined();
    expect(worktreeSessionName('canopy', '')).toBeUndefined();
  });
});

describe('a free name (T5-19)', () => {
  it("gives a session in a worktree another running session's name with -2, as from Start and by hand there", () => {
    const directory = new SessionDirectory();
    directory.started('from-start', {
      repoPath: '/r',
      folder: '/r-wt',
      branch: 'task-t1-3-fix',
      item: { kind: 'task', id: 'T1-3' },
      name: sessionName('r', { kind: 'task', id: 'T1-3' }),
    });
    const byHand = worktreeSessionName('r', 'task-t1-3-fix') ?? '';
    expect(byHand).toBe('r-T1-3');
    expect(freeName(byHand, takenNames(directory.list(), '/r'))).toBe('r-T1-3-2');
  });

  it('keeps a name no running session in the repo is shown by, and steps past every one that is', () => {
    expect(freeName('r-T1-3', [])).toBe('r-T1-3');
    expect(freeName('r-T1-3', ['r-T1-3', 'r-T1-3-2', 'r-T1-4'])).toBe('r-T1-3-3');
  });

  it("reads the names of the repo's other running sessions as they're shown: name, else label, else Session N", () => {
    const directory = new SessionDirectory();
    directory.started('a', { repoPath: '/r', folder: '/r', branch: 'main', name: 'r-5.4' });
    directory.started('b', {
      repoPath: '/r',
      folder: '/r',
      branch: 'main',
      label: 'fix the tests',
    });
    directory.started('c', { repoPath: '/r', folder: '/r', branch: 'main', number: 3 });
    directory.started('d', { repoPath: '/other', folder: '/other', branch: 'main', name: 'o-1' });
    expect(takenNames(directory.list(), '/r')).toEqual(['r-5.4', 'fix the tests', 'Session 3']);
    expect(takenNames(directory.list(), '/r', 'a')).toEqual(['fix the tests', 'Session 3']);
  });
});
