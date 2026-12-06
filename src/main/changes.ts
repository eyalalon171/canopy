/**
 * The *Changes* tab's reading side (sprint 2.2): a session's uncommitted changes, from `git status` in its folder,
 * and each changed file's two sides for the diff. Read only: nothing here writes to the folder or to git.
 *
 * What the window may read is ADR 0013's rule. It names a session, never a folder: the folder is the session's own.
 * It may ask for the sides of a file only as a row of the last list it was given; the path is checked again before
 * anything is read, and a working-tree read that would leave the repo's folder is refused.
 */
import { constants } from 'node:fs';
import { lstat, open, readlink, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, sep } from 'node:path';

import {
  CHANGE_LIST_CAP,
  DIFF_SIZE_CAP,
  type ChangedFile,
  type ChangeGroup,
  type ChangeLetter,
  type ChangeList,
  type FileDiff,
  type FileDiffRequest,
} from '../shared/api';
import { git, gitBytes } from './git';

const GROUP_ORDER: Record<ChangeGroup, number> = { staged: 0, unstaged: 1, conflicts: 2 };
const LETTERS = new Set(['M', 'A', 'D', 'R', 'C', 'T']);

/** A record's fields: the first `count` space-separated ones, then the path, which may hold spaces. */
function splitRecord(record: string, count: number): { fields: string[]; path: string } {
  const fields: string[] = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    const space = record.indexOf(' ', at);
    if (space < 0) return { fields, path: '' };
    fields.push(record.slice(at, space));
    at = space + 1;
  }
  return { fields, path: record.slice(at) };
}

function letterOf(code: string): ChangeLetter {
  return LETTERS.has(code) ? (code as ChangeLetter) : 'M';
}

/**
 * Parses `git status --porcelain=v2 -z` (trial 2026-12-05): `1` a changed entry, `2` a rename or copy whose old path
 * is the next record, `u` a conflict, `?` an untracked file. `XY` is the index's status against `HEAD`, then the
 * working tree's against the index, `.` for none: a file can be both staged and unstaged (`MM`). Paths are relative
 * to the repo's top folder. Sorted by group, then path.
 */
export function parseStatus(out: string): ChangedFile[] {
  const records = out.split('\0');
  const files: ChangedFile[] = [];
  for (let i = 0; i < records.length; i++) {
    const record = records[i] ?? '';
    const kind = record[0];
    if (kind === '1' || kind === '2') {
      const { fields, path } = splitRecord(record, kind === '1' ? 8 : 9);
      const xy = fields[1] ?? '..';
      const submodule = (fields[2] ?? 'N').startsWith('S');
      const oldPath = kind === '2' ? (records[++i] ?? '') : undefined;
      for (const [group, code] of [
        ['staged', xy[0]],
        ['unstaged', xy[1]],
      ] as const) {
        if (code === undefined || code === '.') continue;
        const letter = letterOf(code);
        files.push({
          group,
          letter,
          path,
          ...((letter === 'R' || letter === 'C') && oldPath !== undefined ? { oldPath } : {}),
          ...(submodule ? { submodule: true as const } : {}),
        });
      }
    } else if (kind === 'u') {
      const { path } = splitRecord(record, 10);
      files.push({ group: 'conflicts', letter: '!', path });
    } else if (kind === '?') {
      const path = record.slice(2);
      // A folder holding its own repo is listed as the folder, ending in `/`: like a submodule, no text to show.
      files.push({
        group: 'unstaged',
        letter: 'U',
        path,
        ...(path.endsWith('/') ? { submodule: true as const } : {}),
      });
    }
  }
  return files.sort(
    (a, b) =>
      GROUP_ORDER[a.group] - GROUP_ORDER[b.group] ||
      (a.path < b.path ? -1 : a.path > b.path ? 1 : 0),
  );
}

/**
 * ADR 0013's path rule: relative, `/` between names, no `.` or `..` or empty name, no NUL. A path git listed always
 * passes; this is the check that holds if the list ever doesn't.
 */
export function isSafeRelativePath(path: string): boolean {
  if (path === '' || isAbsolute(path) || path.includes('\0')) return false;
  return path.split('/').every((name) => name !== '' && name !== '.' && name !== '..');
}

/** Whether a side's bytes are binary, as git decides: a NUL in the first 8,000 bytes. */
export function isBinary(bytes: Buffer): boolean {
  return bytes.subarray(0, 8000).includes(0);
}

export type Side = Buffer | 'too-large';

export const EMPTY: Side = Buffer.alloc(0);

/** A blob from git's object store: `HEAD:<path>`, `:0:<path>` (the index), or `<commit>:<path>` (sprint 2.5). */
export async function blob(top: string, spec: string): Promise<Side> {
  const size = Number((await git(top, ['cat-file', '-s', spec])).trim());
  if (!Number.isFinite(size) || size > DIFF_SIZE_CAP) return 'too-large';
  return gitBytes(top, ['cat-file', 'blob', spec]);
}

