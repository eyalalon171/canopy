/**
 * What the window may do with repos and their worktrees (sprint 1.4), checked in main: every call names a repo the
 * user added, and every folder a session starts in is that repo's own or one of its worktrees (ADR 0007).
 */
import { realpath } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import type {
  CreateWorktreeRequest,
  CreateWorktreeResult,
  PickRepoResult,
  Repo,
  RepoWorktree,
  WorktreeBaseRule,
  WorktreeChoice,
  WorktreeOptions,
} from '../shared/api';
import { currentBranch } from './git';
import type { RepoStore, WorktreeMark } from './repo-store';
import {
  checkName,
  baseFor,
  createWorktree,
  listWorktrees,
  resolveRepo,
  suggestName,
} from './worktrees';

/**
 * Adds the repo `folder` is in — a worktree's repo, for a worktree — and says what happened when it's not obvious. A
 * new repo starts with `choice`, Settings' default for new repos (sprint 2.4, P4).
 */
export async function addFromFolder(
  store: RepoStore,
  folder: string,
  choice: WorktreeChoice = 'ask',
): Promise<PickRepoResult> {
  const resolved = await resolveRepo(folder);
  if (resolved === undefined) {
    return { kind: 'refused', reason: `${basename(folder)} isn't a git repository.` };
  }
  const added = await store.add(resolved.repo, choice);
  // As saved: a repo listed already keeps its own choice.
  const repo = (await store.get(resolved.repo.path)) ?? {
    ...resolved.repo,
    worktrees: choice,
    found: 'show' as const,
    collapsed: false,
    collapsedGroups: [],
    plan: { kind: 'none' as const },
  };
  const worktree = resolved.worktree === undefined ? undefined : basename(resolved.worktree);
  let note: string | undefined;
  if (worktree !== undefined && added) {
    note = `Added ${repo.name}; ${worktree} is one of its worktrees.`;
  } else if (worktree !== undefined) {
    note = `${worktree} is a worktree of ${repo.name}, which is already in the list.`;
  } else if (!added) {
    note = `${repo.name} is already in the list.`;
  }
  return note === undefined ? { kind: 'picked', repo } : { kind: 'picked', repo, note };
}

/**
 * `path` as the disk has it, links followed (T5-85): git spells every worktree by its real path, so a repo listed
 * through a linked folder (macOS's `/var` is a link to `/private/var`) has worktrees whose paths never equal the ones
 * Canopy made or marked from the repo's own spelling. A path that's gone keeps its name under its nearest parent
 * that's there, resolved, as git still spells a worktree removed by hand.
 */
export async function realPath(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch {
    const parent = dirname(path);
    return parent === path ? path : join(await realPath(parent), basename(path));
  }
}

/** `realPath`, remembered for one call's comparisons. */
function realPaths(): (path: string) => Promise<string> {
  const known = new Map<string, Promise<string>>();
  return (path) => {
    let real = known.get(path);
    if (real === undefined) {
      real = realPath(path);
      known.set(path, real);
    }
    return real;
  };
}

/** The first of `items` whose path is `path` on disk, comparing real paths (T5-85). */
async function findByPath<T>(
  items: readonly T[],
  path: string,
  pathOf: (item: T) => string,
  real: (path: string) => Promise<string> = realPaths(),
): Promise<T | undefined> {
  const wanted = await real(path);
  for (const item of items) if ((await real(pathOf(item))) === wanted) return item;
  return undefined;
}

/**
 * The entries of `items` (sessions, by their folder) whose folder is `folder` on disk (T5-85): git spells a worktree by
 * its real path, a session keeps the folder it was started in, which for a repo listed through a link isn't that.
 */
export async function inFolder<T extends { readonly folder: string }>(
  items: readonly T[],
  folder: string,
): Promise<T[]> {
  const real = realPaths();
  const wanted = await real(folder);
  const out: T[] = [];
  for (const item of items) if ((await real(item.folder)) === wanted) out.push(item);
  return out;
}

/** Forgets a removed worktree's marks, however each spells its folder (T5-85). */
export async function forgetWorktree(
  store: RepoStore,
  repoPath: string,
  folder: string,
): Promise<boolean> {
  const marks = store.marks(repoPath);
  if (marks === undefined) return false;
  const real = realPaths();
  const wanted = await real(folder);
  const marked: string[] = [folder];
  for (const path of [...marks.added, ...marks.dismissed])
    if (path !== folder && (await real(path)) === wanted) marked.push(path);
  return store.unmark(repoPath, marked);
}

/**
 * Adds a worktree a session starts in to the sidebar (sprint 2.4, P8), and answers the folder as its row spells it, for
 * the session to start in (T5-92). A row matches its sessions by their folder's text, and the window can't resolve
 * links: in a repo listed through a link, git's spelling of a worktree isn't the one Canopy made it by. A folder
 * already marked, by either spelling, keeps its mark's spelling, so it holds one mark and its sessions one row.
 */
