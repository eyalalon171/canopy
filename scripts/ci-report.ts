/**
 * `pnpm ci:report` (T4-8): the gate for the maintainer's sprint and task PRs, in place of GitHub's runners. It runs the
 * checks on the pushed head of this branch, on this Mac and in a Linux container, and posts each result to that commit
 * as a status check (`CLAUDE.md` → *Toolchain*):
 * - `ci:local (macOS)`: `pnpm ci:local` (`pnpm check && pnpm e2e`), as CI's macOS job runs it;
 * - `ci:local (Linux)`: `pnpm check` in a new Ubuntu 24.04 container (`scripts/ci-linux/Dockerfile`, Docker), as CI's
 *   Ubuntu job runs it; `--linux-e2e` adds `pnpm e2e` under xvfb, for a flake hunt.
 *
 * A run comes as close to a fresh CI machine as a Mac allows (a runner is a fresh VM; macOS has no containers):
 * - it refuses a tree with any change or untracked file, and a `HEAD` that `origin`'s copy of the branch isn't;
 * - it refuses a `node` whose major isn't the commit's `.nvmrc` (the container's Node is that major by construction);
 * - one run at a time on the machine: a second one refuses, naming the run that holds the lock;
 * - macOS runs in a throwaway clone of the exact commit (`git clone --shared`, then a detached checkout), with its own
 *   `pnpm install --frozen-lockfile`, deleted after with the temporary folder it was made in, and nothing outside it.
 *   A clone, not a worktree (T4-9): git lists every worktree of the repo, and Canopy, set to add the worktrees it
 *   finds, put each run in its sidebar. A shared clone borrows the repo's objects and is registered nowhere;
 *   Linux clones the commit inside the container, from this repo's own `.git` mounted read-only;
 * - `pnpm install` and the checks get a scrubbed environment: only what a shell on a fresh machine has. The sessions
 *   Claude runs in carry Canopy's and Claude Code's own variables (`CANOPY_HOOK_SOCKET`, `CLAUDE_PID`, …); the
 *   container gets none of this environment at all.
 * The result is each run's exit code, never its output. Nothing leaves the machine but the statuses, `git ls-remote`'s
 * read of `origin`, and whatever the image's build and `pnpm install` must fetch that their caches haven't got.
 *
 * `--train` (sprint 5.18, P3; ADR 0024) runs the same on the repo's train instead: the commit in
 * `refs/canopy/train/<default>`, which Canopy built from the batch's branches merged into `origin/<default>`. It reads
 * the train's branches from the commit itself, each merge's subject naming a branch and its second parent the head it
 * was built from, refuses when `origin`'s copy of a branch isn't that head any more, and posts each status to every
 * branch's head, its description naming the train. The tree it's run from needn't be clean: the run is on the train.
 *
 * `--only macos|linux` runs one of the two. `--linux-platform amd64|arm64` picks the container's CPU (default amd64,
 * GitHub's, emulated on Apple silicon). `--dry-run` checks the same things and prints what it would post, without a
 * run or a post; `--no-post` does everything but the post.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type StatusState = 'pending' | 'success' | 'failure' | 'error';

export interface TreeState {
  /** `git status --porcelain`: empty when the tree is clean. */
  readonly porcelain: string;
  /** The current branch; empty when `HEAD` is detached. */
  readonly branch: string;
  readonly head: string;
  /** The branch's commit on `origin`, or undefined when it isn't there. */
  readonly remoteTip: string | undefined;
}

/** Why the run can't be reported, or undefined when it can. */
export function refusal(state: TreeState): string | undefined {
  if (state.porcelain.trim() !== '') {
    return `the tree isn't clean; commit or remove these first:\n${state.porcelain.trimEnd()}`;
  }
  if (state.branch === '') return 'HEAD is detached; check out the PR branch';
  if (state.remoteTip === undefined) {
    return `${state.branch} isn't on origin; push it first (git push -u origin ${state.branch})`;
  }
  if (state.remoteTip !== state.head) {
    return `origin/${state.branch} is at ${state.remoteTip.slice(0, 7)}, not HEAD (${state.head.slice(0, 7)}); push or pull first`;
  }
  return undefined;
}

