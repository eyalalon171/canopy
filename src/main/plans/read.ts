/**
 * Reading a repo's plan on every open branch (sprint 5.1, P5; ADR 0013, amended). The base is the default branch's
 * plan: its live copy in a folder Canopy knows that has it checked out, its committed copy otherwise. Each other
 * folder Canopy knows (the repo's own and its added worktrees) is read live, so Claude's uncommitted edits show. Each
 * other local branch not merged into the default branch is read with git from its commit. Nothing is fetched.
 *
 * Reads follow ADR 0013: git runs with its redirecting variables dropped and `GIT_OPTIONAL_LOCKS=0` (`git.ts`), a path
 * reaches git only inside a revision spec, links are never followed, and a file over 1 MB isn't read.
 */
import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { basename, join, posix, sep } from 'node:path';

import { DIFF_SIZE_CAP } from '../../shared/api';
import { branchTiedTo, type Plan, type PlanBranch, type RepoPlan } from '../../shared/plan';
import { isBinary, isSafeRelativePath } from '../changes';
import { currentBranch, git, gitBytes, gitMaybe } from '../git';
import { isInGitFolder, namesGit } from '../git-folder';
import { defaultBase } from '../worktrees';
import { overlay, type BranchPlan } from './overlay';
import type { FileRead, FileReader, PlanRead, PlanSource } from './source';

/** At most this many open branches are read per repo, newest first. */
export const BRANCH_CAP = 50;