export async function addWorktreeRow(
  store: RepoStore,
  repoPath: string,
  folder: string,
): Promise<string> {
  const row = (await markedSpelling(store, repoPath, folder)) ?? folder;
  await store.mark(repoPath, [row], 'added');
  return row;
}

/** The spelling `folder` is marked by in the repo, added or dismissed, matched by real path; undefined if unmarked. */
async function markedSpelling(
  store: RepoStore,
  repoPath: string,
  folder: string,
  real: (path: string) => Promise<string> = realPaths(),
): Promise<string | undefined> {
  const marks = store.marks(repoPath);
  return findByPath([...(marks?.added ?? []), ...(marks?.dismissed ?? [])], folder, (p) => p, real);
}

/** A listed repo whose folder is there, or undefined. */
async function usableRepo(store: RepoStore, repoPath: string): Promise<Repo | undefined> {
  const repo = await store.get(repoPath);
  return repo === undefined || repo.missing === true ? undefined : repo;
}

export async function worktreeOptions(
  store: RepoStore,
  repoPath: string,
  rule: WorktreeBaseRule = 'default-branch',
): Promise<WorktreeOptions | undefined> {
  const repo = await usableRepo(store, repoPath);
  if (repo === undefined) return undefined;
  const [worktrees, base, suggestedName] = await Promise.all([
    listWorktrees(repo.path),
    baseFor(repo.path, rule),
    suggestName(repo.path),
  ]);
  // T5-94: each in the spelling its row has, so a session *New session* starts in one joins that row, and the dialog
  // sees the sessions running there.
  const real = realPaths();
  const linked = worktrees.filter((w) => !w.main && !w.bare);
  const paths = await Promise.all(
    linked.map(async (w) => (await markedSpelling(store, repo.path, w.path, real)) ?? w.path),
  );
  return {
    worktrees: linked.map((w, i) => {
      const path = paths[i] ?? w.path;
      return {
        path,
        name: basename(path),
        branch: w.branch,
        ...(w.missing ? { missing: true as const } : {}),
      };
    }),
    ...(base === undefined ? {} : { base }),
    suggestedName,
  };
}

/**
 * The repo's linked worktrees with their marks (sprint 2.4, P8), in git's order, then added ones git no longer lists
 * (shown as gone). A dismissed mark lasts only while git lists its worktree, so one made later at the same path is
 * new again (T1-15). New ones are added first when the repo is set to add found worktrees at once. Reads git only:
 * nothing is fetched or changed in the repo. A worktree added gets no session (sprint 5.22, P5).
 */
export async function repoWorktrees(
  store: RepoStore,
  repoPath: string,
): Promise<RepoWorktree[] | undefined> {
  const repo = await usableRepo(store, repoPath);
  if (repo === undefined) return undefined;
  const listed = (await listWorktrees(repo.path)).filter((w) => !w.main && !w.bare);
  let marks = store.marks(repo.path);
  if (marks === undefined) return undefined;
  // Marks keep the spelling Canopy made or the window sent, git its real one: they match by real path (T5-85).
  const real = realPaths();
  const listedReal = new Set(await Promise.all(listed.map((w) => real(w.path))));
  const notListed = async (paths: readonly string[]) => {
    const out: string[] = [];
    for (const path of paths) if (!listedReal.has(await real(path))) out.push(path);
    return out;
  };
  // A failed listing throws above, so an empty one really is git's: nothing is forgotten on a git error.
  const forgotten = await notListed(marks.dismissed);
  if (forgotten.length > 0) {
    await store.unmark(repo.path, forgotten);
    marks = store.marks(repo.path) ?? marks;
  }
  if (repo.found === 'add') {
    const known = new Set(await Promise.all([...marks.added, ...marks.dismissed].map(real)));
    const found: string[] = [];
    for (const w of listed) if (!w.missing && !known.has(await real(w.path))) found.push(w.path);
    if (found.length > 0) {
      await store.mark(repo.path, found, 'added');
      marks = store.marks(repo.path) ?? marks;
    }
  }
  const { added, dismissed } = marks;
  const inGit: RepoWorktree[] = [];
  for (const w of listed) {
    const wasAdded = await findByPath(added, w.path, (p) => p, real);
    const wasDismissed =
      wasAdded === undefined ? await findByPath(dismissed, w.path, (p) => p, real) : undefined;
    // A marked one keeps its mark's spelling, the folder its sessions were started in, so they show in its row.
    const path = wasAdded ?? wasDismissed ?? w.path;
    inGit.push({
      path,
      name: basename(path),
      branch: w.branch,
      ...(w.missing ? { missing: true as const } : {}),
      mark: wasAdded !== undefined ? 'added' : wasDismissed !== undefined ? 'dismissed' : 'new',
    });
  }
  const notInGit = (await notListed(added)).map((path): RepoWorktree => ({
    path,
    name: basename(path),
    branch: undefined,
    missing: true,
    mark: 'added',
  }));
  return [...inGit, ...notInGit];
}

