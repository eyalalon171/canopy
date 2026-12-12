import { describe, expect, it } from 'vitest';

import type { IssueCli } from '../../shared/issues';
import {
  cliEnv,
  GLAB_PAGE,
  listArgs,
  parseIssues,
  problemFrom,
  readNamedIssue,
  readOpenIssues,
  type IssueDeps,
  type RunResult,
} from './cli';
import { parseRemote, type IssueRemote } from './remote';

const GITHUB = parseRemote('git@github.com:cli/cli.git') as IssueRemote;
const GITLAB = parseRemote('https://gitlab.com/gitlab-org/cli.git') as IssueRemote;
const SELF_HOSTED = parseRemote('ssh://git@git.example.com:2222/team/repo.git') as IssueRemote;

// Cut from the P1 trial (2026-12-09, `gh` 2.106.1 on cli/cli), keeping the fields Canopy reads.
const GH_LIST = JSON.stringify([
  {
    assignees: [],
    createdAt: '2026-12-08T04:25:22Z',
    labels: [{ name: 'bug' }, { name: 'priority-3' }],
    number: 15289,
    title: 'gh pr merge --match-head-commit rejects abbreviated SHAs with a raw GraphQL error',
    url: 'https://github.com/cli/cli/issues/15289',
  },
  {
    assignees: [{ login: 'someone' }],
    createdAt: '2026-12-07T22:01:06Z',
    labels: [],
    number: 15284,
    title: '<b>Allow</b> PR authors **without** write access',
    url: 'https://github.com/cli/cli/issues/15284',
  },
]);

// Cut from the P1 trial (`glab` 1.131.0 on gitlab-org/cli); `glab` sends the body too, which Canopy drops.
const glabIssue = (iid: number): Record<string, unknown> => ({
  iid,
  title: `Issue ${String(iid)}`,
  state: 'opened',
  description: '(the issue body)',
  labels: ['backend', 'type::bug'],
  assignees: [{ username: 'someone' }],
  created_at: '2026-12-09T05:53:44.823Z',
  web_url: `https://gitlab.com/gitlab-org/cli/-/work_items/${String(iid)}`,
});

// What each CLI printed when it failed in the P1 trial.
const GH_LOGGED_OUT: RunResult = {
  code: 4,
  stdout: '',
  stderr:
    'To get started with GitHub CLI, please run:  gh auth login\nAlternatively, populate the GH_TOKEN environment variable with a GitHub API authentication token.\n',
};
const GH_BAD_TOKEN: RunResult = {
  code: 1,
  stdout: '',
  stderr:
    'HTTP 401: Bad credentials (https://api.github.com/graphql)\nTry authenticating with:  gh auth login -h github.com\n',
};
const GH_OFFLINE: RunResult = {
  code: 1,
  stdout: '',
  stderr:
    'Post "https://api.github.com/graphql": proxyconnect tcp: dial tcp 127.0.0.1:9: connect: connection refused\n',
};
const GH_NO_DNS: RunResult = {
  code: 1,
  stdout: '',
  stderr:
    'error connecting to api.github.com\ncheck your internet connection or https://githubstatus.com\n',
};
const GLAB_BANNER = '          \n   ERROR  \n          \n';
const GLAB_404: RunResult = {
  code: 1,
  stdout: '{"error":{"message":"404 Not Found"}}\n',
  stderr: GLAB_BANNER,
};
const GLAB_BAD_TOKEN: RunResult = {
  code: 1,
  stdout:
    '{"error":{"message":"GET https://gitlab.com/api/v4/projects/gitlab-org%2Fcli/issues: 401 {message: 401 Unauthorized}"}}\n',
  stderr: GLAB_BANNER,
};
const GLAB_OFFLINE: RunResult = {
  code: 1,
  stdout:
    '{"error":{"message":"Get \\"https://gitlab.com/api/v4/projects/gitlab-org%2Fcli/issues\\": proxyconnect tcp: dial tcp: lookup nonexistent.invalid: no such host"}}\n',
  stderr: GLAB_BANNER,
};

interface Call {
  readonly file: string;
  readonly args: readonly string[];
  readonly env: NodeJS.ProcessEnv;
}

function deps(results: RunResult[], found = true): IssueDeps & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    find: (cli: IssueCli) => Promise.resolve(found ? `/usr/local/bin/${cli}` : undefined),
    run: (file, args, { env }) => {
      calls.push({ file, args, env });
      return Promise.resolve(results.shift() ?? { code: 0, stdout: '[]', stderr: '' });
    },
    env: { PATH: '/usr/bin', HOME: '/home/someone' },
    platform: 'darwin',
  };
}

