/**
 * A repo's setup script (sprint 5.2, P8 and P9; ADR 0015): a file inside the repo's folder, turned on per repo, that
 * each new worktree Canopy makes runs once, in a *Setup* tab beside Claude. It's run directly, never through a shell,
 * with the new worktree as its folder and the repo's own folder in `CANOPY_REPO_PATH`. Linking `.env` files and
 * assigning ports are the script's own work: Canopy writes nothing for it.
 *
 * The path is checked when it's saved as ADR 0013 checks a path the window names, and again before each run: the
 * file it names, links resolved, must still be an executable regular file inside the repo's folder.
 *
 * T5-63: Canopy keeps the text of the version the user turned on, and a run whose file holds anything else waits on
 * the user's choice in the *Setup* tab, which shows the change: run it once, trust this version, or skip it.
 */
import { constants } from 'node:fs';
import { access, readFile, realpath, stat } from 'node:fs/promises';
import { join, sep } from 'node:path';

import type { SetupChange } from '../shared/api';
import { isSafeRelativePath } from './changes';
import { isInGitFolder, namesGit } from './git-folder';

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
  // T5-63, from T5-62: a link that resolves into `.git` (`setup.sh -> .git/hooks/x`) names no `.git` in its path.
  if (await isInGitFolder(root, file))
    return { kind: 'refused', reason: `${path} leads into .git.` };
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

// T5-63: the version the user turned on (ADR 0015, amended 2026-12-13).

/** The most of a script's text Canopy keeps to show its change; a setup script is a short one. */
export const SETUP_TEXT_CAP = 64 * 1024;

/** A script's text as Canopy keeps and shows it, or why it can't be. */
export type SetupText =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'unshowable'; readonly reason: string };

/** Whether `value` is a script's text as Canopy keeps it: a string within the cap, with no NUL. */
export function isSetupText(value: unknown): value is string {
  return (
    typeof value === 'string' && Buffer.byteLength(value) <= SETUP_TEXT_CAP && !value.includes('\0')
  );
}

/** Reads the checked script `file` as UTF-8 text, within the cap; a binary or larger file is unshowable. */
export async function readSetupText(file: string): Promise<SetupText> {
  let bytes: Buffer;
  try {
    if ((await stat(file)).size > SETUP_TEXT_CAP)
      return { kind: 'unshowable', reason: 'it’s over 64 KB' };
    bytes = await readFile(file);
  } catch {
    return { kind: 'unshowable', reason: 'it can’t be read' };
  }
  if (bytes.length > SETUP_TEXT_CAP) return { kind: 'unshowable', reason: 'it’s over 64 KB' };
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { kind: 'unshowable', reason: 'it isn’t UTF-8 text' };
  }
  if (text.includes('\0')) return { kind: 'unshowable', reason: 'it isn’t text' };
  return { kind: 'text', text };
}

/** What the checks before a run found. */
export type SetupCheck =
  | { readonly kind: 'run'; readonly file: string }
  | { readonly kind: 'refused'; readonly reason: string }
  | { readonly kind: 'changed'; readonly file: string; readonly change: SetupChange };

/**
 * Checks the repo's script `path` before a run (ADR 0015): the file as `setupFile` checks it, then its text against
 * `trusted`, the version the user turned on or chose to trust. The same text runs; any other waits on the user.
 */
export async function checkSetup(
  repoPath: string,
  path: string,
  trusted: string | undefined,
): Promise<SetupCheck> {
  const found = await setupFile(repoPath, path);
  if (found.kind === 'refused') return found;
  const read = await readSetupText(found.file);
  if (read.kind === 'text' && read.text === trusted) return { kind: 'run', file: found.file };
  return {
    kind: 'changed',
    file: found.file,
    change: {
      script: path,
      ...(trusted === undefined ? {} : { trusted }),
      ...(read.kind === 'text' ? { current: read.text } : { unshowable: read.reason }),
    },
  };
}
