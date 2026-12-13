/**
 * A repo's setup script (sprint 5.2, P8 and P9; ADR 0015): a file inside the repo's folder, turned on per repo, that
 * each new worktree Canopy makes runs once, in a *Setup* tab beside Claude. It's run directly, never through a shell,
 * with the new worktree as its folder and the repo's own folder in `CANOPY_REPO_PATH`. Linking `.env` files and
 * assigning ports are the script's own work: Canopy writes nothing for it.
 *
 * The path is checked when it's saved as ADR 0013 checks a path the window names, and again before each run: the
 * file it names, links resolved, must still be an executable regular file inside the repo's folder.
 */
import { constants } from 'node:fs';
import { access, realpath, stat } from 'node:fs/promises';
import { join, sep } from 'node:path';

import { isSafeRelativePath } from './changes';
import { namesGit } from './git-folder';

/** Longer than any real script path; keeps a hand-edited `repos.json` from holding anything odd. */
const PATH_CAP = 400;

/** The variable that tells the script where the repo's own folder is. */
export const REPO_PATH_VARIABLE = 'CANOPY_REPO_PATH';

/** Why `path` can't be a repo's setup script, or undefined when it can. */
export function setupPathProblem(path: string): string | undefined {
  if (path.trim() === '') return 'Enter the script’s path inside the repo.';
  if (path.length > PATH_CAP) return 'That path is too long.';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(path)) return 'That path has a control character in it.';
  if (path.includes('\\')) return 'Use / between folders.';
  if (!isSafeRelativePath(path))
    return 'Give a path inside the repo, like .canopy/setup.sh, with no . or .. in it.';
  // Whatever its case: macOS disks ignore it (T5-62).
  if (namesGit(path)) return 'The script can’t be inside .git.';
  return undefined;
}

export function isSetupPath(value: unknown): value is string {
  return typeof value === 'string' && setupPathProblem(value) === undefined;
}

export type SetupFile =
  | { readonly kind: 'ok'; readonly file: string }
  | { readonly kind: 'refused'; readonly reason: string };

/**
 * The script to run for a repo, checked now: the path is still one Canopy accepts, and the file it names, links
 * resolved, is an executable regular file inside the repo's folder.
 */
export async function setupFile(repoPath: string, path: string): Promise<SetupFile> {
  const problem = setupPathProblem(path);
  if (problem !== undefined) return { kind: 'refused', reason: problem };
  let root: string;
  let file: string;
  try {
    root = await realpath(repoPath);
    file = await realpath(join(repoPath, path));
  } catch {
    return { kind: 'refused', reason: `${path} isn’t there.` };
  }
  if (!file.startsWith(root + sep))
    return { kind: 'refused', reason: `${path} leads out of the repo.` };
  if (!(await stat(file)).isFile()) return { kind: 'refused', reason: `${path} isn’t a file.` };
  try {
    await access(file, constants.X_OK);
  } catch {
    return {
      kind: 'refused',
      reason: `${path} isn’t executable: make it so with chmod +x, and give it a #! line.`,
    };
  }
  return { kind: 'ok', file };
}