describe('parseIssues', () => {
  it('reads gh’s list, titles as written', () => {
    expect(parseIssues(GH_LIST, GITHUB)).toEqual([
      {
        number: 15289,
        title: 'gh pr merge --match-head-commit rejects abbreviated SHAs with a raw GraphQL error',
        labels: ['bug', 'priority-3'],
        assignees: [],
        createdAt: '2026-12-08T04:25:22Z',
        url: 'https://github.com/cli/cli/issues/15289',
      },
      {
        number: 15284,
        title: '<b>Allow</b> PR authors **without** write access',
        labels: [],
        assignees: ['someone'],
        createdAt: '2026-12-07T22:01:06Z',
        url: 'https://github.com/cli/cli/issues/15284',
      },
    ]);
  });

  it('reads glab’s list and drops the body', () => {
    const [issue] = parseIssues(JSON.stringify([glabIssue(8849)]), GITLAB) ?? [];
    expect(issue).toEqual({
      number: 8849,
      title: 'Issue 8849',
      labels: ['backend', 'type::bug'],
      assignees: ['someone'],
      createdAt: '2026-12-09T05:53:44.823Z',
      url: 'https://gitlab.com/gitlab-org/cli/-/work_items/8849',
    });
    expect(JSON.stringify(issue)).not.toContain('body');
  });

  it('skips an item without a number, title or https page, and refuses what isn’t a list', () => {
    const bad = [
      { number: 0, title: 't', createdAt: 'x', url: 'https://github.com/a/b/issues/0' },
      { number: 2, createdAt: 'x', url: 'https://github.com/a/b/issues/2' },
      { number: 3, title: 't', createdAt: 'x', url: 'javascript:alert(1)' },
      { number: 4, title: 't', createdAt: 'x', url: 'https://github.com/a/b/issues/4' },
    ];
    expect(parseIssues(JSON.stringify(bad), GITHUB)?.map((i) => i.number)).toEqual([4]);
    expect(parseIssues('{"error":{"message":"404 Not Found"}}', GITHUB)).toBeUndefined();
    expect(parseIssues('not json', GITHUB)).toBeUndefined();
  });
});

describe('problemFrom', () => {
  it('reads gh logged out, and a refused login, as logged out with gh auth login', () => {
    for (const r of [GH_LOGGED_OUT, GH_BAD_TOKEN])
      expect(problemFrom(GITHUB, r, 'darwin')).toEqual({
        kind: 'logged-out',
        cli: 'gh',
        fix: 'gh auth login',
      });
  });

  it('reads glab’s 401 and a hidden project’s 404 as logged out, naming a self-hosted host', () => {
    expect(problemFrom(GITLAB, GLAB_BAD_TOKEN, 'darwin')).toEqual({
      kind: 'logged-out',
      cli: 'glab',
      fix: 'glab auth login',
    });
    expect(problemFrom(SELF_HOSTED, GLAB_404, 'darwin')).toEqual({
      kind: 'logged-out',
      cli: 'glab',
      fix: 'glab auth login --hostname git.example.com',
    });
  });

  it('reads an unreachable host, and a run that timed out, as offline', () => {
    for (const r of [GH_OFFLINE, GH_NO_DNS])
      expect(problemFrom(GITHUB, r, 'darwin').kind).toBe('offline');
    expect(problemFrom(GITLAB, GLAB_OFFLINE, 'darwin').kind).toBe('offline');
    expect(
      problemFrom(GITHUB, { code: null, stdout: '', stderr: '', failed: 'timeout' }, 'darwin'),
    ).toEqual({ kind: 'offline', message: 'No answer from github.com.' });
  });

  it('reads a missing CLI with the command that installs it', () => {
    const missing: RunResult = { code: null, stdout: '', stderr: '', failed: 'missing' };
    expect(problemFrom(GITLAB, missing, 'darwin')).toEqual({
      kind: 'missing',
      cli: 'glab',
      fix: 'brew install glab',
    });
    expect(problemFrom(GITHUB, missing, 'linux')).toEqual({
      kind: 'missing',
      cli: 'gh',
      fix: 'https://cli.github.com',
    });
  });

  it('keeps anything else in the CLI’s words', () => {
    expect(
      problemFrom(GITHUB, { code: 1, stdout: '', stderr: 'something odd\n' }, 'darwin'),
    ).toEqual({ kind: 'error', message: 'something odd' });
  });
});