/**
 * A file in the working tree. A link's side is its target's text, as git diffs it; anything else must resolve inside
 * the repo's folder, and is opened without following a link.
 */
async function workingFile(top: string, path: string): Promise<Side> {
  const full = join(top, path);
  const info = await lstat(full);
  if (info.isSymbolicLink()) return Buffer.from(await readlink(full), 'utf8');
  const root = await realpath(top);
  const real = await realpath(full);
  if (!real.startsWith(root + sep)) throw new Error('Outside the folder.');
  const handle = await open(real, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const { size } = await handle.stat();
    if (size > DIFF_SIZE_CAP) return 'too-large';
    return await handle.readFile();
  } finally {
    await handle.close();
  }
}

/** A file's two sides, by which group lists it (sprint 2.2, P4). */
async function sides(top: string, file: ChangedFile): Promise<[Side, Side]> {
  const old = file.oldPath ?? file.path;
  if (file.group === 'staged') {
    return Promise.all([
      file.letter === 'A' ? EMPTY : blob(top, `HEAD:${old}`),
      file.letter === 'D' ? EMPTY : blob(top, `:0:${file.path}`),
    ]);
  }
  return Promise.all([
    file.letter === 'U' || file.letter === 'A' ? EMPTY : blob(top, `:0:${old}`),
    file.letter === 'D' ? EMPTY : workingFile(top, file.path),
  ]);
}

/** Two sides as the window gets them: text, or why not. */
export function diffOf(original: Side, modified: Side): FileDiff {
  if (original === 'too-large' || modified === 'too-large') {
    return { kind: 'none', reason: 'too-large' };
  }
  if (isBinary(original) || isBinary(modified)) return { kind: 'none', reason: 'binary' };
  return { kind: 'text', original: original.toString('utf8'), modified: modified.toString('utf8') };
}

function rowKey(group: ChangeGroup, path: string): string {
  return `${group}\0${path}`;
}

/**
 * Reads sessions' changes for the window. It remembers each session's last list, so a diff is only ever read for a
 * row the window was shown (ADR 0013).
 */
export class ChangeReader {
  readonly #folderOf: (sessionId: string) => string | undefined;
  readonly #last = new Map<string, { top: string; rows: Map<string, ChangedFile> }>();

  /** `folderOf` gives a session's own folder, or undefined for a session Canopy doesn't know. */
  constructor(folderOf: (sessionId: string) => string | undefined) {
    this.#folderOf = folderOf;
  }

  async list(sessionId: string): Promise<ChangeList> {
    this.#last.delete(sessionId);
    const folder = this.#folderOf(sessionId);
    if (folder === undefined) return { kind: 'none', reason: 'unknown' };
    try {
      if (!(await stat(folder)).isDirectory()) return { kind: 'none', reason: 'gone' };
    } catch {
      return { kind: 'none', reason: 'gone' };
    }
    let top: string;
    let out: string;
    try {
      top = (await git(folder, ['rev-parse', '--show-toplevel'])).trim();
      out = await git(folder, [
        'status',
        '--porcelain=v2',
        '-z',
        '--untracked-files=all',
        '--renames',
      ]);
    } catch {
      return { kind: 'none', reason: 'not-git' };
    }
    const all = parseStatus(out);
    const files = all.slice(0, CHANGE_LIST_CAP);
    this.#last.set(sessionId, {
      top,
      rows: new Map(files.map((file) => [rowKey(file.group, file.path), file])),
    });
    return { kind: 'listed', files, more: all.length - files.length };
  }

  async diff(request: FileDiffRequest): Promise<FileDiff> {
    const last = this.#last.get(request.sessionId);
    const file = last?.rows.get(rowKey(request.group, request.path));
    if (last === undefined || file === undefined) return { kind: 'none', reason: 'stale' };
    if (file.group === 'conflicts') return { kind: 'none', reason: 'conflict' };
    if (file.submodule === true) return { kind: 'none', reason: 'submodule' };
    if (
      !isSafeRelativePath(file.path) ||
      (file.oldPath !== undefined && !isSafeRelativePath(file.oldPath))
    ) {
      return { kind: 'none', reason: 'stale' };
    }
    try {
      const [original, modified] = await sides(last.top, file);
      return diffOf(original, modified);
    } catch {
      // Changed again since the list was read (deleted, staged, committed): the next list shows how it is now.
      return { kind: 'none', reason: 'stale' };
    }
  }

  /** Drops a session's last list (its row was removed). */
  forget(sessionId: string): void {
    this.#last.delete(sessionId);
  }
}
