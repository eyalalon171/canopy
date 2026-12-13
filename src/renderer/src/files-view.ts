/** What the *Files* tab shows (sprint 2.3), apart from React: paths, tints, messages and the open file's state. */
import type {
  ChangeLetter,
  ChangeList,
  FileText,
  FolderEntry,
  UntitledText,
} from '../../shared/api';

import { reordered } from './tab-drag';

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
  // Whatever its case, as main checks it (T5-62): macOS disks ignore case, so `.GIT/x` is `.git/x` there (T5-77).
  if (parts.some((part) => part.toLowerCase() === '.git')) return 'Nothing can go in .git.';
  return undefined;
}

/** Whether a tree row is a link Files doesn't follow (ADR 0014): outside the folder, into `.git`, or to nothing. */
export function unfollowed(link: FolderEntry['link']): boolean {
  return link === 'outside' || link === 'git' || link === 'broken';
}

/** A tree row's tooltip: its path, or why a link isn't followed (T5-77: one into `.git` says so). */
export function rowTitle(link: FolderEntry['link'], path: string): string {
  switch (link) {
    case 'outside':
      return 'A link to outside the session’s folder: not followed';
    case 'git':
      return 'A link into .git: not followed';
    case 'broken':
      return 'A link to nothing';
    case 'inside':
    case undefined:
      return path;
  }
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
  /** Its path in the session's folder; for an untitled tab, `untitledKey`, which no path there can be. */
  readonly path: string;
  /**
   * An untitled tab's number (T2-33): *Untitled-<n>*, a note not yet saved to a file, edited as Markdown. Its `base` is
   * null, so it has unsaved edits once it has text.
   */
  readonly untitled?: number;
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

/** An untitled tab's `path` (T2-33): its key among the tabs. A path in the folder never starts with `/`. */
export function untitledKey(number: number): string {
  return `/untitled-${String(number)}`;
}

/** A tab's name: its file's, or *Untitled-<n>*. */
export function tabName(file: OpenFile): string {
  return file.untitled === undefined ? nameOf(file.path) : `Untitled-${String(file.untitled)}`;
}

/** A new untitled tab, with `text` when it comes back after a restart. */
export function untitledFile(number: number, text = ''): OpenFile {
  loads += 1;
  return { path: untitledKey(number), untitled: number, base: null, buffer: text, load: loads };
}

/**
 * The files open in a session's *Files* tab, as tabs above the editor (sprint 2.10, T2-13): every file opened gets a
 * tab until it's closed, and one shows. Each keeps its own unsaved text.
 */
export interface FileTabs {
  readonly tabs: readonly OpenFile[];
  /** The shown tab's path; undefined only when no tab is open. */
  readonly shown?: string;
}

/** The shown tab's file. */
export function shownFile(state: FileTabs): OpenFile | undefined {
  return state.tabs.find((tab) => tab.path === state.shown);
}

/** Whether any open tab has unsaved edits (the *Files* tab's dot, P7). */
export function anyDirty(state: FileTabs | undefined): boolean {
  return state?.tabs.some((tab) => isDirty(tab)) ?? false;
}

/** `state` showing `path`'s tab, if it's open. */
export function withShown<T extends FileTabs>(state: T, path: string): T {
  return state.tabs.some((tab) => tab.path === path) ? { ...state, shown: path } : state;
}

/**
 * `state` with `file` open and shown (P6): a new tab goes right after the shown one, as VS Code puts it; an open
 * file's tab is replaced (a fresh read) only when it has no unsaved edits, and is shown either way.
 */
export function withOpened<T extends FileTabs>(state: T, file: OpenFile): T {
  const index = state.tabs.findIndex((tab) => tab.path === file.path);
  if (index >= 0) {
    const tabs = isDirty(state.tabs[index])
      ? state.tabs
      : state.tabs.map((tab, i) => (i === index ? file : tab));
    return { ...state, tabs, shown: file.path };
  }
  const at = state.tabs.findIndex((tab) => tab.path === state.shown) + 1;
  const tabs = [...state.tabs.slice(0, at), file, ...state.tabs.slice(at)];
  return { ...state, tabs, shown: file.path };
}

/** `state` without `path`'s tab (P8); when it was shown, the tab to its right shows, or else the one to its left. */
export function withoutTab<T extends FileTabs>(state: T, path: string): T {
  const index = state.tabs.findIndex((tab) => tab.path === path);
  if (index < 0) return state;
  const tabs = state.tabs.filter((_, i) => i !== index);
  if (state.shown !== path) return { ...state, tabs };
  const next = tabs[Math.min(index, tabs.length - 1)];
  const left: T = { ...state, tabs };
  if (next !== undefined) return { ...left, shown: next.path };
  delete (left as { shown?: string }).shown;
  return left;
}

/** `state` with `from`'s tab dragged beside `to`'s, before it or after it (T2-21); the shown tab stays shown. */
export function withMovedTab<T extends FileTabs>(
  state: T,
  from: string,
  to: string,
  after: boolean,
): T {
  const tabs = reordered(state.tabs, (tab) => tab.path, from, to, after);
  return tabs === state.tabs ? state : { ...state, tabs };
}

/** `state` with `path`'s tab changed by `update`. */
export function withTab<T extends FileTabs>(
  state: T,
  path: string,
  update: (file: OpenFile) => OpenFile,
): T {
  return state.tabs.some((tab) => tab.path === path)
    ? { ...state, tabs: state.tabs.map((tab) => (tab.path === path ? update(tab) : tab)) }
    : state;
}

/** `state` after `from` was renamed or moved to `to` (P9): the tabs inside it follow. */
export function afterRename<T extends FileTabs>(state: T, from: string, to: string): T {
  const tabs = state.tabs.map((tab) => {
    const path = renamedPath(tab.path, from, to);
    return path === tab.path ? tab : { ...tab, path };
  });
  return state.shown === undefined
    ? { ...state, tabs }
    : { ...state, tabs, shown: renamedPath(state.shown, from, to) };
}

/** `state` after `target` went to the Trash (P9): its tabs close, the user having agreed, unsaved edits included. */
export function afterTrash<T extends FileTabs>(state: T, target: string): T {
  return state.tabs
    .filter((tab) => isWithin(tab.path, target))
    .reduce<T>((next, tab) => withoutTab(next, tab.path), state);
}

/**
 * Each tab's label (P10): the file's name, and its folder beside it when another open tab has the same name, as VS
 * Code does — the shortest end of the folder that tells them apart.
 */
export function tabLabels(paths: readonly string[]): { name: string; folder?: string }[] {
  return paths.map((path) => {
    const name = nameOf(path);
    const twins = paths.filter((other) => other !== path && nameOf(other) === name);
    if (twins.length === 0) return { name };
    const dirs = parentOf(path).split('/');
    for (let take = 1; take <= dirs.length; take += 1) {
      const end = dirs.slice(-take).join('/');
      const clash = twins.some((twin) => {
        const theirs = parentOf(twin).split('/');
        return theirs.slice(-take).join('/') === end;
      });
      if (!clash) return { name, folder: end === '' ? '.' : end };
    }
    return { name, folder: parentOf(path) === '' ? '.' : parentOf(path) };
  });
}

/** The lowest number no open untitled tab has, as VS Code numbers them. */
export function nextUntitled(state: FileTabs): number {
  const taken = new Set(state.tabs.map((tab) => tab.untitled));
  let number = 1;
  while (taken.has(number)) number += 1;
  return number;
}

/** `state` with a new untitled tab, shown (T2-33): a double-click on the tab row's blank part. */
export function withNewUntitled<T extends FileTabs>(state: T): T {
  return withOpened(state, untitledFile(nextUntitled(state)));
}

/** The untitled tabs that have text, for main to keep across a restart (ADR 0008 amended). */
export function untitledTexts(state: FileTabs | undefined): UntitledText[] {
  return (state?.tabs ?? []).flatMap((tab) =>
    tab.untitled === undefined || tab.buffer === ''
      ? []
      : [{ number: tab.untitled, text: tab.buffer }],
  );
}

/** `state` with the untitled tabs kept from the last run, after the open ones; the first shows if none did. */
export function withRestoredUntitled<T extends FileTabs>(
  state: T,
  kept: readonly UntitledText[],
): T {
  const fresh = kept
    .filter((tab) => !state.tabs.some((open) => open.untitled === tab.number))
    .map((tab) => untitledFile(tab.number, tab.text));
  const first = fresh[0];
  if (first === undefined) return state;
  return { ...state, tabs: [...state.tabs, ...fresh], shown: state.shown ?? first.path };
}

/**
 * `state` after the untitled tab `key` was saved as `path` (T2-33): the tab becomes the file's, in the same place and
 * shown if it was. Another tab already on `path` closes: the user chose to replace that file.
 */
export function afterSavedUntitled<T extends FileTabs>(
  state: T,
  key: string,
  path: string,
  text: string,
  hash: string,
): T {
  const tabs = state.tabs
    .filter((tab) => tab.path !== path)
    .map((tab) => (tab.path === key ? loaded(path, text, hash) : tab));
  const shown = state.shown === key || state.shown === path ? path : state.shown;
  return { ...state, tabs, ...(shown === undefined ? {} : { shown }) };
}
