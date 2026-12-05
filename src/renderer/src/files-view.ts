/** What the *Files* tab shows (sprint 2.3), apart from React: paths, tints, messages and the open file's state. */
import type { ChangeLetter, ChangeList, FileText } from '../../shared/api';

/** A path in the session's folder: `''` is its top. */
export function childPath(dir: string, name: string): string {
  return dir === '' ? name : `${dir}/${name}`;
}

export function parentOf(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
}

export function nameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** Whether `path` is `folder` or inside it. */
export function isWithin(path: string, folder: string): boolean {
  return folder === '' || path === folder || path.startsWith(`${folder}/`);
}

/** `path` after `from` was renamed to `to`: the same when it wasn't affected. */
export function renamedPath(path: string, from: string, to: string): string {
  if (path === from) return to;
  return path.startsWith(`${from}/`) ? `${to}${path.slice(from.length)}` : path;
}

/**
 * Why a typed name can't be used, or undefined when it can. A `/` makes folders (a rename moves into one); the rest
 * of the rule is checked again in main (ADR 0014).
 */
export function nameProblem(name: string): string | undefined {
  if (name.trim() === '') return 'Type a name.';
  if (name.startsWith('/')) return 'A name can’t start with /.';
  const parts = name.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) {
    return 'A name can’t have an empty part, . or ..';
  }
  if (parts.includes('.git')) return 'Nothing can go in .git.';
  return undefined;
}

/**
 * The tint of each changed file in the tree, from the *Changes* list (2.2): its letter, the working tree's when a file
 * is both staged and unstaged. A folder holding a changed file is tinted too, as VS Code does.
 */
export function changeTints(list: ChangeList | undefined): {
  files: ReadonlyMap<string, ChangeLetter>;
  folders: ReadonlySet<string>;
} {
  const files = new Map<string, ChangeLetter>();
  const folders = new Set<string>();
  if (list?.kind !== 'listed') return { files, folders };
  for (const file of list.files) {
    const path = file.path.endsWith('/') ? file.path.slice(0, -1) : file.path;
    if (file.group !== 'staged' || !files.has(path)) files.set(path, file.letter);
    for (let dir = parentOf(path); dir !== ''; dir = parentOf(dir)) folders.add(dir);
  }
  return { files, folders };
}

/** Why a file opens without text, or undefined when it has text. */
export function fileMessage(text: FileText): string | undefined {
  if (text.kind === 'text') return undefined;
  switch (text.reason) {
    case 'binary':
      return 'Binary file: open it in VS Code or another app';
    case 'not-utf8':
      return 'Not UTF-8 text: open it in VS Code to edit it';
    case 'too-large':
      return 'Too large to show here: open it in VS Code';
    case 'gone':
      return 'This file is gone';
    case 'refused':
      return 'This can’t be opened here';
  }
}

/** The file open in a session's *Files* tab (sprint 2.3, P3, P4). */
export interface OpenFile {
  readonly path: string;
  /** What was read from disk (or last saved): the text and its bytes' hash. Null when it was gone when opened. */
  readonly base: { readonly text: string; readonly hash: string } | null;
  /** The editor's text; differs from `base.text` while there are unsaved edits. */
  readonly buffer: string;
  /**
   * Bumped each time `buffer` comes from disk rather than from the editor (opened, reloaded). The editor replaces its
   * text only then: React can render a keystroke behind, and that render's older buffer must not undo the next one.
   */
  readonly load: number;
  /** No text to edit: why (binary, too large…). */
  readonly message?: string;
  /**
   * The disk changed under unsaved edits (P4): what's there now, for *Reload*; `kept` once the user chose *Keep mine*,
   * so the bar stays closed until the disk changes again.
   */
  readonly disk?:
    | {
        readonly kind: 'changed';
        readonly text: string;
        readonly hash: string;
        readonly kept?: true;
      }
    | { readonly kind: 'deleted' };
}

export function isDirty(file: OpenFile | undefined): boolean {
  return (
    file !== undefined && file.message === undefined && file.buffer !== (file.base?.text ?? '')
  );
}

let loads = 0;

/** The file with what's on disk now: `buffer` replaced, which the editor shows. */
function loaded(path: string, text: string, hash: string): OpenFile {
  loads += 1;
  return { path, base: { text, hash }, buffer: text, load: loads };
}

/** A file as just read. */
export function openedFile(path: string, text: FileText): OpenFile {
  if (text.kind === 'text') return loaded(path, text.text, text.hash);
  loads += 1;
  return { path, base: null, buffer: '', load: loads, message: fileMessage(text) ?? '' };
}

/** *Reload* on the "Changed on disk" bar: the disk's version replaces the unsaved edits. */
export function reloaded(file: OpenFile): OpenFile {
  return file.disk?.kind === 'changed' ? loaded(file.path, file.disk.text, file.disk.hash) : file;
}

/** The file after a save of `text`, which is now `base`; the editor keeps what it has. */
export function savedAs(file: OpenFile, text: string, hash: string): OpenFile {
  return { path: file.path, base: { text, hash }, buffer: file.buffer, load: file.load };
}

/** *Keep mine*: the bar closes until the disk changes again; a save then asks (main, ADR 0014). */
export function keptMine(file: OpenFile): OpenFile {
  return file.disk?.kind === 'changed' ? { ...file, disk: { ...file.disk, kept: true } } : file;
}

/**
 * The open file after reading it again (P4): unchanged; reloaded in place when there are no unsaved edits; or, with
 * unsaved edits, the edits kept and the change noted for the bar.
 */
export function afterReread(file: OpenFile, text: FileText): OpenFile {
  if (file.message !== undefined) return file;
  if (text.kind === 'text') {
    if (text.hash === file.base?.hash) {
      // Back to what was opened (e.g. Claude undid its change): no bar.
      return file.disk === undefined
        ? file
        : { path: file.path, base: file.base, buffer: file.buffer, load: file.load };
    }
    if (!isDirty(file)) return loaded(file.path, text.text, text.hash);
    if (file.disk?.kind === 'changed' && file.disk.hash === text.hash) return file;
    return { ...file, disk: { kind: 'changed', text: text.text, hash: text.hash } };
  }
  if (text.reason === 'gone') {
    if (file.base === null || file.disk?.kind === 'deleted') return file;
    return { ...file, disk: { kind: 'deleted' } };
  }
  return file;
}
