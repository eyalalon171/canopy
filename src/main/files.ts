/**
 * The *Files* tab's side in main (sprint 2.3): a session's folder as a tree, a file's text, saving it, and new,
 * rename, move and delete. The first code that writes to the user's files: ADR 0014's rule, building on ADR 0013.
 *
 * The window names a session and a path relative to its folder, never a folder of its own. Each path is checked
 * (relative, no `.`, `..` or empty name, no `.git` name whatever its case), and resolved: its folder must be inside
 * the session's folder and not in its `.git`, and a link is followed only to something inside it and not in `.git`
 * (T5-62). Nothing is ever overwritten by accident: new, rename
 * and move refuse a name that exists, and a save over a file that changed on disk since it was read asks the user
 * first. Delete moves to the system Trash, after main asks.
 */
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, realpath, rename, writeFile } from 'node:fs/promises';
import { basename, dirname, join, sep } from 'node:path';

import {
  DIFF_SIZE_CAP,
  FOLDER_LIST_CAP,
  type FileChange,
  type FileChangeResult,
  type FileText,
  type FolderEntry,
  type FolderListing,
  type SaveFileRequest,
  type SaveFileResult,
} from '../shared/api';
import { isBinary, isSafeRelativePath } from './changes';
import { gitMaybeWithInput } from './git';
import { isGitName, isInGitFolder, namesGit } from './git-folder';

/** What main gives the file side: the session's folder, a question for the user, and the Trash. */
export interface FilesHost {
  /** The session's own folder, or undefined for a session Canopy doesn't know. */
  folderOf(sessionId: string): string | undefined;
  /** Asks the user (a native dialog); true for `yes`. */
  confirm(question: { message: string; detail?: string; yes: string }): Promise<boolean>;
  /** Moves a file or folder to the system Trash. */
  trash(fullPath: string): Promise<void>;
}

/** A path the window may name (ADR 0014): ADR 0013's rule, and no `.git` name in it, whatever its case (T5-62). */
export function isWorkspacePath(path: string): boolean {
  return isSafeRelativePath(path) && !namesGit(path);
}

