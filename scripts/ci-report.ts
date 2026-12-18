/**
 * `pnpm ci:report` (T4-8): the gate for the maintainer's sprint and task PRs, in place of GitHub's runners. It runs
 * `pnpm check` then `pnpm e2e`, `pnpm ci:local`'s two steps, each once (sprint 4.4, P6), on the pushed head of this
 * branch on this Mac, and posts the result to that commit as the `ci:local (macOS)` status (`CLAUDE.md` → *Toolchain*).
 * Its Linux half, `pnpm check` in an Ubuntu container posted as `ci:local (Linux)`, went with Linux's release (T4-88,
 * #274; ADR 0016): it is in git history before T4-88, with its `scripts/ci-linux/Dockerfile`, for when Linux comes back.
 *
 * A run comes as close to a fresh CI machine as a Mac allows (a runner is a fresh VM; macOS has no containers):
 * - it refuses a tree with any change or untracked file, and a `HEAD` that `origin`'s copy of the branch isn't;
 * - it refuses a `node` whose major isn't the commit's `.nvmrc`, naming a command that gets one (T4-79);
 * - one run at a time on the machine: a second one refuses, naming the run that holds the lock;
 * - it runs in a throwaway clone of the exact commit (`git clone --shared`, then a detached checkout), with its own
 *   `pnpm install --frozen-lockfile`, deleted after with the temporary folder it was made in, and nothing outside it.
 *   A clone, not a worktree (T4-9): git lists every worktree of the repo, and Canopy, set to add the worktrees it
 *   finds, put each run in its sidebar. A shared clone borrows the repo's objects and is registered nowhere;
 * - `pnpm install` and the checks get a scrubbed environment: only what a shell on a fresh machine has. The sessions
 *   Claude runs in carry Canopy's and Claude Code's own variables (`CANOPY_HOOK_SOCKET`, `CLAUDE_PID`, …).
 * The result is the run's exit code, never its output. Nothing leaves the machine but the status, `git ls-remote`'s
 * read of `origin`, and whatever `pnpm install` must fetch that its cache hasn't got.
 *
 * `--train` (sprint 5.18, P3; ADR 0024) runs the same on the repo's train instead: the commit in
 * `refs/canopy/train/<default>`, which Canopy built from the batch's branches merged into `origin/<default>`. It reads
 * the train's branches from the commit itself, each merge's subject naming a branch and its second parent the head it
 * was built from, refuses when `origin`'s copy of a branch isn't that head any more, and posts the status to every
 * branch's head, its description naming the train. The tree it's run from needn't be clean: the run is on the train.
 *
 * The status names the tree it checked (`tree <12 hex digits>`, sprint 4.4, P3): CI's run on a push to the default
 * branch stops when a `ci:local (macOS)` success names the pushed tree (T4-88). When only Markdown changed since the
 * last tree the status passed on (or since `origin/<default>`, for a train or a branch never gated), the install and
 * `pnpm check` run alone, and the status says so (P5); `--full` runs everything. A train whose tree the status already
 * passed on, posted to one of its branches' heads by the gate of an earlier train with the same tree (one rebuilt with
 * nothing changed), runs the same way (T4-45).
 *
 * `--dry-run` checks the same things and prints what it would post, without a run or a post; `--no-post` does
 * everything but the post. `--help` prints `USAGE`.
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

/**
 * Why this `node` (its `node -v`) won't do for the commit's `.nvmrc`, or undefined when the majors match. A wrong major
 * names a command that gets the right one for this shell alone (T4-79): pnpm's own download into a scratch `PNPM_HOME`,
 * whose `bin` must be on `PATH` before `pnpm env use --global` will run, so the default `node` and pnpm's global
 * settings stay as they are. The folder is a fixed one under the temporary folder, so a second gate reuses its Node and
 * its store.
 */
export function nodeRefusal(nvmrc: string, version: string): string | undefined {
  const wanted = /^v?(\d+)/.exec(nvmrc.trim())?.[1];
  const have = /^v?(\d+)/.exec(version.trim())?.[1];
  if (wanted === undefined) return `.nvmrc names no major version ("${nvmrc.trim()}")`;
  if (have === wanted) return undefined;
  const home = `\${TMPDIR:-/tmp}/pnpm-node${wanted}`;
  return [
    `node is ${version.trim()}, and .nvmrc wants ${wanted}. To get Node ${wanted} for this shell alone, leaving your default node and pnpm's global settings as they are, run in this folder:`,
    `  export PNPM_HOME="${home}" PATH="${home}/bin:$PATH"`,
    `  pnpm env use --global ${wanted}`,
    'then pnpm ci:report again, in the same shell.',
  ].join('\n');
}

