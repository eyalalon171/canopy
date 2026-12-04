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
  WorktreeOptions,
} from '../shared/api';
import { currentBranch } from './git';
import type { RepoStore } from './repo-store';
import {
  checkName,
  createWorktree,
  defaultBase,
  listWorktrees,
  resolveRepo,
  suggestName,
} from './worktrees';

/** Adds the repo `folder` is in — a worktree's repo, for a worktree — and says what happened when it's not obvious. */
export async function addFromFolder(store: RepoStore, folder: string): Promise<PickRepoResult> {
  const resolved = await resolveRepo(folder);
  if (resolved === undefined) {
    return { kind: 'refused', reason: `${basename(folder)} isn't a git repository.` };
  }
  const added = await store.add(resolved.repo);
  // As saved: a repo listed already keeps its own choice.
  const repo = (await store.get(resolved.repo.path)) ?? { ...resolved.repo, worktrees: 'ask' };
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
): Promise<WorktreeOptions | undefined> {
  const repo = await usableRepo(store, repoPath);
  if (repo === undefined) return undefined;
  const [worktrees, base, suggestedName] = await Promise.all([
    listWorktrees(repo.path),
    defaultBase(repo.path),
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
