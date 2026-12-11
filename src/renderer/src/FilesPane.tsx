/**
 * The *Files* tab (sprint 2.3): the session's folder as a tree, and the open files in Monaco's editor, as tabs above
 * it, one shown (sprint 2.10, T2-13). Each session's open folders and files are kept by App (`FilesState`), so they and
 * any unsaved text stay across switches. Every read and write goes through main, which checks it (ADR 0014).
 */
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
} from 'react';

import type {
  ChangeLetter,
  FileText,
  FolderEntry,
  FolderListing,
  SessionState,
} from '../../shared/api';
import { CodeEditor, forgetFile } from './CodeEditor';
import {
  afterRename,
  afterReread,
  afterTrash,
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
  shownFile,
  tabLabels,
  withMovedTab,
  withOpened,
  withoutTab,
  withShown,
  withTab,
  type FileTabs,
  type OpenFile,
} from './files-view';
import { CHANGES_POLL_MS } from './useChangeList';
import { tabDragHandlers } from './tab-drag';
import { FILE_PATH_DRAG_TYPE, type FilesTarget } from './terminal-linker';

/** A session's *Files* tab, as App keeps it: open folders, and open files as tabs (sprint 2.10). */
export interface FilesState extends FileTabs {
  /** Open folders, by path. */
  readonly open: readonly string[];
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

export const EMPTY_FILES: FilesState = { open: [], tabs: [] };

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
  /** The session's state: the shown file is read again when it changes, as the tree is. */
  readonly sessionState: SessionState | undefined;
  /** Bumped by ⌘W: the shown file's tab closes, asking first if it has unsaved edits (sprint 2.10, P8). */
  readonly closeRequest: number;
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
  closeRequest,
}: FilesPaneProps) {
  const [editing, setEditing] = useState<Editing>();
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState<string>();
  const [tick, setTick] = useState(0);
  const file = shownFile(files);
  const path = file?.path;

  const reread = useEffectEvent((target: string, text: FileText) => {
    onFiles((state) => withTab(state, target, (tab) => afterReread(tab, text)));
  });

  // The shown file, read again with the tree (P4), and when its tab shows (2.10, P9): reloaded in place, or a bar
  // when it has unsaved edits.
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

  /** Saves an open file (`text`: the editor's, when ⌘S gives it); true when it was saved. */
  const save = async (target: OpenFile, text = target.buffer): Promise<boolean> => {
    if (target.message !== undefined) return false;
    const result = await window.canopy.saveFile({
      sessionId,
      path: target.path,
      text,
      baseHash: target.base?.hash ?? null,
    });
    if (result.kind === 'refused') setMessage(`Couldn’t save: ${result.reason}`);
    if (result.kind !== 'saved') return false;
    setMessage(undefined);
    onFiles((state) => withTab(state, target.path, (tab) => savedAs(tab, text, result.hash)));
    onRefresh();
    return true;
  };

  /** Closes a file's tab (P8), asking first when it has unsaved edits; the tab beside it shows. */
  const closeTab = async (target: string) => {
    const tab = files.tabs.find((t) => t.path === target);
    if (tab === undefined) return;
    if (isDirty(tab)) {
      const choice = await window.canopy.askUnsaved(nameOf(tab.path));
      if (choice === 'cancel') return;
      if (choice === 'save' && !(await save(tab))) return;
    }
    onFiles((state) => withoutTab(state, target));
    forgetFile(sessionId, target);
  };

  // ⌘W (P3): the shown tab, once per request made while *Files* shows.
  const handledClose = useRef(closeRequest);
  const closeShown = useEffectEvent(() => {
    if (path !== undefined) void closeTab(path);
  });
  useEffect(() => {
    if (handledClose.current === closeRequest) return;
    handledClose.current = closeRequest;
    closeShown();
  }, [closeRequest]);

  /** Opens a file in a tab, or shows its tab if it's open (P6): nothing asks, the other tabs keep their edits. */
  const openFile = async (target: string) => {
    if (files.tabs.some((tab) => tab.path === target)) {
      onFiles((state) => withShown(state, target));
      return;
    }
    const text = await window.canopy.readFile(sessionId, target);
    setMessage(undefined);
    onFiles((state) => withOpened(state, openedFile(target, text)));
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
    for (const tab of files.tabs) {
      if (isWithin(tab.path, from)) forgetFile(sessionId, tab.path);
    }
    onFiles((state) => ({
      ...afterRename(state, from, to),
      open: state.open.map((p) => renamedPath(p, from, to)),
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
    // The user agreed to the Trash: open files inside go with it, unsaved edits included (P9).
    for (const tab of files.tabs) {
      if (isWithin(tab.path, target)) forgetFile(sessionId, tab.path);
    }
    onFiles((state) => ({
      ...afterTrash(state, target),
      open: state.open.filter((p) => !isWithin(p, target)),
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
    const dirty = isDirty(files.tabs.find((tab) => tab.path === entryPath));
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
        {files.tabs.length > 0 && (
          <FileTabRow
            tabs={files.tabs}
            shown={path}
            onShow={(target) => {
              onFiles((state) => withShown(state, target));
            }}
            onClose={(target) => void closeTab(target)}
            onMove={(from, to, after) => {
              onFiles((state) => withMovedTab(state, from, to, after));
            }}
          />
        )}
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
                    onFiles((state) => withTab(state, file.path, reloaded));
                  }}
                >
                  Reload
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onFiles((state) => withTab(state, file.path, keptMine));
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
                scope={sessionId}
                path={file.path}
                text={file.buffer}
                load={file.load}
                {...(reveal === undefined ? {} : { reveal })}
                onChange={(text) => {
                  onFiles((state) =>
                    withTab(state, file.path, (tab) => ({ ...tab, buffer: text })),
                  );
                }}
                onSave={(text) => {
                  void save(file, text);
                }}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** The open files' tabs above the editor (sprint 2.10, P6–P10); a tab drags to another place in the row (T2-21). */
function FileTabRow({
  tabs,
  shown,
  onShow,
  onClose,
  onMove,
}: {
  readonly tabs: readonly OpenFile[];
  readonly shown: string | undefined;
  readonly onShow: (path: string) => void;
  readonly onClose: (path: string) => void;
  readonly onMove: (from: string, to: string, after: boolean) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const labels = tabLabels(tabs.map((tab) => tab.path));

  // The shown tab scrolls into view when the row is full (P10).
  useEffect(() => {
    row.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [shown, tabs.length]);

  return (
    <div
      className="file-tabs"
      role="tablist"
      aria-label="Open files"
      ref={row}
      onWheel={(event) => {
        // A mouse's wheel scrolls the row sideways, as VS Code's tabs do; a trackpad's sideways swipe already does.
        if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
          event.currentTarget.scrollLeft += event.deltaY;
        }
      }}
    >
      {tabs.map((tab, i) => {
        const label = labels[i] ?? { name: nameOf(tab.path) };
        const dirty = isDirty(tab);
        return (
          <span
            key={tab.path}
            className={`file-tab${tab.path === shown ? ' open' : ''}${dirty ? ' dirty' : ''}`}
            onAuxClick={(event) => {
              // A middle click closes, as in VS Code.
              if (event.button === 1) onClose(tab.path);
            }}
            {...tabDragHandlers('file', tab.path, onMove)}
          >
            <button
              type="button"
              role="tab"
              className="file-tab-button"
              aria-selected={tab.path === shown}
              title={tab.path}
              onClick={() => {
                onShow(tab.path);
              }}
            >
              {label.name}
              {label.folder !== undefined && (
                <span className="file-tab-folder">{label.folder}</span>
              )}
            </button>
            <button
              type="button"
              className="file-tab-close"
              aria-label={`Close ${label.name}`}
              title={dirty ? 'Unsaved: close, asking first' : 'Close'}
              onClick={() => {
                onClose(tab.path);
              }}
            >
              {dirty && <span className="unsaved-dot" aria-label="unsaved" />}
              <span className="file-tab-x" aria-hidden="true">
                ×
              </span>
            </button>
          </span>
        );
      })}
    </div>
  );
}
