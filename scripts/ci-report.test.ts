import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe as group, expect, it } from 'vitest';

import { gitExit } from '../src/main/git';
import { buildTrain, TRAIN_SUBJECT as BUILT_SUBJECT } from '../src/main/batch/train';
import { sh, useTempRepo } from '../src/main/test-git';
import {
  describe,
  formatDuration,
  lockRefusal,
  markdownOnly,
  passedHead,
  passedOn,
  MAC_STEPS,
  type MacRun,
  nodeRefusal,
  parseArgs,
  parseLsRemote,
  parseTrain,
  prefixer,
  runMac,
  TRAIN_SUBJECT,
  trainRefusal,
  refusal,
  type Outcome,
  scrubbedEnv,
  shortcutNote,
  STATUS_CONTEXT,
  treeMark,
  USAGE,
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
  it('names where it ran: this Mac alone since T4-88', () => {
    expect(STATUS_CONTEXT).toBe('ci:local (macOS)');
  });

  it('is the status ci.yml skips a push to main on (T4-88)', () => {
    const ci = readFileSync(join(process.cwd(), '.github/workflows/ci.yml'), 'utf8');
    expect(ci).toContain(`select(.context == \\"${STATUS_CONTEXT}\\" and .state == \\"success\\"`);
    expect(ci).not.toContain('ci:local (Linux)');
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
    expect(describe('failure', 'pnpm check', '1m02s, macOS arm64')).toBe(
      'pnpm check failed (1m02s, macOS arm64)',
    );
    expect(describe('error', 'pnpm check', 'x'.repeat(200))).toHaveLength(140);
  });

  it('names the tree it checked before the detail, so a cut never takes it (sprint 4.4, P3)', () => {
    const tree = '0123456789abcdef0123456789abcdef01234567';
    expect(treeMark(tree)).toBe('tree 0123456789ab');
    expect(describe('success', 'pnpm check', '3m02s, macOS arm64', tree)).toBe(
      'pnpm check passed, tree 0123456789ab (3m02s, macOS arm64)',
    );
    const long = describe('failure', 'pnpm check and pnpm e2e', 'x'.repeat(200), tree);
    expect(long).toHaveLength(140);
    expect(long).toContain('tree 0123456789ab');
    // What ci.yml's push check looks for in a `ci:local (macOS)` success.
    expect(describe('success', 'pnpm check', 'x', tree)).toContain(`tree ${tree.slice(0, 12)}`);
  });
});

group('a Markdown-only change (sprint 4.4, P5)', () => {
  it('skips the full run only when every path is Markdown outside a folder of test data', () => {
    expect(markdownOnly(['docs/roadmap.md', 'CLAUDE.md', 'plugin/skills/task/SKILL.md'])).toBe(
      true,
    );
    expect(markdownOnly([])).toBe(false);
    expect(markdownOnly(['docs/roadmap.md', 'src/main/index.ts'])).toBe(false);
    expect(markdownOnly(['docs/guide.md', 'package.json'])).toBe(false);
    expect(markdownOnly(['src/main/plans/fixture/docs/roadmap.md'])).toBe(false);
    expect(markdownOnly(['e2e/fixture.md'])).toBe(false);
    expect(markdownOnly(['tools/e1-harness/README.md'])).toBe(false);
  });

  it('counts a tree as passed when ci:local (macOS) passed on it, Linux or not (T4-88)', () => {
    const tree = 'b'.repeat(40);
    const linux = {
      context: 'ci:local (Linux)',
      state: 'success',
      description: `pnpm check passed, ${treeMark(tree)} (3m)`,
    };
    const mac = {
      context: 'ci:local (macOS)',
      state: 'success',
      description: `pnpm check and pnpm e2e passed, ${treeMark(tree)} (8m)`,
    };
    expect(passedOn([mac], tree)).toBe(true);
    // A gate from before T4-88 posted both; its Linux status is neither needed nor enough.
    expect(passedOn([linux, mac], tree)).toBe(true);
    expect(passedOn([linux], tree)).toBe(false);
    expect(passedOn([{ ...mac, state: 'failure' }], tree)).toBe(false);
    expect(passedOn([mac], 'c'.repeat(40))).toBe(false);
    // A status from before sprint 4.4 names no tree.
    expect(
      passedOn([{ ...mac, description: 'pnpm ci:local passed (8m18s, macOS arm64)' }], tree),
    ).toBe(false);
  });
});

