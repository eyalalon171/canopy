/**
 * The shells' panel under a session's tabs (sprint 2.10, T2-15), as VS Code's terminal panel: the same under
 * *Claude*, *Changes* and *Files*. A row of shell tabs and *New shell* above the shown shell; its top edge drags to
 * resize it. Every session's shells are mounted in it (`children`), one shown, as the Claude terminals are above.
 *
 * Hidden, it leaves the layout but keeps its size, so the shells inside keep theirs and their scrollback.
 */
import { useRef, type ReactNode } from 'react';

import { canOpenShell, shellLabel, shellName, type SessionEntry, type ShellTab } from './model';
import { stripDropHandlers, tabDragHandlers } from './tab-drag';
import { tabDropHandlers } from './terminal-linker';

export interface ShellPanelProps {
  /** The selected session; undefined when none is, or a view covers the pane. */
  readonly entry: SessionEntry | undefined;
  readonly onShow: (shellKey: string) => void;
  readonly onClose: (shell: ShellTab) => void;
  /** A shell's tab dragged beside another, before it or after it (T2-21). */
  readonly onMove: (from: string, to: string, after: boolean) => void;
  readonly onNew: () => void;
  readonly onHide: () => void;
  /** The panel's height as a share of the space above and in it, from a drag of its top edge. */
  readonly onHeight: (height: number) => void;
  /** Focus moved into the panel. */
  readonly onFocus: () => void;
  readonly children: ReactNode;
}

export function ShellPanel({
  entry,
  onShow,
  onClose,
  onMove,
  onNew,
  onHide,
  onHeight,
  onFocus,
  children,
}: ShellPanelProps) {
  const panel = useRef<HTMLDivElement>(null);
  const shown = entry?.panel.shown === true;
  const height = entry?.panel.height;

  /** Drags the top edge: the panel's height follows the pointer, within the bounds the model keeps. */
  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const area = panel.current?.parentElement;
    if (area === null || area === undefined) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const box = area.getBoundingClientRect();
    const move = (e: PointerEvent) => {
      onHeight((box.bottom - e.clientY) / box.height);
    };
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
  };

  return (
    <div
      ref={panel}
      className={shown ? 'shell-panel' : 'shell-panel hidden'}
      style={height === undefined ? undefined : { height: `${String(height * 100)}%` }}
      aria-hidden={!shown}
      onFocus={(event) => {
        // Not from its tabs' row: a press on a shell's tab would move the focus on to its terminal before the press
        // could start a drag (T2-21). A click shows the shell, which takes the focus then.
        if (event.target instanceof Element && event.target.closest('.panel-tabs') !== null) return;
        onFocus();
      }}
    >
      <div
        className="panel-splitter"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize the shells"
        onPointerDown={startDrag}
      />
      {entry !== undefined && (
        <div
          className="panel-tabs"
          role="tablist"
          aria-label="Shells"
          // A shell's tab dropped on the row's blank part, or its buttons, goes to the end (T2-21).
          {...stripDropHandlers('shell', onMove)}
        >
          {entry.shells.map((shell) => (
            <span
              key={shell.key}
              className={entry.panel.shell === shell.key ? 'tab-shell open' : 'tab-shell'}
              // The tab drags to another place in the row (T2-21); a dragged tab is no file, so the button's drop
              // below ignores it, and a file's drag passes this by.
              {...tabDragHandlers('shell', shell.key, onMove)}
            >
              <button
                type="button"
                role="tab"
                className="tab"
                aria-selected={entry.panel.shell === shell.key}
                onClick={() => {
                  onShow(shell.key);
                }}
                // A file dropped on the tab types its path in that shell, and shows it (sprint 2.9, P7).
                {...tabDropHandlers(shell.key, () => {
                  onShow(shell.key);
                })}
              >
                {shellLabel(shell)}
              </button>
              <button
                type="button"
                className="tab-close"
                aria-label={`Close ${shellName(shell)}`}
                title={shell.setup === true ? 'Close the setup tab' : 'Close this shell'}
                disabled={
                  shell.id === undefined && shell.ended === undefined && shell.skipped !== true
                }
                onClick={() => {
                  onClose(shell);
                }}
              >
                ×
              </button>
            </span>
          ))}
          <button
            type="button"
            className="tab-new"
            aria-label="New shell"
            title={
              canOpenShell(entry)
                ? `New shell in ${entry.folder} (⌘T)`
                : 'Reopen this session to open a shell in its folder'
            }
            disabled={!canOpenShell(entry)}
            onClick={onNew}
          >
            + New shell
          </button>
          <span className="spacer" />
          <button
            type="button"
            className="tab-new"
            aria-label="Hide the shells"
            title="Hide the shells (⌘J)"
            onClick={onHide}
          >
            ⌄
          </button>
        </div>
      )}
      <div className="panel-body">{children}</div>
    </div>
  );
}
