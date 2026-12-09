/**
 * Links and drops in a terminal (sprint 2.9, ADR 0019): paths and URLs open on ⌘-click, and files dropped on it type
 * their paths. Claude's pane and the shells attach the same way.
 *
 * - **Paths** are found in the line under the pointer (`findLinks`), and each is resolved by main against the
 *   session's folder. Only what main resolves is a link: inside the folder it opens in *Files*, outside it in the
 *   editor. The window never sees an outside file's path, nor reads it.
 * - **URLs** in plain text are found the same way; OSC 8 links, as Claude prints them, come through xterm.js's
 *   `linkHandler`, which replaces its default (a page `confirm`, then `window.open`). Main opens only `http` and
 *   `https`.
 * - **⌘** (Ctrl off macOS) is needed to open, as in VS Code's terminal: a plain click focuses and selects as before.
 *   The underline shows while it's held; a tooltip says what a ⌘-click does.
 * - **A drop** types its paths at the cursor as a paste, escaped as macOS Terminal does: Claude turns a pasted image
 *   path into an image, and a typed one stays text (sprint 2.9 Log, P1). A drop on a terminal's tab does the same, and
 *   is how an entry dragged from *Files* reaches one: only one tab shows at a time (P7).
 */
import type { IBufferRange, IDisposable, ILink, Terminal } from '@xterm/xterm';

import type { TerminalPath } from '../../shared/api';
import { dropText, fileUrlPath, findLinks } from './terminal-links';

/** A path inside the session's folder, to open in *Files*. */
export interface FilesTarget {
  readonly path: string;
  readonly folder: boolean;
  readonly line?: number;
  readonly column?: number;
}

export interface LinkHost {
  /** The pane's key (a session's or a shell's), by which a drop on its tab finds it. */
  readonly key: string;
  /** The session the terminal belongs to, once it's known. */
  sessionId(): string | undefined;
  /** Opens a path inside the session's folder in its *Files* tab. */
  openInFiles(target: FilesTarget): void;
}

/** The drag type *Files* sets on a dragged entry: its absolute path, for a drop on a terminal (P7). */
export const FILE_PATH_DRAG_TYPE = 'application/x-canopy-file-path';

const MAC = navigator.platform.startsWith('Mac');
/** The key a click needs to open a link: ⌘ on macOS, Ctrl elsewhere, as VS Code's terminal. */
const KEY = MAC ? '⌘' : 'Ctrl';
const held = (event: MouseEvent | KeyboardEvent) => (MAC ? event.metaKey : event.ctrlKey);

/** Each open terminal's way to type dropped paths, by its pane's key: for a drop on its tab (P7). */
const typists = new Map<string, (text: string) => boolean>();

/** Whether a drag carries files or a *Files* entry: something a terminal types the path of. */
function carriesPaths(data: DataTransfer | null): boolean {
  const types = data?.types ?? [];
  return types.includes('Files') || types.includes(FILE_PATH_DRAG_TYPE);
}

/** What a drop types: a *Files* entry's path, or each dropped file's, escaped. */
function droppedText(data: DataTransfer): string {
  const inside = data.getData(FILE_PATH_DRAG_TYPE);
  return dropText(
    inside === '' ? [...data.files].map((file) => window.canopy.pathForFile(file)) : [inside],
  );
}

interface DropEvent {
  readonly dataTransfer: DataTransfer | null;
  readonly currentTarget: EventTarget | null;
  preventDefault(): void;
}

/**
 * Handlers for a terminal's tab (P7): a dragged file or *Files* entry dropped on it is typed into that terminal, and
 * `onTyped` then shows it. The tab is marked while something droppable is over it.
 */
export function tabDropHandlers(paneKey: string, onTyped: () => void) {
  const mark = (event: DropEvent, on: boolean) => {
    if (event.currentTarget instanceof HTMLElement) {
      event.currentTarget.classList.toggle('drop-target', on);
    }
  };
  return {
    onDragOver: (event: DropEvent) => {
      if (!carriesPaths(event.dataTransfer) || !typists.has(paneKey)) return;
      event.preventDefault();
      if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'copy';
      mark(event, true);
    },
    onDragLeave: (event: DropEvent) => {
      mark(event, false);
    },
    onDrop: (event: DropEvent) => {
      mark(event, false);
      const data = event.dataTransfer;
      if (data === null || !carriesPaths(data)) return;
      event.preventDefault();
      const text = droppedText(data);
      if (text !== '' && typists.get(paneKey)?.(text) === true) onTyped();
    },
  };
}

