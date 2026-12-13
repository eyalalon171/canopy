/**
 * The session API's two tools that need no confirm (sprint 5.11, P5): `show`, a link the session offers the user, and
 * `rename_session`, its own name. Neither acts on the user's files or sessions: a link opens only when the user clicks
 * it, and a name is the session's own.
 */
import { realpath, stat } from 'node:fs/promises';
import { join } from 'node:path';

import type { MessageLink } from '../../shared/api';
import { isInside, isWorkspacePath } from '../files';
import { isInGitFolder } from '../git-folder';
import type { GitRun } from './remove-worktree';

/** How long a link's note may be. */
export const NOTE_MAX = 300;
/** How long a session's name may be. */
export const NAME_MAX = 40;

/** What `show` checks a link with. */
export interface ShowWorld {
  /** `git -C <folder> <args>`. */
  git(folder: string, args: readonly string[]): Promise<GitRun>;
  /** The ids of the repo's plan's sprints and tasks; undefined when it has no plan Canopy reads. */
  planItems(repoPath: string): Promise<readonly string[] | undefined>;
}

/**
 * Whether `path`, relative to `folder`, names a regular file inside it and not in its `.git`, links followed (ADR 0013,
 * ADR 0014 amended by T5-62).
 */
export async function isFileInside(folder: string, path: string): Promise<boolean> {
  if (!isWorkspacePath(path)) return false;
  try {
    const root = await realpath(folder);
    const real = await realpath(join(root, path));
    return (
      isInside(root, real) && !(await isInGitFolder(root, real)) && (await stat(real)).isFile()
    );
  } catch {
    return false;
  }
}

/** Plain text: no control characters, so a note or name can't move a cursor or send a line. */
function plain(text: string): boolean {
  // eslint-disable-next-line no-control-regex
  return !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(text);
}

/** A checked `show`: the note, and what it links to. */
export interface Shown {
  readonly text: string;
  readonly target: MessageLink;
}

/**
 * The link and note `show` was given, checked against the caller's folder and repo, or why it's refused. Exactly one
 * of `file` (with an optional `line`), `diff` and `plan`.
 */
export async function showLink(
  world: ShowWorld,
  caller: { readonly folder: string; readonly repoPath: string },
  args: Readonly<Record<string, unknown>>,
): Promise<Shown | string> {
  const note = args['note'];
  if (typeof note !== 'string' || note.trim() === '')
    return 'Say what it is: `note`, one line for the user.';
  const text = note.trim();
  if (!plain(text)) return 'The note is one line of plain text.';
  if (text.length > NOTE_MAX) return `The note is at most ${String(NOTE_MAX)} characters.`;

  const given = (['file', 'diff', 'plan'] as const).filter((key) => args[key] !== undefined);
  if (given.length !== 1) return 'Give one of `file`, `diff` and `plan`.';
  const [key] = given;
  if (key === undefined) return 'Give one of `file`, `diff` and `plan`.';
  const value = args[key];
  if (typeof value !== 'string' || value.trim() === '') return `\`${key}\` is empty.`;
  const target = value.trim();

  if (key === 'plan') {
    const items = await world.planItems(caller.repoPath);
    if (items === undefined) return 'Your repo has no plan Canopy reads.';
    if (!items.includes(target))
      return `Your repo's plan has no sprint or task ${target}. The plan tool lists them.`;
    return { text, target: { kind: 'plan', item: target } };
  }

  const path = target.replace(/^\.\//, '');
  if (!isWorkspacePath(path))
    return `${path} isn't a path inside your folder: give it relative to the folder, with no .. and nothing under .git.`;
  if (key === 'diff') {
    const listed = await world.git(caller.folder, [
      '--literal-pathspecs',
      'status',
      '--porcelain=v1',
      '-z',
      '--untracked-files=all',
      '--',
      path,
    ]);
    if (!listed.ok) return `git couldn't list your changes: ${listed.error}`;
    if (listed.out === '') return `${path} has no uncommitted changes in your folder.`;
    return { text, target: { kind: 'diff', path } };
  }

  if (!(await isFileInside(caller.folder, path))) return `${path} isn't a file in your folder.`;
  const line = args['line'];
  if (line === undefined) return { text, target: { kind: 'file', path } };
  if (typeof line !== 'number' || !Number.isInteger(line) || line < 1)
    return '`line` is a line number, from 1.';
  return { text, target: { kind: 'file', path, line } };
}

/**
 * Why `name` can't be the caller's name, or undefined when it can: plain characters, at most `NAME_MAX`, not a name
 * Canopy uses itself, and not one of `others`, the names the other running sessions in its repo are shown by.
 */
export function nameProblem(name: unknown, others: readonly string[]): string | undefined {
  if (typeof name !== 'string' || name.trim() === '') return 'Give the name: `name`.';
  const wanted = name.trim();
  if (wanted.length > NAME_MAX) return `A name is at most ${String(NAME_MAX)} characters.`;
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._#()+:/-]*$/u.test(wanted))
    return 'A name is letters and digits, with spaces and . _ - # ( ) + : / between them.';
  if (/^session \d+$/i.test(wanted) || ['you', 'canopy'].includes(wanted.toLowerCase()))
    return `${wanted} is a name Canopy uses itself.`;
  if (others.includes(wanted)) return `Another session in your repo is named ${wanted}.`;
  return undefined;
}
