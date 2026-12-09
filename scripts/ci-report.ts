/**
 * `pnpm ci:report` (T4-8): runs `pnpm ci:local` on the pushed head of this branch and posts the result to that commit
 * as a status check, `ci:local (macOS)`. It is the macOS gate for the maintainer's sprint and task PRs, in place of
 * GitHub's scarce macOS runner (`CLAUDE.md` → *Toolchain*).
 *
 * A run comes as close to a fresh CI machine as a Mac allows (a runner is a fresh VM; macOS has no containers):
 * - it refuses a tree with any change or untracked file, and a `HEAD` that `origin`'s copy of the branch isn't;
 * - it refuses a `node` whose major isn't the commit's `.nvmrc`;
 * - one run at a time on the machine: a second one refuses, naming the run that holds the lock;
 * - the run is in a throwaway worktree of the exact commit (`git worktree add --detach`), with its own
 *   `pnpm install --frozen-lockfile`, removed after (never with `--force`: if removal fails, it says so and leaves it);
 * - `pnpm install` and `pnpm ci:local` get a scrubbed environment: only what a shell on a fresh machine has. The
 *   sessions Claude runs in carry Canopy's and Claude Code's own variables (`CANOPY_HOOK_SOCKET`, `CLAUDE_PID`, …).
 * The result is the run's exit code, never its output. Nothing leaves the machine but the status, `git ls-remote`'s
 * read of `origin`, and whatever `pnpm install` must fetch that its store hasn't got.
 *
 * `--dry-run` checks the same things and prints what it would post, without a worktree, a run or a post.
 * `--no-post` does everything but the post: a fresh-checkout `pnpm ci:local`, reported only here.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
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

/** GitHub keeps 140 characters of a status's description. */
export function describe(state: StatusState, detail: string): string {
  const text =
    state === 'pending'
      ? `pnpm ci:local running (${detail})`
      : state === 'success'
        ? `pnpm ci:local passed (${detail})`
        : state === 'failure'
          ? `pnpm ci:local failed (${detail})`
          : `not reported: ${detail}`;
  return text.length <= 140 ? text : `${text.slice(0, 139)}…`;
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

type Post = (state: StatusState, detail: string) => void;

function main(): number {
  const dryRun = process.argv.includes('--dry-run');
  const noPost = dryRun || process.argv.includes('--no-post');
  const before = readTree();
  const why = refusal(before);
  if (why !== undefined) {
    console.error(`ci:report: not running: ${why}`);
    return 1;
  }
  const sha = before.head;
  const env = scrubbedEnv(process.env);
  const nodeVersion = execFileSync('node', ['-v'], { encoding: 'utf8', env }).trim();
  const wrongNode = nodeRefusal(git('show', `${sha}:.nvmrc`), nodeVersion);
  if (wrongNode !== undefined) {
    console.error(`ci:report: not running: ${wrongNode}`);
    return 1;
  }
  const context = statusContext(process.platform);
  const where = `${process.platform === 'darwin' ? 'macOS' : process.platform} ${process.arch}, Node ${nodeVersion}`;

  const post: Post = (state, detail) => {
    const description = describe(state, detail);
    console.log(
      `ci:report: ${noPost ? 'would post' : 'posting'} ${state} to ${sha.slice(0, 7)}: ${description}`,
    );
    if (noPost) return;
    execFileSync(
      'gh',
      [
        'api',
        '--method',
        'POST',
        `repos/{owner}/{repo}/statuses/${sha}`,
        '-f',
        `state=${state}`,
        '-f',
        `context=${context}`,
        '-f',
        `description=${description}`,
      ],
      { stdio: ['ignore', 'ignore', 'inherit'] },
    );
  };

  console.log(`ci:report: ${before.branch} at ${sha.slice(0, 7)}, reported as "${context}"`);
  if (dryRun) {
    const held = lockHeld();
    if (held !== undefined) console.log(`ci:report: would not run now: ${held}`);
    console.log(
      `ci:report: would run in a throwaway worktree, with only: ${Object.keys(env).join(' ')}`,
    );
    post('success', `<duration>, ${where}`);
    return 0;
  }

  const locked = takeLock({
    pid: process.pid,
    branch: before.branch,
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
    return runInWorktree(sha, env, where, post);
  } finally {
    releaseLock();
  }
}

function runInWorktree(
  sha: string,
  env: Record<string, string>,
  where: string,
  post: Post,
): number {
  post('pending', where);
  const parent = mkdtempSync(join(tmpdir(), 'canopy-ci-'));
  const dir = join(parent, 'checkout');
  const added = spawnSync('git', ['worktree', 'add', '--detach', dir, sha], { stdio: 'inherit' });
  if (added.status !== 0) {
    post('error', "couldn't make a worktree of the commit");
    return 1;
  }
  console.log(`ci:report: running in ${dir}`);
  const started = Date.now();
  const step = (args: string[]): ReturnType<typeof spawnSync> =>
    spawnSync('pnpm', args, { cwd: dir, env, stdio: 'inherit' });
  const install = step(['install', '--frozen-lockfile', '--prefer-offline']);
  const run = install.status === 0 ? step(['ci:local']) : install;
  const took = formatDuration(Date.now() - started);

  // Never --force: a worktree git won't remove is left for a person to look at.
  const removed = spawnSync('git', ['worktree', 'remove', dir], { stdio: 'inherit' });
  if (removed.status === 0) {
    rmdirSync(parent);
  } else {
    console.error(
      `ci:report: couldn't remove the worktree at ${dir}; it is left there (\`git worktree remove\` it once looked at)`,
    );
  }

  if (run.status === null) {
    post('error', `the run was stopped (${run.signal ?? run.error?.message ?? 'no exit code'})`);
    return 1;
  }
  if (install.status !== 0) {
    post('failure', `pnpm install failed, ${took}, ${where}`);
    return 1;
  }
  post(run.status === 0 ? 'success' : 'failure', `${took}, ${where}`);
  return run.status === 0 ? 0 : 1;
}

if (import.meta.main) process.exit(main());