/** Why this `node` (its `node -v`) won't do for the commit's `.nvmrc`, or undefined when the majors match. */
export function nodeRefusal(nvmrc: string, version: string): string | undefined {
  const wanted = /^v?(\d+)/.exec(nvmrc.trim())?.[1];
  const have = /^v?(\d+)/.exec(version.trim())?.[1];
  if (wanted === undefined) return `.nvmrc names no major version ("${nvmrc.trim()}")`;
  if (have !== wanted) return `node is ${version.trim()}, and .nvmrc wants ${wanted}`;
  return undefined;
}

/**
 * The only variables a run gets from this environment. The path, home, user, temp folder and locale find the tools
 * (`node`, `pnpm`, `git`, `nc`) and their caches; the X and Wayland ones let a Linux run reach its screen. Everything
 * else, a Claude session's and Canopy's variables among them, stays out.
 */
const KEPT = [
  'PATH',
  'HOME',
  'USER',
  'LOGNAME',
  'SHELL',
  'TMPDIR',
  'LANG',
  'LC_ALL',
  'LC_CTYPE',
  'TERM',
  'PNPM_HOME',
  'COREPACK_HOME',
  'DISPLAY',
  'XAUTHORITY',
  'WAYLAND_DISPLAY',
  'XDG_RUNTIME_DIR',
];

export function scrubbedEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of KEPT) {
    const value = env[key];
    if (value !== undefined) out[key] = value;
  }
  return out;
}

export interface LockOwner {
  readonly pid: number;
  readonly branch: string;
  readonly sha: string;
  readonly started: string;
}

/** Why a lock held by `owner` stops this run: a live holder does; a dead one's lock is stale and taken over. */
export function lockRefusal(owner: LockOwner | undefined, alive: boolean): string | undefined {
  if (owner === undefined || !alive) return undefined;
  return `another ci:report is running: ${owner.branch} at ${owner.sha.slice(0, 7)}, pid ${String(owner.pid)}, since ${owner.started}`;
}

/** The status check's name: honest about where it ran. */
export function statusContext(platform: NodeJS.Platform): string {
  const os = platform === 'darwin' ? 'macOS' : platform === 'linux' ? 'Linux' : platform;
  return `ci:local (${os})`;
}

export function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  return minutes === 0
    ? `${String(seconds)}s`
    : `${String(minutes)}m${String(seconds % 60).padStart(2, '0')}s`;
}

/** GitHub keeps 140 characters of a status's description. `what` is the command that ran, e.g. `pnpm ci:local`. */
export function describe(state: StatusState, what: string, detail: string): string {
  const text =
    state === 'pending'
      ? `${what} running (${detail})`
      : state === 'success'
        ? `${what} passed (${detail})`
        : state === 'failure'
          ? `${what} failed (${detail})`
          : `not reported: ${detail}`;
  return text.length <= 140 ? text : `${text.slice(0, 139)}…`;
}

export interface Options {
  /** Run on the repo's train and post to each of its branches' heads (sprint 5.18, P3). */
  readonly train: boolean;
  readonly dryRun: boolean;
  readonly noPost: boolean;
  readonly macos: boolean;
  readonly linux: boolean;
  readonly linuxE2e: boolean;
  readonly linuxPlatform: 'amd64' | 'arm64';
}

/** The command line, or why it won't do. macOS runs only on a Mac. */
export function parseArgs(argv: readonly string[], platform: NodeJS.Platform): Options | string {
  let only: string | undefined;
  let linuxPlatform: string = 'amd64';
  const flags = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? '';
    if (arg === '--only' || arg === '--linux-platform') {
      const value = argv[++i];
      if (value === undefined) return `${arg} needs a value`;
      if (arg === '--only') only = value;
      else linuxPlatform = value;
    } else if (['--dry-run', '--no-post', '--linux-e2e', '--train'].includes(arg)) {
      flags.add(arg);
    } else {
      return `unknown argument ${arg}`;
    }
  }
  if (only !== undefined && only !== 'macos' && only !== 'linux')
    return '--only takes macos or linux';
  if (linuxPlatform !== 'amd64' && linuxPlatform !== 'arm64') {
    return '--linux-platform takes amd64 or arm64';
  }
  if (only === 'macos' && platform !== 'darwin') return 'macOS runs only on a Mac';
  const linux = only !== 'macos';
  if (flags.has('--linux-e2e') && !linux) return '--linux-e2e needs the Linux run';
  return {
    train: flags.has('--train'),
    dryRun: flags.has('--dry-run'),
    noPost: flags.has('--dry-run') || flags.has('--no-post'),
    macos: only !== 'linux' && platform === 'darwin',
    linux,
    linuxE2e: flags.has('--linux-e2e'),
    linuxPlatform,
  };
}

