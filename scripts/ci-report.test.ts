import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe as group, expect, it } from 'vitest';

import { gitExit } from '../src/main/git';
import { buildTrain, TRAIN_SUBJECT as BUILT_SUBJECT } from '../src/main/batch/train';
import { sh, useTempRepo } from '../src/main/test-git';
import {
  describe,
  formatDuration,
  LINUX_CACHE_DIR,
  LINUX_SCRIPT,
  LINUX_STORE_DIR,
  lockRefusal,
  nodeRefusal,
  parseArgs,
  parseLsRemote,
  parseTrain,
  TRAIN_SUBJECT,
  trainRefusal,
  refusal,
  scrubbedEnv,
  statusContext,
  type TreeState,
} from './ci-report';

const head = 'a'.repeat(40);
const clean: TreeState = { porcelain: '', branch: 'task-t4-8-x', head, remoteTip: head };

group('refusal', () => {
  it('lets a clean tree run when origin has HEAD', () => {
    expect(refusal(clean)).toBeUndefined();
  });

  it('refuses a change or an untracked file', () => {
    expect(refusal({ ...clean, porcelain: ' M src/a.ts\n' })).toMatch(
      /isn't clean[\s\S]*src\/a\.ts/,
    );
    expect(refusal({ ...clean, porcelain: '?? notes.txt\n' })).toMatch(/notes\.txt/);
  });

  it('refuses a detached HEAD', () => {
    expect(refusal({ ...clean, branch: '', remoteTip: undefined })).toMatch(/detached/);
  });

  it("refuses a branch origin hasn't got, or a HEAD it hasn't got", () => {
    expect(refusal({ ...clean, remoteTip: undefined })).toMatch(/isn't on origin/);
    expect(refusal({ ...clean, remoteTip: 'b'.repeat(40) })).toMatch(
      /bbbbbbb, not HEAD \(aaaaaaa\)/,
    );
  });
});

group('parseLsRemote', () => {
  it("finds the branch's own ref only", () => {
    const out = `${'c'.repeat(40)}\trefs/heads/task-t4-8-x-old\n${head}\trefs/heads/task-t4-8-x\n`;
    expect(parseLsRemote(out, 'task-t4-8-x')).toBe(head);
    expect(parseLsRemote('', 'task-t4-8-x')).toBeUndefined();
  });
});

group('the status', () => {
  it('names where it ran', () => {
    expect(statusContext('darwin')).toBe('ci:local (macOS)');
    expect(statusContext('linux')).toBe('ci:local (Linux)');
  });

  it('says how long the run took', () => {
    expect(formatDuration(42_400)).toBe('42s');
    expect(formatDuration(252_000)).toBe('4m12s');
    expect(formatDuration(305_000)).toBe('5m05s');
  });

  it("keeps a description within GitHub's 140 characters", () => {
    expect(describe('success', 'pnpm ci:local', '4m12s, macOS arm64')).toBe(
      'pnpm ci:local passed (4m12s, macOS arm64)',
    );
    expect(describe('failure', 'pnpm check', '1m02s, Linux amd64 (Docker)')).toBe(
      'pnpm check failed (1m02s, Linux amd64 (Docker))',
    );
    expect(describe('error', 'pnpm check', 'x'.repeat(200))).toHaveLength(140);
  });
});

group('nodeRefusal', () => {
  it("lets a node of .nvmrc's major run", () => {
    expect(nodeRefusal('24\n', 'v24.23.0')).toBeUndefined();
    expect(nodeRefusal('v24.1.0', 'v24.23.0')).toBeUndefined();
  });

  it('refuses another major, or an .nvmrc with none', () => {
    expect(nodeRefusal('24\n', 'v22.11.0')).toBe('node is v22.11.0, and .nvmrc wants 24');
    expect(nodeRefusal('lts/*', 'v24.23.0')).toMatch(/names no major version/);
  });
});

group('scrubbedEnv', () => {
  it("keeps what finds the tools, and drops a Claude session's and Canopy's variables", () => {
    const env = scrubbedEnv({
      PATH: '/usr/bin',
      HOME: '/home/someone',
      LANG: 'en_US.UTF-8',
      TMPDIR: '/tmp/x/',
      CANOPY_HOOK_SOCKET: '/tmp/hook.sock',
      CANOPY_SESSION: 's1',
      CLAUDE_PID: '123',
      CLAUDE_EFFORT: 'high',
      CLAUDECODE: '1',
      CLAUDE_CODE_ENTRYPOINT: 'cli',
      ELECTRON_RENDERER_URL: 'http://localhost:5173',
      GH_TOKEN: 'secret',
      npm_config_user_agent: 'pnpm',
      CI: 'true',
    });
    expect(env).toEqual({
      PATH: '/usr/bin',
      HOME: '/home/someone',
      LANG: 'en_US.UTF-8',
      TMPDIR: '/tmp/x/',
    });
  });
});

group('lockRefusal', () => {
  const owner = { pid: 4242, branch: 'sprint-2.14-x', sha: head, started: '2026-12-09T18:00:00Z' };

  it('runs when nobody holds the lock, or its holder died', () => {
    expect(lockRefusal(undefined, false)).toBeUndefined();
    expect(lockRefusal(owner, false)).toBeUndefined();
  });

  it('refuses while a live run holds it, naming that run', () => {
    expect(lockRefusal(owner, true)).toBe(
      'another ci:report is running: sprint-2.14-x at aaaaaaa, pid 4242, since 2026-12-09T18:00:00Z',
    );
  });
});

group('parseArgs', () => {
  it('runs macOS and Linux by default on a Mac, Linux only elsewhere', () => {
    expect(parseArgs([], 'darwin')).toEqual({
      train: false,
      dryRun: false,
      noPost: false,
      macos: true,
      linux: true,
      linuxE2e: false,
      linuxPlatform: 'amd64',
    });
    expect(parseArgs([], 'linux')).toMatchObject({ macos: false, linux: true });
  });

  it('takes --only, --linux-platform, --linux-e2e and the no-post flags', () => {
    expect(parseArgs(['--only', 'macos'], 'darwin')).toMatchObject({ macos: true, linux: false });
    expect(parseArgs(['--only', 'linux', '--linux-e2e'], 'darwin')).toMatchObject({
      macos: false,
      linux: true,
      linuxE2e: true,
    });
    expect(parseArgs(['--linux-platform', 'arm64'], 'darwin')).toMatchObject({
      linuxPlatform: 'arm64',
    });
    expect(parseArgs(['--dry-run'], 'darwin')).toMatchObject({ dryRun: true, noPost: true });
    expect(parseArgs(['--no-post'], 'darwin')).toMatchObject({ dryRun: false, noPost: true });
  });

  it('refuses what it would get wrong', () => {
    expect(parseArgs(['--only', 'windows'], 'darwin')).toBe('--only takes macos or linux');
    expect(parseArgs(['--only'], 'darwin')).toBe('--only needs a value');
    expect(parseArgs(['--only', 'macos'], 'linux')).toBe('macOS runs only on a Mac');
    expect(parseArgs(['--only', 'macos', '--linux-e2e'], 'darwin')).toBe(
      '--linux-e2e needs the Linux run',
    );
    expect(parseArgs(['--linux-platform', 'riscv64'], 'darwin')).toMatch(/amd64 or arm64/);
    expect(parseArgs(['--force'], 'darwin')).toBe('unknown argument --force');
  });
});

group('LINUX_SCRIPT', () => {
  it('stops at the first failing step, and installs from the lockfile only', () => {
    const lines = LINUX_SCRIPT.split('\n');
    expect(lines[0]).toBe('set -e');
    expect(lines).toContain(
      `pnpm install --frozen-lockfile --prefer-offline --store-dir ${LINUX_STORE_DIR}`,
    );
    expect(lines.indexOf('pnpm check')).toBeGreaterThan(lines.indexOf('cd work'));
  });

  it("keeps pnpm's store in the cache volume, so a second run downloads nothing (T4-10)", () => {
    expect(LINUX_STORE_DIR.startsWith(`${LINUX_CACHE_DIR}/`)).toBe(true);
  });
});

group('the train (sprint 5.18, P3)', () => {
  const a = 'a'.repeat(40);
  const b = 'b'.repeat(40);
  const base = '0'.repeat(40);
  /** `git log --first-parent --format=%H%x00%P%x00%s` of a train of two, newest first. */
  const log = [
    `${'2'.repeat(40)}\u0000${'1'.repeat(40)} ${b}\u0000${TRAIN_SUBJECT}task-t1-2-b`,
    `${'1'.repeat(40)}\u0000${base} ${a}\u0000${TRAIN_SUBJECT}task-t1-1-a`,
    `${base}\u0000${'9'.repeat(40)} ${'8'.repeat(40)}\u0000Merge pull request #1 from x/y`,
    `${'9'.repeat(40)}\u0000\u0000first`,
  ].join('\n');

  it('reads the subject Canopy writes', () => {
    expect(TRAIN_SUBJECT).toBe(BUILT_SUBJECT);
  });

  it("reads a train's branches in order, up to the default branch's own commit", () => {
    expect(parseTrain(log)).toEqual([
      { branch: 'task-t1-1-a', head: a },
      { branch: 'task-t1-2-b', head: b },
    ]);
    expect(parseTrain('')).toEqual([]);
  });

  it('refuses a train whose branch moved on origin since the build, naming it', () => {
    const cars = parseTrain(log);
    expect(
      trainRefusal(
        cars,
        new Map([
          ['task-t1-1-a', a],
          ['task-t1-2-b', b],
        ]),
      ),
    ).toBeUndefined();
    expect(
      trainRefusal(
        cars,
        new Map([
          ['task-t1-1-a', a],
          ['task-t1-2-b', 'c'.repeat(40)],
        ]),
      ),
    ).toBe(
      'origin/task-t1-2-b is at ccccccc, not bbbbbbb, the head the train was built from; Canopy rebuilds it once that branch is ready again',
    );
    expect(trainRefusal(cars, new Map([['task-t1-1-a', a]]))).toContain(
      "task-t1-2-b isn't on origin",
    );
    expect(trainRefusal([], new Map())).toContain('no branch');
  });

  it('takes --train with the other flags', () => {
    expect(parseArgs(['--train', '--only', 'linux'], 'darwin')).toMatchObject({
      train: true,
      macos: false,
      linux: true,
    });
  });
});

group('ci:report --train, run on a real train (sprint 5.18, P3)', { timeout: 60_000 }, () => {
  const paths = useTempRepo();
  const script = join(process.cwd(), 'scripts/ci-report.ts');

  /** A repo with a bare origin, `.nvmrc` of this node's major, and two task branches pushed. */
  function setUp(): { cars: { branch: string; head: string }[] } {
    const { dir, repo } = paths;
    writeFileSync(join(repo, '.nvmrc'), `${process.versions.node.split('.')[0] ?? ''}\n`);
    sh(repo, 'add', '.nvmrc');
    sh(repo, 'commit', '-q', '-m', 'nvmrc');
    sh(dir, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
    sh(repo, 'remote', 'add', 'origin', join(dir, 'origin.git'));
    sh(repo, 'push', '-q', '-u', 'origin', 'main');
    sh(repo, 'remote', 'set-head', 'origin', 'main');
    const cars = ['task-t1-1-a', 'task-t1-2-b'].map((branch) => {
      sh(repo, 'switch', '-q', '-c', branch, 'main');
      writeFileSync(join(repo, `${branch}.txt`), branch);
      sh(repo, 'add', '.');
      sh(repo, 'commit', '-q', '-m', branch);
      sh(repo, 'push', '-q', 'origin', branch);
      return { branch, head: sh(repo, 'rev-parse', 'HEAD') };
    });
    sh(repo, 'switch', '-q', 'main');
    return { cars };
  }

  function dryRun(): { status: number | null; out: string } {
    const run = spawnSync(
      'node',
      [script, '--train', '--dry-run', '--only', process.platform === 'darwin' ? 'macos' : 'linux'],
      {
        cwd: paths.repo,
        encoding: 'utf8',
      },
    );
    return { status: run.status, out: `${run.stdout}${run.stderr}` };
  }

  it("posts to every branch's head, naming the train, and refuses once a branch moved on origin", async () => {
    if (process.platform !== 'darwin') return; // the Linux half's dry run needs Docker
    const { cars } = setUp();
    expect(dryRun().out).toContain('the repo has no train');
    const base = { name: 'main', sha: sh(paths.repo, 'rev-parse', 'origin/main') };
    const built = await buildTrain(gitExit, paths.repo, base, cars);
    if (built.kind !== 'built') throw new Error(built.kind);
    const short = built.commit.slice(0, 7);

    const ok = dryRun();
    expect(ok.status).toBe(0);
    for (const car of cars) {
      expect(ok.out).toContain(
        `would post ci:local (macOS) success to ${car.head.slice(0, 7)}: pnpm ci:local passed (<duration>, macOS`,
      );
    }
    expect(ok.out).toContain(`, train ${short})`);
    expect(ok.out).toContain(`the train ${short} (task-t1-1-a, task-t1-2-b)`);

    // T1-2 pushed again after the build: refused, naming it.
    sh(paths.repo, 'switch', '-q', 'task-t1-2-b');
    writeFileSync(join(paths.repo, 'late.txt'), 'late');
    sh(paths.repo, 'add', '.');
    sh(paths.repo, 'commit', '-q', '-m', 'late');
    sh(paths.repo, 'push', '-q', 'origin', 'task-t1-2-b');
    sh(paths.repo, 'switch', '-q', 'main');
    const refused = dryRun();
    expect(refused.status).toBe(1);
    expect(refused.out).toContain('not running: origin/task-t1-2-b is at');
  });
});
