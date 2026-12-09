import { describe, expect, it } from 'vitest';

import { ApiCallers } from './callers';
import { SessionDirectory } from './directory';
import { sessionName } from './session-api';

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
});
