import { describe, expect, it } from 'vitest';

import type { IssueDeps, RunResult } from './cli';
import { mergedArgs, mergedFrom, readPrMerged } from './merged';
import type { IssueRemote } from './remote';

const GH: IssueRemote = {
  host: 'github.com',
  path: 'owner/app',
  cli: 'gh',
  repoUrl: 'https://github.com/owner/app',
};
const GLAB: IssueRemote = {
  host: 'gitlab.com',
  path: 'group/app',
  cli: 'glab',
  repoUrl: 'https://gitlab.com/group/app',
};
const ok = (stdout: string): RunResult => ({ code: 0, stdout, stderr: '' });

describe('mergedArgs', () => {
  it('names the repo with -R and asks only for merged ones from the branch', () => {
    expect(mergedArgs(GH, 'task-t1')).toEqual([
      'pr',
      'list',
      '-R',
      'https://github.com/owner/app',
      '--head',
      'task-t1',
      '--state',
      'merged',
      '--json',
      'number,headRefOid,baseRefName',
      '-L',
      '20',
    ]);
    expect(mergedArgs(GLAB, 'task-t1')).toEqual([
      'mr',
      'list',
      '-R',
      'https://gitlab.com/group/app',
      '--source-branch',
      'task-t1',
      '--merged',
      '-F',
      'json',
      '-P',
      '20',
    ]);
  });
});

describe('mergedFrom', () => {
  // As `gh` 2.106.1 printed it for this repo's sprint 5.7 branch (sprint 5.11 Log), trimmed to the fields read.
  const ghMerged = '[{"baseRefName":"main","headRefOid":"263b02b","number":64}]';

  it('says merged only for a PR into the default branch at the branch head', () => {
    expect(mergedFrom(GH, ok(ghMerged), '263b02b', 'main')).toBe('merged');
    expect(mergedFrom(GH, ok(ghMerged), 'later00', 'main')).toBe('not-merged');
    expect(mergedFrom(GH, ok(ghMerged), '263b02b', 'release')).toBe('not-merged');
    expect(mergedFrom(GH, ok('[]'), '263b02b', 'main')).toBe('not-merged');
    expect(
      mergedFrom(GLAB, ok('[{"sha":"263b02b","target_branch":"main"}]'), '263b02b', 'main'),
    ).toBe('merged');
  });

  it('says unknown when the CLI failed or printed something else', () => {
    expect(mergedFrom(GH, { code: 1, stdout: '', stderr: 'auth' }, 'a', 'main')).toBe('unknown');
    expect(
      mergedFrom(GH, { code: null, stdout: '', stderr: '', failed: 'timeout' }, 'a', 'main'),
    ).toBe('unknown');
    expect(mergedFrom(GH, ok('not json'), 'a', 'main')).toBe('unknown');
    expect(mergedFrom(GH, ok('{}'), 'a', 'main')).toBe('unknown');
  });
});

describe('readPrMerged', () => {
  it("runs the user's own CLI with its update checks off, and says unknown when it isn't installed", async () => {
    const runs: { file: string; args: readonly string[]; env: NodeJS.ProcessEnv }[] = [];
    const deps: IssueDeps = {
      find: (cli) => Promise.resolve(cli === 'gh' ? '/usr/local/bin/gh' : undefined),
      run: (file, args, { env }) => {
        runs.push({ file, args, env });
        return Promise.resolve(ok('[]'));
      },
      env: { PATH: '/usr/bin' },
      platform: 'darwin',
    };
    expect(await readPrMerged(GH, 'task-t1', 'a', 'main', deps)).toBe('not-merged');
    expect(runs[0]?.file).toBe('/usr/local/bin/gh');
    expect(runs[0]?.env).toMatchObject({ GH_NO_UPDATE_NOTIFIER: '1', GLAB_CHECK_UPDATE: 'false' });
    expect(await readPrMerged(GLAB, 'task-t1', 'a', 'main', deps)).toBe('unknown');
    expect(runs).toHaveLength(1);
  });
});
