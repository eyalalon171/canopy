/**
 * A repo's git worktrees (sprint 1.4, ADR 0009): listing them, finding the repo a worktree belongs to, the base a new
 * one starts from, and creating one. Creation never overwrites a folder or a branch, and nothing here removes
 * anything: removal is Phase 3 (ADR 0005).
 */
import { lstat, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import type { WorktreeBaseRule } from '../shared/api';
import { currentBranch, git, gitMaybe } from './git';
import { readyNewWorktree } from './worktree-local-files';

export interface Worktree {
  readonly path: string;
  /** The branch checked out, short name; undefined when HEAD is detached (or for a bare repo). */
  readonly branch: string | undefined;
  /** The commit checked out; undefined for a bare repo or a branch with no commits yet. */
  readonly head: string | undefined;
  /** The first entry: the repo's own folder (or its bare git folder). */
  readonly main: boolean;
  readonly bare: boolean;
  /** The folder is gone (moved or deleted without `git worktree remove`). */
  readonly missing: boolean;
}

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

async function isFolder(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

/** Parses `git worktree list --porcelain -z`: attributes end with NUL, and an empty one ends each worktree. */
export function parseWorktreeList(output: string): Omit<Worktree, 'missing' | 'main'>[] {
  const worktrees: Omit<Worktree, 'missing' | 'main'>[] = [];
  let current: { path?: string; branch?: string; head?: string; bare: boolean } = { bare: false };
  const flush = () => {
    if (current.path !== undefined) {
      worktrees.push({
        path: current.path,
        branch: current.branch,
        head: current.head,
        bare: current.bare,
      });
    }
    current = { bare: false };
  };
  for (const field of output.split('\0')) {
    if (field === '') {
      flush();
      continue;
    }
    const space = field.indexOf(' ');
    const key = space === -1 ? field : field.slice(0, space);
    const value = space === -1 ? '' : field.slice(space + 1);
    if (key === 'worktree') current.path = value;
    else if (key === 'HEAD') current.head = value;
    else if (key === 'branch') current.branch = value.replace(/^refs\/heads\//, '');
    else if (key === 'bare') current.bare = true;
  }
  flush();
  return worktrees;
}

/** The repo's worktrees, its own folder first. */
export async function listWorktrees(repoPath: string): Promise<Worktree[]> {
  const output = await git(repoPath, ['worktree', 'list', '--porcelain', '-z']);
  return Promise.all(
    parseWorktreeList(output).map(async (w, index) => ({
      ...w,
      main: index === 0,
      missing: !(await isFolder(w.path)),
    })),
  );
}

export interface RepoRef {
  readonly path: string;
  readonly name: string;
}

export interface Resolved {
  readonly repo: RepoRef;
  /** Set when the folder given is a linked worktree of `repo`: that worktree's folder. */
  readonly worktree?: string;
}

/**
 * The repo a folder belongs to: its top folder, or — for a linked worktree — the repo's own folder, so a repo appears
 * once in the list however it was added (sprint 1.4, P5). A worktree whose repo has no folder of its own (a bare repo)
 * stays a repo by itself. Undefined when the folder isn't in a git working tree — which includes a worktree whose
 * repo folder was moved or deleted, since its `.git` file then points nowhere.
 */
export async function resolveRepo(folder: string): Promise<Resolved | undefined> {
  const top = (await gitMaybe(folder, ['rev-parse', '--show-toplevel']))?.trim();
  if (!top) return undefined;
  const self: Resolved = { repo: { path: top, name: basename(top) } };
  const dirs = await gitMaybe(top, [
    'rev-parse',
    '--path-format=absolute',
    '--git-dir',
    '--git-common-dir',
  ]);
  const [gitDir, commonDir] = (dirs ?? '').split('\n');
  if (gitDir === undefined || commonDir === undefined || gitDir === commonDir) return self;

  const main = (await listWorktrees(top).catch(() => []))[0];
  if (main === undefined || main.bare || main.missing) return self;
  // git's own spelling of the main folder, as `--show-toplevel` gives it for any repo added directly.
  const mainTop = (await gitMaybe(main.path, ['rev-parse', '--show-toplevel']))?.trim();
  if (!mainTop || mainTop === top) return self;
  return { repo: { path: mainTop, name: basename(mainTop) }, worktree: top };
}

export interface Base {
  /** What the user sees: `origin/main`, `main`, `master`, or the main folder's branch (or `HEAD` when detached). */
  readonly label: string;
  /** The ref it was read from: `refs/remotes/origin/main`, `refs/heads/main`, or `HEAD`. */
  readonly ref: string;
  readonly commit: string;
  readonly short: string;
  /** Committer time, seconds since 1970. */
  readonly time: number;
}

async function commitOf(
  repoPath: string,
  ref: string,
): Promise<Omit<Base, 'label' | 'ref'> | undefined> {
  const out = await gitMaybe(repoPath, [
    'log',
    '-1',
    '--format=%H%n%h%n%ct',
    '--end-of-options',
    ref,
    '--',
  ]);
  const [commit, short, time] = (out ?? '').trim().split('\n');
  if (!commit || !short || !time) return undefined;
  return { commit, short, time: Number(time) };
}

/**
 * Where a new worktree's branch starts: the repo's default branch as git last heard it from `origin` (`origin/HEAD`),
 * else a local `main` or `master`, else whatever the repo's folder has checked out. Nothing is fetched (ADR 0009).
 * Undefined when the repo has no commits.
 */
export async function defaultBase(repoPath: string): Promise<Base | undefined> {
  const originHead = (
    await gitMaybe(repoPath, ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'])
  )?.trim();
  const candidates: [ref: string, label: string][] = [];
  if (originHead?.startsWith('refs/remotes/')) {
    candidates.push([originHead, originHead.slice('refs/remotes/'.length)]);
  }
  candidates.push(['refs/heads/main', 'main'], ['refs/heads/master', 'master']);
  candidates.push(['HEAD', (await currentBranch(repoPath)) ?? 'HEAD']);
  for (const [ref, label] of candidates) {
    const commit = await commitOf(repoPath, ref);
    if (commit !== undefined) return { label, ref, ...commit };
  }
  return undefined;
}

/**
 * The branch checked out in the repo's own folder, as a base (sprint 2.4, P4: *General* → *New worktrees start from*).
 * `HEAD` when detached; undefined when the repo has no commits.
 */
export async function folderBase(repoPath: string): Promise<Base | undefined> {
  const commit = await commitOf(repoPath, 'HEAD');
  return commit === undefined
    ? undefined
    : { label: (await currentBranch(repoPath)) ?? 'HEAD', ref: 'HEAD', ...commit };
}

/** The base a new worktree gets under the chosen rule (ADR 0009, amended in sprint 2.4). */
export function baseFor(repoPath: string, rule: WorktreeBaseRule): Promise<Base | undefined> {
  return rule === 'folder-branch' ? folderBase(repoPath) : defaultBase(repoPath);
}

/** The folder a worktree named `name` gets: `<repo>-<name>` beside the repo, with `/` in the name made `-`. */
export function worktreeFolder(repoPath: string, name: string): string {
  return join(dirname(repoPath), `${basename(repoPath)}-${name.replaceAll('/', '-')}`);
}

export async function branchExists(repoPath: string, name: string): Promise<boolean> {
  return (
    (await gitMaybe(repoPath, ['rev-parse', '--verify', '--quiet', `refs/heads/${name}`])) !==
    undefined
  );
}

/**
 * Why `name` can't be used for a new worktree's branch and its folder (`<repo>-<name>`, or `folder` when given:
 * sprint 5.5's folder from a plan item's id), or undefined when it can.
 */
export async function checkName(
  repoPath: string,
  name: string,
  folder = worktreeFolder(repoPath, name),
): Promise<string | undefined> {
  if (name.trim() === '') return 'Enter a name.';
  // `--branch` expands `@{-1}` and the like instead of checking them; a leading `-` would read as an option.
  const formatted =
    name.startsWith('-') || name.includes('@{')
      ? undefined
      : await gitMaybe(repoPath, ['check-ref-format', '--branch', name]);
  if (formatted?.trim() !== name) return `“${name}” can't be a branch name.`;
  if (await branchExists(repoPath, name)) return `A branch named “${name}” already exists.`;
  if (await exists(folder))
    return `A folder named “${basename(folder)}” already exists beside the repo.`;
  return undefined;
}

/** The first `session-<n>` (from 2: the repo's own folder holds the first session) free as both branch and folder. */
export async function suggestName(repoPath: string): Promise<string> {
  for (let n = 2; ; n++) {
    const name = `session-${String(n)}`;
    if ((await checkName(repoPath, name)) === undefined) return name;
  }
}

export type CreateResult =
  | { readonly kind: 'created'; readonly path: string; readonly branch: string }
  | { readonly kind: 'refused'; readonly reason: string };

/**
 * A worktree just made at `folder`, readied (T5-45, ADR 0009 amended): the repo folder's local files copied in (T5-54), then
 * checked clean and on `branch`. Refused when it isn't, the reason naming the folder, which is left as git made it.
 */
async function ready(repoPath: string, folder: string, branch: string): Promise<CreateResult> {
  const problem = await readyNewWorktree(repoPath, folder, branch);
  return problem === undefined
    ? { kind: 'created', path: folder, branch }
    : { kind: 'refused', reason: problem };
}

/**
 * Creates a worktree `<repo>-<name>` (or at `folder`) on a new branch `<name>` at `baseCommit`, with no upstream, so a
 * later push can't go to the base's branch by mistake. Refused, with nothing changed, when the name or folder is
 * taken; git itself also refuses an existing branch or a non-empty folder, so a race can't overwrite either. Once
 * made, it is readied as `ready` says.
 */
export async function createWorktree(
  repoPath: string,
  name: string,
  baseCommit: string,
  folder = worktreeFolder(repoPath, name),
): Promise<CreateResult> {
  const reason = await checkName(repoPath, name, folder);
  if (reason !== undefined) return { kind: 'refused', reason };
  try {
    await git(
      repoPath,
      ['worktree', 'add', '--no-track', '-b', name, '--end-of-options', folder, baseCommit],
      120_000,
    );
  } catch (error) {
    return {
      kind: 'refused',
      reason: `Couldn't create the worktree: ${(error as { stderr?: string }).stderr || String(error)}`,
    };
  }
  return ready(repoPath, folder, name);
}

// Start from the plan (sprint 5.2, P2).

/** The repo's local branches, short names. */
export async function localBranches(repoPath: string): Promise<string[]> {
  const out = await gitMaybe(repoPath, [
    'for-each-ref',
    '--format=%(refname:short)',
    'refs/heads/',
  ]);
  return (out ?? '').split('\n').filter((b) => b !== '');
}

/**
 * Why a branch can't be checked out again while a worktree whose folder is gone still holds it: git keeps the record
 * until `git worktree prune`, which Canopy leaves to the user (sprint 5.5). The *Start* menu says the same.
 */
export function staleCheckout(branch: string, folderName: string): string {
  return `${branch} is still checked out in ${folderName}, a folder that’s gone: git worktree prune clears it.`;
}

/**
 * Why an existing branch `name` can't be checked out in a new worktree beside the repo, or undefined when it can:
 * it must be a branch, not checked out in any of the repo's folders, with nothing at the worktree's path.
 */
export async function checkCheckout(
  repoPath: string,
  name: string,
  folder = worktreeFolder(repoPath, name),
): Promise<string | undefined> {
  if (name.startsWith('-') || name.includes('@{') || !(await branchExists(repoPath, name)))
    return `There’s no branch named “${name}”.`;
  const worktrees = await listWorktrees(repoPath).catch(() => []);
  const holder = worktrees.find((w) => w.branch === name);
  // A worktree whose folder was deleted keeps the branch until it's pruned, and git refuses it too (sprint 5.5).
  if (holder?.missing === true) return staleCheckout(name, basename(holder.path));
  if (holder !== undefined) return `“${name}” is already checked out.`;
  if (await exists(folder))
    return `A folder named “${basename(folder)}” already exists beside the repo.`;
  return undefined;
}

/**
 * Creates a worktree `<repo>-<name>` (or at `folder`) with the existing branch `name` checked out, rather than cutting
 * it again (P2). Its upstream, if it has one, is the branch's own. Refused, with nothing changed, when the branch is
 * checked out already or the folder is taken; git itself refuses both too. Once made, it is readied as `ready` says.
 */
export async function checkoutWorktree(
  repoPath: string,
  name: string,
  folder = worktreeFolder(repoPath, name),
): Promise<CreateResult> {
  const reason = await checkCheckout(repoPath, name, folder);
  if (reason !== undefined) return { kind: 'refused', reason };
  try {
    await git(repoPath, ['worktree', 'add', '--end-of-options', folder, name], 120_000);
  } catch (error) {
    return {
      kind: 'refused',
      reason: `Couldn't create the worktree: ${(error as { stderr?: string }).stderr || String(error)}`,
    };
  }
  return ready(repoPath, folder, name);
}
