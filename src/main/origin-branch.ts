/**
 * A new branch whose name `origin` already has, as last fetched (sprint 5.24, P10): the check a session's start makes
 * (`asks/start-session.ts`) and, since T5-82, *Start* from *Plans* (`plans/start-ipc.ts`). Canopy fetches nothing: it
 * reads `refs/remotes/origin/*`. A merged copy can be deleted by the user's own leased `git push --delete`, on a tick
 * the user turns on; otherwise the start takes the next free name.
 */
import type { GitRun } from './asks/remove-worktree';

export interface OriginWorld {
  /** Why `name` can't be a new worktree's branch, or `folder` its folder, or undefined when they can. */
  checkName(repoPath: string, name: string, folder: string): Promise<string | undefined>;
  /** `git -C <folder> <args>`; without it, nothing on `origin` is looked at. */
  git?(folder: string, args: readonly string[]): Promise<GitRun>;
}

/** The copy of a branch the last fetch left on `origin`, and whether `origin`'s default branch has it. */
export interface OriginCopy {
  readonly sha: string;
  readonly merged: boolean;
}

/** A commit as git names it, or undefined. */
async function commitOf(
  world: OriginWorld,
  repoPath: string,
  ref: string,
): Promise<string | undefined> {
  const out = await world.git?.(repoPath, [
    'rev-parse',
    '--verify',
    '--quiet',
    '--end-of-options',
    `${ref}^{commit}`,
  ]);
  const sha = out?.ok === true ? out.out.trim() : '';
  return sha === '' ? undefined : sha;
}

/**
 * The copy of `branch` the last fetch left on `origin`, and whether it is merged: in `origin/<default>`
 * (`origin/HEAD`, else `origin/main`, else `origin/master`). Undefined when there is none, or no `git` to ask.
 */
export async function originCopy(
  world: OriginWorld,
  repoPath: string,
  branch: string,
): Promise<OriginCopy | undefined> {
  const sha = await commitOf(world, repoPath, `refs/remotes/origin/${branch}`);
  if (sha === undefined) return undefined;
  for (const ref of [
    'refs/remotes/origin/HEAD',
    'refs/remotes/origin/main',
    'refs/remotes/origin/master',
  ]) {
    const base = await commitOf(world, repoPath, ref);
    if (base === undefined) continue;
    const merged = await world.git?.(repoPath, ['merge-base', '--is-ancestor', sha, base]);
    return { sha, merged: merged?.ok === true };
  }
  return { sha, merged: false };
}

/** How many names after `branch` `nextFree` tries, `-2` to `-101`, before it gives up (T5-82). */
export const NEXT_FREE_TRIES = 100;

/**
 * The next free name after `branch`: `<branch>-2`, then `-3` …, free here and on `origin` as last fetched. `folder` is
 * the new worktree's, the same for every name. Throws, with git's or the folder's reason, when no name can be free
 * (T5-82): at once when two names in a row are refused for the same reason, which then names neither (the folder is
 * taken, say), and otherwise after `NEXT_FREE_TRIES` names. Before T5-82 a taken folder looped forever.
 */
export async function nextFree(
  world: OriginWorld,
  repoPath: string,
  branch: string,
  folder: string,
): Promise<string> {
  let last: string | undefined;
  for (let n = 2; n < 2 + NEXT_FREE_TRIES; n++) {
    const name = `${branch}-${String(n)}`;
    const refused = await world.checkName(repoPath, name, folder);
    if (refused !== undefined) {
      if (refused === last) throw new Error(`No name after ${branch} can be used: ${refused}`);
      last = refused;
      continue;
    }
    last = undefined;
    if ((await commitOf(world, repoPath, `refs/remotes/origin/${name}`)) !== undefined) continue;
    return name;
  }
  throw new Error(
    `No name after ${branch} is free: ${branch}-2 to ${branch}-${String(1 + NEXT_FREE_TRIES)} are all taken, here or on origin.`,
  );
}

/** What a start shows when `origin` has its branch: the line, and for a merged copy the tick's label. */
export interface OriginClash {
  readonly copy: OriginCopy;
  /** The name the start takes unless a merged copy is deleted: the next free one. */
  readonly fallback: string;
  readonly line: string;
  /** The tick that deletes a merged copy, off unless the user ticks it. */
  readonly tick?: string;
}

/** The clash a new `branch` in `folder` meets on `origin`, or undefined when `origin` hasn't got it. */
export async function originClash(
  world: OriginWorld,
  repoPath: string,
  branch: string,
  folder: string,
): Promise<OriginClash | undefined> {
  const copy = await originCopy(world, repoPath, branch);
  if (copy === undefined) return undefined;
  const fallback = await nextFree(world, repoPath, branch, folder);
  const at = copy.sha.slice(0, 7);
  return copy.merged
    ? {
        copy,
        fallback,
        line: `origin has ${branch} already, merged (at ${at}): ticked below, that copy is deleted and the session starts on ${branch}; unticked, on ${fallback}.`,
        tick: `Also delete its copy on origin with git push --delete (merged, at ${at})`,
      }
    : {
        copy,
        fallback,
        line: `origin has ${branch} already, with commits not merged (at ${at}): the session starts on ${fallback}.`,
      };
}
