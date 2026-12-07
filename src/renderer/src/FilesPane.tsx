/**
 * The *Files* tab (sprint 2.3): the session's folder as a tree, and the clicked file in Monaco's editor. Each
 * session's open folders and file are kept by App (`FilesState`), so they and any unsaved text stay across switches.
 * Every read and write goes through main, which checks it (ADR 0014).
 */
import { useEffect, useEffectEvent, useState, type DragEvent, type MouseEvent } from 'react';

import type {
  ChangeLetter,
  FileText,
  FolderEntry,
  FolderListing,
  SessionState,
} from '../../shared/api';
import { CodeEditor } from './CodeEditor';
import {
  afterReread,
  childPath,
  isDirty,
  isWithin,
  keptMine,
  nameOf,
  nameProblem,
  openedFile,
  parentOf,
  reloaded,
  renamedPath,
  savedAs,
  type OpenFile,
} from './files-view';
import { CHANGES_POLL_MS } from './useChangeList';
import { FILE_PATH_DRAG_TYPE, type FilesTarget } from './terminal-linker';

/** A session's *Files* tab, as App keeps it. */
export interface FilesState {
  /** Open folders, by path. */
  readonly open: readonly string[];
  readonly file?: OpenFile;
  /**
   * The last file ⌘-clicked in a terminal (sprint 2.9, P3): opened once per `seq`, and the editor put at its line
   * once. It stays, so the tab knows the request was handled.
   */
  readonly goTo?: {
    readonly path: string;
    readonly line?: number;
    readonly column?: number;
    readonly seq: number;
  };
}

export const EMPTY_FILES: FilesState = { open: [] };

let goTos = 0;

/**
 * `files` showing `target`, a path from a terminal link (sprint 2.9, P3): the folders down to it expanded, and a file
 * asked to open at its line.
 */
export function withGoTo(files: FilesState, target: FilesTarget): FilesState {
  const folders: string[] = [];
  for (let dir = target.folder ? target.path : parentOf(target.path); dir !== '';) {
    folders.push(dir);
    dir = parentOf(dir);
  }
  const open = [...files.open, ...folders.reverse().filter((dir) => !files.open.includes(dir))];
  if (target.folder) return { ...files, open };
  goTos += 1;
  const { path, line, column } = target;
  return {
    ...files,
    open,
    goTo: {
      path,
      seq: goTos,
      ...(line === undefined ? {} : { line }),
      ...(column === undefined ? {} : { column }),
    },
  };
}

type Editing =
  | { readonly kind: 'newFile' | 'newFolder'; readonly dir: string }
  | { readonly kind: 'rename'; readonly path: string };

const DRAG_TYPE = 'application/x-canopy-path';

export interface FilesPaneProps {
  readonly sessionId: string;
  /** The session's folder, for a dragged entry's absolute path (sprint 2.9, P7). */
  readonly folder: string;
  readonly files: FilesState;
  readonly onFiles: (update: (files: FilesState) => FilesState) => void;
  readonly listings: ReadonlyMap<string, FolderListing>;
  readonly onRefresh: () => void;
  readonly tints: {
    readonly files: ReadonlyMap<string, ChangeLetter>;
    readonly folders: ReadonlySet<string>;
  };
  /** The session's state: the open file is read again when it changes, as the tree is. */
  readonly sessionState: SessionState | undefined;
}

function listingMessage(listing: FolderListing): string | undefined {
  if (listing.kind === 'listed') return listing.entries.length === 0 ? 'Empty' : undefined;
  switch (listing.reason) {
    case 'gone':
      return 'Gone';
    case 'unknown':
      return 'Not available for this session';
    case 'refused':
      return 'Can’t be opened here';
  }
}

