/**
 * `pnpm ci:report` (T4-8): the gate for the maintainer's sprint and task PRs, in place of GitHub's runners. It runs the
 * checks on the pushed head of this branch, on this Mac and in a Linux container, and posts each result to that commit
 * as a status check (`CLAUDE.md` → *Toolchain*):
 * - `ci:local (macOS)`: `pnpm check` then `pnpm e2e`, `pnpm ci:local`'s two steps, each once (sprint 4.4, P6);
 * - `ci:local (Linux)`: `pnpm check` in a new Ubuntu 24.04 container (`scripts/ci-linux/Dockerfile`, Docker), as CI's
 *   Ubuntu job runs it; `--linux-e2e` adds `pnpm e2e` under xvfb, for a flake hunt.
 *
 * The two overlap where it's safe (T4-14's load, T4-13): the container's build, install and `pnpm check` run beside
 * macOS's install and `pnpm check`, and macOS's `pnpm e2e`, whose tests are timing-sensitive, runs alone once Linux has
 * finished. That is `pnpm ci:local` in its two steps (`MAC_STEPS`). Each status is posted the moment its run ends, and
 * each run's output comes line by line with its name in front (`[macOS] `, `[Linux] `), so the two don't mix.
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
 * Each status names the tree it checked (`tree <12 hex digits>`, sprint 4.4, P3): CI's run on a push to the default
 * branch stops when a `ci:local (Linux)` success names the pushed tree. When only Markdown changed since the last tree
 * both statuses passed on (or since `origin/<default>`, for a train or a branch never gated), macOS's install and
 * `pnpm check` stand for both, and both statuses are posted from it, saying so (P5); `--full` runs everything. A
 * train whose tree both statuses already passed on, posted to one of its branches' heads by the gate of an earlier
 * train with the same tree (one rebuilt with nothing changed), runs the same way (T4-45).
 *
 * `--only macos|linux` runs one of the two. `--linux-platform amd64|arm64` picks the container's CPU (default this
 * machine's: arm64 natively on Apple silicon since sprint 4.4, P4; amd64 is GitHub's, emulated there). `--dry-run`
 * checks the same things and prints what it would post, without a run or a post; `--no-post` does everything but the
 * post.
 */