function decode(bytes: Buffer): FileRead {
  if (isBinary(bytes)) return { kind: 'refused', reason: 'it isn’t text' };
  try {
    return { kind: 'text', text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { kind: 'refused', reason: 'it isn’t UTF-8 text' };
  }
}

/** ADR 0013's rule, and no `.git` name in it, whatever its case (T5-62). */
const isPlanPath = (path: string) => isSafeRelativePath(path) && !namesGit(path);

/** Reads a file of a folder's working tree: inside the folder and not in its `.git`, never a link, at most 1 MB. */
export function folderReader(folder: string): FileReader {
  return async (path) => {
    if (!isPlanPath(path)) return { kind: 'refused', reason: 'that path isn’t allowed' };
    let root: string;
    try {
      root = await realpath(folder);
    } catch {
      return { kind: 'missing' };
    }
    const full = join(root, path);
    try {
      const info = await lstat(full);
      if (info.isSymbolicLink()) return { kind: 'refused', reason: 'it’s a link' };
      if (!info.isFile()) return { kind: 'refused', reason: 'it isn’t a file' };
      // ADR 0013: it must resolve inside the folder, and is opened without following a link.
      const real = await realpath(full);
      if (!real.startsWith(root + sep))
        return { kind: 'refused', reason: 'it’s outside the repo’s folder' };
      // A folder on its way may be a link into `.git` (T5-62).
      if (await isInGitFolder(root, real)) return { kind: 'refused', reason: 'it’s in .git' };
      const handle = await open(real, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const { size } = await handle.stat();
        if (size > DIFF_SIZE_CAP) return { kind: 'refused', reason: 'it’s over 1 MB' };
        return decode(await handle.readFile());
      } finally {
        await handle.close();
      }
    } catch (error) {
      const code = (error as { code?: unknown }).code;
      if (code === 'ENOENT' || code === 'ENOTDIR') return { kind: 'missing' };
      return { kind: 'refused', reason: (error as Error).message };
    }
  };
}

/**
 * Reads a file at a commit, as `git show <commit>:<path>` would, but never a link: the folder's tree is listed (the
 * path inside the revision spec) and the file read by its blob only when git lists it as a regular file of 1 MB or less.
 */
export function commitReader(repo: string, commit: string): FileReader {
  /** Each folder's listing at the commit, read once: sprint files share a few folders. */
  const listings = new Map<string, Promise<string | undefined>>();
  const list = (folder: string) => {
    let listing = listings.get(folder);
    if (listing === undefined) {
      listing = gitMaybe(repo, [
        'ls-tree',
        '-l',
        '-z',
        '--end-of-options',
        `${commit}:${folder === '.' ? '' : folder}`,
      ]);
      listings.set(folder, listing);
    }
    return listing;
  };
  return async (path) => {
    if (!isPlanPath(path) || !/^[0-9a-f]{40,64}$/.test(commit)) {
      return { kind: 'refused', reason: 'that path isn’t allowed' };
    }
    const name = posix.basename(path);
    const tree = await list(posix.dirname(path));
    if (tree === undefined) return { kind: 'missing' };
    for (const entry of tree.split('\0')) {
      const tab = entry.indexOf('\t');
      if (tab < 0 || entry.slice(tab + 1) !== name) continue;
      const [mode, type, hash, size] = entry.slice(0, tab).split(/\s+/);
      if (mode === '120000') return { kind: 'refused', reason: 'it’s a link' };
      if (type !== 'blob' || hash === undefined)
        return { kind: 'refused', reason: 'it isn’t a file' };
      if (Number(size) > DIFF_SIZE_CAP) return { kind: 'refused', reason: 'it’s over 1 MB' };
      return decode(await gitBytes(repo, ['cat-file', 'blob', hash]));
    }
    return { kind: 'missing' };
  };
}

/** The default branch the plan's base comes from: the local branch when there is one, else what git last heard. */
export async function planBase(
  repo: string,
): Promise<{ readonly name: string; readonly ref: string; readonly commit: string } | undefined> {
  const base = await defaultBase(repo);
  if (base === undefined) return undefined;
  const remote = /^refs\/remotes\/[^/]+\/(.+)$/.exec(base.ref)?.[1];
  if (remote !== undefined) {
    const local = await gitMaybe(repo, [
      'rev-parse',
      '--verify',
      '--quiet',
      `refs/heads/${remote}^{commit}`,
    ]);
    if (local !== undefined)
      return { name: remote, ref: `refs/heads/${remote}`, commit: local.trim() };
  }
  if (base.ref === 'HEAD') return { name: base.label, ref: 'HEAD', commit: base.commit };
  return { name: base.label, ref: base.ref, commit: base.commit };
}

/** Local branches not merged into `baseRef`, newest commit first, each with its commit. Nothing is fetched. */
export async function openBranches(
  repo: string,
  baseRef: string,
): Promise<{ readonly name: string; readonly commit: string }[]> {
  const out = await git(repo, [
    'for-each-ref',
    '--sort=-committerdate',
    `--count=${String(BRANCH_CAP)}`,
    '--format=%(objectname)%00%(refname)',
    `--no-merged=${baseRef}`,
    'refs/heads/',
  ]);
  return out
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const [commit = '', ref = ''] = line.split('\0');
      return { name: ref.replace(/^refs\/heads\//, ''), commit };
    })
    .filter((b) => b.name !== '' && b.commit !== '');
}

async function headOf(folder: string): Promise<string | undefined> {
  return (
    (await gitMaybe(folder, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']))?.trim() ||
    undefined
  );
}

async function mergeBase(repo: string, a: string, b: string): Promise<string | undefined> {
  return (await gitMaybe(repo, ['merge-base', '--end-of-options', a, b]))?.trim() || undefined;
}

/** A repo's plan: where it comes from and which folders Canopy knows for it. */
export interface PlanRequest {
  readonly repo: string;
  readonly source: PlanSource;
  /** The path the source reads, for "missing" messages. */
  readonly path: string;
  /** The plan's key, absent for the repo's first (sprint 5.13), and every keyed plan's of the repo. */
  readonly key?: string;
  readonly keys?: readonly string[];
  /** The repo's own folder and its added worktrees. */
  readonly folders: readonly string[];
}

/** What a read gives: the overlaid plan, and the live files read in each folder (to notice edits). */
export interface PlanReadResult {
  readonly plan: RepoPlan;
  readonly live: readonly { readonly folder: string; readonly files: readonly string[] }[];
}

/**
 * Reads plans, keeping each commit's plan: a commit never changes, so its plan is read once (per source path). Live
 * copies are read every time.
 */
export class PlanReader {
  readonly #byCommit = new Map<string, PlanRead>();

  async #atCommit(
    repo: string,
    source: PlanSource,
    key: string,
    commit: string,
  ): Promise<PlanRead> {
    const k = `${repo}\0${key}\0${commit}`;
    const cached = this.#byCommit.get(k);
    if (cached !== undefined) return cached;
    const read = await source.read(commitReader(repo, commit));
    if (this.#byCommit.size > 500) this.#byCommit.clear();
    this.#byCommit.set(k, read);
    return read;
  }

  async read(request: PlanRequest): Promise<PlanReadResult> {
    const { repo, source, path, key } = request;
    const keyed = key === undefined ? {} : { key };
    // Sprint 5.13, P3: a branch named for another plan's item is read for that plan only.
    const tied = (name: string) => branchTiedTo(name, key, request.keys ?? []);
    const base = await planBase(repo).catch(() => undefined);
    if (base === undefined) {
      return {
        plan: {
          kind: 'missing',
          repo,
          path,
          ...keyed,
          reason: 'The repo has no commits to read a plan from.',
        },
        live: [],
      };
    }
    const live: { folder: string; files: readonly string[] }[] = [];
    const plan = (read: PlanRead): Plan | undefined =>
      read.kind === 'plan' ? read.plan : undefined;

    // Which folder has which branch checked out.
    const folders = await Promise.all(
      request.folders.map(async (folder) => ({
        folder,
        branch: await currentBranch(folder),
        head: await headOf(folder),
      })),
    );
    const baseFolder = folders.find((f) => f.branch === base.name && f.head !== undefined);
    let baseRead: PlanRead;
    if (baseFolder === undefined) {
      baseRead = await this.#atCommit(repo, source, path, base.commit);
    } else {
      baseRead = await source.read(folderReader(baseFolder.folder));
      if (baseRead.kind === 'plan') live.push({ folder: baseFolder.folder, files: baseRead.files });
    }
    const basePlan = plan(baseRead);
    if (basePlan === undefined) {
      return {
        plan: {
          kind: 'missing',
          repo,
          path,
          ...keyed,
          reason:
            baseRead.kind === 'missing'
              ? `${baseRead.reason} on ${base.name}.`
              : 'It couldn’t be read.',
        },
        live,
      };
    }

    const branches: BranchPlan[] = [];
    const seen = new Set<string>([base.name]);
    for (const f of folders) {
      if (f === baseFolder || f.head === undefined) continue;
      const name = f.branch ?? `${basename(f.folder)} (detached)`;
      if (f.branch !== undefined && seen.has(f.branch)) continue;
      seen.add(name);
      if (!tied(name)) continue;
      const own = await source.read(folderReader(f.folder));
      if (own.kind !== 'plan') continue;
      live.push({ folder: f.folder, files: own.files });
      const at = await mergeBase(repo, base.commit, f.head);
      const ancestor =
        at === undefined ? undefined : plan(await this.#atCommit(repo, source, path, at));
      const branch: PlanBranch = { name, folder: f.folder };
      branches.push({ branch, plan: own.plan, ancestor });
    }
    for (const b of await openBranches(repo, base.ref).catch(() => [])) {
      if (seen.has(b.name)) continue;
      seen.add(b.name);
      if (!tied(b.name)) continue;
      const own = plan(await this.#atCommit(repo, source, path, b.commit));
      if (own === undefined) continue;
      const at = await mergeBase(repo, base.commit, b.commit);
      const ancestor =
        at === undefined ? undefined : plan(await this.#atCommit(repo, source, path, at));
      branches.push({ branch: { name: b.name }, plan: own, ancestor });
    }
    return { plan: { ...overlay(repo, base.name, basePlan, branches), path, ...keyed }, live };
  }
}
