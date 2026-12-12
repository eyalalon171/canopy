/**
 * What a worktree Canopy has just made gets before anything starts in it (T5-45, ADR 0009 amended 2026-12-12): links
 * to the repo folder's local, untracked config, and a check that it is clean and on its branch.
 *
 * - **Linked, never copied or read:** the repo folder's `.claude/settings.local.json` (Claude Code's local permission
 *   settings) and each `.env*` file at its top, so a worktree's session runs with the same local settings, from one
 *   source of truth. Only a regular file is linked, by its absolute path, and only where git ignores that path in the
 *   new worktree and nothing is there yet: a link never makes the tree dirty, and never replaces anything. Removal
 *   (ADR 0005) already counts a link back into the repo's own folder as safe.
 * - **Checked:** `git status` lists nothing and the branch checked out is the one asked for. A repo's own
 *   `post-checkout` hook, say, could leave files behind; a session started there could commit them.
 */
import { lstat, mkdir, readdir, symlink } from 'node:fs/promises';
import { join } from 'node:path';

import { git, gitExit } from './git';

/** The local files linked from the repo's folder, relative to it: Claude Code's local settings, and `.env*` (below). */
export const LOCAL_SETTINGS = '.claude/settings.local.json';

async function isRegularFile(path: string): Promise<boolean> {
  try {
    return (await lstat(path)).isFile();
  } catch {
    return false;
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

/** The local files `repoPath` has to link, relative to it: regular files only, never a link or a folder. */
export async function localFiles(repoPath: string): Promise<string[]> {
  const names = await readdir(repoPath).catch(() => [] as string[]);
  const candidates = [LOCAL_SETTINGS, ...names.filter((name) => name.startsWith('.env')).sort()];
  const files: string[] = [];
  for (const relative of candidates) {
    if (await isRegularFile(join(repoPath, relative))) files.push(relative);
  }
  return files;
}

/** Whether git ignores `relative` in `folder`: `check-ignore` exits 0 for an ignored path, 1 for one it isn't. */
async function ignored(folder: string, relative: string): Promise<boolean> {
  return (await gitExit(folder, ['check-ignore', '-q', '--', relative])).code === 0;
}

/**
 * Links each of the repo folder's local files into the new worktree at `folder`, where git ignores it and nothing is
 * there: the paths linked, relative. Anything else is left out, quietly: a tracked `.env.example`, a file the repo
 * doesn't ignore, a `.claude` that isn't a folder.
 */
export async function linkLocalFiles(repoPath: string, folder: string): Promise<string[]> {
  const linked: string[] = [];
  for (const relative of await localFiles(repoPath)) {
    const target = join(folder, relative);
    if ((await exists(target)) || !(await ignored(folder, relative))) continue;
    if (relative === LOCAL_SETTINGS) {
      const claude = join(folder, '.claude');
      if (await exists(claude)) {
        if (!(await lstat(claude)).isDirectory()) continue;
      } else {
        await mkdir(claude);
      }
    }
    try {
      // Fails, with nothing changed, if anything appeared at the path since the check.
      await symlink(join(repoPath, relative), target);
      linked.push(relative);
    } catch {
      // Left out, as above.
    }
  }
  return linked;
}

/** Why the new worktree at `folder` isn't ready for a session, or undefined: it is clean and on `branch`. */
export async function checkNewWorktree(
  folder: string,
  branch: string,
): Promise<string | undefined> {
  const current = (await git(folder, ['branch', '--show-current'])).trim();
  if (current !== branch)
    return `it is on ${current === '' ? 'no branch' : current}, not ${branch}`;
  const status = (await git(folder, ['status', '--porcelain'])).split('\n').filter((l) => l !== '');
  if (status.length === 0) return undefined;
  const shown = status.slice(0, 5).map((l) => l.slice(3));
  const more = status.length > 5 ? ` and ${String(status.length - 5)} more` : '';
  return `it isn’t clean: ${shown.join(', ')}${more}`;
}

/**
 * Links the local files into the worktree just made at `folder`, then checks it: undefined when it is ready, else why
 * not, in a sentence naming the folder, which is left as it is.
 */
export async function readyNewWorktree(
  repoPath: string,
  folder: string,
  branch: string,
): Promise<string | undefined> {
  try {
    await linkLocalFiles(repoPath, folder);
    const problem = await checkNewWorktree(folder, branch);
    return problem === undefined
      ? undefined
      : `The worktree ${folder} was made, but ${problem}: nothing was started in it.`;
  } catch (error) {
    return `The worktree ${folder} was made, but checking it failed: ${String(error)}`;
  }
}