import { execFile, execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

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

/** How many hex digits of the checked tree a status names: enough to tell trees apart, short enough to fit. */
export const TREE_DIGITS = 12;

/** How a status names the tree it checked, as `ci.yml`'s push check looks for it (sprint 4.4, P3). */
export function treeMark(tree: string): string {
  return `tree ${tree.slice(0, TREE_DIGITS)}`;
}

/**
 * GitHub keeps 140 characters of a status's description. `what` is the command that ran, e.g. `pnpm check`. The tree
 * comes before the detail, so a cut at 140 never takes it: CI's run on a push to `main` skips a tree the gate checked
 * by finding it there (sprint 4.4, P3), and the next run here finds the last tree it passed (P5).
 */
export function describe(state: StatusState, what: string, detail: string, tree?: string): string {
  const on = tree === undefined ? '' : `, ${treeMark(tree)}`;
  const text =
    state === 'pending'
      ? `${what} running${on} (${detail})`
      : state === 'success'
        ? `${what} passed${on} (${detail})`
        : state === 'failure'
          ? `${what} failed${on} (${detail})`
          : `not reported: ${detail}`;
  return text.length <= 140 ? text : `${text.slice(0, 139)}…`;
}

/**
 * Whether a change of these paths can skip the full run (sprint 4.4, P5): every one Markdown, and none under a folder
 * whose tests read Markdown as their data (a plan's fixture in `src/`, a spec's repo in `e2e/`). `pnpm check` still
 * runs, which reads the plugin's skills (`src/main/workflow-plugin.test.ts`).
 */
export function markdownOnly(paths: readonly string[]): boolean {
  const data = ['src/', 'e2e/', 'tools/', 'scripts/'];
  return (
    paths.length > 0 &&
    paths.every((p) => p.endsWith('.md') && !data.some((folder) => p.startsWith(folder)))
  );
}

/** A status as `gh api repos/…/commits/<sha>/statuses` lists it, with only what is read. */
export interface PostedStatus {
  readonly context: string;
  readonly state: string;
  readonly description: string;
}

/**
 * Why a run is `pnpm check` alone, posted as both statuses: only Markdown changed since `since` (sprint 4.4, P5), or
 * the tree itself passed both statuses, as posted to `since`, a branch's head of an earlier train (T4-45).
 */
export interface Shortcut {
  readonly kind: 'markdown' | 'passed';
  readonly since: string;
}

/** What the plan and each status say of a shortcut, before what ran. */
export function shortcutNote(shortcut: Shortcut): string {
  const at = shortcut.since.slice(0, 7);
  return shortcut.kind === 'markdown' ? `Markdown only since ${at}` : `tree passed on ${at}`;
}

/** Whether both statuses passed on `tree` among a commit's statuses: the gate checked it whole. */
export function passedOn(statuses: readonly PostedStatus[], tree: string): boolean {
  const mark = treeMark(tree);
  return ['darwin', 'linux'].every((platform) =>
    statuses.some(
      (s) =>
        s.context === statusContext(platform as NodeJS.Platform) &&
        s.state === 'success' &&
        s.description.includes(mark),
    ),
  );
}

/**
 * The head of a train's branch whose statuses passed on `tree` (T4-45): the gate of an earlier train posted them to
 * each of its branches' heads, so a train rebuilt from the same heads on the same base, a new commit with the same
 * tree, finds its tree checked whole there. Undefined when none did.
 */
export function passedHead(
  heads: readonly { readonly head: string; readonly statuses: readonly PostedStatus[] }[],
  tree: string,
): string | undefined {
  return heads.find((h) => passedOn(h.statuses, tree))?.head;
}

export interface Options {
  /** Run on the repo's train and post to each of its branches' heads (sprint 5.18, P3). */
  readonly train: boolean;
  /** Run everything even when only Markdown changed since the last tree that passed (sprint 4.4, P5; T4-45). */
  readonly full: boolean;
  readonly dryRun: boolean;
  readonly noPost: boolean;
  readonly macos: boolean;
  readonly linux: boolean;
  readonly linuxE2e: boolean;
  readonly linuxPlatform: 'amd64' | 'arm64';
}

/**
 * The command line, or why it won't do. macOS runs only on a Mac. The container's CPU is this machine's by default
 * (sprint 4.4, P4): arm64 on Apple silicon runs natively, in under half the time amd64 took emulated (4m30s on
 * 2026-12-13). x64 was covered by the release's AppImage job until Linux left the release (2026-12-18, T4-85).
 */
export function parseArgs(
  argv: readonly string[],
  platform: NodeJS.Platform,
  arch: string,
): Options | string {
  let only: string | undefined;
  let linuxPlatform: string = arch === 'arm64' ? 'arm64' : 'amd64';
  const flags = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? '';
    if (arg === '--only' || arg === '--linux-platform') {
      const value = argv[++i];
      if (value === undefined) return `${arg} needs a value`;
      if (arg === '--only') only = value;
      else linuxPlatform = value;
    } else if (['--dry-run', '--no-post', '--linux-e2e', '--train', '--full'].includes(arg)) {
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
    full: flags.has('--full'),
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

/** The default branch's name, from `origin/HEAD`; `main` when it isn't set. */
function defaultBranch(): string {
  const head = spawnSync('git', ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'], {
    encoding: 'utf8',
  }).stdout.trim();
  return head.startsWith('refs/remotes/origin/')
    ? head.slice('refs/remotes/origin/'.length)
    : 'main';
}

/** The repo's train: its commit and branches, each branch's head on `origin` checked; or why it can't be gated. */
function readTrain(): { commit: string; cars: TrainCar[] } | string {
  const ref = trainRef(defaultBranch());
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

/** How many of a branch's commits are read for the last tree that passed: a few seconds of `gh api` at most. */
const STATUS_READS = 20;

/** The statuses posted to a commit, or none when they can't be read (no GitHub origin, no `gh`). */
function statusesOf(sha: string, onGitHub: boolean): PostedStatus[] {
  if (!onGitHub) return [];
  const read = spawnSync(
    'gh',
    ['api', `repos/{owner}/{repo}/commits/${sha}/statuses?per_page=100`],
    { encoding: 'utf8' },
  );
  if (read.status !== 0) return [];
  try {
    return JSON.parse(read.stdout) as PostedStatus[];
  } catch {
    return [];
  }
}

/**
 * Why a run can be `pnpm check` alone, or undefined when a full run is needed. For a train, first a head of its
 * branches whose statuses passed on its tree (T4-45). Then the commit a Markdown-only run compares with (sprint 4.4,
 * P5), when only Markdown changed since it: for a branch, its newest commit before the head whose tree both statuses
 * passed on, or else where it left `origin/<default>`; for a train, `origin/<default>` itself.
 */
function shortcutFor(
  sha: string,
  train: readonly TrainCar[] | undefined,
  tree: string,
): Shortcut | undefined {
  const main = `origin/${defaultBranch()}`;
  const url = spawnSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' }).stdout;
  const onGitHub = url.includes('github.com');
  let since: string | undefined;
  if (train !== undefined) {
    const passed = passedHead(
      train.map((c) => ({ head: c.head, statuses: statusesOf(c.head, onGitHub) })),
      tree,
    );
    if (passed !== undefined) return { kind: 'passed', since: passed };
    since = git('rev-parse', main).trim();
  } else {
    const commits = git(
      'rev-list',
      `--max-count=${String(STATUS_READS + 1)}`,
      `${main}..${sha}`,
      '--',
    )
      .split('\n')
      .filter((c) => c !== '' && c !== sha);
    since = commits.find((c) =>
      passedOn(statusesOf(c, onGitHub), git('rev-parse', `${c}^{tree}`).trim()),
    );
    since ??= git('merge-base', main, sha).trim();
  }
  const changed = git('diff', '--name-only', since, sha, '--')
    .split('\n')
    .filter((p) => p !== '');
  return markdownOnly(changed) ? { kind: 'markdown', since } : undefined;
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

export interface Outcome {
  readonly state: StatusState;
  readonly detail: string;
}

interface Target {
  readonly context: string;
  readonly what: string;
  /** Where it runs, for the description; filled in once known. */
  where: string;
}

/** `pnpm ci:local` in its two steps (`package.json`), so the second can wait for Linux; a test keeps them the same. */
export const MAC_STEPS = ['check', 'e2e'] as const;

/** A run on this Mac, in its steps: `prepare` (clone, install, check) beside Linux, `e2e` alone after it. */
export interface MacRun {
  /** The clone, the install and `pnpm check`: the outcome when they end the run, undefined when the e2e tests follow. */
  readonly prepare: () => Promise<Outcome | undefined>;
  readonly e2e: () => Promise<Outcome>;
  /** Deletes the throwaway clone: called once, whatever happened. */
  readonly cleanup: () => void;
}

/** What a dry run says the run would do. */
export function planOf(options: Pick<Options, 'macos' | 'linux' | 'linuxE2e'>): string {
  const linux = options.linuxE2e ? 'pnpm check and pnpm e2e' : 'pnpm check';
  if (options.macos && options.linux) {
    return `Linux's ${linux} runs beside macOS's install and pnpm check; macOS's pnpm e2e runs alone once both have finished`;
  }
  if (options.macos) return 'macOS runs its install, pnpm check, then pnpm e2e';
  return `Linux runs ${linux}`;
}

/**
 * Runs Linux beside macOS's `prepare`, then macOS's `e2e` once both have finished: the e2e tests are timing-sensitive,
 * and a container's `pnpm check` beside them would slow them (T4-14). Each outcome is reported as soon as it is known; a
 * run that throws is an `error`. True when every run passed.
 */
export async function runOverlapped(
  runs: {
    readonly macos: MacRun | undefined;
    readonly linux: (() => Promise<Outcome>) | undefined;
  },
  report: (which: 'macos' | 'linux', outcome: Outcome) => Promise<void>,
  note: (text: string) => void = () => undefined,
): Promise<boolean> {
  const broke = (error: unknown): Outcome => ({
    state: 'error',
    detail: `the run broke: ${error instanceof Error ? error.message : String(error)}`,
  });
  const linuxRun = runs.linux;
  const linuxDone: Promise<Outcome | undefined> =
    linuxRun === undefined ? Promise.resolve(undefined) : linuxRun().catch(broke);
  const linux = linuxDone.then(async (outcome) => {
    if (outcome !== undefined) await report('linux', outcome);
    return outcome;
  });
  const mac = runs.macos;
  const macos =
    mac === undefined
      ? Promise.resolve(undefined)
      : (async (): Promise<Outcome> => {
          let outcome: Outcome;
          try {
            const stopped = await mac.prepare().catch(broke);
            if (stopped !== undefined) {
              outcome = stopped;
            } else {
              if (linuxRun !== undefined) {
                note('macOS: pnpm check passed; pnpm e2e runs once Linux has finished');
                await linuxDone;
              }
              outcome = await mac.e2e().catch(broke);
            }
          } finally {
            mac.cleanup();
          }
          await report('macos', outcome);
          return outcome;
        })();
  // Both settle before anything is thrown: a run left going would outlive the lock.
  const settled = await Promise.allSettled([linux, macos]);
  const outcomes: (Outcome | undefined)[] = [];
  for (const result of settled) {
    if (result.status === 'rejected') throw result.reason;
    outcomes.push(result.value);
  }
  return outcomes.every((o) => o === undefined || o.state === 'success');
}

/** Puts `prefix` in front of each line of a stream's text, holding a part line until its end comes. */
export function prefixer(
  prefix: string,
  write: (text: string) => void,
): { readonly push: (chunk: string) => void; readonly end: () => void } {
  let rest = '';
  return {
    push: (chunk) => {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop() ?? '';
      for (const line of lines) write(`${prefix}${line}\n`);
    },
    end: () => {
      if (rest !== '') write(`${prefix}${rest}\n`);
      rest = '';
    },
  };
}

interface StepResult {
  readonly status: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stdout: string;
}

/**
 * Runs a command with its output shown line by line behind `[label] `, or kept when `capture` is set. Never through a
 * shell; stdin is closed. A command that can't start ends with no exit code.
 */
function runStep(
  label: string,
  command: string,
  args: readonly string[],
  options: {
    cwd?: string | undefined;
    env?: Record<string, string> | undefined;
    capture?: boolean;
  } = {},
): Promise<StepResult> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const out = prefixer(`[${label}] `, (text) => process.stdout.write(text));
    const err = prefixer(`[${label}] `, (text) => process.stderr.write(text));
    let captured = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      if (options.capture === true) captured += chunk;
      else out.push(chunk);
    });
    child.stderr.setEncoding('utf8').on('data', err.push);
    let done = false;
    const finish = (status: number | null, signal: NodeJS.Signals | null): void => {
      if (done) return;
      done = true;
      out.end();
      err.end();
      resolve({ status, signal, stdout: captured });
    };
    child.on('error', (error) => {
      err.push(`couldn't run ${command}: ${error.message}\n`);
      finish(null, null);
    });
    child.on('close', finish);
  });
}