describe('readOpenIssues', () => {
  it('runs gh once with fixed arguments, naming the repo by URL, update checks off', async () => {
    const d = deps([{ code: 0, stdout: GH_LIST, stderr: '' }]);
    const read = await readOpenIssues(GITHUB, d);
    expect(read.kind === 'ok' && read.issues.length).toBe(2);
    expect(d.calls).toHaveLength(1);
    expect(d.calls[0]?.file).toBe('/usr/local/bin/gh');
    expect(d.calls[0]?.args).toEqual([
      'issue',
      'list',
      '-R',
      'https://github.com/cli/cli',
      '--state',
      'open',
      '--limit',
      '1000',
      '--json',
      'number,title,labels,assignees,createdAt,url',
    ]);
    expect(d.calls[0]?.env).toMatchObject({
      PATH: '/usr/bin',
      GH_NO_UPDATE_NOTIFIER: '1',
      GH_PROMPT_DISABLED: '1',
      GLAB_CHECK_UPDATE: 'false',
    });
  });

  it('pages glab 100 at a time until a page comes back short', async () => {
    const full = JSON.stringify(Array.from({ length: GLAB_PAGE }, (_, i) => glabIssue(300 - i)));
    const short = JSON.stringify([glabIssue(5)]);
    const d = deps([
      { code: 0, stdout: full, stderr: '' },
      { code: 0, stdout: short, stderr: '' },
    ]);
    const read = await readOpenIssues(GITLAB, d);
    expect(read).toMatchObject({ kind: 'ok', truncated: false });
    expect(read.kind === 'ok' && read.issues.length).toBe(GLAB_PAGE + 1);
    expect(d.calls.map((c) => c.args.slice(-1)[0])).toEqual(['1', '2']);
    expect(d.calls[0]?.args.slice(0, 4)).toEqual([
      'issue',
      'list',
      '-R',
      'https://gitlab.com/gitlab-org/cli',
    ]);
  });

  it('runs nothing when the CLI isn’t installed', async () => {
    const d = deps([], false);
    expect(await readOpenIssues(GITHUB, d)).toEqual({
      kind: 'problem',
      problem: { kind: 'missing', cli: 'gh', fix: 'brew install gh' },
    });
    expect(d.calls).toHaveLength(0);
  });

  it('gives the problem when a run fails', async () => {
    expect(await readOpenIssues(GITHUB, deps([GH_LOGGED_OUT]))).toMatchObject({
      kind: 'problem',
      problem: { kind: 'logged-out' },
    });
  });

  it('lists for the self-hosted args', () => {
    expect(listArgs(SELF_HOSTED, 3)).toContain('https://git.example.com/team/repo');
  });
});

describe('readNamedIssue', () => {
  it('reads gh’s closed issue, a pull request’s number and a number that is neither', async () => {
    expect(
      await readNamedIssue(
        GITHUB,
        12,
        deps([
          {
            code: 0,
            stdout: '{"number":12,"state":"CLOSED","url":"https://github.com/cli/cli/issues/12"}',
            stderr: '',
          },
        ]),
      ),
    ).toEqual({
      kind: 'ok',
      issue: { number: 12, state: 'closed', url: 'https://github.com/cli/cli/issues/12' },
    });
    // P1: `gh issue view 1` on cli/cli resolved its first pull request.
    expect(
      await readNamedIssue(
        GITHUB,
        1,
        deps([
          {
            code: 0,
            stdout: '{"number":1,"state":"MERGED","url":"https://github.com/cli/cli/pull/1"}',
            stderr: '',
          },
        ]),
      ),
    ).toMatchObject({ kind: 'ok', issue: { state: 'pull-request' } });
    expect(
      await readNamedIssue(
        GITHUB,
        99999999,
        deps([
          {
            code: 1,
            stdout: '',
            stderr:
              'GraphQL: Could not resolve to an issue or pull request with the number of 99999999. (repository.issue)\n',
          },
        ]),
      ),
    ).toEqual({ kind: 'ok', issue: { number: 99999999, state: 'not-found' } });
  });

  it('reads glab’s closed issue and its 404', async () => {
    const d = deps([
      {
        code: 0,
        stdout: JSON.stringify({ ...glabIssue(1), state: 'closed' }),
        stderr: '',
      },
    ]);
    expect(await readNamedIssue(GITLAB, 1, d)).toMatchObject({
      kind: 'ok',
      issue: { number: 1, state: 'closed' },
    });
    expect(d.calls[0]?.args).toEqual([
      'issue',
      'view',
      '1',
      '-R',
      'https://gitlab.com/gitlab-org/cli',
      '--output',
      'json',
    ]);
    expect(await readNamedIssue(GITLAB, 9, deps([GLAB_404]))).toEqual({
      kind: 'ok',
      issue: { number: 9, state: 'not-found' },
    });
  });

  it('gives a problem when the host can’t be reached', async () => {
    expect(await readNamedIssue(GITHUB, 3, deps([GH_OFFLINE]))).toMatchObject({
      kind: 'problem',
      problem: { kind: 'offline' },
    });
  });
});

describe('cliEnv', () => {
  it('keeps Canopy’s environment and turns the CLIs’ own checks off', () => {
    expect(cliEnv({ A: '1', B: undefined })).toEqual({
      A: '1',
      GH_NO_UPDATE_NOTIFIER: '1',
      GH_PROMPT_DISABLED: '1',
      GH_TELEMETRY: 'false',
      GLAB_CHECK_UPDATE: 'false',
      NO_COLOR: '1',
      GIT_TERMINAL_PROMPT: '0',
    });
  });

  it('turns gh’s telemetry off, over a value Canopy’s own environment has (T5-56)', () => {
    expect(cliEnv({ GH_TELEMETRY: '1' })['GH_TELEMETRY']).toBe('false');
  });
});
