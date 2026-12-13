/**
 * A folder's `.git`, which the window never reads or writes (ADR 0014, amended by T5-62). Two checks, since either
 * alone misses a way in:
 *
 * - **By name, whatever its case:** macOS disks ignore case by default, so `.GIT/hooks` is `.git/hooks` there.
 * - **By what a path resolves to:** a link committed in the repo (`docs -> .git`) reaches `.git` with no `.git` in the
 *   path. A resolved path is matched against `<root>/.git` by the folder's identity (device and inode), not its
 *   spelling, so neither case nor Unicode folding gets around it.
 *
 * A linked worktree's `.git` is a file naming its git folder in the main checkout, outside the worktree's folder, which
 * the checks that keep a path inside the session's folder already refuse; the file itself is matched like the folder.
 */
import type { Stats } from 'node:fs';
import { lstat, stat } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';

/** Whether `name`, one name of a path, is `.git` whatever its case. */
export function isGitName(name: string): boolean {
  return name.toLowerCase() === '.git';
}

/** Whether a relative path, `/` between its names, has a `.git` name anywhere in it, whatever its case. */
export function namesGit(path: string): boolean {
  return path.split('/').some(isGitName);
}

const same = (a: Stats, b: Stats) => a.dev === b.dev && a.ino === b.ino;

/**
 * Whether `real`, a resolved path (`realpath`) at or inside `root`, itself resolved, is `<root>/.git` or under it. A
 * path that doesn't exist yet is checked by its folder: pass that, resolved. False when `<root>` has no `.git`.
 */
export async function isInGitFolder(root: string, real: string): Promise<boolean> {
  let git: Stats;
  try {
    // Followed: a `.git` that is itself a link is git's folder all the same.
    git = await stat(join(root, '.git'));
  } catch {
    return false;
  }
  // `real` is resolved, so each folder on its way up to `root` is a real folder, never a link.
  for (let at = real; at !== root && at.startsWith(root + sep); at = dirname(at)) {
    const info = await lstat(at).catch(() => undefined);
    if (info !== undefined && same(info, git)) return true;
  }
  return false;
}