export function hashOf(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** A request the rule refuses, with what to tell the user. */
class Refused extends Error {}

/** Whether `real`, a resolved path, is `root` or inside it. */
export function isInside(root: string, real: string): boolean {
  return real === root || real.startsWith(root + sep);
}

function code(error: unknown): string | undefined {
  const value = (error as { code?: unknown }).code;
  return typeof value === 'string' ? value : undefined;
}

const exists = (full: string) =>
  lstat(full).then(
    (info) => info,
    () => undefined,
  );

/** Folders first, then files, by name ignoring case, numbers in order, as VS Code sorts. */
export function compareEntries(a: FolderEntry, b: FolderEntry): number {
  if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
}

/** Decodes UTF-8 strictly, keeping a byte-order mark so a save writes it back. */
function decode(bytes: Buffer): string | undefined {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

export class FileWorkspace {
  readonly #host: FilesHost;

  constructor(host: FilesHost) {
    this.#host = host;
  }

  /** The session's folder, resolved; throws `Refused` for an unknown session or a folder that's gone. */
  async #root(sessionId: string): Promise<string> {
    const folder = this.#host.folderOf(sessionId);
    if (folder === undefined) throw new Refused('This session isn’t known.');
    try {
      return await realpath(folder);
    } catch {
      throw new Refused('Its folder is gone.');
    }
  }

  /**
   * An entry's full path, its folder resolved and inside `root`. The last name isn't followed: a link stays the
   * link, for rename, move and delete.
   */
  async #place(root: string, path: string): Promise<string> {
    if (!isWorkspacePath(path)) throw new Refused('That path isn’t allowed.');
    let parent: string;
    try {
      parent = await realpath(dirname(join(root, path)));
    } catch {
      throw new Refused('The folder it is in doesn’t exist.');
    }
    if (!isInside(root, parent)) throw new Refused('That path is outside the session’s folder.');
    if (await isInGitFolder(root, parent)) throw new Refused('That path is in .git.');
    return join(parent, basename(path));
  }

  /** An existing entry, followed to what it is: inside `root`, or refused. */
  async #resolve(root: string, path: string): Promise<string> {
    const real = await realpath(await this.#place(root, path));
    if (!isInside(root, real)) throw new Refused('That link points outside the session’s folder.');
    if (await isInGitFolder(root, real)) throw new Refused('That link points into .git.');
    return real;
  }

  async list(sessionId: string, path: string): Promise<FolderListing> {
    let root: string;
    try {
      root = await this.#root(sessionId);
    } catch {
      return this.#host.folderOf(sessionId) === undefined
        ? { kind: 'none', reason: 'unknown' }
        : { kind: 'none', reason: 'gone' };
    }
    let dir = root;
    if (path !== '') {
      try {
        dir = await this.#resolve(root, path);
      } catch (error) {
        return { kind: 'none', reason: error instanceof Refused ? 'refused' : 'gone' };
      }
    }
    let names;
    try {
      names = await readdir(dir, { withFileTypes: true });
    } catch {
      return { kind: 'none', reason: 'gone' };
    }
    const entries: FolderEntry[] = [];
    for (const dirent of names) {
      if (isGitName(dirent.name)) continue;
      if (!dirent.isSymbolicLink()) {
        entries.push({ name: dirent.name, kind: dirent.isDirectory() ? 'folder' : 'file' });
        continue;
      }
      const full = join(dir, dirent.name);
      try {
        const real = await realpath(full);
        const target = await lstat(real);
        // A link into `.git` is never followed, as one outside the folder isn't (T5-62), and says so (T5-77).
        const link = !isInside(root, real)
          ? 'outside'
          : (await isInGitFolder(root, real))
            ? 'git'
            : 'inside';
        entries.push({ name: dirent.name, kind: target.isDirectory() ? 'folder' : 'file', link });
      } catch {
        entries.push({ name: dirent.name, kind: 'file', link: 'broken' });
      }
    }
    entries.sort(compareEntries);
    const shown = entries.slice(0, FOLDER_LIST_CAP);
    const ignored = await this.#ignored(
      root,
      shown.map((entry) => (path === '' ? entry.name : `${path}/${entry.name}`)),
    );
    return {
      kind: 'listed',
      entries: shown.map((entry, i) => (ignored.has(i) ? { ...entry, ignored: true } : entry)),
      more: entries.length - shown.length,
    };
  }

  /** Which of `paths` git ignores, by index; none when the folder isn't in git. */
  async #ignored(root: string, paths: readonly string[]): Promise<Set<number>> {
    if (paths.length === 0) return new Set();
    // Exit 1 means none is ignored, and a folder outside git fails: both are "none". So does a folder reached through
    // a link (git refuses paths "beyond a symbolic link"), whose entries then show undimmed.
    const out = await gitMaybeWithInput(root, ['check-ignore', '--stdin', '-z'], paths.join('\0'));
    if (out === undefined) return new Set();
    const hits = new Set(out.split('\0').filter((p) => p !== ''));
    return new Set(paths.flatMap((p, i) => (hits.has(p) ? [i] : [])));
  }

  async read(sessionId: string, path: string): Promise<FileText> {
    let real: string;
    try {
      real = await this.#resolve(await this.#root(sessionId), path);
    } catch (error) {
      return { kind: 'none', reason: error instanceof Refused ? 'refused' : 'gone' };
    }
    try {
      const bytes = await readBounded(real);
      if (bytes === 'too-large') return { kind: 'none', reason: 'too-large' };
      if (bytes === 'not-a-file') return { kind: 'none', reason: 'refused' };
      if (isBinary(bytes)) return { kind: 'none', reason: 'binary' };
      const text = decode(bytes);
      if (text === undefined) return { kind: 'none', reason: 'not-utf8' };
      return { kind: 'text', text, hash: hashOf(bytes) };
    } catch {
      return { kind: 'none', reason: 'gone' };
    }
  }

  async save(request: SaveFileRequest): Promise<SaveFileResult> {
    try {
      const root = await this.#root(request.sessionId);
      const place = await this.#place(root, request.path);
      const before = await exists(place);
      // A link is saved through to its target, if that is inside the folder.
      const target = before === undefined ? place : await this.#resolve(root, request.path);
      const current = before === undefined ? undefined : await readBounded(target);
      if (current === 'not-a-file') throw new Refused('That isn’t a file.');
      const currentHash =
        current === undefined ? null : current === 'too-large' ? 'too-large' : hashOf(current);
      if (currentHash !== request.baseHash) {
        const name = basename(request.path);
        const ok = await this.#host.confirm(
          request.asNew === true
            ? {
                message: `“${name}” already exists. Replace it?`,
                detail: 'The file on disk is lost.',
                yes: 'Replace',
              }
            : currentHash === null
              ? {
                  message: `“${name}” was deleted on disk. Save it again?`,
                  yes: 'Save',
                }
              : {
                  message: `“${name}” changed on disk since you opened it. Replace it with your version?`,
                  detail: 'The version on disk is lost.',
                  yes: 'Replace',
                },
        );
        if (!ok) return { kind: 'cancelled' };
      }
      const bytes = Buffer.from(request.text, 'utf8');
      await writeFile(target, bytes);
      return { kind: 'saved', hash: hashOf(bytes) };
    } catch (error) {
      return { kind: 'refused', reason: reasonOf(error) };
    }
  }

  async change(change: FileChange): Promise<FileChangeResult> {
    try {
      const root = await this.#root(change.sessionId);
      switch (change.kind) {
        case 'newFile': {
          const place = await this.#place(root, change.path);
          // `wx`: created only if nothing is there, in one step.
          const handle = await open(place, 'wx').catch((error: unknown) => {
            throw code(error) === 'EEXIST'
              ? new Refused(`“${basename(change.path)}” already exists.`)
              : error;
          });
          await handle.close();
          return { kind: 'done' };
        }
        case 'newFolder': {
          const place = await this.#place(root, change.path);
          await mkdir(place).catch((error: unknown) => {
            throw code(error) === 'EEXIST'
              ? new Refused(`“${basename(change.path)}” already exists.`)
              : error;
          });
          return { kind: 'done' };
        }
        case 'rename': {
          const from = await this.#place(root, change.from);
          const to = await this.#place(root, change.to);
          const source = await exists(from);
          if (source === undefined) throw new Refused(`“${basename(change.from)}” is gone.`);
          const there = await exists(to);
          // On a disk that ignores case, a rename that only changes case finds the file itself there.
          const same = there !== undefined && there.ino === source.ino && there.dev === source.dev;
          if (there !== undefined && !same) {
            throw new Refused(`“${basename(change.to)}” already exists.`);
          }
          if (source.isDirectory() && (to + sep).startsWith(from + sep)) {
            throw new Refused('A folder can’t be moved into itself.');
          }
          await rename(from, to);
          return { kind: 'done' };
        }
        case 'trash': {
          const place = await this.#place(root, change.path);
          const info = await exists(place);
          if (info === undefined) throw new Refused(`“${basename(change.path)}” is gone.`);
          const ok = await this.#host.confirm({
            message: `Move “${basename(change.path)}” to the Trash?`,
            detail: 'You can put it back from the Trash.',
            yes: 'Move to Trash',
          });
          if (!ok) return { kind: 'cancelled' };
          await this.#host.trash(place);
          return { kind: 'done' };
        }
      }
    } catch (error) {
      return { kind: 'refused', reason: reasonOf(error) };
    }
  }
}

function reasonOf(error: unknown): string {
  if (error instanceof Refused) return error.message;
  return error instanceof Error ? error.message : String(error);
}

/** A regular file's bytes, opened without following a link (the caller resolved it), up to the size cap. */
async function readBounded(real: string): Promise<Buffer | 'too-large' | 'not-a-file'> {
  const handle = await open(real, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await handle.stat();
    if (!info.isFile()) return 'not-a-file';
    if (info.size > DIFF_SIZE_CAP) return 'too-large';
    return await handle.readFile();
  } finally {
    await handle.close();
  }
}
