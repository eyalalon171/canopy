/**
 * The *Changes* tab's history side (sprint 2.5): whether the session's branch is pushed, the commits of its *Graph*,
 * and each commit's changed files and their two sides. Read only, from local refs: nothing here fetches, writes to
 * the folder or to git, so the counts are as of the last fetch.
 *
 * What the window may read is ADR 0013's rule, amended in sprint 2.5. It names a session, never a folder, and main
 * chooses the refs. A commit is read only as one main listed in the session's last history; a file's sides only as a
 * row of that commit's last list, with the path checked again.
 */
import { readdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import {
  CHANGE_LIST_CAP,
  COMMIT_MESSAGE_CAP,
  HISTORY_CAP,
  type Commit,
  type CommitDiffRequest,
  type CommitFile,
  type CommitFiles,
  type CommitRef,
  type FileDiff,
  type History,
  type NoHistoryReason,
  type PushStatus,
  type Upstream,
} from '../shared/api';
import { blob, diffOf, EMPTY, isSafeRelativePath, type Side } from './changes';
import { currentBranch, git, gitMaybe } from './git';
import { defaultBase } from './worktrees';

/** A full commit hash: SHA-1, or SHA-256 in a repo that uses it. */
const HASH = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;

export function isCommitHash(value: string): boolean {
  return HASH.test(value);
}

async function isFolder(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

/**
 * When the repo last fetched, from any of its worktrees (ms since 1970). Each worktree keeps its own `FETCH_HEAD`
 * (trial, 2026-12-06), while the remote branches they update are shared: the newest one counts.
 */
export async function lastFetch(folder: string): Promise<number | undefined> {
  const out = await gitMaybe(folder, ['rev-parse', '--git-common-dir']);
  if (out === undefined) return undefined;
  const common = resolve(folder, out.trim());
  const files = [join(common, 'FETCH_HEAD')];
  try {
    for (const name of await readdir(join(common, 'worktrees'))) {
      files.push(join(common, 'worktrees', name, 'FETCH_HEAD'));
    }
  } catch {
    // No linked worktrees.
  }
  let newest: number | undefined;
  for (const file of files) {
    try {
      const { mtimeMs } = await stat(file);
      if (newest === undefined || mtimeMs > newest) newest = mtimeMs;
    } catch {
      // Never fetched from there.
    }
  }
  return newest === undefined ? undefined : Math.floor(newest);
}

interface UpstreamRef {
  /** Full: `refs/remotes/origin/main`. */
  readonly ref: string;
  /** As git shows it: `origin/main`. */
  readonly short: string;
  /** The commit it points at; undefined when its remote branch is gone. */
  readonly commit?: string;
}

/** The branch's upstream as configured, and whether its ref still exists. Undefined when it has none. */
async function upstreamOf(folder: string, branch: string): Promise<UpstreamRef | undefined> {
  const out = await gitMaybe(folder, [
    'for-each-ref',
    '--format=%(refname)%00%(upstream)%00%(upstream:short)',
    `refs/heads/${branch}`,
  ]);
  // A pattern also matches refs under it, so take the branch's own line.
  for (const line of (out ?? '').split('\n')) {
    const [name, ref, short] = line.split('\0');
    if (name !== `refs/heads/${branch}`) continue;
    if (ref === undefined || ref === '') return undefined;
    const commit = (
      await gitMaybe(folder, [
        'rev-parse',
        '--verify',
        '--quiet',
        '--end-of-options',
        `${ref}^{commit}`,
      ])
    )?.trim();
    return { ref, short: short || ref, ...(commit ? { commit } : {}) };
  }
  return undefined;
}

/** `git rev-list --left-right --count <upstream>...HEAD`: commits to pull, then to push. */
export function parseCounts(out: string): { ahead: number; behind: number } | undefined {
  const [behind, ahead] = out.trim().split(/\s+/).map(Number);
  if (
    behind === undefined ||
    ahead === undefined ||
    !Number.isInteger(behind) ||
    !Number.isInteger(ahead)
  ) {
    return undefined;
  }
  return { ahead, behind };
}

interface Place {
  readonly folder: string;
  readonly head: string;
  readonly branch?: string;
  readonly upstream?: UpstreamRef;
  readonly status: PushStatus;
}

/** Where the folder's repo stands, or why there's nothing to show. */
async function placeOf(folder: string | undefined): Promise<Place | NoHistoryReason> {
  if (folder === undefined) return 'unknown';
  if (!(await isFolder(folder))) return 'gone';
  if ((await gitMaybe(folder, ['rev-parse', '--show-toplevel'])) === undefined) return 'not-git';
  const head = (
    await gitMaybe(folder, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'])
  )?.trim();
  if (!head) return 'empty';
  const fetchedAt = await lastFetch(folder);
  const fetched = fetchedAt === undefined ? {} : { fetchedAt };
  const branch = await currentBranch(folder);
  if (branch === undefined) return { folder, head, status: { kind: 'detached', ...fetched } };
  const upstream = await upstreamOf(folder, branch);
  let state: Upstream = { kind: 'none' };
  if (upstream === undefined) {
    // Not published: count what a first push would send, the commits no remote branch has.
    const remotes = (await gitMaybe(folder, ['remote']))?.trim();
    const unpushed = remotes
      ? Number(
          (await gitMaybe(folder, ['rev-list', '--count', 'HEAD', '--not', '--remotes']))?.trim(),
        )
      : NaN;
    if (Number.isInteger(unpushed)) state = { kind: 'none', unpushed };
  } else {
    const counts =
      upstream.commit === undefined
        ? undefined
        : parseCounts(
            await git(folder, [
              'rev-list',
              '--left-right',
              '--count',
              '--end-of-options',
              `${upstream.ref}...HEAD`,
            ]),
          );
    state =
      counts === undefined
        ? { kind: 'gone', name: upstream.short }
        : { kind: 'tracking', name: upstream.short, ...counts };
  }
  return {
    folder,
    head,
    branch,
    ...(upstream === undefined ? {} : { upstream }),
    status: { kind: 'branch', branch, upstream: state, ...fetched },
  };
}

/** A decoration, `%D` with `--decorate=full`: `HEAD -> refs/heads/main, refs/remotes/origin/main, tag: refs/tags/v1`. */
export function parseRefs(decoration: string): CommitRef[] {
  const refs: CommitRef[] = [];
  for (const part of decoration.split(', ')) {
    const name = part.replace(/^HEAD -> /, '').replace(/^tag: /, '');
    if (name.startsWith('refs/heads/')) refs.push({ name, kind: 'branch' });
    else if (name.startsWith('refs/tags/')) refs.push({ name, kind: 'tag' });
    // A remote's `HEAD` only names its default branch, which is listed too.
    else if (name.startsWith('refs/remotes/') && !name.endsWith('/HEAD')) {
      refs.push({ name, kind: 'remote' });
    }
  }
  return refs;
}

const FIELD = '\x1f';
const LOG_FORMAT = ['%H', '%P', '%an', '%at', '%D', '%B'].join('%x1f');

/** `git log -z` with `LOG_FORMAT`: commits apart by NUL, fields by US; the message last, as it may hold anything. */
export function parseLog(out: string): Commit[] {
  const commits: Commit[] = [];
  for (const record of out.split('\0')) {
    const fields = record.replace(/^\n/, '').split(FIELD);
    const [hash = '', parents = '', author = '', time = '', decoration = ''] = fields;
    if (!isCommitHash(hash)) continue;
    const message = fields.slice(5).join(FIELD).trimEnd();
    commits.push({
      hash,
      parents: parents === '' ? [] : parents.split(' '),
      author,
      time: Number(time) || 0,
      subject: (message.split('\n', 1)[0] ?? '').trim(),
      message: message.slice(0, COMMIT_MESSAGE_CAP),
      refs: parseRefs(decoration),
    });
  }
  return commits;
}

const LETTERS = new Set(['M', 'A', 'D', 'R', 'C', 'T']);

/**
 * `git diff-tree -r -z -M --raw` (trial 2026-12-06): `:<old mode> <new mode> <old> <new> <status>`, then the path,
 * and a rename's or copy's new path after its old one. Mode 160000 is a submodule. Sorted by path.
 */
export function parseDiffTree(out: string): CommitFile[] {
  const records = out.split('\0');
  const files: CommitFile[] = [];
  for (let i = 0; i < records.length; i++) {
    const record = records[i] ?? '';
    if (!record.startsWith(':')) continue;
    const [oldMode = '', newMode = '', , , status = ''] = record.slice(1).split(' ');
    const code = status[0] ?? 'M';
    const letter = (LETTERS.has(code) ? code : 'M') as CommitFile['letter'];
    const first = records[++i] ?? '';
    const pair = letter === 'R' || letter === 'C';
    const path = pair ? (records[++i] ?? '') : first;
    files.push({
      letter,
      path,
      ...(pair ? { oldPath: first } : {}),
      ...(oldMode === '160000' || newMode === '160000' ? { submodule: true as const } : {}),
    });
  }
  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** Commit files lists remembered per session: the ones opened lately. */
const OPEN_COMMITS_KEPT = 20;

interface Last {
  readonly folder: string;
  readonly commits: Map<string, Commit>;
  readonly files: Map<string, Map<string, CommitFile>>;
}

/**
 * Reads sessions' history for the window. It remembers each session's last history and the commits opened in it,
 * so a commit's files and sides are only ever read for rows the window was shown (ADR 0013, amended).
 */
export class HistoryReader {
  readonly #folderOf: (sessionId: string) => string | undefined;
  readonly #last = new Map<string, Last>();

  /** `folderOf` gives a session's own folder, or undefined for a session Canopy doesn't know. */
  constructor(folderOf: (sessionId: string) => string | undefined) {
    this.#folderOf = folderOf;
  }

  async pushStatus(sessionId: string): Promise<PushStatus> {
    const place = await placeOf(this.#folderOf(sessionId));
    return typeof place === 'string' ? { kind: 'none', reason: place } : place.status;
  }

  /** The newest `limit` commits of VS Code's *Auto* refs: `HEAD`, its upstream, and the base branch. */
  async read(sessionId: string, limit: number): Promise<History> {
    const place = await placeOf(this.#folderOf(sessionId));
    if (typeof place === 'string') {
      this.#last.delete(sessionId);
      return { kind: 'none', reason: place };
    }
    const count = Math.max(1, Math.min(HISTORY_CAP, Math.floor(limit) || 1));
    const current = place.branch === undefined ? undefined : `refs/heads/${place.branch}`;
    const upstream =
      place.upstream?.commit === undefined
        ? undefined
        : { ref: place.upstream.ref, commit: place.upstream.commit };
    const base = (await defaultBase(place.folder))?.ref;
    const baseRef =
      base !== undefined && base !== 'HEAD' && base !== current && base !== upstream?.ref
        ? base
        : undefined;
    const revs = ['HEAD', ...(upstream ? [upstream.ref] : []), ...(baseRef ? [baseRef] : [])];
    const out = await git(place.folder, [
      'log',
      '-z',
      '--topo-order',
      '--decorate=full',
      `--format=${LOG_FORMAT}`,
      `--max-count=${String(count + 1)}`,
      '--end-of-options',
      ...revs,
      '--',
    ]);
    const all = parseLog(out);
    const commits = all.slice(0, count);
    const mergeBase =
      upstream !== undefined && upstream.commit !== place.head
        ? (
            await gitMaybe(place.folder, ['merge-base', '--end-of-options', 'HEAD', upstream.ref])
          )?.trim()
        : undefined;

    const previous = this.#last.get(sessionId);
    this.#last.set(sessionId, {
      folder: place.folder,
      commits: new Map(commits.map((c) => [c.hash, c])),
      // Opened commits stay open across reads: a commit's files never change.
      files:
        previous?.folder === place.folder
          ? previous.files
          : new Map<string, Map<string, CommitFile>>(),
    });
    return {
      kind: 'listed',
      commits,
      more: all.length > count,
      head: place.head,
      ...(current === undefined ? {} : { current }),
      ...(upstream === undefined ? {} : { upstream }),
      ...(baseRef === undefined ? {} : { base: baseRef }),
      ...(mergeBase ? { mergeBase } : {}),
      status: place.status,
    };
  }

  /** A listed commit's changed files against its first parent (a root commit's, against nothing). */
  async files(sessionId: string, hash: string): Promise<CommitFiles> {
    const last = this.#last.get(sessionId);
    const commit = isCommitHash(hash) ? last?.commits.get(hash) : undefined;
    if (last === undefined || commit === undefined) return { kind: 'none', reason: 'stale' };
    const parent = commit.parents[0];
    let out: string;
    try {
      out = await git(last.folder, [
        'diff-tree',
        '-r',
        '-z',
        '-M',
        '--raw',
        '--no-commit-id',
        ...(parent === undefined ? ['--root', hash] : [parent, hash]),
      ]);
    } catch {
      return { kind: 'none', reason: 'stale' };
    }
    const all = parseDiffTree(out);
    const files = all.slice(0, CHANGE_LIST_CAP);
    last.files.delete(hash);
    last.files.set(hash, new Map(files.map((file) => [file.path, file])));
    while (last.files.size > OPEN_COMMITS_KEPT) {
      const oldest = last.files.keys().next().value;
      if (oldest === undefined) break;
      last.files.delete(oldest);
    }
    return { kind: 'listed', files, more: all.length - files.length };
  }

  /** A file's two sides in a commit: its first parent's and its own. */
  async diff(request: CommitDiffRequest): Promise<FileDiff> {
    const last = this.#last.get(request.sessionId);
    const commit = last?.commits.get(request.hash);
    const file = last?.files.get(request.hash)?.get(request.path);
    if (last === undefined || commit === undefined || file === undefined) {
      return { kind: 'none', reason: 'stale' };
    }
    if (file.submodule === true) return { kind: 'none', reason: 'submodule' };
    if (
      !isSafeRelativePath(file.path) ||
      (file.oldPath !== undefined && !isSafeRelativePath(file.oldPath))
    ) {
      return { kind: 'none', reason: 'stale' };
    }
    const parent = commit.parents[0];
    const old = file.oldPath ?? file.path;
    try {
      const sides: [Side, Side] = await Promise.all([
        file.letter === 'A' || parent === undefined ? EMPTY : blob(last.folder, `${parent}:${old}`),
        file.letter === 'D' ? EMPTY : blob(last.folder, `${commit.hash}:${file.path}`),
      ]);
      return diffOf(...sides);
    } catch {
      return { kind: 'none', reason: 'stale' };
    }
  }

  /** Drops a session's last history (its row was removed). */
  forget(sessionId: string): void {
    this.#last.delete(sessionId);
  }
}