/** Where the container's cache volume is mounted (`canopy-ci-cache-<platform>`), kept between runs. */
export const LINUX_CACHE_DIR = '/home/ci/.cache';
/** Where the container keeps pnpm's store: in the cache volume, so it outlives the run. */
export const LINUX_STORE_DIR = `${LINUX_CACHE_DIR}/pnpm-store`;

/**
 * What the container runs: a clone of the commit, a frozen install, the check, and the e2e tests when asked. The store
 * is named on the install itself (T4-10): pnpm 11 ignores `npm_config_store_dir`, and put its store in the container,
 * so every run downloaded every package again.
 */
export const LINUX_SCRIPT = [
  'set -e',
  "git -c safe.directory='*' clone --quiet /repo.git work",
  'cd work',
  'git -c advice.detachedHead=false checkout --quiet --detach "$SHA"',
  `pnpm install --frozen-lockfile --prefer-offline --store-dir ${LINUX_STORE_DIR}`,
  'pnpm check',
  'if [ "$LINUX_E2E" = 1 ]; then CANOPY_E2E_SHOW=1 xvfb-run -a pnpm e2e; fi',
].join('\n');

/** The subject of each of a train's merges, as `src/main/batch/train.ts` writes it (`TRAIN_SUBJECT`). */
export const TRAIN_SUBJECT = 'Canopy train: merge ';

/** Where Canopy keeps a repo's train (`src/main/batch/train.ts`). */
export function trainRef(base: string): string {
  return `refs/canopy/train/${base}`;
}

/** A branch of a train, at the head the train was built from. */
export interface TrainCar {
  readonly branch: string;
  readonly head: string;
}

/**
 * A train's branches, in order, from `git log --first-parent --format=%H%x00%P%x00%s` of its commit: the merges whose
 * subject is a train's, from the oldest, up to the first commit that isn't one (the default branch's).
 */
export function parseTrain(log: string): TrainCar[] {
  const cars: TrainCar[] = [];
  for (const line of log.split('\n')) {
    if (line.trim() === '') continue;
    const [, parents = '', subject = ''] = line.split('\u0000');
    if (!subject.startsWith(TRAIN_SUBJECT)) break;
    const head = parents.split(' ')[1];
    const branch = subject.slice(TRAIN_SUBJECT.length).trim();
    if (head === undefined || branch === '') break;
    cars.push({ branch, head });
  }
  return cars.reverse();
}

/** Why the train can't be gated, or undefined when it can: each branch's head on `origin` must be the one it was built from. */
export function trainRefusal(
  cars: readonly TrainCar[],
  onOrigin: ReadonlyMap<string, string | undefined>,
): string | undefined {
  if (cars.length === 0)
    return "the train has no branch; Canopy builds it once the batch's branches are ready";
  for (const car of cars) {
    const tip = onOrigin.get(car.branch);
    if (tip === undefined)
      return `${car.branch} isn't on origin; the train was built from ${car.head.slice(0, 7)}`;
    if (tip !== car.head) {
      return `origin/${car.branch} is at ${tip.slice(0, 7)}, not ${car.head.slice(0, 7)}, the head the train was built from; Canopy rebuilds it once that branch is ready again`;
    }
  }
  return undefined;
}