export function FilesPane({
  sessionId,
  folder: sessionFolder,
  files,
  onFiles,
  listings,
  onRefresh,
  tints,
  sessionState,
}: FilesPaneProps) {
  const [editing, setEditing] = useState<Editing>();
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState<string>();
  const [tick, setTick] = useState(0);
  const file = files.file;
  const path = file?.path;

  const reread = useEffectEvent((target: string, text: FileText) => {
    onFiles((state) =>
      state.file?.path === target ? { ...state, file: afterReread(state.file, text) } : state,
    );
  });

  // The open file, read again with the tree (P4): reloaded in place, or a bar when it has unsaved edits.
  useEffect(() => {
    if (path === undefined) return;
    let live = true;
    const readNow = () => {
      void window.canopy.readFile(sessionId, path).then((text) => {
        if (live) reread(path, text);
      });
    };
    readNow();
    const timer = setInterval(readNow, CHANGES_POLL_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [sessionId, path, sessionState, tick]);

  const refresh = () => {
    onRefresh();
    setTick((n) => n + 1);
  };

  /** Saves the open file (`text`: the editor's, when ⌘S gives it); true when it was saved. */
  const save = async (text = file?.buffer): Promise<boolean> => {
    if (file === undefined || file.message !== undefined || text === undefined) return false;
    const result = await window.canopy.saveFile({
      sessionId,
      path: file.path,
      text,
      baseHash: file.base?.hash ?? null,
    });
    if (result.kind === 'refused') setMessage(`Couldn’t save: ${result.reason}`);
    if (result.kind !== 'saved') return false;
    setMessage(undefined);
    onFiles((state) =>
      state.file?.path === file.path
        ? { ...state, file: savedAs(state.file, text, result.hash) }
        : state,
    );
    onRefresh();
    return true;
  };

  /** Asks about unsaved edits before they'd be dropped; true when it's fine to go on (P6). */
  const settle = async (): Promise<boolean> => {
    if (!isDirty(file) || file === undefined) return true;
    const choice = await window.canopy.askUnsaved(nameOf(file.path));
    if (choice === 'cancel') return false;
    return choice === 'discard' || (await save());
  };

  const openFile = async (target: string) => {
    if (target === path) return;
    if (!(await settle())) return;
    const text = await window.canopy.readFile(sessionId, target);
    setMessage(undefined);
    onFiles((state) => ({ ...state, file: openedFile(target, text) }));
  };

  // A file from a terminal link (sprint 2.9, P3), opened once per request; App expanded its folders.
  const goTo = files.goTo;
  const openGoTo = useEffectEvent((target: string) => {
    void openFile(target);
  });
  const goToPath = goTo?.path;
  const goToSeq = goTo?.seq;
  useEffect(() => {
    if (goToPath === undefined) return;
    // Opening is async (it may ask about unsaved edits first): started here, its state set when it settles.
    void Promise.resolve(goToPath).then(openGoTo);
  }, [goToPath, goToSeq]);
  const reveal =
    goTo?.line === undefined || goTo.path !== path
      ? undefined
      : { line: goTo.line, column: goTo.column ?? 1, seq: goTo.seq };

  const toggle = (folder: string) => {
    onFiles((state) => ({
      ...state,
      open: state.open.includes(folder)
        ? state.open.filter((p) => !isWithin(p, folder))
        : [...state.open, folder],
    }));
  };

  const startEditing = (next: Editing) => {
    setEditing(next);
    setDraft(next.kind === 'rename' ? nameOf(next.path) : '');
    setMessage(undefined);
    if (next.kind !== 'rename' && next.dir !== '') {
      onFiles((state) =>
        state.open.includes(next.dir) ? state : { ...state, open: [...state.open, next.dir] },
      );
    }
  };

  const rename = async (from: string, to: string): Promise<void> => {
    if (from === to) return;
    const result = await window.canopy.changeFile({ kind: 'rename', sessionId, from, to });
    if (result.kind === 'refused') {
      setMessage(result.reason);
      return;
    }
    onFiles((state) => ({
      open: state.open.map((p) => renamedPath(p, from, to)),
      ...(state.file === undefined
        ? {}
        : { file: { ...state.file, path: renamedPath(state.file.path, from, to) } }),
    }));
    onRefresh();
  };

  const commit = async () => {
    if (editing === undefined) return;
    const problem = nameProblem(draft);
    if (problem !== undefined) {
      setMessage(problem);
      return;
    }
    const current = editing;
    setEditing(undefined);
    if (current.kind === 'rename') {
      await rename(current.path, childPath(parentOf(current.path), draft));
      return;
    }
    const target = childPath(current.dir, draft);
    const result = await window.canopy.changeFile({ kind: current.kind, sessionId, path: target });
    if (result.kind === 'refused') {
      setMessage(result.reason);
      return;
    }
    onRefresh();
    if (current.kind === 'newFile') await openFile(target);
    else onFiles((state) => ({ ...state, open: [...state.open, target] }));
  };

  const trash = async (target: string) => {
    const result = await window.canopy.changeFile({ kind: 'trash', sessionId, path: target });
    if (result.kind === 'refused') setMessage(result.reason);
    if (result.kind !== 'done') return;
    // The user agreed to the Trash: an open file inside goes with it, unsaved edits included.
    onFiles((state) => ({
      open: state.open.filter((p) => !isWithin(p, target)),
      ...(state.file === undefined || isWithin(state.file.path, target)
        ? {}
        : { file: state.file }),
    }));
    onRefresh();
  };

  const menu = async (event: MouseEvent, entry?: { path: string; kind: 'file' | 'folder' }) => {
    event.preventDefault();
    event.stopPropagation();
    const dir =
      entry === undefined ? '' : entry.kind === 'folder' ? entry.path : parentOf(entry.path);
    const items = [
      { id: 'newFile', label: 'New File' },
      { id: 'newFolder', label: 'New Folder' },
      ...(entry === undefined
        ? []
        : [
            { id: 'rename', label: 'Rename…' },
            { id: 'trash', label: 'Move to Trash' },
          ]),
    ];
    const chosen = await window.canopy.popupMenu(items);
    if (chosen === 'newFile' || chosen === 'newFolder') startEditing({ kind: chosen, dir });
    else if (chosen === 'rename' && entry !== undefined)
      startEditing({ kind: 'rename', path: entry.path });
    else if (chosen === 'trash' && entry !== undefined) await trash(entry.path);
  };

  const drop = (event: DragEvent, folder: string) => {
    const from = event.dataTransfer.getData(DRAG_TYPE);
    if (from === '') return;
    event.preventDefault();
    event.stopPropagation();
    if (isWithin(folder, from) || parentOf(from) === folder) return;
    void rename(from, childPath(folder, nameOf(from)));
  };

  const nameInput = (depth: number) => (
    <div className="tree-row tree-input" style={{ paddingLeft: 8 + depth * 12 }}>
      <input
        aria-label={
          editing?.kind === 'rename'
            ? 'New name'
            : editing?.kind === 'newFolder'
              ? 'Folder name'
              : 'File name'
        }
        // Focus is where the user just asked to type.
        autoFocus
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void commit();
          if (event.key === 'Escape') setEditing(undefined);
        }}
        onBlur={() => {
          setEditing(undefined);
        }}
      />
    </div>
  );

  const row = (dir: string, entry: FolderEntry, depth: number) => {
    const entryPath = childPath(dir, entry.name);
    if (editing?.kind === 'rename' && editing.path === entryPath) {
      return <div key={entryPath}>{nameInput(depth)}</div>;
    }
    const folder = entry.kind === 'folder';
    const outside = entry.link === 'outside' || entry.link === 'broken';
    const expanded = folder && files.open.includes(entryPath);
    const letter = tints.files.get(entryPath);
    const tinted = letter ?? (folder && tints.folders.has(entryPath) ? 'folder' : undefined);
    const dirty = path === entryPath && isDirty(file);
    return (
      <div key={entryPath}>
        <div
          role="treeitem"
          tabIndex={0}
          className="tree-row"
          style={{ paddingLeft: 8 + depth * 12 }}
          aria-selected={path === entryPath}
          {...(folder ? { 'aria-expanded': expanded } : {})}
          data-ignored={entry.ignored === true}
          data-tint={tinted}
          title={
            entry.link === 'outside'
              ? 'A link to outside the session’s folder: not followed'
              : entry.link === 'broken'
                ? 'A link to nothing'
                : entryPath
          }
          draggable
          onDragStart={(event) => {
            event.dataTransfer.setData(DRAG_TYPE, entryPath);
            // A drop on a terminal types it (sprint 2.9, P7).
            event.dataTransfer.setData(FILE_PATH_DRAG_TYPE, `${sessionFolder}/${entryPath}`);
          }}
          onDragOver={(event) => {
            if (folder && !outside) event.preventDefault();
          }}
          onDrop={(event) => {
            if (folder && !outside) drop(event, entryPath);
          }}
          onClick={() => {
            if (outside) return;
            if (folder) toggle(entryPath);
            else void openFile(entryPath);
          }}
          onKeyDown={(event) => {
            // As VS Code: Enter opens, F2 renames, ⌘⌫ or Delete moves to the Trash.
            if (event.key === 'Enter' && !outside) {
              if (folder) toggle(entryPath);
              else void openFile(entryPath);
            } else if (event.key === 'F2') {
              startEditing({ kind: 'rename', path: entryPath });
            } else if (event.key === 'Delete' || (event.key === 'Backspace' && event.metaKey)) {
              void trash(entryPath);
            }
          }}
          onContextMenu={(event) => {
            void menu(event, { path: entryPath, kind: entry.kind });
          }}
        >
          <span className="tree-chevron" aria-hidden="true">
            {folder ? (expanded ? '▾' : '▸') : ''}
          </span>
          <span className="tree-name">{entry.name}</span>
          {entry.link !== undefined && (
            <span className="tree-link" aria-hidden="true">
              ↗
            </span>
          )}
          {dirty && <span className="unsaved-dot" aria-label="unsaved" />}
          {letter !== undefined && (
            <span className="change-letter" data-letter={letter}>
              {letter}
            </span>
          )}
        </div>
        {expanded && folderBody(entryPath, depth + 1)}
      </div>
    );
  };

  const folderBody = (dir: string, depth: number) => {
    const listing = listings.get(dir);
    const adding = editing !== undefined && editing.kind !== 'rename' && editing.dir === dir;
    const note = listing === undefined ? undefined : listingMessage(listing);
    return (
      <>
        {adding && nameInput(depth)}
        {note !== undefined && !adding && (
          <div className="tree-note" style={{ paddingLeft: 20 + depth * 12 }}>
            {note}
          </div>
        )}
        {listing?.kind === 'listed' && listing.entries.map((entry) => row(dir, entry, depth))}
        {listing?.kind === 'listed' && listing.more > 0 && (
          <div className="tree-note" style={{ paddingLeft: 20 + depth * 12 }}>
            {listing.more.toLocaleString()} more not listed
          </div>
        )}
      </>
    );
  };

  return (
    <div className="changes-pane files-pane">
      <div className="changes-side">
        <div className="changes-toolbar">
          <button
            type="button"
            onClick={() => {
              startEditing({ kind: 'newFile', dir: '' });
            }}
          >
            New File
          </button>
          <span className="spacer" />
          <button type="button" onClick={refresh}>
            Refresh
          </button>
        </div>
        {message !== undefined && <p className="files-problem">{message}</p>}
        <div
          className="tree"
          role="tree"
          aria-label="Files"
          onContextMenu={(event) => {
            void menu(event);
          }}
          onDragOver={(event) => {
            event.preventDefault();
          }}
          onDrop={(event) => {
            drop(event, '');
          }}
        >
          {folderBody('', 0)}
        </div>
      </div>
      <div className="changes-diff">
        {file === undefined ? (
          <p className="changes-message">Select a file to open it</p>
        ) : (
          <>
            <div className="diff-header">
              <span className="diff-path">{file.path}</span>
              {isDirty(file) && <span className="diff-sides">unsaved · ⌘S to save</span>}
            </div>
            {file.disk?.kind === 'changed' && file.disk.kept !== true && (
              <div className="file-bar" role="alert">
                Changed on disk.
                <button
                  type="button"
                  onClick={() => {
                    onFiles((state) =>
                      state.file === undefined ? state : { ...state, file: reloaded(state.file) },
                    );
                  }}
                >
                  Reload
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onFiles((state) =>
                      state.file === undefined ? state : { ...state, file: keptMine(state.file) },
                    );
                  }}
                >
                  Keep mine
                </button>
              </div>
            )}
            {file.disk?.kind === 'deleted' && (
              <div className="file-bar" role="alert">
                Deleted on disk. Saving puts it back.
              </div>
            )}
            {file.message !== undefined ? (
              <p className="changes-message">{file.message}</p>
            ) : (
              <CodeEditor
                path={file.path}
                text={file.buffer}
                load={file.load}
                {...(reveal === undefined ? {} : { reveal })}
                onChange={(text) => {
                  onFiles((state) =>
                    state.file?.path === file.path
                      ? { ...state, file: { ...state.file, buffer: text } }
                      : state,
                  );
                }}
                onSave={(text) => {
                  void save(text);
                }}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
