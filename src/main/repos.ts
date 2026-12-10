/**
 * What the window may do with repos and their worktrees (sprint 1.4), checked in main: every call names a repo the
 * user added, and every folder a session starts in is that repo's own or one of its worktrees (ADR 0007).
 */
import { basename } from 'node:path';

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
import type { WorktreeListing } from './worktree-sessions';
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
  return {
    worktrees: worktrees
      .filter((w) => !w.main && !w.bare)
      .map((w) => ({
        path: w.path,
        name: basename(w.path),
        branch: w.branch,
        ...(w.missing ? { missing: true as const } : {}),
      })),
    ...(base === undefined ? {} : { base }),
    suggestedName,
  };
}

/**
 * The repo's linked worktrees with their marks (sprint 2.4, P8), in git's order, then added ones git no longer lists
 * (shown as gone). A dismissed mark lasts only while git lists its worktree, so one made later at the same path is
 * new again (T1-15). New ones are added first when the repo is set to add found worktrees at once. Reads git only:
 * nothing is fetched or changed in the repo. `observe` is told what git listed and what was added at once (sprint
 * 5.14, P4), for the session each added worktree gets.
 */
export async function repoWorktrees(
  store: RepoStore,
  repoPath: string,
  observe?: (listing: WorktreeListing) => void,
): Promise<RepoWorktree[] | undefined> {
  const repo = await usableRepo(store, repoPath);
  if (repo === undefined) return undefined;
  const listed = (await listWorktrees(repo.path)).filter((w) => !w.main && !w.bare);
  let marks = store.marks(repo.path);
  if (marks === undefined) return undefined;
  // A failed listing throws above, so an empty one really is git's: nothing is forgotten on a git error.
  const forgotten = marks.dismissed.filter((path) => !listed.some((w) => w.path === path));
  if (forgotten.length > 0) {
    await store.unmark(repo.path, forgotten);
    marks = store.marks(repo.path) ?? marks;
  }
  let found: string[] = [];
  if (repo.found === 'add') {
    const known = new Set([...marks.added, ...marks.dismissed]);
    found = listed.filter((w) => !w.missing && !known.has(w.path)).map((w) => w.path);
    if (found.length > 0) {
      await store.mark(repo.path, found, 'added');
      marks = store.marks(repo.path) ?? marks;
    }
  }
  observe?.({ listed: listed.map((w) => w.path), added: found });
  const { added, dismissed } = marks;
  const markOf = (path: string): RepoWorktree['mark'] =>
    added.includes(path) ? 'added' : dismissed.includes(path) ? 'dismissed' : 'new';
  const inGit = listed.map((w): RepoWorktree => ({
    path: w.path,
    name: basename(w.path),
    branch: w.branch,
    ...(w.missing ? { missing: true as const } : {}),
    mark: markOf(w.path),
  }));
  const notInGit = added
    .filter((path) => !listed.some((w) => w.path === path))
    .map((path): RepoWorktree => ({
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
  const isWorktree = listed.some((w) => w.path === path && !w.main && !w.bare);
  const wasAdded = store.marks(repo.path)?.added.includes(path) === true;
  if (!isWorktree && !(wasAdded && mark === 'dismissed')) return false;
  if (!isWorktree) return store.unmark(repo.path, [path]);
  return store.mark(repo.path, [path], mark);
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
    const listed =
      repo.missing !== true &&
      (await listWorktrees(repo.path).catch(() => [])).some(
        (w) => w.path === group && !w.main && !w.bare,
      );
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

/** The folder a session may start in: the listed repo's own (the default) or one of its worktrees that's there. */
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
  if (folder !== repo.path) {
    const worktrees = await listWorktrees(repo.path).catch(() => []);
    const worktree = worktrees.find((w) => w.path === folder && !w.main && !w.bare);
    if (worktree === undefined) {
      return { kind: 'refused', reason: `${basename(folder)} isn't a worktree of ${repo.name}.` };
    }
    if (worktree.missing) return { kind: 'refused', reason: `${basename(folder)} is gone.` };
  }
  return { kind: 'ok', folder, branch: await currentBranch(folder) };
}
