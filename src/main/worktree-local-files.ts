/**
 * What a worktree Canopy has just made gets before anything starts in it (T5-45, ADR 0009 amended 2026-12-12): copies
 * of the repo folder's local, untracked config, and a check that it is clean and on its branch.
 *
 * - **Copied, never read into Canopy** (T5-54, maintainer 2026-12-17; T5-45 linked them): each `.env*` file at the
 *   repo folder's top, so a worktree's session starts with the same local environment, and can change its own without
 *   changing the main folder's. The system's copy moves the bytes, which Canopy never holds, shows or logs, and the
 *   copy keeps the file's mode (a `.env` of `0600` stays private). Only a regular file is copied, and only where git
 *   ignores that path in the new worktree and nothing is there yet: a copy never makes the tree dirty, and never
 *   replaces anything. Removal (ADR 0005) compares a copy with the main folder's byte for byte, and names one that
 *   changed in its ask.
 * - **Not `.claude/settings.local.json`** (T5-140, maintainer 2026-12-18): Claude Code reads it from the repo's own
 *   folder in a linked worktree, beside the worktree's own, and saves a *don't ask again* rule there (measured on
 *   2.1.352: a rule saved from a worktree went to the repo folder's file, creating it when only the worktree had one).
 *   A copy added nothing, and kept a rule removed from the repo folder's file alive in the worktree. Removal still
 *   compares a worktree's copy, which T5-54's builds made: one the repo folder's file only grew from is removed with
 *   the worktree (`grewFrom`), and any other change is named in the ask.
 * - **Checked:** `git status` lists nothing and the branch checked out is the one asked for. A repo's own
 *   `post-checkout` hook, say, could leave files behind; a session started there could commit them.
 */
import { constants } from 'node:fs';
import { chmod, copyFile, lstat, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { git, gitExit } from './git';

/** Claude Code's local settings, relative to a folder: no longer copied (T5-140), but a worktree may hold T5-54's copy. */
export const LOCAL_SETTINGS = '.claude/settings.local.json';

/**
 * Whether `relative` (with `/`, from a worktree's top) is one of the local files a worktree may hold a copy of: removal
 * names a changed copy of one rather than refusing it (T5-54). The local settings stay here, for T5-54's copies.
 */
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

/**
 * The local files `repoPath` has to copy, relative to it: its top-level `.env*`, regular files only, never a link or a
 * folder; never the local settings (T5-140).
 */
export async function localFiles(repoPath: string): Promise<string[]> {
  const names = await readdir(repoPath).catch(() => [] as string[]);
  const candidates = names.filter((name) => name.startsWith('.env')).sort();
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
 * doesn't ignore.
 */
export async function copyLocalFiles(repoPath: string, folder: string): Promise<string[]> {
  const copied: string[] = [];
  for (const relative of await localFiles(repoPath)) {
    const target = join(folder, relative);
    if ((await exists(target)) || !(await ignored(folder, relative))) continue;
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

/** A line as `grewFrom` compares it: no indent, no trailing space, and no comma at its end. */
function bare(line: string): string {
  return line.trim().replace(/,$/, '');
}

/**
 * T5-140: whether `original` only grew from `copy`, as Claude Code's *don't ask again* grows the repo folder's local
 * settings after T5-54's build copied them into a worktree: every line of `copy`, blank ones aside, is a line of
 * `original` in the same order, compared without its indent and its trailing comma (an entry added after the last one
 * of a list gives that one a comma). So the copy holds nothing the repo folder's file lacks, and nothing moved. Lines
 * only, never parsed: the text goes nowhere else.
 */
export function grewFrom(copy: string, original: string): boolean {
  const theirs = original.split('\n').map(bare);
  let at = 0;
  for (const line of copy.split('\n').map(bare)) {
    if (line === '') continue;
    while (at < theirs.length && theirs[at] !== line) at++;
    if (at === theirs.length) return false;
    at++;
  }
  return true;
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
