/** Main's issue calls (sprint 5.8), against a real repo list and a fake `gh`. */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CHANNELS } from '../../shared/api';
import { RepoStore } from '../repo-store';
import type { RunResult } from './cli';
import { registerIssues, suggestsIssues } from './ipc';
import { parseRemote, type IssueRemote } from './remote';

const OURS = { ours: true } as unknown as IpcMainInvokeEvent;
const OTHER = { ours: false } as unknown as IpcMainInvokeEvent;

let dir = '';
let repo = '';
let store: RepoStore;
let origins: Record<string, IssueRemote | undefined>;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'canopy-issues-ipc-'));
  repo = join(dir, 'app');
  mkdirSync(repo);
  store = new RepoStore(join(dir, 'repos.json'));
  await store.load();
  await store.add({ path: repo, name: 'app' });
  origins = { [repo]: parseRemote('git@github.com:owner/repo.git') };
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const origin = (folder: string): Promise<IssueRemote | undefined> =>
  Promise.resolve(origins[folder]);

function setup() {
  const handlers = new Map<string, (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown>();
  const listeners = new Map<string, (event: IpcMainEvent, ...args: unknown[]) => void>();
  const opened: string[] = [];
  const runs: (readonly string[])[] = [];
  const list: RunResult = {
    code: 0,
    stdout: JSON.stringify([
      {
        number: 7,
        title: 'Seven',
        labels: [],
        assignees: [],
        createdAt: '2026-12-01T00:00:00Z',
        url: 'https://github.com/owner/repo/issues/7',
      },
    ]),
    stderr: '',
  };
  const service = registerIssues({
    handle: (channel, listener) => handlers.set(channel, listener),
    on: (channel, listener) => listeners.set(channel, listener),
    fromOurWindow: (event) => (event as unknown as { ours: boolean }).ours,
    repos: () => store,
    send: () => undefined,
    named: () => Promise.resolve([]),
    openExternal: (url) => {
      opened.push(url);
      return Promise.resolve();
    },
    deps: {
      find: (cli) => Promise.resolve(`/bin/${cli}`),
      run: (_file, args) => {
        runs.push(args);
        return Promise.resolve(list);
      },
      env: {},
      platform: 'darwin',
    },
    origin,
  });
  const call = (channel: string, event: IpcMainInvokeEvent, ...args: unknown[]) =>
    handlers.get(channel)?.(event, ...args);
  return { service, call, opened, runs };
}

describe('suggestsIssues', () => {
  it('offers Issues for a repo on GitHub or gitlab.com with it off, and for nothing else', async () => {
    expect(await suggestsIssues(store, repo, origin)).toBe('github.com');
    origins[repo] = parseRemote('git@gitlab.com:group/repo.git');
    expect(await suggestsIssues(store, repo, origin)).toBe('gitlab.com');
    origins[repo] = parseRemote('ssh://git@git.example.com:2222/team/repo.git');
    expect(await suggestsIssues(store, repo, origin)).toBeUndefined();
    origins[repo] = undefined;
    expect(await suggestsIssues(store, repo, origin)).toBeUndefined();
    origins[repo] = parseRemote('git@github.com:owner/repo.git');
    await store.setIssues(repo, true);
    expect(await suggestsIssues(store, repo, origin)).toBeUndefined();
    expect(await suggestsIssues(store, join(dir, 'unlisted'), origin)).toBeUndefined();
  });
});

describe('registerIssues', () => {
  it('reads a repo once Issues is turned on, and nothing before', async () => {
    const t = setup();
    await t.call(CHANNELS.refreshIssues, OURS);
    expect(t.runs).toHaveLength(0);
    expect(await t.call(CHANNELS.setIssues, OURS, repo, true)).toBe(true);
    expect(t.runs).toHaveLength(1);
    expect(await t.call(CHANNELS.issues, OURS)).toMatchObject([{ repo, issues: [{ number: 7 }] }]);
    expect(await t.call(CHANNELS.setIssues, OURS, repo, 'yes')).toBe(false);
    expect(await t.call(CHANNELS.setIssues, OTHER, repo, false)).toBe(false);
    expect(store.issues(repo)).toBe(true);
  });

  it('opens only an issue main read, at the page it read', async () => {
    const t = setup();
    await t.call(CHANNELS.setIssues, OURS, repo, true);
    expect(await t.call(CHANNELS.openIssue, OURS, repo, 7)).toBe(true);
    expect(t.opened).toEqual(['https://github.com/owner/repo/issues/7']);
    expect(await t.call(CHANNELS.openIssue, OURS, repo, 8)).toBe(false);
    expect(await t.call(CHANNELS.openIssue, OURS, repo, '7')).toBe(false);
    expect(await t.call(CHANNELS.openIssue, OTHER, repo, 7)).toBe(false);
    expect(t.opened).toHaveLength(1);
  });

  it('answers another page’s calls with nothing', async () => {
    const t = setup();
    await t.call(CHANNELS.setIssues, OURS, repo, true);
    expect(await t.call(CHANNELS.issues, OTHER)).toEqual([]);
    expect(await t.call(CHANNELS.suggestIssues, OTHER, repo)).toBeUndefined();
  });
});