/** How long main's answer for a path is reused while the pointer moves over the same text. */
const RESOLVE_TTL_MS = 3000;
/** How long the pointer rests on a link before its tooltip shows. */
const TIP_DELAY_MS = 500;
/** How long a note (an editor that didn't open, …) stays. */
const NOTE_MS = 4000;

const resolved = new Map<string, { readonly at: number; readonly answer: Promise<TerminalPath> }>();

function resolvePath(sessionId: string, path: string): Promise<TerminalPath> {
  const key = `${sessionId}\n${path}`;
  const now = Date.now();
  const cached = resolved.get(key);
  if (cached !== undefined && now - cached.at < RESOLVE_TTL_MS) return cached.answer;
  const answer = window.canopy.resolveTerminalPath(sessionId, path);
  resolved.set(key, { at: now, answer });
  if (resolved.size > 500) {
    for (const [k, v] of resolved) if (now - v.at >= RESOLVE_TTL_MS) resolved.delete(k);
  }
  return answer;
}

/** A line as text, with each character's cell, joining the rows a long line wrapped onto. */
interface LineText {
  readonly text: string;
  /** Per character of `text`: its cell, 1-based as xterm's ranges are, and its width. */
  readonly cells: readonly { readonly x: number; readonly y: number; readonly width: number }[];
}

function lineAt(term: Terminal, bufferLine: number): LineText | undefined {
  const buffer = term.buffer.active;
  let first = bufferLine - 1;
  while (first > 0 && buffer.getLine(first)?.isWrapped === true) first -= 1;
  let text = '';
  const cells: { x: number; y: number; width: number }[] = [];
  const cell = buffer.getNullCell();
  for (let y = first; y < buffer.length; y++) {
    const line = buffer.getLine(y);
    if (line === undefined || (y > first && !line.isWrapped)) break;
    const length = line.translateToString(true).length === 0 ? 0 : line.length;
    for (let x = 0; x < length; x++) {
      line.getCell(x, cell);
      const width = cell.getWidth();
      if (width === 0) continue;
      const chars = cell.getChars() || ' ';
      for (let i = 0; i < chars.length; i++) cells.push({ x: x + 1, y: y + 1, width });
      text += chars;
    }
  }
  return cells.length === 0 ? undefined : { text: text.trimEnd(), cells };
}

function rangeOf(line: LineText, start: number, end: number): IBufferRange | undefined {
  const from = line.cells[start];
  const to = line.cells[end - 1];
  if (from === undefined || to === undefined) return undefined;
  return { start: { x: from.x, y: from.y }, end: { x: to.x + to.width - 1, y: to.y } };
}