/**
 * Adds one of the repo's worktrees to the sidebar, or dismisses it. Only a folder git lists as one of the repo's
 * linked worktrees can be marked, or an added one that's gone, so the window can't plant other paths. Dismissing an
 * added one git no longer lists forgets it, as `repoWorktrees` would (T1-15).
 */
export async function markWorktree(
  store: RepoStore,
  repoPath: string,
  path: string,
  mark: WorktreeMark,
): Promise<boolean> {
  const repo = await usableRepo(store, repoPath);
  if (repo === undefined) return false;
  const listed = await listWorktrees(repo.path).catch(() => []);
  const real = realPaths();
  const linked = listed.filter((w) => !w.main && !w.bare);
  const isWorktree = (await findByPath(linked, path, (w) => w.path, real)) !== undefined;
  const marks = store.marks(repo.path);
  // The spelling the folder is marked by already, if any, so one folder never holds two marks (T5-85).
  const marked = await findByPath(
    [...(marks?.added ?? []), ...(marks?.dismissed ?? [])],
    path,
    (p) => p,
    real,
  );
  const wasAdded = marked !== undefined && marks?.added.includes(marked) === true;
  if (!isWorktree && !(wasAdded && mark === 'dismissed')) return false;
  if (!isWorktree) return store.unmark(repo.path, [marked ?? path]);
  return store.mark(repo.path, [marked ?? path], mark);
}

/**
 * Collapses or expands a repo or one of its folders' sessions (P13). A group is the repo's own folder, or a worktree
 * git lists or the user added: only a folder the sidebar can show is remembered.
 */
export async function setCollapsed(
  store: RepoStore,
  repoPath: string,
  collapsed: boolean,
  group?: string,
): Promise<boolean> {
  const repo = await store.get(repoPath);
  if (repo === undefined) return false;
  if (group !== undefined && collapsed && group !== repo.path) {
    const added = store.marks(repo.path)?.added.includes(group) === true;
    const linked =
      repo.missing === true
        ? []
        : (await listWorktrees(repo.path).catch(() => [])).filter((w) => !w.main && !w.bare);
    const listed = (await findByPath(linked, group, (w) => w.path)) !== undefined;
    if (!added && !listed) return false;
  }
  return store.setCollapsed(repo.path, collapsed, group);
}

export async function checkWorktreeName(
  store: RepoStore,
  repoPath: string,
  name: string,
): Promise<string | undefined> {
  const repo = await usableRepo(store, repoPath);
  if (repo === undefined) return 'The repo is no longer in the list.';
  return checkName(repo.path, name);
}

const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

export function isCreateWorktreeRequest(value: unknown): value is CreateWorktreeRequest {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['repoPath'] === 'string' &&
    typeof v['name'] === 'string' &&
    v['name'].length <= 200 &&
    typeof v['baseCommit'] === 'string' &&
    COMMIT.test(v['baseCommit'])
  );
}

export async function createWorktreeFor(
  store: RepoStore,
  request: CreateWorktreeRequest,
): Promise<CreateWorktreeResult> {
  const repo = await usableRepo(store, request.repoPath);
  if (repo === undefined) return { kind: 'refused', reason: 'The repo is no longer in the list.' };
  const result = await createWorktree(repo.path, request.name, request.baseCommit);
  if (result.kind === 'refused') return result;
  // Canopy made it for a session: it's added at once (sprint 2.4, P8).
  await store.mark(repo.path, [result.path], 'added');
  return {
    kind: 'created',
    worktree: { path: result.path, name: basename(result.path), branch: result.branch },
  };
}

export type SessionFolder =
  | { readonly kind: 'ok'; readonly folder: string; readonly branch: string | undefined }
  | { readonly kind: 'refused'; readonly reason: string };

/**
 * The folder a session may start in: the listed repo's own (the default) or one of its worktrees that's there. A
 * folder is matched by its real path (T5-85): the repo's own comes back as listed, a worktree as given, which is how
 * the sidebar's row spells it.
 */
export async function sessionFolder(
  store: RepoStore,
  repoPath: string,
  folder: string = repoPath,
): Promise<SessionFolder> {
  const repo = await usableRepo(store, repoPath);
  if (repo === undefined) {
    return {
      kind: 'refused',
      reason: `${basename(repoPath)} isn't in the list, or its folder is gone.`,
    };
  }
  // The repo's own folder however it's spelled, as its listing does (T5-85).
  const own = folder === repo.path || (await realPath(folder)) === (await realPath(repo.path));
  if (!own) {
    const worktrees = await listWorktrees(repo.path).catch(() => []);
    const linked = worktrees.filter((w) => !w.main && !w.bare);
    const worktree = await findByPath(linked, folder, (w) => w.path);
    if (worktree === undefined) {
      return { kind: 'refused', reason: `${basename(folder)} isn't a worktree of ${repo.name}.` };
    }
    if (worktree.missing) return { kind: 'refused', reason: `${basename(folder)} is gone.` };
  }
  const place = own ? repo.path : folder;
  return { kind: 'ok', folder: place, branch: await currentBranch(place) };
}
