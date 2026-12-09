import { afterEach, describe, expect, it, vi } from 'vitest';

import type { IssueCli, RepoIssues } from '../../shared/issues';
import type { IssueDeps, RunResult } from './cli';
import { parseRemote, type IssueRemote } from './remote';
import { IssuesService, SHOWN_READ_MS, type IssuesRepo } from './service';

const ISSUE = (n: number): Record<string, unknown> => ({
  number: n,
  title: `Issue ${String(n)}`,
  labels: [],
  assignees: [],
  createdAt: '2026-12-01T00:00:00Z',
  url: `https://github.com/owner/repo/issues/${String(n)}`,
});
const LIST = (...ns: number[]): RunResult => ({
  code: 0,
  stdout: JSON.stringify(ns.map(ISSUE)),
  stderr: '',
});
const CLOSED = (n: number): RunResult => ({
  code: 0,
  stdout: JSON.stringify({
    number: n,
    state: 'CLOSED',
    url: `https://github.com/owner/repo/issues/${String(n)}`,
  }),
  stderr: '',
});
const OFFLINE: RunResult = {
  code: 1,
  stdout: '',
  stderr:
    'error connecting to api.github.com\ncheck your internet connection or https://githubstatus.com\n',
};

function setup(repos: IssuesRepo[], results: RunResult[], named: number[] = []) {
  const calls: { folder?: string; args: readonly string[] }[] = [];
  const sent: (readonly RepoIssues[])[] = [];
  const deps: IssueDeps = {
    find: (cli: IssueCli) => Promise.resolve(`/bin/${cli}`),
    run: (_file, args) => {
      calls.push({ args });
      return Promise.resolve(results.shift() ?? LIST());
    },
    env: {},
    platform: 'darwin',
  };
  const origins: Record<string, IssueRemote | undefined> = {
    '/repos/github': parseRemote('git@github.com:owner/repo.git'),
    '/repos/local': undefined,
  };
  let now = 1000;
  const service = new IssuesService(
    {
      repos: () => Promise.resolve(repos),
      named: () => Promise.resolve(named),
      send: (list) => sent.push(list),
    },
    { deps, origin: (folder) => Promise.resolve(origins[folder]), now: () => now },
  );
  return {
    service,
    calls,
    sent,
    last: () => sent.at(-1) ?? [],
    tick: (ms: number) => (now += ms),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('IssuesService', () => {
  it('starts no process for a repo with Issues off', async () => {
    const t = setup([{ path: '/repos/github', issues: false }], []);
    await t.service.refresh();
    expect(t.calls).toHaveLength(0);
    expect(t.service.list()).toEqual([]);
  });

  it('lists no section, and runs nothing, for a repo without an origin it can name', async () => {
    const t = setup([{ path: '/repos/local', issues: true }], []);
    await t.service.refresh();
    expect(t.calls).toHaveLength(0);
    expect(t.service.list()).toEqual([]);
  });

  it('reads a repo with Issues on, with its time', async () => {
    const t = setup([{ path: '/repos/github', issues: true }], [LIST(3, 2)]);
    await t.service.refresh();
    expect(t.last()).toEqual([
      expect.objectContaining({
        repo: '/repos/github',
        host: 'github.com',
        cli: 'gh',
        readAt: 1000,
        reading: false,
        truncated: false,
      }),
    ]);
    expect(t.last()[0]?.issues.map((i) => i.number)).toEqual([3, 2]);
    expect(t.sent[0]?.[0]?.reading).toBe(true);
  });

  it('keeps the last list with its time through an offline read', async () => {
    const t = setup([{ path: '/repos/github', issues: true }], [LIST(3), OFFLINE]);
    await t.service.refresh();
    t.tick(60_000);
    await t.service.refresh();
    const [repo] = t.last();
    expect(repo?.issues.map((i) => i.number)).toEqual([3]);
    expect(repo?.readAt).toBe(1000);
    expect(repo?.problem?.kind).toBe('offline');
  });

  it('reads a named issue missing from the open list once, until it is open again', async () => {
    const t = setup(
      [{ path: '/repos/github', issues: true }],
      [LIST(3), CLOSED(2), LIST(3), LIST(3, 2), LIST(3)],
      [2, 3],
    );
    await t.service.refresh();
    expect(t.last()[0]?.named).toEqual([
      { number: 2, state: 'closed', url: 'https://github.com/owner/repo/issues/2' },
    ]);
    await t.service.refresh(); // kept: no `issue view`
    expect(t.calls.filter((c) => c.args[1] === 'view')).toHaveLength(1);
    await t.service.refresh(); // reopened: in the list
    expect(t.last()[0]?.named).toEqual([]);
    await t.service.refresh(); // closed again: read again
    expect(t.calls.filter((c) => c.args[1] === 'view')).toHaveLength(2);
  });

  it('reads on Plans opening, then every 5 minutes while it shows with focus', async () => {
    vi.useFakeTimers();
    const t = setup([{ path: '/repos/github', issues: true }], []);
    t.service.shown(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(t.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(SHOWN_READ_MS);
    expect(t.calls).toHaveLength(2);
    t.service.focus(false);
    await vi.advanceTimersByTimeAsync(SHOWN_READ_MS * 2);
    expect(t.calls).toHaveLength(2);
    t.service.focus(true); // regained focus reads now
    await vi.advanceTimersByTimeAsync(0);
    expect(t.calls).toHaveLength(3);
    t.service.shown(false);
    await vi.advanceTimersByTimeAsync(SHOWN_READ_MS * 2);
    expect(t.calls).toHaveLength(3);
    t.service.stop();
  });
});