group('nodeRefusal', () => {
  it("lets a node of .nvmrc's major run", () => {
    expect(nodeRefusal('24\n', 'v24.23.0')).toBeUndefined();
    expect(nodeRefusal('v24.1.0', 'v24.23.0')).toBeUndefined();
  });

  it('refuses another major, or an .nvmrc with none', () => {
    expect(nodeRefusal('24\n', 'v25.2.1')).toMatch(/^node is v25\.2\.1, and \.nvmrc wants 24\./);
    expect(nodeRefusal('lts/*', 'v24.23.0')).toMatch(/names no major version/);
  });

  it("names a command that gets .nvmrc's Node for this shell alone (T4-79)", () => {
    const lines = (nodeRefusal('22\n', 'v25.2.1') ?? '').split('\n');
    // A scratch PNPM_HOME, its bin on PATH (pnpm env use refuses without it), and pnpm's own download of that major:
    // the default node and pnpm's global settings stay as they are.
    expect(lines).toContain(
      '  export PNPM_HOME="${TMPDIR:-/tmp}/pnpm-node22" PATH="${TMPDIR:-/tmp}/pnpm-node22/bin:$PATH"',
    );
    expect(lines).toContain('  pnpm env use --global 22');
    expect(lines[0]).toContain('for this shell alone');
    expect(lines.at(-1)).toBe('then pnpm ci:report again, in the same shell.');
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
  it('runs on a Mac with nothing to choose', () => {
    expect(parseArgs([], 'darwin')).toEqual({
      train: false,
      full: false,
      dryRun: false,
      noPost: false,
      help: false,
    });
    expect(parseArgs(['--full'], 'darwin')).toMatchObject({ full: true });
    expect(parseArgs(['--dry-run'], 'darwin')).toMatchObject({ dryRun: true, noPost: true });
    expect(parseArgs(['--no-post'], 'darwin')).toMatchObject({ dryRun: false, noPost: true });
  });

  it('refuses to run anywhere else, its Linux half gone (T4-88), but still prints its help', () => {
    expect(parseArgs([], 'linux')).toBe(
      'ci:report runs only on a Mac: its Linux half went in T4-88',
    );
    expect(parseArgs(['--help'], 'linux')).toMatchObject({ help: true });
  });

  it("refuses the Linux half's options, saying where they went (T4-88)", () => {
    for (const flag of ['--only', '--linux-platform', '--linux-e2e']) {
      expect(parseArgs([flag], 'darwin')).toBe(
        `${flag} went with the Linux half (T4-88): ci:report runs on this Mac alone`,
      );
    }
    expect(parseArgs(['--force'], 'darwin')).toBe('unknown argument --force');
  });

  it('names every option it takes in its help', () => {
    for (const flag of ['--train', '--full', '--dry-run', '--no-post', '--help']) {
      expect(parseArgs([flag], 'darwin')).not.toBeTypeOf('string');
      expect(USAGE).toContain(flag);
    }
    expect(USAGE).not.toMatch(/linux|--only/i);
  });
});

group('the Mac run', () => {
  const passed: Outcome = { state: 'success', detail: '1s, here' };
  const failed: Outcome = { state: 'failure', detail: '1s, here' };
  const checkPassed: Outcome = { state: 'success', detail: 'check only' };

  /** A Mac run whose steps end as given, logging each step and the cleanup. */
  function fake(prepare: () => Promise<Outcome | undefined>, e2e: () => Promise<Outcome>) {
    const log: string[] = [];
    const run: MacRun = {
      prepare: () => {
        log.push('prepare');
        return prepare();
      },
      e2e: () => {
        log.push('e2e');
        return e2e();
      },
      cleanup: () => {
        log.push('cleanup');
      },
    };
    return { log, run };
  }

  it('runs the e2e tests once the install and check passed, then cleans up', async () => {
    const f = fake(
      () => Promise.resolve(undefined),
      () => Promise.resolve(passed),
    );
    expect(await runMac(f.run, false, () => checkPassed)).toBe(passed);
    expect(f.log).toEqual(['prepare', 'e2e', 'cleanup']);
  });

  it('stops at a failed install or check, with no e2e tests', async () => {
    const f = fake(
      () => Promise.resolve(failed),
      () => Promise.resolve(passed),
    );
    expect(await runMac(f.run, false, () => checkPassed)).toBe(failed);
    expect(f.log).toEqual(['prepare', 'cleanup']);
  });

  it('runs the check alone for a Markdown-only change (sprint 4.4, P5)', async () => {
    const f = fake(
      () => Promise.resolve(undefined),
      () => Promise.resolve(failed),
    );
    expect(await runMac(f.run, true, () => checkPassed)).toBe(checkPassed);
    expect(f.log).toEqual(['prepare', 'cleanup']);
  });

  it('reports a step that throws as an error, and still cleans up', async () => {
    const broken = fake(
      () => Promise.reject(new Error('no git')),
      () => Promise.resolve(passed),
    );
    expect(await runMac(broken.run, false, () => checkPassed)).toEqual({
      state: 'error',
      detail: 'the run broke: no git',
    });
    expect(broken.log).toEqual(['prepare', 'cleanup']);
    const e2e = fake(
      () => Promise.resolve(undefined),
      () => Promise.reject(new Error('no electron')),
    );
    expect((await runMac(e2e.run, false, () => checkPassed)).detail).toBe(
      'the run broke: no electron',
    );
    expect(e2e.log.at(-1)).toBe('cleanup');
  });

  it('splits pnpm ci:local into the steps package.json gives it, pnpm check once (sprint 4.4, P6)', () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts['ci:local']).toBe(MAC_STEPS.map((step) => `pnpm ${step}`).join(' && '));
    expect(MAC_STEPS.filter((step) => step === 'check')).toHaveLength(1);
    expect(MAC_STEPS).not.toContain('ci:local');
  });

  it("puts the run's name in front of every line, holding a part line until it ends", () => {
    const out: string[] = [];
    const p = prefixer('[macOS] ', (text) => out.push(text));
    p.push('one\ntw');
    p.push('o\n\nthr');
    expect(out).toEqual(['[macOS] one\n', '[macOS] two\n', '[macOS] \n']);
    p.end();
    p.end();
    expect(out.at(-1)).toBe('[macOS] thr\n');
    expect(out).toHaveLength(4);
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
    expect(parseArgs(['--train', '--dry-run'], 'darwin')).toMatchObject({
      train: true,
      dryRun: true,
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
    const run = spawnSync('node', [script, '--train', '--dry-run'], {
      cwd: paths.repo,
      encoding: 'utf8',
    });
    return { status: run.status, out: `${run.stdout}${run.stderr}` };
  }

  it("posts to every branch's head, naming the train, and refuses once a branch moved on origin", async () => {
    if (process.platform !== 'darwin') return; // ci:report runs only on a Mac (T4-88)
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
        `would post ci:local (macOS) success to ${car.head.slice(0, 7)}: pnpm check and pnpm e2e passed, tree `,
      );
    }
    expect(ok.out).toContain(`, train ${short})`);
    expect(ok.out).toContain(`the train ${short} (task-t1-1-a, task-t1-2-b)`);
    expect(ok.out).toContain('would run: macOS runs its install, pnpm check, then pnpm e2e');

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

  it("counts a train's tree as passed when an earlier train with the same tree passed on a branch's head (T4-45)", async () => {
    const { cars } = setUp();
    const { repo } = paths;
    /** A build at a given time: two builds of the same heads on the same base differ only by it. */
    const build = async (date: string): Promise<{ commit: string; tree: string }> => {
      const base = { name: 'main', sha: sh(repo, 'rev-parse', 'origin/main') };
      const at = { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
      const built = await buildTrain(
        (folder, args, env) => gitExit(folder, args, { ...env, ...at }),
        repo,
        base,
        cars,
      );
      if (built.kind !== 'built') throw new Error(built.kind);
      return { commit: built.commit, tree: sh(repo, 'rev-parse', `${built.commit}^{tree}`) };
    };
    const first = await build('2026-12-15T10:00:00Z');
    // The first train's gate posts its status to each branch's head, naming the train's tree.
    const posted = [
      {
        context: STATUS_CONTEXT,
        state: 'success',
        description: describe(
          'success',
          'pnpm check and pnpm e2e',
          `4m02s, macOS arm64, train ${first.commit.slice(0, 7)}`,
          first.tree,
        ),
      },
    ];
    // Rebuilt later from the same heads on the same base: a new commit with the same tree, as in the batch of
    // 2026-12-15 (5636b57 and a636500).
    const second = await build('2026-12-15T10:05:00Z');
    expect(second.commit).not.toBe(first.commit);
    expect(second.tree).toBe(first.tree);

    const [a, b] = cars.map((c) => c.head);
    if (a === undefined || b === undefined) throw new Error('two cars');
    // One head moved since and carries no status yet; the other still has the first gate's.
    const heads = [
      { head: a, statuses: [] },
      { head: b, statuses: posted },
    ];
    expect(passedHead(heads, second.tree)).toBe(b);
    expect(shortcutNote({ kind: 'passed', since: b })).toBe(`tree passed on ${b.slice(0, 7)}`);

    // A train whose tree differs isn't counted, nor one whose gate failed.
    expect(passedHead(heads, 'c'.repeat(40))).toBeUndefined();
    const failed = posted.map((s) => ({ ...s, state: 'failure' }));
    expect(passedHead([{ head: b, statuses: failed }], second.tree)).toBeUndefined();
  });

  it('runs pnpm check alone when a branch changed only Markdown (sprint 4.4, P5)', () => {
    if (process.platform !== 'darwin') return; // ci:report runs only on a Mac (T4-88)
    setUp();
    const { repo } = paths;
    const run = (...args: string[]): { status: number | null; out: string } => {
      const r = spawnSync('node', [script, '--dry-run', ...args], { cwd: repo, encoding: 'utf8' });
      return { status: r.status, out: `${r.stdout}${r.stderr}` };
    };
    sh(repo, 'switch', '-q', '-c', 'plan-docs', 'main');
    writeFileSync(join(repo, 'notes.md'), 'notes\n');
    sh(repo, 'add', '.');
    sh(repo, 'commit', '-q', '-m', 'notes');
    sh(repo, 'push', '-q', '-u', 'origin', 'plan-docs');
    const head = sh(repo, 'rev-parse', 'HEAD').slice(0, 7);
    const base = sh(repo, 'rev-parse', 'origin/main').slice(0, 7);

    const docs = run();
    expect(docs.status).toBe(0);
    expect(docs.out).toContain(`would run: only Markdown changed since ${base}`);
    expect(docs.out).toMatch(
      new RegExp(
        `would post ci:local \\(macOS\\) success to ${head}: pnpm check passed, tree [0-9a-f]{12} \\(Markdown only since ${base}; `,
      ),
    );
    expect(docs.out).not.toContain('Linux');
    expect(run('--full').out).toContain(
      'would run: macOS runs its install, pnpm check, then pnpm e2e',
    );

    // Any other file makes it a full run.
    writeFileSync(join(repo, 'code.ts'), 'export {};\n');
    sh(repo, 'add', '.');
    sh(repo, 'commit', '-q', '-m', 'code');
    sh(repo, 'push', '-q', 'origin', 'plan-docs');
    expect(run().out).toContain('would run: macOS runs its install, pnpm check, then pnpm e2e');
  });
});