/**
 * The only variables a run gets from this environment. The path, home, user, temp folder and locale find the tools
 * (`node`, `pnpm`, `git`, `nc`) and their caches. Everything else, a Claude session's and Canopy's variables among
 * them, stays out.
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

/** The status check's name, as `ci.yml`'s push check looks for it: honest about where it ran. */
export const STATUS_CONTEXT = 'ci:local (macOS)';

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
 * Why a run is `pnpm check` alone: only Markdown changed since `since` (sprint 4.4, P5), or the tree itself passed, as
 * posted to `since`, a branch's head of an earlier train (T4-45).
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

/**
 * Whether the status passed on `tree` among a commit's statuses: the gate checked it whole. A `ci:local (Linux)`
 * status, from before T4-88, is neither needed nor read.
 */
export function passedOn(statuses: readonly PostedStatus[], tree: string): boolean {
  const mark = treeMark(tree);
  return statuses.some(
    (s) => s.context === STATUS_CONTEXT && s.state === 'success' && s.description.includes(mark),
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
  /** Print `USAGE` and run nothing. */
  readonly help: boolean;
}

export const USAGE = `Usage: pnpm ci:report [--train] [--full] [--dry-run | --no-post]

The gate for a sprint or task PR (CLAUDE.md, Toolchain): pnpm check, then pnpm e2e, in a throwaway clone of this
branch's pushed head on this Mac, posted to that commit as the ${STATUS_CONTEXT} status.

  --train    run on the repo's train (refs/canopy/train/<default>), posted to each of its branches' heads
  --full     run everything, even when only Markdown changed since the last tree that passed
  --dry-run  check what a run checks, and print what it would post; run nothing, post nothing
  --no-post  run, and post nothing
  --help     print this`;

/** The options the Linux half took, retired with it (T4-88): each is refused, saying why. */
const RETIRED = ['--only', '--linux-platform', '--linux-e2e'];

/** The command line, or why it won't do. It runs only on a Mac: its Linux half went in T4-88. */
export function parseArgs(argv: readonly string[], platform: NodeJS.Platform): Options | string {
  const flags = new Set<string>();
  for (const arg of argv) {
    if (['--dry-run', '--no-post', '--train', '--full', '--help'].includes(arg)) {
      flags.add(arg);
    } else if (RETIRED.includes(arg)) {
      return `${arg} went with the Linux half (T4-88): ci:report runs on this Mac alone`;
    } else {
      return `unknown argument ${arg}`;
    }
  }
  const help = flags.has('--help');
  if (!help && platform !== 'darwin') {
    return 'ci:report runs only on a Mac: its Linux half went in T4-88';
  }
  return {
    train: flags.has('--train'),
    full: flags.has('--full'),
    dryRun: flags.has('--dry-run'),
    noPost: flags.has('--dry-run') || flags.has('--no-post'),
    help,
  };
}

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
 * branches whose status passed on its tree (T4-45). Then the commit a Markdown-only run compares with (sprint 4.4,
 * P5), when only Markdown changed since it: for a branch, its newest commit before the head whose tree the status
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

/** `pnpm ci:local` in its two steps (`package.json`): a Markdown-only run stops after the first. A test keeps them the same. */
export const MAC_STEPS = ['check', 'e2e'] as const;

/** A run on this Mac, in its steps: `prepare` (clone, install, check), then `e2e`. */
export interface MacRun {
  /** The clone, the install and `pnpm check`: the outcome when they end the run, undefined when they passed. */
  readonly prepare: () => Promise<Outcome | undefined>;
  readonly e2e: () => Promise<Outcome>;
  /** Deletes the throwaway clone: called once, whatever happened. */
  readonly cleanup: () => void;
}

/**
 * Runs `prepare`, then the e2e tests unless it ended the run or `checkOnly` is set (a Markdown-only change, P5), and
 * cleans up whatever happened. A step that throws is an `error`. `passed` is the outcome when the check alone passed.
 */
export async function runMac(
  run: MacRun,
  checkOnly: boolean,
  passed: () => Outcome,
): Promise<Outcome> {
  const broke = (error: unknown): Outcome => ({
    state: 'error',
    detail: `the run broke: ${error instanceof Error ? error.message : String(error)}`,
  });
  try {
    const stopped = await run.prepare().catch(broke);
    if (stopped !== undefined) return stopped;
    return checkOnly ? passed() : await run.e2e().catch(broke);
  } finally {
    run.cleanup();
  }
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
}

/**
 * Runs a command with its output shown line by line behind `[label] `. Never through a shell; stdin is closed. A
 * command that can't start ends with no exit code.
 */
function runStep(
  label: string,
  command: string,
  args: readonly string[],
  options: {
    cwd?: string | undefined;
    env?: Record<string, string> | undefined;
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
    child.stdout.setEncoding('utf8').on('data', out.push);
    child.stderr.setEncoding('utf8').on('data', err.push);
    let done = false;
    const finish = (status: number | null, signal: NodeJS.Signals | null): void => {
      if (done) return;
      done = true;
      out.end();
      err.end();
      resolve({ status, signal });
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
  const options = parseArgs(process.argv.slice(2), process.platform);
  if (typeof options === 'string') {
    console.error(`ci:report: ${options}`);
    return 1;
  }
  if (options.help) {
    console.log(USAGE);
    return 0;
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
  /** The tree the status names (sprint 4.4, P3): CI's run on a push to the default branch skips it when it passed. */
  const tree = git('rev-parse', `${sha}^{tree}`).trim();
  // Sprint 4.4, P5: only Markdown changed since the last tree that passed, or (T4-45) a train's tree passed already,
  // so the install and `pnpm check` run alone, and the e2e tests are skipped.
  const markdown = options.full ? undefined : shortcutFor(sha, train?.cars, tree);
  /** The commits the status is posted to: the branch's head, or each train branch's. */
  const postTo = train === undefined ? [sha] : train.cars.map((c) => c.head);
  const named = train === undefined ? '' : `, train ${sha.slice(0, 7)}`;
  const nvmrc = git('show', `${sha}:.nvmrc`);
  const env = scrubbedEnv(process.env);
  const nodeVersion = execFileSync('node', ['-v'], { encoding: 'utf8', env }).trim();
  const wrongNode = nodeRefusal(nvmrc, nodeVersion);
  if (wrongNode !== undefined) {
    console.error(`ci:report: not running: ${wrongNode}`);
    return 1;
  }
  // Sprint 4.4, P6: what the clone runs, `pnpm check` then `pnpm e2e`, not `pnpm ci:local`'s name for them.
  const what = markdown === undefined ? 'pnpm check and pnpm e2e' : 'pnpm check';
  const where = `macOS ${process.arch}, Node ${nodeVersion}`;

  const post = async (state: StatusState, detail: string): Promise<void> => {
    const description = describe(state, what, `${detail}${named}`, tree);
    for (const to of postTo) {
      console.log(
        `ci:report: ${options.noPost ? 'would post' : 'posting'} ${STATUS_CONTEXT} ${state} to ${to.slice(0, 7)}: ${description}`,
      );
      if (options.noPost) continue;
      await execFileAsync('gh', [
        'api',
        '--method',
        'POST',
        `repos/{owner}/{repo}/statuses/${to}`,
        '-f',
        `state=${state}`,
        '-f',
        `context=${STATUS_CONTEXT}`,
        '-f',
        `description=${description}`,
      ]);
    }
  };

  console.log(
    train === undefined
      ? `ci:report: ${before.branch} at ${sha.slice(0, 7)}, reported as "${STATUS_CONTEXT}"`
      : `ci:report: the train ${sha.slice(0, 7)} (${train.cars.map((c) => c.branch).join(', ')}), reported as "${STATUS_CONTEXT}" on each branch's head`,
  );
  const plan =
    markdown === undefined
      ? 'macOS runs its install, pnpm check, then pnpm e2e'
      : markdown.kind === 'markdown'
        ? `only Markdown changed since ${markdown.since.slice(0, 7)}: macOS runs its install and pnpm check (--full runs everything)`
        : `the train's tree passed on ${markdown.since.slice(0, 7)}: macOS runs its install and pnpm check (--full runs everything)`;
  const markdownNote = (detail: string): string =>
    markdown === undefined ? detail : `${shortcutNote(markdown)}; ${detail}`;
  if (options.dryRun) {
    const held = lockHeld();
    if (held !== undefined) console.log(`ci:report: would not run now: ${held}`);
    console.log(`ci:report: would run: ${plan}`);
    console.log(
      `ci:report: macOS would run in a throwaway clone, with only: ${Object.keys(env).join(' ')}`,
    );
    await post('success', markdownNote(`<duration>, ${where}`));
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
    await post('pending', markdownNote(where));
    console.log(`ci:report: ${plan}`);
    const run = macRun(sha, env, where);
    const outcome = await runMac(run, markdown !== undefined, () => ({
      state: 'success',
      detail: `${run.took()}, ${where}`,
    }));
    await post(outcome.state, markdownNote(outcome.detail));
    return outcome.state === 'success' ? 0 : 1;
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

/** `pnpm ci:local` on this Mac, in a throwaway clone of the commit, in `MAC_STEPS`; `took` is the time it has run. */
function macRun(
  sha: string,
  env: Record<string, string>,
  where: string,
): MacRun & { readonly took: () => string } {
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
    took,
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

if (import.meta.main) process.exit(await main());