const execFileAsync = promisify(execFile);

async function main(): Promise<number> {
  const options = parseArgs(process.argv.slice(2), process.platform, process.arch);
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
  /** The tree each status names (sprint 4.4, P3): CI's run on a push to the default branch skips it when it passed. */
  const tree = git('rev-parse', `${sha}^{tree}`).trim();
  // Sprint 4.4, P5: only Markdown changed since the last tree that passed, or (T4-45) a train's tree passed already,
  // so macOS's `pnpm check` alone stands for both, and the e2e tests and the container are skipped.
  const markdown =
    options.full || options.linuxE2e || !options.macos
      ? undefined
      : shortcutFor(sha, train?.cars, tree);
  /** The commits each status is posted to: the branch's head, or each train branch's. */
  const postTo = train === undefined ? [sha] : train.cars.map((c) => c.head);
  const named = train === undefined ? '' : `, train ${sha.slice(0, 7)}`;
  const nvmrc = git('show', `${sha}:.nvmrc`);
  const env = scrubbedEnv(process.env);
  let macTarget: Target | undefined;
  let linuxTarget: Target | undefined;
  if (options.macos) {
    const nodeVersion = execFileSync('node', ['-v'], { encoding: 'utf8', env }).trim();
    const wrongNode = nodeRefusal(nvmrc, nodeVersion);
    if (wrongNode !== undefined) {
      console.error(`ci:report: not running: ${wrongNode}`);
      return 1;
    }
    macTarget = {
      context: statusContext('darwin'),
      // Sprint 4.4, P6: what the clone runs, `pnpm check` then `pnpm e2e`, not `pnpm ci:local`'s name for them.
      what: markdown === undefined ? 'pnpm check and pnpm e2e' : 'pnpm check',
      where: `macOS ${process.arch}, Node ${nodeVersion}`,
    };
  }
  if (options.linux) {
    if (markdown === undefined && spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) {
      console.error(
        "ci:report: not running: Docker isn't running, and the Linux run needs it (or pass --only macos)",
      );
      return 1;
    }
    linuxTarget = {
      context: statusContext('linux'),
      what: options.linuxE2e ? 'pnpm check and pnpm e2e' : 'pnpm check',
      where: `Linux ${options.linuxPlatform} (Docker)`,
    };
  }
  const targets = [macTarget, linuxTarget].filter((t): t is Target => t !== undefined);

  const post = async (target: Target, state: StatusState, detail: string): Promise<void> => {
    const description = describe(state, target.what, `${detail}${named}`, tree);
    for (const to of postTo) {
      console.log(
        `ci:report: ${options.noPost ? 'would post' : 'posting'} ${target.context} ${state} to ${to.slice(0, 7)}: ${description}`,
      );
      if (options.noPost) continue;
      // Not a blocking call: a run beside it writes to a pipe this process must keep reading.
      await execFileAsync('gh', [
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
      ]);
    }
  };

  console.log(
    train === undefined
      ? `ci:report: ${before.branch} at ${sha.slice(0, 7)}, reported as ${targets.map((t) => `"${t.context}"`).join(' and ')}`
      : `ci:report: the train ${sha.slice(0, 7)} (${train.cars.map((c) => c.branch).join(', ')}), reported as ${targets.map((t) => `"${t.context}"`).join(' and ')} on each branch's head`,
  );
  const plan =
    markdown === undefined
      ? planOf(options)
      : markdown.kind === 'markdown'
        ? `only Markdown changed since ${markdown.since.slice(0, 7)}: macOS runs its install and pnpm check, posted as both statuses (--full runs everything)`
        : `the train's tree passed both statuses on ${markdown.since.slice(0, 7)}: macOS runs its install and pnpm check, posted as both statuses (--full runs everything)`;
  const markdownNote = (detail: string): string =>
    markdown === undefined ? detail : `${shortcutNote(markdown)}; ${detail}`;
  if (options.dryRun) {
    const held = lockHeld();
    if (held !== undefined) console.log(`ci:report: would not run now: ${held}`);
    console.log(`ci:report: would run: ${plan}`);
    if (options.macos) {
      console.log(
        `ci:report: macOS would run in a throwaway clone, with only: ${Object.keys(env).join(' ')}`,
      );
    }
    const where = markdown === undefined ? undefined : macTarget?.where;
    for (const target of targets) {
      await post(target, 'success', markdownNote(`<duration>, ${where ?? target.where}`));
    }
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
  // Ctrl-C reaches the runs, which stop; this script stays to clean up and post the results.
  const ignore = (): void => undefined;
  const started = Date.now();
  process.on('SIGINT', ignore).on('SIGTERM', ignore);
  try {
    for (const target of targets) await post(target, 'pending', markdownNote(target.where));
    console.log(`ci:report: ${plan}`);
    const linux = linuxTarget;
    const mac = macTarget;
    if (markdown !== undefined && mac !== undefined) {
      const run = macRun(sha, env, mac.where);
      let outcome: Outcome;
      try {
        outcome = (await run.prepare()) ?? {
          state: 'success',
          detail: `${formatDuration(Date.now() - started)}, ${mac.where}`,
        };
      } catch (error) {
        outcome = { state: 'error', detail: `the run broke: ${String(error)}` };
      } finally {
        run.cleanup();
      }
      for (const target of targets) {
        await post(target, outcome.state, markdownNote(outcome.detail));
      }
      return outcome.state === 'success' ? 0 : 1;
    }
    return (await runOverlapped(
      {
        macos: mac === undefined ? undefined : macRun(sha, env, mac.where),
        linux: linux === undefined ? undefined : () => runInContainer(sha, nvmrc, options, linux),
      },
      async (which, outcome) => {
        const target = which === 'macos' ? mac : linux;
        if (target !== undefined) await post(target, outcome.state, outcome.detail);
      },
      (text) => {
        console.log(`ci:report: ${text}`);
      },
    ))
      ? 0
      : 1;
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

/**
 * `pnpm ci:local` on this Mac, in a throwaway clone of the commit, in `MAC_STEPS`. Its time is the time it ran, the wait
 * for Linux left out.
 */
function macRun(sha: string, env: Record<string, string>, where: string): MacRun {
  const parent = mkdtempSync(join(tmpdir(), 'canopy-ci-'));
  const dir = join(parent, 'checkout');
  let busy = 0;
  /** `git` gets this environment, as a plain clone would; `pnpm` and what it runs only the scrubbed one. */
  const step = async (
    command: 'git' | 'pnpm',
    args: readonly string[],
    cwd?: string,
  ): Promise<StepResult> => {
    const started = Date.now();
    const result = await runStep('macOS', command, args, {
      cwd,
      env: command === 'pnpm' ? env : undefined,
    });
    busy += Date.now() - started;
    return result;
  };
  const took = (): string => formatDuration(busy);
  const [check, e2e] = MAC_STEPS;
  return {
    prepare: async () => {
      const gitDir = git('rev-parse', '--path-format=absolute', '--git-common-dir').trim();
      const cloned =
        (await step('git', ['clone', '--quiet', '--shared', '--no-checkout', gitDir, dir]))
          .status === 0 &&
        (
          await step(
            'git',
            ['-c', 'advice.detachedHead=false', 'checkout', '--quiet', '--detach', sha],
            dir,
          )
        ).status === 0;
      if (!cloned) return { state: 'error', detail: "couldn't clone the commit" };
      console.log(`ci:report: macOS: running in ${dir}`);
      const install = await step('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], dir);
      if (install.status === null) return outcomeOf(null, install.signal, took(), where);
      if (install.status !== 0) {
        return { state: 'failure', detail: `pnpm install failed, ${took()}, ${where}` };
      }
      const checked = await step('pnpm', [check], dir);
      return checked.status === 0
        ? undefined
        : outcomeOf(checked.status, checked.signal, took(), where);
    },
    e2e: async () => {
      const run = await step('pnpm', [e2e], dir);
      return outcomeOf(run.status, run.signal, took(), where);
    },
    cleanup: () => {
      removeRunFolder(parent);
    },
  };
}

/** Deletes the folder `macRun` made with `mkdtempSync`, and only that: it says so and leaves it if that fails. */
function removeRunFolder(parent: string): void {
  try {
    rmSync(parent, { recursive: true });
  } catch (error) {
    console.error(`ci:report: couldn't delete ${parent}; it is left there (${String(error)})`);
  }
}

async function runInContainer(
  sha: string,
  nvmrc: string,
  options: Options,
  target: Target,
): Promise<Outcome> {
  const major = /^v?(\d+)/.exec(nvmrc.trim())?.[1];
  if (major === undefined) return { state: 'error', detail: '.nvmrc names no major version' };
  const platform = `linux/${options.linuxPlatform}`;
  const image = `canopy-ci-linux:node${major}-${options.linuxPlatform}`;
  const started = Date.now();
  // The image is built from this checkout, which is clean and at the commit; Docker's cache makes a rebuild quick.
  console.log(`ci:report: Linux: building ${image}`);
  const built = await runStep(
    'Linux',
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
    { capture: true },
  );
  if (built.status !== 0) return { state: 'error', detail: "couldn't build the Linux image" };
  const node = await runStep(
    'Linux',
    'docker',
    ['run', '--rm', '--platform', platform, image, 'node', '-v'],
    { capture: true },
  );
  if (node.status !== 0) return { state: 'error', detail: "couldn't start the Linux image's node" };
  target.where = `Linux ${options.linuxPlatform} (Docker), Node ${node.stdout.trim()}`;
  const gitDir = git('rev-parse', '--path-format=absolute', '--git-common-dir').trim();
  console.log(`ci:report: Linux: running in a new container`);
  const run = await runStep('Linux', 'docker', [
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
  ]);
  return outcomeOf(run.status, run.signal, formatDuration(Date.now() - started), target.where);
}

if (import.meta.main) process.exit(await main());