/** `git ls-remote` prints `<sha>\t<ref>` for the branch, or nothing when origin hasn't got it. */
export function parseLsRemote(output: string, branch: string): string | undefined {
  for (const line of output.split('\n')) {
    const [sha, ref] = line.split('\t');
    if (ref === `refs/heads/${branch}` && sha !== undefined && sha !== '') return sha;
  }
  return undefined;
}

function git(...args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8' });
}

function readTree(): TreeState {
  const branch = git('branch', '--show-current').trim();
  return {
    porcelain: git('status', '--porcelain'),
    branch,
    head: git('rev-parse', 'HEAD').trim(),
    remoteTip:
      branch === ''
        ? undefined
        : parseLsRemote(git('ls-remote', '--heads', 'origin', `refs/heads/${branch}`), branch),
  };
}

/** The repo's train: its commit and branches, each branch's head on `origin` checked; or why it can't be gated. */
function readTrain(): { commit: string; cars: TrainCar[] } | string {
  const head = spawnSync('git', ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'], {
    encoding: 'utf8',
  }).stdout.trim();
  const base = head.startsWith('refs/remotes/origin/')
    ? head.slice('refs/remotes/origin/'.length)
    : 'main';
  const ref = trainRef(base);
  const found = spawnSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], {
    encoding: 'utf8',
  });
  const commit = found.stdout.trim();
  if (found.status !== 0 || commit === '') {
    return `the repo has no train (${ref}); Canopy builds it once the batch's branches are ready`;
  }
  const cars = parseTrain(
    git('log', '--first-parent', '--max-count=64', '--format=%H%x00%P%x00%s', commit),
  );
  const onOrigin = new Map<string, string | undefined>();
  for (const car of cars) {
    onOrigin.set(
      car.branch,
      parseLsRemote(git('ls-remote', '--heads', 'origin', `refs/heads/${car.branch}`), car.branch),
    );
  }
  const why = trainRefusal(cars, onOrigin);
  return why ?? { commit, cars };
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: it exists, but belongs to another user.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** One run at a time on the machine: a folder made atomically, its holder written inside. */
const LOCK = join(tmpdir(), 'canopy-ci-report.lock');

function readOwner(): LockOwner | undefined {
  try {
    return JSON.parse(readFileSync(join(LOCK, 'owner.json'), 'utf8')) as LockOwner;
  } catch {
    return undefined;
  }
}

function lockHeld(): string | undefined {
  const holder = readOwner();
  return lockRefusal(holder, holder !== undefined && isAlive(holder.pid));
}

/** Takes the lock, or says why not. A dead holder's lock is taken over. */
function takeLock(owner: LockOwner): string | undefined {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      mkdirSync(LOCK);
      writeFileSync(join(LOCK, 'owner.json'), JSON.stringify(owner));
      return undefined;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const why = lockHeld();
      if (why !== undefined) return why;
      // No holder written: one that died, or one between its mkdir and its write. The next try tells them apart.
      if (readOwner() === undefined && attempt === 0) {
        spawnSync('sleep', ['1']);
        continue;
      }
      rmSync(LOCK, { recursive: true, force: true });
    }
  }
  return `couldn't take ${LOCK}; if no ci:report is running, remove it`;
}

function releaseLock(): void {
  if (readOwner()?.pid === process.pid) rmSync(LOCK, { recursive: true, force: true });
}

interface Outcome {
  readonly state: StatusState;
  readonly detail: string;
}

interface Target {
  readonly context: string;
  readonly what: string;
  /** Where it runs, for the description; filled in once known. */
  where: string;
  readonly run: () => Outcome;
}

