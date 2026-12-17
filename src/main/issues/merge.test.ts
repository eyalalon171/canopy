import { describe, expect, it } from 'vitest';

import type { RunResult } from './cli';
import { mergeArgs, mergeCar, openArgs, readyArgs, viewArgs, type MergeDeps } from './merge';
import type { IssueRemote } from './remote';

// Sprint 7.4 (P7): one car's merge, with a fake CLI runner that answers as P1 (a) measured `gh` 2.106.1.
const GH: IssueRemote = {
  host: 'github.com',
  path: 'o/r',
  cli: 'gh',
  repoUrl: 'https://github.com/o/r',
};
const GLAB: IssueRemote = {
  host: 'gitlab.com',
  path: 'g/r',
  cli: 'glab',
  repoUrl: 'https://gitlab.com/g/r',
};
const HEAD = 'a'.repeat(40);
const CAR = { branch: 'task-t1-1-a', head: HEAD };

function ok(stdout = ''): RunResult {
  return { code: 0, stdout, stderr: '' };
}

/** A fake CLI: each call's arguments recorded, and answered in turn by `answers` (by the call's first two words). */
function fake(answers: Record<string, (RunResult | (() => RunResult))[]>) {
  const calls: string[][] = [];
  const waits: number[] = [];
  const deps: MergeDeps = {
    find: () => Promise.resolve('/usr/bin/gh'),
    env: { PATH: '/usr/bin' },
    platform: 'darwin',
    wait: (ms) => {
      waits.push(ms);
      return Promise.resolve();
    },
    run: (_file, args, { env }) => {
      calls.push([...args]);
      expect(env['GH_TELEMETRY']).toBe('false'); // cliEnv's, every call
      const key = args.slice(0, 2).join(' ');
      const next = answers[key]?.shift();
      const r = typeof next === 'function' ? next() : next;
      return Promise.resolve(r ?? { code: 1, stdout: '', stderr: `no answer for ${key}` });
    },
  };
  return { deps, calls, waits };
}

const open = (over: Record<string, unknown> = {}) =>
  ok(
    JSON.stringify([
      { number: 7, headRefOid: HEAD, isDraft: false, mergeable: 'MERGEABLE', ...over },
    ]),
  );

describe('mergeCar (gh)', () => {
  it('lists, merges with a merge commit at the built head, and reads it merged', async () => {
    const { deps, calls } = fake({
      'pr list': [open()],
      'pr merge': [ok()],
      'pr view': [ok('{"state":"MERGED"}')],
    });
    expect(await mergeCar(GH, CAR, deps)).toEqual({ ok: true, number: 7 });
    expect(calls).toEqual([openArgs(GH, CAR.branch), mergeArgs(GH, 7, HEAD), viewArgs(GH, 7)]);
    expect(mergeArgs(GH, 7, HEAD)).toEqual([
      'pr',
      'merge',
      '7',
      '-R',
      'https://github.com/o/r',
      '--merge',
      '--match-head-commit',
      HEAD,
    ]);
  });

  it('marks a draft ready first, then reads it again', async () => {
    const { deps, calls } = fake({
      'pr list': [open({ isDraft: true }), open({ mergeable: 'UNKNOWN' }), open()],
      'pr ready': [ok()],
      'pr merge': [ok()],
      'pr view': [ok('{"state":"MERGED"}')],
    });
    expect(await mergeCar(GH, CAR, deps)).toEqual({ ok: true, number: 7 });
    expect(calls[1]).toEqual(readyArgs(GH, 7));
  });

  it('reads UNKNOWN again, a few times, then gives up', async () => {
    const settled = fake({
      'pr list': [open({ mergeable: 'UNKNOWN' }), open({ mergeable: 'UNKNOWN' }), open()],
      'pr merge': [ok()],
      'pr view': [ok('{"state":"MERGED"}')],
    });
    expect(await mergeCar(GH, CAR, settled.deps)).toMatchObject({ ok: true });
    expect(settled.waits).toEqual([2000, 2000]);

    const stuck = fake({
      'pr list': Array.from({ length: 10 }, () => open({ mergeable: 'UNKNOWN' })),
    });
    expect(await mergeCar(GH, CAR, stuck.deps)).toEqual({
      ok: false,
      reason: "#7's mergeable state stayed unknown",
    });
    expect(stuck.calls.every((c) => c[1] === 'list')).toBe(true); // never merged
  });

  it('refuses a conflict, a moved head, none and two, and stops on a failed merge or one not read merged', async () => {
    const reasonOf = async (answers: Parameters<typeof fake>[0]) => {
      const r = await mergeCar(GH, CAR, fake(answers).deps);
      return r.ok ? 'merged' : r.reason;
    };
    expect(await reasonOf({ 'pr list': [open({ mergeable: 'CONFLICTING' })] })).toBe(
      '#7 conflicts with its base',
    );
    expect(await reasonOf({ 'pr list': [open({ headRefOid: 'b'.repeat(40) })] })).toContain(
      'not aaaaaaa as the train was built',
    );
    expect(await reasonOf({ 'pr list': [ok('[]')] })).toBe('it has no open pull request');
    expect(
      await reasonOf({
        'pr list': [
          ok(
            JSON.stringify([
              { number: 1, headRefOid: HEAD },
              { number: 2, headRefOid: HEAD },
            ]),
          ),
        ],
      }),
    ).toBe('it has 2 open pull requests');
    expect(await reasonOf({ 'pr list': [{ code: 4, stdout: '', stderr: 'auth' }] })).toContain(
      'exited 4',
    );
    expect(
      await reasonOf({ 'pr list': [open()], 'pr merge': [{ code: 1, stdout: '', stderr: 'x' }] }),
    ).toBe('merging #7 failed: it exited 1');
    expect(
      await reasonOf({
        'pr list': [open()],
        'pr merge': [ok()],
        'pr view': [ok('{"state":"OPEN"}')],
      }),
    ).toBe("#7 doesn't read merged after its merge");
    expect(
      await reasonOf({
        'pr list': [open({ isDraft: true }), open({ isDraft: true })],
        'pr ready': [ok()],
      }),
    ).toBe('#7 stayed a draft');
  });

  it('says so when the CLI is not installed', async () => {
    const { deps } = fake({});
    expect(await mergeCar(GH, CAR, { ...deps, find: () => Promise.resolve(undefined) })).toEqual({
      ok: false,
      reason: "`gh` isn't installed",
    });
  });
});

describe('mergeCar (glab)', () => {
  it('reads GitLab’s fields and merges with --sha and no auto-merge', async () => {
    const { deps, calls } = fake({
      'mr list': [
        ok(
          JSON.stringify([
            {
              iid: 3,
              sha: HEAD,
              state: 'opened',
              draft: false,
              detailed_merge_status: 'mergeable',
            },
          ]),
        ),
      ],
      'mr merge': [ok()],
      'mr view': [ok('{"state":"merged"}')],
    });
    expect(await mergeCar(GLAB, CAR, deps)).toEqual({ ok: true, number: 3 });
    expect(calls[1]).toEqual([
      'mr',
      'merge',
      '3',
      '-R',
      'https://gitlab.com/g/r',
      '--sha',
      HEAD,
      '--auto-merge=false',
      '--yes',
    ]);
  });
});
