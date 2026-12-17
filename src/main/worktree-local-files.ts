/**
 * What a worktree Canopy has just made gets before anything starts in it (T5-45, ADR 0009 amended 2026-12-12): copies
 * of the repo folder's local, untracked config, and a check that it is clean and on its branch.
 *
 * - **Copied, never read into Canopy** (T5-54, maintainer 2026-12-17; T5-45 linked them): the repo folder's
 *   `.claude/settings.local.json` (Claude Code's local permission settings) and each `.env*` file at its top, so a
 *   worktree's session starts with the same local settings, and can change its own without changing the main
 *   folder's. The system's copy moves the bytes, which Canopy never holds, shows or logs, and the copy keeps the
 *   file's mode (a `.env` of `0600` stays private). Only a regular file is copied, and only where git ignores that path
 *   in the new worktree and nothing is there yet: a copy never makes the tree dirty, and never replaces anything.
 *   Removal (ADR 0005) compares a copy with the main folder's byte for byte, and names one that changed in its ask.
 * - **Checked:** `git status` lists nothing and the branch checked out is the one asked for. A repo's own
 *   `post-checkout` hook, say, could leave files behind; a session started there could commit them.
 */
import { constants } from 'node:fs';
import { chmod, copyFile, lstat, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { git, gitExit } from './git';

/** The local files copied from the repo's folder, relative to it: Claude Code's local settings, and `.env*` (below). */
export const LOCAL_SETTINGS = '.claude/settings.local.json';

/** Whether `relative` (with `/`, from a worktree's top) is one of the local files a new worktree gets: removal names a
 * changed copy of one rather than refusing it (T5-54). */
export function isLocalFile(relative: string): boolean {
  return relative === LOCAL_SETTINGS || (!relative.includes('/') && relative.startsWith('.env'));
}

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

/** The local files `repoPath` has to copy, relative to it: regular files only, never a link or a folder. */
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
 * Copies each of the repo folder's local files into the new worktree at `folder`, where git ignores it and nothing is
 * there: the paths copied, relative. Anything else is left out, quietly: a tracked `.env.example`, a file the repo
 * doesn't ignore, a `.claude` that isn't a folder.
 */
export async function copyLocalFiles(repoPath: string, folder: string): Promise<string[]> {
  const copied: string[] = [];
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
    const source = join(repoPath, relative);
    try {
      // Fails, with nothing changed, if anything appeared at the path since the check: never replaces a file.
      await copyFile(source, target, constants.COPYFILE_EXCL);
    } catch {
      continue; // Left out, as above.
    }
    // The original's mode, exactly: the copy was made with it, less the umask.
    await chmod(target, (await lstat(source)).mode & 0o777);
    copied.push(relative);
  }
  return copied;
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
 * Copies the local files into the worktree just made at `folder`, then checks it: undefined when it is ready, else why
 * not, in a sentence naming the folder, which is left as it is.
 */
export async function readyNewWorktree(
  repoPath: string,
  folder: string,
  branch: string,
): Promise<string | undefined> {
  try {
    await copyLocalFiles(repoPath, folder);
    const problem = await checkNewWorktree(folder, branch);
    return problem === undefined
      ? undefined
      : `The worktree ${folder} was made, but ${problem}: nothing was started in it.`;
  } catch (error) {
    return `The worktree ${folder} was made, but checking it failed: ${String(error)}`;
  }
}