function main(): number {
  const options = parseArgs(process.argv.slice(2), process.platform);
  if (typeof options === 'string') {
    console.error(`ci:report: ${options}`);
    return 1;
  }
  const before = readTree();
  // Sprint 5.18, P3: the train's commit and its branches' heads, or the branch's own pushed head.
  const train = options.train ? readTrain() : undefined;
  if (typeof train === 'string') {
    console.error(`ci:report: not running: ${train}`);
    return 1;
  }
  const why = train === undefined ? refusal(before) : undefined;
  if (why !== undefined) {
    console.error(`ci:report: not running: ${why}`);
    return 1;
  }
  const sha = train?.commit ?? before.head;
  /** The commits each status is posted to: the branch's head, or each train branch's. */
  const postTo = train === undefined ? [sha] : train.cars.map((c) => c.head);
  const named = train === undefined ? '' : `, train ${sha.slice(0, 7)}`;
  const nvmrc = git('show', `${sha}:.nvmrc`);
  const env = scrubbedEnv(process.env);
  const targets: Target[] = [];
  if (options.macos) {
    const nodeVersion = execFileSync('node', ['-v'], { encoding: 'utf8', env }).trim();
    const wrongNode = nodeRefusal(nvmrc, nodeVersion);
    if (wrongNode !== undefined) {
      console.error(`ci:report: not running: ${wrongNode}`);
      return 1;
    }
    const where = `macOS ${process.arch}, Node ${nodeVersion}`;
    targets.push({
      context: statusContext('darwin'),
      what: 'pnpm ci:local',
      where,
      run: () => runOnMac(sha, env, where),
    });
  }
  if (options.linux) {
    if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) {
      console.error(
        "ci:report: not running: Docker isn't running, and the Linux run needs it (or pass --only macos)",
      );
      return 1;
    }
    const target: Target = {
      context: statusContext('linux'),
      what: options.linuxE2e ? 'pnpm check and pnpm e2e' : 'pnpm check',
      where: `Linux ${options.linuxPlatform} (Docker)`,
      run: () => runInContainer(sha, nvmrc, options, target),
    };
    targets.push(target);
  }

  const post = (target: Target, state: StatusState, detail: string): void => {
    const description = describe(state, target.what, `${detail}${named}`);
    for (const to of postTo) {
      console.log(
        `ci:report: ${options.noPost ? 'would post' : 'posting'} ${target.context} ${state} to ${to.slice(0, 7)}: ${description}`,
      );
      if (options.noPost) continue;
      execFileSync(
        'gh',
        [
          'api',
          '--method',
          'POST',
          `repos/{owner}/{repo}/statuses/${to}`,
          '-f',
          `state=${state}`,
          '-f',
          `context=${target.context}`,
          '-f',
          `description=${description}`,
        ],
        { stdio: ['ignore', 'ignore', 'inherit'] },
      );
    }
  };

  console.log(
    train === undefined
      ? `ci:report: ${before.branch} at ${sha.slice(0, 7)}, reported as ${targets.map((t) => `"${t.context}"`).join(' and ')}`
      : `ci:report: the train ${sha.slice(0, 7)} (${train.cars.map((c) => c.branch).join(', ')}), reported as ${targets.map((t) => `"${t.context}"`).join(' and ')} on each branch's head`,
  );
  if (options.dryRun) {
    const held = lockHeld();
    if (held !== undefined) console.log(`ci:report: would not run now: ${held}`);
    console.log(
      `ci:report: macOS would run in a throwaway clone, with only: ${Object.keys(env).join(' ')}`,
    );
    for (const target of targets) post(target, 'success', `<duration>, ${target.where}`);
    return 0;
  }

  const locked = takeLock({
    pid: process.pid,
    branch: train === undefined ? before.branch : `train ${sha.slice(0, 7)}`,
    sha,
    started: new Date().toISOString(),
  });
  if (locked !== undefined) {
    console.error(`ci:report: not running: ${locked}`);
    return 1;
  }
  // Ctrl-C reaches the run, which stops; this script stays to clean up and post the result.
  const ignore = (): void => undefined;
  process.on('SIGINT', ignore).on('SIGTERM', ignore);
  try {
    for (const target of targets) post(target, 'pending', target.where);
    // One after the other: the e2e tests are timing-sensitive, and two runs at once would slow both.
    let passed = true;
    for (const target of targets) {
      const outcome = target.run();
      post(target, outcome.state, outcome.detail);
      passed &&= outcome.state === 'success';
    }
    return passed ? 0 : 1;
  } finally {
    releaseLock();
  }
}

function outcomeOf(
  status: number | null,
  signal: string | null,
  took: string,
  where: string,
): Outcome {
  if (status === null)
    return { state: 'error', detail: `the run was stopped (${signal ?? 'no exit code'})` };
  return { state: status === 0 ? 'success' : 'failure', detail: `${took}, ${where}` };
}