/** Attaches links and drops to `term`, open in `element`. Dispose to detach. */
export function attachLinks(term: Terminal, element: HTMLElement, host: LinkHost): IDisposable {
  let meta = false;
  term.onResize((e) => {
    console.log('T222 resize', host.key, e.cols, e.rows, performance.now().toFixed(0));
  });
  term.onRender((e) => {
    console.log('T222 render', host.key, e.start, e.end, performance.now().toFixed(0));
  });
  term.onScroll((y) => {
    console.log('T222 scroll', host.key, y, performance.now().toFixed(0));
  });
  // T2-22, temporary: every pointer event the terminal gets, to catch what drops a hovered link on Linux CI.
  for (const type of ['mouseenter', 'mouseleave', 'mousemove'] as const) {
    (term.element ?? element).addEventListener(type, (e) => {
      console.log(
        'T222',
        type,
        host.key,
        e.clientX,
        e.clientY,
        (e.target as HTMLElement).className,
        performance.now().toFixed(0),
      );
    });
  }
  /** The link under the pointer, whose underline follows ⌘. */
  let hovered: ILink | undefined;

  // Inside xterm's own element, with `xterm-hover`, so the pointer over it doesn't reach the links beneath.
  const tipParent = term.element ?? element;
  const tip = document.createElement('div');
  tip.className = 'terminal-link-tip xterm-hover';
  tip.hidden = true;
  tipParent.append(tip);
  let tipTimer: ReturnType<typeof setTimeout> | undefined;
  let noteTimer: ReturnType<typeof setTimeout> | undefined;

  const place = (event: MouseEvent) => {
    const box = tipParent.getBoundingClientRect();
    tip.style.left = `${String(Math.max(0, event.clientX - box.left))}px`;
    tip.style.top = `${String(Math.max(0, event.clientY - box.top + 16))}px`;
  };
  const showTip = (event: MouseEvent, text: string) => {
    clearTimeout(tipTimer);
    if (noteTimer !== undefined) return;
    console.log('T222 showTip', host.key, text, performance.now().toFixed(0));
    tipTimer = setTimeout(() => {
      console.log('T222 tipShown', host.key, performance.now().toFixed(0));
      tip.textContent = text;
      tip.classList.remove('note');
      place(event);
      tip.hidden = false;
    }, TIP_DELAY_MS);
  };
  const hideTip = () => {
    console.log(
      'T222 hideTip',
      host.key,
      performance.now().toFixed(0),
      (new Error().stack ?? '').split('\n').slice(2, 6).join(' | '),
    );
    clearTimeout(tipTimer);
    if (noteTimer === undefined) tip.hidden = true;
  };
  /** A short note where the pointer is, for a click that couldn't open anything. */
  const note = (event: MouseEvent, text: string) => {
    clearTimeout(tipTimer);
    clearTimeout(noteTimer);
    tip.textContent = text;
    tip.classList.add('note');
    place(event);
    tip.hidden = false;
    noteTimer = setTimeout(() => {
      noteTimer = undefined;
      tip.hidden = true;
    }, NOTE_MS);
  };

  const decorate = (link: ILink | undefined) => {
    if (link?.decorations === undefined) return;
    link.decorations.underline = meta;
    link.decorations.pointerCursor = meta;
  };
  const onKey = (event: KeyboardEvent) => {
    if (held(event) === meta) return;
    meta = held(event);
    decorate(hovered);
  };
  const onBlur = () => {
    meta = false;
    decorate(hovered);
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);
  window.addEventListener('blur', onBlur);

  const openUrl = (event: MouseEvent, url: string) => {
    void window.canopy.openLink(url).then((opened) => {
      if (!opened) note(event, 'Only http and https links open in the browser.');
    });
  };

  const openPath = async (event: MouseEvent, path: string, line?: number, column?: number) => {
    const sessionId = host.sessionId();
    if (sessionId === undefined) return;
    const answer = await resolvePath(sessionId, path);
    if (answer.kind === 'files') {
      host.openInFiles({
        path: answer.path,
        folder: answer.folder,
        ...(line === undefined ? {} : { line }),
        ...(column === undefined ? {} : { column }),
      });
    } else if (answer.kind === 'editor') {
      if (answer.editor === undefined) {
        note(event, 'No editor was found. Choose one in Settings.');
        return;
      }
      const result = await window.canopy.openPathInEditor(sessionId, path);
      if (result.kind === 'failed') note(event, result.reason);
    } else {
      note(event, 'That file isn’t there.');
    }
  };

  const tipFor = (answer: TerminalPath): string | undefined => {
    if (answer.kind === 'files') return `${KEY}-click to open in Files`;
    if (answer.kind === 'editor') {
      return answer.editor === undefined
        ? 'No editor found: choose one in Settings'
        : `${KEY}-click to open in ${answer.editor}`;
    }
    return undefined;
  };

  const linkOf = (
    range: IBufferRange,
    text: string,
    tipText: string,
    open: (event: MouseEvent) => void,
  ): ILink => {
    const link: ILink = {
      range,
      text,
      decorations: { underline: meta, pointerCursor: meta },
      activate: (event) => {
        if (!held(event)) return;
        hideTip();
        open(event);
      },
      hover: (event) => {
        hovered = link;
        meta = held(event);
        // xterm.js calls `hover` before it starts watching `decorations` for changes: set them just after.
        queueMicrotask(() => {
          decorate(link);
        });
        showTip(event, tipText);
      },
      leave: () => {
        if (hovered === link) hovered = undefined;
        hideTip();
      },
    };
    return link;
  };

  const provider = term.registerLinkProvider({
    provideLinks(bufferLine, callback) {
      const line = lineAt(term, bufferLine);
      console.log(
        'T222 provide',
        host.key,
        bufferLine,
        JSON.stringify(line?.text),
        'ydisp',
        term.buffer.active.viewportY,
        performance.now().toFixed(0),
      );
      const sessionId = host.sessionId();
      if (line === undefined) {
        callback(undefined);
        return;
      }
      const found = findLinks(line.text);
      void Promise.all(
        found.map(async (link): Promise<ILink | undefined> => {
          const range = rangeOf(line, link.start, link.end);
          if (range === undefined) return undefined;
          // Only links on the line asked for: a wrapped line's other rows ask for theirs.
          if (range.start.y > bufferLine || range.end.y < bufferLine) return undefined;
          if (link.kind === 'url') {
            return linkOf(range, link.url, `${KEY}-click to open in your browser`, (event) => {
              openUrl(event, link.url);
            });
          }
          if (sessionId === undefined) return undefined;
          const tipText = tipFor(await resolvePath(sessionId, link.path));
          if (tipText === undefined) return undefined;
          return linkOf(range, link.path, tipText, (event) => {
            void openPath(event, link.path, link.line, link.column);
          });
        }),
      ).then((links) => {
        const usable = links.filter((l): l is ILink => l !== undefined);
        console.log(
          'T222 provided',
          host.key,
          bufferLine,
          usable.length,
          performance.now().toFixed(0),
        );
        callback(usable.length === 0 ? undefined : usable);
      });
    },
  });

  // OSC 8 links (Claude's URLs): http and https to the browser, file:// as a path; nothing else opens.
  term.options.linkHandler = {
    allowNonHttpProtocols: true,
    activate(event, text) {
      if (!held(event)) return;
      hideTip();
      const file = fileUrlPath(text);
      if (file !== undefined) void openPath(event, file);
      else if (/^https?:/i.test(text)) openUrl(event, text);
    },
    hover(event, text) {
      if (/^https?:/i.test(text)) showTip(event, `${KEY}-click to open in your browser`);
      else if (fileUrlPath(text) !== undefined) showTip(event, `${KEY}-click to open`);
    },
    leave() {
      hideTip();
    },
  };

  // Drops (P6, P7): files from the Finder, or an entry dragged from *Files*, on the terminal or its tab.
  /** Types `text` as the user's paste; false when the terminal takes no input (its session ended). */
  const typeText = (text: string): boolean => {
    if (term.options.disableStdin === true) return false;
    // A paste, as the user's own input: the pane sends it as it sends their keys.
    term.paste(text);
    term.focus();
    return true;
  };
  typists.set(host.key, typeText);
  const onDragOver = (event: DragEvent) => {
    if (!carriesPaths(event.dataTransfer) || term.options.disableStdin === true) return;
    event.preventDefault();
    if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'copy';
    element.classList.add('drop-target');
  };
  const onDragLeave = (event: DragEvent) => {
    if (event.relatedTarget instanceof Node && element.contains(event.relatedTarget)) return;
    element.classList.remove('drop-target');
  };
  const onDrop = (event: DragEvent) => {
    element.classList.remove('drop-target');
    const data = event.dataTransfer;
    if (data === null || !carriesPaths(data)) return;
    event.preventDefault();
    const text = droppedText(data);
    if (text !== '') typeText(text);
  };
  element.addEventListener('dragover', onDragOver);
  element.addEventListener('dragleave', onDragLeave);
  element.addEventListener('drop', onDrop);

  return {
    dispose() {
      if (typists.get(host.key) === typeText) typists.delete(host.key);
      provider.dispose();
      clearTimeout(tipTimer);
      clearTimeout(noteTimer);
      tip.remove();
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      window.removeEventListener('blur', onBlur);
      element.removeEventListener('dragover', onDragOver);
      element.removeEventListener('dragleave', onDragLeave);
      element.removeEventListener('drop', onDrop);
    },
  };
}
