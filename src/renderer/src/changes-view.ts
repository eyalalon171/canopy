/** What the *Changes* tab shows (sprint 2.2), apart from React: the groups, each row's text, and the messages. */
import type { ChangedFile, ChangeGroup, ChangeList, CommitFile, FileDiff } from '../../shared/api';

export interface ChangeGroupView {
  readonly group: ChangeGroup;
  readonly title: string;
  readonly files: readonly ChangedFile[];
}

const TITLES: Record<ChangeGroup, string> = {
  staged: 'Staged',
  unstaged: 'Changes',
  conflicts: 'Conflicts',
};

/** The list's groups that have files, staged first, as VS Code's Source Control shows them. */
export function groupsOf(files: readonly ChangedFile[]): ChangeGroupView[] {
  return (['staged', 'unstaged', 'conflicts'] as const)
    .map((group) => ({
      group,
      title: TITLES[group],
      files: files.filter((f) => f.group === group),
    }))
    .filter((view) => view.files.length > 0);
}

/** The number on the tab: changed files, a file both staged and unstaged counted once, plus those past the cap. */
export function changeCount(list: ChangeList | undefined): number | undefined {
  if (list?.kind !== 'listed') return undefined;
  return new Set(list.files.map((f) => f.path)).size + list.more;
}

function split(path: string): { folder: string; name: string } {
  const trimmed = path.endsWith('/') ? path.slice(0, -1) : path;
  const slash = trimmed.lastIndexOf('/');
  return slash < 0
    ? { folder: '', name: trimmed }
    : { folder: trimmed.slice(0, slash), name: trimmed.slice(slash + 1) };
}

export interface RowText {
  /** The file's name; a rename's is "old → new". */
  readonly name: string;
  /** Its folder, shown dimmed; empty at the top. */
  readonly folder: string;
  /** The whole path, for the tooltip. */
  readonly title: string;
}

export function rowText(file: ChangedFile | CommitFile): RowText {
  const { folder, name } = split(file.path);
  if (file.oldPath === undefined) return { name, folder, title: file.path };
  const old = split(file.oldPath);
  const from = old.folder === folder ? old.name : file.oldPath;
  return { name: `${from} → ${name}`, folder, title: `${file.oldPath} → ${file.path}` };
}

const LETTER_TITLES: Record<ChangedFile['letter'], string> = {
  M: 'Modified',
  A: 'Added',
  D: 'Deleted',
  R: 'Renamed',
  C: 'Copied',
  T: 'Type changed',
  U: 'Untracked',
  '!': 'Conflict',
};

export function letterTitle(file: Pick<ChangedFile, 'letter'>): string {
  return LETTER_TITLES[file.letter];
}

/**
 * What the diff compares, above it, in VS Code's words: a staged row is the last commit (`HEAD`) against the index, an
 * unstaged one the index against the working tree. A rename names its old path, since its sides may be the same.
 */
export function diffHeading(file: ChangedFile): string {
  const sides =
    file.letter === 'U'
      ? 'Untracked'
      : file.group === 'staged'
        ? 'HEAD ↔ Index'
        : 'Index ↔ Working Tree';
  const from = file.oldPath === undefined ? '' : ` · renamed from ${file.oldPath}`;
  return `${sides}${from}`;
}

/** Why there's no list, or undefined when there is one. */
export function listMessage(list: ChangeList | undefined): string | undefined {
  if (list === undefined) return 'Reading changes…';
  if (list.kind === 'listed') return list.files.length === 0 ? 'No changes' : undefined;
  switch (list.reason) {
    case 'not-git':
      return 'Not a git folder';
    case 'gone':
      return 'Folder gone';
    case 'unknown':
      return 'Not available for this session';
  }
}

/** Why a file has no text diff, or undefined when it has one. */
export function diffMessage(diff: FileDiff): string | undefined {
  if (diff.kind === 'text') return undefined;
  switch (diff.reason) {
    case 'binary':
      return 'Binary file';
    case 'too-large':
      return 'Too large to show here';
    case 'submodule':
      return 'A repository of its own: look inside it from a shell or VS Code';
    case 'conflict':
      return 'A merge conflict: resolve it in Claude’s terminal, a shell or VS Code';
    case 'stale':
      return 'No longer changed';
  }
}

/** Whether two rows are the same row of the list. */
export function sameRow(
  a: { readonly group: ChangeGroup; readonly path: string } | undefined,
  b: { readonly group: ChangeGroup; readonly path: string } | undefined,
): boolean {
  return a !== undefined && b !== undefined && a.group === b.group && a.path === b.path;
}