function runOnMac(sha: string, env: Record<string, string>, where: string): Outcome {
  const parent = mkdtempSync(join(tmpdir(), 'canopy-ci-'));
  const dir = join(parent, 'checkout');
  const gitDir = git('rev-parse', '--path-format=absolute', '--git-common-dir').trim();
  const cloned =
    spawnSync('git', ['clone', '--quiet', '--shared', '--no-checkout', gitDir, dir], {
      stdio: 'inherit',
    }).status === 0 &&
    spawnSync('git', ['-c', 'advice.detachedHead=false', 'checkout', '--quiet', '--detach', sha], {
      cwd: dir,
      stdio: 'inherit',
    }).status === 0;
  if (!cloned) {
    removeRunFolder(parent);
    return { state: 'error', detail: "couldn't clone the commit" };
  }
  console.log(`ci:report: macOS: running in ${dir}`);
  const started = Date.now();
  const step = (args: string[]): ReturnType<typeof spawnSync> =>
    spawnSync('pnpm', args, { cwd: dir, env, stdio: 'inherit' });
  const install = step(['install', '--frozen-lockfile', '--prefer-offline']);
  const run = install.status === 0 ? step(['ci:local']) : install;
  const took = formatDuration(Date.now() - started);

  removeRunFolder(parent);
  if (install.status !== 0 && install.status !== null) {
    return { state: 'failure', detail: `pnpm install failed, ${took}, ${where}` };
  }
  return outcomeOf(run.status, run.signal, took, where);
}

/** Deletes the folder `runOnMac` made with `mkdtempSync`, and only that: it says so and leaves it if that fails. */
function removeRunFolder(parent: string): void {
  try {
    rmSync(parent, { recursive: true });
  } catch (error) {
    console.error(`ci:report: couldn't delete ${parent}; it is left there (${String(error)})`);
  }
}

function runInContainer(sha: string, nvmrc: string, options: Options, target: Target): Outcome {
  const major = /^v?(\d+)/.exec(nvmrc.trim())?.[1];
  if (major === undefined) return { state: 'error', detail: '.nvmrc names no major version' };
  const platform = `linux/${options.linuxPlatform}`;
  const image = `canopy-ci-linux:node${major}-${options.linuxPlatform}`;
  const started = Date.now();
  // The image is built from this checkout, which is clean and at the commit; Docker's cache makes a rebuild quick.
  console.log(`ci:report: Linux: building ${image}`);
  const built = spawnSync(
    'docker',
    [
      'build',
      '--quiet',
      '--platform',
      platform,
      '--build-arg',
      `NODE_MAJOR=${major}`,
      '-t',
      image,
      'scripts/ci-linux',
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
  if (built.status !== 0) return { state: 'error', detail: "couldn't build the Linux image" };
  const nodeVersion = execFileSync(
    'docker',
    ['run', '--rm', '--platform', platform, image, 'node', '-v'],
    {
      encoding: 'utf8',
    },
  ).trim();
  target.where = `Linux ${options.linuxPlatform} (Docker), Node ${nodeVersion}`;
  const gitDir = git('rev-parse', '--path-format=absolute', '--git-common-dir').trim();
  console.log(`ci:report: Linux: running in a new container`);
  const run = spawnSync(
    'docker',
    [
      'run',
      '--rm',
      '--init',
      '--platform',
      platform,
      // Chromium's default /dev/shm of 64 MB is too small for Electron.
      '--shm-size=1g',
      '-e',
      `SHA=${sha}`,
      '-e',
      `LINUX_E2E=${options.linuxE2e ? '1' : ''}`,
      '-v',
      `${gitDir}:/repo.git:ro`,
      '-v',
      `canopy-ci-cache-${options.linuxPlatform}:${LINUX_CACHE_DIR}`,
      image,
      'bash',
      '-c',
      LINUX_SCRIPT,
    ],
    { stdio: 'inherit' },
  );
  return outcomeOf(run.status, run.signal, formatDuration(Date.now() - started), target.where);
}

if (import.meta.main) process.exit(main());
